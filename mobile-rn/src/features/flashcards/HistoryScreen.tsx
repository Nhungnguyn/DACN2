import { useCallback } from "react";
import { Text, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useAuth } from "../../auth/AuthContext";
import { PrimaryButton } from "../../components/PrimaryButton";
import { flashcardApi } from "../../services/flashcards";
import { Heading, RemoteState, StudyScreen, ui } from "../library/components/LibraryUI";
import { useRemoteList } from "../library/hooks/useRemote";
import { BackLink, FlashcardGate } from "./components";
import { ratingLabels } from "./reviewState";

export default function HistoryScreen() { return <FlashcardGate><History /></FlashcardGate>; }

function History() {
  const { cardId } = useLocalSearchParams<{ cardId?: string }>();
  const { runAuthenticated } = useAuth();
  const history = useRemoteList(useCallback((offset: number) => runAuthenticated(token => flashcardApi.history(token, offset, cardId)), [runAuthenticated, cardId]), 50);
  return <StudyScreen><BackLink /><Heading title="Lịch sử ôn tập" subtitle="Mỗi lượt ghi lại mức tự đánh giá và lịch ôn tiếp theo." />
    <RemoteState loading={history.loading} error={history.error} empty={!history.data.length ? "Chưa có lượt ôn nào." : undefined} onRetry={() => void history.reload()} />
    {history.data.map(item => <View key={item.id} style={ui.card}>
      <Text style={ui.eyebrow}>{ratingLabels[item.rating]} · {new Date(item.reviewed_at).toLocaleString()}</Text>
      <Text style={ui.cardTitle}>{item.question_snapshot}</Text><Text style={ui.muted}>Lịch sau lượt này: {new Date(item.next_due_at).toLocaleString()}</Text>
    </View>)}
    {history.hasMore ? <PrimaryButton label="Tải thêm lịch sử" secondary onPress={() => void history.loadMore()} /> : null}
  </StudyScreen>;
}
