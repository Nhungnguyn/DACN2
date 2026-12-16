import { useCallback, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { router } from "expo-router";
import { useAuth } from "../../../auth/AuthContext";
import { PrimaryButton } from "../../../components/PrimaryButton";
import { AppIcon } from "../../../components/AppIcon";
import { libraryApi, type StudyDocument } from "../../../services/library";
import { chatApi } from "../../../services/chat";
import { studyApi, type Plan } from "../../../services/studyPlans";
import { colors, layout } from "../../../theme";
import { deviceTimezone, formatStudyDate } from "../../study/dateMath";
import { planIsComplete, selectHomePlan, nextStudyTask } from "../../study/planSelection";
import { Badge, Progress, RemoteState, SectionHeading, StudyScreen, ui } from "../components/LibraryUI";
import { canUseQuizSource, QuizSourcePicker } from "../components/QuizSourcePicker";
import { useRemote } from "../hooks/useRemote";
import { documentState } from "../presentation";

export default function HomeScreen() {
  const { user, runAuthenticated } = useAuth();
  const { width } = useWindowDimensions();
  const [selectingPdf, setSelectingPdf] = useState(false);
  const compact = width < 360;
  const desktop = Platform.OS === "web" && width >= layout.desktopBreakpoint;
  const displayName = user?.display_name?.trim();
  const greeting = displayName ? `Chào ${displayName}!` : "Chào bạn!";
  const overview = useRemote(useCallback(() => runAuthenticated(token => libraryApi.overview(token)), [runAuthenticated]));
  const hasDocuments = (overview.data?.document_count ?? 0) > 0;
  const subjects = useRemote(useCallback(() => hasDocuments
    ? runAuthenticated(token => libraryApi.subjects(token)) : Promise.resolve([]), [hasDocuments, runAuthenticated]));
  const activity = useRemote(useCallback(() => hasDocuments
    ? runAuthenticated(token => chatApi.conversations(token)) : Promise.resolve([]), [hasDocuments, runAuthenticated]));
  const study = useRemote(useCallback(async () => {
    if (!hasDocuments) return null;
    const status = await runAuthenticated(token => studyApi.status(token));
    if (!status.enabled) return { enabled: false, plans: [], dashboard: null };
    const allPlans: Plan[] = [];
    const dashboard = runAuthenticated(token => studyApi.dashboard(token, deviceTimezone()));
    const plans = (async () => {
      for (let offset = 0; ; offset += 50) {
        const page = await runAuthenticated(token => studyApi.plans(token, offset));
        allPlans.push(...page);
        if (page.length < 50) return allPlans;
      }
    })();
    const [today, savedPlans] = await Promise.all([dashboard, plans]);
    return { enabled: true, plans: savedPlans, dashboard: today };
  }, [hasDocuments, runAuthenticated]));
  const dashboard = !study.error ? study.data?.dashboard : null;
  const plan = selectHomePlan(!study.error ? study.data?.plans ?? [] : [], dashboard?.tasks ?? []);
  const completed = !!plan && planIsComplete(plan);
  const todayTasks = dashboard?.tasks.filter(task => task.plan_id === plan?.id && task.scheduled_for === dashboard.today) ?? [];
  const next = !completed ? nextStudyTask(todayTasks) : undefined;
  const generatedId = plan?.generated ? String(plan.id) : "";
  const assessment = useRemote(useCallback(async () => generatedId
    ? { id: generatedId, data: await runAuthenticated(token => studyApi.adaptation(token, generatedId)) }
    : null, [generatedId, runAuthenticated]));
  const reviews = !assessment.error && assessment.data?.id === generatedId
    ? assessment.data?.data.reviews.filter(item => item.level === "review").slice(0, 2) ?? [] : [];
  const recent = overview.data?.recent_documents ?? [];
  const quizSource = !overview.loading && !overview.error && overview.data?.document_count === 1
    && recent.length === 1 && canUseQuizSource(recent[0]) ? recent[0] : undefined;
  const showLibrary = hasDocuments && !plan && !study.loading;
  const subjectNames = new Map(subjects.data?.map(subject => [subject.id, subject.name]));
  const openPlan = (id: string) => router.push({ pathname: "/study/plans/[id]", params: { id } });
  function openQuiz(document: StudyDocument) {
    setSelectingPdf(false);
    router.push({ pathname: "/learning/create-quiz", params: { documentId: document.id } });
  }
  const welcomeCard = overview.data && !overview.error && !hasDocuments ? <View style={[ui.card, styles.welcomeCard, desktop && styles.desktopCreate]}>
      <View style={[ui.iconTile,{backgroundColor:colors.surface}]}><AppIcon name="file"/></View>
      <Text style={ui.sectionTitle}>Bắt đầu từ tài liệu của bạn</Text>
      <Text style={ui.muted}>Chọn môn học và thêm PDF để đọc, ôn tập hoặc lập kế hoạch trước kỳ thi.</Text>
      <PrimaryButton label="Thêm tài liệu" onPress={() => router.push({ pathname: "/(tabs)/documents", params: { add: "1" } })} />
    </View> : null;
  const createCard = hasDocuments && study.data?.enabled && !study.error && !plan ? <View style={[ui.card, styles.welcomeCard, desktop && styles.desktopCreate]}>
    <View style={desktop ? styles.desktopCreateHeading : undefined}>
      <View style={[ui.iconTile,{backgroundColor:colors.surface}]}><AppIcon name="route"/></View>
      {desktop ? <Text style={ui.sectionTitle}>Lên kế hoạch học cho kỳ thi</Text> : null}
    </View>
      {!desktop ? <Text style={ui.sectionTitle}>Lên kế hoạch học cho kỳ thi</Text> : null}
      <Text style={ui.muted}>Chọn tài liệu, mục tiêu và thời lượng để xếp lịch từng bài.</Text>
      <PrimaryButton label="Tạo lộ trình học tập" onPress={() => router.push("/study/new")} />
    </View> : null;
  const planCard = plan ? <View style={desktop ? styles.desktopColumns : ui.grid}>
      {!completed ? <View style={[ui.card, styles.todayCard, desktop ? styles.mainColumn : { flexBasis: width < 768 ? "100%" : 310, flexGrow: 1 }]}>
        <View style={[ui.row, { flexWrap: "nowrap" }]}>
          <View style={[ui.iconTile, { backgroundColor: colors.surface }]}><AppIcon name="book" /></View>
          <Text style={ui.sectionTitle}>Bài học hôm nay</Text>
        </View>
        {next ? <>
          <Text style={ui.cardTitle}>{next.title}</Text>
          <Text style={ui.muted}>{next.subject_name} · {next.duration_minutes} phút</Text>
          <PrimaryButton label="Tiếp tục học" onPress={() => router.push({ pathname: "/study/tasks/[id]", params: { id: next.id } })} />
        </> : <Text style={ui.muted}>{todayTasks.length ? "Bạn đã hoàn thành bài trong lịch hôm nay." : "Hôm nay chưa có bài học trong lịch này."}</Text>}
      </View> : null}
      <View style={[ui.card, desktop ? completed ? styles.mainColumn : styles.sideColumn : { flexBasis: width < 768 ? "100%" : 370, flexGrow: 1 }]}>
        <Badge label={completed ? "Đã hoàn thành lộ trình" : plan.days_remaining > 0 ? "Lộ trình đang học" : "Đã đến hạn thi"} />
        <Text style={ui.sectionTitle}>{plan.title}</Text>
        <Text style={ui.muted}>{plan.subject_name} · Thi ngày {formatStudyDate(plan.exam_date)}</Text>
        <View style={ui.row}>
          {plan.days_remaining > 0 && !completed ? <Badge label={`Còn ${plan.days_remaining} ngày đến kỳ thi`} /> : null}
          {plan.goal ? <Badge label={`Mục tiêu ${(plan.goal.target_score_tenths / 10).toLocaleString("vi-VN")}/10`} /> : null}
        </View>
        <Progress value={plan.progress_percent} label="Tiến độ lộ trình" />
        <Text style={ui.caption}>{plan.completed_tasks}/{plan.total_tasks} bài đã hoàn thành · {plan.progress_percent}%</Text>
        {completed && plan.reported_minutes !== null ? <Text style={ui.caption}>{plan.reported_minutes} phút học đã ghi nhận</Text> : null}
        <PrimaryButton secondary label={completed ? "Xem tổng kết lộ trình" : "Xem lịch học"} onPress={() => openPlan(plan.id)} />
      </View>
      {completed ? <View style={[ui.card, desktop ? styles.sideColumn : { flexBasis: width < 768 ? "100%" : 310, flexGrow: 1 }]}>
        <Text style={ui.sectionTitle}>Bước tiếp theo</Text>
        <PrimaryButton label="Ôn lại kiến thức" onPress={() => router.push("/(tabs)/review")} />
        <PrimaryButton label="Tạo mục tiêu mới" secondary onPress={() => router.push("/study/new")} />
      </View> : null}
    </View> : null;
  const reviewSection = reviews.length ? <View style={desktop ? styles.section : styles.mobileReviews}>
      <SectionHeading title="Bài nên ôn lại" />
      {reviews.map(item => <Pressable key={item.task_id} accessibilityRole="button"
        style={ui.card} onPress={() => router.push({ pathname: "/study/tasks/[id]", params: { id: item.task_id, section: "quiz" } })}>
        <Text style={ui.cardTitle}>{item.title}</Text><Text style={ui.caption}>{item.correct}/{item.answered} câu đúng qua {item.attempts} lượt</Text>
      </Pressable>)}
    </View> : null;
  const actions = <>
    <View style={[ui.row, { gap: 8 }]}>
      <PrimaryButton label="Gia sư AI" secondary onPress={() => router.push("/(tabs)/chat")} />
      {showLibrary && !quizSource ? <PrimaryButton label="Chọn PDF để tạo đề" secondary onPress={() => setSelectingPdf(true)} /> : null}
    </View>
    {showLibrary && quizSource ? <View style={[styles.sourceAction, desktop && styles.desktopSource]}>
      <Text style={[ui.caption, styles.sourceTitle]}>Nguồn tạo đề · <Text style={ui.eyebrow}>{quizSource.title}</Text></Text>
      <PrimaryButton label="Tạo đề từ PDF" secondary onPress={() => openQuiz(quizSource)} />
    </View> : null}
  </>;
  const subjectsSection = showLibrary && (subjects.data?.length || subjects.loading || subjects.error) ? <View style={styles.section}>
      <RemoteState loading={subjects.loading && !subjects.data} error={subjects.error} onRetry={() => void subjects.reload()} />
      {subjects.data?.length ? <>
        <SectionHeading title="Môn học gần đây" />
        <View style={desktop ? styles.recentRows : ui.grid}>{subjects.data.slice(0, 3).map(subject =>
          <Pressable key={subject.id} accessibilityRole="button" style={({ pressed }) => [ui.card, styles.listCard, !desktop && { flexGrow: 1, flexBasis: width < 600 ? "100%" : 220 }, pressed && styles.pressed]}
            onPress={() => router.push({ pathname: "/subjects/[id]", params: { id: subject.id } })}>
            <View style={ui.iconTile}><AppIcon name="book" /></View>
            <View style={styles.listText}>
              <Text style={ui.cardTitle} numberOfLines={2}>{subject.name}</Text>
              <Text style={ui.caption} numberOfLines={2}>{subject.document_count} PDF{subject.description?.trim() ? ` · ${subject.description.trim()}` : ""}</Text>
            </View>
          </Pressable>)}</View>
      </> : null}
    </View> : null;
  const documentsSection = showLibrary && recent.length ? <View style={styles.section}>
      <SectionHeading title="Tài liệu mới thêm" />
      {recent.slice(0, 3).map(document => {
        const state = documentState(document);
        const metadata = [subjectNames.get(document.subject_id), document.page_count ? `${document.page_count} trang` : null].filter(Boolean).join(" · ");
        return <Pressable key={document.id} accessibilityRole="button" accessibilityLabel={`Mở tài liệu ${document.title}`}
          style={({ pressed }) => [ui.card, styles.listCard, pressed && styles.pressed]}
          onPress={() => router.push({ pathname: "/documents/[id]", params: { id: document.id } })}>
          <View style={ui.iconTile}><AppIcon name="file" /></View>
          <View style={styles.listText}>
            <Text style={ui.cardTitle} numberOfLines={2}>{document.title}</Text>
            {metadata ? <Text style={ui.caption} numberOfLines={1}>{metadata}</Text> : null}
            <Text style={state.tone === "error" ? ui.error : ui.caption}>{state.label}</Text>
          </View>
        </Pressable>;
      })}
    </View> : null;
  const conversations = hasDocuments && (activity.data?.length || activity.loading || activity.error) ? <View style={styles.conversations}>
      <SectionHeading title="Hội thoại gần đây" />
      <RemoteState loading={activity.loading && !activity.data} error={activity.error} onRetry={() => void activity.reload()} />
      {activity.data?.slice(0, 2).map(item => <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={`Mở hội thoại ${item.title}`}
        style={({ pressed }) => [ui.card, styles.listCard, pressed && styles.pressed]}
        onPress={() => router.push({ pathname: "/(tabs)/chat", params: { conversationId: item.id } })}>
        <View style={ui.iconTile}><AppIcon name="chat" /></View>
        <View style={styles.listText}>
          <Text style={ui.cardTitle} numberOfLines={2}>{item.title}</Text>
          <Text style={ui.caption} numberOfLines={1}>{item.scope_label}</Text>
        </View>
      </Pressable>)}
    </View> : null;
  return <StudyScreen>
    <Text accessibilityRole="header" accessibilityLabel={greeting} numberOfLines={2}
      style={[ui.title, compact && styles.compactTitle]}>{greeting}</Text>
    <RemoteState loading={overview.loading && !overview.data} error={overview.error} onRetry={() => void overview.reload()} />
    {!desktop ? welcomeCard : null}
    {hasDocuments ? <RemoteState loading={study.loading && !study.data} error={study.error} onRetry={() => void study.reload()} /> : null}
    {desktop ? <>
      {planCard}
      <View style={styles.desktopColumns}>
        <View style={styles.mainColumn}>
          {welcomeCard}
          {createCard}
          {documentsSection}
          {reviewSection}
        </View>
        <View style={styles.sideColumn}>
          {actions}
          {subjectsSection}
          {conversations}
        </View>
      </View>
    </> : <>
      {createCard}
      {planCard}
      {reviewSection}
      {actions}
      {subjectsSection}
      {documentsSection}
      {conversations}
    </>}
    {selectingPdf ? <QuizSourcePicker subjectNames={subjectNames} onChoose={openQuiz} onClose={() => setSelectingPdf(false)} /> : null}
  </StudyScreen>;
}

const styles = StyleSheet.create({
  compactTitle: { fontSize: 24, lineHeight: 30 },
  welcomeCard: { backgroundColor: colors.primarySoft, padding: 20 },
  desktopCreate: { alignItems: "flex-start" },
  desktopCreateHeading: { flexDirection: "row", alignItems: "center", gap: 12 },
  desktopColumns: { flexDirection: "row", alignItems: "flex-start", gap: 24 },
  mainColumn: { flex: 3, minWidth: 0, gap: 20 },
  sideColumn: { flex: 2, minWidth: 0, gap: 16 },
  section: { gap: 16 },
  mobileReviews: { gap: 16 },
  recentRows: { gap: 10 },
  todayCard: { backgroundColor: colors.primarySoft, padding: 16 },
  sourceAction: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 14, padding: 12, gap: 8 },
  desktopSource: { alignItems: "flex-start" },
  sourceTitle: { paddingHorizontal: 2 },
  listCard: { flexDirection: "row", alignItems: "center", padding: 12, gap: 10, minHeight: 64 },
  listText: { flex: 1, minWidth: 0, gap: 3 },
  pressed: { backgroundColor: colors.primarySoft },
  conversations: { gap: 10, paddingBottom: 12 },
});
