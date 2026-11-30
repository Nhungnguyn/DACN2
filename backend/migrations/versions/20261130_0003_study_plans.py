"""Proposed study plans, tasks and progress history; not applied by the agent.

Revision ID: 20261130_0003
Revises: 20261130_0002
"""
from alembic import op

revision = "20261130_0003"
down_revision = "20261130_0002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
CREATE TABLE study_plans (
	id UUID NOT NULL, 
	user_id UUID NOT NULL, 
	subject_id UUID NOT NULL, 
	title VARCHAR(160) NOT NULL, 
	exam_date DATE NOT NULL, 
	timezone VARCHAR(64) NOT NULL, 
	daily_minutes INTEGER NOT NULL, 
	document_ids JSONB NOT NULL, 
	version INTEGER DEFAULT '0' NOT NULL, 
	generation INTEGER DEFAULT '1' NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_study_plans_owner UNIQUE (id, user_id), 
	CONSTRAINT fk_study_plans_subject_owner FOREIGN KEY(subject_id, user_id) REFERENCES subjects (id, user_id) ON DELETE RESTRICT, 
	CONSTRAINT ck_study_plans_limits CHECK (daily_minutes BETWEEN 1 AND 480 AND version >= 0 AND generation > 0), 
	CONSTRAINT ck_study_plans_title CHECK (length(trim(title)) BETWEEN 1 AND 160), 
	CONSTRAINT ck_study_plans_documents CHECK (jsonb_typeof(document_ids) = 'array'), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
)
""")
    op.execute("""
CREATE INDEX ix_study_plans_user_exam ON study_plans (user_id, exam_date)
""")
    op.execute("""
CREATE TABLE study_tasks (
	id UUID NOT NULL, 
	user_id UUID NOT NULL, 
	plan_id UUID NOT NULL, 
	generation INTEGER NOT NULL, 
	resource_key VARCHAR(100) NOT NULL, 
	title VARCHAR(500) NOT NULL, 
	activity VARCHAR(16) NOT NULL, 
	duration_minutes INTEGER NOT NULL, 
	scheduled_for DATE, 
	status VARCHAR(16) DEFAULT 'not_started' NOT NULL, 
	actual_minutes INTEGER, 
	document_id UUID, 
	quiz_id UUID, 
	question_id UUID, 
	flashcard_id UUID, 
	source_page INTEGER, 
	priority INTEGER NOT NULL, 
	reason TEXT NOT NULL, 
	version INTEGER DEFAULT '0' NOT NULL, 
	is_active BOOLEAN DEFAULT 'true' NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_study_tasks_owner UNIQUE (id, user_id), 
	CONSTRAINT uq_study_tasks_generation_key UNIQUE (plan_id, generation, resource_key), 
	CONSTRAINT fk_study_tasks_plan_owner FOREIGN KEY(plan_id, user_id) REFERENCES study_plans (id, user_id) ON DELETE CASCADE, 
	CONSTRAINT fk_study_tasks_document_owner FOREIGN KEY(document_id, user_id) REFERENCES documents (id, user_id) ON DELETE RESTRICT, 
	CONSTRAINT fk_study_tasks_quiz_owner FOREIGN KEY(quiz_id, user_id) REFERENCES quizzes (id, user_id) ON DELETE RESTRICT, 
	CONSTRAINT fk_study_tasks_card_owner FOREIGN KEY(flashcard_id, user_id) REFERENCES flashcards (id, user_id) ON DELETE RESTRICT, 
	CONSTRAINT ck_study_tasks_activity CHECK (activity IN ('read_pdf','quiz','flashcard','review_wrong')), 
	CONSTRAINT ck_study_tasks_status CHECK (status IN ('not_started','in_progress','completed','missed')), 
	CONSTRAINT ck_study_tasks_limits CHECK (duration_minutes BETWEEN 1 AND 25 AND version >= 0 AND generation > 0), 
	CONSTRAINT ck_study_tasks_actual CHECK (actual_minutes IS NULL OR actual_minutes BETWEEN 0 AND 1440), 
	CONSTRAINT ck_study_tasks_page CHECK (source_page IS NULL OR (source_page > 0 AND document_id IS NOT NULL)), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(question_id) REFERENCES quiz_questions (id) ON DELETE RESTRICT
)
""")
    op.execute("""
CREATE INDEX ix_study_tasks_plan_active ON study_tasks (plan_id, is_active)
""")
    op.execute("""
CREATE INDEX ix_study_tasks_user_date ON study_tasks (user_id, scheduled_for)
""")
    op.execute("""
CREATE TABLE study_sessions (
	id UUID NOT NULL, 
	user_id UUID NOT NULL, 
	task_id UUID NOT NULL, 
	request_id VARCHAR(80) NOT NULL, 
	task_version INTEGER NOT NULL, 
	from_status VARCHAR(16) NOT NULL, 
	to_status VARCHAR(16) NOT NULL, 
	previous_date DATE, 
	new_date DATE, 
	reported_minutes INTEGER, 
	reason VARCHAR(1000) NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT fk_study_sessions_task_owner FOREIGN KEY(task_id, user_id) REFERENCES study_tasks (id, user_id) ON DELETE CASCADE, 
	CONSTRAINT uq_study_sessions_request UNIQUE (user_id, request_id), 
	CONSTRAINT ck_study_sessions_minutes CHECK (reported_minutes IS NULL OR reported_minutes BETWEEN 0 AND 1440), 
	CONSTRAINT ck_study_sessions_status CHECK (from_status IN ('not_started','in_progress','completed','missed') AND to_status IN ('not_started','in_progress','completed','missed')), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
)
""")
    op.execute("""
CREATE INDEX ix_study_sessions_user_time ON study_sessions (user_id, created_at)
""")


def downgrade() -> None:
    raise RuntimeError("Destructive downgrade is disabled; keep study history and disable the feature instead.")
