import { useCallback,useEffect,useRef,useState } from "react";
import { Pressable,StyleSheet,Text,View,useWindowDimensions } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useAuth } from "../../auth/AuthContext";
import { PrimaryButton } from "../../components/PrimaryButton";
import { curriculumApi,studyApi,type ProgressInput,type StudyTask,type TaskStatus } from "../../services/studyPlans";
import { Field } from "../flashcards/components";
import { Badge,RemoteState,ScreenTopBar,StudyCallout,StudyScreen,ui } from "../library/components/LibraryUI";
import { LessonIllustration } from "../../components/StudyIllustrations";
import { useRemote } from "../library/hooks/useRemote";
import { accessPdf } from "../../services/pdfAccess";
import { libraryApi } from "../../services/library";
import { colors } from "../../theme";
import { activityLabels,ResourceButton,statusLabels,StudyGate } from "./components";
import { deviceTimezone,formatStudyDate,todayInZone } from "./dateMath";
import { PdfReadingNotes } from "./PdfReadingNotes";
import { friendlyError } from "../library/presentation";
import { DynamicLessonContent } from "./DynamicLessonContent";

const lessonTabs = ["Nội dung", "Hỏi đáp AI", "Quiz nhanh"] as const;

export default function TaskDetailScreen(){
  const {id,section}=useLocalSearchParams<{id:string;section?:string}>();
  return <StudyGate><Detail key={`${id}:${section??""}`}/></StudyGate>;
}
function Detail(){
  const {width}=useWindowDimensions();
  const {id,section}=useLocalSearchParams<{id:string;section?:string}>();
  const {runAuthenticated}=useAuth();
  const remote=useRemote(useCallback(()=>runAuthenticated(token=>studyApi.task(token,id)),[id,runAuthenticated]));
  const feature=useRemote(useCallback(()=>runAuthenticated(token=>studyApi.status(token)),[runAuthenticated]));
  const [minutes,setMinutes]=useState("");
  const [busy,setBusy]=useState(false);
  const [generating,setGenerating]=useState(false);
  const [generationError,setGenerationError]=useState<string|null>(null);
  const generationFlight=useRef(false);
  const attemptedOnOpen=useRef(false);
  const inFlight=useRef(false);
  const [pending,setPending]=useState<{task:StudyTask;input:ProgressInput}|null>(null);
  const [error,setError]=useState<string|null>(null);
  const [notice,setNotice]=useState<string|null>(null);
  const [revealed,setRevealed]=useState(false);
  const [expanded,setExpanded]=useState(false);
  const [tab,setTab]=useState<(typeof lessonTabs)[number]>(section==="quiz"?"Quiz nhanh":"Nội dung");
  const task=pending?.task??remote.data;
  const hasLesson=!!task?.has_lesson;
  const readingPage=!hasLesson&&task?.activity==="read_pdf"&&task.document_id&&task.source_page
    ?{documentId:task.document_id,page:task.source_page}:null;
  const canGenerate=!!readingPage&&!task?.source_is_outline&&!!task?.is_active&&!!feature.data?.lesson_generation_configured;
  const planId=task?.plan_id;
  const outline=useRemote(useCallback(()=>planId?runAuthenticated(token=>studyApi.outline(token,planId)):Promise.resolve(null),[planId,runAuthenticated]));
  const ordered=outline.error?[]:outline.data?.lessons??[];
  const lessonIndex=ordered.findIndex(item=>item.id===id);
  const chapter=ordered[lessonIndex]?.chapter;
  const previousLesson=lessonIndex>0?ordered[lessonIndex-1]:undefined;
  const nextLesson=lessonIndex>=0?ordered[lessonIndex+1]:undefined;
  const lesson=useRemote(useCallback(()=>hasLesson?runAuthenticated(token=>curriculumApi.lesson(token,id)):Promise.resolve(null),[hasLesson,id,runAuthenticated]));
  const dynamicBlocks=lesson.data?.blocks ?? [];
  const explanation=lesson.data?.explanation ?? "";
  const dynamicFlashcards=dynamicBlocks.some(block=>(block.type==="question"&&!!block.answer&&(block.text?.length??0)<=220)
    || (block.type==="summary"&&!!block.text&&block.text.length<=380));
  const needsQuiz=!!lesson.data?.requires_quiz&&!lesson.data.quiz_attempts&&task?.status!=="completed";
  const sourceIds=JSON.stringify([...new Set((lesson.data?.sources??[]).map(source=>source.document_id))]);
  const sourceTitles=useRemote(useCallback(async()=>{
    const ids=JSON.parse(sourceIds) as string[];
    const documents=await Promise.allSettled(ids.map(documentId=>runAuthenticated(token=>libraryApi.document(token,documentId))));
    return Object.fromEntries(documents.flatMap(result=>result.status==="fulfilled"?[[result.value.id,result.value.title]]:[]));
  },[sourceIds,runAuthenticated]));
  async function openSource(documentId:string, page?:number){
    setError(null);
    try {
      await accessPdf(documentId, "open", () => runAuthenticated(token=>libraryApi.pdf(token,documentId,page)), page);
    } catch(reason) {
      setError(reason instanceof Error ? reason.message : "Không thể mở trang PDF.");
    }
  }
  async function saveFlashcard(){
    if(inFlight.current)return;
    inFlight.current=true;setBusy(true);setError(null);
    try{
      const deck=await runAuthenticated(token=>curriculumApi.flashcards(token,id));
      router.push({pathname:"/flashcards/decks/[id]",params:{id:deck}});
    }catch(reason){setError(reason instanceof Error?reason.message:"Không thể mở bộ thẻ của bài.");}
    finally{inFlight.current=false;setBusy(false);}
  }
  const reloadTask=remote.reload;
  const generateLesson=useCallback(async (retry=false)=>{
    if(!canGenerate||generationFlight.current)return;
    generationFlight.current=true;setGenerating(true);setGenerationError(null);
    try{
      await runAuthenticated(token=>curriculumApi.generateLesson(token,id,retry));
      await reloadTask();
    }catch(reason){
      setGenerationError(reason instanceof Error?friendlyError(reason.message):"Không thể soạn bài. Bạn có thể mở trang PDF gốc.");
      await reloadTask();
    }finally{generationFlight.current=false;setGenerating(false);}
  },[canGenerate,id,reloadTask,runAuthenticated]);
  useEffect(()=>{
    if(!canGenerate||attemptedOnOpen.current)return;
    attemptedOnOpen.current=true;
    void generateLesson();
  },[canGenerate,generateLesson]);
  function askTutor(){
    if(!task?.document_id||!lesson.data)return;
    router.push({pathname:"/(tabs)/chat",params:{documentId:task.document_id,taskId:task.id,topic:task.title}});
  }
  function openQuiz(){
    if(!task?.document_id)return;
    if(task.quiz_id){router.push({pathname:"/learning/quiz/[id]",params:{id:task.quiz_id}});return;}
    router.push({pathname:"/learning/create-quiz",params:{
      documentId:task.document_id,taskId:task.id,topic:task.title,
    }});
  }
  async function change(status:TaskStatus){
    if(!task||inFlight.current||(!pending&&!task.is_active))return;
    if(!pending&&minutes&&(!/^\d+$/.test(minutes)||Number(minutes)>1440)){setError("Phút tự khai phải từ 0 đến 1440 hoặc để trống.");return;}
    const input=pending?.input??{status,expected_version:task.version,request_id:`task_${task.id}_${task.version}_${status}_${minutes||"u"}`,...(minutes?{actual_minutes:Number(minutes)}:{})};
    const snapshot=pending?.task??{...task};
    inFlight.current=true;setBusy(true);setPending({task:snapshot,input});setError(null);setNotice(null);
    try{await runAuthenticated(token=>studyApi.progress(token,snapshot.id,input));setPending(null);setMinutes("");setNotice("Đã lưu tiến độ tự đánh giá.");await remote.reload();}
    catch(reason){setError(reason instanceof Error?reason.message:"Chưa xác nhận được cập nhật; có thể gửi lại cùng yêu cầu.");}
    finally{inFlight.current=false;setBusy(false);}
  }
  return <StudyScreen reading branded={false}><ScreenTopBar title={task?.scheduled_for && task.scheduled_for===todayInZone(deviceTimezone())?"Bài học hôm nay":"Bài học"}/><RemoteState loading={remote.loading&&!pending&&!task} error={pending?null:remote.error} onRetry={()=>void remote.reload()}/>
    {task?<>
      <View style={styles.lessonHero}>
        <View style={styles.heroDecoration} pointerEvents="none"/>
        <View style={styles.headline}>
          <View style={styles.heroCopy}>
            <Text style={styles.subject}>{chapter??task.subject_name}</Text>
            <Text accessibilityRole="header" style={styles.lessonTitle}>{task.title}</Text>
            <Text style={ui.caption}>{activityLabels[task.activity]} · {task.duration_minutes} phút dự kiến</Text>
          </View>
          <LessonIllustration size={width<360?92:width<650?116:162}/>
        </View>
        <View style={ui.row}>
          <Badge label={statusLabels[task.status]} tone={task.is_overdue?"pending":"neutral"}/>
          <Text style={ui.caption}>{task.scheduled_for?formatStudyDate(task.scheduled_for):"Chưa xếp lịch"}{task.is_overdue?" · Quá hạn":""}</Text>
        </View>
        {hasLesson&&lesson.data?.objective&&!lesson.error&&!dynamicBlocks.length?<View>
          <Text style={ui.cardTitle}>Mục tiêu bài học</Text><Text style={ui.muted}>{lesson.data.objective}</Text>
        </View>:null}
      </View>
      <View style={styles.tabs}>
        {lessonTabs.map(label=><Pressable key={label} accessibilityRole="tab" accessibilityState={{selected:tab===label}}
          onPress={()=>setTab(label)} style={[styles.tab,tab===label&&styles.tabActive]}>
          <Text style={[tab===label?ui.eyebrow:ui.caption,styles.tabText]}>{label}</Text>
        </Pressable>)}
      </View>
      {readingPage&&task.source_is_outline?<View style={ui.card}>
        <Text style={ui.cardTitle}>Trang {readingPage.page} là trang phụ trợ</Text>
        <Text style={ui.muted}>Trang mục lục và các phần phụ trợ giúp tra cứu PDF. Hãy tạo lộ trình theo chủ đề để chọn các trang có kiến thức cần học.</Text>
        <PrimaryButton label={`Mở trang ${readingPage.page}`} secondary onPress={()=>void openSource(readingPage.documentId,readingPage.page)}/>
        <PrimaryButton label="Tạo lộ trình theo chủ đề" onPress={()=>router.push({pathname:"/study/new",params:{subjectId:task.subject_id,documentId:readingPage.documentId}})}/>
      </View>:readingPage?<View style={ui.card}>
        <Text style={ui.cardTitle}>Soạn bài học từ PDF</Text>
        <Text style={ui.muted}>Gemini sẽ dùng nội dung trang {readingPage.page} để chọn cách trình bày phù hợp. Bài hợp lệ sẽ được lưu.</Text>
        {generationError?<Text accessibilityRole="alert" style={ui.error}>{generationError}</Text>:null}
        {canGenerate?<PrimaryButton label={generating?"Đang soạn bài từ PDF…":generationError?"Thử soạn lại":"Soạn bài từ trang này"}
          loading={generating} onPress={()=>void generateLesson(true)}/>
          :<Text style={ui.caption}>Soạn bài bằng Gemini hiện chưa khả dụng. Bạn có thể đọc trang nguồn.</Text>}
        {tab!=="Nội dung"?<PrimaryButton label={`Mở trang ${readingPage.page}`} secondary onPress={()=>void openSource(readingPage.documentId,readingPage.page)}/>:null}
      </View>:null}
      {tab==="Nội dung"&&readingPage&&!task.source_is_outline?<PdfReadingNotes key={`${readingPage.documentId}:${readingPage.page}`} {...readingPage}
        onOpen={()=>void openSource(readingPage.documentId,readingPage.page)}/>:null}
      {tab==="Nội dung"&&!readingPage&&(!hasLesson||(!lesson.loading&&!lesson.data))?<View style={ui.card}>
        <Text style={ui.cardTitle}>Chưa có nội dung bài học được xác minh</Text>
        {!hasLesson?<Text style={ui.muted}>{task.reason}</Text>:null}
        {!hasLesson&&(task.activity==="read_pdf" && task.document_id && task.source_page ?
          <PrimaryButton label={`Mở trang ${task.source_page}`} secondary
            onPress={()=>void openSource(task.document_id!,task.source_page!)}/> :
          <ResourceButton resource={task} flashcardsEnabled={!!feature.data?.flashcards_enabled}/>)}
        {task.document_id&&(hasLesson||task.quiz_id||task.flashcard_id)?<PrimaryButton label="Mở PDF nguồn" secondary onPress={()=>void openSource(task.document_id!,task.source_page??undefined)}/>:null}
      </View>:null}
      {tab==="Nội dung"&&hasLesson?<RemoteState loading={lesson.loading} error={lesson.error} onRetry={()=>void lesson.reload()}/>:null}
      {tab==="Nội dung"&&hasLesson&&!lesson.error&&lesson.data?<>
        {!!lesson.data.prerequisites?.length?<View style={ui.card}>
          <Text style={ui.sectionTitle}>Bài học tiên quyết</Text>
          {lesson.data.prerequisites.map(item=><PrimaryButton key={item.task_id} secondary
            label={`${item.title} · ${item.completed?"Đã hoàn thành":"Cần học trước"}`}
            onPress={()=>router.push({pathname:"/study/tasks/[id]",params:{id:item.task_id}})}/>)}
        </View>:null}
        {dynamicBlocks.length?<DynamicLessonContent lesson={lesson.data} onOpenSource={(documentId,page)=>void openSource(documentId,page)}/>:<>
        <View style={[ui.card,styles.reading]}>
          <Text style={ui.sectionTitle}>Khái niệm cơ bản</Text>
          <Text selectable numberOfLines={!expanded&&explanation.length>240?5:undefined} style={styles.lessonText}>{explanation}</Text>
          {explanation.length>240?<Pressable accessibilityRole="button" accessibilityState={{expanded}} onPress={()=>setExpanded(value=>!value)} style={styles.readMore}>
            <Text style={ui.eyebrow}>{expanded?"Thu gọn ↑":"Xem thêm ↓"}</Text>
          </Pressable>:null}
          {lesson.data.concepts.length?<><Text style={ui.cardTitle}>Khái niệm quan trọng</Text>
            {lesson.data.concepts.map((concept,index)=><Text selectable key={index} style={styles.lessonText}>• {concept}</Text>)}</>:null}
        </View>
        {lesson.data.example?<StudyCallout icon="sparkles" tone="rose" title="Ví dụ minh họa của AI" message={lesson.data.example}/>:null}
        <View style={[ui.card,styles.takeaway]}><Text style={ui.sectionTitle}>Cần ghi nhớ</Text><Text selectable style={ui.muted}>{lesson.data.takeaway}</Text></View>
        </>}
        {task.document_id?<PrimaryButton label="Hỏi Gia sư AI" onPress={askTutor}/>:null}
        <View style={ui.card}>
          <Text style={ui.sectionTitle}>Trang PDF nguồn</Text>
          {[...new Set(lesson.data.sources.map(source=>source.document_id))].map(documentId=><View key={documentId} style={{gap:8}}>
            <Text style={ui.cardTitle}>{sourceTitles.data?.[documentId]??"Tài liệu nguồn"}</Text>
            <View style={ui.row}>{[...new Set(lesson.data!.sources.filter(source=>source.document_id===documentId)
              .flatMap(source=>Array.from({length:source.page_end-source.page_start+1},(_,index)=>source.page_start+index)))]
              .map(page=><PrimaryButton key={page} label={`Mở trang ${page}`} secondary onPress={()=>void openSource(documentId,page)}/>)}</View>
          </View>)}
        </View>
        {dynamicFlashcards&&feature.data?.flashcards_enabled?<PrimaryButton label="Tạo thẻ ghi nhớ từ bài học" secondary disabled={busy} onPress={()=>void saveFlashcard()}/>:null}
        {!dynamicBlocks.length&&lesson.data.check_question?<View style={ui.card}>
          <Text style={ui.cardTitle}>Tự kiểm tra sau bài học</Text>
          <Text style={ui.muted}>{lesson.data.check_question}</Text>
          <PrimaryButton label={revealed?"Ẩn đáp án":"Xem đáp án"} secondary onPress={()=>setRevealed(value=>!value)}/>
          {revealed?<Text style={ui.muted}>{lesson.data.check_answer}</Text>:null}
          {feature.data?.flashcards_enabled?<PrimaryButton label="Lưu câu tự kiểm tra thành thẻ" secondary disabled={busy} onPress={()=>void saveFlashcard()}/>:null}
        </View>:null}
      </>:null}
      {tab==="Hỏi đáp AI"&&!readingPage?<View style={ui.card}>
        <Text style={ui.sectionTitle}>Hỏi Gia sư AI</Text>
        {hasLesson?<RemoteState loading={lesson.loading} error={lesson.error} onRetry={()=>void lesson.reload()}/>:null}
        <Text style={ui.muted}>{hasLesson?"Gia sư sử dụng phạm vi đã xác minh của bài học.":task.document_id?"Hỏi đáp độc lập theo PDF của nhiệm vụ đọc.":"Bài học này chưa có PDF để hỏi đáp."}</Text>
        {task.document_id?<PrimaryButton label="Mở Gia sư AI" disabled={hasLesson&&(lesson.loading||!!lesson.error||!lesson.data)}
          onPress={()=>hasLesson?askTutor():router.push({pathname:"/(tabs)/chat",params:{documentId:task.document_id!}})}/>:null}
      </View>:null}
      {tab==="Quiz nhanh"&&!readingPage?<View style={ui.card}>
        <Text style={ui.sectionTitle}>Kiểm tra kiến thức</Text>
        {task.quiz_id?<><PrimaryButton label="Luyện từng câu" onPress={()=>router.push({pathname:"/learning/quiz/[id]",params:{id:task.quiz_id!,mode:"practice"}})}/>
          <PrimaryButton label="Mở bài kiểm tra đã lưu" secondary onPress={()=>router.push({pathname:"/learning/quiz/[id]",params:{id:task.quiz_id!}})}/>
          <PrimaryButton label="Lịch sử bài kiểm tra" secondary onPress={()=>router.push({pathname:"/learning/results/[id]",params:{id:task.quiz_id!}})}/></>
          : hasLesson?<>
            <RemoteState loading={lesson.loading} error={lesson.error} onRetry={()=>void lesson.reload()}/>
            {task.document_id&&lesson.data&&!lesson.error?<PrimaryButton label="Tạo câu hỏi theo bài học" onPress={openQuiz}/>:null}
          </>:task.document_id?<>
            <Text style={ui.muted}>Bài chưa có bộ đề riêng. Bạn có thể dùng toàn bộ PDF nguồn để tạo đề độc lập.</Text>
            <PrimaryButton label="Tạo đề từ PDF nguồn" onPress={()=>router.push({
              pathname:"/learning/create-quiz",params:{documentId:task.document_id!},
            })}/>
          </>:<Text style={ui.muted}>Bài học chưa có bộ đề.</Text>}
        {chapter&&task.document_id?<PrimaryButton label="Tạo Quiz theo chương" secondary onPress={()=>router.push({
          pathname:"/learning/create-quiz",params:{documentId:task.document_id!,chapterTaskId:id,topic:chapter},
        })}/>:null}
      </View>:null}
      {tab==="Nội dung"&&(!task.is_active?<Text style={ui.muted}>Bài học đã lưu trữ trong lịch sử.</Text>:<>
        <View style={ui.card}>
        <Text style={ui.sectionTitle}>Tiến độ bài học</Text>
        <Field label="Tổng số phút đã học (tùy chọn)" value={minutes} onChange={setMinutes} maxLength={4} editable={!busy&&!pending} inputMode="numeric"/>
        {task.actual_minutes!==null?<Text style={ui.caption}>{task.actual_minutes} phút đã tự ghi nhận</Text>:null}
        {lesson.data?.requires_quiz?<Text style={ui.muted}>{lesson.data.quiz_attempts
          ? `Quiz · ${lesson.data.quiz_attempts} lượt nộp có trả lời · ${lesson.data.quiz_correct}/${lesson.data.quiz_answered} câu đã trả lời đúng.${lesson.data.review_needed?" Cần ôn tập thêm.":""}`
          : "Trả lời và nộp ít nhất một câu Quiz của bài để hoàn thành."}</Text>:null}
        {needsQuiz?<PrimaryButton label="Mở Quiz nhanh" secondary onPress={()=>setTab("Quiz nhanh")}/>:null}
        <PrimaryButton label="Hoàn thành bài học" disabled={busy||!!pending||needsQuiz||(task.status==="completed"&&!minutes)} onPress={()=>void change("completed")}/>
        {minutes&&task.status!=="completed"?<PrimaryButton label="Lưu thời gian học" secondary disabled={busy||!!pending} onPress={()=>void change(task.status)}/>:null}
        <View style={ui.row}>{(["in_progress","not_started","missed"] as const).map(status=><PrimaryButton key={status}
          label={status==="in_progress"?"Bắt đầu học":statusLabels[status]} secondary
          disabled={busy||!!pending||task.status===status||(task.status==="completed"&&status!=="not_started")} onPress={()=>void change(status)}/>)}</View>
        </View>
      </>)}
      {error?<Text accessibilityRole="alert" style={ui.error}>{error}</Text>:null}
      {notice?<Text accessibilityLiveRegion="polite" style={ui.link}>{notice}</Text>:null}
      {busy?<Text style={ui.muted}>Đang lưu…</Text>:null}
      {pending&&!busy?<><PrimaryButton label="Gửi lại cùng cập nhật" onPress={()=>void change(pending.input.status)}/><PrimaryButton label="Tải lại trạng thái máy chủ" secondary onPress={()=>{setPending(null);setError(null);void remote.reload();}}/></>:null}
      {(previousLesson||nextLesson)?<View style={ui.row}>
        {previousLesson?<PrimaryButton label="← Bài trước" secondary onPress={()=>router.replace({pathname:"/study/tasks/[id]",params:{id:previousLesson.id}})}/>:null}
        {nextLesson?<PrimaryButton label="Bài tiếp theo →" secondary onPress={()=>router.replace({pathname:"/study/tasks/[id]",params:{id:nextLesson.id}})}/>:null}
      </View>:null}
    </>:null}
  </StudyScreen>;
}

const styles=StyleSheet.create({
  lessonHero:{padding:16,gap:11,borderRadius:20,overflow:"hidden",backgroundColor:"#D4E6FB"},
  headline:{flexDirection:"row",alignItems:"center",gap:4},
  heroCopy:{flex:1,minWidth:0,gap:5},
  heroDecoration:{position:"absolute",width:220,height:220,borderRadius:110,top:-92,right:-52,backgroundColor:"#E4F0FE"},
  subject:{color:colors.blue,fontSize:13,lineHeight:19,fontWeight:"700"},
  lessonTitle:{color:colors.text,fontSize:23,lineHeight:29,fontWeight:"800",letterSpacing:-0.5},
  tabs:{flexDirection:"row",backgroundColor:colors.surface,borderRadius:12,overflow:"hidden",borderBottomWidth:1,borderColor:colors.border},
  tab:{flex:1,minHeight:46,paddingHorizontal:4,alignItems:"center",justifyContent:"center",borderBottomWidth:3,borderBottomColor:"transparent"},
  tabActive:{borderBottomColor:colors.primary,backgroundColor:"#F5FCF9"},
  tabText:{textAlign:"center"},
  reading:{gap:8},
  lessonText:{color:colors.text,fontSize:15,lineHeight:24},
  readMore:{minHeight:44,alignSelf:"center",alignItems:"center",justifyContent:"center",paddingHorizontal:16,borderRadius:24,backgroundColor:colors.primarySoft},
  takeaway:{backgroundColor:colors.primarySoft,borderColor:"#D1EFE4",boxShadow:"none"},
});
