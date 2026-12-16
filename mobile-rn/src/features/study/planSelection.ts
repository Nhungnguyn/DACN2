import type { Plan, StudyTask } from "../../services/studyPlans";

export function planIsComplete(plan: Plan) {
  return plan.total_tasks > 0 && plan.completed_tasks === plan.total_tasks;
}

export function nextStudyTask(tasks: StudyTask[]) {
  return tasks.find(task => task.status === "in_progress") ?? tasks.find(task => task.status !== "completed");
}

export function selectHomePlan(plans: Plan[], tasks: StudyTask[]) {
  const ongoing = plans.filter(plan => plan.days_remaining > 0 && !planIsComplete(plan));
  const ongoingIds = new Set(ongoing.map(plan => plan.id));
  const next = nextStudyTask(tasks.filter(task => ongoingIds.has(task.plan_id)));
  const recent = [...plans].sort((left, right) => right.updated_at.localeCompare(left.updated_at));
  return ongoing.find(plan => plan.id === next?.plan_id) ?? ongoing[0]
    ?? recent.find(planIsComplete) ?? recent[0];
}
