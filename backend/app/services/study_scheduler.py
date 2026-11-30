"""Pure, deterministic day allocator. Does not call a database or AI."""
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone
from uuid import UUID
from zoneinfo import ZoneInfo


@dataclass
class Candidate:
    key: str
    title: str
    activity: str
    minutes: int
    priority: int
    reason: str
    earliest: date
    document_id: UUID | None = None
    quiz_id: UUID | None = None
    question_id: UUID | None = None
    flashcard_id: UUID | None = None
    source_page: int | None = None


def local_today(now: datetime, zone: str) -> date:
    if now.tzinfo is None or now.utcoffset() is None:
        raise ValueError("Timezone-aware clock required")
    return now.astimezone(ZoneInfo(zone)).date()


def daily_capacity(now: datetime, zone: str, exam: date, daily_minutes: int, completed_today: int = 0):
    today = local_today(now,zone)
    days = (exam - today).days
    if not 1 <= days <= 180 or not 1 <= daily_minutes <= 480:
        raise ValueError("Exam must be 1–180 local days away; daily budget 1–480 minutes")
    midnight = datetime.combine(today + timedelta(days=1),time.min,ZoneInfo(zone)).astimezone(timezone.utc)
    remaining_today = max(0,int((midnight-now.astimezone(timezone.utc)).total_seconds()//60))
    return {today+timedelta(days=offset): min(daily_minutes,remaining_today+completed_today) if offset==0 else daily_minutes for offset in range(days)}


def allocate(candidates: list[Candidate], capacities: dict[date,int], occupied: dict[date,int]):
    remaining = {day:max(0,minutes-occupied.get(day,0)) for day,minutes in capacities.items()}
    assigned = []
    for candidate in sorted(candidates,key=lambda item:(-item.priority,item.earliest,item.key)):
        if not 1 <= candidate.minutes <= 25:
            raise ValueError("Task blocks must be 1–25 minutes")
        day = next((day for day in sorted(remaining) if day >= candidate.earliest and remaining[day]>=candidate.minutes),None)
        if day is not None:
            remaining[day] -= candidate.minutes
        assigned.append((candidate,day))
    return assigned
