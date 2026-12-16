import { useCallback, useRef, useState, type PropsWithChildren } from "react";
import { Modal, Pressable, ScrollView, Text, TextInput, View, type TextInputProps } from "react-native";
import { router } from "expo-router";
import { useAuth } from "../../auth/AuthContext";
import { PrimaryButton } from "../../components/PrimaryButton";
import { flashcardApi, type CardInput } from "../../services/flashcards";
import { libraryApi, type StudyDocument } from "../../services/library";
import { colors } from "../../theme";
import { DevelopmentNotice, Heading, RemoteState, StudyScreen, ui } from "../library/components/LibraryUI";
import { useRemote, useRemoteList } from "../library/hooks/useRemote";

export function FlashcardGate({ children }: PropsWithChildren) {
  const { runAuthenticated } = useAuth();
  const status = useRemote(useCallback(() => runAuthenticated(token => flashcardApi.status(token)), [runAuthenticated]));
  if ((!status.data && status.loading) || status.error || !status.data?.enabled) return <StudyScreen>
    <Heading title="Thẻ ghi nhớ và ôn tập" />
    <RemoteState loading={status.loading} error={status.error} onRetry={() => void status.reload()} />
    {status.data && !status.data.enabled ? <DevelopmentNotice title="Thẻ ghi nhớ" /> : null}
    <PrimaryButton label="Đến mục Ôn tập" secondary onPress={() => router.replace("/(tabs)/review")} />
  </StudyScreen>;
  return children;
}

export function BackLink() {
  return <Pressable accessibilityRole="button" style={{ minHeight: 44, justifyContent: "center" }} onPress={() => router.canGoBack() ? router.back() : router.replace("/(tabs)/review")}><Text style={ui.link}>← Quay lại</Text></Pressable>;
}

export function Field({ label, value, onChange, maxLength = 2000, multiline = false, editable = true, inputMode }: { label: string; value: string; onChange: (text: string) => void; maxLength?: number; multiline?: boolean; editable?: boolean; inputMode?: TextInputProps["inputMode"] }) {
  return <View style={{ gap: 6 }}><Text style={ui.eyebrow}>{label}</Text><TextInput editable={editable} accessibilityLabel={label} value={value} onChangeText={onChange} maxLength={maxLength} multiline={multiline} inputMode={inputMode} style={[ui.search, multiline && { minHeight: 100, paddingVertical: 14, textAlignVertical: "top" }]} /></View>;
}

export function Choice({ label, active, onPress, disabled = false }: { label: string; active: boolean; onPress: () => void; disabled?: boolean }) {
  return <Pressable disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: active, disabled }} onPress={onPress} style={[ui.card, { minHeight: 48, padding: 12, borderColor: active ? colors.primary : colors.border, backgroundColor: active ? colors.primarySoft : colors.surface, opacity: disabled ? 0.5 : 1, flexGrow: 1 }]}><Text style={active ? ui.eyebrow : ui.muted}>{active ? "✓ " : ""}{label}</Text></Pressable>;
}

export function CardEditor({ subjectId, fixedDocumentId, initial, onSave, onClose }: { subjectId: string; fixedDocumentId: string | null; initial?: CardInput; onSave: (input: CardInput) => Promise<void>; onClose: () => void }) {
  const { runAuthenticated } = useAuth();
  const documents = useRemoteList(useCallback((offset: number) => runAuthenticated(token => libraryApi.documents(token, subjectId, offset)), [runAuthenticated, subjectId]));
  const [question, setQuestion] = useState(initial?.question ?? "");
  const [answer, setAnswer] = useState(initial?.answer ?? "");
  const [topic, setTopic] = useState(initial?.topic ?? "");
  const [documentId, setDocumentId] = useState(initial ? initial.source_document_id : fixedDocumentId);
  const [page, setPage] = useState(initial?.source_page?.toString() ?? "");
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const [error, setError] = useState<string | null>(null);
  async function save() {
    if (saving.current) return;
    if (!question.trim() || !answer.trim()) { setError("Cần nhập câu hỏi và đáp án."); return; }
    if (page && (!/^[1-9]\d*$/.test(page) || !documentId)) { setError("Trang phải là số nguyên dương và có tài liệu nguồn."); return; }
    saving.current = true; setBusy(true); setError(null);
    try {
      const sourcePage = page ? Number(page) : null;
      await onSave({ question: question.trim(), answer: answer.trim(), topic: topic.trim() || null,
        source_document_id: documentId, source_page: sourcePage,
        source_chunk_id: initial?.source_document_id === documentId && initial?.source_page === sourcePage ? initial.source_chunk_id : null });
      onClose();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Không thể lưu thẻ."); }
    finally { saving.current = false; setBusy(false); }
  }
  return <Modal transparent visible animationType="slide" onRequestClose={() => { if (!busy) onClose(); }}>
    <View style={ui.overlay}><View style={[ui.dialog, { maxHeight: "92%" }]}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 14 }}>
      <Heading title="Nội dung thẻ ghi nhớ" />
      <Field label="Câu hỏi" value={question} onChange={setQuestion} multiline editable={!busy} />
      <Field label="Đáp án" value={answer} onChange={setAnswer} multiline maxLength={6000} editable={!busy} />
      <Field label="Chủ đề tự đặt (tùy chọn)" value={topic} onChange={setTopic} maxLength={120} editable={!busy} />
      <Text style={ui.eyebrow}>Tài liệu tham khảo (tùy chọn)</Text>
      <Choice label="Không đính kèm nguồn" active={!documentId} disabled={busy} onPress={() => { setDocumentId(null); setPage(""); }} />
      <RemoteState loading={documents.loading} error={documents.error} onRetry={() => void documents.reload()} />
      {documents.data.filter(item => !fixedDocumentId || item.id === fixedDocumentId).map((item: StudyDocument) => <Choice key={item.id} label={item.title} active={documentId === item.id} disabled={busy} onPress={() => { setDocumentId(item.id); setPage(""); }} />)}
      {documents.hasMore ? <PrimaryButton label="Tải thêm PDF" secondary onPress={() => void documents.loadMore()} /> : null}
      {documentId ? <><Text style={ui.muted}>Đã chọn nguồn. Chỉ điền số trang khi bạn đã kiểm tra trên PDF.</Text><Field label="Trang nguồn (tùy chọn)" value={page} onChange={setPage} maxLength={6} editable={!busy} /></> : null}
      {error ? <Text accessibilityRole="alert" style={ui.error}>{error}</Text> : null}
      <PrimaryButton label="Lưu thẻ" loading={busy} onPress={() => void save()} />
      <PrimaryButton label="Hủy" secondary disabled={busy} onPress={onClose} />
    </ScrollView></View></View>
  </Modal>;
}
