import { useCallback,useRef,useState } from "react";
import { Text,View } from "react-native";
import { router,useLocalSearchParams } from "expo-router";
import { useAuth } from "../../auth/AuthContext";
import { PrimaryButton } from "../../components/PrimaryButton";
import { libraryApi } from "../../services/library";
import { studyApi,type Plan } from "../../services/studyPlans";
import { BackLink,Choice,Field } from "../flashcards/components";
import { Heading,RemoteState,StudyScreen,ui } from "../library/components/LibraryUI";
import { useRemote,useRemoteList } from "../library/hooks/useRemote";
import { StudyGate } from "./components";
import { deviceTimezone } from "./dateMath";

export default function PlanFormScreen(){return <StudyGate><Loader/></StudyGate>;}
function Loader(){
  const {id}=useLocalSearchParams<{id?:string}>();
  const {runAuthenticated}=useAuth();
  const plan=useRemote(useCallback(()=>id?runAuthenticated(token=>studyApi.plan(token,id)):Promise.resolve(null),[id,runAuthenticated]));
  if(id&&(plan.loading||plan.error||!plan.data))return <StudyScreen><BackLink/><RemoteState loading={plan.loading} error={plan.error} onRetry={()=>void plan.reload()}/></StudyScreen>;
  return <Form key={id??"new"} initial={plan.data??undefined}/>;
}
function Form({initial}:{initial?:Plan}){
  const {runAuthenticated}=useAuth();
  const subjects=useRemoteList(useCallback((offset:number)=>runAuthenticated(token=>libraryApi.subjects(token,offset)),[runAuthenticated]));
  const [title,setTitle]=useState(initial?.title??"");
  const [exam,setExam]=useState(initial?.exam_date??"");
  const [minutes,setMinutes]=useState(initial?.daily_minutes.toString()??"60");
  const [zone,setZone]=useState(initial?.timezone??deviceTimezone);
  const [subjectId,setSubjectId]=useState<string|null>(initial?.subject_id??null);
  const [documentIds,setDocumentIds]=useState<string[]>(initial?.document_ids??[]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState<string|null>(null);
  const saving=useRef(false);
  const documents=useRemoteList(useCallback((offset:number)=>subjectId?runAuthenticated(token=>libraryApi.documents(token,subjectId,offset)):Promise.resolve([]),[subjectId,runAuthenticated]));
  async function save(){
    if(saving.current)return;
    if(!title.trim()||!subjectId||!documentIds.length||!/^\d{4}-\d{2}-\d{2}$/.test(exam)||!/^\d+$/.test(minutes)||Number(minutes)<1||Number(minutes)>480){setError("Nhập tên, chọn môn/tài liệu, ngày thi YYYY-MM-DD và 1–480 phút/ngày.");return;}
    saving.current=true;setBusy(true);setError(null);
    const input={title:title.trim(),subject_id:subjectId,document_ids:documentIds,exam_date:exam,daily_minutes:Number(minutes),timezone:zone.trim()};
    try{
      const result=await runAuthenticated(token=>initial?studyApi.update(token,initial.id,{...input,expected_version:initial.version}):studyApi.create(token,input));
      router.replace({pathname:"/study/plans/[id]",params:{id:result.id}});
    }catch(reason){setError(reason instanceof Error?reason.message:"Không thể lưu kế hoạch.");}
    finally{saving.current=false;setBusy(false);}
  }
  return <StudyScreen><BackLink/><Heading title={initial?"Điều chỉnh kế hoạch":"Kế hoạch ôn thi mới"}/>
    <Field label="Tên kế hoạch" value={title} onChange={setTitle} maxLength={160} editable={!busy}/>
    <Field label="Ngày thi (YYYY-MM-DD)" value={exam} onChange={setExam} maxLength={10} editable={!busy}/>
    <Field label="Số phút có thể học mỗi ngày" value={minutes} onChange={setMinutes} maxLength={3} editable={!busy}/>
    <Field label="Múi giờ IANA" value={zone} onChange={setZone} maxLength={64} editable={!busy}/>
    <Text style={ui.muted}>Xếp lịch từ hôm nay đến trước ngày thi, tối đa 180 ngày. Nhiệm vụ vượt khả năng sẽ được giữ ở mục chưa xếp lịch. Các kế hoạch đang hoạt động dùng cùng múi giờ và chia sẻ giới hạn ngày thấp nhất.</Text>
    <RemoteState loading={subjects.loading} error={subjects.error} empty={!subjects.data.length?"Tạo môn học trước khi lập kế hoạch.":undefined} onRetry={()=>void subjects.reload()}/>
    {subjects.data.map(subject=><Choice key={subject.id} label={subject.name} active={subjectId===subject.id} disabled={busy||!!initial} onPress={()=>{setSubjectId(subject.id);setDocumentIds([]);}}/>)}
    {subjects.hasMore?<PrimaryButton label="Tải thêm môn" secondary onPress={()=>void subjects.loadMore()}/>:null}
    <View style={ui.card}><Text style={ui.cardTitle}>Tài liệu cần ôn · đã chọn {documentIds.length}</Text>
      <RemoteState loading={documents.loading} error={documents.error} empty={!documents.data.length?"Chọn môn đã có PDF để lập kế hoạch.":undefined} onRetry={()=>void documents.reload()}/>
      {documents.data.map(document=><Choice key={document.id} label={document.title} active={documentIds.includes(document.id)} disabled={busy} onPress={()=>setDocumentIds(ids=>ids.includes(document.id)?ids.filter(id=>id!==document.id):[...ids,document.id])}/>)}
      {documents.hasMore?<PrimaryButton label="Tải thêm PDF" secondary onPress={()=>void documents.loadMore()}/>:null}
    </View>
    {initial?<Text style={ui.muted}>Giữ nhiệm vụ đã hoàn thành; nhiệm vụ chưa hoàn thành được lưu lịch sử và tạo lịch mới.</Text>:null}
    {error?<Text accessibilityRole="alert" style={ui.error}>{error}</Text>:null}
    <PrimaryButton label="Lưu kế hoạch" loading={busy} onPress={()=>void save()}/>
  </StudyScreen>;
}
