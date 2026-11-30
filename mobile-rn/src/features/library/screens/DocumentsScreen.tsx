import { useCallback, useState } from "react";
import { Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { useAuth } from "../../../auth/AuthContext";
import { libraryApi, type StudyDocument } from "../../../services/library";
import { PrimaryButton } from "../../../components/PrimaryButton";
import { colors } from "../../../theme";
import { DocumentCard, EmptyState, Heading, RemoteState, StudyScreen, ui } from "../components/LibraryUI";
import { UploadPdfDialog } from "../components/UploadPdfDialog";
import { useRemoteList } from "../hooks/useRemote";

export default function DocumentsScreen() {
  const { runAuthenticated } = useAuth();
  const documents = useRemoteList(useCallback((offset: number) => runAuthenticated(token => libraryApi.documents(token, undefined, offset)), [runAuthenticated]));
  const subjects = useRemoteList(useCallback((offset: number) => runAuthenticated(token => libraryApi.subjects(token,offset)), [runAuthenticated]));
  const [query, setQuery] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploaded, setUploaded] = useState<StudyDocument | null>(null);
  const filtered = documents.data.filter(document => document.title.toLocaleLowerCase("vi").includes(query.trim().toLocaleLowerCase("vi")));
  const noSubjects = !subjects.loading && !subjects.error && subjects.data.length === 0;
  return <StudyScreen>
    <View style={[ui.sectionRow,{ flexWrap: "wrap" }]}><Heading title="Tài liệu" subtitle="Thêm PDF, đọc và hỏi đáp từ nguồn của bạn." />{subjects.data.length ? <PrimaryButton label="+ Thêm tài liệu PDF" onPress={() => setUploading(true)} /> : null}</View>
    <RemoteState loading={subjects.loading} error={subjects.error} onRetry={() => void subjects.reload()} />
    {noSubjects ? <EmptyState icon="file" title="Tạo môn học trước khi thêm PDF" message="Tài liệu được lưu theo môn để bạn dễ tìm lại và chọn nguồn hỏi AI." action="Đến trang Môn học" onPress={() => router.push("/(tabs)/subjects")} /> : null}
    {uploaded ? <View style={ui.card}><Text accessibilityLiveRegion="polite" style={ui.cardTitle}>{uploaded.status === "ready" ? "PDF đã được xử lý" : uploaded.status === "failed" ? "PDF đã tải lên nhưng chưa đọc được" : "Đã nhận PDF"}</Text><Text style={ui.muted}>{uploaded.title}</Text><PrimaryButton label="Mở tài liệu vừa tải" secondary onPress={() => router.push({ pathname: "/documents/[id]", params: { id: uploaded.id } })} /></View> : null}
    {documents.data.length ? <TextInput accessibilityLabel="Tìm tài liệu" placeholder="Tìm tên tài liệu PDF…" placeholderTextColor={colors.muted} value={query} onChangeText={setQuery} style={ui.search} /> : null}
    <RemoteState loading={documents.loading} error={documents.error} onRetry={() => void documents.reload()} />
    {!documents.loading && !documents.error ? <>
      {!filtered.length && !noSubjects && subjects.data.length ? <EmptyState icon="file" title={query ? "Chưa tìm thấy tài liệu" : "Thư viện đang chờ PDF đầu tiên"} message={query ? "Thử từ khóa khác hoặc tải thêm tài liệu nếu còn trang tiếp theo." : "Chọn một PDF từ thiết bị. Bạn có thể đọc, tạo Quiz hoặc hỏi AI khi nguồn đã sẵn sàng."} action={query ? undefined : "Thêm tài liệu PDF"} onPress={() => setUploading(true)} /> : null}
      {filtered.map(document => <DocumentCard key={document.id} document={document} subjectName={subjects.data.find(subject => subject.id === document.subject_id)?.name} onPress={() => router.push({ pathname: "/documents/[id]", params: { id: document.id } })} />)}
      {documents.hasMore ? <PrimaryButton label="Tải thêm tài liệu" secondary onPress={() => void documents.loadMore()} /> : null}
    </> : null}
    {uploading ? <UploadPdfDialog onClose={() => setUploading(false)} onUploaded={async document => { setUploaded(document); await documents.reload(); }} /> : null}
  </StudyScreen>;
}
