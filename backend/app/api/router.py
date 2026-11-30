from fastapi import APIRouter

from app.api.auth import router as auth_router
from app.api.chat import router as chat_router
from app.api.health import router as health_router
from app.api.subjects import router as subjects_router
from app.api.documents import router as documents_router
from app.api.flashcards import router as flashcards_router
from app.api.study_plans import router as study_plans_router
from app.api.document_summary import router as document_summary_router
from app.api.quiz_learning import router as quiz_learning_router

router = APIRouter()
router.include_router(auth_router)
router.include_router(chat_router)
router.include_router(health_router)
router.include_router(subjects_router)
router.include_router(documents_router)
router.include_router(flashcards_router)
router.include_router(study_plans_router)
router.include_router(document_summary_router)
router.include_router(quiz_learning_router)
