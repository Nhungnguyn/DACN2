import { useCallback, useState } from "react";
import { Pressable, Text, TextInput, View, useWindowDimensions } from "react-native";
import { router } from "expo-router";
import { useAuth } from "../../../auth/AuthContext";
import { PrimaryButton } from "../../../components/PrimaryButton";
import { AppIcon } from "../../../components/AppIcon";
import { libraryApi } from "../../../services/library";
import { colors } from "../../../theme";
import { useRemoteList } from "../hooks/useRemote";
import { SubjectForm } from "../components/SubjectForm";
import { EmptyState, Heading, RemoteState, StudyScreen, ui } from "../components/LibraryUI";

export default function SubjectsScreen() {
  const { runAuthenticated } = useAuth();
  const { width } = useWindowDimensions();
  const list = useRemoteList(useCallback((offset: number) => runAuthenticated(token => libraryApi.subjects(token, offset)), [runAuthenticated]));
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const filtered = list.data.filter(subject => subject.name.toLocaleLowerCase("vi").includes(query.trim().toLocaleLowerCase("vi")));
  return <StudyScreen>
    <View style={[ui.sectionRow,{ flexWrap: "wrap" }]}><Heading title="Môn học" subtitle="Một nơi gọn gàng cho từng môn bạn đang học." />{list.data.length ? <PrimaryButton label="+ Thêm môn học" onPress={() => setAdding(true)} /> : null}</View>
    {notice ? <Text accessibilityLiveRegion="polite" style={ui.eyebrow}>{notice}</Text> : null}
    {list.data.length ? <TextInput accessibilityLabel="Tìm môn học" placeholder="Tìm tên môn học…" placeholderTextColor={colors.muted} value={query} onChangeText={setQuery} style={ui.search} /> : null}
    <RemoteState loading={list.loading} error={list.error} onRetry={() => void list.reload()} />
    {!list.loading && !list.error ? <>
      {!list.data.length ? <EmptyState title="Tạo không gian cho môn học đầu tiên" message="Đặt tên môn học, sau đó thêm PDF để đọc và hỏi đáp từ chính tài liệu của bạn." action="Tạo môn học đầu tiên" onPress={() => setAdding(true)} /> : !filtered.length ? <EmptyState title="Chưa tìm thấy môn phù hợp" message="Thử tên khác hoặc tải thêm môn học nếu còn trang tiếp theo." /> : null}
      <View style={ui.grid}>{filtered.map(subject => <Pressable key={subject.id} accessibilityRole="button" onPress={() => router.push({ pathname: "/subjects/[id]", params: { id: subject.id } })} style={({ pressed }) => [ui.card, { flexBasis: width >= 800 ? "47%" : "100%", flexGrow: 1, backgroundColor: pressed ? colors.primarySoft : colors.surface }]}>
        <View style={ui.row}><View style={ui.iconTile}><AppIcon name="book" /></View><View style={{ flex: 1, gap: 3 }}><Text style={ui.cardTitle}>{subject.name}</Text><Text style={ui.caption}>{subject.document_count} tài liệu PDF</Text></View><Text style={ui.eyebrow}>→</Text></View>
        {subject.description ? <Text numberOfLines={2} style={ui.muted}>{subject.description}</Text> : null}
        <Text style={ui.eyebrow}>{subject.document_count ? "Mở môn học" : "Thêm PDF đầu tiên"}</Text>
      </Pressable>)}</View>
      {list.hasMore ? <PrimaryButton label="Tải thêm môn học" onPress={() => void list.loadMore()} secondary /> : null}
    </> : null}
    {adding ? <SubjectForm onClose={() => setAdding(false)} onSave={async input => { await runAuthenticated(token => libraryApi.createSubject(token, input)); setNotice("Đã thêm môn học. Bạn có thể tải PDF ngay bây giờ."); await list.reload(); }} /> : null}
  </StudyScreen>;
}
