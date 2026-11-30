import { useCallback,useRef,useState } from "react";
import { Modal,ScrollView,Text,View } from "react-native";
import { router,useLocalSearchParams } from "expo-router";
import { useAuth } from "../../auth/AuthContext";
import { PrimaryButton } from "../../components/PrimaryButton";
import { learningApi,type QuestionInput,type QuizInput } from "../../services/documentLearning";
import { chatApi } from "../../services/chat";
import { BackLink,Field } from "../flashcards/components";
import { Heading,RemoteState,StudyScreen,ui } from "../library/components/LibraryUI";
import { useRemote } from "../library/hooks/useRemote";
import { pageRange } from "./learningState";

export default function QuizCreateScreen(){
  const {documentId,previousId}=useLocalSearchParams<{documentId:string;previousId?:string}>();
  const {runAuthenticated}=useAuth();
  const previous=useRemote(useCallback(()=>previousId?runAuthenticated(token=>learningApi.author(token,previousId)):Promise.resolve(null),[previousId,runAuthenticated]));
  if(previousId&&!previous.data)return <StudyScreen><BackLink/><RemoteState loading={previous.loading} error={previous.error} onRetry={()=>void previous.reload()}/></StudyScreen>;
  return <Creator key={previousId??documentId} documentId={documentId} previousId={previousId} initial={previous.data??undefined}/>;
}

function Creator({documentId,previousId,initial}:{documentId:string;previousId?:string;initial?:QuizInput}){
  const {runAuthenticated}=useAuth();
  const status=useRemote(useCallback(()=>runAuthenticated(token=>chatApi.status(token)),[runAuthenticated]));
  const [title,setTitle]=useState(initial?`${initial.title} (bản mới)`:"");
  const [questions,setQuestions]=useState<QuestionInput[]>(initial?.questions??[]);
  const [start,setStart]=useState("");const [end,setEnd]=useState("");const [count,setCount]=useState("5");
  const [editing,setEditing]=useState<number|null>(null);
  const [busy,setBusy]=useState(false);const flight=useRef(false);
  const [error,setError]=useState<string|null>(null);const [notice,setNotice]=useState<string|null>(null);
  async function generate(){
    if(flight.current)return;
    if(!/^[1-9]\d*$/.test(count)||Number(count)>10){setError("Chọn từ 1 đến 10 câu AI mỗi lượt.");return;}
    flight.current=true;setBusy(true);setError(null);
    try{
      const result=await runAuthenticated(token=>learningApi.generateQuiz(token,documentId,{...pageRange(start,end),count:Number(count)}));
      if(questions.length+result.questions.length>30)throw new Error("Bộ đề tối đa 30 câu. Giảm câu hiện có trước khi thêm đề xuất.");
      setQuestions(current=>[...current,...result.questions]);setNotice(result.message);
    }catch(reason){setError(reason instanceof Error?reason.message:"Không thể tạo đề xuất.");}
    finally{flight.current=false;setBusy(false);}
  }
  async function save(){
    if(flight.current)return;
    if(!title.trim()||!questions.length){setError("Nhập tên và thêm ít nhất một câu hỏi.");return;}
    flight.current=true;setBusy(true);setError(null);
    const input={document_id:documentId,title:title.trim(),questions};
    try{
      const result=await runAuthenticated(token=>previousId?learningApi.reviseQuiz(token,previousId,input):learningApi.createQuiz(token,input));
      router.replace({pathname:"/learning/quiz/[id]",params:{id:result.id}});
    }catch(reason){setError(reason instanceof Error?reason.message:"Không thể lưu đề.");}
    finally{flight.current=false;setBusy(false);}
  }
  return <StudyScreen><BackLink/><Heading title={previousId?"Tạo bản đề đã chỉnh sửa":"Tạo bộ đề"} subtitle="Bộ đề cũ và kết quả cũ giữ nguyên. Bạn kiểm tra đáp án trước khi lưu."/>
    <Field label="Tên bộ đề" value={title} onChange={setTitle} maxLength={255} editable={!busy}/>
    <View style={ui.card}><Heading title="AI đề xuất từ PDF"/>
      <Text style={ui.muted}>Phạm vi tối đa một batch văn bản 14.000 ký tự. Nếu tài liệu dài, chọn khoảng trang nhỏ hơn; không tự lấy vài đoạn rồi coi là toàn bộ.</Text>
      <Field label="Trang đầu (tùy chọn)" value={start} onChange={setStart} maxLength={5} editable={!busy}/>
      <Field label="Trang cuối (tùy chọn)" value={end} onChange={setEnd} maxLength={5} editable={!busy}/>
      <Field label="Số câu đề xuất (1–10)" value={count} onChange={setCount} maxLength={2} editable={!busy}/>
      <Text style={ui.muted}>{status.loading ? "Đang kiểm tra AI…" : status.error ? "Chưa kiểm tra được AI. Bạn vẫn có thể tạo câu hỏi thủ công." : status.data?.enabled && status.data.configured ? "AI sẵn sàng đề xuất câu hỏi. Hãy xem và chỉnh sửa trước khi lưu." : "AI chưa sẵn sàng. Bạn vẫn có thể tạo câu hỏi thủ công."}</Text>
      <PrimaryButton label="Yêu cầu đề xuất AI" loading={busy} disabled={!status.data?.enabled||!status.data?.configured||!!status.error} onPress={()=>void generate()}/>
    </View>
    <PrimaryButton label="+ Thêm câu hỏi thủ công" secondary disabled={busy||questions.length>=30} onPress={()=>setEditing(questions.length)}/>
    {notice?<Text style={ui.muted}>{notice}</Text>:null}
    {questions.map((question,index)=><View key={index} style={ui.card}><Text style={ui.cardTitle}>{index+1}. {question.prompt}</Text><Text style={ui.muted}>Đáp án đúng: {question.options[question.correct_index]}</Text><Text style={ui.muted}>{question.explanation??"Chưa có giải thích"}</Text>
      {question.source_page?<Text style={ui.eyebrow}>Trang nguồn {question.source_page}</Text>:null}
      <PrimaryButton label="Sửa câu hỏi" secondary disabled={busy} onPress={()=>setEditing(index)}/>
      <PrimaryButton label="Bỏ câu khỏi bản nháp" secondary disabled={busy} onPress={()=>setQuestions(items=>items.filter((_,i)=>i!==index))}/>
    </View>)}
    {error?<Text accessibilityRole="alert" style={ui.error}>{error}</Text>:null}
    <Text style={ui.muted}>{questions.length}/30 câu. Bản nháp chưa lưu; rời màn hình sẽ mất phần chưa lưu.</Text>
    <PrimaryButton label="Lưu bộ đề và mở bài làm" loading={busy} onPress={()=>void save()}/>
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
