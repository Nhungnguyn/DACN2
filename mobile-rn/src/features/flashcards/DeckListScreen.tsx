import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { router } from "expo-router";
import { useAuth } from "../../auth/AuthContext";
import { PrimaryButton } from "../../components/PrimaryButton";
import { flashcardApi } from "../../services/flashcards";
import { libraryApi } from "../../services/library";
import { Heading, RemoteState, StudyScreen, ui } from "../library/components/LibraryUI";
import { useRemoteList } from "../library/hooks/useRemote";
import { Choice, Field, FlashcardGate } from "./components";

export default function DeckListScreen() { return <FlashcardGate><DeckList /></FlashcardGate>; }

function DeckList() {
  const { runAuthenticated } = useAuth();
  const decks = useRemoteList(useCallback((offset: number) => runAuthenticated(token => flashcardApi.decks(token, offset)), [runAuthenticated]), 50);
  const subjects = useRemoteList(useCallback((offset: number) => runAuthenticated(token => libraryApi.subjects(token, offset)), [runAuthenticated]));
  const [adding, setAdding] = useState(false);
  const [subjectId, setSubjectId] = useState<string | null>(null);
  const [documentId, setDocumentId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const documents = useRemoteList(useCallback((offset: number) => subjectId ? runAuthenticated(token => libraryApi.documents(token, subjectId, offset)) : Promise.resolve([]), [subjectId, runAuthenticated]));
  async function create() {
    if (busy) return;
    if (!subjectId || !name.trim()) { setError("Chọn môn học và nhập tên bộ thẻ."); return; }
    setBusy(true); setError(null);
    try {
      const deck = await runAuthenticated(token => flashcardApi.createDeck(token, { name: name.trim(), description: description.trim(), subject_id: subjectId, document_id: documentId }));
      setAdding(false); setName(""); setDescription("");
      router.push({ pathname: "/flashcards/decks/[id]", params: { id: deck.id } });
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Không thể tạo bộ thẻ."); }
    finally { setBusy(false); }
  }
  return <StudyScreen>
    <Heading title="Học bằng Flashcard" subtitle="Tự tạo thẻ, nhớ chủ động và ôn đúng lúc." />
    <PrimaryButton label="Ôn tập hôm nay" onPress={() => router.push("/flashcards/review")} />
    <View style={ui.row}><PrimaryButton label="Lịch sử ôn" secondary onPress={() => router.push("/flashcards/history")} /><PrimaryButton label="Điểm cần ôn" secondary onPress={() => router.push("/flashcards/weaknesses")} /></View>
    <PrimaryButton label={adding ? "Đóng form tạo bộ thẻ" : "+ Tạo bộ Flashcard"} secondary disabled={busy} onPress={() => setAdding(!adding)} />
    {adding ? <View style={ui.card}>
      <Field label="Tên bộ thẻ" value={name} onChange={setName} maxLength={120} />
      <Field label="Mô tả" value={description} onChange={setDescription} multiline />
      <Text style={ui.eyebrow}>Chọn môn học</Text>
      <RemoteState loading={subjects.loading} error={subjects.error} empty={!subjects.data.length ? "Hãy tạo môn học trước." : undefined} onRetry={() => void subjects.reload()} />
      {subjects.data.map(item => <Choice key={item.id} label={item.name} active={subjectId === item.id} onPress={() => { setSubjectId(item.id); setDocumentId(null); }} />)}
      {subjects.hasMore ? <PrimaryButton label="Tải thêm môn" secondary onPress={() => void subjects.loadMore()} /> : null}
      {subjectId ? <>
        <Choice label="Cả môn học" active={!documentId} onPress={() => setDocumentId(null)} />
        <RemoteState loading={documents.loading} error={documents.error} onRetry={() => void documents.reload()} />
        {documents.data.map(item => <Choice key={item.id} label={`PDF: ${item.title}`} active={documentId === item.id} onPress={() => setDocumentId(item.id)} />)}
        {documents.hasMore ? <PrimaryButton label="Tải thêm PDF" secondary onPress={() => void documents.loadMore()} /> : null}
      </> : null}
      {error ? <Text accessibilityRole="alert" style={ui.error}>{error}</Text> : null}
      <PrimaryButton label="Tạo bộ thẻ" loading={busy} onPress={() => void create()} />
    </View> : null}
    <RemoteState loading={decks.loading} error={decks.error} empty={!decks.data.length ? "Chưa có bộ Flashcard. Tạo bộ đầu tiên để bắt đầu." : undefined} onRetry={() => void decks.reload()} />
    {decks.data.map(deck => <View key={deck.id} style={ui.card}>
      <Heading title={deck.name} subtitle={deck.description || undefined} />
      <Text style={ui.muted}>{deck.card_count} thẻ · {deck.due_count} đến hạn</Text>
      <PrimaryButton label="Mở bộ thẻ" secondary onPress={() => router.push({ pathname: "/flashcards/decks/[id]", params: { id: deck.id } })} />
    </View>)}
    {decks.hasMore ? <PrimaryButton label="Tải thêm bộ thẻ" secondary onPress={() => void decks.loadMore()} /> : null}
  </StudyScreen>;
}
