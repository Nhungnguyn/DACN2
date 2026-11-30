import { request } from "./api";

export type Activity="read_pdf"|"quiz"|"flashcard"|"review_wrong";
export type TaskStatus="not_started"|"in_progress"|"completed"|"missed";
export type PlanInput={title:string;subject_id:string;document_ids:string[];exam_date:string;daily_minutes:number;timezone:string};
export type Plan=PlanInput & {id:string;subject_name:string;version:number;generation:number;created_at:string;updated_at:string;today:string;days_remaining:number;total_tasks:number;completed_tasks:number;missed_tasks:number;overdue_tasks:number;unscheduled_tasks:number;unscheduled_minutes:number;planned_minutes:number;completed_minutes:number;reported_minutes:number|null;progress_percent:number};
export type StudyTask={id:string;plan_id:string;subject_id:string;subject_name:string;title:string;activity:Activity;scheduled_for:string|null;duration_minutes:number;status:TaskStatus;actual_minutes:number|null;document_id:string|null;quiz_id:string|null;question_id:string|null;flashcard_id:string|null;source_page:number|null;priority:number;reason:string;version:number;is_active:boolean;is_overdue:boolean};
export type ProgressInput={status:TaskStatus;expected_version:number;request_id:string;actual_minutes?:number};
export type StudySession={id:string;task_id:string;from_status:TaskStatus;to_status:TaskStatus;previous_date:string|null;new_date:string|null;reported_minutes:number|null;reason:string;created_at:string};
export type PlannerStatus={enabled:boolean;flashcards_enabled:boolean;message:string};
export type Dashboard={today:string;timezone:string;tasks:StudyTask[];today_count:number;overdue_count:number;unscheduled_count:number;completed_today:number;message:string};
export type CalendarDay={day:string;tasks:number;completed:number;planned_minutes:number};
export type Recommendation={key:string;title:string;activity:Activity;minutes:number;priority:number;reason:string;earliest:string;document_id:string|null;quiz_id:string|null;question_id:string|null;flashcard_id:string|null;source_page:number|null};
export type QuizReview={id:string;title:string;document_id:string;message:string;questions:{id:string;prompt:string;options:string[];correct_index:number;explanation:string|null;source_page:number|null}[]};
const call=<T>(token:string,path:string,method:"GET"|"POST"|"PATCH"|"DELETE"="GET",body?:object)=>request<T>(`/study${path}`,{method,body,accessToken:token,timeoutMs:60000});

export const studyApi={
  status:(token:string)=>call<PlannerStatus>(token,"/status"),
  dashboard:(token:string,zone:string)=>call<Dashboard>(token,`/dashboard?timezone=${encodeURIComponent(zone)}`),
  plans:(token:string,offset=0)=>call<Plan[]>(token,`/plans?limit=50&offset=${offset}`),
  plan:(token:string,id:string)=>call<Plan>(token,`/plans/${id}`),
  create:(token:string,input:PlanInput)=>call<Plan>(token,"/plans","POST",input),
  update:(token:string,id:string,input:PlanInput & {expected_version:number})=>call<Plan>(token,`/plans/${id}`,"PATCH",input),
  remove:(token:string,id:string)=>call<void>(token,`/plans/${id}`,"DELETE"),
  reschedule:(token:string,id:string,version:number)=>call<Plan>(token,`/plans/${id}/reschedule`,"POST",{expected_version:version}),
  tasks:(token:string,id:string,options:{day?:string;unscheduled?:boolean;offset?:number}={})=>call<StudyTask[]>(token,`/plans/${id}/tasks?limit=50&offset=${options.offset??0}${options.day?`&day=${encodeURIComponent(options.day)}`:""}&unscheduled=${options.unscheduled??false}`),
  task:(token:string,id:string)=>call<StudyTask>(token,`/tasks/${id}`),
  progress:(token:string,id:string,input:ProgressInput)=>call<StudySession>(token,`/tasks/${id}/progress`,"POST",input),
  calendar:(token:string,id:string,start:string,end:string)=>call<CalendarDay[]>(token,`/plans/${id}/calendar?start=${start}&end=${end}`),
  suggestions:(token:string,id:string)=>call<Recommendation[]>(token,`/plans/${id}/suggestions`),
  sessions:(token:string,id:string,offset=0)=>call<StudySession[]>(token,`/plans/${id}/sessions?limit=50&offset=${offset}`),
  quiz:(token:string,id:string,questionId?:string)=>call<QuizReview>(token,`/quizzes/${id}${questionId?`?question_id=${encodeURIComponent(questionId)}`:""}`),
};
