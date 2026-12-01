import { useCallback, useState } from "react";
import { Pressable, Text, View, useWindowDimensions } from "react-native";
import { router } from "expo-router";
import { useAuth } from "../../../auth/AuthContext";
import { PrimaryButton } from "../../../components/PrimaryButton";
import { AppIcon } from "../../../components/AppIcon";
import { libraryApi } from "../../../services/library";
import { chatApi } from "../../../services/chat";
import { colors } from "../../../theme";
import { DocumentCard, Heading, RemoteState, SectionHeading, StudyScreen, ui } from "../components/LibraryUI";
import { SubjectForm } from "../components/SubjectForm";
import { useRemote } from "../hooks/useRemote";

export default function HomeScreen() {
  const { user, signOut, runAuthenticated } = useAuth();
  const { width } = useWindowDimensions();
  const state = useRemote(useCallback(() => runAuthenticated(token => libraryApi.overview(token)), [runAuthenticated]));
  const subjects = useRemote(useCallback(() => runAuthenticated(token => libraryApi.subjects(token)), [runAuthenticated]));
  const activity = useRemote(useCallback(() => runAuthenticated(token => chatApi.conversations(token)), [runAuthenticated]));
  const [adding, setAdding] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  async function logout() {
    if (leaving) return;
    setLeaving(true); setLogoutError(null);
    try { await signOut(); }
    catch (e) { setLogoutError(e instanceof Error ? e.message : "Chưa thể đăng xuất. Vui lòng thử lại."); }
    finally { setLeaving(false); }
  }
  const overview = !state.loading && !state.error ? state.data : null;
  return <StudyScreen>
    <Heading title={`Chào ${user?.display_name ?? "bạn"}!`} subtitle="Chọn một môn học, mở tài liệu và bắt đầu từ câu hỏi của bạn." />
    <RemoteState loading={state.loading} error={state.error} onRetry={() => void state.reload()} />
    {overview ? <>
      <View style={[ui.card, { backgroundColor: colors.primarySoft, borderColor: "#D1E6D8", padding: 20 }]}>
        <Text style={ui.eyebrow}>{overview.subject_count === 0 ? "BẮT ĐẦU VỚI STUDYAI" : "GÓC HỌC TẬP CỦA BẠN"}</Text>
        <Text style={[ui.sectionTitle, { fontSize: 21 }]}>{overview.subject_count === 0 ? "Một môn học. Một PDF. Bắt đầu học." : overview.document_count === 0 ? "Thêm tài liệu đầu tiên để bắt đầu" : "Tiếp tục học từ tài liệu của bạn"}</Text>
        <Text style={ui.muted}>{overview.subject_count === 0 ? "Lưu tài liệu theo môn để đọc, luyện tập và hỏi AI khi dịch vụ sẵn sàng." : "Đọc lại nội dung, tìm lời giải thích hoặc tự kiểm tra kiến thức bằng Quiz."}</Text>
        <View style={{ alignSelf: width >= 600 ? "flex-start" : "stretch" }}><PrimaryButton label={overview.subject_count === 0 ? "Tạo môn học đầu tiên" : overview.document_count === 0 ? "Tải PDF đầu tiên" : "Bắt đầu học"} onPress={() => overview.subject_count === 0 ? setAdding(true) : router.push("/(tabs)/documents")} /></View>
      </View>
      {overview.subject_count === 0 ? <View style={ui.grid}>{[
        ["1", "Tạo môn học", "Ví dụ: Cơ sở dữ liệu"], ["2", "Tải PDF", "Chọn tài liệu từ thiết bị"], ["3", "Hỏi AI", "Chuẩn bị nguồn rồi đặt câu hỏi"],
      ].map(([step,title,description]) => <View key={step} style={[ui.card, { flexBasis: width < 600 ? "100%" : 220, flexGrow: 1, flexDirection: "row", alignItems: "center" }]}><View style={ui.iconTile}><Text style={ui.eyebrow}>{step}</Text></View><View style={{ flex: 1 }}><Text style={ui.cardTitle}>{title}</Text><Text style={ui.caption}>{description}</Text></View></View>)}</View> : <>
        <View style={ui.grid}>{[[overview.subject_count,"Môn học"],[overview.document_count,"Tài liệu PDF"],[overview.ready_document_count,"Đã xử lý"]].map(([count,label]) => <View key={String(label)} style={[ui.card, { flex: 1, minWidth: 85, padding: 12 }]}><Text style={{ fontSize: 23, fontWeight: "600", color: colors.primary }}>{count}</Text><Text style={ui.caption}>{label}</Text></View>)}</View>
        <SectionHeading title="Môn học gần đây" action="Tất cả" onPress={() => router.push("/(tabs)/subjects")} />
        <RemoteState loading={subjects.loading} error={subjects.error} onRetry={() => void subjects.reload()} />
        {!subjects.loading && !subjects.error ? <View style={ui.grid}>{subjects.data?.slice(0,3).map(subject => <Pressable key={subject.id} accessibilityRole="button" onPress={() => router.push({ pathname: "/subjects/[id]", params: { id: subject.id } })} style={[ui.card, { flexBasis: width < 600 ? "100%" : 230, flexGrow: 1 }]}><View style={ui.row}><AppIcon name="book" /><Text style={[ui.cardTitle,{ flex: 1 }]}>{subject.name}</Text><Text style={ui.eyebrow}>→</Text></View><Text style={ui.caption}>{subject.document_count} tài liệu PDF</Text></Pressable>)}</View> : null}
        {overview.document_count > 0 ? <><SectionHeading title="Tài liệu mới thêm" action="Thư viện" onPress={() => router.push("/(tabs)/documents")} />
          {overview.recent_documents.slice(0,3).map(document => <DocumentCard key={document.id} document={document} subjectName={subjects.data?.find(s => s.id === document.subject_id)?.name} onPress={() => router.push({ pathname: "/documents/[id]", params: { id: document.id } })} />)}
        </> : null}
      </>}
    </> : null}
    {overview && overview.document_count > 0 ? <>
      <SectionHeading title="Hội thoại gần đây" action="AI Chat" onPress={() => router.push("/(tabs)/chat")} />
      <RemoteState loading={activity.loading} error={activity.error} onRetry={() => void activity.reload()} />
      {!activity.loading && !activity.error ? activity.data?.length ? activity.data.slice(0,2).map(item => <Pressable key={item.id} accessibilityRole="button" style={ui.card} onPress={() => router.push({ pathname: "/(tabs)/chat", params: { conversationId: item.id } })}><View style={ui.row}><AppIcon name="chat" /><View style={{ flex: 1 }}><Text style={ui.cardTitle}>{item.title}</Text><Text style={ui.caption}>{item.scope_label}</Text></View><Text style={ui.eyebrow}>→</Text></View></Pressable>) : <Text style={ui.muted}>Chưa có hội thoại. Bạn có thể bắt đầu từ một tài liệu đã chuẩn bị cho AI.</Text> : null}
    </> : null}
    {logoutError ? <Text accessibilityRole="alert" style={ui.error}>{logoutError}</Text> : null}
    <View style={[ui.sectionRow, { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12,flexWrap:"wrap" }]}><Text style={[ui.caption,{ flex: 1 }]} numberOfLines={1}>{user?.email}</Text><PrimaryButton label="Tài khoản" secondary onPress={()=>router.push("/profile")}/><PrimaryButton label="Đăng xuất" secondary loading={leaving} onPress={() => void logout()} /></View>
    {adding ? <SubjectForm onClose={() => setAdding(false)} onSave={async input => { await runAuthenticated(token => libraryApi.createSubject(token,input)); await Promise.all([state.reload(),subjects.reload()]); }} /> : null}
  </StudyScreen>;
}
