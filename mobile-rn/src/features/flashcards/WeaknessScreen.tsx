import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { router } from "expo-router";
import { useAuth } from "../../auth/AuthContext";
import { PrimaryButton } from "../../components/PrimaryButton";
import { flashcardApi } from "../../services/flashcards";
import { libraryApi } from "../../services/library";
import { Heading, RemoteState, StudyScreen, ui } from "../library/components/LibraryUI";
import { useRemote, useRemoteList } from "../library/hooks/useRemote";
import { BackLink, Choice, FlashcardGate } from "./components";

export default function WeaknessScreen() { return <FlashcardGate><Weaknesses /></FlashcardGate>; }

function Weaknesses() {
  const { runAuthenticated } = useAuth();
  const [subjectId, setSubjectId] = useState<string | undefined>();
  const subjects = useRemoteList(useCallback((offset: number) => runAuthenticated(token => libraryApi.subjects(token, offset)), [runAuthenticated]));
  const stats = useRemote(useCallback(() => runAuthenticated(token => flashcardApi.weaknesses(token, subjectId)), [runAuthenticated, subjectId]));
  return <StudyScreen><BackLink /><Heading title="Điểm cần ôn tập" subtitle="Gợi ý từ kết quả đã lưu, không phải đánh giá năng lực." />
    <Choice label="Tất cả môn học" active={!subjectId} onPress={() => setSubjectId(undefined)} />
    <RemoteState loading={subjects.loading} error={subjects.error} onRetry={() => void subjects.reload()} />
    <View style={ui.row}>{subjects.data.map(item => <Choice key={item.id} label={item.name} active={subjectId === item.id} onPress={() => setSubjectId(item.id)} />)}</View>
    {subjects.hasMore ? <PrimaryButton label="Tải thêm môn học" secondary onPress={() => void subjects.loadMore()} /> : null}
    <RemoteState loading={stats.loading} error={stats.error} onRetry={() => void stats.reload()} />
    {!stats.loading && !stats.error && stats.data ? <>
      <View style={ui.card}><Text style={ui.cardTitle}>{stats.data.attempt_count} lượt làm đã lưu</Text><Text style={ui.muted}>{stats.data.total_correct} câu đúng · {stats.data.total_incorrect} câu sai</Text></View>
      {!stats.data.attempt_count ? <Text style={ui.muted}>Chưa có kết quả trắc nghiệm để phân tích. Bạn vẫn ôn thẻ ghi nhớ thủ công được.</Text> : null}
      {stats.data.attempts_without_details ? <Text style={ui.muted}>{stats.data.attempts_without_details} lượt trong mẫu thiếu chi tiết đáp án hợp lệ.</Text> : null}
      {stats.data.groups.map(group => <View key={`${group.document_id}-${group.source_page}`} style={ui.card}>
        <Text style={ui.eyebrow}>{group.subject_name}</Text>
        <Text style={ui.cardTitle}>{group.document_title}{group.source_page ? ` · trang ${group.source_page}` : " · chưa có trang xác minh"}</Text>
        <Text style={ui.muted}>{group.correct} đúng / {group.incorrect} sai · {Math.round(group.accuracy * 100)}% đúng</Text>
        <Text style={ui.eyebrow}>{!group.sufficient_data ? "Chưa đủ dữ liệu để nhận định xu hướng" : group.needs_review ? "Có thể ưu tiên ôn lại phần này" : "Tiếp tục theo dõi qua các lượt ôn"}</Text>
        <PrimaryButton label="Xem tài liệu nguồn" secondary onPress={() => router.push({ pathname: "/documents/[id]", params: { id: group.document_id } })} />
        {group.suggested_cards.map(card => <PrimaryButton key={card.id} label={`Ôn: ${card.question}`} secondary onPress={() => router.push({ pathname: "/flashcards/review", params: { cardId: card.id } })} />)}
      </View>)}
      {stats.data.notes.map(note => <Text key={note} style={ui.muted}>• {note}</Text>)}
    </> : null}
  </StudyScreen>;
}
