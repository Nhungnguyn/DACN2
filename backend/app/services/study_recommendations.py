"""Explainable recommendations from owned, persisted resources. No AI calls."""
from collections import Counter, defaultdict
from datetime import datetime, timezone
from math import ceil
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from sqlalchemy import select

from app.models.flashcards import Flashcard, FlashcardDeck
from app.models.study import Document, DocumentChunk, Quiz, QuizQuestion, QuizResult
from app.services.study_scheduler import Candidate, local_today
from app.services.quiz_history import historical_entries


def reading_lessons(db, user_id, documents, goal, today):
    estimates = {"foundation": 4, "developing": 3, "confident": 2}
    minutes_per_page = estimates[goal.knowledge_level] + int(goal.target_score_tenths >= 85)
    by_document = defaultdict(list)
    pages = db.execute(select(DocumentChunk.document_id, DocumentChunk.page_start, DocumentChunk.page_end)
        .where(DocumentChunk.user_id == user_id, DocumentChunk.document_id.in_([item.id for item in documents]))
        .distinct().order_by(DocumentChunk.document_id, DocumentChunk.page_start, DocumentChunk.page_end))
    for identifier, start, end in pages:
        by_document[identifier].extend(range(start, end + 1))
    if any(not by_document[item.id] for item in documents):
        raise HTTPException(422, "Có PDF chưa có trang trích xuất được văn bản.")
    lessons = []
    for document in documents:
        for page in sorted(set(by_document[document.id])):
            lessons.append(Candidate(f"page:{document.id}:{page:03d}", f"{document.title} · Trang {page}"[:500],
                "read_pdf", minutes_per_page, 70 if goal.knowledge_level == "foundation" else 35,
                "Đọc trang có văn bản, ghi lại ý chính và tự nhắc lại trước khi chuyển trang.",
                today, document_id=document.id, source_page=page))
    return lessons


def candidates_for(db, user_id, payload, documents, completed_tasks, now, block_limit=None):
    today = local_today(now,payload.timezone)
    size = min(25,payload.daily_minutes,block_limit or payload.daily_minutes)
    completed_keys = {task.resource_key for task in completed_tasks}
    completed_read = Counter()
    for task in completed_tasks:
        if task.activity == "read_pdf" and task.document_id:
            completed_read[task.document_id] += task.duration_minutes
    result = []
    document_by_id = {document.id:document for document in documents}
    ids = list(document_by_id)
    quizzes = db.scalars(select(Quiz).where(Quiz.user_id==user_id,Quiz.document_id.in_(ids))
        .order_by(Quiz.created_at.desc(),Quiz.id).limit(50)).all()
    quiz_by_id = {quiz.id:quiz for quiz in quizzes}
    questions = db.scalars(select(QuizQuestion).where(QuizQuestion.quiz_id.in_(quiz_by_id))).all() if quizzes else []
    question_by_id = {str(question.id):question for question in questions}
    by_quiz = defaultdict(list)
    for question in questions:
        by_quiz[question.quiz_id].append(question)
    attempts = db.scalars(select(QuizResult).where(QuizResult.user_id==user_id,QuizResult.quiz_id.in_(quiz_by_id))
        .order_by(QuizResult.completed_at.desc(),QuizResult.id).limit(500)).all() if quizzes else []
    wrong, counts, latest = Counter(), Counter(), {}
    for attempt in attempts:
        if not isinstance(attempt.answers,dict):
            continue
        for key, selected, historical_question, is_correct in historical_entries(attempt,question_by_id):
            question = question_by_id.get(key)
            if question is None or question.quiz_id != attempt.quiz_id or is_correct is None:
                continue
            is_wrong = not is_correct
            latest.setdefault(key,(is_wrong,attempt.id,historical_question))
            counts[key] += 1
            wrong[key] += int(is_wrong)
    for key, (is_wrong,attempt_id,historical_question) in latest.items():
        if not is_wrong:
            continue
        question = question_by_id[key]
        quiz = quiz_by_id[question.quiz_id]
        document = document_by_id[quiz.document_id]
        page = historical_question.source_page
        if page is not None and (not document.page_count or page > document.page_count or page < 1):
            page = None
        result.append(Candidate(f"wrong:{key}:{attempt_id}",f"Ôn câu sai: {historical_question.prompt}"[:500],"review_wrong",min(8,size),
            110+min(10,wrong[key]),f"Câu trả lời gần nhất sai; {wrong[key]}/{counts[key]} lượt có chi tiết trong mẫu tối đa 500 lượt. Không kết luận năng lực.",today,
            document_id=document.id,quiz_id=quiz.id,question_id=question.id,source_page=page))
    cards = db.scalars(select(Flashcard).join(FlashcardDeck,FlashcardDeck.id==Flashcard.deck_id).where(
        Flashcard.user_id==user_id,FlashcardDeck.user_id==user_id,FlashcardDeck.subject_id==payload.subject_id,
        ((Flashcard.source_document_id.in_(ids)) |
         (Flashcard.source_document_id.is_(None) & ((FlashcardDeck.document_id.in_(ids)) | FlashcardDeck.document_id.is_(None)))))
        .order_by(Flashcard.due_at,Flashcard.id).limit(200)).all()
    for card in cards:
        due = card.due_at if card.due_at.tzinfo else card.due_at.replace(tzinfo=timezone.utc)
        due_date = due.astimezone(ZoneInfo(payload.timezone)).date()
        if due_date >= payload.exam_date:
            continue
        overdue = max(0,(today-due_date).days)
        priority = 90+min(20,overdue) if due <= now else 60
        source_document=document_by_id.get(card.source_document_id)
        source_page=card.source_page if source_document and source_document.page_count and card.source_page and 1<=card.source_page<=source_document.page_count else None
        result.append(Candidate(f"card:{card.id}:{card.version}",f"Ôn thẻ ghi nhớ · {card.question}"[:500],"flashcard",min(3,size),priority,
            f"Thẻ đến hạn {due_date.isoformat()} theo múi giờ kế hoạch; ưu tiên thẻ đã quá hạn. Đây là tín hiệu tự đánh giá.",max(today,due_date),
            document_id=card.source_document_id,flashcard_id=card.id,source_page=source_page))
    for quiz in quizzes:
        if by_quiz[quiz.id]:
            result.append(Candidate(f"quiz:{quiz.id}",f"Xem lại bài kiểm tra · {quiz.title}"[:500],"quiz",min(20,size),20,
                "Ôn lại bộ câu hỏi đã lưu cho tài liệu đã chọn.",today,
                document_id=quiz.document_id,quiz_id=quiz.id))
    if payload.goal:
        result.extend(reading_lessons(db, user_id, documents, payload.goal, today))
    for document in (() if payload.goal else documents):
        estimate = min(120,max(10,(document.page_count or 5)*2))
        start = completed_read[document.id]
        while start < estimate:
            minutes = min(size,estimate-start)
            result.append(Candidate(f"read:{document.id}:{start}",f"Đọc PDF: {document.title} · phần từ phút ước lượng {start+1}"[:500],
                "read_pdf",minutes,10,"Ước lượng 2 phút/trang, tối thiểu 10 và tối đa 120 phút/PDF; không phải thời gian đã học hay trang tự bịa.",today,document_id=document.id))
            start += minutes
    result = [item for item in result if item.key not in completed_keys]
    for item in result:
        item.reason=f"Còn {(payload.exam_date-today).days} ngày trước kỳ thi. "+item.reason
    if len(result)>1000:
        raise HTTPException(422,"Kế hoạch tạo quá nhiều nhiệm vụ; giảm tài liệu hoặc tăng thời lượng mỗi ngày.")
    return sorted(result,key=lambda item:(-item.priority,item.earliest,item.key))
