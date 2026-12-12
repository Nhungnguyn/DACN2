import { useCallback } from "react";
import { Pressable, Text, View } from "react-native";
import { router } from "expo-router";
import { useAuth } from "../../auth/AuthContext";
import { PrimaryButton } from "../../components/PrimaryButton";
import { AppIcon } from "../../components/AppIcon";
import { reviewApi } from "../../services/review";
import { flashcardApi } from "../../services/flashcards";
import { studyApi } from "../../services/studyPlans";
import { DevelopmentNotice, EmptyState, Heading, RemoteState, SectionHeading, StudyScreen, ui } from "../library/components/LibraryUI";
import { useRemote, useRemoteList } from "../library/hooks/useRemote";

export default function ReviewHubScreen() {
  const { runAuthenticated } = useAuth();
  const quizzes = useRemoteList(useCallback((offset: number) => runAuthenticated(token => reviewApi.quizzes(token,offset)),[runAuthenticated]),50);
  const results = useRemoteList(useCallback((offset: number) => runAuthenticated(token => reviewApi.results(token,offset)),[runAuthenticated]),50);
  const cards = useRemote(useCallback(() => runAuthenticated(token => flashcardApi.status(token)),[runAuthenticated]));
  const plans = useRemote(useCallback(() => runAuthenticated(token => studyApi.status(token)),[runAuthenticated]));
  return <StudyScreen>
    <Heading title="Ôn tập" subtitle="Kiểm tra kiến thức, xem lại kết quả và học từ câu trả lời sai." />
    <PrimaryButton label="Thống kê kết quả theo môn học" secondary onPress={()=>router.push("/learning/statistics")}/>
    <View style={ui.card}><View style={ui.row}><View style={ui.iconTile}><AppIcon name="cards" /></View><View style={{ flex: 1 }}><Text style={ui.cardTitle}>Luyện tập từ PDF</Text><Text style={ui.muted}>Tạo câu hỏi trắc nghiệm từ PDF khi AI sẵn sàng, kiểm tra và chỉnh sửa trước khi lưu.</Text></View></View><PrimaryButton label="Chọn tài liệu để tạo Quiz" onPress={() => router.push("/(tabs)/documents")} /></View>
    <SectionHeading title="Bộ đề của bạn" />
    <RemoteState loading={quizzes.loading} error={quizzes.error} onRetry={() => void quizzes.reload()} />
    {!quizzes.loading && !quizzes.error ? <>
      {!quizzes.data.length ? <EmptyState icon="cards" title="Chưa có bộ đề" message="Mở một PDF trong thư viện rồi chọn Quiz để tạo bộ câu hỏi đầu tiên." /> : null}
      {quizzes.data.map(quiz => <View key={quiz.id} style={ui.card}><Text style={ui.cardTitle}>{quiz.title}</Text><Text style={ui.caption}>{quiz.question_count} câu hỏi</Text><View style={ui.row}><PrimaryButton label="Làm bài" onPress={() => router.push({ pathname: "/learning/quiz/[id]", params: { id: quiz.id } })} /><PrimaryButton label="Lịch sử" secondary onPress={() => router.push({ pathname: "/learning/results/[id]", params: { id: quiz.id } })} /></View></View>)}
      {quizzes.hasMore ? <PrimaryButton label="Tải thêm bộ đề" secondary onPress={() => void quizzes.loadMore()} /> : null}
    </> : null}
    <SectionHeading title="Kết quả gần đây" />
    <RemoteState loading={results.loading} error={results.error} onRetry={() => void results.reload()} />
    {!results.loading && !results.error ? <>
      {!results.data.length ? <Text style={ui.muted}>Chưa có bài nộp. Kết quả sẽ xuất hiện sau khi bạn hoàn thành Quiz.</Text> : null}
      {results.data.map(result => <Pressable key={result.id} accessibilityRole="button" style={ui.card} onPress={() => router.push({ pathname: "/learning/result/[id]", params: { id: result.id } })}><View style={ui.sectionRow}><View style={{ flex: 1 }}><Text style={ui.cardTitle}>{result.quiz_title}</Text><Text style={ui.caption}>{new Date(result.completed_at).toLocaleDateString("vi-VN")} · {result.score}/{result.total} câu đúng</Text></View><Text style={ui.eyebrow}>Xem lại →</Text></View></Pressable>)}
      {results.hasMore ? <PrimaryButton label="Tải thêm kết quả" secondary onPress={() => void results.loadMore()} /> : null}
    </> : null}
    <SectionHeading title="Công cụ học tập" />
    <RemoteState loading={cards.loading} error={cards.error} onRetry={() => void cards.reload()} />
    {!cards.loading && !cards.error && cards.data ? cards.data.enabled ? <View style={ui.card}><Text style={ui.cardTitle}>Flashcard và lịch ôn</Text><Text style={ui.muted}>Tự kiểm tra trí nhớ và ôn các thẻ đến hạn.</Text><PrimaryButton label="Mở Flashcard" secondary onPress={() => router.push("/(tabs)/flashcards")} /></View> : <DevelopmentNotice title="Flashcard" /> : null}
    <RemoteState loading={plans.loading} error={plans.error} onRetry={() => void plans.reload()} />
    {!plans.loading && !plans.error && plans.data ? plans.data.enabled ? <View style={ui.card}><Text style={ui.cardTitle}>Lộ trình học tập</Text><Text style={ui.muted}>Sắp xếp thời gian ôn thi và theo dõi nhiệm vụ.</Text><PrimaryButton label="Mở lộ trình" secondary onPress={() => router.push("/(tabs)/study")} /></View> : <DevelopmentNotice title="Lộ trình học tập" /> : null}
  </StudyScreen>;
}
