import { useCallback, useRef, useState } from "react";
import { Modal, ScrollView, Text, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import { useAuth } from "../../../auth/AuthContext";
import { PrimaryButton } from "../../../components/PrimaryButton";
import { libraryApi, type StudyDocument } from "../../../services/library";
import { Choice } from "../../flashcards/components";
import { useRemoteList } from "../hooks/useRemote";
import { Heading, RemoteState, ui } from "./LibraryUI";

export function UploadPdfDialog({ onClose, onUploaded, fixedSubjectId }: { onClose: () => void; onUploaded: (document: StudyDocument) => Promise<void>; fixedSubjectId?: string }) {
  const { runAuthenticated } = useAuth();
  const subjects = useRemoteList(useCallback((offset: number) => runAuthenticated(token => libraryApi.subjects(token,offset)), [runAuthenticated]));
  const [chosen, setChosen] = useState<string | null>(null);
  const subjectId = fixedSubjectId ?? chosen ?? subjects.data[0]?.id;
  const [busy, setBusy] = useState(false);
  const flight = useRef(false);
  const [error, setError] = useState<string | null>(null);
  async function upload() {
    if (flight.current || !subjectId) return;
    flight.current = true; setBusy(true); setError(null);
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: "application/pdf", multiple: false, copyToCacheDirectory: true });
      if (result.canceled) return;
      const asset = result.assets[0];
      if (asset.size !== undefined && asset.size > 20 * 1024 * 1024) throw new Error("Vui lòng chọn PDF tối đa 20 MB.");
      const document = await runAuthenticated(token => libraryApi.upload(token,subjectId,asset));
      await onUploaded(document);
      onClose();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Chưa thể tải PDF. Bạn hãy thử lại."); }
    finally { flight.current = false; setBusy(false); }
  }
  return <Modal visible transparent animationType="fade" onRequestClose={() => { if (!busy) onClose(); }}><View style={ui.overlay}><View style={ui.dialog}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12 }}>
    <Heading title="Thêm tài liệu PDF" subtitle={fixedSubjectId ? "PDF sẽ được lưu vào môn đã chọn trong lộ trình." : "Chọn môn học để lưu tài liệu, sau đó chọn PDF từ thiết bị."} />
    {!fixedSubjectId ? <>
    <RemoteState loading={subjects.loading} error={subjects.error} empty={!subjects.data.length ? "Hãy tạo môn học trước khi tải PDF." : undefined} onRetry={() => void subjects.reload()} />
    {subjects.data.map(subject => <Choice key={subject.id} label={subject.name} active={subject.id === subjectId} disabled={busy} onPress={() => setChosen(subject.id)} />)}
    {subjects.hasMore ? <PrimaryButton label="Tải thêm môn học" secondary disabled={busy} onPress={() => void subjects.loadMore()} /> : null}
    </> : null}
    <Text style={ui.caption}>Chọn PDF có văn bản để đọc và hỏi AI. Giới hạn: 20 MB, 100 trang. PDF ảnh scan chưa hỗ trợ nhận dạng chữ.</Text>
    {error ? <Text accessibilityRole="alert" style={ui.error}>{error}</Text> : null}
    <PrimaryButton label={busy ? "Đang tải và kiểm tra PDF…" : "Chọn PDF từ thiết bị"} loading={busy} disabled={!subjectId || (!fixedSubjectId && !!subjects.error)} onPress={() => void upload()} />
    <PrimaryButton label="Đóng" secondary disabled={busy} onPress={onClose} />
  </ScrollView></View></View></Modal>;
}
