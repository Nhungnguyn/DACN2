import { request } from "./api";

export type Activity="read_pdf"|"quiz"|"flashcard"|"review_wrong";
export type TaskStatus="not_started"|"in_progress"|"completed"|"missed";
export type KnowledgeLevel = "foundation" | "developing" | "confident";
export type StudyGoal = {target_score_tenths:number;knowledge_level:KnowledgeLevel};
export type PlanInput={title:string;subject_id:string;document_ids:string[];exam_date:string;daily_minutes:number;timezone:string;goal?:StudyGoal|null};
export type Plan=PlanInput & {id:string;subject_name:string;version:number;generation:number;generated?:boolean;created_at:string;updated_at:string;today:string;days_remaining:number;total_tasks:number;completed_tasks:number;missed_tasks:number;overdue_tasks:number;unscheduled_tasks:number;unscheduled_minutes:number;planned_minutes:number;completed_minutes:number;reported_minutes:number|null;progress_percent:number};
export type StudyTask={id:string;plan_id:string;subject_id:string;subject_name:string;title:string;activity:Activity;scheduled_for:string|null;duration_minutes:number;status:TaskStatus;actual_minutes:number|null;document_id:string|null;quiz_id:string|null;question_id:string|null;flashcard_id:string|null;source_page:number|null;source_is_outline?:boolean;priority:number;reason:string;version:number;is_active:boolean;is_overdue:boolean;has_lesson?:boolean};
export type ProgressInput={status:TaskStatus;expected_version:number;request_id:string;actual_minutes?:number};
export type StudySession={id:string;task_id:string;from_status:TaskStatus;to_status:TaskStatus;previous_date:string|null;new_date:string|null;reported_minutes:number|null;reason:string;created_at:string};
export type PlannerStatus={enabled:boolean;flashcards_enabled:boolean;goals_enabled?:boolean;curriculum_configured?:boolean;lesson_generation_configured?:boolean;message:string};
export type Dashboard={today:string;timezone:string;tasks:StudyTask[];today_count:number;overdue_count:number;unscheduled_count:number;completed_today:number;message:string};
export type OutlineLesson=Pick<StudyTask,"id"|"title"|"status"|"duration_minutes"|"scheduled_for"> & {chapter:string|null};
export type PlanOutline={documents:{id:string;title:string}[];lessons:OutlineLesson[];topic_count:number;last_activity_at:string|null;resume_task_id:string|null};
export type CalendarDay={day:string;tasks:number;completed:number;planned_minutes:number};
type PreviewTask={title:string;minutes:number;scheduled_for:string|null};
export type PlanPreview={fingerprint:string;previous:PreviewTask[];proposed:PreviewTask[];completed_count:number};
type PlanCommit=PlanInput & {preview_fingerprint?:string};
export type Recommendation={key:string;title:string;activity:Activity;minutes:number;priority:number;reason:string;earliest:string;document_id:string|null;quiz_id:string|null;question_id:string|null;flashcard_id:string|null;source_page:number|null};
export type QuizReview={id:string;title:string;document_id:string;message:string;questions:{id:string;prompt:string;options:string[];correct_index:number;explanation:string|null;source_page:number|null}[]};
const call=<T>(token:string,path:string,method:"GET"|"POST"|"PATCH"|"DELETE"="GET",body?:object)=>request<T>(`/study${path}`,{method,body,accessToken:token,timeoutMs:60000});

export type CurriculumInput=PlanInput & {page_start:number;page_end?:number};
export type CurriculumQuote={draft_id:string;scope_digest:string;document_title:string;page_start:number;page_end:number;text_pages:number[];optional_pages?:number[];chunks:number;input_utf8_bytes:number;maximum_input_utf8_bytes:number;maximum_output_tokens:number;estimated_input_tokens:number;maximum_output_token_budget:number;map_batches:number;reduce_calls:number;generation_calls:number;embedding_calls:number;model:string;approved:boolean};
export type LessonBlock={type:"heading"|"paragraph"|"list"|"formula"|"code"|"table"|"example"|"comparison"|"timeline"|"question"|"summary"|"source_reference";
  text?:string|null;items:string[];rows:string[][];refs:number[];language?:string|null;answer?:string|null;origin?:"pdf"|"ai"|null};
export type Lesson={title:string;kind:"foundation"|"core"|"review";objective?:string|null;explanation?:string|null;concepts:string[];example?:string|null;takeaway?:string|null;check_question?:string|null;check_answer?:string|null;
  blocks?:LessonBlock[];evidence?:{ref:number;page_start:number|null;page_end:number|null;quote:string}[];
  requires:number[];minutes:number;scheduled_for:string|null;sources:{document_id:string;page_start:number;page_end:number}[]};
type TaskLesson=Lesson & {prerequisites:{task_id:string;title:string;completed:boolean}[];requires_quiz:boolean;quiz_attempts:number;quiz_correct:number;quiz_answered:number;review_needed:boolean};
export type LessonEdit={title:string;minutes:number};
export type DraftLesson=Lesson & {lesson_number:number};
export type VerifiedTopic={topic_number:number;title:string;objective:string;summary:string;concepts:string[];evidence:{page_start:number;page_end:number;quote:string}[]};
export type CurriculumIssueCode="invalid_json"|"invalid_structure"|"missing_field"|"unknown_chunk"|"invalid_page"|"source_mismatch"|"missing_topic"|"insufficient_detail"|"invalid_prerequisite";
export type CurriculumDraft={id:string;status:"analyzing"|"completed"|"failed";error:string|null;plan_id:string|null;phase:"map"|"reduce"|"lesson"|"complete"|"interrupted";completed_batches:number;total_batches:number;successful_calls:number;maximum_calls:number;in_flight:boolean;lessons:DraftLesson[];topics:VerifiedTopic[];priority_topics?:number[];validation?:{stage:"map"|"reduce"|"lesson";valid_lessons:number[];issues:{code:CurriculumIssueCode;lesson?:number|null;topic?:number|null;field?:string|null}[]}|null};

export const curriculumApi={
  quote:(token:string,input:CurriculumInput)=>call<CurriculumQuote>(token,"/curricula/quote","POST",input),
  analyze:(token:string,input:CurriculumInput)=>request<CurriculumDraft>("/study/curricula",{method:"POST",body:input,accessToken:token,timeoutMs:120000}),
  draft:(token:string,id:string)=>call<CurriculumDraft>(token,`/curricula/${id}`),
  advance:(token:string,id:string,expectedCalls:number,confirmTopics=false,priorityTopics:number[]=[])=>request<CurriculumDraft>(`/study/curricula/${id}/advance`,{method:"POST",accessToken:token,timeoutMs:135000,body:{expected_successful_calls:expectedCalls,confirm_topics:confirmTopics,...(priorityTopics.length?{priority_topics:priorityTopics}:{})}}),
  preview:(token:string,id:string,lessons:LessonEdit[],order?:number[])=>call<CurriculumDraft>(token,`/curricula/${id}/preview`,"POST",{lessons,order}),
  publish:(token:string,id:string,lessons:LessonEdit[],order?:number[])=>call<Plan>(token,`/curricula/${id}/publish`,"POST",{lessons,order}),
  lesson:(token:string,id:string)=>call<TaskLesson>(token,`/tasks/${id}/lesson`),
  generateLesson:(token:string,id:string,retry=false)=>request<TaskLesson>(`/study/tasks/${id}/lesson${retry?"?retry=true":""}`,{method:"POST",accessToken:token,timeoutMs:135000}),
  flashcards:(token:string,id:string)=>call<string>(token,`/tasks/${id}/flashcards`,"POST"),
};

type LessonAssessment = {task_id:string;title:string;attempts:number;answered:number;correct:number;level:"insufficient"|"review"|"on_track"};
export type Adaptation = {
  fingerprint:string;
  reviews:LessonAssessment[];
  changes:{task_id:string;title:string;old_date:string|null;new_date:string|null;old_minutes:number;new_minutes:number;old_order:number;new_order:number}[];
};

export const studyApi={
  assessments:(token:string,filters:{subjectId?:string;planId?:string}={})=>{
    const query = new URLSearchParams();
    if (filters.subjectId) query.set("subject_id", filters.subjectId);
    if (filters.planId) query.set("plan_id", filters.planId);
    return call<(LessonAssessment & {subject_name:string})[]>(token,`/assessments?${query}`);
  },
  adaptation:(token:string,id:string)=>call<Adaptation>(token,`/plans/${id}/adaptation`),
  applyAdaptation:(token:string,id:string,fingerprint:string)=>call<Plan>(token,`/plans/${id}/adaptation`,"POST",{fingerprint}),
  status:(token:string)=>call<PlannerStatus>(token,"/status"),
  dashboard:(token:string,zone:string)=>call<Dashboard>(token,`/dashboard?timezone=${encodeURIComponent(zone)}`),
  plans:(token:string,offset=0)=>call<Plan[]>(token,`/plans?limit=50&offset=${offset}`),
  plan:(token:string,id:string)=>call<Plan>(token,`/plans/${id}`),
  outline:(token:string,id:string)=>call<PlanOutline>(token,`/plans/${id}/outline`),
  previewCreation:(token:string,input:PlanInput)=>call<PlanPreview>(token,"/plans/preview","POST",input),
  previewUpdate:(token:string,id:string,input:PlanInput & {expected_version:number})=>call<PlanPreview>(token,`/plans/${id}/preview`,"POST",input),
  create:(token:string,input:PlanCommit)=>call<Plan>(token,"/plans","POST",input),
  update:(token:string,id:string,input:PlanCommit & {expected_version:number})=>call<Plan>(token,`/plans/${id}`,"PATCH",input),
  remove:(token:string,id:string)=>call<void>(token,`/plans/${id}`,"DELETE"),
  reschedule:(token:string,id:string,version:number)=>call<Plan>(token,`/plans/${id}/reschedule`,"POST",{expected_version:version}),
  tasks:(token:string,id:string,options:{day?:string;unscheduled?:boolean;unfinished?:boolean;limit?:number;offset?:number}={})=>call<StudyTask[]>(token,`/plans/${id}/tasks?limit=${options.limit??50}&offset=${options.offset??0}${options.day?`&day=${encodeURIComponent(options.day)}`:""}&unscheduled=${options.unscheduled??false}${options.unfinished?"&unfinished=true":""}`),
  task:(token:string,id:string)=>call<StudyTask>(token,`/tasks/${id}`),
  progress:(token:string,id:string,input:ProgressInput)=>call<StudySession>(token,`/tasks/${id}/progress`,"POST",input),
  moveTask:(token:string,id:string,input:{day:string;expected_version:number;request_id:string})=>
    call<StudySession>(token,`/tasks/${id}/reschedule`,"POST",input),
  calendar:(token:string,id:string,start:string,end:string)=>call<CalendarDay[]>(token,`/plans/${id}/calendar?start=${start}&end=${end}`),
  suggestions:(token:string,id:string)=>call<Recommendation[]>(token,`/plans/${id}/suggestions`),
  sessions:(token:string,id:string,offset=0)=>call<StudySession[]>(token,`/plans/${id}/sessions?limit=50&offset=${offset}`),
  quiz:(token:string,id:string,questionId?:string)=>call<QuizReview>(token,`/quizzes/${id}${questionId?`?question_id=${encodeURIComponent(questionId)}`:""}`),
};
