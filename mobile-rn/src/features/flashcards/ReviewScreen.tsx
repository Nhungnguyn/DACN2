import { useCallback, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useAuth } from "../../auth/AuthContext";
import { PrimaryButton } from "../../components/PrimaryButton";
import { flashcardApi, type Rating } from "../../services/flashcards";
import { Heading, RemoteState, StudyScreen, ui } from "../library/components/LibraryUI";
import { useRemote } from "../library/hooks/useRemote";
import { BackLink, FlashcardGate } from "./components";
import { cardVersionKey, prepareReview, ratingLabels, type ReviewAttempt } from "./reviewState";

export default function ReviewScreen() { return <FlashcardGate><ReviewSession /></FlashcardGate>; }

function ReviewSession() {
  const { deckId, cardId } = useLocalSearchParams<{ deckId?: string; cardId?: string }>();
  const { runAuthenticated } = useAuth();
  const remote = useRemote(useCallback(async () => {
    if (cardId) return [await runAuthenticated(token => flashcardApi.card(token, cardId))];
    return runAuthenticated(token => flashcardApi.cards(token, { deckId, due: true }));
  }, [runAuthenticated, cardId, deckId]));
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [pending, setPending] = useState<ReviewAttempt | null>(null);
  const [finished, setFinished] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const card = pending?.card ?? (finished ? undefined : remote.data?.[0]);
  const revealed = !!card && revealedKey === cardVersionKey(card);
  async function rate(rating: Rating) {
    if (!card || !revealed || inFlight.current || (pending && pending.input.rating !== rating)) return;
    inFlight.current = true; setBusy(true); setError(null);
    const attempt = pending ?? prepareReview(card, rating);
    setPending(attempt);
    try {
      const result = await runAuthenticated(token => flashcardApi.review(token, attempt.card.id, attempt.input));
      setNotice(`Đã lưu ${ratingLabels[rating]}. Ôn tiếp: ${new Date(result.next_due_at).toLocaleString()}`);
      setPending(null); setRevealedKey(null);
      if (cardId) setFinished(true);
      else await remote.reload();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Chưa xác nhận được lượt ôn. Có thể gửi lại cùng kết quả."); }
    finally { inFlight.current = false; setBusy(false); }
  }
  return <StudyScreen>
    <BackLink /><Heading title="Ôn tập hôm nay" subtitle="Tự trả lời trước, sau đó lật thẻ và đánh giá mức nhớ." />
    <RemoteState loading={remote.loading && !pending} error={pending ? null : remote.error} onRetry={() => { setRevealedKey(null); void remote.reload(); }} />
    {notice ? <Text accessibilityLiveRegion="polite" style={ui.link}>{notice}</Text> : null}
    {!remote.loading && !remote.error && !card ? <View style={ui.card}><Text style={ui.cardTitle}>{cardId ? "Đã hoàn tất lượt ôn thẻ này" : "Đã hết thẻ đến hạn trong lượt này"}</Text><Text style={ui.muted}>Thẻ mới hoặc thẻ đến hạn tiếp theo sẽ xuất hiện khi bạn tải lại.</Text><PrimaryButton label="Kiểm tra thẻ đến hạn" secondary onPress={() => { setFinished(false); setRevealedKey(null); void remote.reload(); }} /></View> : null}
    {card && (pending || (!remote.loading && !remote.error)) ? <>
      <Pressable accessibilityRole="button" accessibilityLabel={revealed ? "Ẩn đáp án" : "Lật thẻ để xem đáp án"} disabled={busy || !!pending} onPress={() => setRevealedKey(revealed ? null : cardVersionKey(card))} style={[ui.card, { minHeight: 260, justifyContent: "center" }]}>
        <Text style={ui.eyebrow}>CÂU HỎI</Text><Text style={ui.title}>{card.question}</Text>
        {revealed ? <><Text style={ui.eyebrow}>ĐÁP ÁN</Text><Text selectable style={ui.cardTitle}>{card.answer}</Text></> : <Text style={ui.link}>Chạm để lật thẻ →</Text>}
      </Pressable>
      {revealed && card.source_document_id ? <PrimaryButton label={`Mở PDF nguồn${card.source_page ? ` · trang ${card.source_page}` : ""}`} secondary onPress={() => router.push({ pathname: "/documents/[id]", params: { id: card.source_document_id! } })} /> : null}
      {revealed ? <View style={ui.row}>{(Object.keys(ratingLabels) as Rating[]).map(rating => <PrimaryButton key={rating} label={ratingLabels[rating]} disabled={busy || !!pending} onPress={() => void rate(rating)} />)}</View> : null}
      {busy ? <Text accessibilityLiveRegion="polite" style={ui.muted}>Đang lưu kết quả ôn…</Text> : null}
      {error ? <Text accessibilityRole="alert" style={ui.error}>{error}</Text> : null}
      {pending && !busy ? <>
        <PrimaryButton label={`Gửi lại kết quả: ${ratingLabels[pending.input.rating]}`} onPress={() => void rate(pending.input.rating)} />
        <PrimaryButton label="Tải lại trạng thái từ máy chủ" secondary onPress={() => { setPending(null); setError(null); setRevealedKey(null); void remote.reload(); }} />
      </> : null}
    </> : null}
    <View style={ui.card}><Text style={ui.muted}>Quên: 10 phút. Khó: tối thiểu 1 ngày, tăng khoảng 1,2 lần. Nhớ: lần đầu 1 ngày, sau đó tối thiểu 3 ngày và tăng 2 lần. Dễ: tối thiểu 4 ngày, tăng 2,5 lần. Khoảng cách tối đa 365 ngày. Đây là lịch ôn gợi ý từ tự đánh giá.</Text></View>
  </StudyScreen>;
}
