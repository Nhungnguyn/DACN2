import { useCallback, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { router, useLocalSearchParams, type Href } from "expo-router";
import * as DocumentPicker from "expo-document-picker";

import { useAuth } from "../../../auth/AuthContext";
import { PrimaryButton } from "../../../components/PrimaryButton";
import { libraryApi } from "../../../services/library";
import { SubjectForm } from "../components/SubjectForm";
import { DeleteConfirmation, DocumentCard, EmptyState, Heading, RemoteState, SectionHeading, StudyScreen, ui } from "../components/LibraryUI";
import { useRemote, useRemoteList } from "../hooks/useRemote";

export default function SubjectDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { runAuthenticated } = useAuth();
  const metadata = useRemote(useCallback(() => runAuthenticated(token => libraryApi.subject(token, id)), [runAuthenticated, id]));
  const documents = useRemoteList(useCallback((offset: number) => runAuthenticated(token => libraryApi.documents(token, id, offset)), [runAuthenticated, id]));
  const [editing, setEditing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function upload() {
    if (uploading) return;
    setUploading(true); setUploadError(null); setNotice(null);
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: "application/pdf", copyToCacheDirectory: true, multiple: false });
      if (result.canceled) return;
      const asset = result.assets[0];
      if (asset.size !== undefined && asset.size > 20 * 1024 * 1024) throw new Error("Vui lòng chọn PDF tối đa 20 MB.");
      const document = await runAuthenticated(token => libraryApi.upload(token, id, asset));
      setNotice(document.status === "ready" ? `Đã lưu và trích xuất: ${document.title}.` : `Đã lưu PDF. ${document.processing_error ?? "Chưa trích xuất được nội dung."}`);
      await Promise.all([metadata.reload(), documents.reload()]);
    } catch (error) { setUploadError(error instanceof Error ? error.message : "Không thể tải PDF lên."); }
    finally { setUploading(false); }
  }

  return <StudyScreen>
    <Pressable accessibilityRole="button" style={{ minHeight: 44, justifyContent: "center" }} onPress={() => router.canGoBack() ? router.back() : router.replace("/(tabs)/subjects")}><Text style={ui.link}>← Quay lại</Text></Pressable>
    <RemoteState loading={metadata.loading} error={metadata.error} onRetry={() => void metadata.reload()} />
    {!metadata.loading && !metadata.error && metadata.data ? <>
      <View style={[ui.sectionRow,{ flexWrap: "wrap" }]}><Heading title={metadata.data.name} subtitle={metadata.data.description || "Tài liệu và hoạt động học tập của môn học."} /><PrimaryButton label="Sửa môn học" secondary onPress={() => setEditing(true)} disabled={uploading} /></View>
      <Text style={ui.eyebrow}>{metadata.data.document_count} tài liệu · Chỉ bạn có quyền truy cập</Text>
      <PrimaryButton label={uploading ? "Đang tải và kiểm tra PDF…" : "+ Thêm tài liệu PDF"} loading={uploading} onPress={() => void upload()} />
      <Text style={ui.caption}>Chọn PDF có văn bản. Giới hạn mặc định: 20 MB, 200 trang. Kiểm tra và đọc nội dung có thể mất vài giây.</Text>
      {notice ? <Text accessibilityLiveRegion="polite" style={ui.link}>{notice}</Text> : null}
      {uploadError ? <Text accessibilityRole="alert" style={ui.error}>{uploadError}</Text> : null}
      <SectionHeading title="Tài liệu môn học" />
      <RemoteState loading={documents.loading} error={documents.error} onRetry={() => void documents.reload()} />
      {!documents.loading && !documents.error && !documents.data.length ? <EmptyState icon="file" title="Chưa có tài liệu cho môn này" message="Bấm Thêm tài liệu PDF ở trên để chọn file từ thiết bị. Sau khi xử lý, bạn có thể đọc và bắt đầu hỏi AI." /> : null}
      {!documents.loading && !documents.error ? documents.data.map(document => <DocumentCard key={document.id} document={document} onPress={() => router.push(`/documents/${document.id}` as Href)} />) : null}
      {documents.hasMore && !documents.loading ? <PrimaryButton label="Tải thêm tài liệu" secondary onPress={() => void documents.loadMore()} /> : null}
      {!uploading ? <DeleteConfirmation title="Xóa môn học" message="Chỉ xóa được khi môn học không còn tài liệu. Dữ liệu học tập khác sẽ được giữ nguyên." onConfirm={async () => { await runAuthenticated(token => libraryApi.deleteSubject(token, id)); router.replace("/(tabs)/subjects"); }} /> : null}
      {editing ? <SubjectForm initial={metadata.data} onClose={() => setEditing(false)} onSave={async input => { await runAuthenticated(token => libraryApi.updateSubject(token, id, input)); setNotice("Đã cập nhật thông tin môn học."); await metadata.reload(); }} /> : null}
    </> : null}
  </StudyScreen>;
}
