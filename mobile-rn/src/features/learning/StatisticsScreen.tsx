import { useCallback, useState } from "react";
import { Pressable,StyleSheet,Text,View } from "react-native";
import { router,useLocalSearchParams } from "expo-router";
import { useAuth } from "../../auth/AuthContext";
import { PrimaryButton } from "../../components/PrimaryButton";
import { AppIcon } from "../../components/AppIcon";
import { reviewApi } from "../../services/review";
import { flashcardApi } from "../../services/flashcards";
import { studyApi } from "../../services/studyPlans";
import { colors } from "../../theme";
import { EmptyState,Progress,RemoteState,ScreenTopBar,SectionHeading,StudyCallout,StudyScreen,ui } from "../library/components/LibraryUI";
import { useRemote } from "../library/hooks/useRemote";
import { ratingLabels } from "../flashcards/reviewState";
import { listStudyPlans } from "../study/planSelection";
import { calendarRange, deviceTimezone, formatStudyDate, todayInZone } from "../study/dateMath";

export default function StatisticsScreen(){
  const {subjectId}=useLocalSearchParams<{subjectId?:string}>();
  const [period,setPeriod]=useState<"week"|"month"|"all">("all");
  return <StudyScreen reading branded={false}>
    <ScreenTopBar title="Tiến độ học tập"/>
    {!subjectId?<View style={styles.segments}>
      {([["week","Tuần này"],["month","Tháng này"],["all","Tất cả"]] as const).map(([key,label])=>
        <Pressable key={key} accessibilityRole="button" accessibilityState={{selected:period===key}}
          onPress={()=>setPeriod(key)} style={[styles.segment,period===key&&styles.segmentSelected]}>
          <Text style={[styles.segmentText,period===key&&styles.segmentTextSelected]}>{label}</Text>
        </Pressable>)}
    </View>:null}
    {period==="all"||subjectId?<AllTimeStats subjectId={subjectId}/>:<PeriodStats key={period} period={period}/>}
  </StudyScreen>;
}

function AllTimeStats({subjectId}:{subjectId?:string}){
  const {runAuthenticated}=useAuth();
  const state=useRemote(useCallback(()=>runAuthenticated(token=>reviewApi.statistics(token,subjectId)),[runAuthenticated,subjectId]));
  const plans=useRemote(useCallback(async()=>{
    const status=await runAuthenticated(token=>studyApi.status(token));
    if(!status.enabled)return null;
    const all=await listStudyPlans(runAuthenticated);
    return subjectId?all.filter(plan=>plan.subject_id===subjectId):all;
  },[runAuthenticated,subjectId]));
  const assessLessons=!!plans.data?.length&&!plans.error;
  const assessments=useRemote(useCallback(()=>assessLessons
    ? runAuthenticated(token=>studyApi.assessments(token,{subjectId})) : Promise.resolve([]),
  [assessLessons,runAuthenticated,subjectId]));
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
  const latestByCard=new Map((cardReviews.data??[]).slice().reverse().map(review=>[review.card_id,review.rating]));
  const remembered=[...latestByCard.values()].filter(rating=>rating==="good"||rating==="easy").length;
  const recent=results.data?.slice(0,5)??[];
  const recentMean=recent.length?recent.reduce((total,item)=>total+item.percentage,0)/recent.length/10:null;
  return <>
    <RemoteState loading={plans.loading} error={plans.error} onRetry={()=>void plans.reload()}/>
    {!plans.loading&&!plans.error?<View style={ui.card}>
      <SectionHeading title="Tổng tiến độ"/>
      {plans.data?.length?<><View style={styles.overview}>
        {total>0?<CompletionRing percent={100*completed/total}/>:null}
        <View style={styles.overviewText}>
          <View style={styles.metric}><View style={styles.metricIcon}><AppIcon name="book"/></View>
            <View style={styles.metricCopy}><Text style={ui.cardTitle}>{completed}/{total} bài</Text><Text style={ui.caption}>Đã hoàn thành</Text></View>
          </View>
          {!subjectId&&!results.error&&recentMean!==null?<View style={styles.metric}><View style={[styles.metricIcon,{backgroundColor:colors.violetSoft}]}><AppIcon name="stats" color={colors.violet}/></View>
            <View style={styles.metricCopy}><Text style={ui.cardTitle}>{recentMean.toLocaleString("vi-VN",{maximumFractionDigits:1})}/10</Text><Text style={ui.caption}>Điểm TB · {recent.length} lượt gần nhất</Text></View>
          </View>:null}
        </View>
      </View>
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
      {!results.loading&&!results.error&&recentMean!==null?<Text style={ui.muted}>Điểm trung bình {recent.length} lượt gần nhất · {recentMean.toLocaleString("vi-VN",{maximumFractionDigits:1})}/10</Text>:null}
      {!results.loading&&!results.error?recent.map(result=><View key={result.id} style={ui.card}>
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
          <Text style={ui.caption}>{remembered} thẻ được đánh giá Nhớ hoặc Dễ ở lượt mới nhất trong lịch sử vừa tải.</Text>
          <PrimaryButton label="Xem lịch sử thẻ ghi nhớ" secondary onPress={()=>router.push("/flashcards/history")}/>
        </>:<Text style={ui.muted}>Chưa có lượt đánh giá thẻ ghi nhớ.</Text>}
      </View>:null}
    </>:null}
    <SectionHeading title="Đánh giá theo chủ đề bài học"/>
    <RemoteState loading={(plans.loading&&!plans.data)||assessments.loading} error={plans.error??assessments.error}
      onRetry={()=>void (plans.error?plans.reload():assessments.reload())}/>
    {!plans.loading&&!plans.error&&!assessments.loading&&!assessments.error?<View style={ui.card}>
      <Text style={ui.caption}>Mỗi bài cần ít nhất 2 lượt làm và 5 câu đã trả lời. Dưới 70% đúng thì nên ôn lại.</Text>
      {assessments.data?.some(item=>item.level!=="insufficient")?assessments.data.map(item=><View key={item.task_id} style={styles.topic}>
        <Text style={ui.cardTitle}>{item.title}</Text>
        <Text style={ui.caption}>{item.subject_name} · {item.attempts} lượt · {item.correct}/{item.answered} câu đúng</Text>
        <Text style={item.level==="review"?ui.error:ui.muted}>{item.level==="review"?"Nên ôn lại":item.level==="on_track"?"Đạt ngưỡng ôn tập":"Chưa đủ dữ liệu để đánh giá"}</Text>
        {item.level!=="insufficient"?<Progress label={`Tỷ lệ trả lời đúng · ${item.title}`}
          value={100*item.correct/item.answered} color={item.level==="review"?colors.warningAccent:colors.primary}/>:null}
        {item.level==="review"?<PrimaryButton label="Ôn bài này" secondary onPress={()=>router.push({
          pathname:"/study/tasks/[id]",params:{id:item.task_id,section:"quiz"},
        })}/>:null}
      </View>):<Text style={ui.muted}>Chưa đủ dữ liệu để đánh giá</Text>}
    </View>:null}
    {reviewGroups[0]?<StudyCallout icon="sparkles" title="Gợi ý tiếp theo"
      message={`Ôn lại ${reviewGroups[0].document_title}${reviewGroups[0].source_page?` · trang ${reviewGroups[0].source_page}`:""}.`}/>:null}
    <SectionHeading title="Ôn tập theo trang tài liệu"/>
    <RemoteState loading={weaknesses.loading} error={weaknesses.error} onRetry={()=>void weaknesses.reload()}/>
    {!weaknesses.loading&&!weaknesses.error?<View style={ui.card}>
      {reviewGroups.length?reviewGroups.slice(0,5).map(group=><Text key={`${group.document_id}:${group.source_page}`} style={ui.muted}>
        {group.document_title}{group.source_page? ` · trang ${group.source_page}`:""} · {group.correct}/{group.answered} câu đúng
      </Text>):<Text style={ui.muted}>{weaknesses.data?.groups.some(group=>group.sufficient_data)?"Chưa có phần nào đạt ngưỡng cần ôn lại.":"Chưa đủ dữ liệu để xác định phần cần ôn lại theo tài liệu."}</Text>}
      {weaknesses.data?<PrimaryButton label="Xem chi tiết phần cần ôn" secondary onPress={()=>router.push({pathname:"/flashcards/weaknesses",params:subjectId?{subjectId}:{}})}/>:null}
    </View>:null}
  </>;
}

async function recentRows<T>(load:(offset:number)=>Promise<T[]>,timestamp:(row:T)=>string,since:number){
  const rows:T[]=[];
  for(let offset=0;;offset+=50){
    const page=await load(offset);
    const current=page.filter(row=>new Date(timestamp(row)).getTime()>=since);
    rows.push(...current);
    if(page.length<50||current.length<page.length)return rows;
  }
}

function PeriodStats({period}:{period:"week"|"month"}){
  const {runAuthenticated}=useAuth();
  const zone=deviceTimezone();
  const today=todayInZone(zone)??new Date().toISOString().slice(0,10);
  const {start,end}=calendarRange(today,period);
  const stats=useRemote(useCallback(async()=>{
    const [year,month,day]=start.split("-").map(Number);
    const since=new Date(year,month-1,day).getTime();
    const schedule=(async()=>{
      const status=await runAuthenticated(token=>studyApi.status(token));
      if(!status.enabled)return [];
      const plans=await listStudyPlans(runAuthenticated);
      const days=[];
      for(const plan of plans){
        days.push(...await runAuthenticated(token=>studyApi.calendar(token,plan.id,start,end)));
      }
      return days;
    })();
    const quiz=recentRows(offset=>runAuthenticated(token=>reviewApi.results(token,offset)),row=>row.completed_at,since);
    const cards=(async()=>{
      const status=await runAuthenticated(token=>flashcardApi.status(token));
      if(!status.enabled)return null;
      return recentRows(offset=>runAuthenticated(token=>flashcardApi.history(token,offset)),row=>row.reviewed_at,since);
    })();
    const [days,results,reviews]=await Promise.all([schedule,quiz,cards]);
    const latest=new Map((reviews??[]).slice().reverse().map(item=>[item.card_id,item.rating]));
    const byQuiz = new Map<string, { title: string; correct: number; total: number }>();
    for (const result of results) {
      const group = byQuiz.get(result.quiz_id) ?? { title: result.quiz_title, correct: 0, total: 0 };
      group.correct += result.score;
      group.total += result.total;
      byQuiz.set(result.quiz_id, group);
    }
    const quizScores = [...byQuiz].filter(([, group]) => group.total > 0)
      .map(([id, group]) => ({ id, title: group.title, percent: Math.round(100 * group.correct / group.total) }))
      .sort((left, right) => left.percent - right.percent);
    return {
      planned:days.reduce((total,item)=>total+item.tasks,0),
      completed:days.reduce((total,item)=>total+item.completed,0),
      attempts:results.length,
      average:results.length?results.reduce((sum,item)=>sum+item.percentage,0)/results.length/10:null,
      quizScores,
      reviewed:latest.size,
      remembered:[...latest.values()].filter(rating=>rating==="good"||rating==="easy").length,
      flashcardsEnabled:reviews!==null,
    };
  },[end,runAuthenticated,start]));
  const data=stats.data;
  const nextQuiz = data?.quizScores[0];
  return <>
    <Text style={ui.caption}>{formatStudyDate(start)} – {formatStudyDate(end)}</Text>
    <RemoteState loading={stats.loading} error={stats.error} onRetry={()=>void stats.reload()}/>
    {data&&!stats.loading&&!stats.error?<>
      <View style={ui.card}>
        <SectionHeading title="Tổng tiến độ"/>
        {data.planned>0?<View style={styles.overview}>
          <CompletionRing percent={100*data.completed/data.planned}/>
          <View style={styles.overviewText}>
            <View style={styles.metric}><View style={styles.metricIcon}><AppIcon name="check"/></View>
              <View style={styles.metricCopy}><Text style={ui.cardTitle}>{data.completed}/{data.planned}</Text><Text style={ui.caption}>Bài học đã hoàn thành</Text></View>
            </View>
            {data.average!==null?<View style={styles.metric}><View style={[styles.metricIcon,{backgroundColor:colors.violetSoft}]}><AppIcon name="stats" color={colors.violet}/></View>
              <View style={styles.metricCopy}>
                <Text style={ui.cardTitle}>{data.average.toLocaleString("vi-VN",{maximumFractionDigits:1})}/10</Text>
                <Text style={ui.caption}>Điểm Quiz trung bình</Text><Text style={ui.caption}>{data.attempts} lượt làm</Text>
              </View>
            </View>:null}
          </View>
        </View>:<Text style={ui.muted}>Chưa có bài được xếp lịch trong kỳ này.</Text>}
      </View>
      {!data.planned||data.average===null?<View style={ui.card}>
        <SectionHeading title="Điểm Quiz trung bình"/>
        <Text style={data.average!==null?ui.sectionTitle:ui.muted}>{data.average!==null
          ?`${data.average.toLocaleString("vi-VN",{maximumFractionDigits:1})}/10 · ${data.attempts} lượt`
          :"Chưa có bài Quiz đã nộp trong kỳ này."}</Text>
      </View>:null}
      {data.quizScores.length?<View style={ui.card}>
        <SectionHeading title="Kết quả theo bài kiểm tra"/>
        {data.quizScores.map(item=><View key={item.id} style={styles.quizScore}>
          <View style={ui.sectionRow}><Text style={ui.cardTitle}>{item.title}</Text><Text style={ui.caption}>{item.percent}% đúng</Text></View>
          <Progress label={`Tỷ lệ trả lời đúng · ${item.title}`} value={item.percent}
            color={item.percent<50?colors.danger:item.percent<70?colors.warningAccent:colors.primary}/>
        </View>)}
      </View>:null}
      {nextQuiz&&nextQuiz.percent<70?<View style={styles.nextQuiz}>
        <StudyCallout icon="sparkles" title="Gợi ý tiếp theo" message={`Ôn lại ${nextQuiz.title} · ${nextQuiz.percent}% câu đúng trong kỳ này.`}/>
        <PrimaryButton label="Luyện lại bài kiểm tra" secondary onPress={()=>router.push({pathname:"/learning/quiz/[id]",params:{id:nextQuiz.id,mode:"practice"}})}/>
      </View>:null}
      <View style={ui.card}>
        <SectionHeading title="Ghi nhớ Flashcard"/>
        <Text style={ui.muted}>{data.flashcardsEnabled
          ?data.reviewed?`${data.remembered}/${data.reviewed} thẻ được đánh giá Nhớ hoặc Dễ ở lượt mới nhất trong kỳ này.`:"Chưa ôn thẻ trong kỳ này."
          :"Tính năng thẻ ghi nhớ hiện chưa được bật."}</Text>
      </View>
    </>:null}
  </>;
}

const ringSize=108;
const halfRing=ringSize/2;

function CompletionRing({percent}:{percent:number}){
  const value=Math.max(0,Math.min(100,percent));
  return <View accessibilityRole="progressbar" accessibilityLabel="Tỷ lệ hoàn thành lộ trình"
    accessibilityValue={{min:0,max:100,now:Math.round(value)}} style={styles.ring}>
    {([false,true] as const).map(second=>{
      const degrees=(second?Math.max(0,value-50):Math.min(value,50))*3.6;
      return <View key={String(second)} style={[styles.ringClip,{left:second?0:halfRing}]}>
        <View style={[styles.ringRotor,{left:second?0:-halfRing,transform:[{rotate:`${degrees}deg`}]}]}>
          <View style={[styles.ringFill,{left:second?halfRing:0}]}/>
        </View>
      </View>;
    })}
    <View style={styles.ringCenter}><Text style={styles.ringValue}>{Math.round(value)}%</Text><Text style={ui.caption}>Hoàn thành</Text></View>
  </View>;
}

const styles=StyleSheet.create({
  segments:{flexDirection:"row",backgroundColor:"#E9EEF6",padding:4,borderRadius:15,gap:4},
  segment:{flex:1,minHeight:44,borderRadius:12,alignItems:"center",justifyContent:"center",paddingHorizontal:3},
  segmentSelected:{backgroundColor:colors.primary},
  segmentText:{color:colors.text,fontSize:13,lineHeight:19,fontWeight:"600",textAlign:"center"},
  segmentTextSelected:{color:colors.surface},
  quizScore:{gap:6},
  nextQuiz:{gap:8},
  overview:{flexDirection:"row",alignItems:"center",gap:14,paddingVertical:4},
  overviewText:{flex:1,minWidth:0,gap:8},
  metric:{flexDirection:"row",gap:7,alignItems:"center"},
  metricCopy:{flex:1,minWidth:0},
  metricIcon:{width:33,height:33,borderRadius:11,backgroundColor:colors.primarySoft,alignItems:"center",justifyContent:"center"},
  ring:{width:ringSize,height:ringSize,borderRadius:halfRing,backgroundColor:colors.accent,overflow:"hidden",alignItems:"center",justifyContent:"center"},
  ringClip:{position:"absolute",top:0,width:halfRing,height:ringSize,overflow:"hidden"},
  ringRotor:{position:"absolute",top:0,width:ringSize,height:ringSize},
  ringFill:{position:"absolute",top:0,width:halfRing,height:ringSize,backgroundColor:colors.primary},
  ringCenter:{width:ringSize-16,height:ringSize-16,borderRadius:halfRing,backgroundColor:colors.surface,alignItems:"center",justifyContent:"center"},
  ringValue:{color:colors.text,fontSize:24,lineHeight:29,fontWeight:"800"},
  topic:{gap:6,borderTopWidth:1,borderColor:colors.border,paddingTop:12},
});
