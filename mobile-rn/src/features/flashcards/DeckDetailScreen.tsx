import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useAuth } from "../../auth/AuthContext";
import { PrimaryButton } from "../../components/PrimaryButton";
import { flashcardApi, type Card, type CardInput } from "../../services/flashcards";
import { DeleteConfirmation, Heading, RemoteState, StudyScreen, ui } from "../library/components/LibraryUI";
import { useRemote, useRemoteList } from "../library/hooks/useRemote";
import { BackLink, CardEditor, Field, FlashcardGate } from "./components";

export default function DeckDetailScreen() { return <FlashcardGate><Detail /></FlashcardGate>; }

function Detail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { runAuthenticated } = useAuth();
  const deck = useRemote(useCallback(() => runAuthenticated(token => flashcardApi.deck(token, id)), [id, runAuthenticated]));
  const cards = useRemoteList(useCallback((offset: number) => runAuthenticated(token => flashcardApi.cards(token, { deckId: id, offset })), [id, runAuthenticated]), 50);
  const status = useRemote(useCallback(() => runAuthenticated(token => flashcardApi.status(token)), [runAuthenticated]));
  const [editingCard, setEditingCard] = useState<Card | null | undefined>(undefined);
  const [editingDeck, setEditingDeck] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<CardInput[]>([]);
  const [draft, setDraft] = useState<CardInput | undefined>();
  const [draftIndex, setDraftIndex] = useState<number | null>(null);
  async function suggest() {
    if (busy) return;
    setBusy(true); setError(null); setNotice(null);
    try { const result = await runAuthenticated(token => flashcardApi.suggestions(token, id)); setSuggestions(result.cards); setNotice(result.message); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Không thể đề xuất thẻ."); }
    finally { setBusy(false); }
  }
  async function saveDeck() {
    if (busy || !name.trim()) return;
    setBusy(true); setError(null);
    try { await runAuthenticated(token => flashcardApi.updateDeck(token, id, { name: name.trim(), description: description.trim() })); setEditingDeck(false); await deck.reload(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Không thể sửa bộ thẻ."); }
    finally { setBusy(false); }
  }
  return <StudyScreen>
    <BackLink />
    <RemoteState loading={deck.loading} error={deck.error} onRetry={() => void deck.reload()} />
    {deck.data ? <>
      <Heading title={deck.data.name} subtitle={deck.data.description || "Luyện nhớ bằng cách tự trả lời trước khi lật thẻ."} />
      <Text style={ui.muted}>{deck.data.card_count} thẻ · {deck.data.due_count} đến hạn</Text>
      <PrimaryButton label="Ôn thẻ đến hạn trong bộ" onPress={() => router.push({ pathname: "/flashcards/review", params: { deckId: id } })} />
      <PrimaryButton label="+ Thêm thẻ thủ công" secondary onPress={() => { setDraft(undefined); setDraftIndex(null); setEditingCard(null); }} />
      <PrimaryButton label="Sửa bộ thẻ" secondary onPress={() => { setName(deck.data!.name); setDescription(deck.data!.description); setEditingDeck(true); }} />
      {editingDeck ? <View style={ui.card}>
        <Field label="Tên bộ thẻ" value={name} onChange={setName} maxLength={120} />
        <Field label="Mô tả" value={description} onChange={setDescription} multiline />
        <PrimaryButton label="Lưu bộ thẻ" loading={busy} onPress={() => void saveDeck()} />
        <PrimaryButton label="Hủy" secondary disabled={busy} onPress={() => setEditingDeck(false)} />
      </View> : null}
      <View style={ui.card}>
        <Text style={ui.cardTitle}>Gợi ý từ PDF</Text>
        <Text style={ui.muted}>{status.data?.ai_suggestions_enabled ? "Gửi tối đa 6 đoạn PDF tới AI đã cấu hình. Thao tác có thể phát sinh phí; đề xuất chưa tự lưu." : "AI đề xuất đang tắt hoặc chưa cấu hình. Bạn vẫn tạo và ôn thẻ thủ công được."}</Text>
        {status.data?.ai_suggestions_enabled ? <PrimaryButton label="Yêu cầu 3 gợi ý AI" loading={busy} onPress={() => void suggest()} /> : null}
        {suggestions.map((item, index) => <View key={`${index}-${item.question}`} style={ui.card}>
          <Text style={ui.cardTitle}>{item.question}</Text><Text style={ui.muted}>{item.answer}</Text><Text style={ui.muted}>Trang nguồn: {item.source_page}</Text>
          <PrimaryButton label="Kiểm tra và lưu đề xuất" secondary onPress={() => { setDraft(item); setDraftIndex(index); setEditingCard(null); }} />
        </View>)}
      </View>
      {notice ? <Text accessibilityLiveRegion="polite" style={ui.link}>{notice}</Text> : null}
      {error ? <Text accessibilityRole="alert" style={ui.error}>{error}</Text> : null}
      <RemoteState loading={cards.loading} error={cards.error} empty={!cards.data.length ? "Bộ thẻ chưa có nội dung." : undefined} onRetry={() => void cards.reload()} />
      {cards.data.map(card => <View key={card.id} style={ui.card}>
        <Text style={ui.cardTitle}>{card.question}</Text>
        {card.topic ? <Text style={ui.eyebrow}>{card.topic}</Text> : null}
        <Text style={ui.muted}>Ôn tiếp: {new Date(card.due_at).toLocaleString()}</Text>
        <PrimaryButton label="Lật thẻ và ôn" secondary onPress={() => router.push({ pathname: "/flashcards/review", params: { cardId: card.id } })} />
        <PrimaryButton label="Sửa thẻ" secondary onPress={() => { setDraft(undefined); setDraftIndex(null); setEditingCard(card); }} />
        <PrimaryButton label="Lịch sử thẻ" secondary onPress={() => router.push({ pathname: "/flashcards/history", params: { cardId: card.id } })} />
        <DeleteConfirmation title="Xóa thẻ" message="Thẻ và lịch sử ôn của thẻ sẽ bị xóa. Các tài liệu PDF vẫn giữ nguyên." onConfirm={async () => { await runAuthenticated(token => flashcardApi.deleteCard(token, card.id)); await Promise.all([cards.reload(), deck.reload()]); }} />
      </View>)}
      {cards.hasMore ? <PrimaryButton label="Tải thêm thẻ" secondary onPress={() => void cards.loadMore()} /> : null}
      <DeleteConfirmation title="Xóa bộ thẻ" message="Bộ thẻ, tất cả thẻ và lịch sử ôn trong bộ sẽ bị xóa. Không xóa môn học hoặc PDF." onConfirm={async () => { await runAuthenticated(token => flashcardApi.deleteDeck(token, id)); router.replace("/(tabs)/flashcards"); }} />
      {editingCard !== undefined ? <CardEditor subjectId={deck.data.subject_id} fixedDocumentId={deck.data.document_id} initial={editingCard ?? draft} onClose={() => setEditingCard(undefined)} onSave={async input => {
        if (editingCard) await runAuthenticated(token => flashcardApi.updateCard(token, editingCard.id, { ...input, expected_version: editingCard.version }));
        else await runAuthenticated(token => flashcardApi.createCard(token, id, input));
        if (draftIndex !== null) setSuggestions(items => items.filter((_, index) => index !== draftIndex));
        setNotice("Đã lưu thẻ. Thẻ được đưa vào lịch ôn hiện tại.");
        await Promise.all([cards.reload(), deck.reload()]);
      }} /> : null}
    </> : null}
  </StudyScreen>;
}
