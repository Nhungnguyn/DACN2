import { useCallback, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { router } from "expo-router";
import { useAuth } from "../../auth/AuthContext";
import { PrimaryButton } from "../../components/PrimaryButton";
import { AppIcon } from "../../components/AppIcon";
import { reviewApi } from "../../services/review";
import { flashcardApi } from "../../services/flashcards";
import { studyApi } from "../../services/studyPlans";
import { libraryApi } from "../../services/library";
import { colors } from "../../theme";
import { DevelopmentNotice, EmptyState, Heading, RemoteState, SectionHeading, StudyCard, StudyScreen, ui } from "../library/components/LibraryUI";
import { QuizSourcePicker } from "../library/components/QuizSourcePicker";
import { useRemote, useRemoteList } from "../library/hooks/useRemote";
import { Choice } from "../flashcards/components";

export default function ReviewHubScreen() {
  const { runAuthenticated } = useAuth();
  const quizzes = useRemoteList(useCallback((offset: number) => runAuthenticated(token => reviewApi.quizzes(token,offset)),[runAuthenticated]),50);
  const results = useRemoteList(useCallback((offset: number) => runAuthenticated(token => reviewApi.results(token,offset)),[runAuthenticated]),50);
  const cards = useRemote(useCallback(() => runAuthenticated(token => flashcardApi.status(token)),[runAuthenticated]));
  const plans = useRemote(useCallback(() => runAuthenticated(token => studyApi.status(token)),[runAuthenticated]));
  const [kind,setKind]=useState<"all"|"pdf"|"lesson">("all");
  const [selectingPdf,setSelectingPdf]=useState(false);
  const assessmentsEnabled=!!plans.data?.enabled&&!plans.error;
  const assess=useRemote(useCallback(()=>assessmentsEnabled
    ? runAuthenticated(token=>studyApi.assessments(token)) : Promise.resolve([]),[assessmentsEnabled,runAuthenticated]));
  const weak=assess.data?.filter(item=>item.level==="review")??[];
  const subjects = useRemote(useCallback(async () => {
    const ids = [...new Set(quizzes.data.map(quiz => quiz.document_id))];
    const names = new Map<string, string>();
    const subjectIds = new Map<string, string>();
    for (let offset = 0; subjectIds.size < ids.length; offset += 100) {
      const page = await runAuthenticated(token => libraryApi.documents(token, undefined, offset));
      for (const document of page) if (ids.includes(document.id)) subjectIds.set(document.id, document.subject_id);
      if (page.length < 100) break;
    }
    const remaining = new Set(subjectIds.values());
    for (let offset = 0; remaining.size; offset += 100) {
      const page = await runAuthenticated(token => libraryApi.subjects(token, offset));
      for (const subject of page) if (remaining.delete(subject.id)) names.set(subject.id, subject.name);
      if (page.length < 100) break;
    }
    return { subjectIds, names };
  }, [quizzes.data, runAuthenticated]));
  const groups = new Map<string, typeof quizzes.data>();
  for (const quiz of quizzes.data) {
    if((kind==="pdf"&&quiz.task_id)||(kind==="lesson"&&!quiz.task_id))continue;
    const subjectId = subjects.data?.subjectIds.get(quiz.document_id) ?? "";
    const group = groups.get(subjectId) ?? [];
    group.push(quiz);
    groups.set(subjectId, group);
  }
  return <StudyScreen>
    <Heading title="Học tập" subtitle="Mở tài liệu, luyện Quiz và ôn lại kiến thức." />
    <SectionHeading title="Thư viện PDF" action="Mở tài liệu" onPress={()=>router.navigate("/(tabs)/documents")}/>
    {weak.length>0&&!assess.error?<StudyCard style={{backgroundColor:colors.primarySoft}}>
      <SectionHeading title="Chủ đề cần ôn lại" />
      {weak.map(item=><View key={item.task_id} style={ui.card}>
        <Text style={ui.cardTitle}>{item.title}</Text><Text style={ui.muted}>{item.subject_name} · {item.correct}/{item.answered} câu đúng qua {item.attempts} lượt</Text>
        <PrimaryButton label="Ôn bài này" secondary onPress={()=>router.push({pathname:"/study/tasks/[id]",params:{id:item.task_id,section:"quiz"}})}/>
      </View>)}
    </StudyCard>:null}
    <View style={ui.grid}>
      <StudyCard style={{flexBasis:300,flexGrow:1,maxWidth:"100%",backgroundColor:colors.primarySoft}}><View style={ui.row}><View style={[ui.iconTile,{backgroundColor:colors.surface}]}><AppIcon name="cards" /></View><View style={{ flex: 1 }}><Text style={ui.cardTitle}>Luyện tập từ PDF</Text><Text style={ui.muted}>Tạo bộ câu hỏi và kiểm tra trước khi lưu.</Text></View></View><PrimaryButton label="Chọn PDF để tạo đề" onPress={() => setSelectingPdf(true)} /></StudyCard>
      <StudyCard style={{flexBasis:280,flexGrow:1,maxWidth:"100%"}}><Text style={ui.cardTitle}>Theo dõi ôn tập</Text>
        <PrimaryButton label="Thống kê kết quả theo môn học" secondary onPress={()=>router.push("/learning/statistics")}/>
        {cards.data?.enabled&&!cards.error?<PrimaryButton label="Mở thẻ ghi nhớ" secondary onPress={()=>router.push("/(tabs)/flashcards")}/>:null}
        <RemoteState loading={cards.loading&&!cards.data} error={cards.error} onRetry={() => void cards.reload()} />
        {!cards.loading&&!cards.error&&cards.data&&!cards.data.enabled?<DevelopmentNotice title="Thẻ ghi nhớ" />:null}
      </StudyCard>
    </View>
    <SectionHeading title="Bộ đề của bạn" />
    <View style={ui.row}>
      <Choice label="Tất cả bộ đề" active={kind==="all"} onPress={()=>setKind("all")}/>
      <Choice label="Theo tài liệu" active={kind==="pdf"} onPress={()=>setKind("pdf")}/>
      <Choice label="Theo bài học" active={kind==="lesson"} onPress={()=>setKind("lesson")}/>
    </View>
    <RemoteState loading={quizzes.loading} error={quizzes.error} onRetry={() => void quizzes.reload()} />
    {!quizzes.loading && !quizzes.error ? <>
      {!quizzes.data.length ? <EmptyState icon="cards" title="Chưa có bộ đề" message="Chọn một PDF đã xử lý để tạo bộ câu hỏi đầu tiên." /> : null}
      {quizzes.data.length>0&&!groups.size?<Text style={ui.muted}>Chưa có bộ đề trong mục đang chọn ở các kết quả đã tải.</Text>:null}
      <RemoteState loading={quizzes.data.length>0&&subjects.loading} error={subjects.error} onRetry={()=>void subjects.reload()}/>
      {[...groups].map(([subjectId, group]) => <View key={subjectId} style={{gap:10}}>
        {subjects.data?.names.get(subjectId) ? <SectionHeading title={subjects.data.names.get(subjectId)!}/> : null}
        <View style={ui.grid}>{group.map(quiz => <View key={quiz.id} style={[ui.card,{flexBasis:280,flexGrow:1,maxWidth:"100%"}]}>
          <Text style={ui.cardTitle}>{quiz.title}</Text><Text style={ui.caption}>{quiz.question_count} câu hỏi · {quiz.task_id?"Theo bài học":"Theo tài liệu"}</Text>
          <View style={ui.row}><PrimaryButton label="Làm bài" onPress={() => router.push({ pathname: "/learning/quiz/[id]", params: { id: quiz.id } })} />
            <PrimaryButton label="Luyện từng câu" secondary onPress={() => router.push({ pathname: "/learning/quiz/[id]", params: { id: quiz.id, mode: "practice" } })} />
            <PrimaryButton label="Lịch sử" secondary onPress={() => router.push({ pathname: "/learning/results/[id]", params: { id: quiz.id } })} />
            {quiz.task_id?<PrimaryButton label="Về bài học" secondary onPress={()=>router.push({pathname:"/study/tasks/[id]",params:{id:quiz.task_id!}})}/>:null}
          </View></View>)}</View>
      </View>)}
      {quizzes.hasMore ? <PrimaryButton label="Tải thêm bộ đề" secondary onPress={() => void quizzes.loadMore()} /> : null}
    </> : null}
    <SectionHeading title="Kết quả gần đây" />
    <RemoteState loading={results.loading} error={results.error} onRetry={() => void results.reload()} />
    {!results.loading && !results.error ? <>
      {!results.data.length ? <Text style={ui.muted}>Chưa có bài nộp. Kết quả sẽ xuất hiện sau khi bạn hoàn thành bài kiểm tra.</Text> : null}
      {results.data.map(result => <View key={result.id} style={ui.card}>
        <Pressable accessibilityRole="button" style={ui.sectionRow} onPress={() => router.push({ pathname: "/learning/result/[id]", params: { id: result.id } })}><View style={{ flex: 1 }}><Text style={ui.cardTitle}>{result.quiz_title}</Text><Text style={ui.caption}>{new Date(result.completed_at).toLocaleDateString("vi-VN")} · {result.score}/{result.total} câu đúng</Text></View><Text style={ui.eyebrow}>Xem kết quả →</Text></Pressable>
        {result.snapshot_available&&result.score<result.total?<PrimaryButton label="Ôn câu sai và bỏ trống" secondary onPress={()=>router.push({pathname:"/learning/result/[id]",params:{id:result.id,wrong:"1"}})}/>:null}
      </View>)}
      {results.hasMore ? <PrimaryButton label="Tải thêm kết quả" secondary onPress={() => void results.loadMore()} /> : null}
    </> : null}
    {!weak.length||assess.error?<View style={ui.card}>
      <SectionHeading title="Chủ đề cần ôn lại" />
      <RemoteState loading={assess.loading||plans.loading} error={assess.error??plans.error} onRetry={()=>void (plans.error?plans.reload():assess.reload())}/>
      {!assess.loading&&!plans.loading&&!assess.error&&!plans.error?<Text style={ui.muted}>{assess.data?.some(item=>item.level==="on_track")?"Các bài đủ dữ liệu đang đạt ngưỡng ôn tập.":"Chưa đủ dữ liệu để đánh giá chủ đề."}</Text>:null}
    </View>:null}
    {selectingPdf?<QuizSourcePicker onClose={()=>setSelectingPdf(false)} onChoose={document=>{
      setSelectingPdf(false);
      router.push({pathname:"/learning/create-quiz",params:{documentId:document.id}});
    }}/>:null}
  </StudyScreen>;
}
