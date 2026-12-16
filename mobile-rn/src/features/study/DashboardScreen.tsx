import { useCallback, useState } from "react";
import { Text,View } from "react-native";
import { router } from "expo-router";
import { useAuth } from "../../auth/AuthContext";
import { PrimaryButton } from "../../components/PrimaryButton";
import type { Plan } from "../../services/studyPlans";
import { Badge,EmptyState,Heading,Progress,RemoteState,SectionHeading,StudyCard,StudyScreen,ui } from "../library/components/LibraryUI";
import { useRemote } from "../library/hooks/useRemote";
import { formatStudyDate } from "./dateMath";
import { StudyGate } from "./components";
import { listStudyPlans,planIsComplete,selectHomePlan } from "./planSelection";
import { colors } from "../../theme";

export default function DashboardScreen(){return <StudyGate><Dashboard/></StudyGate>;}
function Dashboard(){
  const {runAuthenticated}=useAuth();
  const plans=useRemote(useCallback(()=>listStudyPlans(runAuthenticated),[runAuthenticated]));
  const [visiblePlans,setVisiblePlans]=useState(12);
  const all=plans.data??[];
  const selected=selectHomePlan(all);
  const active=selected&&selected.days_remaining>0&&!planIsComplete(selected)?selected:undefined;
  const otherPlans=all.filter(plan=>plan.id!==active?.id);
  return <StudyScreen><View style={[ui.sectionRow,{flexWrap:"wrap"}]}>
    <Heading title="Lộ trình của tôi" subtitle="Quản lý mục tiêu, lịch học và các bài ôn thi."/>
    {!plans.error&&all.length>0?<PrimaryButton label="Tạo lộ trình học tập" onPress={()=>router.push("/study/new")}/>:null}
    </View>
    <RemoteState loading={plans.loading&&!plans.data} error={plans.error} onRetry={()=>void plans.reload()}/>
    {!plans.loading&&!plans.error&&!all.length?<EmptyState icon="route" title="Bạn chưa có lộ trình" message="Chọn môn học, tài liệu và ngày thi để bắt đầu." action="Tạo lộ trình học tập" onPress={()=>router.push("/study/new")}/>:null}
    {!plans.error&&active?<StudyCard style={{backgroundColor:colors.primarySoft}}>
      <Badge label="Lộ trình đang học"/>
      <PlanSummary plan={active} active/>
      {otherPlans.some(plan=>plan.days_remaining>0&&!planIsComplete(plan))?<Text style={ui.caption}>Trang chủ ưu tiên lộ trình chưa hoàn thành có ngày thi gần nhất. Nếu cùng ngày thi, ưu tiên lộ trình tạo gần đây.</Text>:null}
    </StudyCard>:null}
    {!plans.error&&otherPlans.length?<><SectionHeading title={active?"Các lộ trình khác":"Lộ trình đã lưu"}/>
      <View style={ui.grid}>{otherPlans.slice(0,visiblePlans).map(plan=><StudyCard key={plan.id} style={{flexBasis:290,flexGrow:1,maxWidth:"100%"}}>
        <Badge label={planIsComplete(plan)?"Đã hoàn thành":plan.days_remaining===0?"Đã đến hạn thi":"Còn trong thời hạn"}/>
        <PlanSummary plan={plan}/>
      </StudyCard>)}</View>
      {otherPlans.length>visiblePlans?<PrimaryButton label="Xem thêm lộ trình" secondary onPress={()=>setVisiblePlans(count=>count+12)}/>:null}
    </>:null}
  </StudyScreen>;
}

function PlanSummary({plan,active=false}:{plan:Plan;active?:boolean}){
  return <>
    <Text style={active?ui.sectionTitle:ui.cardTitle}>{plan.title}</Text>
    <Text style={ui.muted}>{plan.subject_name} · Thi {formatStudyDate(plan.exam_date)} · {plan.daily_minutes} phút/ngày</Text>
    <Progress value={plan.progress_percent} label={`Tiến độ ${plan.title}`}/>
    <Text style={ui.caption}>{plan.completed_tasks}/{plan.total_tasks} bài hoàn thành · {plan.unscheduled_tasks} chưa xếp lịch</Text>
    <PrimaryButton label="Xem lịch và tiến độ" secondary={!active}
      onPress={()=>router.push({pathname:"/study/plans/[id]",params:{id:plan.id}})}/>
  </>;
}
