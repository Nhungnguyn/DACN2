import { useCallback,useMemo,useRef,useState } from "react";
import { Pressable,StyleSheet,Text,View } from "react-native";
import { router,useLocalSearchParams } from "expo-router";
import { useAuth } from "../../auth/AuthContext";
import { PrimaryButton } from "../../components/PrimaryButton";
import { AppIcon } from "../../components/AppIcon";
import { studyApi,type StudyTask } from "../../services/studyPlans";
import { Choice } from "../flashcards/components";
import { Badge,ConfirmDialog,DeleteConfirmation,Heading,Progress,RemoteState,ScreenTopBar,SectionHeading,StudyCallout,StudyScreen,ui } from "../library/components/LibraryUI";
import { useRemote,useRemoteList } from "../library/hooks/useRemote";
import { ResourceButton,StudyGate,LessonCard,statusLabels } from "./components";
import { nextStudyTask } from "./planSelection";
import { addDays,calendarRange,formatStudyDate,moveMonth } from "./dateMath";
import { colors } from "../../theme";
import { ExamDateField } from "./ExamDateField";

const knowledgeLabels = {foundation:"Cần học nền tảng",developing:"Đã biết một phần",confident:"Khá tự tin"};

export default function PlanDetailScreen(){return <StudyGate><Loader/></StudyGate>;}
function Loader(){
  const {id}=useLocalSearchParams<{id:string}>();
  const {runAuthenticated}=useAuth();
  const plan=useRemote(useCallback(()=>runAuthenticated(token=>studyApi.plan(token,id)),[runAuthenticated,id]));
  const planVersion=plan.data?.version;
  const outline=useRemote(useCallback(()=>planVersion!==undefined
    ?runAuthenticated(token=>studyApi.outline(token,id)):Promise.resolve(null),[id,planVersion,runAuthenticated]));
  const [mode,setMode]=useState<"week"|"month">("week");
  const [anchor,setAnchor]=useState<string|null>(null);
  const [selectedDay,setSelectedDay]=useState<string|null>(null);
  const [backlog,setBacklog]=useState(false);
  const [busy,setBusy]=useState(false);
  const [confirmReschedule,setConfirmReschedule]=useState(false);
  const [movingTask,setMovingTask]=useState<StudyTask|null>(null);
  const [showAllLessons,setShowAllLessons]=useState(false);
  const [moveNotice,setMoveNotice]=useState<string|null>(null);
  const [error,setError]=useState<string|null>(null);
  const current=anchor??plan.data?.today;
  const day=selectedDay??plan.data?.today;
  const range=useMemo(()=>current?calendarRange(current,mode):null,[current,mode]);
  const calendar=useRemote(useCallback(()=>range?runAuthenticated(token=>studyApi.calendar(token,id,range.start,range.end)):Promise.resolve([]),[runAuthenticated,id,range]));
  const tasks=useRemoteList(useCallback((offset:number)=>day?runAuthenticated(token=>studyApi.tasks(token,id,{...(backlog?{unscheduled:true}:{day}),offset})):Promise.resolve([]),[runAuthenticated,id,day,backlog]),50);
  const sessions=useRemoteList(useCallback((offset:number)=>runAuthenticated(token=>studyApi.sessions(token,id,offset)),[id,runAuthenticated]),50);
  const planReady=!!plan.data&&plan.data.days_remaining>0&&!plan.data.generated;
  const suggestions=useRemote(useCallback(()=>planReady&&planVersion!==undefined?runAuthenticated(token=>studyApi.suggestions(token,id)):Promise.resolve([]),[runAuthenticated,id,planReady,planVersion]));
  const status=useRemote(useCallback(()=>runAuthenticated(token=>studyApi.status(token)),[runAuthenticated]));
  const generated=!!plan.data?.generated;
  const selectedTasks=tasks.data.filter(task=>backlog?task.scheduled_for===null:task.scheduled_for===day);
  const nextTask=nextStudyTask(selectedTasks);
  const lessons=outline.error?[]:outline.data?.lessons??[];
  const orderedTimeline=[...lessons].sort((left,right)=>(left.scheduled_for??"9999").localeCompare(right.scheduled_for??"9999"));
  const resumeTaskId=outline.error?nextTask?.id:outline.data?.resume_task_id??nextTask?.id;
  const resumeTitle=orderedTimeline.find(lesson=>lesson.id===resumeTaskId)?.title??nextTask?.title;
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
    const version=plan.data?.version;
    if(version===undefined)return;
    await runAuthenticated(token=>studyApi.reschedule(token,id,version));
    await Promise.all([plan.reload(),calendar.reload(),tasks.reload(),sessions.reload(),adaptation.reload()]);
  }
  function move(direction:number){
    if(!current)return;
    const next=mode==="week"?addDays(current,direction*7):moveMonth(current,direction);
    setAnchor(next);setSelectedDay(next);setBacklog(false);
  }
  return <StudyScreen reading branded={false}><ScreenTopBar title="Lộ trình học tập của bạn"/>
    <RemoteState loading={plan.loading&&!plan.data} error={plan.error} onRetry={()=>void plan.reload()}/>
    {plan.data?<>
      <StudyCallout icon="calendar" title={plan.data.title} message={plan.data.subject_name}/>
      <View style={[ui.card,styles.summary]}>
        <View style={styles.goalRow}>
          <View style={styles.goalIcon}><AppIcon name="target"/></View>
          <View style={styles.goalCopy}>
        {plan.data.goal ? <><Text style={ui.cardTitle}>Mục tiêu · {(plan.data.goal.target_score_tenths/10).toLocaleString("vi-VN")}/10</Text><Text style={ui.caption}>{knowledgeLabels[plan.data.goal.knowledge_level]}</Text></>
          : <Text style={ui.muted}>Chưa đặt điểm mục tiêu và trình độ.</Text>}
            <Text style={ui.caption}>Thi {formatStudyDate(plan.data.exam_date)} · {plan.data.daily_minutes} phút/ngày</Text>
            <Text style={ui.eyebrow}>{plan.data.days_remaining>0?`Còn ${plan.data.days_remaining} ngày đến kỳ thi`:"Đã đến hạn thi"}</Text>
          </View>
        </View>
        <View style={styles.progressSummary}>
          <Text style={ui.caption}>Tiến độ hiện tại</Text>
          <View style={ui.sectionRow}><View style={styles.progressLine}><Progress value={plan.data.progress_percent} label="Tiến độ lộ trình"/></View><Text style={ui.cardTitle}>{plan.data.progress_percent}%</Text></View>
        </View>
        <Text style={ui.caption}>{plan.data.completed_tasks}/{plan.data.total_tasks} bài đã hoàn thành · {plan.data.completed_minutes}/{plan.data.planned_minutes} phút theo kế hoạch</Text>
        {!outline.error&&outline.data?.last_activity_at?<Text style={ui.caption}>
          Học gần nhất {new Date(outline.data.last_activity_at).toLocaleString("vi-VN")}
        </Text>:null}
        {!outline.error&&outline.data?.documents.map(document=><Pressable key={document.id} accessibilityRole="button"
          style={ui.textButton} onPress={()=>router.push({pathname:"/documents/[id]",params:{id:document.id}})}>
          <Text style={ui.eyebrow}>PDF · {document.title}</Text>
        </Pressable>)}
        {plan.data.reported_minutes!==null?<Text style={ui.caption}>{plan.data.reported_minutes} phút đã tự ghi nhận</Text>:null}
        {(plan.data.overdue_tasks>0||plan.data.unscheduled_tasks>0)?<Text style={ui.caption}>{plan.data.overdue_tasks} quá hạn · {plan.data.unscheduled_tasks} chưa xếp lịch ({plan.data.unscheduled_minutes} phút dự kiến)</Text>:null}
        <PrimaryButton label="Chỉnh mục tiêu" secondary onPress={()=>router.push({pathname:"/study/edit/[id]",params:{id}})}/>
      </View>
      <SectionHeading title="Kế hoạch học tập"/>
      {outline.data?.topic_count?<Text style={ui.caption}>
        {outline.data.topic_count} chủ đề trong lộ trình · {outline.data.lessons.length} bài học
      </Text>:null}
      <RemoteState loading={outline.loading&&!outline.data} error={outline.error} onRetry={()=>void outline.reload()}/>
      {!!orderedTimeline.length?<View style={styles.timeline}>
        {orderedTimeline.slice(0,showAllLessons?orderedTimeline.length:4).map((lesson,index)=>{
          const startsDay=index===0||lesson.scheduled_for!==orderedTimeline[index-1].scheduled_for;
          const dayLabel=lesson.scheduled_for===plan.data?.today?"Hôm nay":lesson.scheduled_for
            ?formatStudyDate(lesson.scheduled_for):"Chưa xếp lịch";
          return <View key={lesson.id} style={styles.timelineItem}>
            {startsDay?<><View pointerEvents="none" style={styles.timelineDot}/><Text style={ui.eyebrow}>{dayLabel}</Text></>:null}
            <Pressable accessibilityRole="button" accessibilityLabel={`Mở bài ${lesson.title}`}
              style={styles.timelineEntry} onPress={()=>router.push({pathname:"/study/tasks/[id]",params:{id:lesson.id}})}>
              <View style={styles.goalCopy}>
                <Text style={ui.cardTitle}>{lesson.title}</Text>
                <View style={styles.lessonTime}><AppIcon name="clock" color={colors.muted}/><Text style={ui.caption}>{lesson.chapter?`${lesson.chapter} · `:""}{lesson.duration_minutes} phút</Text></View>
              </View>
              {lesson.id===resumeTaskId?<Badge label={statusLabels[lesson.status]} tone="ready"/>:<Text style={ui.eyebrow}>›</Text>}
            </Pressable>
          </View>;
        })}
        {orderedTimeline.length>4?<PrimaryButton secondary label={showAllLessons?"Thu gọn timeline":"Xem toàn bộ timeline"}
          onPress={()=>setShowAllLessons(value=>!value)}/>:null}
      </View>:null}
      {resumeTaskId?<>
        {resumeTitle?<StudyCallout icon="sparkles" title="Gợi ý tiếp theo" message={resumeTitle}/>:null}
        <PrimaryButton label="Bắt đầu học ngay" onPress={()=>router.push({pathname:"/study/tasks/[id]",params:{id:resumeTaskId}})}/>
      </>:null}
      {error?<Text accessibilityRole="alert" style={ui.error}>{error}</Text>:null}
      <SectionHeading title="Lịch học"/>
      {confirmReschedule?<ConfirmDialog title="Xếp lại các bài chưa hoàn thành?"
        message="Những bài còn lại sẽ được xếp lại từ hôm nay theo thời lượng hiện tại. Bài đã hoàn thành vẫn giữ nguyên."
        confirmLabel="Xác nhận xếp lại lịch" cancelLabel="Giữ lịch hiện tại"
        onConfirm={reschedule} onClose={()=>setConfirmReschedule(false)}/>:null}
      <View style={ui.card}>
      <View style={styles.calendarModes}><Choice label="Lịch tuần" active={mode==="week"} onPress={()=>setMode("week")}/><Choice label="Lịch tháng" active={mode==="month"} onPress={()=>setMode("month")}/></View>
      <View style={ui.row}><PrimaryButton label="← Trước" secondary onPress={()=>move(-1)}/><PrimaryButton label="Hôm nay" secondary onPress={()=>{setAnchor(plan.data!.today);setSelectedDay(plan.data!.today);setBacklog(false);}}/><PrimaryButton label="Sau →" secondary onPress={()=>move(1)}/></View>
      {range?<Text style={ui.caption}>{formatStudyDate(range.start)} → {formatStudyDate(range.end)}</Text>:null}
      <RemoteState loading={calendar.loading} error={calendar.error} onRetry={()=>void calendar.reload()}/>
      <View style={styles.days}>{calendar.data?.map(item=>{
        const selected=!backlog&&day===item.day;
        return <Pressable key={item.day} accessibilityRole="button" accessibilityState={{selected}}
          accessibilityLabel={`${formatStudyDate(item.day)}, ${item.tasks} bài học, ${item.planned_minutes} phút`}
          style={[styles.day,selected&&styles.selectedDay]} onPress={()=>{setSelectedDay(item.day);setBacklog(false);}}>
          <Text style={[ui.eyebrow,selected&&styles.selectedText]}>{item.day.slice(-2)}</Text>
          <View style={[styles.dayDot,item.tasks>0&&styles.hasTasks,selected&&item.tasks>0&&styles.selectedDot]}/>
        </Pressable>;
      })}</View>
      </View>
      <PrimaryButton label={`Chưa xếp lịch: ${plan.data.unscheduled_tasks} nhiệm vụ`} secondary onPress={()=>setBacklog(true)}/>
      <SectionHeading title={backlog?"Nhiệm vụ chưa xếp lịch":day?`Bài học ngày ${formatStudyDate(day)}`:"Bài học theo ngày"}/>
      {moveNotice?<Text accessibilityLiveRegion="polite" style={ui.eyebrow}>{moveNotice}</Text>:null}
      <RemoteState loading={tasks.loading} error={tasks.error} empty={!selectedTasks.length?"Không có nhiệm vụ trong mục này.":undefined} onRetry={()=>void tasks.reload()}/>
      {!tasks.loading&&!tasks.error&&selectedTasks.length?<View style={styles.timeline}>
        {selectedTasks.map(task=><View key={task.id} style={styles.timelineItem}>
          <View style={styles.timelineDot}/><LessonCard task={task} continueStudy={task.id===nextTask?.id}
            onMove={task.status!=="completed"&&plan.data!.days_remaining>0?()=>{setMoveNotice(null);setMovingTask(task);}:undefined}/>
          {movingTask?.id===task.id?<MoveTaskForm key={movingTask.id} task={movingTask} today={plan.data!.today} exam={plan.data!.exam_date}
            onClose={()=>setMovingTask(null)} onSave={async day=>{
              setMovingTask(null);
              setMoveNotice(`Đã dời lịch đến ${formatStudyDate(day)}.`);
              setAnchor(day);setSelectedDay(day);setBacklog(false);
              await Promise.all([plan.reload(),calendar.reload(),tasks.reload(),sessions.reload(),adaptation.reload()]);
            }}/>:null}
        </View>)}
      </View>:null}
      <PrimaryButton label="Xếp lại lịch từ hôm nay" secondary disabled={busy||plan.data.days_remaining===0} onPress={()=>{setError(null);setConfirmReschedule(true);}}/>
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

function MoveTaskForm({task,today,exam,onClose,onSave}:{
  task:StudyTask; today:string; exam:string; onClose:()=>void; onSave:(day:string)=>Promise<void>;
}){
  const {runAuthenticated}=useAuth();
  const [day,setDay]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState<string|null>(null);
  const flight=useRef(false);
  const lastDay=addDays(exam,-1);
  async function save(){
    if(flight.current)return;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||day<today||day>lastDay||day===task.scheduled_for){
      setError("Hãy chọn ngày mới từ hôm nay đến trước ngày thi.");return;
    }
    flight.current=true;setBusy(true);setError(null);
    try{
      const session=await runAuthenticated(token=>studyApi.moveTask(token,task.id,{
        day,expected_version:task.version,request_id:`move_${task.id}_${task.version}_${day}`,
      }));
      await onSave(session.new_date??day);
    }catch(reason){setError(reason instanceof Error?reason.message:"Không thể dời lịch bài học.");}
    finally{flight.current=false;setBusy(false);}
  }
  return <View style={[ui.card,{backgroundColor:colors.blueSoft}]}>
    <Text accessibilityRole="header" style={ui.sectionTitle}>Dời lịch bài học</Text>
    <Text style={ui.cardTitle}>{task.title}</Text>
    <Text style={ui.muted}>{task.scheduled_for?`Ngày hiện tại ${formatStudyDate(task.scheduled_for)}`:"Bài này chưa xếp lịch."}</Text>
    <ExamDateField label="Ngày học mới (YYYY-MM-DD)" buttonLabel="Chọn ngày học mới" firstDay={today} lastDay={lastDay}
      value={day} onChange={value=>{setDay(value);setError(null);}} disabled={busy}/>
    {error?<Text accessibilityRole="alert" style={ui.error}>{error}</Text>:null}
    <PrimaryButton label="Xác nhận dời lịch" disabled={!day} loading={busy} onPress={()=>void save()}/>
    <PrimaryButton secondary label="Hủy dời lịch" disabled={busy} onPress={onClose}/>
  </View>;
}

const styles=StyleSheet.create({
  summary:{gap:12},
  progressSummary:{gap:5},
  progressLine:{flex:1},
  goalRow:{flexDirection:"row",alignItems:"center",gap:12},
  goalIcon:{width:50,height:50,borderRadius:16,backgroundColor:colors.primarySoft,alignItems:"center",justifyContent:"center"},
  goalCopy:{flex:1,gap:4},
  calendarModes:{flexDirection:"row",gap:8},
  days:{flexDirection:"row",flexWrap:"wrap",gap:3},
  day:{width:"13%",minHeight:44,borderRadius:10,alignItems:"center",justifyContent:"center",backgroundColor:"#F1F5FA"},
  dayDot:{width:4,height:4,borderRadius:2,marginTop:2},
  hasTasks:{backgroundColor:colors.primary},
  selectedDot:{backgroundColor:colors.surface},
  selectedDay:{backgroundColor:colors.primary},
  selectedText:{color:colors.surface},
  timeline:{backgroundColor:colors.surface,borderRadius:16,borderLeftWidth:2,borderColor:colors.accent,marginLeft:8,padding:12,paddingLeft:15,gap:10},
  timelineItem:{position:"relative",gap:8},
  timelineEntry:{minHeight:48,flexDirection:"row",alignItems:"center",gap:8,borderRadius:12,backgroundColor:colors.mintTint,paddingHorizontal:9,paddingVertical:6},
  lessonTime:{flexDirection:"row",alignItems:"center",gap:3},
  timelineDot:{position:"absolute",top:4,left:-22,width:12,height:12,borderRadius:6,backgroundColor:colors.primary,borderColor:colors.background,borderWidth:2},
});
