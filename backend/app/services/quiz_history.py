"""Read historical grading from snapshots; fall back explicitly for legacy rows."""
from types import SimpleNamespace
from pydantic import ValidationError

from app.schemas.document_learning import ResultQuestion

SNAPSHOT_KEY="_studyai_quiz_v1"


def historical_entries(result,current_questions):
    answers=result.answers if isinstance(result.answers,dict) else {}
    snapshot=answers.get(SNAPSHOT_KEY)
    if isinstance(snapshot,dict) and snapshot.get("schema")==1 and isinstance(snapshot.get("questions"),list):
        try:
            rows=[ResultQuestion.model_validate(item) for item in snapshot["questions"]]
            if len({row.id for row in rows})!=len(rows):raise ValueError()
            return [(str(row.id),row.selected_index,SimpleNamespace(**row.model_dump()),row.is_correct) for row in rows]
        except (ValidationError,ValueError):
            # A corrupt claimed snapshot must not be reinterpreted using changed answers.
            return []
    entries=[]
    for key,selected in answers.items():
        if key==SNAPSHOT_KEY:continue
        question=current_questions.get(str(key))
        valid=question is not None and not isinstance(selected,bool) and isinstance(selected,int) and 0<=selected<len(question.options)
        entries.append((str(key),selected,question,(selected==question.correct_index) if valid else None))
    return entries
