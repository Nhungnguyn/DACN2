import { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useAuth } from "../../auth/AuthContext";
import { PrimaryButton } from "../../components/PrimaryButton";
import { flashcardApi, type Card, type Rating } from "../../services/flashcards";
import { Progress, RemoteState, ScreenTopBar, StudyScreen, ui } from "../library/components/LibraryUI";
import { useRemote } from "../library/hooks/useRemote";
import { FlashcardGate } from "./components";
import { cardVersionKey, prepareReview, ratingLabels, type ReviewAttempt } from "./reviewState";
import { colors } from "../../theme";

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
  const [position, setPosition] = useState(0);
  const [reviewed, setReviewed] = useState<string[]>([]);
  const cards = remote.data ?? [];
  const index = Math.max(0, Math.min(position, cards.length - 1));
  const card = pending?.card ?? (finished ? undefined : cards[index]);
  const revealed = !!card && revealedKey === cardVersionKey(card);
  const remaining = cards.filter(item => !reviewed.includes(item.id)).length;
  async function rate(rating: Rating) {
    if (!card || !revealed || inFlight.current || (pending && pending.input.rating !== rating)) return;
    inFlight.current = true; setBusy(true); setError(null);
    const attempt = pending ?? prepareReview(card, rating);
    setPending(attempt);
    try {
      const result = await runAuthenticated(token => flashcardApi.review(token, attempt.card.id, attempt.input));
      setNotice(`Đã lưu ${ratingLabels[rating]}. Ôn tiếp: ${new Date(result.next_due_at).toLocaleString("vi-VN")}`);
      setReviewed(ids => ids.includes(attempt.card.id) ? ids : [...ids, attempt.card.id]);
      setPending(null); setRevealedKey(null);
      if (cardId) setFinished(true);
      else await remote.reload();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Chưa xác nhận được lượt ôn. Có thể gửi lại cùng kết quả."); }
    finally { inFlight.current = false; setBusy(false); }
  }
  return <StudyScreen reading branded={false}>
    <ScreenTopBar title="Thẻ ghi nhớ" />
    <RemoteState loading={remote.loading && !pending} error={pending ? null : remote.error} onRetry={() => { setRevealedKey(null); void remote.reload(); }} />
    {notice ? <Text accessibilityLiveRegion="polite" style={ui.link}>{notice}</Text> : null}
    {!remote.loading && !remote.error && !card ? <View style={ui.card}><Text style={ui.cardTitle}>{cardId ? "Đã hoàn tất lượt ôn thẻ này" : "Đã hết thẻ đến hạn trong lượt này"}</Text><Text style={ui.muted}>Thẻ mới hoặc thẻ đến hạn tiếp theo sẽ xuất hiện khi bạn tải lại.</Text><PrimaryButton label="Kiểm tra thẻ đến hạn" secondary onPress={() => { setFinished(false); setRevealedKey(null); void remote.reload(); }} /></View> : null}
    {card && (pending || (!remote.loading && !remote.error)) ? <>
      <FlipCard key={cardVersionKey(card)} card={card} revealed={revealed} disabled={busy || !!pending}
        onFlip={() => setRevealedKey(revealed ? null : cardVersionKey(card))}/>
      <View style={styles.progress}>
        <View style={cardId?styles.singlePosition:styles.navigation}>
          {!cardId?<PrimaryButton label="← Thẻ trước" secondary disabled={index===0||busy||!!pending} onPress={()=>{setPosition(index-1);setRevealedKey(null);}}/>:null}
          <Text style={styles.position}>Thẻ {index + 1}/{cards.length}</Text>
          {!cardId?<PrimaryButton label="Thẻ tiếp →" secondary disabled={index+1>=cards.length||busy||!!pending} onPress={()=>{setPosition(index+1);setRevealedKey(null);}}/>:null}
        </View>
        <Progress value={100 * reviewed.length / Math.max(1, reviewed.length + remaining)} label="Tiến độ lượt ôn"/>
        <Text style={styles.reviewed}>Đã ôn {reviewed.length} thẻ trong lượt này</Text>
      </View>
      {revealed && card.source_document_id ? <PrimaryButton label={`Mở PDF nguồn${card.source_page ? ` · trang ${card.source_page}` : ""}`} secondary onPress={() => router.push({ pathname: "/documents/[id]", params: { id: card.source_document_id! } })} /> : null}
      {revealed ? <View style={ui.row}>{(Object.keys(ratingLabels) as Rating[]).map(rating => <PrimaryButton key={rating}
        label={rating==="good"?"Đã nhớ":rating==="again"?"Cần ôn tập":ratingLabels[rating]}
        secondary={rating!=="good"} disabled={busy || !!pending} onPress={() => void rate(rating)} />)}</View> : null}
      {busy ? <Text accessibilityLiveRegion="polite" style={ui.muted}>Đang lưu kết quả ôn…</Text> : null}
      {error ? <Text accessibilityRole="alert" style={ui.error}>{error}</Text> : null}
      {pending && !busy ? <>
        <PrimaryButton label={`Gửi lại kết quả: ${ratingLabels[pending.input.rating]}`} onPress={() => void rate(pending.input.rating)} />
        <PrimaryButton label="Tải lại trạng thái từ máy chủ" secondary onPress={() => { setPending(null); setError(null); setRevealedKey(null); void remote.reload(); }} />
      </> : null}
    </> : null}
    <View style={ui.row}><PrimaryButton label="Lịch sử ôn tập" secondary onPress={() => router.push("/flashcards/history")} /></View>
  </StudyScreen>;
}

function FlipCard({ card, revealed, disabled, onFlip }: { card: Card; revealed: boolean; disabled: boolean; onFlip: () => void }) {
  const [turn] = useState(() => new Animated.Value(1));
  const reduceMotion = useRef(false);
  const flipping = useRef(false);
  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (active) reduceMotion.current = value; }).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", value => { reduceMotion.current = value; });
    return () => { active = false; subscription?.remove(); turn.stopAnimation(); };
  }, [turn]);
  function flip() {
    if (flipping.current) return;
    if (reduceMotion.current) { onFlip(); return; }
    flipping.current = true;
    const useNativeDriver = Platform.OS !== "web";
    Animated.timing(turn, { toValue: 0.08, duration: 90, useNativeDriver }).start(({ finished }) => {
      if (!finished) { flipping.current = false; return; }
      onFlip();
      Animated.timing(turn, { toValue: 1, duration: 110, useNativeDriver }).start(() => { flipping.current = false; });
    });
  }
  return <View style={styles.deck}>
    <View style={[ui.card,styles.face]}>
      <Text style={styles.faceTag}>Mặt trước</Text>
      <Text selectable style={styles.faceText}>{card.question}</Text>
    </View>
    <Animated.View style={{ transform: [{ scaleX: turn }] }}>
      <Pressable accessibilityRole="button" accessibilityLabel={revealed ? "Ẩn đáp án" : "Lật thẻ để xem đáp án"}
        disabled={disabled} onPress={flip} style={[ui.card,styles.face,styles.answerFace]}>
        <Text style={styles.faceTag}>Mặt sau</Text>
        {revealed?<><Text selectable style={styles.answerText}>{card.answer}</Text><Text style={ui.caption}>Chạm để ẩn đáp án</Text></>:<Text style={ui.caption}>Chạm để xem đáp án</Text>}
      </Pressable>
    </Animated.View>
    <PrimaryButton label={revealed?"Ẩn đáp án":"Lật thẻ"} secondary={revealed} disabled={disabled} onPress={flip}/>
  </View>;
}

const styles=StyleSheet.create({
  progress:{gap:8},
  position:{flexShrink:1,textAlign:"center",color:colors.text,fontSize:13,lineHeight:18,fontWeight:"700"},
  navigation:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:4},
  singlePosition:{alignItems:"center"},
  reviewed:{...ui.caption,textAlign:"center"},
  deck:{backgroundColor:"#E9EFF9",borderRadius:20,padding:8,gap:8},
  face:{minHeight:155,justifyContent:"center",alignItems:"center",padding:16,borderRadius:16,gap:13},
  answerFace:{backgroundColor:"#FCFEFF"},
  faceTag:{fontSize:12,lineHeight:18,fontWeight:"700",color:colors.blue,backgroundColor:colors.blueSoft,borderRadius:12,paddingHorizontal:10,paddingVertical:3},
  faceText:{textAlign:"center",fontSize:20,lineHeight:28,fontWeight:"700",color:colors.text},
  answerText:{textAlign:"center",fontSize:17,lineHeight:24,color:colors.text},
});
