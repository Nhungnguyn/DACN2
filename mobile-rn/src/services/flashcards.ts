import { request } from "./api";

export type Deck = { id: string; subject_id: string; document_id: string | null; name: string; description: string; card_count: number; due_count: number; created_at: string; updated_at: string };
export type CardInput = { question: string; answer: string; topic: string | null; source_document_id: string | null; source_chunk_id: string | null; source_page: number | null };
export type Card = CardInput & { id: string; deck_id: string; due_at: string; interval_minutes: number; repetitions: number; lapses: number; version: number; created_at: string; updated_at: string };
export type Rating = "again" | "hard" | "good" | "easy";
export type ReviewInput = { rating: Rating; expected_version: number; request_id: string };
export type Review = { id: string; card_id: string; rating: Rating; card_version: number; question_snapshot: string; previous_due_at: string; next_due_at: string; interval_minutes: number; reviewed_at: string };
export type FlashcardStatus = { enabled: boolean; ai_suggestions_enabled: boolean; message: string };
export type WeaknessGroup = { subject_id: string; subject_name: string; document_id: string; document_title: string; source_page: number | null; answered: number; correct: number; incorrect: number; accuracy: number; sufficient_data: boolean; needs_review: boolean; suggested_cards: Card[] };
export type Weaknesses = { attempt_count: number; total_correct: number; total_incorrect: number; analyzed_attempts: number; skipped_answer_entries: number; attempts_without_details: number; groups: WeaknessGroup[]; notes: string[] };
const call = <T>(token: string, path: string, method: "GET" | "POST" | "PATCH" | "DELETE" = "GET", body?: object) => request<T>(`/flashcards${path}`, { method, accessToken: token, body });

export const flashcardApi = {
  status: (token: string) => call<FlashcardStatus>(token, "/status"),
  decks: (token: string, offset = 0) => call<Deck[]>(token, `/decks?limit=50&offset=${offset}`),
  createDeck: (token: string, input: { name: string; description: string; subject_id: string; document_id: string | null }) => call<Deck>(token, "/decks", "POST", input),
  deck: (token: string, id: string) => call<Deck>(token, `/decks/${id}`),
  updateDeck: (token: string, id: string, input: { name: string; description: string }) => call<Deck>(token, `/decks/${id}`, "PATCH", input),
  deleteDeck: (token: string, id: string) => call<void>(token, `/decks/${id}`, "DELETE"),
  cards: (token: string, options: { deckId?: string; due?: boolean; offset?: number } = {}) => call<Card[]>(token, `/cards?limit=50&offset=${options.offset ?? 0}&due_only=${options.due ?? false}${options.deckId ? `&deck_id=${encodeURIComponent(options.deckId)}` : ""}`),
  card: (token: string, id: string) => call<Card>(token, `/cards/${id}`),
  createCard: (token: string, deckId: string, input: CardInput) => call<Card>(token, `/decks/${deckId}/cards`, "POST", input),
  updateCard: (token: string, id: string, input: CardInput & { expected_version: number }) => call<Card>(token, `/cards/${id}`, "PATCH", input),
  deleteCard: (token: string, id: string) => call<void>(token, `/cards/${id}`, "DELETE"),
  review: (token: string, id: string, input: ReviewInput) => call<Review>(token, `/cards/${id}/reviews`, "POST", input),
  history: (token: string, offset = 0, cardId?: string) => call<Review[]>(token, `/reviews?limit=50&offset=${offset}${cardId ? `&card_id=${encodeURIComponent(cardId)}` : ""}`),
  weaknesses: (token: string, subjectId?: string) => call<Weaknesses>(token, `/weaknesses${subjectId ? `?subject_id=${encodeURIComponent(subjectId)}` : ""}`),
  suggestions: (token: string, id: string) => request<{ cards: CardInput[]; message: string }>(`/flashcards/decks/${id}/suggestions`, { method: "POST", body: { count: 3 }, accessToken: token, timeoutMs: 90000 }),
};
