import json
import time
import hashlib
import logging
import httpx

from datetime import datetime
from sqlalchemy.orm import Session

from app.models import Token, TokenStatus, Counter, CounterStatus, ServingLog, ServiceType
from app.core.config import settings

logger = logging.getLogger(__name__)


# ──────────────── In-memory prediction cache ────────────────

_prediction_cache: dict[str, tuple[float, float]] = {}  # key -> (estimate, timestamp)


def _cache_key(service_type_id: str, position: int, counter_state: str) -> str:
    if position == 0:
        bucket = "0"
    elif position <= 2:
        bucket = "1-2"
    elif position <= 5:
        bucket = "3-5"
    elif position <= 10:
        bucket = "6-10"
    else:
        bucket = "11+"

    state_hash = hashlib.md5(counter_state.encode()).hexdigest()[:8]
    return f"{service_type_id}:{bucket}:{state_hash}"


def _get_cached(key: str) -> float | None:
    if key in _prediction_cache:
        estimate, cached_at = _prediction_cache[key]
        if time.time() - cached_at < settings.GEMINI_PREDICTION_CACHE_TTL:
            return estimate
        del _prediction_cache[key]
    return None


def _set_cache(key: str, estimate: float):
    _prediction_cache[key] = (estimate, time.time())
    if len(_prediction_cache) > 500:
        cutoff = time.time() - settings.GEMINI_PREDICTION_CACHE_TTL
        expired = [k for k, (_, t) in _prediction_cache.items() if t < cutoff]
        for k in expired:
            del _prediction_cache[k]


# ──────────────── Context builder ────────────────

def _build_context(db: Session, token: Token, position: int) -> dict:
    """Package full queue context for the LLM prompt."""

    counters = db.query(Counter).filter(
        Counter.venue_id == token.venue_id,
        Counter.status == CounterStatus.ACTIVE,
    ).all()

    counter_states = []
    for c in counters:
        state = f"Counter {c.number}: "
        if c.current_token_id:
            current = db.query(Token).filter(Token.id == c.current_token_id).first()
            if current and current.served_at:
                mins_serving = (datetime.utcnow() - current.served_at).total_seconds() / 60
                state += f"serving for {round(mins_serving, 1)} min"
            elif current:
                state += "called, waiting for patient"
            else:
                state += "idle"
        else:
            state += "idle"

        stype = "any"
        if c.service_type_id and c.service_type:
            stype = c.service_type.name
        state += f" (assigned: {stype})"
        counter_states.append(state)

    recent_logs = (
        db.query(ServingLog)
        .filter(ServingLog.service_type_id == token.service_type_id)
        .order_by(ServingLog.completed_at.desc())
        .limit(20)
        .all()
    )

    log_entries = []
    for log in recent_logs:
        log_entries.append({
            "wait_min": round(log.wait_duration_minutes, 1),
            "service_min": round(log.service_duration_minutes, 1),
            "completed": log.completed_at.strftime("%H:%M"),
        })

    service_types = db.query(ServiceType).filter(
        ServiceType.venue_id == token.venue_id
    ).all()

    queue_depth = {}
    for st in service_types:
        waiting = db.query(Token).filter(
            Token.service_type_id == st.id,
            Token.status == TokenStatus.WAITING,
        ).count()
        queue_depth[st.name] = waiting

    now = datetime.utcnow()

    return {
        "position": position,
        "service_type": token.service_type.name,
        "active_counters": len(counters),
        "counter_states": counter_states,
        "recent_logs": log_entries,
        "queue_depth": queue_depth,
        "time_of_day": now.strftime("%H:%M"),
        "day_of_week": now.strftime("%A"),
    }


# ──────────────── Gemini API call ────────────────

def _call_gemini(context: dict) -> float | None:
    """Call Gemini for wait time prediction. Returns minutes or None on failure."""

    prompt = f"""You are a hospital queue wait-time predictor. Given the current queue state, estimate how many minutes this patient will wait.

Patient position in queue: {context["position"]}
Service type: {context["service_type"]}
Active counters: {context["active_counters"]}

Counter states:
{chr(10).join(context["counter_states"])}

Recent service logs (newest first):
{json.dumps(context["recent_logs"][:10], indent=2) if context["recent_logs"] else "No history yet"}

Queue depth across departments:
{json.dumps(context["queue_depth"], indent=2)}

Current time: {context["time_of_day"]} ({context["day_of_week"]})

Respond ONLY with a JSON object, no markdown, no backticks:
{{"estimated_minutes": <number>, "confidence": "low"|"medium"|"high", "reasoning": "<one short sentence>"}}"""

    url = f"{settings.GEMINI_BASE_URL}/models/{settings.GEMINI_MODEL}:generateContent"
    payload = {"contents": [{"parts": [{"text": prompt}]}]}
    params = {"key": settings.GEMINI_API_KEY}

    try:
        response = httpx.post(
            url, json=payload, params=params,
            timeout=settings.GEMINI_PREDICTION_TIMEOUT,
        )

        if response.status_code == 429:
            logger.warning("Gemini prediction rate-limited")
            return None

        response.raise_for_status()
        data = response.json()

        text = data["candidates"][0]["content"]["parts"][0]["text"]
        text = text.strip().removeprefix("```json").removesuffix("```").strip()
        parsed = json.loads(text)
        estimate = float(parsed["estimated_minutes"])

        if estimate <= 0:
            logger.warning(f"Gemini returned non-positive estimate: {estimate}")
            return None

        logger.info(
            f"Gemini prediction: {estimate} min "
            f"(confidence: {parsed.get('confidence', '?')}, "
            f"reasoning: {parsed.get('reasoning', '?')})"
        )
        return round(estimate, 1)

    except Exception as e:
        logger.warning(f"Gemini prediction failed: {e}")
        return None


# ──────────────── Public function ────────────────

def gemini_predict_wait_time(db: Session, token: Token, position: int, algo_estimate: float) -> float | None:
    """
    Try Gemini-based prediction with caching.
    Returns the estimate in minutes, or None if Gemini can't help
    (caller should use algorithmic fallback).

    algo_estimate is passed in for sanity-checking the LLM response.
    """
    if not settings.GEMINI_PREDICTION_ENABLED or not settings.GEMINI_API_KEY:
        return None

    # Build counter state for cache key
    counters = db.query(Counter).filter(
        Counter.venue_id == token.venue_id,
        Counter.status == CounterStatus.ACTIVE,
    ).all()
    counter_state = "|".join(
        f"{c.number}:{c.current_token_id or 'idle'}" for c in counters
    )

    key = _cache_key(token.service_type_id, position, counter_state)

    # Check cache
    cached = _get_cached(key)
    if cached is not None:
        return cached

    # Build context and call Gemini
    context = _build_context(db, token, position)
    result = _call_gemini(context)

    if result is None:
        return None

    # Sanity check: reject if wildly off from algorithmic estimate
    if algo_estimate > 0 and result > 3 * algo_estimate:
        logger.warning(
            f"Gemini estimate rejected: {result} min vs algo {algo_estimate} min"
        )
        return None

    _set_cache(key, result)
    return result