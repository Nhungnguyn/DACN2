from typing import Annotated
from uuid import UUID

from fastapi import APIRouter,Depends,HTTPException
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user,get_db
from app.models.study import User
from app.schemas.document_learning import PageRange,SummaryResponse,SummaryAdvance
from app.services import document_summary as service

router=APIRouter(tags=["document summaries"])
Owner=Annotated[User,Depends(get_current_user)]
Database=Annotated[Session,Depends(get_db)]


def storage_call(operation):
    try:return operation()
    except OSError:
        raise HTTPException(503,"Không thể đọc/ghi bản tóm tắt trên backend. Tải lại trạng thái trước khi thử lại batch AI.") from None


@router.post("/documents/{document_id}/summaries",response_model=SummaryResponse,status_code=201)
def start(document_id:UUID,payload:PageRange,user:Owner,db:Database):
    return storage_call(lambda:service.start_summary(db,user.id,document_id,payload))


@router.get("/documents/{document_id}/summaries",response_model=list[SummaryResponse])
def list_summaries(document_id:UUID,user:Owner,db:Database):
    return storage_call(lambda:service.list_summaries(db,user.id,document_id))


@router.get("/summaries/{identifier}",response_model=SummaryResponse)
def get(identifier:UUID,user:Owner,db:Database):
    return storage_call(lambda:service.response(service.load(db,user.id,identifier)[1]))


@router.post("/summaries/{identifier}/advance",response_model=SummaryResponse)
def advance(identifier:UUID,user:Owner,db:Database,payload:SummaryAdvance|None=None):
    return storage_call(lambda:service.advance_summary(db,user.id,identifier,
        payload.expected_successful_calls if payload else None))
