import { useCallback,useRef,useState } from "react";
import { Pressable,StyleSheet,Text,View } from "react-native";
import { router,useLocalSearchParams } from "expo-router";
import { useAuth } from "../../auth/AuthContext";
import { PrimaryButton } from "../../components/PrimaryButton";
import { AppIcon } from "../../components/AppIcon";
import { learningApi,type QuizExam,type QuizSubmission } from "../../services/documentLearning";
import { Progress,RemoteState,ScreenTopBar,StudyScreen,ui } from "../library/components/LibraryUI";
import { useRemote } from "../library/hooks/useRemote";
import { prepareSubmission } from "./learningState";
import { colors } from "../../theme";
import QuizPracticeScreen from "./QuizPracticeScreen";

export default function QuizTakeScreen(){
  const {id,mode}=useLocalSearchParams<{id:string;mode?:string}>();
  const {runAuthenticated}=useAuth();
  const remote=useRemote(useCallback(()=>runAuthenticated(token=>learningApi.exam(token,id)),[id,runAuthenticated]));
  if(!remote.data)return <StudyScreen reading branded={false}><ScreenTopBar title="Bài kiểm tra"/><RemoteState loading={remote.loading} error={remote.error} onRetry={()=>void remote.reload()}/></StudyScreen>;
  if(mode==="practice")return <QuizPracticeScreen key={id} exam={remote.data}/>;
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
  return <StudyScreen reading branded={false}><ScreenTopBar title="Bài kiểm tra"/>
    <View style={styles.quizBanner}>
      <View style={styles.quizIcon}><AppIcon name="file" color={colors.blue}/></View>
      <View style={styles.quizCopy}><Text style={ui.cardTitle}>{exam.quiz.title}</Text><Text style={ui.caption}>{total} câu hỏi trắc nghiệm</Text></View>
    </View>
    <View style={styles.progressSection}>
      <View style={ui.sectionRow}><Text style={ui.eyebrow}>Câu {position+1}/{total}</Text><Text style={ui.caption}>Đã chọn {answered}/{total} câu</Text></View>
      <Progress value={total?100*answered/total:0} label="Số câu đã trả lời"/>
    </View>
    {question?<View key={question.id} style={styles.question}><Text style={ui.sectionTitle}>{question.prompt}</Text>
      {question.options.map((option,choice)=>{
        const selected=answers[question.id]===choice;
        return <Pressable key={choice} accessibilityRole="button" accessibilityState={{selected,disabled:busy||!!pending}}
          disabled={busy||!!pending} style={[styles.answer,selected&&styles.answerSelected]}
          onPress={()=>{setAnswers(current=>({...current,[question.id]:choice}));setConfirming(false);}}>
          <View style={[styles.radio,selected&&styles.radioSelected]}>{selected?<View style={styles.radioDot}/>:null}</View>
          <Text style={[styles.answerText,selected&&styles.answerTextSelected]}>{choice+1}. {option}</Text>
        </Pressable>;
      })}
    </View>:null}
    <View style={ui.sectionRow}>
      <PrimaryButton label="← Câu trước" secondary disabled={position===0||!!pending} onPress={()=>goTo(position-1)}/>
      <PrimaryButton label="Câu tiếp →" secondary={position+1>=total} disabled={position+1>=total||!!pending} onPress={()=>goTo(position+1)}/>
    </View>
    <View style={styles.progressSection}>
      <View style={[ui.row,{gap:6}]}>{exam.questions.map((item,index)=><Pressable key={item.id}
        accessibilityRole="button" accessibilityLabel={`Câu ${index+1}${answers[item.id]!==undefined?", đã chọn đáp án":""}`}
        accessibilityState={{selected:index===position}} disabled={!!pending} onPress={()=>goTo(index)}
        style={{minHeight:44,minWidth:44,borderWidth:1,borderRadius:12,alignItems:"center",justifyContent:"center",
          borderColor:index===position?colors.primary:colors.border,backgroundColor:answers[item.id]!==undefined?colors.primarySoft:colors.surface}}>
        <Text style={index===position?ui.eyebrow:ui.muted}>{index+1}</Text>
      </Pressable>)}</View>
    </View>
    {error?<Text accessibilityRole="alert" style={ui.error}>{error}</Text>:null}
    {!pending&&!confirming?<PrimaryButton label="Nộp bài để chấm điểm" onPress={()=>setConfirming(true)}/>:null}
    {confirming&&!pending?<View style={ui.card}><Text style={ui.muted}>Nộp {answered} câu đã chọn và {total-answered} câu bỏ trống? Câu bỏ trống được tính sai.</Text><PrimaryButton label="Xác nhận nộp bài" loading={busy} onPress={()=>void submit()}/><PrimaryButton label="Tiếp tục làm" secondary onPress={()=>setConfirming(false)}/></View>:null}
    {pending?<PrimaryButton label={busy?"Đang lưu và chấm điểm":"Gửi lại cùng bài nộp"} loading={busy} onPress={()=>void submit()}/>:null}
    {pending&&!busy?<PrimaryButton label="Kiểm tra kết quả đã lưu theo mã bài nộp" secondary onPress={()=>router.push({pathname:"/learning/result/[id]",params:{id:pending.request_id}})}/>:null}
  </StudyScreen>;
}

const styles=StyleSheet.create({
  quizBanner:{padding:12,borderRadius:16,backgroundColor:colors.blueSoft,flexDirection:"row",alignItems:"center",gap:12},
  quizIcon:{width:44,height:44,borderRadius:13,backgroundColor:"#D3E5FD",justifyContent:"center",alignItems:"center"},
  quizCopy:{flex:1,gap:3},
  progressSection:{gap:8},
  question:{gap:8},
  answer:{minHeight:48,padding:10,flexDirection:"row",alignItems:"center",gap:10,borderRadius:14,borderWidth:1,borderColor:colors.border,backgroundColor:colors.surface},
  answerSelected:{borderColor:"#4CB49D",backgroundColor:colors.primarySoft},
  answerText:{flex:1,color:colors.text,fontSize:15,lineHeight:22},
  answerTextSelected:{fontWeight:"700",color:colors.primaryDark},
  radio:{width:18,height:18,borderRadius:9,borderWidth:1.5,borderColor:"#ACBCCE",alignItems:"center",justifyContent:"center"},
  radioSelected:{borderColor:colors.primary,backgroundColor:colors.primary},
  radioDot:{width:6,height:6,borderRadius:3,backgroundColor:colors.surface},
});
