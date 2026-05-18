from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Venue, ServiceType, Counter, CounterStatus, Token, TokenStatus, ServingLog
from app.schemas import (
    VenueCreate, VenueResponse, ServiceTypeCreate, ServiceTypeResponse,
    CounterResponse, DashboardStats, ServingLogResponse,
)
from app.services.ai_insights import get_ai_insights

router = APIRouter()


# ──────────────── Venue CRUD ────────────────

@router.post("/venues", response_model=VenueResponse)
def create_venue(data: VenueCreate, db: Session = Depends(get_db)):
    venue = Venue(name=data.name, address=data.address)
    db.add(venue)
    db.commit()
    db.refresh(venue)

    return VenueResponse(
        id=venue.id,
        name=venue.name,
        address=venue.address,
        created_at=venue.created_at,
    )


@router.get("/venues", response_model=list[VenueResponse])
def list_venues(db: Session = Depends(get_db)):
    venues = db.query(Venue).all()
    results = []
    for v in venues:
        waiting = db.query(Token).filter(
            Token.venue_id == v.id,
            Token.status == TokenStatus.WAITING,
        ).count()
        active = db.query(Counter).filter(
            Counter.venue_id == v.id,
            Counter.status == CounterStatus.ACTIVE,
        ).count()
        results.append(VenueResponse(
            id=v.id,
            name=v.name,
            address=v.address,
            created_at=v.created_at,
            active_counters=active,
            waiting_count=waiting,
        ))
    return results


# ──────────────── Service Type CRUD ────────────────

@router.post("/venues/{venue_id}/service-types", response_model=ServiceTypeResponse)
def create_service_type(venue_id: str, data: ServiceTypeCreate, db: Session = Depends(get_db)):
    venue = db.query(Venue).filter(Venue.id == venue_id).first()
    if not venue:
        raise HTTPException(status_code=404, detail="Venue not found")

    service_type = ServiceType(
        venue_id=venue_id,
        name=data.name,
        avg_service_time=data.avg_service_time,
    )
    db.add(service_type)
    db.commit()
    db.refresh(service_type)

    return ServiceTypeResponse(
        id=service_type.id,
        venue_id=service_type.venue_id,
        name=service_type.name,
        avg_service_time=service_type.avg_service_time,
    )


@router.get("/venues/{venue_id}/service-types", response_model=list[ServiceTypeResponse])
def list_service_types(venue_id: str, db: Session = Depends(get_db)):
    service_types = db.query(ServiceType).filter(ServiceType.venue_id == venue_id).all()
    results = []
    for st in service_types:
        waiting = db.query(Token).filter(
            Token.service_type_id == st.id,
            Token.status == TokenStatus.WAITING,
        ).count()
        results.append(ServiceTypeResponse(
            id=st.id,
            venue_id=st.venue_id,
            name=st.name,
            avg_service_time=st.avg_service_time,
            waiting_count=waiting,
        ))
    return results


# ──────────────── Dashboard ────────────────

@router.get("/venues/{venue_id}/dashboard", response_model=DashboardStats)
def get_dashboard(venue_id: str, db: Session = Depends(get_db)):
    venue = db.query(Venue).filter(Venue.id == venue_id).first()
    if not venue:
        raise HTTPException(status_code=404, detail="Venue not found")

    today_start = datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0)

    # Today's stats from serving logs
    today_logs = (
        db.query(ServingLog)
        .filter(
            ServingLog.venue_id == venue_id,
            ServingLog.completed_at >= today_start,
        )
        .all()
    )

    total_served = len(today_logs)
    avg_wait = 0.0
    avg_service = 0.0
    if today_logs:
        avg_wait = round(sum(l.wait_duration_minutes for l in today_logs) / total_served, 2)
        avg_service = round(sum(l.service_duration_minutes for l in today_logs) / total_served, 2)

    # Current waiting
    total_waiting = db.query(Token).filter(
        Token.venue_id == venue_id,
        Token.status == TokenStatus.WAITING,
    ).count()

    # Counters
    counters = db.query(Counter).filter(Counter.venue_id == venue_id).all()
    counter_responses = []
    for c in counters:
        current_token_number = None
        if c.current_token_id:
            token = db.query(Token).filter(Token.id == c.current_token_id).first()
            if token:
                current_token_number = token.token_number
        counter_responses.append(CounterResponse(
            id=c.id,
            venue_id=c.venue_id,
            number=c.number,
            status=c.status,
            service_type_id=c.service_type_id,
            current_token_id=c.current_token_id,
            current_token_number=current_token_number,
        ))

    # Queue by service type
    service_types = db.query(ServiceType).filter(ServiceType.venue_id == venue_id).all()
    st_responses = []
    for st in service_types:
        waiting = db.query(Token).filter(
            Token.service_type_id == st.id,
            Token.status == TokenStatus.WAITING,
        ).count()
        st_responses.append(ServiceTypeResponse(
            id=st.id,
            venue_id=st.venue_id,
            name=st.name,
            avg_service_time=st.avg_service_time,
            waiting_count=waiting,
        ))

    return DashboardStats(
        total_served_today=total_served,
        total_waiting=total_waiting,
        avg_wait_time_minutes=avg_wait,
        avg_service_time_minutes=avg_service,
        counters=counter_responses,
        queue_by_service_type=st_responses,
    )


# ──────────────── Serving Logs (History) ────────────────

@router.get("/venues/{venue_id}/logs", response_model=list[ServingLogResponse])
def get_serving_logs(venue_id: str, limit: int = 50, db: Session = Depends(get_db)):
    logs = (
        db.query(ServingLog)
        .filter(ServingLog.venue_id == venue_id)
        .order_by(ServingLog.completed_at.desc())
        .limit(limit)
        .all()
    )
    return logs


# ──────────────── Reset Queue (End of Day) ────────────────

@router.post("/venues/{venue_id}/reset")
def reset_queue(venue_id: str, db: Session = Depends(get_db)):
    """Cancel all waiting/called tokens and deactivate counters. Serving logs are preserved."""
    db.query(Token).filter(
        Token.venue_id == venue_id,
        Token.status.in_([TokenStatus.WAITING, TokenStatus.CALLED]),
    ).update({"status": TokenStatus.CANCELLED}, synchronize_session="fetch")

    db.query(Counter).filter(
        Counter.venue_id == venue_id,
    ).update({"status": CounterStatus.INACTIVE, "current_token_id": None}, synchronize_session="fetch")

    db.commit()

    return {"message": "Queue reset successfully"}

@router.get("/venues/{venue_id}/insights")
async def get_insights(venue_id: str, db: Session = Depends(get_db)):
    # Reuse dashboard data
    dashboard = get_dashboard(venue_id, db)

    queue_data = {
        "total_waiting": dashboard.total_waiting,
        "total_served_today": dashboard.total_served_today,
        "avg_wait_time_minutes": dashboard.avg_wait_time_minutes,
        "avg_service_time_minutes": dashboard.avg_service_time_minutes,
        "counters": [
            f"Counter {c.number}: {c.status.value}, serving: {c.current_token_number or 'none'}"
            for c in dashboard.counters
        ],
        "queue_by_service_type": [
            f"{st.name}: {st.waiting_count} waiting, avg {st.avg_service_time} min/person"
            for st in dashboard.queue_by_service_type
        ],
    }

    insights = await get_ai_insights(queue_data)
    return {"insights": insights}


@router.delete("/reset-all")
def reset_all_data(db: Session = Depends(get_db)):
    """Hard delete all data. Development only."""
    db.query(ServingLog).delete()
    db.query(Token).delete()
    db.query(Counter).delete()
    db.query(ServiceType).delete()
    db.query(Venue).delete()
    db.commit()
    return {"message": "All data deleted"}