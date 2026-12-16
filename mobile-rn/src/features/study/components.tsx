import { useCallback,type PropsWithChildren } from "react";
import { Pressable,Text,View } from "react-native";
import { router } from "expo-router";
import { useAuth } from "../../auth/AuthContext";
import { PrimaryButton } from "../../components/PrimaryButton";
import { studyApi,type Activity,type StudyTask,type TaskStatus,type Recommendation } from "../../services/studyPlans";
import { Badge, DevelopmentNotice,Heading,RemoteState,StudyCard,StudyScreen,ui } from "../library/components/LibraryUI";
import { useRemote } from "../library/hooks/useRemote";
import { AppIcon } from "../../components/AppIcon";
import { formatStudyDate } from "./dateMath";

export const statusLabels:Record<TaskStatus,string>={not_started:"Chưa bắt đầu",in_progress:"Đang thực hiện",completed:"Hoàn thành",missed:"Bỏ lỡ"};
export const activityLabels:Record<Activity,string>={read_pdf:"Đọc PDF",quiz:"Xem lại bài kiểm tra",flashcard:"Thẻ ghi nhớ",review_wrong:"Ôn câu sai"};

export function StudyGate({children}:PropsWithChildren){
  const {runAuthenticated}=useAuth();
  const state=useRemote(useCallback(()=>runAuthenticated(token=>studyApi.status(token)),[runAuthenticated]));
  if((!state.data&&state.loading)||state.error||!state.data?.enabled)return <StudyScreen>
    <Heading title="Lộ trình ôn thi"/>
    <RemoteState loading={state.loading} error={state.error} onRetry={()=>void state.reload()}/>
    {state.data&&!state.data.enabled?<DevelopmentNotice title="Lộ trình học tập"/>:null}
    <PrimaryButton label="Đến mục Ôn tập" secondary onPress={()=>router.replace("/(tabs)/review")}/>
  </StudyScreen>;
  return children;
}

export function LessonCard({task,continueStudy=false,onMove}:{task:StudyTask;continueStudy?:boolean;onMove?:()=>void}){
  return <StudyCard>
    <View style={[ui.row,{flexWrap:"nowrap",alignItems:"flex-start"}]}>
      <View style={ui.iconTile}><AppIcon name={task.activity==="read_pdf"?"book":"cards"}/></View>
      <View style={{flex:1,gap:4}}>
        <Text style={ui.cardTitle}>{task.title}</Text>
        <Text style={ui.caption}>{task.subject_name} · {activityLabels[task.activity]} · {task.duration_minutes} phút</Text>
      </View>
    </View>
    <View style={ui.row}>
      <Badge label={statusLabels[task.status]} tone={task.status==="completed"?"ready":task.is_overdue?"pending":"neutral"}/>
      <Text style={ui.caption}>{task.scheduled_for?formatStudyDate(task.scheduled_for):"Chưa xếp lịch"}{task.is_overdue?" · Quá hạn":""}</Text>
    </View>
    {continueStudy?<PrimaryButton label="Tiếp tục học" onPress={()=>router.push({pathname:"/study/tasks/[id]",params:{id:task.id}})}/>
      : <Pressable accessibilityRole="button" style={ui.textButton} onPress={()=>router.push({pathname:"/study/tasks/[id]",params:{id:task.id}})}>
        <Text style={ui.eyebrow}>Mở nhiệm vụ</Text>
      </Pressable>}
    {onMove?<PrimaryButton label="Dời lịch bài này" secondary onPress={onMove}/>:null}
  </StudyCard>;
}

type Resource=Pick<Recommendation,"activity"|"document_id"|"quiz_id"|"question_id"|"flashcard_id"|"source_page">;
export function ResourceButton({resource,flashcardsEnabled}:{resource:Resource;flashcardsEnabled:boolean}){
  if(resource.activity==="flashcard"&&resource.flashcard_id){
    if(!flashcardsEnabled)return <Text style={ui.muted}>Tính năng thẻ ghi nhớ đang được hoàn thiện.</Text>;
    return <PrimaryButton label="Mở thẻ ghi nhớ" secondary onPress={()=>router.push({pathname:"/flashcards/review",params:{cardId:resource.flashcard_id!}})}/>;
  }
  if(resource.quiz_id)return <PrimaryButton label={resource.question_id?"Mở câu hỏi đã lưu":"Mở bài kiểm tra đã lưu"} secondary onPress={()=>router.push({pathname:"/study/quizzes/[id]",params:{id:resource.quiz_id!,...(resource.question_id?{questionId:resource.question_id}:{})}})}/>;
  if(resource.document_id)return <PrimaryButton label={`Mở PDF${resource.source_page?` · trang ${resource.source_page}`:""}`} secondary onPress={()=>router.push({pathname:"/documents/[id]",params:{id:resource.document_id!}})}/>;
  return <Text style={ui.muted}>Chưa có tài nguyên mở nhanh hợp lệ.</Text>;
}
