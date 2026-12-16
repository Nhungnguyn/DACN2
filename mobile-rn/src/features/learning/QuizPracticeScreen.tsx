import { useRef, useState } from "react";
import { Text, View } from "react-native";
import { router } from "expo-router";
import { useAuth } from "../../auth/AuthContext";
import { PrimaryButton } from "../../components/PrimaryButton";
import { learningApi, type QuizExam, type QuizPracticeFeedback } from "../../services/documentLearning";
import { libraryApi } from "../../services/library";
import { accessPdf } from "../../services/pdfAccess";
import { colors } from "../../theme";
import { Choice } from "../flashcards/components";
import { EmptyState, Progress, ScreenTopBar, StudyCard, StudyScreen, ui } from "../library/components/LibraryUI";

export default function QuizPracticeScreen({ exam }: { exam: QuizExam }) {
  const { runAuthenticated } = useAuth();
  const [round, setRound] = useState(exam.questions);
  const [position, setPosition] = useState(0);
  const [selected, setSelected] = useState<number>();
  const [checked, setChecked] = useState<QuizPracticeFeedback[]>([]);
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string>();
  const checking = useRef(false);
  const question = round[position];
  const feedback = checked[position];
  const correct = checked.filter(item => item.is_correct).length;

  async function check() {
    if (!question || selected === undefined || feedback || checking.current) return;
    checking.current = true;
    setBusy(true);
    setError(undefined);
    try {
      const response = await runAuthenticated(token =>
        learningApi.checkPractice(token, exam.quiz.id, exam.revision, question.id, selected));
      setChecked(previous => [...previous, response]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Không kiểm tra được câu trả lời.");
    } finally {
      checking.current = false;
      setBusy(false);
    }
  }

  async function openSource(page: number) {
    setOpening(true);
    setError(undefined);
    try {
      await accessPdf(exam.quiz.document_id, "open", () =>
        runAuthenticated(token => libraryApi.pdf(token, exam.quiz.document_id, page)), page);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Không thể mở trang nguồn.");
    } finally {
      setOpening(false);
    }
  }

  function retryWrong() {
    const wrong = new Set(checked.filter(item => !item.is_correct).map(item => item.question_id));
    setRound(round.filter(item => wrong.has(item.id)));
    setPosition(0);
    setSelected(undefined);
    setChecked([]);
    setError(undefined);
  }

  return <StudyScreen reading branded={false}>
    <ScreenTopBar title="Luyện từng câu" />
    <StudyCard style={{ backgroundColor: colors.blueSoft }}>
      <Text style={ui.sectionTitle}>{exam.quiz.title}</Text>
      <Text style={ui.muted}>Kiểm tra và xem giải thích sau mỗi câu. Lượt luyện không ghi vào điểm Quiz.</Text>
    </StudyCard>
    {question ? <>
      <View style={ui.sectionRow}>
        <Text style={ui.eyebrow}>Câu {position + 1}/{round.length}</Text>
        <Text style={ui.caption}>Đã kiểm tra {checked.length}/{round.length}</Text>
      </View>
      <Progress label="Tiến độ lượt luyện" value={100 * checked.length / round.length} />
      <StudyCard>
        <Text style={ui.sectionTitle}>{question.prompt}</Text>
        {question.options.map((option, index) => {
          if (!feedback) return <Choice key={index} label={`${index + 1}. ${option}`} active={selected === index}
            disabled={busy} onPress={() => setSelected(index)} />;
          const isAnswer = feedback.correct_index === index;
          const wasWrong = feedback.selected_index === index && !feedback.is_correct;
          return <View key={index} style={[ui.card, { boxShadow: "none" },
            isAnswer && { backgroundColor: colors.primarySoft }, wasWrong && { backgroundColor: colors.dangerSoft }]}>
            <Text style={isAnswer ? ui.eyebrow : wasWrong ? ui.error : ui.muted}>
              {index + 1}. {option}{isAnswer ? " · Đáp án đúng" : wasWrong ? " · Bạn đã chọn" : ""}
            </Text>
          </View>;
        })}
      </StudyCard>
      {feedback ? <>
        <StudyCard style={{ backgroundColor: feedback.is_correct ? colors.primarySoft : colors.roseSoft }}>
          <Text accessibilityLiveRegion="polite" style={ui.sectionTitle}>{feedback.is_correct ? "Chính xác" : "Câu này cần ôn lại"}</Text>
          <Text selectable style={ui.muted}>{feedback.explanation ?? "Câu này chưa có giải thích đã lưu."}</Text>
          {feedback.source_page !== null ? <PrimaryButton label={`Mở trang nguồn ${feedback.source_page}`} secondary
            loading={opening} onPress={() => void openSource(feedback.source_page!)} /> : null}
        </StudyCard>
        <PrimaryButton label={position + 1 === round.length ? "Xem tổng kết lượt luyện" : "Sang câu tiếp theo"}
          onPress={() => { setSelected(undefined); setError(undefined); setPosition(position + 1); }} />
      </> : <PrimaryButton label="Kiểm tra đáp án" disabled={selected === undefined} loading={busy} onPress={() => void check()} />}
    </> : <>
      <EmptyState icon="target" title="Đã hoàn thành lượt luyện"
        message={`${correct}/${round.length} câu đúng trong lượt này.`} />
      {correct < round.length ? <PrimaryButton label="Luyện lại câu chưa đúng" onPress={retryWrong} /> : null}
      <PrimaryButton label="Làm bài kiểm tra để lưu điểm" secondary
        onPress={() => router.replace({ pathname: "/learning/quiz/[id]", params: { id: exam.quiz.id } })} />
    </>}
    {error ? <Text accessibilityRole="alert" style={ui.error}>{error}</Text> : null}
  </StudyScreen>;
}
