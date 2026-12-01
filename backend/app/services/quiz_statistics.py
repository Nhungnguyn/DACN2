"""Owner-filtered totals from stored grades, without optional Flashcard tables."""
from sqlalchemy import func, select
from datetime import timezone

from app.models.study import Document, Quiz, QuizResult, Subject
from app.services.library import owned_subject


def statistics(db,user_id,subject_id=None):
    if subject_id is not None:owned_subject(db,subject_id,user_id)
    query=select(Subject.id,Subject.name,func.count(QuizResult.id),func.sum(QuizResult.score),
                 func.sum(QuizResult.total),func.max(QuizResult.completed_at))\
        .select_from(QuizResult).join(Quiz,Quiz.id==QuizResult.quiz_id)\
        .join(Document,Document.id==Quiz.document_id).join(Subject,Subject.id==Document.subject_id)\
        .where(QuizResult.user_id==user_id,Quiz.user_id==user_id,Document.user_id==user_id,Subject.user_id==user_id)
    if subject_id is not None:query=query.where(Subject.id==subject_id)
    rows=db.execute(query.group_by(Subject.id,Subject.name).order_by(Subject.name,Subject.id)).all()
    groups=[{"subject_id":row[0],"subject_name":row[1],"attempt_count":int(row[2]),"total_correct":int(row[3]),
             "total_questions":int(row[4]),"total_incorrect":int(row[4]-row[3]),
             "accuracy_percentage":round(100*row[3]/row[4],1),"last_practiced_at":row[5] if row[5].tzinfo else row[5].replace(tzinfo=timezone.utc)} for row in rows]
    count=sum(group["attempt_count"] for group in groups)
    total=sum(group["total_questions"] for group in groups)
    correct=sum(group["total_correct"] for group in groups)
    return {"attempt_count":count,"total_questions":total,"total_correct":correct,"total_incorrect":total-correct,
            "accuracy_percentage":round(100*correct/total,1) if total else None,"subjects":groups,"topics_supported":False,
            "message":"Thống kê từ các bài đã nộp; câu bỏ trống tính sai. Đây là kết quả luyện tập, không phải kết luận mức độ thành thạo. Chưa có trường chủ đề trong câu hỏi nên không phân tích theo topic."}
