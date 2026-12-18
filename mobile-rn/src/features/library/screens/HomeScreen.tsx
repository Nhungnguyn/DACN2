import { useCallback, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { router } from "expo-router";
import { useAuth } from "../../../auth/AuthContext";
import { PrimaryButton } from "../../../components/PrimaryButton";
import { AppIcon, type IconName } from "../../../components/AppIcon";
import { libraryApi, type StudyDocument } from "../../../services/library";
import { chatApi } from "../../../services/chat";
import { studyApi } from "../../../services/studyPlans";
import { colors, layout } from "../../../theme";
import { formatStudyDate } from "../../study/dateMath";
import { listStudyPlans, loadPlanDay, planIsComplete, selectHomePlan, nextStudyTask } from "../../study/planSelection";
import { Progress, RemoteState, SectionHeading, StudyScreen, ui } from "../components/LibraryUI";
import { canUseQuizSource, QuizSourcePicker } from "../components/QuizSourcePicker";
import { useRemote } from "../hooks/useRemote";
import { documentState } from "../presentation";
import { StudyMascot } from "../../../components/StudyIllustrations";

export default function HomeScreen() {
  const { user, runAuthenticated } = useAuth();
  const { width } = useWindowDimensions();
  const [selectingPdf, setSelectingPdf] = useState(false);
  const compact = width < 360;
  const desktop = Platform.OS === "web" && width >= layout.desktopBreakpoint;
  const displayName = user?.display_name?.trim();
  const greeting = displayName ? `Xin chào, ${displayName}!` : "Xin chào, bạn!";
  const overview = useRemote(useCallback(() => runAuthenticated(token => libraryApi.overview(token)), [runAuthenticated]));
  const hasDocuments = (overview.data?.document_count ?? 0) > 0;
  const subjects = useRemote(useCallback(() => hasDocuments
    ? runAuthenticated(token => libraryApi.subjects(token)) : Promise.resolve([]), [hasDocuments, runAuthenticated]));
  const activity = useRemote(useCallback(() => hasDocuments
    ? runAuthenticated(token => chatApi.conversations(token)) : Promise.resolve([]), [hasDocuments, runAuthenticated]));
  const study = useRemote(useCallback(async () => {
    const status = await runAuthenticated(token => studyApi.status(token));
    const plan = status.enabled ? selectHomePlan(await listStudyPlans(runAuthenticated)) : undefined;
    return { enabled: status.enabled, plan };
  }, [runAuthenticated]));
  const plan = !study.error ? study.data?.plan : undefined;
  const completed = !!plan && planIsComplete(plan);
  const agenda = useRemote(useCallback(async () => {
    if (!plan || planIsComplete(plan)) return null;
    const tasks = await loadPlanDay(runAuthenticated, plan);
    const next = nextStudyTask(tasks);
    const remaining = !next && plan.days_remaining > 0
      ? (await runAuthenticated(token => studyApi.tasks(token, plan.id, { unfinished: true, limit: 1 })))[0]
      : undefined;
    return { planId: plan.id, version: plan.version, tasks, next, remaining };
  }, [plan, runAuthenticated]));
  const schedule = agenda.data?.planId === plan?.id && agenda.data?.version === plan?.version ? agenda.data : null;
  const next = schedule?.next;
  const remaining = schedule?.remaining;
  const generatedId = plan?.generated ? String(plan.id) : "";
  const assessment = useRemote(useCallback(async () => generatedId
    ? { id: generatedId, data: await runAuthenticated(token => studyApi.assessments(token, { planId: generatedId })) }
    : null, [generatedId, runAuthenticated]));
  const reviews = !assessment.error && assessment.data?.id === generatedId
    ? assessment.data.data.filter(item => item.level === "review").slice(0, 2) : [];
  const recent = overview.data?.recent_documents ?? [];
  const quizSource = !overview.loading && !overview.error && overview.data?.document_count === 1
    && recent.length === 1 && canUseQuizSource(recent[0]) ? recent[0] : undefined;
  const showLibrary = hasDocuments && !plan && !study.loading;
  const subjectNames = new Map(subjects.data?.map(subject => [subject.id, subject.name]));
  const openPlan = (id: string) => router.push({ pathname: "/study/plans/[id]", params: { id } });
  const openTask = (id: string) => router.push({ pathname: "/study/tasks/[id]", params: { id } });
  function openQuiz(document: StudyDocument) {
    setSelectingPdf(false);
    router.push({ pathname: "/learning/create-quiz", params: { documentId: document.id } });
  }
  const welcomeCard = overview.data && !overview.error && !hasDocuments && !plan ? <View style={[ui.card, styles.onboarding]}>
      <Text style={styles.bannerTitle}>Bắt đầu từ tài liệu của bạn</Text>
      <Text style={styles.bannerCaption}>Thêm PDF để đọc, hỏi đáp và ôn theo môn.</Text>
      <BannerButton label="Thêm tài liệu" onPress={() => router.push({ pathname: "/(tabs)/documents", params: { add: "1" } })} />
    </View> : null;
  const createCard = hasDocuments && study.data?.enabled && !study.error && !plan ? <View style={[ui.card, styles.onboarding]}>
    <Text style={styles.bannerTitle}>Lên kế hoạch học cho kỳ thi</Text>
    <Text style={styles.bannerCaption}>Xếp lịch theo mục tiêu và thời gian bạn có.</Text>
    <BannerButton label="Tạo lộ trình học tập" onPress={() => router.push("/study/new")} />
    </View> : null;
  const todayCard = plan && !completed ? <View style={styles.section}>
        <SectionHeading title="Bài học hôm nay" action="Xem tất cả" onPress={() => openPlan(plan.id)} />
        <RemoteState loading={agenda.loading && !schedule} error={agenda.error} onRetry={() => void agenda.reload()} />
        <View style={[ui.card, styles.todayCard]}>
        {!agenda.error && next ? <>
          <Pressable accessibilityRole="button" accessibilityLabel="Tiếp tục học" onPress={() => openTask(next.id)} style={styles.lessonLine}>
            <View style={ui.iconTile}><AppIcon name="book" /></View>
            <View style={styles.listText}><Text style={ui.cardTitle}>{next.title}</Text>
              <Text style={ui.caption}>{next.subject_name} · {next.duration_minutes} phút</Text></View>
            <View style={styles.lessonAction}><View style={styles.play}><AppIcon name="play" color={colors.surface} /></View>
              <Text style={styles.lessonActionText}>Tiếp tục học</Text></View>
          </Pressable>
        </> : !agenda.error && schedule ? <>
          <Text style={ui.muted}>{schedule.tasks.length ? "Bạn đã hoàn thành bài trong lịch hôm nay." : "Hôm nay chưa có bài học trong lịch này."}</Text>
          {remaining ? <>
            <Text style={ui.cardTitle}>{remaining.title}</Text>
            <Text style={ui.caption}>{remaining.is_overdue ? "Quá hạn · " : ""}{remaining.scheduled_for
              ? formatStudyDate(remaining.scheduled_for) : "Chưa xếp lịch"} · {remaining.duration_minutes} phút</Text>
            <PrimaryButton label="Mở bài tiếp theo" onPress={() => openTask(remaining.id)} />
          </> : null}
        </> : null}
        </View>
      </View> : showLibrary&&study.data?.enabled&&!study.error ? <View style={styles.section}>
        <SectionHeading title="Bài học hôm nay" />
        <View style={[ui.card,styles.todayCard]}>
          <Text style={ui.muted}>Bạn chưa có bài nào trong lịch. Tạo lộ trình để StudyAI xếp bài theo mục tiêu và ngày thi.</Text>
          <PrimaryButton label="Lập lịch học" secondary onPress={()=>router.push("/study/new")} />
        </View>
      </View> : null;
  const planCard = plan ? <View style={[ui.card, styles.onboarding]}>
    <View style={styles.bannerOrb} pointerEvents="none" />
    <View style={styles.bannerHalo} pointerEvents="none" />
    <View style={styles.planHeading}>
      <View style={styles.listText}>
        <Text style={styles.bannerCaption}>{completed ? "Đã hoàn thành lộ trình" : plan.days_remaining > 0 ? "Lộ trình đang học" : "Đã đến hạn thi"}</Text>
        <Text style={styles.bannerTitle}>{plan.title}</Text>
      </View>
      <View style={styles.calendarTile}><AppIcon name={completed ? "target" : "calendar"} color={colors.primaryDark} /></View>
    </View>
    <Text style={styles.bannerCaption}>{plan.subject_name} · {plan.days_remaining > 0 && !completed
      ? `Còn ${plan.days_remaining} ngày` : formatStudyDate(plan.exam_date)}{plan.goal
      ? ` · Mục tiêu ${(plan.goal.target_score_tenths / 10).toLocaleString("vi-VN")}/10` : ""}</Text>
    <View style={styles.bannerProgress}>
      <Progress value={plan.progress_percent} label="Tiến độ lộ trình" />
      <Text style={styles.bannerCaption}>{plan.completed_tasks}/{plan.total_tasks} bài đã hoàn thành · {plan.progress_percent}%</Text>
    </View>
    {completed && plan.reported_minutes !== null ? <Text style={styles.bannerCaption}>{plan.reported_minutes} phút học đã ghi nhận</Text> : null}
    <BannerButton label={completed ? "Xem tổng kết lộ trình" : "Xem ngay"} onPress={() => openPlan(plan.id)} />
  </View> : null;
  const completedActions = completed ? <View style={ui.row}>
    <PrimaryButton label="Ôn lại kiến thức" onPress={() => router.push("/(tabs)/review")} />
    <PrimaryButton label="Tạo mục tiêu mới" secondary onPress={() => router.push("/study/new")} />
  </View> : null;
  const reviewSection = reviews.length ? <View style={desktop ? styles.section : styles.mobileReviews}>
      <SectionHeading title="Bài nên ôn lại" />
      {reviews.map(item => <Pressable key={item.task_id} accessibilityRole="button"
        style={ui.card} onPress={() => router.push({ pathname: "/study/tasks/[id]", params: { id: item.task_id, section: "quiz" } })}>
        <Text style={ui.cardTitle}>{item.title}</Text><Text style={ui.caption}>{item.correct}/{item.answered} câu đúng qua {item.attempts} lượt</Text>
      </Pressable>)}
    </View> : null;
  const actions = <View style={styles.toolsSection}>
    <SectionHeading title="Tính năng nổi bật" />
    <View style={styles.shortcuts}>
      <Shortcut label={plan ? "Lộ trình của bạn" : "Lập lộ trình"} icon="target" onPress={() => plan ? openPlan(plan.id) : router.push("/study/new")} />
      <Shortcut label="Gia sư AI" icon="chat" blue onPress={() => router.push("/(tabs)/chat")} />
      <Shortcut label="Bài kiểm tra" actionLabel={quizSource ? "Tạo đề từ PDF" : "Chọn PDF để tạo đề"} icon="file"
        onPress={() => quizSource ? openQuiz(quizSource) : setSelectingPdf(true)} />
    </View>
    <View style={styles.shortcuts}>
      <Shortcut label="Thẻ ghi nhớ" icon="cards" onPress={() => router.push("/(tabs)/flashcards")} />
      <Shortcut label="Tiến độ học tập" icon="stats" blue onPress={() => router.push("/learning/statistics")} />
      <Shortcut label="Tài liệu của tôi" icon="book" blue onPress={() => router.navigate("/(tabs)/documents")} />
    </View>
    {showLibrary && quizSource ? <Text style={ui.caption}>Nguồn tạo đề · <Text style={ui.eyebrow}>{quizSource.title}</Text></Text> : null}
  </View>;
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
    <View style={styles.hero}>
      <View style={styles.heroOrb} pointerEvents="none" />
      <View style={styles.heroHalo} pointerEvents="none" />
      <View style={styles.heroCopy}>
        <Text accessibilityRole="header" accessibilityLabel={greeting} numberOfLines={3}
          style={[ui.title, compact && styles.compactTitle]}>{greeting}</Text>
        <Text style={ui.muted}>Cùng StudyAI chinh phục mọi kỳ thi nhé!</Text>
      </View>
      <StudyMascot size={desktop ? 154 : compact ? 99 : 112} />
    </View>
    <RemoteState loading={overview.loading && !overview.data} error={overview.error} onRetry={() => void overview.reload()} />
    <RemoteState loading={study.loading && !study.data && hasDocuments} error={study.error} onRetry={() => void study.reload()} />
    {desktop ? <>
      <View style={styles.desktopColumns}>
        <View style={styles.mainColumn}>
          {planCard}
          {completedActions}
          {welcomeCard}
          {createCard}
          {todayCard}
          {reviewSection}
          {documentsSection}
        </View>
        <View style={styles.sideColumn}>
          {actions}
          {subjectsSection}
          {conversations}
        </View>
      </View>
    </> : <>
      {welcomeCard}
      {createCard}
      {planCard}
      {completedActions}
      {actions}
      {todayCard}
      {reviewSection}
      {subjectsSection}
      {documentsSection}
      {conversations}
    </>}
    {selectingPdf ? <QuizSourcePicker onChoose={openQuiz} onClose={() => setSelectingPdf(false)} /> : null}
  </StudyScreen>;
}

function BannerButton({ label, onPress }: { label: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" onPress={onPress}
    style={({ pressed }) => [styles.bannerButton, pressed && styles.pressed]}>
    <Text style={ui.eyebrow}>{label}</Text>
  </Pressable>;
}

function Shortcut({ label, actionLabel, icon, blue, onPress }: { label: string; actionLabel?: string; icon: IconName; blue?: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={actionLabel ?? label} onPress={onPress}
    style={({ pressed }) => [ui.card, styles.shortcut, pressed && styles.pressed]}>
    <View style={[styles.shortcutIcon, blue && { backgroundColor: colors.blueSoft }]}>
      <AppIcon name={icon} color={blue ? colors.blue : colors.primary} />
    </View>
    <Text style={styles.shortcutText}>{label}</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  compactTitle: { fontSize: 24, lineHeight: 30 },
  hero: { backgroundColor: "#DDF5EF", borderRadius: 24, padding: 15, minHeight: 122, flexDirection: "row",
    alignItems: "center", justifyContent: "space-between", overflow: "hidden", gap: 6 },
  heroCopy: { flex: 1, minWidth: 0, gap: 4 },
  heroOrb: { position: "absolute", width: 224, height: 224, borderRadius: 112, right: -41, bottom: -120, backgroundColor: "#C2EBDE" },
  heroHalo: { position: "absolute", width: 152, height: 152, borderRadius: 76, right: 42, top: -111, backgroundColor: "#F4FFFB" },
  onboarding: { backgroundColor: colors.primary, padding: 15, borderRadius: 20, borderWidth: 0, gap: 8, overflow: "hidden" },
  bannerOrb: { position: "absolute", width: 208, height: 208, borderRadius: 104, right: -75, top: -63, backgroundColor: "#118672" },
  bannerHalo: { position: "absolute", width: 100, height: 100, borderRadius: 50, borderWidth: 1, borderColor: "#A7EEDD55", right: -9, bottom: -56 },
  bannerTitle: { color: colors.surface, fontSize: 20, lineHeight: 25, fontWeight: "700" },
  bannerCaption: { color: "#E1F9F2", fontSize: 13, lineHeight: 19 },
  bannerProgress: { gap: 3 },
  bannerButton: { alignSelf: "flex-start", borderRadius: 24, backgroundColor: colors.surface, minHeight: 44, justifyContent: "center", paddingHorizontal: 14 },
  planHeading: { flexDirection: "row", gap: 12, alignItems: "center" },
  calendarTile: { height: 51, width: 51, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: colors.accent },
  desktopColumns: { flexDirection: "row", alignItems: "flex-start", gap: 24 },
  mainColumn: { flex: 3, minWidth: 0, gap: 20 },
  sideColumn: { flex: 2, minWidth: 0, gap: 16 },
  section: { gap: 16 },
  mobileReviews: { gap: 16 },
  recentRows: { gap: 10 },
  todayCard: { backgroundColor: colors.surface, padding: 10 },
  lessonLine: { flexDirection: "row", gap: 10, alignItems: "center", minHeight: 48 },
  play: { width: 33, height: 33, borderRadius: 17, backgroundColor: colors.primary, justifyContent: "center", alignItems: "center" },
  lessonAction: { alignItems: "center", gap: 2 },
  lessonActionText: { color: colors.primaryDark, fontSize: 11, fontWeight: "700" },
  shortcuts: { flexDirection: "row", gap: 8 },
  toolsSection: { gap: 10 },
  shortcut: { flex: 1, minWidth: 0, minHeight: 92, justifyContent: "center", alignItems: "center", paddingVertical: 9, paddingHorizontal: 4, gap: 6, borderRadius: 16 },
  shortcutIcon: { backgroundColor: colors.primarySoft, width: 37, height: 37, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  shortcutText: { textAlign: "center", color: colors.text, fontSize: 12, lineHeight: 16, fontWeight: "700" },
  listCard: { flexDirection: "row", alignItems: "center", padding: 12, gap: 10, minHeight: 64 },
  listText: { flex: 1, minWidth: 0, gap: 3 },
  pressed: { backgroundColor: colors.primarySoft },
  conversations: { gap: 10, paddingBottom: 12 },
});
