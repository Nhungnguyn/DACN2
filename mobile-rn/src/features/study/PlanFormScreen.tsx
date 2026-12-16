import { useCallback, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useAuth } from "../../auth/AuthContext";
import { PrimaryButton } from "../../components/PrimaryButton";
import { AppIcon } from "../../components/AppIcon";
import { colors } from "../../theme";
import { libraryApi } from "../../services/library";
import { studyApi, type KnowledgeLevel, type Plan, type PlanInput, type PlanPreview } from "../../services/studyPlans";
import { UploadPdfDialog } from "../library/components/UploadPdfDialog";
import { Choice, Field } from "../flashcards/components";
import { formatFileSize, RemoteState, ScreenTopBar, StudyScreen, ui } from "../library/components/LibraryUI";
import { useRemote, useRemoteList } from "../library/hooks/useRemote";
import { StudyGate } from "./components";
import { addDays, deviceTimezone, formatStudyDate, todayInZone } from "./dateMath";
import CurriculumPanel from "./CurriculumPanel";
import { ExamDateField } from "./ExamDateField";
import { documentState } from "../library/presentation";

const headings = ["Chọn môn học và PDF", "Thiết lập mục tiêu", "Chọn cách lập lịch", "Kiểm tra và xác nhận"];
const levels: [KnowledgeLevel, string][] = [
  ["foundation", "Chưa học, muốn bắt đầu từ đầu"], ["developing", "Đã học nhưng chưa nắm vững"], ["confident", "Đã hiểu, muốn luyện đề"],
];

export default function PlanFormScreen() { return <StudyGate><Loader /></StudyGate>; }

function Loader() {
  const { id, subjectId, documentId, scope } = useLocalSearchParams<{ id?: string; subjectId?: string; documentId?: string; scope?: string }>();
  const { runAuthenticated } = useAuth();
  const plan = useRemote(useCallback(() => id ? runAuthenticated(token => studyApi.plan(token, id)) : Promise.resolve(null), [id, runAuthenticated]));
  if (id && (!plan.data || plan.error)) return <StudyScreen reading branded={false}><ScreenTopBar title="Chỉnh mục tiêu" /><RemoteState loading={plan.loading} error={plan.error} onRetry={() => void plan.reload()} /></StudyScreen>;
  return <Form key={id ?? documentId ?? "new"} initial={plan.data ?? undefined} preselectedSubject={subjectId} preselectedDocument={documentId} focusTopics={scope==="priority"} />;
}

function Form({ initial, preselectedSubject, preselectedDocument, focusTopics }: { initial?: Plan; preselectedSubject?: string; preselectedDocument?: string; focusTopics:boolean }) {
  const { runAuthenticated } = useAuth();
  const subjects = useRemoteList(useCallback((offset: number) => runAuthenticated(token => libraryApi.subjects(token, offset)), [runAuthenticated]));
  const [step, setStep] = useState(initial ? 1 : 0);
  const [title, setTitle] = useState(initial?.title ?? "");
  const [exam, setExam] = useState(initial?.exam_date ?? "");
  const [minutes, setMinutes] = useState(initial?.daily_minutes.toString() ?? "60");
  const [zone, setZone] = useState(initial?.timezone ?? deviceTimezone());
  const [subjectId, setSubjectId] = useState(initial?.subject_id ?? preselectedSubject);
  const [documentIds, setDocumentIds] = useState(initial?.document_ids ?? (preselectedSubject && preselectedDocument ? [preselectedDocument] : []));
  const feature = useRemote(useCallback(() => runAuthenticated(token => studyApi.status(token)), [runAuthenticated]));
  const [includeGoal, setIncludeGoal] = useState(!initial || !!initial.goal);
  const [method, setMethod] = useState<"rules"|"gemini">();
  const [score, setScore] = useState(initial?.goal ? (initial.goal.target_score_tenths / 10).toString().replace(".", ",") : "8");
  const [level, setLevel] = useState<KnowledgeLevel>(initial?.goal?.knowledge_level ?? "developing");
  const [upload, setUpload] = useState(false);
  const [preview, setPreview] = useState<PlanPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const documents = useRemoteList(useCallback((offset: number) => subjectId
    ? runAuthenticated(token => libraryApi.documents(token, subjectId, offset)) : Promise.resolve([]), [subjectId, runAuthenticated]));
  const withGoal = !!feature.data?.goals_enabled && includeGoal;
  const aiConfigured = !!feature.data?.goals_enabled && feature.data.curriculum_configured === true;
  const canChooseAI = aiConfigured && documentIds.length === 1 && withGoal;
  const createWithAI = method==="gemini" || (method===undefined && focusTopics && canChooseAI);
  const today=todayInZone(zone.trim());
  const scoreValue = Number(score.replace(",", "."));
  const validScore = /^(?:[1-9]|10)(?:[.,]\d)?$/.test(score) && scoreValue <= 10;
  const firstDay = today ? addDays(today,1) : undefined;
  const lastDay = today ? addDays(today,180) : undefined;
  const parsedExam = new Date(`${exam}T00:00:00Z`);
  const validExam = !!firstDay && !!lastDay && exam>=firstDay && exam<=lastDay
    && Number.isFinite(parsedExam.getTime()) && parsedExam.toISOString().slice(0,10)===exam;
  const daysRemaining = validExam && today
    ? Math.round((Date.parse(`${exam}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000)
    : null;
  const validTargets = !!title.trim() && validExam
    && /^\d+$/.test(minutes) && Number(minutes) >= 1 && Number(minutes) <= 480 && !!zone.trim();
  const input: PlanInput | null = subjectId && documentIds.length > 0 && validTargets && (!withGoal || validScore)
    ? { title: title.trim(), subject_id: subjectId, document_ids: documentIds, exam_date: exam,
        daily_minutes: Number(minutes), timezone: zone.trim(),
        ...(withGoal ? { goal: { target_score_tenths: Math.round(scoreValue * 10), knowledge_level: level } } : {}) }
    : null;
  function goBack() {
    setError(null);
    setPreview(null);
    setStep(step === 3 && initial ? 1 : step - 1);
  }
  function continueWizard() {
    setError(null);
    if (step === 0 && (!subjectId || !documentIds.length)) {
      setError("Chọn môn học và ít nhất một PDF.");
      return;
    }
    if (step !== 0 && !input) {
      setError("Kiểm tra tên, ngày thi, số phút học và điểm mục tiêu từ 1 đến 10.");
      return;
    }
    if (step === 2 && createWithAI && !canChooseAI) {
      setError("Để phân tích bằng Gemini, hãy chọn một PDF và nhập mục tiêu học tập.");
      return;
    }
    setStep(initial && step === 1 ? 3 : step + 1);
  }
  async function processSchedule(commit: boolean) {
    if (inFlight.current || !input || (commit && !preview) || feature.loading || feature.error || !feature.data) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      if (commit && preview) {
        const approved = { ...input, preview_fingerprint: preview.fingerprint };
        const saved = await runAuthenticated(token => initial
          ? studyApi.update(token, initial.id, { ...approved, expected_version: initial.version })
          : studyApi.create(token, approved));
        router.replace({ pathname: "/study/plans/[id]", params: { id: saved.id } });
        return;
      }
      setPreview(await runAuthenticated(token => initial
        ? studyApi.previewUpdate(token, initial.id, { ...input, expected_version: initial.version })
        : studyApi.previewCreation(token, input)));
    } catch (reason) {
      setPreview(null);
      setError(reason instanceof Error ? reason.message : "Không thể kiểm tra lịch học.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  return <StudyScreen reading branded={false}>
    <ScreenTopBar title={initial ? "Chỉnh mục tiêu" : "Tạo lộ trình học tập"} />
    <RemoteState loading={feature.loading} error={feature.error} onRetry={() => void feature.reload()} />
    <View style={styles.stepIntro}>
      <View style={styles.stepIcon}><AppIcon name={step===0?"book":step===1?"target":step===2?"route":"calendar"} color={colors.blue}/></View>
      <View style={styles.stepText}>
        <Text style={ui.caption}>{initial ? initial.subject_name : `Bước ${step + 1} / ${headings.length}`}</Text>
        <Text accessibilityRole="header" style={ui.sectionTitle}>{headings[step]}</Text>
        {!initial ? <View accessibilityRole="progressbar" accessibilityLabel="Các bước tạo lộ trình"
          accessibilityValue={{min:0,max:4,now:step+1}} style={styles.segments}>
          {headings.map((heading,index)=><View key={heading} style={[styles.segment,index<=step&&styles.segmentFilled]}/>)}
        </View> : null}
      </View>
    </View>
    {step === 0 ? <>
      {initial ? <Text style={ui.cardTitle}>{initial.subject_name}</Text> : <View style={ui.card}>
        <Text style={ui.cardTitle}>Môn học</Text>
        <RemoteState loading={subjects.loading} error={subjects.error} onRetry={() => void subjects.reload()} />
        {!subjects.loading && !subjects.error && !subjects.data.length
          ? <PrimaryButton label="Thêm tài liệu và môn học" secondary onPress={() => router.push({ pathname: "/(tabs)/documents", params: { add: "1" } })} /> : null}
        {subjects.data.map(subject => <Choice key={subject.id} label={subject.name} active={subjectId === subject.id}
          onPress={() => { if (subject.id !== subjectId) { setSubjectId(subject.id); setDocumentIds([]); } }} />)}
        {subjects.hasMore ? <PrimaryButton label="Tải thêm môn" secondary onPress={() => void subjects.loadMore()} /> : null}
      </View>}
      {subjectId ? <View style={ui.card}>
        <Text style={ui.cardTitle}>Tài liệu cần ôn · đã chọn {documentIds.length}</Text>
        {withGoal?<Text style={ui.caption}>Phân tích bằng Gemini hiện hỗ trợ một PDF cho mỗi lộ trình.</Text>:null}
        <RemoteState loading={documents.loading} error={documents.error} onRetry={() => void documents.reload()} />
        {!documents.loading && !documents.error ? documents.data.filter(document => document.subject_id === subjectId).map(document =>
          <View key={document.id} style={{gap:4}}>
          <Choice label={document.title}
            active={documentIds.includes(document.id)} disabled={!!initial?.generated || (withGoal && document.status !== "ready" && !documentIds.includes(document.id))}
            onPress={() => setDocumentIds(ids => ids.includes(document.id) ? ids.filter(id => id !== document.id) : [...ids, document.id])} />
          <Text style={ui.caption}>{formatFileSize(document.size_bytes)} · {documentState(document).label}</Text>
          </View>) : null}
        {!initial?.generated ? <Pressable accessibilityRole="button" style={styles.upload} onPress={() => setUpload(true)}>
          <AppIcon name="plus"/><Text style={ui.eyebrow}>Tải PDF vào môn này</Text>
        </Pressable> : null}
        {documents.hasMore ? <PrimaryButton label="Tải thêm PDF" secondary onPress={() => void documents.loadMore()} /> : null}
      </View> : null}
    </> : null}
    {step === 1 ? <View style={ui.card}>
      <Field label="Tên kế hoạch" value={title} onChange={setTitle} maxLength={160} />
      <ExamDateField value={exam} onChange={setExam} disabled={false} firstDay={firstDay} lastDay={lastDay} />
      {daysRemaining!==null?<Text accessibilityLiveRegion="polite" style={ui.caption}>Còn {daysRemaining} ngày đến kỳ thi.</Text>:null}
      {today?<View style={ui.row}>{[[1,"Ngày mai"],[3,"3 ngày nữa"],[7,"7 ngày nữa"]].map(([days,label])=>
        <Choice key={days} label={String(label)} active={exam===addDays(today,Number(days))}
          onPress={()=>setExam(addDays(today,Number(days)))}/>)}</View>:null}
      <Field label="Số phút có thể học mỗi ngày" value={minutes} onChange={setMinutes} maxLength={3} inputMode="numeric" />
      {!initial?<Text style={ui.caption}>Mặc định 60 phút/ngày; bạn có thể chỉnh sửa.</Text>:null}
      <Field label="Múi giờ" value={zone} onChange={setZone} maxLength={64} />
      {withGoal ? <>
        <Field label="Điểm mục tiêu (thang 10)" value={score} onChange={setScore} maxLength={4} inputMode="decimal" />
        <View style={ui.row}>{[6,7,8,9,10].map(points=><Choice key={points} label={`${points} điểm`}
          active={scoreValue===points} onPress={()=>setScore(String(points))}/>)}</View>
        <Text style={ui.cardTitle}>Trình độ hiện tại</Text>
        <View style={styles.options}>{levels.map(([key, label]) => <Choice key={key} label={label} active={level === key} onPress={() => setLevel(key)} />)}</View>
      </> : feature.data?.goals_enabled ? <PrimaryButton label="Thêm điểm mục tiêu và trình độ" secondary onPress={() => setIncludeGoal(true)} />
        : feature.data && !feature.loading ? <Text style={ui.muted}>Điểm mục tiêu và trình độ chưa được bật trên môi trường này.</Text> : null}
    </View> : null}
    {step === 2 ? <View style={ui.card}>
      <Choice label="Lộ trình cơ bản theo quy tắc" active={!createWithAI} onPress={() => setMethod("rules")} />
      <Text style={ui.muted}>Xếp lịch đọc PDF và ôn tập từ dữ liệu đã lưu.</Text>
      {aiConfigured ? <>
        <Choice label="Phân tích bằng Gemini" active={createWithAI} disabled={!canChooseAI} onPress={() => setMethod("gemini")} />
        <Text style={ui.muted}>{canChooseAI
          ? "Kiểm tra phạm vi và ngân sách, sau đó xác nhận chủ đề trước khi Gemini soạn bài."
          : "Chọn một PDF và thiết lập điểm mục tiêu để dùng Gemini."}</Text>
      </> : <Text style={ui.caption}>Phân tích lộ trình bằng Gemini chưa được bật trên máy chủ này.</Text>}
    </View> : null}
    {step === 3 && input ? <>
      <View style={ui.card}>
        <Text style={ui.cardTitle}>{input.title}</Text>
        <Text style={ui.muted}>{initial?.subject_name ?? subjects.data.find(subject => subject.id === subjectId)?.name} · {input.document_ids.length} PDF</Text>
        <Text style={ui.muted}>Thi ngày {formatStudyDate(input.exam_date)} · {daysRemaining} ngày còn lại · {input.daily_minutes} phút/ngày</Text>
        {input.goal ? <Text style={ui.caption}>Mục tiêu {(input.goal.target_score_tenths / 10).toLocaleString("vi-VN")}/10 · {levels.find(([key]) => key === input.goal?.knowledge_level)?.[1]}</Text> : null}
      </View>
      {createWithAI ? <CurriculumPanel key={JSON.stringify(input)} input={input} /> : <>
        {preview ? <PreviewSchedule key={preview.fingerprint} preview={preview} editing={!!initial} /> : null}
        <PrimaryButton label={preview ? initial ? "Xác nhận áp dụng mục tiêu" : "Lưu lộ trình" : "Xem trước lịch học"}
          loading={busy} onPress={() => void processSchedule(!!preview)} />
      </>}
    </> : null}
    {error ? <Text accessibilityRole="alert" style={ui.error}>{error}</Text> : null}
    <View style={styles.options}>
      {step > 0 && (!initial || step !== 1 || !initial.generated) ? <PrimaryButton
        label={initial && step === 1 ? "Đổi tài liệu ôn" : "Quay lại bước trước"} secondary disabled={busy} onPress={goBack} /> : null}
      {step < 3 ? <PrimaryButton label="Tiếp tục" disabled={feature.loading || !!feature.error} onPress={continueWizard} /> : null}
    </View>
    {upload && subjectId ? <UploadPdfDialog fixedSubjectId={subjectId} onClose={() => setUpload(false)} onUploaded={async document => {
      if (document.status === "ready") setDocumentIds(ids => ids.includes(document.id) ? ids : [...ids, document.id]);
      await documents.reload();
    }} /> : null}
  </StudyScreen>;
}

const styles=StyleSheet.create({
  stepIntro:{flexDirection:"row",alignItems:"center",gap:12,padding:14,backgroundColor:colors.blueSoft,borderRadius:16},
  stepIcon:{width:42,height:42,borderRadius:14,backgroundColor:colors.surface,alignItems:"center",justifyContent:"center"},
  stepText:{flex:1,gap:4},
  segments:{flexDirection:"row",gap:5,marginTop:4},
  segment:{flex:1,height:4,borderRadius:4,backgroundColor:"#CCDCF2"},
  segmentFilled:{backgroundColor:colors.primary},
  upload:{minHeight:70,borderWidth:1,borderStyle:"dashed",borderColor:"#94CDBD",borderRadius:14,backgroundColor:"#F1FBF7",alignItems:"center",justifyContent:"center",gap:4},
  options:{gap:8},
});

function PreviewSchedule({ preview, editing }: { preview: PlanPreview; editing: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const pending = preview.proposed.filter(task => !task.scheduled_for).length;
  return <>
    <View style={ui.card}>
      <Text style={ui.sectionTitle}>Lịch học dự kiến</Text>
      <Text style={ui.muted}>{preview.proposed.length - pending} bài được xếp lịch · {pending} bài chưa xếp lịch</Text>
      {editing ? <Text style={ui.caption}>{preview.completed_count} bài đã hoàn thành được giữ nguyên.</Text> : null}
    </View>
    {editing && preview.previous.length ? <ScheduleRows title="Lịch hiện tại" tasks={preview.previous} expanded={expanded} /> : null}
    <ScheduleRows title={editing ? "Lịch sau khi áp dụng" : "Các bài dự kiến"} tasks={preview.proposed} expanded={expanded} />
    {Math.max(preview.previous.length, preview.proposed.length) > 8 ? <PrimaryButton secondary
      label={expanded ? "Thu gọn danh sách" : "Xem toàn bộ bài trong lịch"} onPress={() => setExpanded(!expanded)} /> : null}
  </>;
}

function ScheduleRows({ title, tasks, expanded }: { title: string; tasks: PlanPreview["proposed"]; expanded: boolean }) {
  return <View style={ui.card}>
    <Text style={ui.cardTitle}>{title}</Text>
    {(expanded ? tasks : tasks.slice(0, 8)).map((task, index) => <View key={index}>
      <Text style={ui.cardTitle}>{task.title}</Text>
      <Text style={ui.caption}>{task.scheduled_for ? formatStudyDate(task.scheduled_for) : "Chưa xếp lịch"} · {task.minutes} phút</Text>
    </View>)}
  </View>;
}
