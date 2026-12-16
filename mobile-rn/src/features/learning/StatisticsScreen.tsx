import { useCallback } from "react";
import { Text,View } from "react-native";
import { router,useLocalSearchParams } from "expo-router";
import { useAuth } from "../../auth/AuthContext";
import { PrimaryButton } from "../../components/PrimaryButton";
import { reviewApi } from "../../services/review";
import { flashcardApi } from "../../services/flashcards";
import { studyApi, type Plan } from "../../services/studyPlans";
import { colors } from "../../theme";
import { BackLink } from "../flashcards/components";
import { EmptyState,Heading,Progress,RemoteState,SectionHeading,StudyScreen,ui } from "../library/components/LibraryUI";
import { useRemote } from "../library/hooks/useRemote";
import { ratingLabels } from "../flashcards/reviewState";

export default function StatisticsScreen(){
  const {subjectId}=useLocalSearchParams<{subjectId?:string}>();
  const {runAuthenticated}=useAuth();
  const state=useRemote(useCallback(()=>runAuthenticated(token=>reviewApi.statistics(token,subjectId)),[runAuthenticated,subjectId]));
  const plans=useRemote(useCallback(async()=>{
    const status=await runAuthenticated(token=>studyApi.status(token));
    if(!status.enabled)return null;
    const all:Plan[]=[];
    for(let offset=0;;offset+=50){
      const page=await runAuthenticated(token=>studyApi.plans(token,offset));
      all.push(...page.filter(plan=>!subjectId||plan.subject_id===subjectId));
      if(page.length<50)return all;
    }
  },[runAuthenticated,subjectId]));
  const results=useRemote(useCallback(()=>runAuthenticated(token=>reviewApi.results(token)),[runAuthenticated]));
  const weaknesses=useRemote(useCallback(async()=>{
    const status=await runAuthenticated(token=>flashcardApi.status(token));
    return status.enabled?runAuthenticated(token=>flashcardApi.weaknesses(token,subjectId)):null;
  },[runAuthenticated,subjectId]));
  const cardReviews=useRemote(useCallback(async()=>{
    if(subjectId)return null;
    const status=await runAuthenticated(token=>flashcardApi.status(token));
    return status.enabled?runAuthenticated(token=>flashcardApi.history(token)):null;
  },[runAuthenticated,subjectId]));
  const completed=plans.data?.reduce((sum,plan)=>sum+plan.completed_tasks,0)??0;
  const total=plans.data?.reduce((sum,plan)=>sum+plan.total_tasks,0)??0;
  const reviewGroups=weaknesses.data?.groups.filter(group=>group.sufficient_data&&group.needs_review)??[];
  return <StudyScreen><BackLink/><Heading title="Tiến độ học tập" subtitle="Lộ trình, kết quả bài kiểm tra và lịch sử học của bạn."/>
    <SectionHeading title="Lộ trình"/>
    <RemoteState loading={plans.loading} error={plans.error} onRetry={()=>void plans.reload()}/>
    {!plans.loading&&!plans.error?<View style={[ui.card,{backgroundColor:colors.primarySoft}]}>
      {plans.data?.length?<><Text style={ui.sectionTitle}>{completed}/{total} bài đã hoàn thành</Text>
        <Progress label="Tiến độ tất cả lộ trình" value={total?100*completed/total:0}/>
        {plans.data.map(plan=><View key={plan.id} style={{gap:6}}>
          <Text style={ui.cardTitle}>{plan.title} · {plan.progress_percent}%</Text>
          <Progress label={plan.title} value={plan.progress_percent}/>
        </View>)}</>:<Text style={ui.muted}>{plans.data===null?"Tính năng lộ trình hiện chưa được bật.":"Chưa có lộ trình để theo dõi."}</Text>}
      <PrimaryButton label="Mở lộ trình của tôi" secondary onPress={()=>router.push("/(tabs)/study")}/>
    </View>:null}
    <SectionHeading title="Kết quả bài kiểm tra"/>
    <RemoteState loading={state.loading} error={state.error} onRetry={()=>void state.reload()}/>
    {!state.loading&&!state.error&&state.data?<>{!state.data.attempt_count?<EmptyState icon="cards" title="Chưa có dữ liệu đánh giá" message="Hoàn thành một bài kiểm tra để xem số câu đúng, sai và tỷ lệ đúng." action="Đến Ôn tập" onPress={()=>router.push("/(tabs)/review")}/>:<>
      <View style={ui.card}><Text style={ui.cardTitle}>{state.data.attempt_count} lượt làm bài</Text>{state.data.accuracy_percentage!==null?<><Text style={ui.title}>{state.data.accuracy_percentage}% đúng</Text><Progress label="Tỷ lệ trả lời đúng" value={state.data.accuracy_percentage}/></>:null}<Text style={ui.muted}>{state.data.total_correct}/{state.data.total_questions} câu đúng · {state.data.total_incorrect} câu sai hoặc bỏ trống</Text></View>
      <View style={ui.grid}>{state.data.subjects.map(subject=><View key={subject.subject_id} style={[ui.card,{flexBasis:280,flexGrow:1,maxWidth:"100%"}]}><Text style={ui.sectionTitle}>{subject.subject_name}</Text><Text style={ui.muted}>{subject.attempt_count} lượt · {subject.total_correct}/{subject.total_questions} đúng · {subject.accuracy_percentage}%</Text><Progress label={`Tỷ lệ trả lời đúng môn ${subject.subject_name}`} value={subject.accuracy_percentage}/><Text style={ui.caption}>Luyện gần nhất {new Date(subject.last_practiced_at).toLocaleString("vi-VN")}</Text><PrimaryButton label="Mở môn học để ôn lại" secondary onPress={()=>router.push({pathname:"/subjects/[id]",params:{id:subject.subject_id}})}/></View>)}</View>
    </>}</>:null}
    {!subjectId?<><SectionHeading title="Bài làm gần đây" action="Xem ôn tập" onPress={()=>router.push("/(tabs)/review")}/>
      <RemoteState loading={results.loading} error={results.error} empty={!results.data?.length?"Chưa có bài kiểm tra đã nộp.":undefined} onRetry={()=>void results.reload()}/>
      {!results.loading&&!results.error?results.data?.slice(0,5).map(result=><View key={result.id} style={ui.card}>
        <Text style={ui.cardTitle}>{result.quiz_title}</Text>
        <Text style={ui.caption}>{new Date(result.completed_at).toLocaleDateString("vi-VN")} · {result.score}/{result.total} câu đúng</Text>
        <PrimaryButton label="Xem bài làm" secondary onPress={()=>router.push({pathname:"/learning/result/[id]",params:{id:result.id}})}/>
      </View>):null}</>:null}
    {!subjectId?<><SectionHeading title="Mức ghi nhớ tự đánh giá"/>
      <RemoteState loading={cardReviews.loading} error={cardReviews.error} onRetry={()=>void cardReviews.reload()}/>
      {!cardReviews.loading&&!cardReviews.error?<View style={ui.card}>
        {cardReviews.data?.length?<><Text style={ui.cardTitle}>{cardReviews.data.length} lượt ôn gần đây</Text>
          <View style={ui.row}>{(Object.keys(ratingLabels) as (keyof typeof ratingLabels)[]).map(rating=><Text key={rating} style={ui.muted}>
            {ratingLabels[rating]} · {cardReviews.data!.filter(review=>review.rating===rating).length}
          </Text>)}</View>
          <PrimaryButton label="Xem lịch sử thẻ ghi nhớ" secondary onPress={()=>router.push("/flashcards/history")}/>
        </>:<Text style={ui.muted}>Chưa có lượt đánh giá thẻ ghi nhớ.</Text>}
      </View>:null}
    </>:null}
    <SectionHeading title="Đánh giá kiến thức từ bài kiểm tra"/>
    <RemoteState loading={weaknesses.loading} error={weaknesses.error} onRetry={()=>void weaknesses.reload()}/>
    {!weaknesses.loading&&!weaknesses.error?<View style={ui.card}>
      {reviewGroups.length?reviewGroups.slice(0,5).map(group=><Text key={`${group.document_id}:${group.source_page}`} style={ui.muted}>
        {group.document_title}{group.source_page? ` · trang ${group.source_page}`:""} · {group.correct}/{group.answered} câu đúng
      </Text>):<Text style={ui.muted}>{weaknesses.data?.groups.some(group=>group.sufficient_data)?"Chưa có phần nào đạt ngưỡng cần ôn lại.":"Chưa đủ dữ liệu để xác định phần cần ôn lại theo tài liệu."}</Text>}
      {weaknesses.data?<PrimaryButton label="Xem chi tiết phần cần ôn" secondary onPress={()=>router.push({pathname:"/flashcards/weaknesses",params:subjectId?{subjectId}:{}})}/>:null}
    </View>:null}
  </StudyScreen>;
}
