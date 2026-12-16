import { useCallback, useRef, useState } from "react";
import { Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useAuth } from "../../auth/AuthContext";
import { PrimaryButton } from "../../components/PrimaryButton";
import { libraryApi } from "../../services/library";
import { studyApi, type KnowledgeLevel, type Plan, type PlanInput, type PlanPreview } from "../../services/studyPlans";
import { UploadPdfDialog } from "../library/components/UploadPdfDialog";
import { BackLink, Choice, Field } from "../flashcards/components";
import { Badge, Heading, Progress, RemoteState, StudyScreen, ui } from "../library/components/LibraryUI";
import { useRemote, useRemoteList } from "../library/hooks/useRemote";
import { StudyGate } from "./components";
import { deviceTimezone, formatStudyDate } from "./dateMath";
import CurriculumPanel from "./CurriculumPanel";
import { ExamDateField } from "./ExamDateField";

const headings = ["Chọn môn học và PDF", "Thiết lập mục tiêu", "Chọn cách lập lịch", "Kiểm tra và xác nhận"];
const levels: [KnowledgeLevel, string][] = [
  ["foundation", "Cần học nền tảng"], ["developing", "Đã biết một phần"], ["confident", "Khá tự tin"],
];

export default function PlanFormScreen() { return <StudyGate><Loader /></StudyGate>; }

function Loader() {
  const { id, subjectId, documentId } = useLocalSearchParams<{ id?: string; subjectId?: string; documentId?: string }>();
  const { runAuthenticated } = useAuth();
  const plan = useRemote(useCallback(() => id ? runAuthenticated(token => studyApi.plan(token, id)) : Promise.resolve(null), [id, runAuthenticated]));
  if (id && (!plan.data || plan.error)) return <StudyScreen><BackLink /><RemoteState loading={plan.loading} error={plan.error} onRetry={() => void plan.reload()} /></StudyScreen>;
  return <Form key={id ?? documentId ?? "new"} initial={plan.data ?? undefined} preselectedSubject={subjectId} preselectedDocument={documentId} />;
}

function Form({ initial, preselectedSubject, preselectedDocument }: { initial?: Plan; preselectedSubject?: string; preselectedDocument?: string }) {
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
  const [createWithAI, setCreateWithAI] = useState(false);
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
  const scoreValue = Number(score.replace(",", "."));
  const validScore = /^(?:[1-9]|10)(?:[.,]\d)?$/.test(score) && scoreValue <= 10;
  const validTargets = !!title.trim() && /^\d{4}-\d{2}-\d{2}$/.test(exam)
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
    if (step === 2 && createWithAI && (!withGoal || documentIds.length !== 1)) {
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
  return <StudyScreen reading><BackLink />
    <Heading title={initial ? "Chỉnh mục tiêu" : "Tạo lộ trình học tập"} subtitle={initial?.subject_name} />
    <RemoteState loading={feature.loading} error={feature.error} onRetry={() => void feature.reload()} />
    <View style={ui.card}>
      <Badge label={initial ? (step === 3 ? "Xem trước lịch" : "Mục tiêu hiện tại") : `Bước ${step + 1}/4`} />
      <Text accessibilityRole="header" style={ui.sectionTitle}>{headings[step]}</Text>
      {!initial ? <Progress label="Các bước tạo lộ trình" value={(step + 1) * 25} /> : null}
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
        <RemoteState loading={documents.loading} error={documents.error} onRetry={() => void documents.reload()} />
        {!documents.loading && !documents.error ? documents.data.filter(document => document.subject_id === subjectId).map(document =>
          <Choice key={document.id} label={document.status === "ready" ? document.title : `${document.title} · Chưa sẵn sàng`}
            active={documentIds.includes(document.id)} disabled={!!initial?.generated || (withGoal && document.status !== "ready" && !documentIds.includes(document.id))}
            onPress={() => setDocumentIds(ids => ids.includes(document.id) ? ids.filter(id => id !== document.id) : [...ids, document.id])} />) : null}
        {!initial?.generated ? <PrimaryButton label="Tải PDF vào môn này" secondary onPress={() => setUpload(true)} /> : null}
        {documents.hasMore ? <PrimaryButton label="Tải thêm PDF" secondary onPress={() => void documents.loadMore()} /> : null}
      </View> : null}
    </> : null}
    {step === 1 ? <View style={ui.card}>
      <Field label="Tên kế hoạch" value={title} onChange={setTitle} maxLength={160} />
      <ExamDateField value={exam} onChange={setExam} disabled={false} />
      <Field label="Số phút có thể học mỗi ngày" value={minutes} onChange={setMinutes} maxLength={3} inputMode="numeric" />
      <Field label="Múi giờ" value={zone} onChange={setZone} maxLength={64} />
      {withGoal ? <>
        <Field label="Điểm mục tiêu (thang 10)" value={score} onChange={setScore} maxLength={4} inputMode="decimal" />
        <Text style={ui.cardTitle}>Trình độ hiện tại</Text>
        <View style={ui.row}>{levels.map(([key, label]) => <Choice key={key} label={label} active={level === key} onPress={() => setLevel(key)} />)}</View>
      </> : feature.data?.goals_enabled ? <PrimaryButton label="Thêm điểm mục tiêu và trình độ" secondary onPress={() => setIncludeGoal(true)} />
        : feature.data && !feature.loading ? <Text style={ui.muted}>Điểm mục tiêu và trình độ chưa được bật trên môi trường này.</Text> : null}
    </View> : null}
    {step === 2 ? <View style={ui.card}>
      <Choice label="Lộ trình cơ bản theo quy tắc" active={!createWithAI} onPress={() => setCreateWithAI(false)} />
      <Text style={ui.muted}>Xếp lịch đọc PDF và ôn tập từ dữ liệu đã lưu.</Text>
      {feature.data?.goals_enabled && feature.data.curriculum_configured !== false ? <>
        <Choice label="Phân tích bằng Gemini" active={createWithAI} onPress={() => { setCreateWithAI(true); setIncludeGoal(true); }} />
        <Text style={ui.muted}>Có thể kiểm tra phạm vi ở bước sau. Chỉ bắt đầu phân tích khi máy chủ xác nhận quyền dùng PDF và ngân sách.</Text>
      </> : <Text style={ui.caption}>Phân tích lộ trình bằng Gemini chưa được bật trên máy chủ này.</Text>}
    </View> : null}
    {step === 3 && input ? <>
      <View style={ui.card}>
        <Text style={ui.cardTitle}>{input.title}</Text>
        <Text style={ui.muted}>{initial?.subject_name ?? subjects.data.find(subject => subject.id === subjectId)?.name} · {input.document_ids.length} PDF</Text>
        <Text style={ui.muted}>Thi ngày {formatStudyDate(input.exam_date)} · {input.daily_minutes} phút/ngày</Text>
        {input.goal ? <Text style={ui.caption}>Mục tiêu {(input.goal.target_score_tenths / 10).toLocaleString("vi-VN")}/10 · {levels.find(([key]) => key === input.goal?.knowledge_level)?.[1]}</Text> : null}
      </View>
      {createWithAI ? <CurriculumPanel key={JSON.stringify(input)} input={input} /> : <>
        {preview ? <PreviewSchedule key={preview.fingerprint} preview={preview} editing={!!initial} /> : null}
        <PrimaryButton label={preview ? initial ? "Xác nhận áp dụng mục tiêu" : "Lưu lộ trình" : "Xem trước lịch học"}
          loading={busy} onPress={() => void processSchedule(!!preview)} />
      </>}
    </> : null}
    {error ? <Text accessibilityRole="alert" style={ui.error}>{error}</Text> : null}
    <View style={ui.row}>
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
