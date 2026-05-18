import httpx

from app.core.config import settings


async def get_ai_insights(queue_data: dict) -> str:
    """Generate natural language insights from current queue state."""

    prompt = f"""You are a queue management assistant. Analyze this real-time queue data and provide 3-4 brief, actionable insights for the admin.

Current State:
- Total waiting: {queue_data["total_waiting"]}
- Total served today: {queue_data["total_served_today"]}
- Avg wait time: {queue_data["avg_wait_time_minutes"]} min
- Avg service time: {queue_data["avg_service_time_minutes"]} min

Counters:
{queue_data["counters"]}

Queue by service type:
{queue_data["queue_by_service_type"]}

Be specific. Flag bottlenecks, suggest counter reallocation, warn about growing queues. Keep it under 150 words."""

    url = f"{settings.GEMINI_BASE_URL}/models/{settings.GEMINI_MODEL}:generateContent"

    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
    }

    params = {"key": settings.GEMINI_API_KEY}

    async with httpx.AsyncClient() as client:
        response = await client.post(url, json=payload, params=params, timeout=15.0)
        response.raise_for_status()
        data = response.json()

    try:
        return data["candidates"][0]["content"]["parts"][0]["text"]
    except (KeyError, IndexError):
        return "Unable to generate insights at this time."