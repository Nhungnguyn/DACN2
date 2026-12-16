import { useCallback, useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useAuth } from "../../../auth/AuthContext";
import { libraryApi } from "../../../services/library";
import { accessPdf } from "../../../services/pdfAccess";
import { chatApi } from "../../../services/chat";
import { studyApi } from "../../../services/studyPlans";
import { PrimaryButton } from "../../../components/PrimaryButton";
import { Badge, DeleteConfirmation, Heading, RemoteState, SectionHeading, StudyScreen, ui, formatFileSize } from "../components/LibraryUI";
import { documentState, friendlyError } from "../presentation";
import { useRemote, useRemoteList } from "../hooks/useRemote";
import { useDemoIndex } from "../hooks/useDemoIndex";

export default function DocumentDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { runAuthenticated } = useAuth();
  const aiStatus = useRemote(useCallback(() => runAuthenticated(token => chatApi.status(token)), [runAuthenticated]));
  const planner = useRemote(useCallback(() => runAuthenticated(token => studyApi.status(token)), [runAuthenticated]));
  const automatic = !!aiStatus.data?.automatic_indexing;
  const demo = useDemoIndex(automatic ? id : undefined);
  const [pdfAction, setPdfAction] = useState<"open" | "download" | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  async function handlePdf(action: "open" | "download") {
    if (pdfAction) return;
    setPdfAction(action); setPdfError(null);
    try { await accessPdf(id, action, () => runAuthenticated(token => libraryApi.pdf(token, id))); }
    catch (error) { setPdfError(error instanceof Error ? error.message : "Không thể mở PDF."); }
    finally { setPdfAction(null); }
  }
  const metadata = useRemote(useCallback(() => runAuthenticated(token => libraryApi.document(token, id)), [runAuthenticated, id]));
  const chunks = useRemoteList(useCallback((offset: number) => runAuthenticated(token => libraryApi.chunks(token, id, offset)), [runAuthenticated, id]), 50);
  const [indexing, setIndexing] = useState(false);
  const [indexError, setIndexError] = useState<string | null>(null);
  const [indexNotice, setIndexNotice] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [processingError, setProcessingError] = useState<string | null>(null);
  async function processPdf() {
    if (processing) return;
    setProcessing(true); setProcessingError(null);
    try {
      await runAuthenticated(token => libraryApi.processDocument(token, id));
      await Promise.all([metadata.reload(), chunks.reload()]);
    } catch (error) {
      setProcessingError(error instanceof Error ? error.message : "Không thể xử lý PDF.");
      await metadata.reload();
    } finally { setProcessing(false); }
  }
  async function indexDocument() {
    if (indexing) return;
    setIndexing(true); setIndexError(null); setIndexNotice(null);
    try {
      const result = await runAuthenticated(token => libraryApi.indexDocument(token, id));
      setIndexNotice(`Đã lập chỉ mục ${result.embedded_chunk_count}/${result.chunk_count} đoạn.${result.embedded_chunk_count < result.chunk_count ? " Bấm chuẩn bị tiếp để xử lý batch còn lại." : ""}`);
      await metadata.reload();
    } catch (error) {
      setIndexError(error instanceof Error ? error.message : "Không thể lập chỉ mục tài liệu.");
      await metadata.reload();
    } finally { setIndexing(false); }
  }
  return <StudyScreen>
    <Pressable accessibilityRole="button" style={{ minHeight: 44, justifyContent: "center" }} onPress={() => router.canGoBack() ? router.back() : router.replace("/(tabs)/documents")}><Text style={ui.link}>← Quay lại</Text></Pressable>
    <RemoteState loading={metadata.loading} error={metadata.error} onRetry={() => void metadata.reload()} />
    {!metadata.loading && !metadata.error && metadata.data ? <>
      <Heading title={metadata.data.title} subtitle={`${metadata.data.page_count ?? "?"} trang · ${formatFileSize(metadata.data.size_bytes)}`} />
      <Badge label={automatic && demo.job?.status === "completed" ? "Đã chuẩn bị cho AI" : documentState(metadata.data).label}
        tone={automatic && demo.job?.status === "completed" ? "ready" : documentState(metadata.data).tone} />
      <PrimaryButton label="Hỏi AI về tài liệu này" disabled={metadata.data.status !== "ready" || metadata.data.chunk_count === 0} onPress={() => router.push({ pathname: "/(tabs)/chat", params: { documentId: id } })} />
      <PrimaryButton label={Platform.OS === "web" ? "Mở PDF" : "Mở / chia sẻ PDF"} secondary loading={pdfAction === "open"} disabled={pdfAction !== null} onPress={() => void handlePdf("open")} />
      {Platform.OS === "web" ? <PrimaryButton label="Tải PDF" secondary loading={pdfAction === "download"} disabled={pdfAction !== null} onPress={() => void handlePdf("download")} /> : null}
      {pdfError ? <Text accessibilityRole="alert" style={ui.error}>{friendlyError(pdfError)}</Text> : null}
      <PrimaryButton label="Tóm tắt bằng AI" secondary disabled={metadata.data.status!=="ready"||metadata.data.chunk_count===0} onPress={()=>router.push({pathname:"/learning/summary/[id]",params:{id}})} />
      <View style={ui.card}>
        <Text style={ui.sectionTitle}>Bạn muốn học PDF này thế nào?</Text>
        {planner.data?.enabled&&!planner.error&&metadata.data.status==="ready"&&metadata.data.chunk_count>0?<>
          <PrimaryButton label="Học toàn bộ tài liệu" onPress={()=>router.push({
            pathname:"/study/new",params:{documentId:id,subjectId:metadata.data!.subject_id,scope:"full"},
          })}/>
          {planner.data.curriculum_configured?<PrimaryButton label="Học kiến thức trọng tâm" secondary onPress={()=>router.push({
            pathname:"/study/new",params:{documentId:id,subjectId:metadata.data!.subject_id,scope:"priority"},
          })}/>:null}
        </>:null}
        <PrimaryButton label="Ôn tập nhanh" secondary onPress={()=>router.push({pathname:"/learning/quizzes/[id]",params:{id,mode:"practice"}})} />
        <Text style={ui.caption}>Chuẩn bị kiểm tra</Text>
        <PrimaryButton label="Tạo bài kiểm tra bằng AI" secondary disabled={metadata.data.status!=="ready"||metadata.data.chunk_count===0} onPress={()=>router.push({pathname:"/learning/create-quiz",params:{documentId:id}})} />
      </View>
      {metadata.data.processing_error ? <Text style={ui.error}>{metadata.data.processing_error}</Text> : null}
      {metadata.data.chunk_count === 0 ? <>
        <Text style={ui.muted}>Có thể thử trích xuất lại file đã lưu. File scan vẫn cần OCR, hiện chưa hỗ trợ.</Text>
        <PrimaryButton label="Thử xử lý PDF" loading={processing} disabled={indexing} onPress={() => void processPdf()} />
        {processingError ? <Text accessibilityRole="alert" style={ui.error}>{friendlyError(processingError)}</Text> : null}
      </> : null}
      {automatic ? <>
        {demo.loading ? <Text style={ui.muted}>Đang kiểm tra trạng thái AI cho PDF…</Text> : null}
        {demo.error ? <><Text accessibilityRole="alert" style={ui.error}>{friendlyError(demo.error)}</Text>
          <PrimaryButton label="Kiểm tra lại PDF" secondary onPress={demo.reload} /></> : null}
        {demo.job ? <Text accessibilityLiveRegion="polite" style={ui.muted}>{demo.job.embedded_chunk_count}/{demo.job.chunk_count} đoạn đã lập chỉ mục.{demo.job.status === "waiting" ? " Đang chờ hạn mức theo phút." : ""}</Text> : null}
        {demo.job?.error ? <Text accessibilityRole="alert" style={ui.error}>{friendlyError(demo.job.error)}</Text> : null}
        {demo.job && demo.job.status !== "completed" ? <PrimaryButton label="Chuẩn bị tài liệu cho AI" loading={demo.running}
          disabled={!aiStatus.data?.enabled || !aiStatus.data?.configured || !!demo.error || demo.job.can_index === false} onPress={() => void demo.start()} /> : null}
        {demo.job?.can_index === false && !demo.job.error ? <Text style={ui.error}>Ngân sách lập chỉ mục đã hết hoặc đang dừng.</Text> : null}
      </> : null}
      {!automatic && metadata.data.status === "ready" && metadata.data.chunk_count > metadata.data.embedded_chunk_count ? <>
        <Text style={ui.muted}>{metadata.data.embedded_chunk_count}/{metadata.data.chunk_count} đoạn đã có embedding. Việc lập chỉ mục sẽ gửi nội dung PDF đã trích xuất đến dịch vụ AI đã cấu hình.</Text>
        <Text style={ui.muted}>{aiStatus.error ? friendlyError(aiStatus.error) : aiStatus.loading ? "Đang kiểm tra AI…" : aiStatus.data?.enabled && aiStatus.data.configured ? "Chuẩn bị nội dung sẽ sử dụng quota AI của tài khoản." : "AI chưa sẵn sàng. Bạn vẫn có thể đọc PDF và làm các bộ đề đã lưu. Tạo câu hỏi từ PDF cần dịch vụ AI được bật."}</Text>
        <PrimaryButton label="Chuẩn bị tài liệu cho AI" loading={indexing} disabled={!aiStatus.data?.enabled || !aiStatus.data?.configured || !!aiStatus.error || processing} onPress={() => void indexDocument()} />
        {indexError ? <Text accessibilityRole="alert" style={ui.error}>{friendlyError(indexError)}</Text> : null}
      </> : null}
      {indexNotice ? <Text accessibilityLiveRegion="polite" style={ui.link}>{indexNotice}</Text> : null}
      <SectionHeading title="Nội dung tài liệu" />
      <RemoteState loading={chunks.loading} error={chunks.error} empty={chunks.data.length ? undefined : "Chưa có văn bản trích xuất. File scan có thể cần OCR."} onRetry={() => void chunks.reload()} />
      {!chunks.loading && !chunks.error ? chunks.data.map(chunk => <View key={chunk.id} style={ui.card}><Text style={ui.eyebrow}>Trang {chunk.page_start}{chunk.page_end !== chunk.page_start ? `–${chunk.page_end}` : ""} · Đoạn {chunk.chunk_index + 1}</Text><Text selectable style={{ color: "#1D2A26", fontSize: 16, lineHeight: 26 }}>{chunk.text}</Text></View>) : null}
      {chunks.hasMore && !chunks.loading ? <PrimaryButton label="Tải thêm nội dung" secondary onPress={() => void chunks.loadMore()} /> : null}
      <DeleteConfirmation title="Xóa tài liệu PDF" message="File PDF và các đoạn trích xuất của tài liệu này sẽ bị xóa. Nếu tài liệu đã có hội thoại hoặc bài luyện, hệ thống sẽ giữ lại và từ chối xóa." onConfirm={async () => { await runAuthenticated(token => libraryApi.deleteDocument(token, id)); router.back(); }} />
    </> : null}
  </StudyScreen>;
}
