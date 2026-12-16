import { useCallback,useRef,useState } from "react";
import { Modal,ScrollView,Text,View } from "react-native";
import { router,useLocalSearchParams } from "expo-router";
import { useAuth } from "../../auth/AuthContext";
import { PrimaryButton } from "../../components/PrimaryButton";
import { learningApi,type QuestionInput,type QuizInput } from "../../services/documentLearning";
import { chatApi } from "../../services/chat";
import { BackLink,Choice,Field } from "../flashcards/components";
import { Heading,RemoteState,StudyScreen,ui } from "../library/components/LibraryUI";
import { useRemote } from "../library/hooks/useRemote";
import { pageRange } from "./learningState";
import { friendlyError } from "../library/presentation";

export default function QuizCreateScreen(){
  const {documentId,previousId,taskId,chapterTaskId,resultId,topic,pageStart,pageEnd}=useLocalSearchParams<{
    documentId:string;previousId?:string;taskId?:string;chapterTaskId?:string;resultId?:string;topic?:string;pageStart?:string;pageEnd?:string;
  }>();
  const {runAuthenticated}=useAuth();
  const previous=useRemote(useCallback(()=>previousId?runAuthenticated(token=>learningApi.author(token,previousId)):Promise.resolve(null),[previousId,runAuthenticated]));
  if(previousId&&!previous.data)return <StudyScreen><BackLink/><RemoteState loading={previous.loading} error={previous.error} onRetry={()=>void previous.reload()}/></StudyScreen>;
  return <Creator key={`${previousId??documentId}:${taskId??chapterTaskId??resultId??""}:${pageStart??""}`}
    documentId={documentId} previousId={previousId} taskId={taskId} chapterTaskId={chapterTaskId} resultId={resultId}
    topic={topic} pageStart={pageStart} pageEnd={pageEnd} initial={previous.data??undefined}/>;
}

function Creator({documentId,previousId,taskId,chapterTaskId,resultId,topic,pageStart,pageEnd,initial}:{
  documentId:string;previousId?:string;taskId?:string;chapterTaskId?:string;resultId?:string;topic?:string;pageStart?:string;pageEnd?:string;initial?:QuizInput;
}){
  const {runAuthenticated}=useAuth();
  const status=useRemote(useCallback(()=>runAuthenticated(token=>chatApi.status(token)),[runAuthenticated]));
  const [title,setTitle]=useState(initial?`${initial.title} (bản mới)`:resultId?"Ôn kiến thức từ câu sai":topic?`Kiểm tra · ${topic}`:"");
  const [questions,setQuestions]=useState<QuestionInput[]>(initial?.questions??[]);
  const [start,setStart]=useState(pageStart??"");const [end,setEnd]=useState(pageEnd??"");const [count,setCount]=useState("5");
  const [editing,setEditing]=useState<number|null>(null);
  const [busy,setBusy]=useState(false);const flight=useRef(false);
  const [error,setError]=useState<string|null>(null);const [notice,setNotice]=useState<string|null>(null);
  const aiReady=!status.loading&&!status.error&&!!status.data?.enabled&&!!status.data.configured&&!status.data.unavailable_reason;
  async function generate(){
    if(flight.current)return;
    if(![5,10,15].includes(Number(count))){setError("Chọn 5, 10 hoặc 15 câu hỏi.");return;}
    if(questions.length+Number(count)>30){setError("Bộ đề tối đa 30 câu. Giảm câu hiện có trước khi gọi AI.");return;}
    flight.current=true;setBusy(true);setError(null);
    try{
      const scope=taskId?{task_id:taskId}:chapterTaskId?{chapter_task_id:chapterTaskId}:resultId?
        {review_result_id:resultId}:pageRange(start,end);
      const result=await runAuthenticated(token=>learningApi.generateQuiz(token,documentId,{...scope,count:Number(count)}));
      if(questions.length+result.questions.length>30)throw new Error("Bộ đề tối đa 30 câu. Giảm câu hiện có trước khi thêm đề xuất.");
      setQuestions(current=>[...current,...result.questions]);setNotice(result.message);
    }catch(reason){
      setError(reason instanceof Error?reason.message:"Không thể tạo đề xuất.");
      void status.reload();
    }
    finally{flight.current=false;setBusy(false);}
  }
  async function save(){
    if(flight.current)return;
    if(!title.trim()||!questions.length){setError("Nhập tên bộ đề và tạo câu hỏi từ PDF trước khi lưu.");return;}
    flight.current=true;setBusy(true);setError(null);
    const input={document_id:documentId,title:title.trim(),questions,...(taskId?{task_id:taskId}:{})};
    try{
      const result=await runAuthenticated(token=>previousId?learningApi.reviseQuiz(token,previousId,input):learningApi.createQuiz(token,input));
      router.replace({pathname:"/learning/quiz/[id]",params:{id:result.id}});
    }catch(reason){setError(reason instanceof Error?reason.message:"Không thể lưu đề.");}
    finally{flight.current=false;setBusy(false);}
  }
  return <StudyScreen><BackLink/><Heading title={previousId?"Tạo bản đề đã chỉnh sửa":"Tạo bộ đề"} subtitle={previousId?"Chỉnh sửa bản nháp rồi lưu thành bộ đề mới. Bộ đề và kết quả cũ được giữ nguyên.":topic?`Tạo câu hỏi theo bài học “${topic}” từ phạm vi PDF đã chọn.`:"Chọn số câu để AI tạo trắc nghiệm từ PDF, sau đó xem và chỉnh sửa trước khi lưu."}/>
    <Field label="Tên bộ đề" value={title} onChange={setTitle} maxLength={255} editable={!busy}/>
    <View style={ui.card}><Heading title="AI đề xuất từ PDF"/>
      <Text style={ui.muted}>Mỗi câu có bốn lựa chọn. Với PDF dài, AI dùng các đoạn nguồn trải đều trong phạm vi đã chọn; không bảo đảm bao quát mọi trang. Bạn cần rà soát trước khi lưu.</Text>
      {taskId||chapterTaskId||resultId?<Text style={ui.muted}>{resultId
        ?"Dùng các trang nguồn có câu bạn đã trả lời sai.":chapterTaskId
          ?"Dùng các nguồn đã xác minh trong chương.":"Chỉ lấy câu hỏi từ nguồn đã kiểm chứng của bài học."}</Text>:<>
        <Field label="Trang đầu (tùy chọn)" value={start} onChange={setStart} maxLength={5} editable={!busy}/>
        <Field label="Trang cuối (tùy chọn)" value={end} onChange={setEnd} maxLength={5} editable={!busy}/>
      </>}
      <Text style={ui.eyebrow}>Số câu hỏi</Text><View style={ui.row}>{[5,10,15].map(value=><Choice key={value} label={`${value} câu`} active={count===String(value)} disabled={busy} onPress={()=>setCount(String(value))}/>)}</View>
      <Text style={ui.muted}>{status.loading ? "Đang kiểm tra AI…" : status.error ? "Chưa kết nối được dịch vụ AI. Hãy kiểm tra mạng và thử kiểm tra lại. Các câu hỏi trong bản nháp vẫn được giữ." : !status.data?.enabled ? "AI chưa được bật nên hiện chưa thể tạo câu hỏi từ PDF. Vui lòng liên hệ người quản lý ứng dụng để bật dịch vụ, sau đó chọn Kiểm tra lại AI. Bạn vẫn có thể chỉnh sửa và lưu bản nháp đã có." : !status.data.configured ? "Dịch vụ AI chưa được cấu hình đầy đủ. Vui lòng liên hệ người quản lý ứng dụng, sau đó chọn Kiểm tra lại AI." : status.data.unavailable_reason ?? "AI sẵn sàng đề xuất câu hỏi. Hãy xem và chỉnh sửa trước khi lưu."}</Text>
      {aiReady?<PrimaryButton label="Yêu cầu đề xuất AI" loading={busy} onPress={()=>void generate()}/>:<PrimaryButton label="Kiểm tra lại AI" secondary loading={status.loading} disabled={busy} onPress={()=>void status.reload()}/>}
    </View>
    {notice?<Text style={ui.muted}>{notice}</Text>:null}
    {questions.length?<Heading title="Xem lại câu hỏi" subtitle="Bạn có thể sửa câu hỏi, các lựa chọn và đáp án đúng, hoặc bỏ câu khỏi bản nháp."/>:null}
    {questions.map((question,index)=><View key={index} style={ui.card}><Text style={ui.cardTitle}>{index+1}. {question.prompt}</Text>
      {question.options.map((option,choice)=><Text key={choice} style={choice===question.correct_index?ui.eyebrow:ui.muted}>{choice+1}. {option}{choice===question.correct_index?" · Đáp án đúng":""}</Text>)}
      <Text style={ui.muted}>{question.explanation??"Chưa có giải thích"}</Text>
      {question.source_page?<Text style={ui.eyebrow}>Trang nguồn {question.source_page}</Text>:null}
      <PrimaryButton label="Sửa câu hỏi" secondary disabled={busy} onPress={()=>setEditing(index)}/>
      <PrimaryButton label="Bỏ câu khỏi bản nháp" secondary disabled={busy} onPress={()=>setQuestions(items=>items.filter((_,i)=>i!==index))}/>
    </View>)}
    {error?<Text accessibilityRole="alert" style={ui.error}>{friendlyError(error)}</Text>:null}
    <Text style={ui.muted}>{questions.length}/30 câu. Bản nháp chưa lưu; rời màn hình sẽ mất phần chưa lưu.</Text>
    <PrimaryButton label="Lưu bộ đề và mở bài làm" loading={busy} disabled={!questions.length} onPress={()=>void save()}/>
    {editing!==null?<QuestionEditor initial={questions[editing]} onClose={()=>setEditing(null)} onSave={question=>{setQuestions(items=>editing===items.length?[...items,question]:items.map((item,index)=>index===editing?question:item));setEditing(null);}}/>:null}
  </StudyScreen>;
}

function QuestionEditor({initial,onSave,onClose}:{initial?:QuestionInput;onSave:(question:QuestionInput)=>void;onClose:()=>void}){
  const [prompt,setPrompt]=useState(initial?.prompt??"");const [options,setOptions]=useState(initial?.options.join("\n")??"");
  const [correct,setCorrect]=useState(initial?(initial.correct_index+1).toString():"1");
  const [explanation,setExplanation]=useState(initial?.explanation??"");const [page,setPage]=useState(initial?.source_page?.toString()??"");
  const [error,setError]=useState<string|null>(null);
  function save(){
    const values=options.split("\n").map(value=>value.trim()).filter(Boolean);
    if(initial?.options.length===4&&values.length!==4){setError("Câu hỏi trắc nghiệm này cần đủ 4 đáp án khác nhau. Chưa lưu thay đổi.");return;}
    if(!prompt.trim()||values.length<2||values.length>6||values.some(value=>value.length>1000)||new Set(values.map(value=>value.toLowerCase())).size!==values.length||!/^[1-6]$/.test(correct)||Number(correct)>values.length||(page&&!/^[1-9]\d*$/.test(page))){setError("Cần câu hỏi, 2–6 đáp án khác nhau, số thứ tự đáp án đúng và trang nguồn hợp lệ nếu có.");return;}
    onSave({prompt:prompt.trim(),options:values,correct_index:Number(correct)-1,explanation:explanation.trim()||null,source_page:page?Number(page):null});
  }
  return <Modal transparent visible animationType="slide" onRequestClose={onClose}><View style={ui.overlay}><View style={ui.dialog}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{gap:12}}>
    <Heading title="Câu hỏi trắc nghiệm"/>
    <Field label="Câu hỏi" value={prompt} onChange={setPrompt} maxLength={2000} multiline/>
    <Field label="Các đáp án, mỗi dòng một đáp án" value={options} onChange={setOptions} maxLength={6005} multiline/>
    <Field label="Số thứ tự đáp án đúng (bắt đầu từ 1)" value={correct} onChange={setCorrect} maxLength={1}/>
    <Field label="Giải thích" value={explanation} onChange={setExplanation} maxLength={4000} multiline/>
    <Field label="Trang PDF nguồn (tùy chọn)" value={page} onChange={setPage} maxLength={5}/>
    {error?<Text style={ui.error}>{error}</Text>:null}
    <PrimaryButton label="Giữ câu hỏi trong bản nháp" onPress={save}/><PrimaryButton label="Hủy" secondary onPress={onClose}/>
  </ScrollView></View></View></Modal>;
}
