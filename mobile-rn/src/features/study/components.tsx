import { useCallback,type PropsWithChildren } from "react";
import { Text,View } from "react-native";
import { router } from "expo-router";
import { useAuth } from "../../auth/AuthContext";
import { PrimaryButton } from "../../components/PrimaryButton";
import { studyApi,type Activity,type StudyTask,type TaskStatus,type Recommendation } from "../../services/studyPlans";
import { DevelopmentNotice,Heading,RemoteState,StudyScreen,ui } from "../library/components/LibraryUI";
import { useRemote } from "../library/hooks/useRemote";

export const statusLabels:Record<TaskStatus,string>={not_started:"Chưa bắt đầu",in_progress:"Đang thực hiện",completed:"Hoàn thành",missed:"Bỏ lỡ"};
export const activityLabels:Record<Activity,string>={read_pdf:"Đọc PDF",quiz:"Xem lại Quiz",flashcard:"Flashcard",review_wrong:"Ôn câu sai"};

export function StudyGate({children}:PropsWithChildren){
  const {runAuthenticated}=useAuth();
  const state=useRemote(useCallback(()=>runAuthenticated(token=>studyApi.status(token)),[runAuthenticated]));
  if((!state.data&&state.loading)||state.error||!state.data?.enabled)return <StudyScreen>
    <Heading title="Lộ trình ôn thi"/>
    <RemoteState loading={state.loading} error={state.error} onRetry={()=>void state.reload()}/>
    {state.data&&!state.data.enabled?<DevelopmentNotice title="Lộ trình học tập"/>:null}
    <PrimaryButton label="Đến Ôn tập và Quiz" secondary onPress={()=>router.replace("/(tabs)/review")}/>
  </StudyScreen>;
  return children;
}

export function TaskCard({task}:{task:StudyTask}){
  return <View style={ui.card}><Text style={ui.eyebrow}>{task.subject_name} · {activityLabels[task.activity]} · {task.duration_minutes} phút dự kiến</Text>
    <Text style={ui.cardTitle}>{task.title}</Text><Text style={ui.muted}>{task.scheduled_for??"Chưa xếp lịch"} · {statusLabels[task.status]}{task.is_overdue?" · Quá hạn":""}</Text>
    <PrimaryButton label="Mở nhiệm vụ" secondary onPress={()=>router.push({pathname:"/study/tasks/[id]",params:{id:task.id}})}/>
  </View>;
}

type Resource=Pick<Recommendation,"activity"|"document_id"|"quiz_id"|"question_id"|"flashcard_id"|"source_page">;
export function ResourceButton({resource,flashcardsEnabled}:{resource:Resource;flashcardsEnabled:boolean}){
  if(resource.activity==="flashcard"&&resource.flashcard_id){
    if(!flashcardsEnabled)return <Text style={ui.muted}>Flashcard đang được hoàn thiện.</Text>;
    return <PrimaryButton label="Mở Flashcard" secondary onPress={()=>router.push({pathname:"/flashcards/review",params:{cardId:resource.flashcard_id!}})}/>;
  }
  if(resource.quiz_id)return <PrimaryButton label={resource.question_id?"Mở câu hỏi đã lưu":"Mở Quiz đã lưu"} secondary onPress={()=>router.push({pathname:"/study/quizzes/[id]",params:{id:resource.quiz_id!,...(resource.question_id?{questionId:resource.question_id}:{})}})}/>;
  if(resource.document_id)return <PrimaryButton label={`Mở PDF${resource.source_page?` · trang ${resource.source_page}`:""}`} secondary onPress={()=>router.push({pathname:"/documents/[id]",params:{id:resource.document_id!}})}/>;
  return <Text style={ui.muted}>Chưa có tài nguyên mở nhanh hợp lệ.</Text>;
}
