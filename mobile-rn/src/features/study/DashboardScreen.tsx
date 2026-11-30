import { useCallback } from "react";
import { Text,View } from "react-native";
import { router } from "expo-router";
import { useAuth } from "../../auth/AuthContext";
import { PrimaryButton } from "../../components/PrimaryButton";
import { studyApi } from "../../services/studyPlans";
import { Heading,RemoteState,StudyScreen,ui } from "../library/components/LibraryUI";
import { useRemote,useRemoteList } from "../library/hooks/useRemote";
import { deviceTimezone } from "./dateMath";
import { StudyGate,TaskCard } from "./components";

export default function DashboardScreen(){return <StudyGate><Dashboard/></StudyGate>;}
function Dashboard(){
  const {runAuthenticated}=useAuth();
  const dashboard=useRemote(useCallback(()=>runAuthenticated(token=>studyApi.dashboard(token,deviceTimezone())),[runAuthenticated]));
  const plans=useRemoteList(useCallback((offset:number)=>runAuthenticated(token=>studyApi.plans(token,offset)),[runAuthenticated]),50);
  return <StudyScreen><Heading title="Lộ trình học của bạn" subtitle="Ưu tiên rõ ràng, vừa sức mỗi ngày, tiến độ từ chính bạn."/>
    <PrimaryButton label="+ Lập kế hoạch ôn thi" onPress={()=>router.push("/study/new")}/>
    <RemoteState loading={dashboard.loading} error={dashboard.error} onRetry={()=>void dashboard.reload()}/>
    {!dashboard.loading&&!dashboard.error&&dashboard.data?<>
      <Heading title={`Hôm nay · ${dashboard.data.today}`} subtitle={dashboard.data.timezone}/>
      <View style={ui.card}><Text style={ui.cardTitle}>{dashboard.data.completed_today}/{dashboard.data.today_count} nhiệm vụ hôm nay hoàn thành</Text>
        <Text style={ui.muted}>{dashboard.data.overdue_count} quá hạn · {dashboard.data.unscheduled_count} chưa xếp lịch</Text><Text style={ui.muted}>{dashboard.data.message}</Text></View>
      {!dashboard.data.tasks.length?<Text style={ui.muted}>Hôm nay chưa có nhiệm vụ được xếp lịch.</Text>:dashboard.data.tasks.map(task=><TaskCard key={task.id} task={task}/>) }
    </>:null}
    <Heading title="Kế hoạch ôn thi"/>
    <RemoteState loading={plans.loading} error={plans.error} empty={!plans.data.length?"Chưa có kế hoạch. Chọn môn và tài liệu để bắt đầu.":undefined} onRetry={()=>void plans.reload()}/>
    {plans.data.map(plan=><View key={plan.id} style={ui.card}><Text style={ui.cardTitle}>{plan.title}</Text>
      <Text style={ui.muted}>{plan.subject_name} · Thi {plan.exam_date} · còn {plan.days_remaining} ngày · {plan.daily_minutes} phút/ngày</Text>
      <Text style={ui.eyebrow}>{plan.progress_percent}% nhiệm vụ tự đánh dấu hoàn thành</Text>
      {plan.unscheduled_tasks?<Text style={ui.error}>{plan.unscheduled_tasks} nhiệm vụ chưa đủ thời lượng để xếp lịch</Text>:null}
      <PrimaryButton label="Xem lịch và tiến độ" secondary onPress={()=>router.push({pathname:"/study/plans/[id]",params:{id:plan.id}})}/>
    </View>)}
    {plans.hasMore?<PrimaryButton label="Tải thêm kế hoạch" secondary onPress={()=>void plans.loadMore()}/>:null}
  </StudyScreen>;
}
