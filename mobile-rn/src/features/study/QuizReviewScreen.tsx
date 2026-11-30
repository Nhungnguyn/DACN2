import { useCallback,useState } from "react";
import { Text,View } from "react-native";
import { router,useLocalSearchParams } from "expo-router";
import { useAuth } from "../../auth/AuthContext";
import { PrimaryButton } from "../../components/PrimaryButton";
import { studyApi } from "../../services/studyPlans";
import { BackLink } from "../flashcards/components";
import { Heading,RemoteState,StudyScreen,ui } from "../library/components/LibraryUI";
import { useRemote } from "../library/hooks/useRemote";
import { StudyGate } from "./components";

export default function QuizReviewScreen(){return <StudyGate><Quiz/></StudyGate>;}
function Quiz(){
  const {id,questionId}=useLocalSearchParams<{id:string;questionId?:string}>();
  const {runAuthenticated}=useAuth();
  const quiz=useRemote(useCallback(()=>runAuthenticated(token=>studyApi.quiz(token,id,questionId)),[id,questionId,runAuthenticated]));
  const [revealed,setRevealed]=useState<string[]>([]);
  return <StudyScreen><BackLink/><RemoteState loading={quiz.loading} error={quiz.error} onRetry={()=>void quiz.reload()}/>
    {quiz.data?<><Heading title={quiz.data.title} subtitle={quiz.data.message}/>
      <PrimaryButton label="Làm bài và chấm điểm tại backend" onPress={()=>router.push({pathname:"/learning/quiz/[id]",params:{id}})}/>
      <PrimaryButton label="Lịch sử kết quả và ôn câu sai" secondary onPress={()=>router.push({pathname:"/learning/results/[id]",params:{id}})}/>
      {!quiz.data.questions.length?<Text style={ui.muted}>Quiz chưa có câu hỏi để xem lại.</Text>:null}
      {quiz.data.questions.map(question=><View key={question.id} style={ui.card}>
        <Text style={ui.cardTitle}>{question.prompt}</Text>
        {question.options.map((option,index)=><Text key={index} style={ui.muted}>{index+1}. {option}</Text>)}
        <PrimaryButton label={revealed.includes(question.id)?"Ẩn giải thích":"Xem đáp án và giải thích"} secondary onPress={()=>setRevealed(ids=>ids.includes(question.id)?ids.filter(key=>key!==question.id):[...ids,question.id])}/>
        {revealed.includes(question.id)?<><Text style={ui.eyebrow}>Đáp án: {question.options[question.correct_index]}</Text><Text style={ui.muted}>{question.explanation??"Chưa có giải thích đã lưu."}</Text></>:null}
        {question.source_page?<PrimaryButton label={`Xem PDF nguồn · trang ${question.source_page}`} secondary onPress={()=>router.push({pathname:"/documents/[id]",params:{id:quiz.data!.document_id}})}/>:null}
      </View>)}
    </>:null}
  </StudyScreen>;
}
