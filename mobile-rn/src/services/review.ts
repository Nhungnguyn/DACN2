import { request } from "./api";
import type { QuizSummary, QuizResultSummary } from "./documentLearning";

// Existing endpoints also support an unfiltered, owner-scoped listing.
export const reviewApi = {
  quizzes: (token: string, offset = 0) => request<QuizSummary[]>(`/quizzes?limit=50&offset=${offset}`, { method: "GET", accessToken: token }),
  results: (token: string, offset = 0) => request<QuizResultSummary[]>(`/quiz-results?limit=50&offset=${offset}`, { method: "GET", accessToken: token }),
};
