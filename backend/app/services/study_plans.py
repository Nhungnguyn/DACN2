from datetime import date, datetime, timedelta, timezone
from hashlib import sha256
import json
from uuid import UUID, uuid4

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from app.models.study import Document, User
from app.models.study_plans import StudyGoal, StudyLessonContent, StudyPlan, StudyTask, StudySession
from app.core.config import settings
from app.schemas.study_plans import PlanInput, PlanPreview, PlanResponse, StudyGoalInput, TaskResponse
from app.services.library import owned_subject
from app.services.study_recommendations import candidates_for
from app.services.study_scheduler import Candidate, allocate, daily_capacity, local_today


def clock():
    return datetime.now(timezone.utc)


def owned_plan(db,identifier,user_id):
    plan = db.scalar(select(StudyPlan).where(StudyPlan.id==identifier,StudyPlan.user_id==user_id))
    if plan is None:
        raise HTTPException(404,"Không tìm thấy kế hoạch.")
    return plan


def owned_task(db,identifier,user_id):
    task = db.scalar(select(StudyTask).where(StudyTask.id==identifier,StudyTask.user_id==user_id))
    if task is None:
        raise HTTPException(404,"Không tìm thấy nhiệm vụ.")
    return task


def lock_owner(db,user_id):
    # Serialize budget-changing operations across ALL this user's plans.
    if db.scalar(select(User.id).where(User.id==user_id).with_for_update()) is None:
        raise HTTPException(404,"Không tìm thấy tài khoản.")


def commit(db):
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409,"Dữ liệu liên quan đã thay đổi; hãy tải lại kế hoạch.") from None


def input_documents(db,user_id,payload,now):
    if payload.goal and not settings.study_goals_enabled:
        raise HTTPException(503, "Mục tiêu cá nhân đang chờ triển khai trên môi trường này.")
    owned_subject(db,payload.subject_id,user_id)
    try:
        daily_capacity(now,payload.timezone,payload.exam_date,payload.daily_minutes)
    except ValueError:
        raise HTTPException(422,"Ngày thi phải cách hôm nay 1–180 ngày theo múi giờ đã chọn.") from None
    documents = db.scalars(select(Document).where(Document.id.in_(payload.document_ids),Document.user_id==user_id)
        .order_by(Document.id)).all()
    if len(documents)!=len(payload.document_ids):
        raise HTTPException(404,"Có tài liệu không tồn tại hoặc không thuộc tài khoản.")
    if any(document.subject_id!=payload.subject_id for document in documents):
        raise HTTPException(422,"Tài liệu phải thuộc môn học đã chọn.")
    if payload.goal and any(document.status != "ready" for document in documents):
        raise HTTPException(422, "Chỉ chọn PDF đã trích xuất văn bản để lập lộ trình cá nhân.")
    return documents


def saved_goal(db, plan):
    if not settings.study_goals_enabled:
        return None
    return db.scalar(select(StudyGoal).where(StudyGoal.plan_id == plan.id, StudyGoal.user_id == plan.user_id))


def save_goal(db, plan, goal, existing=None):
    if goal is None:
        return
    if existing is None:
        db.add(StudyGoal(plan_id=plan.id, user_id=plan.user_id, **goal.model_dump()))
    else:
        existing.target_score_tenths = goal.target_score_tenths
        existing.knowledge_level = goal.knowledge_level


def active_tasks(db,user_id,plan_id):
    return db.scalars(select(StudyTask).where(StudyTask.user_id==user_id,StudyTask.plan_id==plan_id,StudyTask.is_active.is_(True))).all()


def plan_response(db,plan,now=None):
    now = now or clock()
    today = local_today(now,plan.timezone)
    tasks = active_tasks(db,plan.user_id,plan.id)
    completed = [task for task in tasks if task.status=="completed"]
    unallocated = [task for task in tasks if task.scheduled_for is None and task.status!="completed"]
    reported_sum,reported_count=db.execute(select(func.sum(StudyTask.actual_minutes),func.count(StudyTask.actual_minutes))
        .where(StudyTask.user_id==plan.user_id,StudyTask.plan_id==plan.id)).one()
    values = {field:getattr(plan,field) for field in PlanResponse.model_fields if hasattr(plan,field)}
    values["goal"] = saved_goal(db, plan)
    values.update({
        "generated":any(task.resource_key.startswith("gemini:") for task in tasks),
        "subject_name":owned_subject(db,plan.subject_id,plan.user_id).name,
        "today":today,"days_remaining":max(0,(plan.exam_date-today).days),"total_tasks":len(tasks),"completed_tasks":len(completed),
        "missed_tasks":sum(task.status=="missed" for task in tasks),
        "overdue_tasks":sum(task.scheduled_for is not None and task.scheduled_for<today and task.status!="completed" for task in tasks),
        "unscheduled_tasks":len(unallocated),"unscheduled_minutes":sum(task.duration_minutes for task in unallocated),
        "planned_minutes":sum(task.duration_minutes for task in tasks),"completed_minutes":sum(task.duration_minutes for task in completed),
        "reported_minutes":int(reported_sum) if reported_count else None,"progress_percent":round(100*len(completed)/len(tasks),1) if tasks else 0.0})
    return PlanResponse.model_validate(values)


def task_response(db,task,plan=None,now=None,subject_name=None):
    plan = plan or owned_plan(db,task.plan_id,task.user_id)
    today = local_today(now or clock(),plan.timezone)
    return TaskResponse.model_validate({**{field:getattr(task,field) for field in TaskResponse.model_fields if hasattr(task,field)},
        "subject_id":plan.subject_id,"subject_name":subject_name if subject_name is not None else owned_subject(db,plan.subject_id,task.user_id).name,
        "has_lesson":task.resource_key.startswith("gemini:"),
        "is_overdue":task.scheduled_for is not None and task.scheduled_for<today and task.status!="completed"})


def capacity_for(db,user_id,payload,now,exclude_plan=None,*,only_day=None):
    today = local_today(now,payload.timezone)
    other_plans = db.scalars(select(StudyPlan).where(StudyPlan.user_id==user_id,StudyPlan.exam_date>today)).all()
    if any(plan.id!=exclude_plan and plan.timezone!=payload.timezone for plan in other_plans):
        raise HTTPException(409,"Các kế hoạch đang hoạt động cần dùng cùng múi giờ để kiểm soát tổng thời lượng.")
    query = select(StudyTask).where(StudyTask.user_id==user_id,StudyTask.is_active.is_(True),
        StudyTask.scheduled_for>=today,StudyTask.scheduled_for<payload.exam_date)
    if only_day is not None:
        query = query.where(StudyTask.scheduled_for==only_day)
    booked = db.scalars(query).all()
    booked = [task for task in booked if task.plan_id!=exclude_plan or task.status=="completed"]
    occupied = {}
    completed_today = 0
    for task in booked:
        occupied[task.scheduled_for] = occupied.get(task.scheduled_for,0)+task.duration_minutes
        if task.scheduled_for==today and task.status=="completed":
            completed_today += task.duration_minutes
    capacities = daily_capacity(now,payload.timezone,payload.exam_date,payload.daily_minutes,completed_today=completed_today)
    if only_day is not None:
        capacities = {only_day: capacities[only_day]}
    for day in capacities:
        for plan in other_plans:
            if plan.id!=exclude_plan and day<plan.exam_date:
                capacities[day] = min(capacities[day],plan.daily_minutes)
        if occupied.get(day,0)>capacities[day]:
            raise HTTPException(409,"Thời lượng mới nhỏ hơn nhiệm vụ đã giữ chỗ. Điều chỉnh các kế hoạch liên quan trước.")
    shared_limit=min([payload.daily_minutes]+[plan.daily_minutes for plan in other_plans if plan.id!=exclude_plan])
    return capacities,occupied,shared_limit


def append_event(db,task,*,to_status,new_date,reason,request_id=None,reported_minutes=None):
    event = StudySession(user_id=task.user_id,task_id=task.id,request_id=request_id or f"system_{uuid4().hex}",
        task_version=task.version,from_status=task.status,to_status=to_status,previous_date=task.scheduled_for,
        new_date=new_date,reported_minutes=reported_minutes,reason=reason,created_at=clock())
    db.add(event)
    return event


def rule_schedule(db, user_id, payload, now, *, plan_id=None, completed=()):
    documents = input_documents(db,user_id,payload,now)
    capacities,occupied,shared_limit = capacity_for(db,user_id,payload,now,exclude_plan=plan_id)
    candidates = candidates_for(db,user_id,payload,documents,completed,now,block_limit=shared_limit)
    return allocate(candidates,capacities,occupied)


def schedule_preview(payload, assigned, tasks=(), version=None, plan_ids=()):
    pending = [task for task in tasks if task.status != "completed"]
    preserved = [task for task in tasks if task.status == "completed"]
    preserved_keys = {task.resource_key for task in preserved}
    new_tasks = [(item, day) for item, day in assigned if item.key not in preserved_keys]
    snapshot = [
        PlanInput.model_validate(payload.model_dump(include=set(PlanInput.model_fields))).model_dump(mode="json"),
        version,
        plan_ids,
        sorted((str(task.id), task.version) for task in tasks),
        [(item.key, item.title, item.minutes, day) for item, day in new_tasks],
    ]
    return PlanPreview(
        fingerprint=sha256(json.dumps(snapshot, default=str, sort_keys=True).encode()).hexdigest(),
        previous=[{"title": task.title, "minutes": task.duration_minutes, "scheduled_for": task.scheduled_for} for task in
                  sorted(pending, key=lambda task: (task.scheduled_for or date.max, -task.priority, str(task.id)))],
        proposed=[{"title": item.title, "minutes": item.minutes, "scheduled_for": day} for item, day in
                  sorted(new_tasks, key=lambda row: (row[1] or date.max, -row[0].priority, row[0].key))],
        completed_count=len(preserved),
    )


def require_current_preview(payload, preview):
    fingerprint = getattr(payload, "preview_fingerprint", None)
    if fingerprint and fingerprint != preview.fingerprint:
        raise HTTPException(409, "Lịch xem trước đã thay đổi. Hãy xem lại trước khi xác nhận.")


def preview_new_plan(db, user_id, payload, assigned):
    plan_ids = [str(plan_id) for plan_id in db.scalars(
        select(StudyPlan.id).where(StudyPlan.user_id == user_id).order_by(StudyPlan.id)
    )]
    return schedule_preview(payload, assigned, plan_ids=plan_ids)


def preview_creation(db, user_id, payload):
    return preview_new_plan(db, user_id, payload, rule_schedule(db, user_id, payload, clock()))


def create_plan(db,user_id,payload):
    lock_owner(db,user_id)
    now = clock()
    assigned = rule_schedule(db, user_id, payload, now)
    if getattr(payload, "preview_fingerprint", None):
        require_current_preview(payload, preview_new_plan(db, user_id, payload, assigned))
    return persist_plan(db,user_id,payload,assigned,now)


def persist_plan(db,user_id,payload,assigned,now,*,identifier=None,lesson_contents=None):
    plan = StudyPlan(id=identifier,user_id=user_id,**payload.model_dump(exclude={"document_ids", "goal", "preview_fingerprint"}),document_ids=[str(value) for value in payload.document_ids])
    db.add(plan); db.flush()
    save_goal(db, plan, payload.goal)
    add_tasks(db,plan,assigned)
    if lesson_contents:
        db.flush()
        tasks = db.scalars(select(StudyTask).where(
            StudyTask.plan_id == plan.id, StudyTask.user_id == user_id,
            StudyTask.resource_key.in_(lesson_contents),
        )).all()
        for task in tasks:
            db.add(StudyLessonContent(task_id=task.id, user_id=user_id,
                                      content=lesson_contents[task.resource_key]))
    commit(db); db.refresh(plan)
    return plan_response(db,plan,now)


def add_tasks(db,plan,assigned):
    for item,day in assigned:
        db.add(StudyTask(user_id=plan.user_id,plan_id=plan.id,generation=plan.generation,resource_key=item.key,title=item.title,
            activity=item.activity,duration_minutes=item.minutes,scheduled_for=day,priority=item.priority,reason=item.reason,
            document_id=item.document_id,quiz_id=item.quiz_id,question_id=item.question_id,flashcard_id=item.flashcard_id,source_page=item.source_page))


def project_update(db, user_id, identifier, payload, now, *, preview=False):
    plan = owned_plan(db,identifier,user_id)
    if plan.version!=payload.expected_version:
        raise HTTPException(409,"Kế hoạch đã thay đổi; hãy tải lại.")
    if plan.subject_id!=payload.subject_id:
        raise HTTPException(422,"Không đổi môn của kế hoạch; hãy tạo kế hoạch mới.")
    previous_goal = saved_goal(db, plan)
    if previous_goal is not None and payload.goal is None:
        payload = payload.model_copy(update={"goal": StudyGoalInput.model_validate(previous_goal)})
    tasks = active_tasks(db,user_id,plan.id)
    generated = any(task.resource_key.startswith("gemini:") for task in tasks)
    if generated:
        if not preview and not payload.preview_fingerprint:
            raise HTTPException(409, "Hãy xem trước lịch học trước khi chỉnh mục tiêu của lộ trình theo chủ đề.")
        if not payload.goal or set(map(str, payload.document_ids)) != set(plan.document_ids):
            raise HTTPException(422, "Giữ tài liệu nguồn và mục tiêu khi điều chỉnh lộ trình theo chủ đề.")
        input_documents(db, user_id, payload, now)
        from app.schemas.study_curriculum import LessonEdit
        from app.services import study_curriculum

        numbered = {int(task.resource_key.rsplit(":", 1)[-1]): task for task in tasks}
        ordered_tasks = sorted(numbered.items())
        lessons = [study_curriculum.lesson_for_task(db, user_id, task.id) for _, task in ordered_tasks]
        goal_changed = previous_goal is None or (
            previous_goal.target_score_tenths != payload.goal.target_score_tenths
            or previous_goal.knowledge_level != payload.goal.knowledge_level
        )
        edits = [
            LessonEdit(title=task.title, minutes=study_curriculum.default_lesson_minutes(lesson, payload.goal)
                       if goal_changed else task.duration_minutes)
            for (_, task), lesson in zip(ordered_tasks, lessons)
        ]
        order = sorted(numbered, key=lambda number: -numbered[number].priority)
        _, assigned, _ = study_curriculum.schedule(db, user_id, plan.id, payload, lessons, edits, existing=tasks, order=order, now=now)
    else:
        assigned = rule_schedule(db, user_id, payload, now, plan_id=plan.id,
                                 completed=[task for task in tasks if task.status == "completed"])
    return plan, payload, previous_goal, tasks, assigned, generated


def preview_update(db, user_id, identifier, payload):
    plan, payload, _, tasks, assigned, _ = project_update(db, user_id, identifier, payload, clock(), preview=True)
    return schedule_preview(payload, assigned, tasks, plan.version)


def update_plan(db,user_id,identifier,payload):
    lock_owner(db,user_id)
    now = clock()
    plan, payload, previous_goal, tasks, assigned, generated = project_update(db, user_id, identifier, payload, now)
    if payload.preview_fingerprint:
        require_current_preview(payload, schedule_preview(payload, assigned, tasks, plan.version))
    new_assignments = {item.key: (item, day) for item, day in assigned} if generated else {}
    for task in tasks:
        if task.status=="completed":
            continue
        if generated:
            item, day = new_assignments[task.resource_key]
            if day != task.scheduled_for or item.minutes != task.duration_minutes:
                append_event(db, task, to_status=task.status, new_date=day,
                             reason="Điều chỉnh thời lượng/lịch sau khi xác nhận mục tiêu mới.")
                task.scheduled_for = day
                task.duration_minutes = item.minutes
                task.version += 1
        else:
            append_event(db,task,to_status=task.status,new_date=task.scheduled_for,reason="Lưu trữ nhiệm vụ cũ khi chỉnh kế hoạch; không xóa lịch sử.")
            task.is_active=False; task.version+=1
    for field,value in payload.model_dump(exclude={"document_ids","expected_version","goal","preview_fingerprint"}).items():
        setattr(plan,field,value)
    save_goal(db, plan, payload.goal, previous_goal)
    plan.document_ids=[str(value) for value in payload.document_ids]
    plan.version+=1
    if not generated:
        plan.generation+=1
        add_tasks(db,plan,assigned)
    commit(db); db.refresh(plan)
    return plan_response(db,plan,now)


def earliest_review_day(db, task, today, zone):
    if not task.flashcard_id:
        return today
    from app.models.flashcards import Flashcard
    card = db.scalar(select(Flashcard).where(Flashcard.id==task.flashcard_id,Flashcard.user_id==task.user_id))
    if card is None:
        return today
    due = card.due_at if card.due_at.tzinfo else card.due_at.replace(tzinfo=timezone.utc)
    return max(today,local_today(due,zone))


def reschedule(db,user_id,identifier,expected_version):
    lock_owner(db,user_id)
    plan = owned_plan(db,identifier,user_id)
    if plan.version!=expected_version:
        raise HTTPException(409,"Kế hoạch đã thay đổi; hãy tải lại.")
    now = clock()
    payload = PlanInput.model_validate(plan,from_attributes=True)
    input_documents(db,user_id,payload,now)
    capacities,occupied,_ = capacity_for(db,user_id,payload,now,exclude_plan=plan.id)
    today = local_today(now,plan.timezone)
    all_tasks = active_tasks(db,user_id,plan.id)
    tasks = [task for task in all_tasks if task.status!="completed"]
    candidate_by_key = {}
    for task in tasks:
        earliest = earliest_review_day(db,task,today,plan.timezone)
        overdue = task.status=="missed" or (task.scheduled_for is not None and task.scheduled_for<today)
        candidate_by_key[task.resource_key] = Candidate(task.resource_key,task.title,task.activity,task.duration_minutes,
            task.priority+(100 if overdue else 0),task.reason,earliest)
    scheduled = allocate(list(candidate_by_key.values()),capacities,occupied)
    generated = bool(all_tasks) and all_tasks[0].resource_key.startswith("gemini:")
    if generated:
        from app.schemas.study_curriculum import LessonEdit
        from app.services import study_curriculum
        study_input = payload.model_copy(update={"goal":StudyGoalInput.model_validate(saved_goal(db,plan))})
        ordered = sorted(all_tasks,key=lambda task:int(task.resource_key.rsplit(":",1)[-1]))
        lessons = [study_curriculum.lesson_for_task(db, user_id, task.id) for task in ordered]
        edits = [LessonEdit(title=task.title,minutes=task.duration_minutes) for task in ordered]
        order = [int(task.resource_key.rsplit(":",1)[-1]) for task in sorted(ordered,key=lambda task:-task.priority)]
        _, scheduled, _ = study_curriculum.schedule(db,user_id,plan.id,study_input,lessons,edits,existing=ordered,order=order)
    assignment = {item.key:day for item,day in scheduled}
    for task in tasks:
        day = assignment[task.resource_key]
        status = "not_started" if task.status=="missed" else task.status
        reason = "Xếp lại từ hôm nay theo thứ tự bài học và kiến thức nền tảng." if generated else "Xếp lại từ hôm nay; ưu tiên nhiệm vụ bỏ lỡ, giữ nguyên lịch sử."
        append_event(db,task,to_status=status,new_date=day,reason=reason)
        task.scheduled_for=day; task.status=status; task.version+=1
    plan.version+=1
    commit(db); db.refresh(plan)
    return plan_response(db,plan,now)


TASK_MOVED_REASON = "Người học dời lịch bài học."


def check_lesson_move(db, owner, task, day):
    from app.services import study_curriculum

    prefix, number = task.resource_key.rsplit(":",1)
    lesson = study_curriculum.lesson_for_task(db,owner,task.id)
    by_key = {row.resource_key:row for row in active_tasks(db,owner,task.plan_id)}
    for requirement in lesson["requires"]:
        before = by_key.get(f"{prefix}:{requirement}")
        if before is None or (before.status!="completed" and (before.scheduled_for is None or before.scheduled_for>day)):
            raise HTTPException(409,"Hãy xếp lịch bài tiên quyết trước hoặc cùng ngày với bài này.")
    for another in by_key.values():
        if another.id==task.id or not another.resource_key.startswith(f"{prefix}:") or another.scheduled_for is None or another.scheduled_for>=day:
            continue
        dependent = study_curriculum.lesson_for_task(db,owner,another.id)
        if int(number) in dependent["requires"]:
            raise HTTPException(409,"Ngày mới nằm sau lịch của bài phụ thuộc. Hãy chọn ngày sớm hơn.")


def reschedule_task(db,user_id,identifier,payload):
    lock_owner(db,user_id)
    task = owned_task(db,identifier,user_id)
    previous = db.scalar(select(StudySession).where(StudySession.user_id==user_id,StudySession.request_id==payload.request_id))
    if previous:
        if (previous.task_id,previous.task_version,previous.new_date,previous.reason)!=(
            task.id,payload.expected_version,payload.day,TASK_MOVED_REASON
        ):
            raise HTTPException(409,"Mã gửi lại không khớp lần cập nhật trước.")
        return previous
    if not task.is_active or task.status=="completed" or task.version!=payload.expected_version:
        raise HTTPException(409,"Chỉ có thể dời lịch bài đang hoạt động và chưa hoàn thành. Hãy tải lại lịch.")
    plan = owned_plan(db,task.plan_id,user_id)
    now = clock()
    today = local_today(now,plan.timezone)
    if not today<=payload.day<plan.exam_date or (plan.exam_date-today).days>180:
        raise HTTPException(422,"Ngày học mới phải từ hôm nay đến trước ngày thi.")
    if task.scheduled_for==payload.day:
        raise HTTPException(422,"Hãy chọn ngày khác với ngày học hiện tại.")
    if earliest_review_day(db,task,today,plan.timezone)>payload.day:
        raise HTTPException(422,"Hãy chọn ngày bằng hoặc sau ngày thẻ đến hạn.")
    plan_input = PlanInput.model_validate(plan,from_attributes=True)
    capacities,occupied,_ = capacity_for(db,user_id,plan_input,now,only_day=payload.day)
    if occupied.get(payload.day,0)+task.duration_minutes>capacities[payload.day]:
        raise HTTPException(409,"Ngày này không còn đủ thời lượng học. Hãy chọn ngày khác.")
    if task.resource_key.startswith("gemini:"):
        check_lesson_move(db,user_id,task,payload.day)
    status = "not_started" if task.status=="missed" else task.status
    event = append_event(db,task,to_status=status,new_date=payload.day,request_id=payload.request_id,reason=TASK_MOVED_REASON)
    task.scheduled_for = payload.day
    task.status = status
    task.version += 1
    plan.version += 1
    commit(db)
    db.refresh(event)
    return event


def update_task(db,user_id,identifier,payload):
    lock_owner(db,user_id)
    task = owned_task(db,identifier,user_id)
    previous = db.scalar(select(StudySession).where(StudySession.user_id==user_id,StudySession.request_id==payload.request_id))
    if previous:
        if previous.reason==TASK_MOVED_REASON or previous.task_id!=task.id or previous.to_status!=payload.status or previous.task_version!=payload.expected_version or previous.reported_minutes!=payload.actual_minutes:
            raise HTTPException(409,"Mã gửi lại không khớp lần cập nhật trước.")
        return previous
    if not task.is_active or task.version!=payload.expected_version:
        raise HTTPException(409,"Nhiệm vụ đã thay đổi hoặc đã lưu trữ; hãy tải lại.")
    if task.status=="completed" and payload.status not in {"completed","not_started"}:
        raise HTTPException(409,"Mở lại nhiệm vụ trước khi đổi sang trạng thái khác.")
    if payload.status == "completed" and task.status != "completed":
        from app.services.study_curriculum import saved_lesson
        from app.services.study_adaptation import quiz_evidence
        saved = saved_lesson(db, user_id, task.id)
        if saved is not None and saved.content.get("requires_quiz") and not quiz_evidence(db, user_id, [task]).get(task.quiz_id):
            raise HTTPException(409, "Hãy trả lời và nộp ít nhất một câu Quiz của bài trước khi hoàn thành.")
    plan = owned_plan(db,task.plan_id,user_id)
    event = append_event(db,task,to_status=payload.status,new_date=task.scheduled_for,
        request_id=payload.request_id,reported_minutes=payload.actual_minutes,reason="Người học tự cập nhật tiến độ; thời gian là số phút tự khai nếu có.")
    task.status=payload.status; task.version+=1
    if payload.actual_minutes is not None:
        task.actual_minutes=payload.actual_minutes
    plan.version+=1
    commit(db); db.refresh(event)
    return event
