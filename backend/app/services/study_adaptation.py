"""Preview and apply schedule changes from saved quiz evidence."""
from collections import defaultdict
from datetime import date

from fastapi import HTTPException
from sqlalchemy import select

from app.models.study import Quiz, QuizResult
from app.models.study_plans import StudySession
from app.schemas.study_curriculum import LessonEdit
from app.schemas.study_plans import PlanInput, StudyGoalInput
from app.services import study_curriculum, study_plans
from app.services.quiz_learning import result_snapshot
from app.services.study_scheduler import local_today

ADAPTATION_REASON = "Điều chỉnh theo kết quả kiểm tra đã lưu."


def assessment(attempts):
    answered = sum(len(questions) for _, questions in attempts)
    correct = sum(question.get("is_correct") is True for _, questions in attempts for question in questions)
    attempts = len(attempts)
    demonstrated = attempts >= 2 and answered >= 5
    return {"attempts": attempts, "answered": answered, "correct": correct,
            "level": ("review" if correct * 100 < answered * 70 else "on_track") if demonstrated else "insufficient"}


def quiz_evidence(db, owner, tasks):
    by_quiz = defaultdict(list)
    results = db.scalars(select(QuizResult).join(Quiz, Quiz.id == QuizResult.quiz_id).where(
        QuizResult.user_id == owner, Quiz.user_id == owner, Quiz.id.in_({t.quiz_id for t in tasks if t.quiz_id}),
    ))
    for result in results:
        snapshot = result_snapshot(result)
        questions = [question for question in snapshot["questions"] if question.get("selected_index") is not None] if snapshot else []
        if questions:
            by_quiz[result.quiz_id].append((result.id, questions))
    return by_quiz


def task_assessment(task, evidence):
    return {"task_id": str(task.id), "title": task.title, **assessment(evidence[task.quiz_id])}


def preview(db, owner, plan):
    tasks = sorted(study_plans.active_tasks(db, owner, plan.id), key=lambda task: -task.priority)
    if not tasks or not all(task.resource_key.startswith("gemini:") for task in tasks):
        raise HTTPException(409, "Đề xuất này dành cho lộ trình có bài học theo chủ đề.")
    by_quiz = quiz_evidence(db, owner, tasks)
    reviews = [task_assessment(task, by_quiz) for task in tasks]
    weak = {row["task_id"] for row in reviews if row["level"] == "review"}
    changes = []
    if weak and plan.exam_date > local_today(study_plans.clock(), plan.timezone) and not any(t.status == "in_progress" for t in tasks):
        numbered = {int(t.resource_key.rsplit(":", 1)[-1]): t for t in tasks}
        lessons = [study_curriculum.lesson_for_task(db, owner, task.id) for _, task in sorted(numbered.items())]
        payload = PlanInput.model_validate(plan, from_attributes=True).model_copy(
            update={"goal": StudyGoalInput.model_validate(study_plans.saved_goal(db, plan))})
        _, _, limit = study_plans.capacity_for(db, owner, payload, study_plans.clock(), exclude_plan=plan.id)
        evidence_keys = {task.id: "adapt_" + study_curriculum.digest([
            str(task.id), sorted(str(result_id) for result_id, _ in by_quiz[task.quiz_id])
        ]) for task in tasks if str(task.id) in weak}
        used = set(db.scalars(select(StudySession.request_id).where(
            StudySession.user_id == owner, StudySession.request_id.in_(evidence_keys.values())
        )))
        pending_weak = {number for number, task in numbered.items()
                        if task.id in evidence_keys and task.status != "completed" and evidence_keys[task.id] not in used}
        if pending_weak:
            edits = [LessonEdit(title=task.title, minutes=max(task.duration_minutes, min(25, limit, task.duration_minutes + 5))
                                if number in pending_weak else task.duration_minutes) for number, task in sorted(numbered.items())]
            remaining = list(numbered)
            ordered = []
            while remaining:
                ready = [number for number in remaining if set(lessons[number - 1]["requires"]).issubset(ordered)]
                number = min(ready, key=lambda item: item not in pending_weak)
                remaining.remove(number)
                ordered.append(number)
            _, scheduled, _ = study_curriculum.schedule(db, owner, plan.id, payload, lessons, edits, existing=tasks, order=ordered)
            for number, (candidate, day) in zip(ordered, scheduled, strict=True):
                task = numbered[number]
                if (day, candidate.minutes, candidate.priority) == (
                    task.scheduled_for, task.duration_minutes, task.priority
                ):
                    continue
                changes.append({"task_id": str(task.id), "title": task.title,
                                "old_date": str(task.scheduled_for) if task.scheduled_for else None,
                                "new_date": str(day) if day else None, "old_minutes": task.duration_minutes,
                                "new_minutes": candidate.minutes, "old_order": 100 - task.priority, "new_order": 100 - candidate.priority,
                                "priority": candidate.priority,
                                "request_id": evidence_keys[task.id] if number in pending_weak else None})
    return {"version": plan.version, "reviews": reviews, "changes": changes,
            "fingerprint": study_curriculum.digest([plan.version, reviews, changes])}


def apply(db, owner, plan_id, fingerprint):
    study_plans.lock_owner(db, owner)
    plan = study_plans.owned_plan(db, plan_id, owner)
    proposal = preview(db, owner, plan)
    if not proposal["changes"] or proposal["fingerprint"] != fingerprint:
        raise HTTPException(409, "Đề xuất đã thay đổi. Hãy xem lại lịch trước khi xác nhận.")
    by_id = {str(task.id): task for task in study_plans.active_tasks(db, owner, plan.id)}
    for row in proposal["changes"]:
        task = by_id[row["task_id"]]
        day = date.fromisoformat(row["new_date"]) if row["new_date"] else None
        study_plans.append_event(db, task, to_status=task.status, new_date=day, request_id=row["request_id"],
                                 reason=f"{ADAPTATION_REASON} {row['old_minutes']} → {row['new_minutes']} phút."
                                        f" Vị trí {row['old_order']} → {row['new_order']}.")
        task.scheduled_for = day
        task.duration_minutes = row["new_minutes"]
        task.priority = row["priority"]
        task.version += 1
    plan.version += 1
    study_plans.commit(db)
    return study_plans.plan_response(db, plan)
