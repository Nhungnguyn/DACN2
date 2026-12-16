import { useCallback } from "react";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import { useAuth } from "../../../auth/AuthContext";
import { PrimaryButton } from "../../../components/PrimaryButton";
import { libraryApi, type StudyDocument } from "../../../services/library";
import { documentState } from "../presentation";
import { useRemote, useRemoteList } from "../hooks/useRemote";
import { formatFileSize, Heading, RemoteState, ui } from "./LibraryUI";

export function canUseQuizSource(document: StudyDocument) {
  return document.status === "ready" && document.chunk_count > 0;
}

export function QuizSourcePicker({ onChoose, onClose }: {
  onChoose: (document: StudyDocument) => void;
  onClose: () => void;
}) {
  const { runAuthenticated } = useAuth();
  const documents = useRemoteList(useCallback((offset: number) =>
    runAuthenticated(token => libraryApi.documents(token, undefined, offset)), [runAuthenticated]));
  const subjects = useRemote(useCallback(async () => {
    const names = new Map<string, string>();
    for (let offset = 0; ; offset += 100) {
      const page = await runAuthenticated(token => libraryApi.subjects(token, offset));
      for (const subject of page) names.set(subject.id, subject.name);
      if (page.length < 100) return names;
    }
  }, [runAuthenticated]));
  const usable = documents.data.some(canUseQuizSource);
  return <Modal visible transparent animationType="fade" onRequestClose={onClose}>
    <View style={[ui.overlay, { padding: 12 }]}>
      <View accessibilityViewIsModal style={[ui.dialog, { padding: 16 }]}>
        <Heading title="Chọn PDF để tạo đề" subtitle="Chọn tài liệu đã có văn bản để dùng làm nguồn câu hỏi." />
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8 }}>
          <RemoteState loading={documents.loading} error={documents.error} onRetry={() => void documents.reload()} />
          {!documents.loading && !documents.error && !documents.hasMore && !usable
            ? <Text style={ui.muted}>Chưa có PDF đã trích xuất văn bản để tạo đề.</Text> : null}
          {!documents.error ? documents.data.map(document => {
            const eligible = canUseQuizSource(document);
            const subject = subjects.data?.get(document.subject_id);
            const repeatedTitle = documents.data.some(item => item.id !== document.id && item.title === document.title);
            const uploaded = repeatedTitle ? new Date(document.created_at).toLocaleString("vi-VN", {
              dateStyle: "short", timeStyle: "short",
            }) : null;
            const details = [subject, document.page_count ? `${document.page_count} trang` : null,
              repeatedTitle ? formatFileSize(document.size_bytes) : null, uploaded,
              eligible ? null : document.status === "ready" ? "Chưa có văn bản" : documentState(document).label]
              .filter(Boolean).join(" · ");
            return <Pressable key={document.id} accessibilityRole="button"
              accessibilityLabel={`Dùng PDF ${document.title}${repeatedTitle ? ` · ${details}` : ""}`}
              accessibilityState={{ disabled: !eligible || documents.loading }} disabled={!eligible || documents.loading}
              onPress={() => onChoose(document)} style={[ui.card, { minHeight: 52, gap: 4 }]}>
              <Text style={eligible ? ui.cardTitle : ui.muted}>{document.title}</Text>
              {details ? <Text style={ui.caption}>{details}</Text> : null}
            </Pressable>;
          }) : null}
          {documents.hasMore && !documents.error ? <PrimaryButton label="Tải thêm PDF" secondary
            disabled={documents.loading} onPress={() => void documents.loadMore()} /> : null}
        </ScrollView>
        <PrimaryButton label="Đóng" secondary onPress={onClose} />
      </View>
    </View>
  </Modal>;
}
