import { request } from "./api";

export type PageRange={page_start?:number;page_end?:number};
export type SummarySource={chunk_id:string;page_start:number;page_end:number};
export type DocumentSummary={id:string;document_id:string;document_title:string;page_start:number;page_end:number;text_pages:number[];pages_without_text:number[];status:string;phase:string;completed_batches:number;total_batches:number;successful_calls:number;maximum_calls:number;model:string;sections:{text:string;sources:SummarySource[]}[];error:string|null;message:string};
export type QuestionInput={prompt:string;options:string[];correct_index:number;explanation:string|null;source_page:number|null};
export type QuizInput={document_id:string;title:string;questions:QuestionInput[];task_id?:string};
export type QuizSummary={id:string;document_id:string;title:string;question_count:number;created_at:string;task_id?:string|null};
export type QuizExam={quiz:QuizSummary;revision:string;submission_id:string;questions:{id:string;prompt:string;options:string[];source_page:number|null}[]};
export type QuizSubmission={request_id:string;revision:string;answers:Record<string,number>};
export type QuizPracticeFeedback={question_id:string;selected_index:number;correct_index:number;is_correct:boolean;explanation:string|null;source_page:number|null};
export type QuizResultSummary={id:string;quiz_id:string;document_id:string;quiz_title:string;score:number;total:number;percentage:number;completed_at:string;snapshot_available:boolean;correct_count?:number;wrong_count?:number;incorrect_count?:number|null;unanswered_count?:number|null};
export type QuizResult=QuizResultSummary & {task_id?:string|null;questions:(QuestionInput & {id:string;selected_index:number|null;is_correct:boolean})[];message:string};
const call=<T>(token:string,path:string,method:"GET"|"POST"="GET",body?:object)=>request<T>(path,{method,accessToken:token,body,timeoutMs:90000});

export const learningApi={
  summaries:(token:string,documentId:string)=>call<DocumentSummary[]>(token,`/documents/${documentId}/summaries`),
  startSummary:(token:string,documentId:string,range:PageRange)=>call<DocumentSummary>(token,`/documents/${documentId}/summaries`,"POST",range),
  summary:(token:string,id:string)=>call<DocumentSummary>(token,`/summaries/${id}`),
  advanceSummary:(token:string,id:string,expectedCalls?:number)=>call<DocumentSummary>(token,`/summaries/${id}/advance`,"POST",expectedCalls===undefined?undefined:{expected_successful_calls:expectedCalls}),
  quizzes:(token:string,documentId:string,offset=0)=>call<QuizSummary[]>(token,`/quizzes?document_id=${documentId}&limit=50&offset=${offset}`),
  createQuiz:(token:string,input:QuizInput)=>call<QuizSummary>(token,"/quizzes","POST",input),
  reviseQuiz:(token:string,id:string,input:QuizInput)=>call<QuizSummary>(token,`/quizzes/${id}/revisions`,"POST",input),
  generateQuiz:(token:string,documentId:string,input:PageRange & {count:number;task_id?:string;chapter_task_id?:string;review_result_id?:string})=>call<{document_id:string;questions:QuestionInput[];message:string}>(token,`/documents/${documentId}/quiz-suggestions`,"POST",input),
  exam:(token:string,id:string)=>call<QuizExam>(token,`/quizzes/${id}`),
  checkPractice:(token:string,id:string,revision:string,questionId:string,selectedIndex:number)=>
    call<QuizPracticeFeedback>(token,`/quizzes/${id}/practice/check`,"POST",{
      revision,question_id:questionId,selected_index:selectedIndex,
    }),
  author:(token:string,id:string)=>call<QuizInput>(token,`/quizzes/${id}/author`),
  submit:(token:string,id:string,input:QuizSubmission)=>call<QuizResult>(token,`/quizzes/${id}/submissions`,"POST",input),
  results:(token:string,quizId:string,offset=0)=>call<QuizResultSummary[]>(token,`/quiz-results?quiz_id=${quizId}&limit=50&offset=${offset}`),
  result:(token:string,id:string,wrongOnly=false)=>call<QuizResult>(token,`/quiz-results/${id}?wrong_only=${wrongOnly}`),
};
