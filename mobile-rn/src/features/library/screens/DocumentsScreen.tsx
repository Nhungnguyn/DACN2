import { useCallback, useState } from "react";
import { Text, TextInput, View, useWindowDimensions } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useAuth } from "../../../auth/AuthContext";
import { libraryApi, type StudyDocument } from "../../../services/library";
import { PrimaryButton } from "../../../components/PrimaryButton";
import { colors } from "../../../theme";
import { DocumentCard, EmptyState, Heading, RemoteState, SectionHeading, StudyScreen, ui } from "../components/LibraryUI";
import { UploadPdfDialog } from "../components/UploadPdfDialog";
import { useRemoteList } from "../hooks/useRemote";
import { Choice } from "../../flashcards/components";
import { SubjectForm } from "../components/SubjectForm";

export default function DocumentsScreen() {
  const { runAuthenticated } = useAuth();
  const { add } = useLocalSearchParams<{ add?: string }>();
  const { width } = useWindowDimensions();
  const [subjectId, setSubjectId] = useState<string | undefined>();
  const documents = useRemoteList(useCallback((offset: number) => runAuthenticated(token => libraryApi.documents(token, subjectId, offset)), [runAuthenticated, subjectId]));
  const subjects = useRemoteList(useCallback((offset: number) => runAuthenticated(token => libraryApi.subjects(token,offset)), [runAuthenticated]));
  const [query, setQuery] = useState("");
  const [uploading, setUploading] = useState(false);
  const [addingSubject, setAddingSubject] = useState(false);
  const [uploaded, setUploaded] = useState<StudyDocument | null>(null);
  const filtered = documents.data.filter(document => (!subjectId || document.subject_id === subjectId) &&
    document.title.toLocaleLowerCase("vi").includes(query.trim().toLocaleLowerCase("vi")));
  const noSubjects = !subjects.loading && !subjects.error && subjects.data.length === 0;
  const openFromHome = add === "1" && !subjects.loading && !subjects.error;
  const uploadedInFilter = uploaded && (!subjectId || uploaded.subject_id === subjectId) ? uploaded : null;
  function closeAdd() {
    setAddingSubject(false);
    setUploading(false);
    if (add === "1") router.setParams({ add: "" });
  }
  return <StudyScreen>
    <View style={[ui.sectionRow,{ flexWrap: "wrap" }]}><Heading title="Tài liệu" subtitle="Thêm PDF, đọc và hỏi đáp từ nguồn của bạn." />{subjects.data.length ? <PrimaryButton label="+ Thêm tài liệu PDF" onPress={() => setUploading(true)} /> : null}</View>
    <RemoteState loading={subjects.loading} error={subjects.error} onRetry={() => void subjects.reload()} />
    {noSubjects ? <EmptyState icon="file" title="Tạo môn học trước khi thêm PDF" message="Chọn tên môn để lưu và tìm lại tài liệu dễ hơn." action="Tạo môn học đầu tiên" onPress={() => setAddingSubject(true)} /> : null}
    {subjects.data.length ? <View style={ui.card}>
      <SectionHeading title="Môn học" action="Quản lý môn" onPress={() => router.push("/(tabs)/subjects")} />
      <View style={ui.row}>
        <Choice label="Tất cả tài liệu" active={!subjectId} onPress={() => setSubjectId(undefined)} />
        {subjects.data.map(subject => <Choice key={subject.id} label={subject.name} active={subjectId === subject.id} onPress={() => setSubjectId(subject.id)} />)}
      </View>
      {subjects.hasMore ? <PrimaryButton label="Tải thêm môn học" secondary onPress={() => void subjects.loadMore()} /> : null}
      {subjectId ? <PrimaryButton label="Chi tiết môn đã chọn" secondary onPress={() => router.push({ pathname: "/subjects/[id]", params: { id: subjectId } })} /> : null}
    </View> : null}
    {uploadedInFilter ? <View style={ui.card}><Text accessibilityLiveRegion="polite" style={ui.cardTitle}>{uploadedInFilter.status === "ready" ? "PDF đã được xử lý" : uploadedInFilter.status === "failed" ? "PDF đã tải lên nhưng chưa đọc được" : "Đã nhận PDF"}</Text><Text style={ui.muted}>{uploadedInFilter.title}</Text><PrimaryButton label="Mở tài liệu vừa tải" secondary onPress={() => router.push({ pathname: "/documents/[id]", params: { id: uploadedInFilter.id } })} /></View> : null}
    {documents.data.length ? <TextInput accessibilityLabel="Tìm tài liệu" placeholder="Tìm tên tài liệu PDF…" placeholderTextColor={colors.muted} value={query} onChangeText={setQuery} style={ui.search} /> : null}
    <RemoteState loading={documents.loading} error={documents.error} onRetry={() => void documents.reload()} />
    {!documents.loading && !documents.error ? <>
      {!filtered.length && !noSubjects && subjects.data.length ? <EmptyState icon="file" title={query ? "Chưa tìm thấy tài liệu" : "Chưa có PDF trong mục này"} message={query ? "Thử từ khóa khác hoặc tải thêm tài liệu nếu còn trang tiếp theo." : "Chọn một PDF từ thiết bị để bắt đầu."} /> : null}
      <View style={ui.grid}>{filtered.map(document => <View key={document.id} style={{flexBasis:width<768?"100%":"46%",flexGrow:1}}><DocumentCard document={document} subjectName={subjects.data.find(subject => subject.id === document.subject_id)?.name} onPress={() => router.push({ pathname: "/documents/[id]", params: { id: document.id } })} /></View>)}</View>
      {documents.hasMore ? <PrimaryButton label="Tải thêm tài liệu" secondary onPress={() => void documents.loadMore()} /> : null}
    </> : null}
    {addingSubject || (openFromHome && noSubjects) ? <SubjectForm onClose={closeAdd} onSave={async input => {
      await runAuthenticated(token => libraryApi.createSubject(token, input));
      await subjects.reload();
    }} /> : null}
    {uploading || (openFromHome && !noSubjects) ? <UploadPdfDialog fixedSubjectId={subjectId} onClose={closeAdd} onUploaded={async document => { setUploaded(document); await documents.reload(); }} /> : null}
  </StudyScreen>;
}
