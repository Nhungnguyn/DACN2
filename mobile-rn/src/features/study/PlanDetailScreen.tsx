import { useCallback,useState } from "react";
import { Modal,Text,View,useWindowDimensions } from "react-native";
import { router,useLocalSearchParams } from "expo-router";
import { useAuth } from "../../auth/AuthContext";
import { PrimaryButton } from "../../components/PrimaryButton";
import { studyApi } from "../../services/studyPlans";
import { BackLink,Choice } from "../flashcards/components";
import { DeleteConfirmation,Heading,Progress,RemoteState,SectionHeading,StudyScreen,ui } from "../library/components/LibraryUI";
import { useRemote,useRemoteList } from "../library/hooks/useRemote";
import { ResourceButton,StudyGate,TaskCard,statusLabels } from "./components";
import { addDays,calendarRange,formatStudyDate,moveMonth } from "./dateMath";
import { colors } from "../../theme";

const knowledgeLabels = {foundation:"Cần học nền tảng",developing:"Đã biết một phần",confident:"Khá tự tin"};

export default function PlanDetailScreen(){return <StudyGate><Loader/></StudyGate>;}
function Loader(){
  const {id}=useLocalSearchParams<{id:string}>();
  const {width}=useWindowDimensions();
  const {runAuthenticated}=useAuth();
  const plan=useRemote(useCallback(()=>runAuthenticated(token=>studyApi.plan(token,id)),[runAuthenticated,id]));
  const [mode,setMode]=useState<"week"|"month">("week");
  const [anchor,setAnchor]=useState<string|null>(null);
  const [selectedDay,setSelectedDay]=useState<string|null>(null);
  const [backlog,setBacklog]=useState(false);
  const [busy,setBusy]=useState(false);
  const [confirmReschedule,setConfirmReschedule]=useState(false);
  const [error,setError]=useState<string|null>(null);
  const current=anchor??plan.data?.today;
  const day=selectedDay??plan.data?.today;
  const range=current?calendarRange(current,mode):null;
  const calendarStart=range?.start;
  const calendarEnd=range?.end;
  const calendar=useRemote(useCallback(()=>calendarStart&&calendarEnd?runAuthenticated(token=>studyApi.calendar(token,id,calendarStart,calendarEnd)):Promise.resolve([]),[runAuthenticated,id,calendarStart,calendarEnd]));
  const tasks=useRemoteList(useCallback((offset:number)=>day?runAuthenticated(token=>studyApi.tasks(token,id,{...(backlog?{unscheduled:true}:{day}),offset})):Promise.resolve([]),[runAuthenticated,id,day,backlog]),50);
  const sessions=useRemoteList(useCallback((offset:number)=>runAuthenticated(token=>studyApi.sessions(token,id,offset)),[id,runAuthenticated]),50);
  const planReady=!!plan.data&&plan.data.days_remaining>0&&!plan.data.generated;
  const planVersion=plan.data?.version;
  const suggestions=useRemote(useCallback(()=>planReady&&planVersion!==undefined?runAuthenticated(token=>studyApi.suggestions(token,id)):Promise.resolve([]),[runAuthenticated,id,planReady,planVersion]));
  const status=useRemote(useCallback(()=>runAuthenticated(token=>studyApi.status(token)),[runAuthenticated]));
  const generated=!!plan.data?.generated;
  const selectedTasks=tasks.data.filter(task=>backlog?task.scheduled_for===null:task.scheduled_for===day);
  const nextTask=selectedTasks.find(task=>task.status==="in_progress")??selectedTasks.find(task=>task.status!=="completed");
  const adaptation=useRemote(useCallback(()=>generated&&planVersion!==undefined
    ? runAuthenticated(token=>studyApi.adaptation(token,id)) : Promise.resolve(null),[runAuthenticated,id,generated,planVersion]));
  async function applyAdaptation(){
    if(busy||!adaptation.data?.changes.length)return;
    const fingerprint=adaptation.data.fingerprint;
    setBusy(true);setError(null);
    try{
      await runAuthenticated(token=>studyApi.applyAdaptation(token,id,fingerprint));
      await Promise.all([plan.reload(),calendar.reload(),tasks.reload(),sessions.reload(),adaptation.reload()]);
    }catch(reason){setError(reason instanceof Error?reason.message:"Không thể áp dụng điều chỉnh.");}
    finally{setBusy(false);}
  }
  async function reschedule(){
    if(!plan.data||busy)return;
    setBusy(true);setError(null);
    try{
      await runAuthenticated(token=>studyApi.reschedule(token,id,plan.data!.version));
      setConfirmReschedule(false);
      await Promise.all([plan.reload(),calendar.reload(),tasks.reload(),sessions.reload()]);
    }
    catch(reason){setError(reason instanceof Error?reason.message:"Không thể xếp lại lịch.");}
    finally{setBusy(false);}
  }
  function move(direction:number){
    if(!current)return;
    const next=mode==="week"?addDays(current,direction*7):moveMonth(current,direction);
    setAnchor(next);setSelectedDay(next);setBacklog(false);
  }
  return <StudyScreen><BackLink/><RemoteState loading={plan.loading} error={plan.error} onRetry={()=>void plan.reload()}/>
    {plan.data?<>
      <Heading title={plan.data.title} subtitle={plan.data.subject_name}/>
      <View style={ui.grid}>
      <View style={[ui.card,{flexBasis:width<768?"100%":"46%",flexGrow:1,backgroundColor:colors.primarySoft}]}>
        <Text style={ui.sectionTitle}>Mục tiêu học tập</Text>
        {plan.data.goal ? <><Text style={ui.title}>{(plan.data.goal.target_score_tenths/10).toLocaleString("vi-VN")}/10</Text><Text style={ui.muted}>{knowledgeLabels[plan.data.goal.knowledge_level]}</Text></>
          : <Text style={ui.muted}>Chưa đặt điểm mục tiêu và trình độ.</Text>}
        <Text style={ui.caption}>Thi {formatStudyDate(plan.data.exam_date)} · {plan.data.daily_minutes} phút/ngày</Text>
        <PrimaryButton label="Chỉnh mục tiêu" secondary onPress={()=>router.push({pathname:"/study/edit/[id]",params:{id}})}/>
      </View>
      <View style={[ui.card,{flexBasis:width<768?"100%":"46%",flexGrow:1}]}>
        <Text style={ui.sectionTitle}>Tiến độ lộ trình</Text>
        <Text style={ui.cardTitle}>{plan.data.progress_percent}% · {plan.data.completed_tasks}/{plan.data.total_tasks} nhiệm vụ hoàn thành</Text>
        <Progress value={plan.data.progress_percent} label="Tiến độ lộ trình"/>
        <Text style={ui.caption}>{plan.data.days_remaining>0?`Còn ${plan.data.days_remaining} ngày đến kỳ thi`:"Đã đến hạn thi"}</Text>
        <Text style={ui.muted}>{plan.data.completed_minutes}/{plan.data.planned_minutes} phút khối lượng dự kiến đã hoàn thành (không phải thời gian đo).</Text>
        <Text style={ui.muted}>{plan.data.reported_minutes===null?"Chưa ghi nhận thời gian tự khai":`${plan.data.reported_minutes} phút đã tự ghi nhận`}</Text>
        <Text style={ui.muted}>Thời gian tự khai giữ cả nhiệm vụ đã lưu trữ; tỷ lệ hoàn thành tính trên nhiệm vụ còn hoạt động.</Text>
        <Text style={ui.muted}>{plan.data.overdue_tasks} quá hạn · {plan.data.unscheduled_tasks} chưa xếp lịch ({plan.data.unscheduled_minutes} phút dự kiến)</Text>
      </View>
      </View>
      {error&&!confirmReschedule?<Text accessibilityRole="alert" style={ui.error}>{error}</Text>:null}
      <SectionHeading title="Lịch học"/>
      <PrimaryButton label="Xếp lại lịch từ hôm nay" secondary disabled={busy||plan.data.days_remaining===0} onPress={()=>{setError(null);setConfirmReschedule(true);}}/>
      {confirmReschedule?<Modal visible transparent animationType="fade" onRequestClose={()=>{if(!busy)setConfirmReschedule(false);}}>
        <View style={ui.overlay}><View style={ui.dialog}>
          <Heading title="Xếp lại các bài chưa hoàn thành?" subtitle="Những bài còn lại sẽ được xếp lại từ hôm nay theo thời lượng hiện tại. Bài đã hoàn thành vẫn giữ nguyên."/>
          {error?<Text accessibilityRole="alert" style={ui.error}>{error}</Text>:null}
          <PrimaryButton label="Xác nhận xếp lại lịch" loading={busy} onPress={()=>void reschedule()}/>
          <PrimaryButton label="Giữ lịch hiện tại" secondary disabled={busy} onPress={()=>{setError(null);setConfirmReschedule(false);}}/>
        </View></View>
      </Modal>:null}
      <View style={ui.row}><Choice label="Lịch tuần" active={mode==="week"} onPress={()=>setMode("week")}/><Choice label="Lịch tháng" active={mode==="month"} onPress={()=>setMode("month")}/></View>
      <View style={ui.row}><PrimaryButton label="← Trước" secondary onPress={()=>move(-1)}/><PrimaryButton label="Hôm nay" secondary onPress={()=>{setAnchor(plan.data!.today);setSelectedDay(plan.data!.today);setBacklog(false);}}/><PrimaryButton label="Sau →" secondary onPress={()=>move(1)}/></View>
      {range?<Text style={ui.eyebrow}>{range.start} → {range.end}</Text>:null}
      <RemoteState loading={calendar.loading} error={calendar.error} onRetry={()=>void calendar.reload()}/>
      <View style={ui.row}>{calendar.data?.map(item=><Choice key={item.day} label={`${item.day.slice(5)} · ${item.tasks} việc · ${item.planned_minutes} phút`} active={!backlog&&day===item.day} onPress={()=>{setSelectedDay(item.day);setBacklog(false);}}/>)}</View>
      <PrimaryButton label={`Chưa xếp lịch: ${plan.data.unscheduled_tasks} nhiệm vụ`} secondary onPress={()=>setBacklog(true)}/>
      <SectionHeading title={backlog?"Nhiệm vụ chưa xếp lịch":day?`Bài học ngày ${formatStudyDate(day)}`:"Bài học theo ngày"}/>
      <RemoteState loading={tasks.loading} error={tasks.error} empty={!selectedTasks.length?"Không có nhiệm vụ trong mục này.":undefined} onRetry={()=>void tasks.reload()}/>
      {!tasks.loading&&!tasks.error?selectedTasks.map(task=><TaskCard key={task.id} task={task} continueStudy={task.id===nextTask?.id}/>):null}
      {tasks.hasMore?<PrimaryButton label="Tải thêm nhiệm vụ" secondary onPress={()=>void tasks.loadMore()}/>:null}
      {!plan.data.generated?<Heading title="Gợi ý từ dữ liệu đã lưu" subtitle="Quy tắc ưu tiên, không dùng AI và không kết luận mức độ thành thạo."/>:null}
      {generated?<View style={ui.card}>
        <Heading title="Đề xuất ôn tập" subtitle="Cần ít nhất hai lượt làm và năm câu đã trả lời. Dưới 70% đúng thì đề xuất ôn lại."/>
        <RemoteState loading={adaptation.loading} error={adaptation.error} onRetry={()=>void adaptation.reload()}/>
        {adaptation.data?.reviews.map(item=><View key={item.task_id} style={ui.card}>
          <Text style={ui.cardTitle}>{item.title}</Text>
          <Text style={ui.muted}>{item.attempts} lượt làm · {item.correct}/{item.answered} câu đúng · {item.level==="insufficient"?"Chưa đủ dữ liệu":item.level==="review"?"Nên ôn lại":"Đạt ngưỡng ôn tập"}</Text>
          {item.level==="review"?<PrimaryButton label="Ôn lại bài này" secondary onPress={()=>router.push({pathname:"/study/tasks/[id]",params:{id:item.task_id,section:"quiz"}})}/>:null}
        </View>)}
        {adaptation.data?.changes.map(item=><Text key={item.task_id} style={ui.muted}>
          {item.title} · {item.old_minutes} → {item.new_minutes} phút · vị trí {item.old_order} → {item.new_order} · {item.old_date??"chưa xếp lịch"} → {item.new_date??"chưa xếp lịch"}
        </Text>)}
        {adaptation.data&&!adaptation.data.changes.length?<Text style={ui.muted}>Chưa có thay đổi lịch đề xuất.</Text>:null}
        <PrimaryButton label="Cập nhật đánh giá" secondary loading={adaptation.loading} disabled={busy} onPress={()=>void adaptation.reload()}/>
        {!!adaptation.data?.changes.length?<PrimaryButton label="Xác nhận áp dụng lịch đề xuất" loading={busy} disabled={adaptation.loading} onPress={()=>void applyAdaptation()}/>:null}
      </View>:null}
      <RemoteState loading={suggestions.loading} error={suggestions.error} onRetry={()=>void suggestions.reload()}/>
      {suggestions.data?.map(item=><View key={item.key} style={ui.card}><Text style={ui.cardTitle}>{item.title}</Text><Text style={ui.muted}>{item.reason}</Text><Text style={ui.eyebrow}>Ưu tiên {item.priority} · dự kiến {item.minutes} phút</Text><ResourceButton resource={item} flashcardsEnabled={!!status.data?.flashcards_enabled}/></View>)}
      <Heading title="Lịch sử tiến độ và điều chỉnh"/>
      <RemoteState loading={sessions.loading} error={sessions.error} empty={!sessions.data.length?"Chưa có thay đổi tiến độ.":undefined} onRetry={()=>void sessions.reload()}/>
      {sessions.data.map(item=><View key={item.id} style={ui.card}><Text style={ui.eyebrow}>{new Date(item.created_at).toLocaleString()}</Text><Text style={ui.muted}>{statusLabels[item.from_status]} → {statusLabels[item.to_status]} · {item.previous_date??"chưa xếp"} → {item.new_date??"chưa xếp"}</Text><Text style={ui.muted}>{item.reason}</Text><PrimaryButton label="Xem nhiệm vụ của lượt này" secondary onPress={()=>router.push({pathname:"/study/tasks/[id]",params:{id:item.task_id}})}/></View>)}
      {sessions.hasMore?<PrimaryButton label="Tải thêm lịch sử" secondary onPress={()=>void sessions.loadMore()}/>:null}
      <DeleteConfirmation title="Xóa kế hoạch" message="Xóa kế hoạch, nhiệm vụ và lịch sử tiến độ thuộc kế hoạch này. Môn, PDF, bài kiểm tra và thẻ ghi nhớ vẫn được giữ nguyên." onConfirm={async()=>{await runAuthenticated(token=>studyApi.remove(token,id));router.replace("/(tabs)/study");}}/>
    </>:null}
  </StudyScreen>;
}
