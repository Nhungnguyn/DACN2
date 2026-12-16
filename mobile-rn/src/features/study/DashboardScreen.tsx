import { useCallback } from "react";
import { Text,View } from "react-native";
import { router } from "expo-router";
import { useAuth } from "../../auth/AuthContext";
import { PrimaryButton } from "../../components/PrimaryButton";
import { studyApi } from "../../services/studyPlans";
import { Badge,EmptyState,Heading,Progress,RemoteState,SectionHeading,StudyScreen,ui } from "../library/components/LibraryUI";
import { useRemote,useRemoteList } from "../library/hooks/useRemote";
import { deviceTimezone,formatStudyDate } from "./dateMath";
import { StudyGate,TaskCard } from "./components";
import { nextStudyTask,planIsComplete,selectHomePlan } from "./planSelection";

export default function DashboardScreen(){return <StudyGate><Dashboard/></StudyGate>;}
function Dashboard(){
  const {runAuthenticated}=useAuth();
  const dashboard=useRemote(useCallback(()=>runAuthenticated(token=>studyApi.dashboard(token,deviceTimezone())),[runAuthenticated]));
  const plans=useRemoteList(useCallback((offset:number)=>runAuthenticated(token=>studyApi.plans(token,offset)),[runAuthenticated]),50);
  const today=dashboard.data;
  const next=nextStudyTask(today?.tasks??[]);
  const current=selectHomePlan(plans.data,today?.tasks??[]);
  return <StudyScreen><View style={[ui.sectionRow,{flexWrap:"wrap"}]}>
    <Heading title="Lộ trình của tôi" subtitle="Xem bài học theo ngày và tiến độ đến kỳ thi."/>
    {plans.data.length>0?<PrimaryButton label="Tạo lộ trình học tập" onPress={()=>router.push("/study/new")}/>:null}
    </View>
    <RemoteState loading={dashboard.loading} error={dashboard.error} onRetry={()=>void dashboard.reload()}/>
    {!dashboard.loading&&!dashboard.error&&dashboard.data?<>
      <View style={ui.sectionRow}><SectionHeading title="Bài học hôm nay"/><Text style={ui.caption}>{formatStudyDate(dashboard.data.today)}</Text></View>
      <View style={ui.card}><Text style={ui.cardTitle}>{dashboard.data.completed_today}/{dashboard.data.today_count} nhiệm vụ hôm nay hoàn thành</Text>
        {dashboard.data.today_count > 0 ? <Progress value={100*dashboard.data.completed_today/dashboard.data.today_count} label="Tiến độ hôm nay"/> : null}
        <Text style={ui.muted}>{dashboard.data.overdue_count} quá hạn · {dashboard.data.unscheduled_count} chưa xếp lịch</Text></View>
      {!dashboard.data.tasks.length?<Text style={ui.muted}>Hôm nay chưa có nhiệm vụ được xếp lịch.</Text>:dashboard.data.tasks.map(task=><TaskCard key={task.id} task={task} continueStudy={task.id===next?.id}/>) }
    </>:null}
    <SectionHeading title="Kế hoạch ôn thi"/>
    <RemoteState loading={plans.loading} error={plans.error} onRetry={()=>void plans.reload()}/>
    {!plans.loading&&!plans.error&&!plans.data.length?<EmptyState icon="route" title="Bạn chưa có lộ trình" message="Chọn môn học, tài liệu và ngày thi để bắt đầu." action="Tạo lộ trình học tập" onPress={()=>router.push("/study/new")}/>:null}
    <View style={ui.grid}>
    {plans.data.map(plan=><View key={plan.id} style={[ui.card,{flexBasis:290,flexGrow:1,maxWidth:"100%"}]}><Text style={ui.cardTitle}>{plan.title}</Text>
      <Badge label={planIsComplete(plan)?"Đã hoàn thành":plan.days_remaining===0?"Đã đến hạn thi":plan.id===current?.id?"Đang học trên Trang chủ":"Còn trong thời hạn"}/>
      <Text style={ui.muted}>{plan.subject_name} · Thi {formatStudyDate(plan.exam_date)} · {plan.daily_minutes} phút/ngày</Text>
      {plan.goal?<Text style={ui.caption}>Mục tiêu {(plan.goal.target_score_tenths/10).toLocaleString("vi-VN")}/10</Text>:null}
      <Progress value={plan.progress_percent} label={`Tiến độ ${plan.title}`}/>
      <Text style={ui.eyebrow}>{plan.progress_percent}% nhiệm vụ tự đánh dấu hoàn thành</Text>
      {plan.unscheduled_tasks?<Text style={ui.error}>{plan.unscheduled_tasks} nhiệm vụ chưa đủ thời lượng để xếp lịch</Text>:null}
      <PrimaryButton label="Xem lịch và tiến độ" secondary onPress={()=>router.push({pathname:"/study/plans/[id]",params:{id:plan.id}})}/>
    </View>)}
    </View>
    {plans.hasMore?<PrimaryButton label="Tải thêm kế hoạch" secondary onPress={()=>void plans.loadMore()}/>:null}
  </StudyScreen>;
}
