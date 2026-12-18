import { useRef, useState } from "react";
import { Text, View } from "react-native";
import { router } from "expo-router";
import { useAuth } from "../../auth/AuthContext";
import { PrimaryButton } from "../../components/PrimaryButton";
import { curriculumApi, type CurriculumDraft, type CurriculumIssueCode, type CurriculumQuote, type PlanInput } from "../../services/studyPlans";
import { Choice, Field } from "../flashcards/components";
import { ui } from "../library/components/LibraryUI";

const kinds = {foundation:"Kiến thức nền tảng",core:"Kiến thức trọng tâm",review:"Ôn tập"};
const issueLabels:Record<CurriculumIssueCode,string> = {
  invalid_json:"Phản hồi không phải JSON hợp lệ",
  invalid_structure:"Cấu trúc hoặc kiểu dữ liệu không đúng",
  missing_field:"Thiếu trường bắt buộc",
  unknown_chunk:"Đoạn trích ngoài danh mục nguồn",
  invalid_page:"Trang trích dẫn không khớp đoạn PDF",
  source_mismatch:"Nội dung không khớp bằng chứng PDF",
  missing_topic:"Chủ đề chưa được bao phủ bằng bài học phù hợp",
  insufficient_detail:"Giải thích hoặc phần tự kiểm tra chưa đủ chi tiết",
  invalid_prerequisite:"Bài tiên quyết chưa hợp lệ",
};
const stages={map:"Xác minh chủ đề",reduce:"Tổng hợp chủ đề",lesson:"Xác minh bài học"};
const phaseLabels={map:"Phân tích chủ đề",reduce:"Tổng hợp chủ đề",lesson:"Soạn bài học",complete:"Hoàn tất",interrupted:"Đã dừng"};

const editsFor = (draft?:CurriculumDraft) => [...(draft?.lessons??[])]
  .sort((a,b)=>a.lesson_number-b.lesson_number)
  .map(lesson=>({title:lesson.title,minutes:String(lesson.minutes)}));

export default function CurriculumPanel({input,initialDraft}:{input?:PlanInput;initialDraft?:CurriculumDraft}) {
  const {runAuthenticated} = useAuth();
  const [first,setFirst] = useState("1");
  const [last,setLast] = useState("");
  const [quote,setQuote] = useState<CurriculumQuote|null>(null);
  const [draft,setDraft] = useState<CurriculumDraft|null>(initialDraft??null);
  const [edits,setEdits] = useState(()=>editsFor(initialDraft));
  const [order,setOrder] = useState(()=>initialDraft?.lessons.map(lesson=>lesson.lesson_number)??[]);
  const [priority,setPriority] = useState<number[]>(initialDraft?.priority_topics ?? []);
  const [dirty,setDirty] = useState(false);
  const [busy,setBusy] = useState<string|null>(null);
  const [error,setError] = useState<string|null>(null);
  const flight = useRef(false);
  const payload = input ? {...input,page_start:Number(first),...(last?{page_end:Number(last)}:{})} : null;

  async function run(label:string, operation:()=>Promise<void>) {
    if (flight.current) return;
    flight.current = true;
    setBusy(label);
    setError(null);
    try { await operation(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Chưa thể xử lý lộ trình."); }
    finally { flight.current = false; setBusy(null); }
  }

  function show(value:CurriculumDraft) {
    setDraft(value);
    setEdits(editsFor(value));
    setOrder(value.lessons.map(lesson=>lesson.lesson_number));
    if(value.status!=="analyzing"||value.in_flight)setPriority(value.priority_topics??[]);
    setDirty(false);
  }

  function changePage(update:(value:string)=>void, value:string) {
    update(value);
    setQuote(null);
    setDraft(null);
    setPriority([]);
    setError(null);
  }

  function checkedEdits() {
    if (edits.some(edit=>!edit.title.trim() || !/^\d+$/.test(edit.minutes) || Number(edit.minutes)<1 || Number(edit.minutes)>25)) {
      throw new Error("Nhập tên bài và thời lượng từ 1 đến 25 phút cho mỗi bài.");
    }
    return edits.map(edit=>({title:edit.title.trim(),minutes:Number(edit.minutes)}));
  }

  function move(index:number,direction:number) {
    if (!draft) return;
    const other = index+direction;
    if (other<0 || other>=order.length) return;
    const next = [...order];
    [next[index],next[other]]=[next[other],next[index]];
    if (draft.lessons.some(lesson=>lesson.requires.some(before=>next.indexOf(before)>=next.indexOf(lesson.lesson_number)))) {
      setError("Bài tiên quyết phải đứng trước bài phụ thuộc.");
      return;
    }
    setOrder(next);
    setDirty(true);
    setError(null);
  }

  const topics = draft?.topics??[];
  const reviewTopics = draft?.phase==="lesson"&&topics.length>0;
  const canStart = !!quote?.approved && quote.generation_calls >= 2;
  let statusLabel = "Chưa bắt đầu";
  if (draft?.plan_id) statusLabel = "Lộ trình đã lưu";
  else if (draft?.status === "failed") statusLabel = draft.validation?.issues.length ? "Cần xử lý kết quả không hợp lệ" : "Thất bại";
  else if (draft?.status === "completed") statusLabel = dirty ? "Cần kiểm tra lại sau khi chỉnh sửa" : "Hợp lệ, có thể lưu";
  else if (draft?.status === "analyzing") statusLabel = reviewTopics
    ? (draft.in_flight || busy ? "Đang soạn bài" : "Chờ xác nhận chủ đề") : "Đang phân tích";

  return <View style={ui.card}>
    <Text accessibilityLiveRegion="polite" style={ui.eyebrow}>{statusLabel}</Text>
    {payload?<>
    <Text style={ui.cardTitle}>Phân tích PDF theo chủ đề</Text>
    <Text style={ui.muted}>Xem phạm vi trước khi gửi văn bản trích xuất cho Gemini. Để trống trang cuối nếu muốn dùng toàn bộ PDF.</Text>
    <Field label="Trang đầu để phân tích" value={first} maxLength={3} editable={!busy} onChange={value=>changePage(setFirst,value)}/>
    <Field label="Trang cuối để phân tích" value={last} maxLength={3} editable={!busy} onChange={value=>changePage(setLast,value)}/>
    <PrimaryButton label="Kiểm tra phạm vi phân tích" secondary disabled={!!busy} onPress={()=>void run("Đang kiểm tra PDF…",async()=>{
      if (!/^[1-9]\d*$/.test(first) || (last && (!/^[1-9]\d*$/.test(last) || Number(last)<Number(first)))) throw new Error("Nhập khoảng trang hợp lệ.");
      setQuote(await runAuthenticated(token=>curriculumApi.quote(token,payload)));
    })}/>
    </>:null}
    {quote&&payload?<View style={ui.card}>
      <Text style={ui.cardTitle}>{quote.document_title}</Text>
      <Text style={ui.muted}>Trang {quote.page_start}–{quote.page_end} · {quote.text_pages.length} trang có chữ · {quote.chunks} đoạn</Text>
      {!!quote.optional_pages?.length?<Text style={ui.caption}>Trang phụ trợ · {quote.optional_pages.join(", ")}</Text>:null}
      <Text style={ui.muted}>{quote.generation_calls===1 ? "Phiên Gemini hiện tại chỉ hỗ trợ một lượt. Hãy dùng lộ trình theo quy tắc hoặc mở phiên hỗ trợ xác nhận chủ đề." : `${quote.map_batches} lượt phân tích chủ đề + tối đa ${quote.reduce_calls} lượt tổng hợp + 1 lượt soạn bài, tổng tối đa ${quote.generation_calls} lượt gọi Gemini.`}</Text>
      <Text style={ui.muted}>Ước tính {quote.estimated_input_tokens.toLocaleString("vi-VN")} đơn vị văn bản đầu vào · tối đa {quote.maximum_output_token_budget.toLocaleString("vi-VN")} đầu ra · {quote.embedding_calls} lượt lập chỉ mục.</Text>
      {canStart || !quote.approved ? <Text style={ui.muted}>{canStart ? "Phạm vi đã được duyệt. Bạn có thể bắt đầu phân tích." : "Phiên AI này chưa được bật cho phạm vi PDF đã chọn. Cần duyệt phạm vi và ngân sách để bắt đầu phân tích."}</Text> : null}
      <Text style={ui.caption}>Mã phạm vi</Text><Text selectable style={ui.caption}>{quote.scope_digest}</Text>
      {canStart&&!draft?<PrimaryButton label="Tạo lộ trình bằng AI ✨" disabled={!!busy} onPress={()=>void run("Đang khởi tạo phân tích…",async()=>{
        show(await runAuthenticated(token=>curriculumApi.analyze(token,payload)));
      })}/>:null}
      {draft?.status!=="completed"?<PrimaryButton label="Kiểm tra bản nháp đã lưu" secondary disabled={!!busy} onPress={()=>void run("Đang tải bản nháp…",async()=>{
        show(await runAuthenticated(token=>curriculumApi.draft(token,quote.draft_id)));
      })}/>:null}
    </View>:null}
    {draft?.status==="analyzing"?<>
      <Text accessibilityLiveRegion="polite" style={ui.muted}>{phaseLabels[draft.phase]} · {draft.completed_batches}/{draft.total_batches} nhóm trang đã phân tích.</Text>
      {draft.in_flight?<Text style={ui.muted}>Gemini đang xử lý lượt hiện tại.</Text>:null}
      {!reviewTopics?<PrimaryButton label={`Tiếp tục phân tích · lượt ${draft.successful_calls+1}/${draft.maximum_calls}`} disabled={!!busy||draft.in_flight} onPress={()=>void run("Đang phân tích tài liệu…",async()=>{
        show(await runAuthenticated(token=>curriculumApi.advance(token,draft.id,draft.successful_calls)));
      })}/>:null}
      <PrimaryButton label="Tải lại tiến độ" secondary disabled={!!busy} onPress={()=>void run("Đang tải tiến độ…",async()=>{
        show(await runAuthenticated(token=>curriculumApi.draft(token,draft.id)));
      })}/>
    </>:null}
    {topics.length>0&&draft?<View style={ui.card}>
      <Text style={ui.cardTitle}>Chủ đề đã kiểm chứng</Text>
      <Text style={ui.muted}>Chủ đề được đánh dấu sẽ xuất hiện sớm hơn trong lịch. Bài tiên quyết vẫn được xếp trước.</Text>
      {topics.map(topic=><View key={topic.topic_number} style={ui.card}>
        <Text style={ui.cardTitle}>{topic.title}</Text>
        {reviewTopics&&draft.status==="analyzing"?<Choice label={`Ưu tiên ${topic.title}`}
          active={priority.includes(topic.topic_number)} disabled={!!busy||draft.in_flight}
          onPress={()=>setPriority(current=>current.includes(topic.topic_number)
            ?current.filter(number=>number!==topic.topic_number):[...current,topic.topic_number])}/>
          : priority.includes(topic.topic_number)?<Text style={ui.eyebrow}>Ưu tiên học</Text>:null}
        <Text style={ui.muted}>{topic.objective}</Text>
        <Text>{topic.summary}</Text>
        {topic.evidence.map((evidence,index)=><Text key={index} style={ui.caption}>
          Trang {evidence.page_start===evidence.page_end?evidence.page_start:`${evidence.page_start}–${evidence.page_end}`} · {evidence.quote}
        </Text>)}
      </View>)}
      {reviewTopics&&draft.status==="analyzing"?<PrimaryButton label="Xác nhận chủ đề và soạn bài học" disabled={!!busy||draft.in_flight} onPress={()=>void run("Đang soạn bài từ chủ đề đã xác nhận…",async()=>{
        show(await runAuthenticated(token=>curriculumApi.advance(token,draft.id,draft.successful_calls,true,priority)));
      })}/>:null}
    </View>:null}
    {draft?.status==="failed"?<Text accessibilityRole="alert" style={ui.error}>{draft.error}</Text>:null}
    {draft?.validation&&draft.validation.issues.length>0?<View style={ui.card}>
      <Text style={ui.cardTitle}>{stages[draft.validation.stage]}</Text>
      {draft.validation.valid_lessons.length>0?<Text style={ui.muted}>Bài {draft.validation.valid_lessons.join(", ")} qua kiểm tra riêng. Bản nháp vẫn cần xử lý các lỗi bên dưới trước khi lưu.</Text>:null}
      {draft.validation.issues.map((issue,index)=><Text key={index} style={ui.error}>
        {[issue.lesson&&`Bài ${issue.lesson}`,issue.topic&&`Chủ đề ${issue.topic}`,issueLabels[issue.code]].filter(Boolean).join(" · ")}
      </Text>)}
    </View>:null}
    {draft?.status==="completed"?<>
      <Text style={ui.cardTitle}>Bản nháp lộ trình</Text>
      {order.map((number,index)=>{
        const lesson = draft.lessons.find(item=>item.lesson_number===number);
        if (!lesson) return null;
        return <View key={number} style={ui.card}>
        <Text style={ui.eyebrow}>{kinds[lesson.kind]} · {lesson.scheduled_for??"Chưa xếp lịch"}</Text>
        {lesson.blocks?.length ? <Text style={ui.muted}>{lesson.blocks.find(block=>block.type==="paragraph"||block.type==="summary")?.text
          ?? `${lesson.blocks.length} phần nội dung từ PDF`}</Text> : <>
          <Text style={ui.muted}>{lesson.objective}</Text>
          <Text style={ui.muted}>{lesson.explanation}</Text>
        </>}
        <Text style={ui.caption}>Trang nguồn {lesson.sources.map(source=>source.page_start===source.page_end?source.page_start:`${source.page_start}–${source.page_end}`).join(", ")}</Text>
        {lesson.requires.length>0?<Text style={ui.caption}>Học sau bài {lesson.requires.map(before=>order.indexOf(before)+1).join(", ")}</Text>:null}
        {!draft.plan_id&&order.length>1?<View style={ui.row}>
          {index>0?<PrimaryButton label={`Đưa bài ${index+1} lên`} secondary disabled={!!busy} onPress={()=>move(index,-1)}/>:null}
          {index<order.length-1?<PrimaryButton label={`Đưa bài ${index+1} xuống`} secondary disabled={!!busy} onPress={()=>move(index,1)}/>:null}
        </View>:null}
        <Field label={`Tên bài ${index+1}`} value={edits[number-1]?.title??lesson.title} maxLength={120} editable={!busy&&!draft.plan_id} onChange={value=>{
          setEdits(items=>items.map((edit,i)=>i===number-1?{...edit,title:value}:edit)); setDirty(true);
        }}/>
        <Field label={`Số phút bài ${index+1}`} value={edits[number-1]?.minutes??String(lesson.minutes)} maxLength={2} editable={!busy&&!draft.plan_id} onChange={value=>{
          setEdits(items=>items.map((edit,i)=>i===number-1?{...edit,minutes:value}:edit)); setDirty(true);
        }}/>
      </View>;})}
      {draft.plan_id?<PrimaryButton label="Mở lộ trình đã lưu" onPress={()=>router.replace({pathname:"/study/plans/[id]",params:{id:draft.plan_id!}})}/>:<>
        <PrimaryButton label="Xem lại lịch sau khi chỉnh" secondary disabled={!dirty||!!busy} onPress={()=>void run("Đang xếp lại bản nháp…",async()=>{
          const values=checkedEdits();
          show(await runAuthenticated(token=>curriculumApi.preview(token,draft.id,values,order)));
        })}/>
        <PrimaryButton label="Lưu lộ trình theo chủ đề" disabled={dirty||!!busy} onPress={()=>void run("Đang lưu lộ trình…",async()=>{
          const values=checkedEdits();
          const plan=await runAuthenticated(token=>curriculumApi.publish(token,draft.id,values,order));
          router.replace({pathname:"/study/plans/[id]",params:{id:plan.id}});
        })}/>
      </>}
    </>:null}
    {busy?<Text accessibilityLiveRegion="polite" style={ui.muted}>{busy}</Text>:null}
    {error?<Text accessibilityRole="alert" style={ui.error}>{error}</Text>:null}
  </View>;
}
