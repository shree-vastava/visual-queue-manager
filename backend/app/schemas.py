from datetime import datetime
from pydantic import BaseModel

from app.models import TokenStatus, CounterStatus


# ──────────────── Venue ────────────────

class VenueCreate(BaseModel):
    name: str
    address: str | None = None


class VenueResponse(BaseModel):
    id: str
    name: str
    address: str | None
    created_at: datetime
    active_counters: int = 0
    waiting_count: int = 0

    model_config = {"from_attributes": True}


# ──────────────── Service Type ────────────────

class ServiceTypeCreate(BaseModel):
    name: str
    avg_service_time: float = 5.0


class ServiceTypeResponse(BaseModel):
    id: str
    venue_id: str
    name: str
    avg_service_time: float
    waiting_count: int = 0

    model_config = {"from_attributes": True}


# ──────────────── Counter ────────────────

class CounterCreate(BaseModel):
    number: int
    service_type_id: str | None = None


class CounterUpdate(BaseModel):
    status: CounterStatus | None = None
    service_type_id: str | None = None


class CounterResponse(BaseModel):
    id: str
    venue_id: str
    number: int
    status: CounterStatus
    service_type_id: str | None
    current_token_id: str | None
    current_token_number: str | None = None

    model_config = {"from_attributes": True}


# ──────────────── Token ────────────────

class TokenCreate(BaseModel):
    service_type_id: str
    phone_number: str | None = None


class TokenResponse(BaseModel):
    id: str
    venue_id: str
    service_type_id: str
    service_type_name: str = ""
    token_number: str
    status: TokenStatus
    counter_number: int | None = None
    counter_id: str | None
    position_in_queue: int = 0
    estimated_wait_minutes: float = 0.0

    joined_at: datetime
    called_at: datetime | None
    served_at: datetime | None
    completed_at: datetime | None

    model_config = {"from_attributes": True}


# ──────────────── Queue Status (Visitor View) ────────────────

class QueueStatus(BaseModel):
    venue: VenueResponse
    service_types: list[ServiceTypeResponse]
    counters: list[CounterResponse]
    your_token: TokenResponse | None = None


# ──────────────── Admin Dashboard ────────────────

class DashboardStats(BaseModel):
    total_served_today: int = 0
    total_waiting: int = 0
    avg_wait_time_minutes: float = 0.0
    avg_service_time_minutes: float = 0.0
    counters: list[CounterResponse] = []
    queue_by_service_type: list[ServiceTypeResponse] = []


# ──────────────── Serving Log ────────────────

class ServingLogResponse(BaseModel):
    id: str
    service_type_id: str
    counter_id: str
    token_id: str
    wait_duration_minutes: float
    service_duration_minutes: float
    completed_at: datetime

    model_config = {"from_attributes": True}