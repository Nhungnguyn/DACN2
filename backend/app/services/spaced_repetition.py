"""A small deterministic scheduler; rules are product heuristics, not a diagnosis."""
from dataclasses import dataclass
from datetime import datetime, timedelta
from math import ceil

from app.schemas.flashcards import Rating

DAY = 1440
MAX_INTERVAL = 365 * DAY


@dataclass(frozen=True)
class Schedule:
    due_at: datetime
    interval_minutes: int
    repetitions: int
    lapses: int


def next_schedule(*, rating: Rating, interval_minutes: int, repetitions: int, lapses: int, now: datetime) -> Schedule:
    if now.tzinfo is None or now.utcoffset() is None:
        raise ValueError("Review time must be timezone aware")
    if min(interval_minutes, repetitions, lapses) < 0:
        raise ValueError("Invalid schedule state")
    if rating == "again":
        interval, repetitions, lapses = 10, 0, lapses + 1
    elif rating == "hard":
        interval = max(DAY, ceil(interval_minutes * 1.2))
        repetitions += 1
    elif rating == "good":
        interval = DAY if repetitions == 0 else max(3 * DAY, interval_minutes * 2)
        repetitions += 1
    elif rating == "easy":
        interval = max(4 * DAY, ceil(interval_minutes * 2.5))
        repetitions += 1
    else:
        raise ValueError("Unknown rating")
    interval = min(interval, MAX_INTERVAL)
    return Schedule(now + timedelta(minutes=interval), interval, repetitions, lapses)
