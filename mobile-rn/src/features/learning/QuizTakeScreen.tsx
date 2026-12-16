import { useCallback,useRef,useState } from "react";
import { Pressable,Text,View } from "react-native";
import { router,useLocalSearchParams } from "expo-router";
import { useAuth } from "../../auth/AuthContext";
import { PrimaryButton } from "../../components/PrimaryButton";
import { learningApi,type QuizExam,type QuizSubmission } from "../../services/documentLearning";
import { BackLink,Choice } from "../flashcards/components";
import { Heading,Progress,RemoteState,StudyScreen,ui } from "../library/components/LibraryUI";
import { useRemote } from "../library/hooks/useRemote";
import { prepareSubmission } from "./learningState";
import { colors } from "../../theme";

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
  const [position,setPosition]=useState(0);
  const [confirming,setConfirming]=useState(false);
  const [pending,setPending]=useState<QuizSubmission|null>(null);
  const [busy,setBusy]=useState(false);const flight=useRef(false);
  const [error,setError]=useState<string|null>(null);
  const total=exam.questions.length;
  const answered=Object.keys(answers).length;
  const question=exam.questions[position];
  function goTo(index:number){
    setPosition(index);
    setConfirming(false);
  }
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
  return <StudyScreen reading><BackLink/><Heading title={exam.quiz.title} subtitle={`${total} câu hỏi trắc nghiệm`}/>
    <View style={ui.card}>
      <View style={ui.sectionRow}><Text style={ui.eyebrow}>Câu {position+1}/{total}</Text><Text style={ui.caption}>Đã chọn {answered}/{total} câu</Text></View>
      <Progress value={total?100*answered/total:0} label="Số câu đã trả lời"/>
      <View style={[ui.row,{gap:6}]}>{exam.questions.map((item,index)=><Pressable key={item.id}
        accessibilityRole="button" accessibilityLabel={`Câu ${index+1}${answers[item.id]!==undefined?", đã chọn đáp án":""}`}
        accessibilityState={{selected:index===position}} disabled={!!pending} onPress={()=>goTo(index)}
        style={{minHeight:44,minWidth:44,borderWidth:1,borderRadius:12,alignItems:"center",justifyContent:"center",
          borderColor:index===position?colors.primary:colors.border,backgroundColor:answers[item.id]!==undefined?colors.primarySoft:colors.surface}}>
        <Text style={index===position?ui.eyebrow:ui.muted}>{index+1}</Text>
      </Pressable>)}</View>
    </View>
    {question?<View key={question.id} style={ui.card}><Text style={ui.sectionTitle}>{question.prompt}</Text>
      {question.options.map((option,choice)=><Choice key={choice} label={`${choice+1}. ${option}`} active={answers[question.id]===choice} disabled={busy||!!pending} onPress={()=>{setAnswers(current=>({...current,[question.id]:choice}));setConfirming(false);}}/>)}
    </View>:null}
    <View style={ui.sectionRow}>
      <PrimaryButton label="← Câu trước" secondary disabled={position===0||!!pending} onPress={()=>goTo(position-1)}/>
      <PrimaryButton label="Câu tiếp →" secondary disabled={position+1>=total||!!pending} onPress={()=>goTo(position+1)}/>
    </View>
    {error?<Text accessibilityRole="alert" style={ui.error}>{error}</Text>:null}
    {!pending&&!confirming?<PrimaryButton label="Nộp bài để chấm điểm" onPress={()=>setConfirming(true)}/>:null}
    {confirming&&!pending?<View style={ui.card}><Text style={ui.muted}>Nộp {answered} câu đã chọn và {total-answered} câu bỏ trống? Câu bỏ trống được tính sai.</Text><PrimaryButton label="Xác nhận nộp bài" loading={busy} onPress={()=>void submit()}/><PrimaryButton label="Tiếp tục làm" secondary onPress={()=>setConfirming(false)}/></View>:null}
    {pending?<PrimaryButton label={busy?"Đang lưu và chấm điểm":"Gửi lại cùng bài nộp"} loading={busy} onPress={()=>void submit()}/>:null}
    {pending&&!busy?<PrimaryButton label="Kiểm tra kết quả đã lưu theo mã bài nộp" secondary onPress={()=>router.push({pathname:"/learning/result/[id]",params:{id:pending.request_id}})}/>:null}
  </StudyScreen>;
}
