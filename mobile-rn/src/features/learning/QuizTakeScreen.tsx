import { useCallback,useRef,useState } from "react";
import { Text,View } from "react-native";
import { router,useLocalSearchParams } from "expo-router";
import { useAuth } from "../../auth/AuthContext";
import { PrimaryButton } from "../../components/PrimaryButton";
import { learningApi,type QuizExam,type QuizSubmission } from "../../services/documentLearning";
import { BackLink,Choice } from "../flashcards/components";
import { Heading,RemoteState,StudyScreen,ui } from "../library/components/LibraryUI";
import { useRemote } from "../library/hooks/useRemote";
import { prepareSubmission } from "./learningState";

export default function QuizTakeScreen(){
  const {id}=useLocalSearchParams<{id:string}>();
  const {runAuthenticated}=useAuth();
  const remote=useRemote(useCallback(()=>runAuthenticated(token=>learningApi.exam(token,id)),[id,runAuthenticated]));
  if(!remote.data)return <StudyScreen><BackLink/><RemoteState loading={remote.loading} error={remote.error} onRetry={()=>void remote.reload()}/></StudyScreen>;
  return <Attempt key={id} initial={remote.data}/>;
}

function Attempt({initial}:{initial:QuizExam}){
  const [exam]=useState(initial);
  const {runAuthenticated}=useAuth();
  const [answers,setAnswers]=useState<Record<string,number>>({});
  const [confirming,setConfirming]=useState(false);
  const [pending,setPending]=useState<QuizSubmission|null>(null);
  const [busy,setBusy]=useState(false);const flight=useRef(false);
  const [error,setError]=useState<string|null>(null);
  async function submit(){
    if(flight.current)return;
    const input=pending??prepareSubmission(exam,answers,exam.submission_id);
    flight.current=true;setBusy(true);setError(null);setPending(input);
    try{
      const result=await runAuthenticated(token=>learningApi.submit(token,exam.quiz.id,input));
      router.replace({pathname:"/learning/result/[id]",params:{id:result.id}});
    }catch(reason){setError(reason instanceof Error?reason.message:"Chưa xác nhận được bài nộp. Gửi lại giữ nguyên mã yêu cầu.");}
    finally{flight.current=false;setBusy(false);}
  }
  return <StudyScreen><BackLink/><Heading title={exam.quiz.title} subtitle={`${exam.questions.length} câu · chấm điểm tại backend`}/>
    <Text style={ui.muted}>Đã chọn {Object.keys(answers).length}/{exam.questions.length} câu. Câu bỏ trống được tính sai. Kết quả chỉ lưu khi nộp bài; rời màn hình sẽ mất lựa chọn chưa nộp.</Text>
    {exam.questions.map((question,index)=><View key={question.id} style={ui.card}><Text style={ui.cardTitle}>{index+1}. {question.prompt}</Text>
      {question.options.map((option,choice)=><Choice key={choice} label={`${choice+1}. ${option}`} active={answers[question.id]===choice} disabled={busy||!!pending} onPress={()=>{setAnswers(current=>({...current,[question.id]:choice}));setConfirming(false);}}/>)}
    </View>)}
    {error?<Text accessibilityRole="alert" style={ui.error}>{error}</Text>:null}
    {!pending&&!confirming?<PrimaryButton label="Nộp bài để chấm điểm" onPress={()=>setConfirming(true)}/>:null}
    {confirming&&!pending?<View style={ui.card}><Text style={ui.muted}>Nộp {Object.keys(answers).length} câu đã chọn và {exam.questions.length-Object.keys(answers).length} câu bỏ trống?</Text><PrimaryButton label="Xác nhận nộp bài" loading={busy} onPress={()=>void submit()}/><PrimaryButton label="Tiếp tục làm" secondary onPress={()=>setConfirming(false)}/></View>:null}
    {pending?<PrimaryButton label={busy?"Đang lưu và chấm điểm":"Gửi lại cùng bài nộp"} loading={busy} onPress={()=>void submit()}/>:null}
    {pending&&!busy?<PrimaryButton label="Kiểm tra kết quả đã lưu theo mã bài nộp" secondary onPress={()=>router.push({pathname:"/learning/result/[id]",params:{id:pending.request_id}})}/>:null}
  </StudyScreen>;
}
