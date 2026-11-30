"""Statistics from persisted results only; never infer semantic topics."""
from collections import defaultdict
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.flashcards import Flashcard, FlashcardDeck
from app.models.study import Document, Quiz, QuizQuestion, QuizResult, Subject
from app.services.library import owned_subject
from app.services.quiz_history import historical_entries

MAX_ANALYZED_ATTEMPTS = 500


def analyze_answers(attempts, questions_by_quiz):
    groups = {}
    skipped, without_details = 0, 0
    for result, document, subject in attempts:
        answers = result.answers
        questions = questions_by_quiz.get(result.quiz_id, {})
        recognized = 0
        if not isinstance(answers, dict):
            without_details += 1
            continue
        for identifier, selected, question, is_correct in historical_entries(result,questions):
            if question is None or is_correct is None:
                skipped += 1
                continue
            # A page link is only offered when the persisted document range verifies it.
            page = question.source_page
            if page is not None and (document.page_count is None or not 1 <= page <= document.page_count):
                page = None
            key = (subject.id, document.id, page)
            group = groups.setdefault(key, {"document_id":document.id,"document_title":document.title,
                "subject_id":subject.id,"subject_name":subject.name,
                "source_page":page,"answered":0,"correct":0,"incorrect":0,"attempts":set()})
            group["answered"] += 1
            group["correct"] += int(is_correct)
            group["incorrect"] += int(not is_correct)
            group["attempts"].add(result.id)
            recognized += 1
        if not recognized:
            without_details += 1
    output = []
    for group in groups.values():
        attempts_count = len(group.pop("attempts"))
        group["accuracy"] = group["correct"] / group["answered"]
        group["sufficient_data"] = group["answered"] >= 5 and attempts_count >= 3
        group["needs_review"] = group["sufficient_data"] and group["incorrect"] >= 2 and group["accuracy"] < 0.6
        output.append(group)
    return sorted(output, key=lambda item: (-item["incorrect"], -item["answered"], str(item["document_id"]), item["source_page"] or 0)), skipped, without_details


def weaknesses(db: Session, user_id: UUID, subject_id: UUID | None):
    if subject_id is not None:
        owned_subject(db, subject_id, user_id)
    filters = [
        QuizResult.user_id == user_id,
        Quiz.user_id == user_id,
        Document.user_id == user_id,
        Subject.user_id == user_id,
    ]
    if subject_id is not None:
        filters.append(Document.subject_id == subject_id)
    aggregate = db.execute(select(func.count(QuizResult.id), func.coalesce(func.sum(QuizResult.score),0),
        func.coalesce(func.sum(QuizResult.total - QuizResult.score),0))
        .join(Quiz, Quiz.id == QuizResult.quiz_id)
        .join(Document, Document.id == Quiz.document_id)
        .join(Subject, Subject.id == Document.subject_id)
        .where(*filters)).one()
    attempts = db.execute(select(QuizResult, Document, Subject).join(Quiz, Quiz.id == QuizResult.quiz_id)
        .join(Document, Document.id == Quiz.document_id)
        .join(Subject, Subject.id == Document.subject_id).where(*filters)
        .order_by(QuizResult.completed_at.desc(), QuizResult.id).limit(MAX_ANALYZED_ATTEMPTS)).all()
    quiz_ids = {result.quiz_id for result, _, _ in attempts}
    questions_by_quiz = defaultdict(dict)
    if quiz_ids:
        # quiz IDs were selected through the owner-filtered join above.
        for question in db.scalars(select(QuizQuestion).where(QuizQuestion.quiz_id.in_(quiz_ids))).all():
            questions_by_quiz[question.quiz_id][str(question.id)] = question
    groups, skipped, without_details = analyze_answers(attempts, questions_by_quiz)
    for group in groups:
        query = select(Flashcard).join(FlashcardDeck, FlashcardDeck.id == Flashcard.deck_id).where(
            Flashcard.user_id == user_id, FlashcardDeck.user_id == user_id,
            FlashcardDeck.subject_id == group["subject_id"],
            Flashcard.source_document_id == group["document_id"])
        if subject_id is not None:
            query = query.where(FlashcardDeck.subject_id == subject_id)
        if group["source_page"] is not None:
            query = query.where(Flashcard.source_page == group["source_page"])
        group["suggested_cards"] = db.scalars(query.order_by(Flashcard.due_at, Flashcard.id).limit(5)).all() if group["incorrect"] else []
    return {"attempt_count":int(aggregate[0]),"total_correct":int(aggregate[1]),"total_incorrect":int(aggregate[2]),
        "analyzed_attempts":len(attempts),"skipped_answer_entries":skipped,"attempts_without_details":without_details,
        "groups":groups,"notes":[
            "Tổng đúng/sai lấy từ score/total đã lưu; phân tích chi tiết tối đa 500 lượt làm gần nhất.",
            "Chi tiết answers được đọc theo dạng {UUID_câu_hỏi: chỉ_số_đáp_án_0_based}; định dạng khác không được tự suy đoán.",
            "Schema câu hỏi chưa có chủ đề: nhóm theo tài liệu/trang, không tự tạo nhãn chủ đề.",
            "Cần ít nhất 5 câu trả lời thuộc 3 lượt làm trong nhóm để gợi ý ưu tiên; đây là tín hiệu ôn tập, không kết luận năng lực.",
            "Bài nộp mới dùng snapshot đáp án tại thời điểm nộp; dữ liệu cũ chưa có snapshot vẫn có giới hạn nếu đề đã thay đổi.",
            "Bài nộp mới tính câu bỏ trống là sai; thống kê chi tiết của snapshot gồm cả những câu này.",
        ]}
