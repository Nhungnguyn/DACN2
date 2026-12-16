import { useCallback } from "react";
import { useLocalSearchParams } from "expo-router";
import { useAuth } from "../../../auth/AuthContext";
import { BackLink } from "../../../features/flashcards/components";
import { Heading, RemoteState, StudyScreen } from "../../../features/library/components/LibraryUI";
import { useRemote } from "../../../features/library/hooks/useRemote";
import CurriculumPanel from "../../../features/study/CurriculumPanel";
import { StudyGate } from "../../../features/study/components";
import { curriculumApi } from "../../../services/studyPlans";

export default function SavedCurriculumScreen() {
  return <StudyGate><Draft/></StudyGate>;
}

function Draft() {
  const {id} = useLocalSearchParams<{id:string}>();
  const {runAuthenticated} = useAuth();
  const draft = useRemote(useCallback(()=>runAuthenticated(token=>curriculumApi.draft(token,id)),[runAuthenticated,id]));
  return <StudyScreen>
    <BackLink/>
    <Heading title="Xem trước lộ trình theo chủ đề"/>
    <RemoteState loading={draft.loading} error={draft.error} onRetry={()=>void draft.reload()}/>
    {!draft.loading&&!draft.error&&draft.data?<CurriculumPanel key={draft.data.id} initialDraft={draft.data}/>:null}
  </StudyScreen>;
}
