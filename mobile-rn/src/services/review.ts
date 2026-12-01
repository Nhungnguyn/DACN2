import { request } from "./api";
import type { QuizSummary, QuizResultSummary } from "./documentLearning";

export type QuizStatistics={attempt_count:number;total_questions:number;total_correct:number;total_incorrect:number;accuracy_percentage:number|null;topics_supported:boolean;message:string;subjects:{subject_id:string;subject_name:string;attempt_count:number;total_questions:number;total_correct:number;total_incorrect:number;accuracy_percentage:number;last_practiced_at:string}[]};

// Existing endpoints also support an unfiltered, owner-scoped listing.
export const reviewApi = {
  statistics:(token:string,subjectId?:string)=>request<QuizStatistics>(`/quiz-statistics${subjectId?`?subject_id=${encodeURIComponent(subjectId)}`:""}`,{method:"GET",accessToken:token}),
  quizzes: (token: string, offset = 0) => request<QuizSummary[]>(`/quizzes?limit=50&offset=${offset}`, { method: "GET", accessToken: token }),
  results: (token: string, offset = 0) => request<QuizResultSummary[]>(`/quiz-results?limit=50&offset=${offset}`, { method: "GET", accessToken: token }),
};
