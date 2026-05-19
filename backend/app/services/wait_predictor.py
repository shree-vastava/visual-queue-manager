from datetime import datetime

from sqlalchemy.orm import Session

from app.models import Token, TokenStatus, Counter, CounterStatus, ServingLog
from app.core.config import settings
from app.services.gemini_predictor import gemini_predict_wait_time


def predict_wait_time(db: Session, token: Token, position: int) -> float:
    """
    Predict wait time in minutes for a token based on:
    1. Historical service times for this service type
    2. Number of active counters serving this type
    3. Current position in queue
    4. Time-of-day weighting (peak hours are slower)
    """
    if position == 0:
        return 0.0

    avg_service_time = _get_avg_service_time(db, token)
    active_counters = _get_active_counter_count(db, token)

    if active_counters == 0:
        # No active counters — can't estimate, return a high placeholder
        return position * avg_service_time

    # Base estimate: position / parallel counters * avg time per person
    base_estimate = (position / active_counters) * avg_service_time

    # Time-of-day factor: peak hours (10-12, 14-16) are ~20% slower
    peak_factor = _get_peak_factor()

    # Queue momentum: if recent tokens are being served faster, adjust down
    momentum_factor = _get_momentum_factor(db, token)

    estimated = base_estimate * peak_factor * momentum_factor
    algo_result = round(max(estimated, 1.0), 1)

    # Try Gemini first, fall back to algorithmic
    gemini_result = gemini_predict_wait_time(db, token, position, algo_result)
    if gemini_result is not None:
        return gemini_result

    return algo_result


def _get_avg_service_time(db: Session, token: Token) -> float:
    """Get average service time from recent logs for this service type."""
    logs = (
        db.query(ServingLog)
        .filter(ServingLog.service_type_id == token.service_type_id)
        .order_by(ServingLog.completed_at.desc())
        .limit(20)
        .all()
    )

    if not logs:
        # Fall back to configured default for this service type
        return token.service_type.avg_service_time or settings.DEFAULT_SERVICE_TIME_MINUTES

    return sum(l.service_duration_minutes for l in logs) / len(logs)


def _get_active_counter_count(db: Session, token: Token) -> int:
    """Count active counters that can serve this service type."""
    query = db.query(Counter).filter(
        Counter.venue_id == token.venue_id,
        Counter.status == CounterStatus.ACTIVE,
    )

    # Counters assigned to this service type OR unassigned (general) counters
    counters = query.all()
    relevant = [
        c for c in counters
        if c.service_type_id is None or c.service_type_id == token.service_type_id
    ]

    return len(relevant)


def _get_peak_factor() -> float:
    """Adjust for time-of-day patterns."""
    hour = datetime.utcnow().hour

    # Peak hours: 10-12 and 14-16
    if hour in [10, 11, 14, 15]:
        return 1.2
    # Early morning / late afternoon: slightly faster
    if hour < 10 or hour > 16:
        return 0.85
    return 1.0


def _get_momentum_factor(db: Session, token: Token) -> float:
    """
    Compare last 5 service times to the overall average.
    If recent services are faster, factor < 1 (optimistic).
    If slower, factor > 1 (pessimistic).
    """
    recent_logs = (
        db.query(ServingLog)
        .filter(
            ServingLog.venue_id == token.venue_id,
            ServingLog.service_type_id == token.service_type_id,
        )
        .order_by(ServingLog.completed_at.desc())
        .limit(5)
        .all()
    )

    if len(recent_logs) < 3:
        return 1.0  # Not enough data

    older_logs = (
        db.query(ServingLog)
        .filter(
            ServingLog.venue_id == token.venue_id,
            ServingLog.service_type_id == token.service_type_id,
        )
        .order_by(ServingLog.completed_at.desc())
        .offset(5)
        .limit(20)
        .all()
    )

    if not older_logs:
        return 1.0

    recent_avg = sum(l.service_duration_minutes for l in recent_logs) / len(recent_logs)
    older_avg = sum(l.service_duration_minutes for l in older_logs) / len(older_logs)

    if older_avg == 0:
        return 1.0

    # Clamp between 0.7 and 1.4 to avoid wild swings
    factor = recent_avg / older_avg
    return max(0.7, min(1.4, factor))