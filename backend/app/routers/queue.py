from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Token, TokenStatus, Venue, ServiceType, Counter, CounterStatus
from app.schemas import TokenCreate, TokenResponse, QueueStatus, VenueResponse, ServiceTypeResponse, CounterResponse
from app.services.wait_predictor import predict_wait_time

router = APIRouter()


def get_next_token_number(db: Session, venue_id: str, service_type: ServiceType) -> str:
    """Generate next token number like A001, B002 based on service type."""
    prefix = service_type.name[0].upper()
    today_start = datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0)

    count = (
        db.query(Token)
        .filter(
            Token.venue_id == venue_id,
            Token.service_type_id == service_type.id,
            Token.joined_at >= today_start,
        )
        .count()
    )
    return f"{prefix}{(count + 1):03d}"


def get_position_in_queue(db: Session, token: Token) -> int:
    """How many people are ahead of this token."""
    return (
        db.query(Token)
        .filter(
            Token.venue_id == token.venue_id,
            Token.status == TokenStatus.WAITING,
            Token.joined_at < token.joined_at,
        )
        .count()
    )


def build_token_response(db: Session, token: Token) -> TokenResponse:
    position = get_position_in_queue(db, token)
    estimated_wait = predict_wait_time(db, token, position)

    counter_number = None
    if token.counter_id:
        counter = db.query(Counter).filter(Counter.id == token.counter_id).first()
        if counter:
            counter_number = counter.number

    return TokenResponse(
        id=token.id,
        venue_id=token.venue_id,
        service_type_id=token.service_type_id,
        service_type_name=token.service_type.name,
        token_number=token.token_number,
        status=token.status,
        counter_id=token.counter_id,
        counter_number=counter_number,
        position_in_queue=position,
        estimated_wait_minutes=estimated_wait,
        joined_at=token.joined_at,
        called_at=token.called_at,
        served_at=token.served_at,
        completed_at=token.completed_at,
    )


# ──────────────── Join Queue ────────────────

@router.post("/{venue_id}/join", response_model=TokenResponse)
def join_queue(venue_id: str, data: TokenCreate, db: Session = Depends(get_db)):
    venue = db.query(Venue).filter(Venue.id == venue_id).first()
    if not venue:
        raise HTTPException(status_code=404, detail="Venue not found")

    service_type = db.query(ServiceType).filter(ServiceType.id == data.service_type_id).first()
    if not service_type:
        raise HTTPException(status_code=404, detail="Service type not found")

    token_number = get_next_token_number(db, venue_id, service_type)

    token = Token(
        venue_id=venue_id,
        service_type_id=data.service_type_id,
        token_number=token_number,
        phone_number=data.phone_number,
    )
    db.add(token)
    db.commit()
    db.refresh(token)

    return build_token_response(db, token)


# ──────────────── Check Token Status ────────────────

@router.get("/token/{token_id}", response_model=TokenResponse)
def get_token_status(token_id: str, db: Session = Depends(get_db)):
    token = db.query(Token).filter(Token.id == token_id).first()
    if not token:
        raise HTTPException(status_code=404, detail="Token not found")

    return build_token_response(db, token)


# ──────────────── Cancel Token ────────────────

@router.patch("/token/{token_id}/cancel", response_model=TokenResponse)
def cancel_token(token_id: str, db: Session = Depends(get_db)):
    token = db.query(Token).filter(Token.id == token_id).first()
    if not token:
        raise HTTPException(status_code=404, detail="Token not found")

    if token.status not in [TokenStatus.WAITING, TokenStatus.CALLED]:
        raise HTTPException(status_code=400, detail="Token cannot be cancelled")

    token.status = TokenStatus.CANCELLED
    db.commit()
    db.refresh(token)

    return build_token_response(db, token)


# ──────────────── Live Queue Status (Visitor View) ────────────────

@router.get("/{venue_id}/status", response_model=QueueStatus)
def get_queue_status(venue_id: str, token_id: str | None = None, db: Session = Depends(get_db)):
    venue = db.query(Venue).filter(Venue.id == venue_id).first()
    if not venue:
        raise HTTPException(status_code=404, detail="Venue not found")

    waiting_count = db.query(Token).filter(
        Token.venue_id == venue_id,
        Token.status == TokenStatus.WAITING,
    ).count()

    active_counters = db.query(Counter).filter(
        Counter.venue_id == venue_id,
        Counter.status == CounterStatus.ACTIVE,
    ).count()

    # Service types with waiting counts
    service_types = db.query(ServiceType).filter(ServiceType.venue_id == venue_id).all()
    service_type_responses = []
    for st in service_types:
        st_waiting = db.query(Token).filter(
            Token.service_type_id == st.id,
            Token.status == TokenStatus.WAITING,
        ).count()
        service_type_responses.append(ServiceTypeResponse(
            id=st.id,
            venue_id=st.venue_id,
            name=st.name,
            avg_service_time=st.avg_service_time,
            waiting_count=st_waiting,
        ))

    # Counters with current token info
    counters = db.query(Counter).filter(Counter.venue_id == venue_id).all()
    counter_responses = []
    for c in counters:
        current_token_number = None
        if c.current_token_id:
            current_token = db.query(Token).filter(Token.id == c.current_token_id).first()
            if current_token:
                current_token_number = current_token.token_number

        counter_responses.append(CounterResponse(
            id=c.id,
            venue_id=c.venue_id,
            number=c.number,
            status=c.status,
            service_type_id=c.service_type_id,
            current_token_id=c.current_token_id,
            current_token_number=current_token_number,
        ))

    # Caller's token
    your_token = None
    if token_id:
        token = db.query(Token).filter(Token.id == token_id).first()
        if token:
            your_token = build_token_response(db, token)

    return QueueStatus(
        venue=VenueResponse(
            id=venue.id,
            name=venue.name,
            address=venue.address,
            created_at=venue.created_at,
            active_counters=active_counters,
            waiting_count=waiting_count,
        ),
        service_types=service_type_responses,
        counters=counter_responses,
        your_token=your_token,
    )