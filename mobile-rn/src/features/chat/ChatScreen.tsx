import { useCallback, useEffect, useRef, useState, type ComponentRef } from "react";
import { router, useLocalSearchParams } from "expo-router";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";

import { useAuth } from "../../auth/AuthContext";
import { PrimaryButton } from "../../components/PrimaryButton";
import {
  libraryApi,
  type StudyDocument,
  type Subject,
} from "../../services/library";
import { chatApi, type ChatHistory, type ChatSource } from "../../services/chat";
import { learningApi } from "../../services/documentLearning";
import { accessPdf } from "../../services/pdfAccess";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppIcon } from "../../components/AppIcon";
import { friendlyError } from "../library/presentation";
import { colors } from "../../theme";
import {
  Badge,
  EmptyState,
  Heading,
  ScreenTopBar,
  RemoteState,
  ui,
} from "../library/components/LibraryUI";
import { StudyMascot } from "../../components/StudyIllustrations";
import { useRemote, useRemoteList } from "../library/hooks/useRemote";
import { useDemoIndex } from "../library/hooks/useDemoIndex";
import { isQuizRequest, receivedChatTurn } from "./chatState";

type ScopeKind = "subject" | "document";
type ChatRoute = {documentId?:string;conversationId?:string;pageRanges?:string;topic?:string;taskId?:string;resultId?:string;questionId?:string};

export default function ChatScreen() {
  const params=useLocalSearchParams<ChatRoute>();
  const [question,setQuestion]=useState("");
  return <ChatContent key={JSON.stringify([params.documentId,params.taskId,params.pageRanges,params.topic])}
    params={params} question={question} setQuestion={setQuestion}/>;
}

function ChatContent({params,question,setQuestion}:{params:ChatRoute;question:string;setQuestion:React.Dispatch<React.SetStateAction<string>>}) {
  const { runAuthenticated } = useAuth();
  const [sourcePicker, setSourcePicker] = useState(false);
  const [historyPicker, setHistoryPicker] = useState(false);
  const [composerFocused, setComposerFocused] = useState(false);
  const [sourceQuery, setSourceQuery] = useState("");
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const openedLink = useRef("");
  const aiStatus = useRemote(useCallback(
    () => runAuthenticated(token => chatApi.status(token)), [runAuthenticated],
  ));
  const aiReady = !aiStatus.loading && !aiStatus.error && !!aiStatus.data?.enabled && !!aiStatus.data.configured && !aiStatus.data.unavailable_reason;
  const requestGeneration = useRef(0);
  const subjects = useRemoteList(
    useCallback(
      (offset: number) =>
        runAuthenticated(token => libraryApi.subjects(token, offset)),
      [runAuthenticated],
    ),
  );
  const documents = useRemoteList(
    useCallback(
      (offset: number) =>
        runAuthenticated(token => libraryApi.documents(token, undefined, offset)),
      [runAuthenticated],
    ),
  );
  const conversations = useRemoteList(
    useCallback(
      (offset: number) =>
        runAuthenticated(token => chatApi.conversations(token, offset)),
      [runAuthenticated],
    ),
    50,
  );

  const [preferredScope, setScopeKind] = useState<ScopeKind>(params.documentId ? "document" : "subject");
  const automatic = !!aiStatus.data?.automatic_indexing;
  const supportsSubject = !automatic || aiStatus.data?.subject_chat === true;
  const scopeKind = supportsSubject ? preferredScope : "document";
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null);
  const [selectedDocumentId, setSelectedDocumentId] = useState<string | null>(params.documentId ?? null);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(
    null,
  );
  const [lessonConversationId, setLessonConversationId] = useState<string|null>(null);
  const [history, setHistory] = useState<ChatHistory | null>(null);
  const [unsyncedHistoryId, setUnsyncedHistoryId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [opening, setOpening] = useState(false);
  const [openingCitation, setOpeningCitation] = useState<string | null>(null);
  const [indexing, setIndexing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const subjectId = selectedSubjectId ?? subjects.data[0]?.id ?? null;
  const documentId = selectedDocumentId ?? documents.data[0]?.id ?? null;
  let lessonPageRanges:{page_start:number;page_end:number}[]=[];
  if(params.pageRanges){
    try{
      const parsed=JSON.parse(params.pageRanges);
      if(Array.isArray(parsed))lessonPageRanges=parsed.filter((item):item is {page_start:number;page_end:number}=>
        Number.isSafeInteger(item?.page_start)&&Number.isSafeInteger(item?.page_end)&&item.page_start>0&&item.page_end>=item.page_start);
    }catch{lessonPageRanges=[];}
  }
  const [lessonDetached,setLessonDetached]=useState(false);
  const lessonScopeActive=!lessonDetached&&scopeKind==="document"&&documentId===params.documentId&&!!(params.taskId||lessonPageRanges.length)&&(!activeConversationId||activeConversationId===lessonConversationId);
  const quizContext=useRemote(useCallback(()=>params.resultId&&params.questionId
    ? runAuthenticated(token=>learningApi.result(token,params.resultId!)):Promise.resolve(null),
    [runAuthenticated,params.resultId,params.questionId]));
  const incorrectQuestion=lessonScopeActive&&quizContext.data?.id===params.resultId&&quizContext.data?.task_id===params.taskId
    ? quizContext.data?.questions.find(item=>item.id===params.questionId&&!item.is_correct) : undefined;
  const selectedSubject = subjects.data.find(item => item.id === subjectId);
  const linkedDocument = useRemote(useCallback(() => params.documentId
    ? runAuthenticated(token => libraryApi.document(token,params.documentId!)) : Promise.resolve(null), [params.documentId,runAuthenticated]));
  const availableDocuments = linkedDocument.data && !documents.data.some(item => item.id === linkedDocument.data?.id)
    ? [linkedDocument.data,...documents.data] : documents.data;
  const selectedDocument = availableDocuments.find(item => item.id === documentId);
  const subjectDocuments = useRemote(useCallback(async () => {
    if (scopeKind !== "subject" || !subjectId) return null;
    let rows: StudyDocument[] = [];
    while (true) {
      const page = await runAuthenticated(token => libraryApi.documents(token,subjectId,rows.length));
      rows = rows.concat(page);
      if (page.length < 100) return { subjectId, rows };
    }
  }, [runAuthenticated,scopeKind,subjectId]));
  const scopedDocuments = scopeKind === "subject"
    ? subjectDocuments.data?.subjectId === subjectId ? subjectDocuments.data?.rows ?? [] : []
    : selectedDocument ? [selectedDocument] : [];
  const needsIndexing = scopedDocuments.some(item => item.status === "ready" && item.chunk_count > item.embedded_chunk_count);
  const sourceReady = scopedDocuments.some(item => item.status === "ready" && item.chunk_count > 0)
    && !(scopeKind === "subject" && (subjectDocuments.loading || !!subjectDocuments.error));
  const conversationMeta = conversations.data.find(item => item.id === activeConversationId);
  const quizDocumentId = activeConversationId
    ? conversationMeta?.scope_type === "document" ? conversationMeta.scope_id : undefined
    : scopeKind === "document" ? selectedDocument?.id : undefined;
  const demoSubjectId=automatic&&aiStatus.data?.subject_chat
    ? (activeConversationId ? (conversationMeta?.scope_type==="subject"?conversationMeta.scope_id:null) : scopeKind==="subject"?subjectId:null) : null;
  const demoSubjectKey=JSON.stringify([demoSubjectId,activeConversationId]);
  const demoSubject=useRemote(useCallback(async()=>{
    const [sourceSubject,conversation]=JSON.parse(demoSubjectKey) as [string|null,string|null];
    return sourceSubject
      ? {key:demoSubjectKey,data:await runAuthenticated(token=>chatApi.subjectSources(token,sourceSubject,conversation??undefined))}
      : null;
  },[demoSubjectKey,runAuthenticated]));
  const demoSubjectData=demoSubject.data?.key===demoSubjectKey&&!demoSubject.loading&&!demoSubject.error?demoSubject.data.data:null;
  const demo = useDemoIndex(automatic ? quizDocumentId : undefined);
  const demoNeedsIndex = !!demo.job && demo.job.embedded_chunk_count < demo.job.chunk_count;
  const availableSource = automatic ? (demoSubjectId ? !!demoSubjectData?.can_ask
    : !!demo.job && demo.job.chunk_count > 0 && demo.job.can_chat !== false
      && !demo.error) : sourceReady;
  const canAsk = aiReady && !unsyncedHistoryId && (activeConversationId
    ? !!history && !opening && (!automatic || availableSource) : availableSource);
  const sendDisabled = !question.trim() || !canAsk || indexing || opening || sending;
  const sourceLabel = activeConversationId ? conversationMeta?.scope_label ?? "Hội thoại đã lưu"
    : scopeKind === "subject" ? selectedSubject?.name : selectedDocument?.title;
  const noDocuments = !documents.loading && !documents.error && !linkedDocument.loading && !linkedDocument.error && availableDocuments.length === 0;
  const emptyChat = noDocuments && !history && !opening;

  let sendHint = "";
  if (sending) sendHint = "Đang gửi câu hỏi. Bạn vẫn có thể soạn câu tiếp theo.";
  else if (aiStatus.loading) sendHint = "Đang kiểm tra trạng thái AI…";
  else if (aiStatus.error) sendHint = "Không kiểm tra được trạng thái AI. Kiểm tra kết nối đến máy chủ StudyAI rồi thử lại.";
  else if (!aiStatus.data?.enabled) sendHint = "AI đang tắt trên máy chủ StudyAI. Hãy liên hệ người quản lý hệ thống.";
  else if (!aiStatus.data.configured) sendHint = "Máy chủ StudyAI chưa cấu hình AI. Hãy liên hệ người quản lý hệ thống.";
  else if (aiStatus.data.unavailable_reason) sendHint = aiStatus.data.unavailable_reason;
  else if (indexing) sendHint = "Đang lập chỉ mục PDF. Bạn có thể gửi khi quá trình hoàn tất.";
  else if (opening) sendHint = "Đang mở hội thoại…";
  else if (unsyncedHistoryId) sendHint = "Hãy chọn Tải lại lịch sử trước khi gửi câu hỏi tiếp theo.";
  else if (demoSubjectId) sendHint = demoSubject.loading ? "Đang kiểm tra nguồn đã duyệt của môn…" : demoSubject.error ?? demoSubjectData?.message ?? "Hãy kiểm tra lại nguồn của môn.";
  else if (automatic && !quizDocumentId) sendHint = "Hãy chọn một PDF đã được duyệt để hỏi đáp.";
  else if (automatic && demo.error) sendHint = demo.error;
  else if (automatic && demo.loading) sendHint = "Đang kiểm tra trạng thái AI cho PDF…";
  else if (automatic && demo.job?.can_chat === false) sendHint = "Ngân sách Gemini cho hỏi đáp đã hết hoặc đang dừng. Hãy kiểm tra lại trạng thái PDF.";
  else if (automatic && demoNeedsIndex && demo.job?.can_index === false && canAsk) sendHint = "Quota lập chỉ mục đã hết; bạn vẫn có thể chat bằng các đoạn văn bản đã trích xuất.";
  else if (automatic && demoNeedsIndex && canAsk) sendHint = "PDF đã trích xuất văn bản; có thể chat ngay. Chuẩn bị embedding là tùy chọn để tìm kiếm ngữ nghĩa.";
  else if (automatic && demoNeedsIndex) sendHint = "PDF đã trích xuất văn bản nhưng nguồn chưa sẵn sàng để hỏi. Kiểm tra trạng thái nguồn hoặc quota.";
  else if (!activeConversationId && scopeKind === "subject" && subjectDocuments.loading) sendHint = "Đang tải tài liệu của môn học…";
  else if (!activeConversationId && scopeKind === "subject" && subjectDocuments.error) sendHint = "Không tải được tài liệu của môn học. Hãy thử tải lại.";
  else if (!automatic && !activeConversationId && needsIndexing && sourceReady) sendHint = "PDF đã trích xuất văn bản; có thể chat ngay. Chuẩn bị embedding là tùy chọn để tìm kiếm ngữ nghĩa.";
  else if (!canAsk) sendHint = "Hãy chọn môn học có PDF đã xử lý hoặc chọn một PDF có văn bản để gửi câu hỏi.";

  const openConversation = useCallback(async (id: string) => {
    if (sending || indexing) return;
    const generation = ++requestGeneration.current;
    setOpening(true);
    setError(null);
    setNotice(null);
    try {
      const result = await runAuthenticated(token => chatApi.history(token, id));
      if (generation !== requestGeneration.current) return;
      setActiveConversationId(id);
      setLessonConversationId(null);
      setHistory(result);
      setUnsyncedHistoryId(null);
    } catch (reason) {
      if (generation === requestGeneration.current) setError(reason instanceof Error ? reason.message : "Không thể mở hội thoại.");
    } finally {
      if (generation === requestGeneration.current) setOpening(false);
    }
  }, [sending,indexing,runAuthenticated]);

  const startNewConversation = useCallback(() => {
    if (sending || indexing) return;
    requestGeneration.current++;
    setOpening(false);
    setActiveConversationId(null);
    setLessonConversationId(null);
    setHistory(null);
    setUnsyncedHistoryId(null);
    setError(null);
    setNotice(null);
  }, [sending,indexing]);

  function openQuizCreator() {
    if (!quizDocumentId) {
      setError("Hãy chọn Theo tài liệu và chọn một PDF để tạo bài kiểm tra.");
      setSourcePicker(true);
      return;
    }
    setError(null);
    const taskId=conversationMeta?.task_id??(lessonScopeActive?params.taskId:undefined);
    router.push({ pathname: "/learning/create-quiz", params: { documentId: quizDocumentId, ...(taskId?{taskId,topic:sourceLabel}:{}) } });
  }

  async function sendQuestion(prompt?: string) {
    const submittedDraft = prompt ?? question;
    const text = submittedDraft.trim();
    if (!text || sending || opening || indexing || !canAsk) return;
    if (isQuizRequest(text)) {
      openQuizCreator();
      if (quizDocumentId) setQuestion("");
      return;
    }
    if (!activeConversationId && !(scopeKind === "subject" ? subjectId : documentId)) {
      setError("Hãy chọn một môn học hoặc tài liệu trước khi hỏi.");
      return;
    }
    setSending(true);
    setError(null);
    setNotice(null);
    try {
      const input = activeConversationId
        ? { question: text, conversation_id: activeConversationId,
            ...(lessonScopeActive&&!params.taskId?{page_ranges:lessonPageRanges,topic:params.topic}: {}) }
        : scopeKind === "subject"
          ? { question: text, subject_id: subjectId! }
          : { question: text, document_id: documentId!,
              ...(lessonScopeActive?(params.taskId?{task_id:params.taskId}:{page_ranges:lessonPageRanges,topic:params.topic}): {}) };
      const result = await runAuthenticated(token => chatApi.ask(token, input));
      if (!prompt) setQuestion(current => current === submittedDraft ? "" : current);
      setActiveConversationId(result.conversation_id);
      if(lessonScopeActive)setLessonConversationId(result.conversation_id);
      setHistory(previous => receivedChatTurn(previous, text, result));
      try {
        const updated = await runAuthenticated(token => chatApi.history(token, result.conversation_id));
        setHistory(updated);
        setUnsyncedHistoryId(null);
      } catch {
        setUnsyncedHistoryId(result.conversation_id);
        setNotice("AI đã trả lời. Chưa đồng bộ được lịch sử; tải lại lịch sử, không gửi lại câu hỏi.");
      }
      await conversations.reload();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "AI chưa thể trả lời.");
    } finally {
      setSending(false);
      if (demoSubjectId) void demoSubject.reload();
      else if (automatic) demo.reload();
    }
  }

  async function prepareEmbeddings() {
    if (indexing || sending || opening || !aiReady) return;
    setIndexing(true);
    setError(null);
    setNotice(null);
    try {
      let candidates: StudyDocument[] = [];
      if (scopeKind === "document") {
        if (selectedDocument) candidates = [selectedDocument];
      } else if (subjectId) {
        let offset = 0;
        while (true) {
          const page = await runAuthenticated(token =>
            libraryApi.documents(token, subjectId, offset),
          );
          candidates = candidates.concat(page);
          if (page.length < 100) break;
          offset += page.length;
        }
      }
      const pending = candidates.filter(
        item => item.status === "ready" && item.chunk_count > item.embedded_chunk_count,
      );
      if (!pending.length) {
        setNotice("Các PDF đã có embedding hoặc chưa có văn bản để lập chỉ mục.");
        return;
      }
      let prepared = 0;
      const total = pending.reduce((sum,item) => sum + item.chunk_count,0);
      const target = pending.reduce((sum,item) => sum + item.chunk_count - item.embedded_chunk_count,0);
      for (let index = 0; index < pending.length; index += 1) {
        const candidate = pending[index];
        let previousEmbedded = candidate.embedded_chunk_count;
        let documentComplete = false;
        for (let batch = 1; ; batch += 1) {
          setNotice(`Đang lập chỉ mục PDF ${index + 1}/${pending.length} · batch ${batch}…`);
          const result = await runAuthenticated(token => libraryApi.indexDocument(token, candidate.id));
          const newlyEmbedded = result.embedded_chunk_count - previousEmbedded;
          if (newlyEmbedded <= 0) break;
          prepared += newlyEmbedded;
          previousEmbedded = result.embedded_chunk_count;
          documentComplete = result.embedded_chunk_count >= result.chunk_count;
          setNotice(`Đã chuẩn bị ${prepared}/${total} đoạn trong ${index + 1}/${pending.length} PDF.`);
          if (documentComplete) break;
        }
      }
      await Promise.all([documents.reload(),subjectDocuments.reload(),linkedDocument.reload()]);
      setNotice(prepared === target
        ? `Đã chuẩn bị đủ ${total}/${total} đoạn. Bạn có thể đặt câu hỏi.`
        : `Đã chuẩn bị ${prepared}/${target} đoạn còn thiếu. Tài liệu chưa hoàn tất; kiểm tra quota trước khi chọn chuẩn bị tiếp.`);
    } catch (reason) {
      setNotice(null);
      setError(reason instanceof Error ? reason.message : "Không thể lập chỉ mục PDF.");
      await Promise.all([documents.reload(), subjectDocuments.reload(), linkedDocument.reload()]);
    } finally {
      setIndexing(false);
    }
  }

  async function openCitation(source: ChatSource) {
    if (openingCitation) return;
    setOpeningCitation(source.chunk_id);
    setError(null);
    try {
      await accessPdf(source.document_id, "open", () => runAuthenticated(token =>
        libraryApi.pdf(token, source.document_id, source.page_start)), source.page_start);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Không thể mở trang nguồn PDF.");
    } finally {
      setOpeningCitation(null);
    }
  }

  useEffect(() => {
    if (params.conversationId && openedLink.current !== params.conversationId && !sending && !indexing) {
      openedLink.current = params.conversationId;
      void openConversation(params.conversationId);
    }
  }, [params.conversationId,openConversation,sending,indexing]);

  return <SafeAreaView style={ui.screen} edges={["top","left","right","bottom"]}><KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}><View style={styles.shell}>
    <View style={styles.header}><ScreenTopBar title="Gia sư AI" trailing={<Pressable accessibilityRole="button" accessibilityLabel="Lịch sử hội thoại" style={styles.iconButton} onPress={() => setHistoryPicker(true)}><AppIcon name="clock" /></Pressable>}/>
      <View style={styles.sourceRow}>
      <Pressable accessibilityRole="button" accessibilityLabel="Chọn nguồn hỏi AI" disabled={sending || indexing || opening} onPress={() => setSourcePicker(true)} style={styles.sourceButton}><View style={[ui.iconTile,{backgroundColor:colors.surface}]}><AppIcon name={scopeKind === "subject" ? "book" : "file"} /></View><View style={{ flex: 1 }}><Text style={ui.caption}>Nguồn học tập</Text><Text numberOfLines={1} style={ui.cardTitle}>{sourceLabel ?? "Chọn môn học hoặc tài liệu"}</Text></View><Text style={ui.eyebrow}>Đổi</Text></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Hội thoại mới" disabled={sending || indexing || opening}
        style={styles.iconButton} onPress={startNewConversation}><AppIcon name="plus" /></Pressable>
      </View>
      {lessonScopeActive&&params.topic?<View style={ui.sectionRow}>
        <Text style={[ui.caption,{flex:1}]}>Bài học · {params.topic}</Text>
        {params.taskId?<Pressable accessibilityRole="button" style={ui.textButton} onPress={()=>router.navigate({pathname:"/study/tasks/[id]",params:{id:params.taskId!}})}>
          <Text style={ui.eyebrow}>Về bài học</Text>
        </Pressable>:null}
      </View>:null}
    </View>
    <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" style={{ flex: 1 }} contentContainerStyle={styles.messages} onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}>
      {incorrectQuestion?<View style={ui.card}><Text style={ui.muted}>{incorrectQuestion.prompt}</Text>
        <PrimaryButton label="Soạn câu hỏi giải thích" secondary disabled={sending||!!question.trim()} onPress={()=>{
          const selected=incorrectQuestion.selected_index;
          const details=selected===null?"Tôi chưa chọn đáp án.":`Tôi chọn “${incorrectQuestion.options[selected]}”.`;
          setQuestion(`Dựa trên PDF của bài học, hãy giải thích câu hỏi “${incorrectQuestion.prompt}”. ${details} Vì sao đáp án “${incorrectQuestion.options[incorrectQuestion.correct_index]}” đúng?`.slice(0,4000));
        }}/>
      </View>:null}
      {emptyChat ? <EmptyState icon="chat" title="Thêm PDF để bắt đầu hỏi đáp" message="Tải PDF có thể trích xuất văn bản lên môn học. Gia sư sẽ tìm đoạn liên quan trong tài liệu đã xử lý." action="Thêm tài liệu PDF" onPress={() => router.push("/(tabs)/documents")} /> : null}
      <RemoteState loading={documents.loading || linkedDocument.loading} error={documents.error ?? linkedDocument.error} onRetry={() => { void documents.reload(); void linkedDocument.reload(); }} />
      {!activeConversationId && scopeKind === "subject" ? <RemoteState loading={subjectDocuments.loading} error={subjectDocuments.error} onRetry={() => void subjectDocuments.reload()} /> : null}
      {demoSubjectId?<View style={ui.card}>
        <Text style={ui.cardTitle}>Nguồn AI của môn học</Text>
        <RemoteState loading={demoSubject.loading} error={demoSubject.error} onRetry={()=>void demoSubject.reload()}/>
        {demoSubjectData?.documents.map(item=><View key={item.id} style={ui.card}>
          <Text style={ui.cardTitle}>{item.title}</Text>
          <Text style={ui.muted}>{item.error || (item.status==="completed"?"Sẵn sàng":`${item.embedded_chunk_count??0}/${item.chunk_count??0} đoạn đã chuẩn bị`)}</Text>
          {item.included&&item.status!=="completed"&&item.status!=="blocked"&&item.can_index!==false?<PrimaryButton label="Mở PDF để chuẩn bị AI" secondary disabled={sending||opening} onPress={()=>{
            startNewConversation();setLessonDetached(true);setScopeKind("document");setSelectedDocumentId(item.id);
          }}/>:null}
        </View>)}
        <PrimaryButton label="Cập nhật nguồn của môn" secondary disabled={sending} onPress={()=>void demoSubject.reload()}/>
      </View>:null}
      {automatic && demoNeedsIndex ? <View style={ui.card}>
        <Text accessibilityLiveRegion="polite" style={ui.muted}>{demo.job?.embedded_chunk_count}/{demo.job?.chunk_count} đoạn đã lập chỉ mục.{demo.job?.status === "waiting" ? " Đang chờ hạn mức theo phút." : ""}</Text>
        {demo.job?.error ? <Text accessibilityRole="alert" style={ui.error}>{demo.job.error}</Text> : null}
        <PrimaryButton label="Chuẩn bị PDF cho AI" disabled={!aiReady || !!demo.error || demo.job?.can_index === false} loading={demo.running} onPress={() => void demo.start()} />
      </View> : null}
      {!automatic && !activeConversationId && needsIndexing ? <View style={ui.card}><Badge label="Embedding chưa đầy đủ" tone="pending" /><Text style={ui.muted}>PDF đã được trích xuất và có thể hỏi đáp bằng các đoạn văn bản đã lưu. Chuẩn bị embedding tùy chọn để bật tìm kiếm ngữ nghĩa; thao tác gửi nội dung đến dịch vụ AI và dùng quota.</Text><PrimaryButton label="Chuẩn bị embedding cho tìm kiếm ngữ nghĩa" disabled={!aiReady || sending || opening} loading={indexing} onPress={() => void prepareEmbeddings()} /></View> : null}
      {!emptyChat && !activeConversationId && !needsIndexing && !sourceReady && !documents.loading && !subjectDocuments.loading ? <View style={ui.card}><Text style={ui.muted}>Nguồn đang chọn chưa có văn bản sẵn sàng. Hãy chọn PDF đã xử lý hoặc thêm tài liệu cho môn này.</Text><PrimaryButton label="Đến thư viện PDF" secondary onPress={() => router.push("/(tabs)/documents")} /></View> : null}
      {opening ? <View style={ui.state}><ActivityIndicator color={colors.primary} /><Text style={ui.muted}>Đang mở hội thoại…</Text></View> : null}
      {!emptyChat && !history && !opening && !documents.loading ? <View style={styles.welcome}><StudyMascot size={78}/><Text style={ui.sectionTitle}>Bạn muốn hiểu rõ phần nào?</Text>{["Giải thích các khái niệm chính trong tài liệu", "Các ý quan trọng cần ghi nhớ là gì?"].map(prompt => <Pressable key={prompt} accessibilityRole="button" disabled={!canAsk} onPress={() => setQuestion(prompt)} style={[styles.prompt, !canAsk && { opacity: 0.5 }]}><Text style={ui.muted}>{prompt}</Text><Text style={ui.eyebrow}>→</Text></Pressable>)}</View> : null}
      {history?.messages.map(message => <View key={message.id} style={[styles.bubbleRow,message.role==="user"&&styles.userRow]}>
        {message.role!=="user"?<StudyMascot size={35}/>:null}
        <View style={[styles.message,message.role==="user"?styles.userMessage:styles.tutorMessage]}>
          <Text selectable style={styles.messageText}>{message.content}</Text>
        {message.sources.map(source => <Pressable key={source.chunk_id} accessibilityRole="button" accessibilityLabel={`Mở nguồn ${source.document_title}, trang ${source.page_start}`} disabled={openingCitation !== null} style={styles.citation} onPress={() => void openCitation(source)}><AppIcon name="file"/><Text style={styles.citationText}>{openingCitation === source.chunk_id ? "Đang mở trang nguồn…" : `${source.document_title} · trang ${source.page_start === source.page_end ? source.page_start : `${source.page_start}–${source.page_end}`} →`}</Text></Pressable>)}
        </View>
      </View>)}
      {sending ? <View style={[ui.card,{ alignSelf: "flex-start" }]}><View style={ui.row}><ActivityIndicator color={colors.primary} /><Text style={ui.muted}>Đang đọc nguồn và trả lời…</Text></View></View> : null}
      {error ? <View style={styles.errorBox}><Text accessibilityRole="alert" style={ui.error}>{friendlyError(error)}</Text></View> : null}
      {notice ? <Text accessibilityLiveRegion="polite" style={ui.eyebrow}>{notice}</Text> : null}
      {unsyncedHistoryId ? <PrimaryButton label="Tải lại lịch sử" secondary loading={opening} disabled={sending || indexing} onPress={() => void openConversation(unsyncedHistoryId)} /> : null}
    </ScrollView>
    <View style={styles.composer}>
      {history?.messages.length? <View style={styles.followUps}>
        {[
          ["Ví dụ cụ thể","Cho mình một ví dụ cụ thể dựa trên tài liệu để hiểu phần vừa giải thích."],
          ["Giải thích đơn giản hơn","Giải thích nội dung vừa trao đổi đơn giản hơn, vẫn dựa trên tài liệu."],
          ["Tóm tắt","Tóm tắt ý chính của phần vừa trao đổi theo tài liệu."],
        ].map(([label,prompt])=><Pressable key={label} accessibilityRole="button" disabled={!canAsk||sending||opening||indexing}
          onPress={()=>void sendQuestion(prompt)} style={styles.followUp}>
          <Text style={ui.eyebrow}>{label}</Text>
        </Pressable>)}
      </View>:null}
      {quizDocumentId && (!automatic || (demo.job && !demo.error)) ? <Pressable accessibilityRole="button" disabled={sending || opening || indexing} onPress={openQuizCreator} style={ui.textButton}><Text style={ui.eyebrow}>Tạo bài kiểm tra bằng AI</Text></Pressable> : null}
      <View style={[styles.inputRow, composerFocused && styles.inputFocused]}>
        <TextInput accessibilityLabel="Câu hỏi cho StudyAI" value={question} onChangeText={setQuestion} placeholder="Soạn câu hỏi về nội dung tài liệu…" placeholderTextColor={colors.muted} multiline maxLength={4000}
          onFocus={() => setComposerFocused(true)} onBlur={() => setComposerFocused(false)} style={styles.input} />
        <Pressable accessibilityRole="button" accessibilityLabel="Gửi" accessibilityState={{disabled:sendDisabled,busy:sending}}
          disabled={sendDisabled} onPress={() => void sendQuestion()}
          style={[styles.sendButton,sendDisabled&&styles.sendDisabled]}>
          {sending?<ActivityIndicator color={colors.surface}/>:<Text style={styles.sendLabel}>Gửi</Text>}
        </Pressable>
      </View>
      <Text accessibilityLiveRegion="polite" style={ui.caption}>{sendHint || "Đối chiếu câu trả lời với tài liệu và trang nguồn."}</Text>
      {automatic && (demo.error || demo.job?.can_chat === false) ? <Pressable accessibilityRole="button" style={ui.textButton} onPress={demo.reload}><Text style={ui.eyebrow}>Kiểm tra lại PDF</Text></Pressable> : null}
      {!aiStatus.loading && !aiReady ? <Pressable accessibilityRole="button" style={ui.textButton} onPress={() => void aiStatus.reload()}><Text style={ui.eyebrow}>Kiểm tra lại AI</Text></Pressable> : null}
    </View>
    {sourcePicker ? <Modal visible transparent animationType="fade" onRequestClose={() => setSourcePicker(false)}><View style={ui.overlay}><View style={ui.dialog}><Heading title="Chọn nguồn học tập" />{supportsSubject?<View style={ui.row}>{(["subject","document"] as const).map(kind => <Pressable key={kind} accessibilityRole="button" accessibilityState={{ selected: scopeKind === kind }} style={[styles.segment, scopeKind === kind && { backgroundColor: colors.primarySoft, borderColor: colors.primary }]} onPress={() => { if(scopeKind!==kind){startNewConversation(); setLessonDetached(true); setScopeKind(kind); setSourceQuery("");} }}><Text style={ui.eyebrow}>{kind === "subject" ? "Theo môn học" : "Theo tài liệu"}</Text></Pressable>)}</View>:<Text style={ui.muted}>Phiên này hỗ trợ hỏi đáp theo từng PDF đã được duyệt.</Text>}
      <TextInput accessibilityLabel="Tìm nguồn học tập" placeholder="Tìm tên nguồn…" value={sourceQuery} onChangeText={setSourceQuery} style={ui.search} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8 }}><RemoteState loading={scopeKind === "subject" ? subjects.loading : documents.loading} error={scopeKind === "subject" ? subjects.error : documents.error} onRetry={() => { void subjects.reload(); void documents.reload(); }} />
        {scopeKind === "subject" ? subjects.data.filter(item => item.name.toLocaleLowerCase("vi").includes(sourceQuery.trim().toLocaleLowerCase("vi"))).map((item: Subject) => <Pressable key={item.id} accessibilityRole="button" style={[ui.card, item.id === subjectId && styles.selected]} onPress={() => { startNewConversation(); setSelectedSubjectId(item.id); setSourcePicker(false); }}><Text style={ui.cardTitle}>{item.name}</Text><Text style={ui.caption}>{item.document_count} tài liệu</Text></Pressable>) : availableDocuments.filter(item => item.title.toLocaleLowerCase("vi").includes(sourceQuery.trim().toLocaleLowerCase("vi"))).map(item => <Pressable key={item.id} accessibilityRole="button" style={[ui.card,item.id === documentId && styles.selected]} onPress={() => { startNewConversation(); setSelectedDocumentId(item.id); setSourcePicker(false); }}><Text style={ui.cardTitle}>{item.title}</Text><Text style={ui.caption}>{item.status === "ready" ? `${item.embedded_chunk_count}/${item.chunk_count} phần đã chuẩn bị cho AI` : "Tài liệu chưa xử lý xong"}</Text></Pressable>)}
        {(scopeKind === "subject" ? subjects.hasMore : documents.hasMore) ? <PrimaryButton label="Tải thêm nguồn" secondary onPress={() => { if (scopeKind === "subject") void subjects.loadMore(); else void documents.loadMore(); }} /> : null}
      </ScrollView><PrimaryButton label="Đóng" secondary onPress={() => setSourcePicker(false)} /></View></View></Modal> : null}
    {historyPicker ? <Modal visible transparent animationType="fade" onRequestClose={() => setHistoryPicker(false)}><View style={ui.overlay}><View style={ui.dialog}><Heading title="Lịch sử hội thoại" /><ScrollView contentContainerStyle={{ gap: 8 }}><RemoteState loading={conversations.loading} error={conversations.error} empty={!conversations.data.length ? "Chưa có hội thoại đã lưu." : undefined} onRetry={() => void conversations.reload()} />{conversations.data.map(item => <Pressable key={item.id} accessibilityRole="button" style={ui.card} onPress={() => { setHistoryPicker(false); void openConversation(item.id); }}><Text style={ui.cardTitle}>{item.title}</Text><Text style={ui.caption}>{item.scope_label}</Text></Pressable>)}{conversations.hasMore ? <PrimaryButton label="Tải thêm hội thoại" secondary onPress={() => void conversations.loadMore()} /> : null}</ScrollView><PrimaryButton label="Đóng" secondary onPress={() => setHistoryPicker(false)} /></View></View></Modal> : null}
  </View></KeyboardAvoidingView></SafeAreaView>;
}

const styles = StyleSheet.create({
  shell: { flex: 1, width: "100%", maxWidth: 760, alignSelf: "center", backgroundColor: colors.surface, borderColor: colors.border, borderLeftWidth: 1, borderRightWidth: 1 },
  header: { paddingHorizontal: 13, paddingTop: 7, gap: 6, paddingBottom: 9, borderBottomWidth: 1, borderBottomColor: colors.border },
  iconButton: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
  sourceRow: { flexDirection:"row",alignItems:"center",gap:6 },
  sourceButton: { flex:1,minWidth:0,padding:6,paddingRight:10,borderRadius:14,backgroundColor:"#EAF3FB",flexDirection:"row",alignItems:"center",gap:8 },
  messages: { flexGrow: 1, padding: 13, gap: 12, paddingBottom: 20, backgroundColor: "#FAFBFD" },
  welcome: { alignItems: "center", paddingVertical: 22, gap: 11 },
  prompt: { padding: 12, minHeight: 48, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 15, width: "100%", maxWidth: 480, flexDirection: "row", justifyContent: "space-between", gap: 10 },
  bubbleRow:{flexDirection:"row",alignItems:"flex-start",gap:6},
  userRow:{justifyContent:"flex-end"},
  message:{maxWidth:"85%",flexShrink:1,padding:12,borderRadius:18,gap:8},
  userMessage:{backgroundColor:"#D6F3E8",borderTopRightRadius:6},
  tutorMessage:{backgroundColor:"#EFF1F8",borderTopLeftRadius:6},
  messageText:{color:colors.text,fontSize:15,lineHeight:23},
  citation: { minHeight: 44, paddingHorizontal: 8, paddingVertical: 6, borderRadius: 10, backgroundColor: "#FFFFFFBF", flexDirection: "row", alignItems: "center", gap: 5 },
  citationText: { flex: 1, color: colors.primaryDark, fontSize: 12, lineHeight: 18, fontWeight: "600" },
  errorBox: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, backgroundColor: colors.dangerSoft },
  composer: { paddingHorizontal: 13, paddingTop: 8, paddingBottom: 9, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border, gap: 5 },
  followUps: { flexDirection:"row",flexWrap:"wrap",gap:5 },
  followUp: { minHeight:44,borderRadius:22,borderWidth:1,borderColor:colors.border,paddingHorizontal:10,justifyContent:"center",backgroundColor:colors.surface },
  inputRow: { flexDirection: "row", alignItems: "flex-end", padding: 4, gap: 6, borderWidth: 1, borderColor: colors.border, borderRadius: 28, backgroundColor: colors.mintTint },
  inputFocused: { borderColor: colors.primary, boxShadow: "0 0 0 2px #BCECDD" },
  input: { flex: 1, minHeight: 48, maxHeight: 120, fontSize: 15, lineHeight: 22, color: colors.text, padding: 10, textAlignVertical: "top", outlineWidth: 0 },
  sendButton: { height: 48, width: 48, borderRadius: 24, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  sendDisabled: { opacity: 0.48 },
  sendLabel: { color: colors.surface, fontSize: 14, fontWeight: "700" },
  segment: { minHeight: 46, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: colors.border, flex: 1, alignItems: "center" },
  selected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
});
