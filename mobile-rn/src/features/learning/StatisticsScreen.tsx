import { useCallback } from "react";
import { Text,View } from "react-native";
import { router,useLocalSearchParams } from "expo-router";
import { useAuth } from "../../auth/AuthContext";
import { PrimaryButton } from "../../components/PrimaryButton";
import { reviewApi } from "../../services/review";
import { BackLink } from "../flashcards/components";
import { EmptyState,Heading,RemoteState,StudyScreen,ui } from "../library/components/LibraryUI";
import { useRemote } from "../library/hooks/useRemote";

export default function StatisticsScreen(){
  const {subjectId}=useLocalSearchParams<{subjectId?:string}>();
  const {runAuthenticated}=useAuth();
  const state=useRemote(useCallback(()=>runAuthenticated(token=>reviewApi.statistics(token,subjectId)),[runAuthenticated,subjectId]));
  return <StudyScreen><BackLink/><Heading title="Thống kê luyện tập" subtitle="Kết quả từ các bài Quiz đã nộp, theo từng môn học."/><RemoteState loading={state.loading} error={state.error} onRetry={()=>void state.reload()}/>
    {!state.loading&&!state.error&&state.data?<>{!state.data.attempt_count?<EmptyState icon="cards" title="Chưa có kết quả luyện tập" message="Hoàn thành một bài Quiz để xem số câu đúng, sai và tỷ lệ đúng." action="Đến Ôn tập" onPress={()=>router.push("/(tabs)/review")}/>:<>
      <View style={ui.card}><Text style={ui.cardTitle}>{state.data.attempt_count} lượt làm bài</Text><Text style={ui.title}>{state.data.accuracy_percentage}% đúng</Text><Text style={ui.muted}>{state.data.total_correct}/{state.data.total_questions} câu đúng · {state.data.total_incorrect} câu sai hoặc bỏ trống</Text></View>
      {state.data.subjects.map(subject=><View key={subject.subject_id} style={ui.card}><Heading title={subject.subject_name}/><Text style={ui.muted}>{subject.attempt_count} lượt · {subject.total_correct}/{subject.total_questions} đúng · {subject.accuracy_percentage}%</Text><Text style={ui.caption}>Luyện gần nhất: {new Date(subject.last_practiced_at).toLocaleString("vi-VN")}</Text><PrimaryButton label="Mở môn học để ôn lại" secondary onPress={()=>router.push({pathname:"/subjects/[id]",params:{id:subject.subject_id}})}/></View>)}
    </>}<Text style={ui.muted}>{state.data.message}</Text></>:null}
  </StudyScreen>;
}
