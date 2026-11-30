import { useCallback,useState } from "react";
import { Text,View } from "react-native";
import { router,useLocalSearchParams } from "expo-router";
import { useAuth } from "../../auth/AuthContext";
import { PrimaryButton } from "../../components/PrimaryButton";
import { studyApi } from "../../services/studyPlans";
import { BackLink,Choice } from "../flashcards/components";
import { DeleteConfirmation,Heading,RemoteState,StudyScreen,ui } from "../library/components/LibraryUI";
import { useRemote,useRemoteList } from "../library/hooks/useRemote";
import { ResourceButton,StudyGate,TaskCard,statusLabels } from "./components";
import { addDays,calendarRange,moveMonth } from "./dateMath";

export default function PlanDetailScreen(){return <StudyGate><Loader/></StudyGate>;}
function Loader(){
  const {id}=useLocalSearchParams<{id:string}>();
  const {runAuthenticated}=useAuth();
  const plan=useRemote(useCallback(()=>runAuthenticated(token=>studyApi.plan(token,id)),[runAuthenticated,id]));
  const [mode,setMode]=useState<"week"|"month">("week");
  const [anchor,setAnchor]=useState<string|null>(null);
  const [selectedDay,setSelectedDay]=useState<string|null>(null);
  const [backlog,setBacklog]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState<string|null>(null);
  const current=anchor??plan.data?.today;
  const day=selectedDay??plan.data?.today;
  const range=current?calendarRange(current,mode):null;
  const calendarStart=range?.start;
  const calendarEnd=range?.end;
  const calendar=useRemote(useCallback(()=>calendarStart&&calendarEnd?runAuthenticated(token=>studyApi.calendar(token,id,calendarStart,calendarEnd)):Promise.resolve([]),[runAuthenticated,id,calendarStart,calendarEnd]));
  const tasks=useRemoteList(useCallback((offset:number)=>day?runAuthenticated(token=>studyApi.tasks(token,id,{...(backlog?{unscheduled:true}:{day}),offset})):Promise.resolve([]),[runAuthenticated,id,day,backlog]),50);
  const sessions=useRemoteList(useCallback((offset:number)=>runAuthenticated(token=>studyApi.sessions(token,id,offset)),[id,runAuthenticated]),50);
  const planReady=!!plan.data&&plan.data.days_remaining>0;
  const planVersion=plan.data?.version;
  const suggestions=useRemote(useCallback(()=>planReady&&planVersion!==undefined?runAuthenticated(token=>studyApi.suggestions(token,id)):Promise.resolve([]),[runAuthenticated,id,planReady,planVersion]));
  const status=useRemote(useCallback(()=>runAuthenticated(token=>studyApi.status(token)),[runAuthenticated]));
  async function reschedule(){
    if(!plan.data||busy)return;
    setBusy(true);setError(null);
    try{await runAuthenticated(token=>studyApi.reschedule(token,id,plan.data!.version));await Promise.all([plan.reload(),calendar.reload(),tasks.reload(),sessions.reload()]);}
    catch(reason){setError(reason instanceof Error?reason.message:"Không thể xếp lại lịch.");}
    finally{setBusy(false);}
  }
  async function refreshSources(){
    const current=plan.data;
    if(!current||busy)return;
    setBusy(true);setError(null);
    try{
      await runAuthenticated(token=>studyApi.update(token,id,{title:current.title,subject_id:current.subject_id,exam_date:current.exam_date,daily_minutes:current.daily_minutes,timezone:current.timezone,document_ids:current.document_ids,expected_version:current.version}));
      await Promise.all([plan.reload(),calendar.reload(),tasks.reload(),sessions.reload()]);
    }catch(reason){setError(reason instanceof Error?reason.message:"Không thể cập nhật dữ liệu học mới.");}
    finally{setBusy(false);}
  }
  function move(direction:number){
    if(!current)return;
    const next=mode==="week"?addDays(current,direction*7):moveMonth(current,direction);
    setAnchor(next);setSelectedDay(next);setBacklog(false);
  }
  return <StudyScreen><BackLink/><RemoteState loading={plan.loading} error={plan.error} onRetry={()=>void plan.reload()}/>
    {plan.data?<>
      <Heading title={plan.data.title} subtitle={`Ngày thi ${plan.data.exam_date} · còn ${plan.data.days_remaining} ngày · ${plan.data.timezone}`}/>
      <View style={ui.card}><Text style={ui.cardTitle}>{plan.data.progress_percent}% · {plan.data.completed_tasks}/{plan.data.total_tasks} nhiệm vụ hoàn thành</Text>
        <Text style={ui.muted}>{plan.data.completed_minutes}/{plan.data.planned_minutes} phút khối lượng dự kiến đã hoàn thành (không phải thời gian đo).</Text>
        <Text style={ui.muted}>{plan.data.reported_minutes===null?"Chưa ghi nhận thời gian tự khai":`${plan.data.reported_minutes} phút đã tự ghi nhận`}</Text>
        <Text style={ui.muted}>Thời gian tự khai giữ cả nhiệm vụ đã lưu trữ; tỷ lệ hoàn thành tính trên nhiệm vụ còn hoạt động.</Text>
        <Text style={ui.muted}>{plan.data.overdue_tasks} quá hạn · {plan.data.unscheduled_tasks} chưa xếp lịch ({plan.data.unscheduled_minutes} phút dự kiến)</Text>
      </View>
      <PrimaryButton label="Sửa ngày thi / thời lượng / tài liệu" secondary onPress={()=>router.push({pathname:"/study/edit/[id]",params:{id}})}/>
      <PrimaryButton label="Xếp lại nhiệm vụ chưa hoàn thành từ hôm nay" loading={busy} disabled={plan.data.days_remaining===0} onPress={()=>void reschedule()}/>
      <PrimaryButton label="Cập nhật nhiệm vụ từ dữ liệu học mới" secondary loading={busy} disabled={plan.data.days_remaining===0} onPress={()=>void refreshSources()}/>
      <Text style={ui.muted}>Cập nhật dữ liệu giữ các việc đã hoàn thành, lưu lịch sử việc cũ và tạo nhiệm vụ mới từ Quiz/Flashcard hiện có.</Text>
      {error?<Text accessibilityRole="alert" style={ui.error}>{error}</Text>:null}
      <View style={ui.row}><PrimaryButton label="Lịch tuần" secondary onPress={()=>setMode("week")}/><PrimaryButton label="Lịch tháng" secondary onPress={()=>setMode("month")}/></View>
      <View style={ui.row}><PrimaryButton label="← Trước" secondary onPress={()=>move(-1)}/><PrimaryButton label="Hôm nay" secondary onPress={()=>{setAnchor(plan.data!.today);setSelectedDay(plan.data!.today);setBacklog(false);}}/><PrimaryButton label="Sau →" secondary onPress={()=>move(1)}/></View>
      {range?<Text style={ui.eyebrow}>{range.start} → {range.end}</Text>:null}
      <RemoteState loading={calendar.loading} error={calendar.error} onRetry={()=>void calendar.reload()}/>
      <View style={ui.row}>{calendar.data?.map(item=><Choice key={item.day} label={`${item.day.slice(5)} · ${item.tasks} việc · ${item.planned_minutes} phút`} active={!backlog&&day===item.day} onPress={()=>{setSelectedDay(item.day);setBacklog(false);}}/>)}</View>
      <PrimaryButton label={`Chưa xếp lịch: ${plan.data.unscheduled_tasks} nhiệm vụ`} secondary onPress={()=>setBacklog(true)}/>
      <Heading title={backlog?"Nhiệm vụ chưa xếp lịch":`Nhiệm vụ ngày ${day??""}`}/>
      <RemoteState loading={tasks.loading} error={tasks.error} empty={!tasks.data.length?"Không có nhiệm vụ trong mục này.":undefined} onRetry={()=>void tasks.reload()}/>
      {tasks.data.map(task=><TaskCard key={task.id} task={task}/>)}
      {tasks.hasMore?<PrimaryButton label="Tải thêm nhiệm vụ" secondary onPress={()=>void tasks.loadMore()}/>:null}
      <Heading title="Gợi ý từ dữ liệu đã lưu" subtitle="Quy tắc ưu tiên, không dùng AI và không kết luận mức độ thành thạo."/>
      <RemoteState loading={suggestions.loading} error={suggestions.error} onRetry={()=>void suggestions.reload()}/>
      {suggestions.data?.map(item=><View key={item.key} style={ui.card}><Text style={ui.cardTitle}>{item.title}</Text><Text style={ui.muted}>{item.reason}</Text><Text style={ui.eyebrow}>Ưu tiên {item.priority} · dự kiến {item.minutes} phút</Text><ResourceButton resource={item} flashcardsEnabled={!!status.data?.flashcards_enabled}/></View>)}
      <Heading title="Lịch sử tiến độ và điều chỉnh"/>
      <RemoteState loading={sessions.loading} error={sessions.error} empty={!sessions.data.length?"Chưa có thay đổi tiến độ.":undefined} onRetry={()=>void sessions.reload()}/>
      {sessions.data.map(item=><View key={item.id} style={ui.card}><Text style={ui.eyebrow}>{new Date(item.created_at).toLocaleString()}</Text><Text style={ui.muted}>{statusLabels[item.from_status]} → {statusLabels[item.to_status]} · {item.previous_date??"chưa xếp"} → {item.new_date??"chưa xếp"}</Text><Text style={ui.muted}>{item.reason}</Text><PrimaryButton label="Xem nhiệm vụ của lượt này" secondary onPress={()=>router.push({pathname:"/study/tasks/[id]",params:{id:item.task_id}})}/></View>)}
      {sessions.hasMore?<PrimaryButton label="Tải thêm lịch sử" secondary onPress={()=>void sessions.loadMore()}/>:null}
      <DeleteConfirmation title="Xóa kế hoạch" message="Xóa kế hoạch, nhiệm vụ và lịch sử tiến độ thuộc kế hoạch này. Môn, PDF, Quiz và Flashcard vẫn được giữ nguyên." onConfirm={async()=>{await runAuthenticated(token=>studyApi.remove(token,id));router.replace("/(tabs)/study");}}/>
    </>:null}
  </StudyScreen>;
}
