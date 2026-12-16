import { useCallback,useState } from "react";
import { Text,View } from "react-native";
import { router,useLocalSearchParams } from "expo-router";
import { useAuth } from "../../auth/AuthContext";
import { PrimaryButton } from "../../components/PrimaryButton";
import { learningApi } from "../../services/documentLearning";
import { libraryApi } from "../../services/library";
import { accessPdf } from "../../services/pdfAccess";
import { BackLink,Choice } from "../flashcards/components";
import { Heading,Progress,RemoteState,StudyScreen,ui } from "../library/components/LibraryUI";
import { colors } from "../../theme";
import { useRemote } from "../library/hooks/useRemote";
import { friendlyError } from "../library/presentation";

export default function QuizResultScreen(){
  const {id,wrong}=useLocalSearchParams<{id:string;wrong?:string}>();
  const {runAuthenticated}=useAuth();
  const [wrongOnly,setWrongOnly]=useState(wrong==="1");
  const [practice,setPractice]=useState(false);
  const [choices,setChoices]=useState<Record<string,number>>({});
  const [checked,setChecked]=useState<string[]>([]);
  const [openingPage,setOpeningPage]=useState<number|null>(null);
  const [pdfError,setPdfError]=useState<string|null>(null);
  const result=useRemote(useCallback(()=>runAuthenticated(token=>learningApi.result(token,id,wrongOnly)),[id,wrongOnly,runAuthenticated]));
  function togglePractice(){setPractice(!practice);setWrongOnly(true);setChoices({});setChecked([]);}
  async function openSource(documentId:string,page:number){
    if(openingPage!==null)return;
    setOpeningPage(page);setPdfError(null);
    try{await accessPdf(documentId,"open",()=>runAuthenticated(token=>libraryApi.pdf(token,documentId,page)),page);}
    catch(reason){setPdfError(reason instanceof Error?friendlyError(reason.message):"Không thể mở trang PDF.");}
    finally{setOpeningPage(null);}
  }
  return <StudyScreen reading><BackLink/><Heading title="Kết quả bài làm"/>
    <RemoteState loading={result.loading} error={result.error} onRetry={()=>void result.reload()}/>
    {result.data?<>
      <View style={[ui.card,{backgroundColor:colors.primarySoft}]}><Text style={ui.cardTitle}>{result.data.quiz_title}</Text><Text style={ui.title}>{result.data.score}/{result.data.total}</Text><Text style={ui.eyebrow}>{result.data.percentage}% đúng</Text>
        <Progress value={result.data.percentage} label="Tỷ lệ trả lời đúng"/>
        <Text style={ui.muted}>{new Date(result.data.completed_at).toLocaleString("vi-VN")}</Text><Text style={ui.muted}>{result.data.message}</Text>
        <Text style={ui.muted}>{result.data.score} đúng · {result.data.incorrect_count??result.data.total-result.data.score} {result.data.incorrect_count==null?"sai hoặc bỏ trống":"sai"}{result.data.unanswered_count!=null?` · ${result.data.unanswered_count} bỏ trống`:""}</Text>
      </View>
      <PrimaryButton label={wrongOnly?"Xem tất cả câu":"Chỉ xem câu sai / bỏ trống"} secondary onPress={()=>{setWrongOnly(!wrongOnly);setPractice(false);}}/>
      {result.data.snapshot_available?<PrimaryButton label={practice?"Dừng luyện câu sai":"Tự luyện lại các câu sai"} secondary onPress={togglePractice}/>:null}
      {practice?<Text style={ui.muted}>Luyện nhanh bằng các câu hỏi đã lưu của bài cũ, không ghi đè điểm hoặc tạo kết quả mới. Muốn chấm/lưu một lượt mới, chọn Làm lại đề.</Text>:null}
      {!result.loading&&!result.error&&wrongOnly&&result.data.snapshot_available&&!result.data.questions.length?<Text style={ui.muted}>Không có câu sai trong bài này.</Text>:null}
      {!result.loading&&!result.error?result.data.questions.map((question,index)=><View key={question.id} style={ui.card}>
        <Text style={ui.cardTitle}>{index+1}. {question.prompt}</Text>
        {practice?question.options.map((option,choice)=><Choice key={choice} label={`${choice+1}. ${option}`} active={choices[question.id]===choice} onPress={()=>{setChoices(current=>({...current,[question.id]:choice}));setChecked(ids=>ids.filter(key=>key!==question.id));}}/>):question.options.map((option,choice)=><Text key={choice} style={ui.muted}>{choice+1}. {option}</Text>)}
        {practice?<PrimaryButton label="Kiểm tra đáp án luyện" secondary disabled={choices[question.id]===undefined} onPress={()=>setChecked(ids=>[...ids.filter(key=>key!==question.id),question.id])}/>:<Text style={question.is_correct?ui.eyebrow:ui.error}>{question.is_correct?"Đã trả lời đúng":"Sai / bỏ trống"} · Đã chọn: {question.selected_index===null?"Chưa chọn":question.options[question.selected_index]}</Text>}
        {!practice||checked.includes(question.id)?<>
          {practice?<Text style={choices[question.id]===question.correct_index?ui.eyebrow:ui.error}>{choices[question.id]===question.correct_index?"Bạn đã chọn đúng trong lượt luyện":"Chưa đúng, hãy xem giải thích rồi thử lại"}</Text>:null}
          <Text style={ui.eyebrow}>Đáp án tại thời điểm nộp: {question.options[question.correct_index]}</Text>
          <Text style={ui.muted}>{question.explanation??"Chưa có giải thích."}</Text>
        </>:null}
        {question.source_page?<PrimaryButton label={`Đối chiếu PDF nguồn · trang ${question.source_page}`} secondary
          loading={openingPage===question.source_page} disabled={openingPage!==null}
          onPress={()=>void openSource(result.data!.document_id,question.source_page!)}/>:null}
        {!practice&&!question.is_correct&&result.data?.task_id?<PrimaryButton label="Nhờ Gia sư giải thích câu này" secondary onPress={()=>{
          const saved=result.data;
          if(saved?.task_id)router.push({pathname:"/(tabs)/chat",params:{documentId:saved.document_id,taskId:saved.task_id,resultId:id,questionId:question.id}});
        }}/>:null}
      </View>):null}
      {pdfError?<Text accessibilityRole="alert" style={ui.error}>{pdfError}</Text>:null}
      {!result.loading&&!result.error&&result.data.questions.some(item=>!item.is_correct&&item.selected_index!==null&&item.source_page)?
        <PrimaryButton label="Tạo đề ôn từ câu sai" secondary onPress={()=>router.push({
          pathname:"/learning/create-quiz",params:{documentId:result.data!.document_id,resultId:id},
        })}/>:null}
      <PrimaryButton label="Làm lại đề và lưu kết quả mới" onPress={()=>router.push({pathname:"/learning/quiz/[id]",params:{id:result.data!.quiz_id}})}/>
    </>:null}
  </StudyScreen>;
}
