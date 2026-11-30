import { useCallback,useRef,useState } from "react";
import { Text,View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useAuth } from "../../auth/AuthContext";
import { PrimaryButton } from "../../components/PrimaryButton";
import { studyApi,type ProgressInput,type StudyTask,type TaskStatus } from "../../services/studyPlans";
import { BackLink,Field } from "../flashcards/components";
import { Heading,RemoteState,StudyScreen,ui } from "../library/components/LibraryUI";
import { useRemote } from "../library/hooks/useRemote";
import { activityLabels,ResourceButton,statusLabels,StudyGate } from "./components";

export default function TaskDetailScreen(){return <StudyGate><Detail/></StudyGate>;}
function Detail(){
  const {id}=useLocalSearchParams<{id:string}>();
  const {runAuthenticated}=useAuth();
  const remote=useRemote(useCallback(()=>runAuthenticated(token=>studyApi.task(token,id)),[id,runAuthenticated]));
  const feature=useRemote(useCallback(()=>runAuthenticated(token=>studyApi.status(token)),[runAuthenticated]));
  const [minutes,setMinutes]=useState("");
  const [busy,setBusy]=useState(false);
  const inFlight=useRef(false);
  const [pending,setPending]=useState<{task:StudyTask;input:ProgressInput}|null>(null);
  const [error,setError]=useState<string|null>(null);
  const [notice,setNotice]=useState<string|null>(null);
  const task=pending?.task??remote.data;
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
  return <StudyScreen><BackLink/><RemoteState loading={remote.loading&&!pending} error={pending?null:remote.error} onRetry={()=>void remote.reload()}/>
    {task?<>
      <Heading title={task.title} subtitle={`${task.subject_name} · ${activityLabels[task.activity]} · ${task.duration_minutes} phút dự kiến`}/>
      <View style={ui.card}><Text style={ui.muted}>{task.scheduled_for??"Chưa xếp lịch"} · {statusLabels[task.status]}{task.is_overdue?" · Quá hạn":""}</Text><Text style={ui.muted}>{task.reason}</Text>
        <Text style={ui.muted}>{task.actual_minutes===null?"Chưa có thời gian tự khai":`${task.actual_minutes} phút đã tự ghi nhận`}</Text>
        <ResourceButton resource={task} flashcardsEnabled={!!feature.data?.flashcards_enabled}/>
      </View>
      {!task.is_active?<Text style={ui.muted}>Nhiệm vụ đã lưu trữ sau khi chỉnh kế hoạch; giữ lại để xem lịch sử.</Text>:<>
        <Field label="Tổng phút thực tế tự ghi cho nhiệm vụ (tùy chọn)" value={minutes} onChange={setMinutes} maxLength={4} editable={!busy&&!pending}/>
        <Text style={ui.muted}>Để trống nếu chưa biết thời gian. Đây là tổng thời gian tự khai cho nhiệm vụ, không cộng lặp mỗi lần đổi trạng thái.</Text>
        <View style={ui.row}>{(Object.keys(statusLabels) as TaskStatus[]).map(status=><PrimaryButton key={status} label={statusLabels[status]} secondary disabled={busy||!!pending} onPress={()=>void change(status)}/>)}</View>
      </>}
      {error?<Text accessibilityRole="alert" style={ui.error}>{error}</Text>:null}
      {notice?<Text accessibilityLiveRegion="polite" style={ui.link}>{notice}</Text>:null}
      {busy?<Text style={ui.muted}>Đang lưu…</Text>:null}
      {pending&&!busy?<><PrimaryButton label="Gửi lại cùng cập nhật" onPress={()=>void change(pending.input.status)}/><PrimaryButton label="Tải lại trạng thái máy chủ" secondary onPress={()=>{setPending(null);setError(null);void remote.reload();}}/></>:null}
    </>:null}
  </StudyScreen>;
}
