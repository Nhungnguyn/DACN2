import { useCallback } from "react";
import { Text,View } from "react-native";
import { router,useLocalSearchParams } from "expo-router";
import { useAuth } from "../../auth/AuthContext";
import { PrimaryButton } from "../../components/PrimaryButton";
import { learningApi } from "../../services/documentLearning";
import { BackLink } from "../flashcards/components";
import { Heading,RemoteState,StudyScreen,ui } from "../library/components/LibraryUI";
import { useRemoteList } from "../library/hooks/useRemote";

export default function QuizHistoryScreen(){
  const {id}=useLocalSearchParams<{id:string}>();
  const {runAuthenticated}=useAuth();
  const history=useRemoteList(useCallback((offset:number)=>runAuthenticated(token=>learningApi.results(token,id,offset)),[id,runAuthenticated]),50);
  return <StudyScreen><BackLink/><Heading title="Lịch sử bài làm" subtitle="Điểm được chấm và lưu tại backend. Bài nộp mới giữ snapshot đáp án."/>
    <RemoteState loading={history.loading} error={history.error} empty={!history.data.length?"Chưa có bài đã nộp.":undefined} onRetry={()=>void history.reload()}/>
    {history.data.map(result=><View key={result.id} style={ui.card}><Text style={ui.cardTitle}>{result.quiz_title}</Text>
      <Text style={ui.eyebrow}>{result.score}/{result.total} đúng · {result.percentage}%</Text><Text style={ui.muted}>{new Date(result.completed_at).toLocaleString()}</Text>
      {!result.snapshot_available?<Text style={ui.muted}>Kết quả cũ không có snapshot chi tiết; không suy đoán đáp án lịch sử.</Text>:null}
      <PrimaryButton label="Xem kết quả và ôn câu sai" secondary onPress={()=>router.push({pathname:"/learning/result/[id]",params:{id:result.id}})}/>
    </View>)}
    {history.hasMore?<PrimaryButton label="Tải thêm kết quả" secondary onPress={()=>void history.loadMore()}/>:null}
    <PrimaryButton label="Mở đề để làm lượt mới" onPress={()=>router.push({pathname:"/learning/quiz/[id]",params:{id}})}/>
  </StudyScreen>;
}
