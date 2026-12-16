import { useCallback,useEffect,useRef,useState } from "react";
import { Modal,Text,View } from "react-native";
import { router,useLocalSearchParams } from "expo-router";
import { useAuth } from "../../auth/AuthContext";
import { PrimaryButton } from "../../components/PrimaryButton";
import { learningApi,type DocumentSummary } from "../../services/documentLearning";
import { chatApi } from "../../services/chat";
import { BackLink,Choice,Field } from "../flashcards/components";
import { Heading,RemoteState,StudyScreen,ui } from "../library/components/LibraryUI";
import { useRemote } from "../library/hooks/useRemote";
import { finishSummary,pageRange } from "./learningState";
import { friendlyError } from "../library/presentation";

export default function SummaryScreen(){
  const {id}=useLocalSearchParams<{id:string}>();
  const {runAuthenticated}=useAuth();
  const previous=useRemote(useCallback(()=>runAuthenticated(token=>learningApi.summaries(token,id)),[id,runAuthenticated]));
  const status=useRemote(useCallback(()=>runAuthenticated(token=>chatApi.status(token)),[runAuthenticated]));
  const [start,setStart]=useState("");const [end,setEnd]=useState("");
  const [range,setRange]=useState(false);
  const [confirm,setConfirm]=useState(false);
  const stop=useRef(false);
  useEffect(()=>()=>{stop.current=true;},[]);
  const [job,setJob]=useState<DocumentSummary|null>(null);
  const [busy,setBusy]=useState(false);const flight=useRef(false);
  const [error,setError]=useState<string|null>(null);
  const aiReady=!!status.data?.enabled&&!!status.data?.configured&&!status.data.unavailable_reason&&!status.error;
  async function create(){
    if(flight.current)return;
    if(range&&(!start.trim()||!end.trim())){setError("Điền cả trang đầu và trang cuối cho khoảng trang đã chọn.");return;}
    flight.current=true;setBusy(true);setError(null);
    try{setJob(await runAuthenticated(token=>learningApi.startSummary(token,id,range?pageRange(start,end):{})));await previous.reload();}
    catch(reason){setError(reason instanceof Error?reason.message:"Không thể chuẩn bị tóm tắt.");}
    finally{flight.current=false;setBusy(false);}
  }
  async function finish(){
    if(!job||flight.current)return;
    setConfirm(false);flight.current=true;stop.current=false;setBusy(true);setError(null);
    try{setJob(await finishSummary(job,(identifier,expected)=>runAuthenticated(token=>learningApi.advanceSummary(token,identifier,expected)),setJob,()=>stop.current));await previous.reload();}
    catch(reason){setError(reason instanceof Error?reason.message:"Chưa hoàn tất tóm tắt. Không tự thử lại.");try{setJob(await runAuthenticated(token=>learningApi.summary(token,job.id)));}catch{/* GET only; never retry AI automatically. */}}
    finally{flight.current=false;setBusy(false);}
  }
  async function advance(){
    if(!job||flight.current)return;
    const identifier=job.id;flight.current=true;setBusy(true);setError(null);
    try{setJob(await runAuthenticated(token=>learningApi.advanceSummary(token,identifier,job.successful_calls)));await previous.reload();}
    catch(reason){
      setError(reason instanceof Error?reason.message:"Lỗi xử lý batch. Kiểm tra trạng thái trước khi thử lại.");
      try{setJob(await runAuthenticated(token=>learningApi.summary(token,identifier)));}catch{/* Keep last known job; never auto retry paid request. */}
    }finally{flight.current=false;setBusy(false);}
  }
  return <StudyScreen><BackLink/><Heading title="Tóm tắt tài liệu" subtitle="Đọc toàn bộ văn bản theo trang, xử lý từng batch; độc lập với chat RAG."/>
    <View style={ui.card}><Text style={ui.muted}>Chọn phần tài liệu cần học. Bạn sẽ xem số lượt xử lý dự kiến trước khi cho phép AI bắt đầu.</Text>
      <View style={ui.row}><Choice label="Toàn bộ PDF" active={!range} disabled={busy} onPress={()=>setRange(false)}/><Choice label="Khoảng trang" active={range} disabled={busy} onPress={()=>setRange(true)}/></View>
      {range?<>
      <Field label="Trang đầu (tùy chọn)" value={start} onChange={setStart} maxLength={5} editable={!busy}/>
      <Field label="Trang cuối (tùy chọn)" value={end} onChange={setEnd} maxLength={5} editable={!busy}/>
      </>:null}
      <PrimaryButton label="Chuẩn bị phạm vi tóm tắt" loading={busy} onPress={()=>void create()}/>
    </View>
    <RemoteState loading={status.loading} error={status.error} onRetry={()=>void status.reload()}/>
    {status.data?<Text style={ui.muted}>{status.data.unavailable_reason ?? (aiReady ? "AI đã sẵn sàng. Bạn chủ động xử lý từng phần và kiểm tra nguồn trong PDF." : "AI chưa sẵn sàng. Bạn có thể chọn phạm vi trước và quay lại khi dịch vụ khả dụng.")}</Text>:null}
    {error?<Text accessibilityRole="alert" style={ui.error}>{friendlyError(error)}</Text>:null}
    {job?<View style={ui.card}>
      <Heading title={job.document_title} subtitle={`Trang ${job.page_start}–${job.page_end} · ${job.model}`}/>
      <Text style={ui.eyebrow}>{job.status==="completed"?"Đã có bản tóm tắt cuối":"Chưa hoàn tất"} · {job.phase} · đã đọc {job.completed_batches}/{job.total_batches} batch</Text>
      <Text style={ui.muted}>{job.successful_calls} lời gọi thành công / tối đa dự kiến {job.maximum_calls}. Số lần lỗi/timeout có thể vẫn bị nhà cung cấp tính phí.</Text>
      {job.pages_without_text.length?<Text style={ui.error}>Không có text trích xuất ở trang: {job.pages_without_text.join(", ")}. Chưa OCR các trang này.</Text>:null}
      {job.error?<Text style={ui.error}>{friendlyError(job.error)}</Text>:null}
      {job.status!=="completed"?<><PrimaryButton label={busy?"Đang tóm tắt…":"Tạo / tiếp tục bản tóm tắt"} loading={busy} disabled={!aiReady} onPress={()=>setConfirm(true)}/>{busy?<PrimaryButton label="Tạm dừng sau phần hiện tại" secondary onPress={()=>{stop.current=true;}}/>:<PrimaryButton label="Chỉ xử lý một phần AI" secondary disabled={!aiReady} onPress={()=>void advance()}/>}</>:null}
      <Text style={ui.muted}>{job.message}</Text>
      {job.sections.map((section,index)=><View key={index} style={ui.card}><Text selectable style={ui.cardTitle}>{section.text}</Text>
        {section.sources.map(source=><Text key={source.chunk_id} style={ui.muted}>Nguồn: trang {source.page_start}{source.page_end!==source.page_start?`–${source.page_end}`:""}</Text>)}
      </View>)}
      <PrimaryButton label="Mở PDF để đối chiếu nguồn" secondary onPress={()=>router.push({pathname:"/documents/[id]",params:{id}})}/>
    </View>:null}
    <Heading title="Bản tóm tắt đã lưu" subtitle="Mở lại kết quả hoặc tiếp tục phần chưa hoàn tất."/>
    <RemoteState loading={previous.loading} error={previous.error} empty={!previous.data?.length?"Chưa có bản tóm tắt.":undefined} onRetry={()=>void previous.reload()}/>
    {previous.data?.map(item=><View key={item.id} style={ui.card}><Text style={ui.muted}>Trang {item.page_start}–{item.page_end} · {item.status} · {item.completed_batches}/{item.total_batches} batch</Text><PrimaryButton label="Mở hoặc tiếp tục bản này" secondary disabled={busy} onPress={()=>{setJob(item);setError(null);}}/></View>)}
    {confirm&&job?<Modal visible transparent animationType="fade" onRequestClose={()=>setConfirm(false)}><View style={ui.overlay}><View style={ui.dialog}><Heading title="Bắt đầu tóm tắt bằng AI?"/><Text style={ui.muted}>Tối đa {Math.max(0,job.maximum_calls-job.successful_calls)} lượt xử lý còn lại cho trang {job.page_start}–{job.page_end}. Nội dung sẽ được gửi đến nhà cung cấp AI và dùng quota của tài khoản. Khi có lỗi, hệ thống dừng, không tự thử lại.</Text><PrimaryButton label="Đồng ý xử lý phần còn lại" onPress={()=>void finish()}/><PrimaryButton label="Hủy" secondary onPress={()=>setConfirm(false)}/></View></View></Modal>:null}
  </StudyScreen>;
}
