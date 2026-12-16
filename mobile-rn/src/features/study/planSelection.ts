import { studyApi, type Plan, type StudyTask } from "../../services/studyPlans";

export function planIsComplete(plan: Plan) {
  return plan.total_tasks > 0 && plan.completed_tasks === plan.total_tasks;
}

export function nextStudyTask(tasks: StudyTask[]) {
  return tasks.find(task => task.is_active && task.status === "in_progress")
    ?? tasks.find(task => task.is_active && task.status !== "completed");
}

export function selectHomePlan(plans: Plan[]) {
  const recent = [...plans].sort((left, right) =>
    right.created_at.localeCompare(left.created_at) || left.id.localeCompare(right.id));
  const active = recent.filter(plan => plan.days_remaining > 0 && !planIsComplete(plan))
    .sort((left, right) => left.exam_date.localeCompare(right.exam_date));
  return active[0] ?? recent.find(planIsComplete) ?? recent[0];
}

type StudyRequest = <T>(callback: (token: string) => Promise<T>) => Promise<T>;

export async function listStudyPlans(request: StudyRequest) {
  const plans: Plan[] = [];
  for (let offset = 0; ; offset += 50) {
    const page = await request(token => studyApi.plans(token, offset));
    plans.push(...page);
    if (page.length < 50) return plans;
  }
}

export async function loadPlanDay(request: StudyRequest, plan: Plan) {
  const today: StudyTask[] = [];
  for (let offset = 0; ; offset += 50) {
    const page = await request(token => studyApi.tasks(token, plan.id, { day: plan.today, offset }));
    today.push(...page);
    if (page.length < 50) break;
  }
  return today;
}
