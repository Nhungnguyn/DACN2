import { useCallback } from "react";
import { Text,View } from "react-native";
import { router,useLocalSearchParams } from "expo-router";
import { useAuth } from "../../auth/AuthContext";
import { PrimaryButton } from "../../components/PrimaryButton";
import { learningApi } from "../../services/documentLearning";
import { BackLink } from "../flashcards/components";
import { Heading,RemoteState,StudyScreen,ui } from "../library/components/LibraryUI";
import { useRemoteList } from "../library/hooks/useRemote";

export default function QuizListScreen(){
  const {id,mode}=useLocalSearchParams<{id:string;mode?:string}>();
  const {runAuthenticated}=useAuth();
  const quizzes=useRemoteList(useCallback((offset:number)=>runAuthenticated(token=>learningApi.quizzes(token,id,offset)),[id,runAuthenticated]),50);
  return <StudyScreen><BackLink/><Heading title={mode==="practice"?"Ôn tập nhanh từ PDF":"Bài kiểm tra theo tài liệu"}/>
    <PrimaryButton label="+ Tạo bộ đề / đề xuất AI" onPress={()=>router.push({pathname:"/learning/create-quiz",params:{documentId:id}})}/>
    <RemoteState loading={quizzes.loading} error={quizzes.error} empty={!quizzes.data.length?"Chưa có bộ đề cho tài liệu này.":undefined} onRetry={()=>void quizzes.reload()}/>
    {quizzes.data.map(quiz=><View key={quiz.id} style={ui.card}><Text style={ui.cardTitle}>{quiz.title}</Text><Text style={ui.muted}>{quiz.question_count} câu · {new Date(quiz.created_at).toLocaleString()}</Text>
      <PrimaryButton label="Làm bài" onPress={()=>router.push({pathname:"/learning/quiz/[id]",params:{id:quiz.id}})}/>
      <PrimaryButton label="Luyện từng câu" secondary onPress={()=>router.push({pathname:"/learning/quiz/[id]",params:{id:quiz.id,mode:"practice"}})}/>
      <PrimaryButton label="Lịch sử kết quả và ôn câu sai" secondary onPress={()=>router.push({pathname:"/learning/results/[id]",params:{id:quiz.id}})}/>
      <PrimaryButton label="Chỉnh sửa thành bộ đề mới" secondary onPress={()=>router.push({pathname:"/learning/create-quiz",params:{documentId:id,previousId:quiz.id}})}/>
    </View>)}
    {quizzes.hasMore?<PrimaryButton label="Tải thêm bộ đề" secondary onPress={()=>void quizzes.loadMore()}/>:null}
  </StudyScreen>;
}
