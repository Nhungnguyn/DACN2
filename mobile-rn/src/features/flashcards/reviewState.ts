import type { Card, Rating, ReviewInput } from "../../services/flashcards";

export const ratingLabels: Record<Rating, string> = {
  again: "Quên", hard: "Khó", good: "Nhớ", easy: "Dễ",
};

export type ReviewAttempt = { card: Card; input: ReviewInput };

export const cardVersionKey = (card: Card) => `${card.id}:${card.version}`;

export function prepareReview(card: Card, rating: Rating): ReviewAttempt {
  // Snapshot the card as well as the payload: focus reloads must not retarget retries.
  return { card: { ...card }, input: {
    rating,
    expected_version: card.version,
    request_id: `review_${card.id}_${card.version}_${rating}`,
  } };
}
