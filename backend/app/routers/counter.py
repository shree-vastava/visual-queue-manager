from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Counter, CounterStatus, Token, TokenStatus, ServingLog
from app.schemas import CounterCreate, CounterUpdate, CounterResponse, TokenResponse
from app.routers.queue import build_token_response

router = APIRouter()


# ──────────────── Create Counter ────────────────

@router.post("/{venue_id}", response_model=CounterResponse)
def create_counter(venue_id: str, data: CounterCreate, db: Session = Depends(get_db)):
    counter = Counter(
        venue_id=venue_id,
        number=data.number,
        service_type_id=data.service_type_id,
    )
    db.add(counter)
    db.commit()
    db.refresh(counter)

    return CounterResponse(
        id=counter.id,
        venue_id=counter.venue_id,
        number=counter.number,
        status=counter.status,
        service_type_id=counter.service_type_id,
        current_token_id=counter.current_token_id,
        current_token_number=None,
    )


# ──────────────── Update Counter Status ────────────────

@router.patch("/{counter_id}", response_model=CounterResponse)
def update_counter(counter_id: str, data: CounterUpdate, db: Session = Depends(get_db)):
    counter = db.query(Counter).filter(Counter.id == counter_id).first()
    if not counter:
        raise HTTPException(status_code=404, detail="Counter not found")

    if data.status is not None:
        counter.status = data.status
    if data.service_type_id is not None:
        counter.service_type_id = data.service_type_id

    db.commit()
    db.refresh(counter)

    current_token_number = None
    if counter.current_token_id:
        token = db.query(Token).filter(Token.id == counter.current_token_id).first()
        if token:
            current_token_number = token.token_number

    return CounterResponse(
        id=counter.id,
        venue_id=counter.venue_id,
        number=counter.number,
        status=counter.status,
        service_type_id=counter.service_type_id,
        current_token_id=counter.current_token_id,
        current_token_number=current_token_number,
    )


# ──────────────── Call Next Token ────────────────

@router.post("/{counter_id}/call-next", response_model=TokenResponse)
def call_next(counter_id: str, db: Session = Depends(get_db)):
    counter = db.query(Counter).filter(Counter.id == counter_id).first()
    if not counter:
        raise HTTPException(status_code=404, detail="Counter not found")

    if counter.status != CounterStatus.ACTIVE:
        raise HTTPException(status_code=400, detail="Counter is not active")

    # Find next waiting token for this counter's service type (or any if no type assigned)
    query = (
        db.query(Token)
        .filter(
            Token.venue_id == counter.venue_id,
            Token.status == TokenStatus.WAITING,
        )
        .order_by(Token.joined_at.asc())
    )

    if counter.service_type_id:
        query = query.filter(Token.service_type_id == counter.service_type_id)

    next_token = query.first()
    if not next_token:
        raise HTTPException(status_code=404, detail="No tokens waiting in queue")

    # Update token
    next_token.status = TokenStatus.CALLED
    next_token.called_at = datetime.utcnow()
    next_token.counter_id = counter.id

    # Update counter
    counter.current_token_id = next_token.id

    db.commit()
    db.refresh(next_token)

    return build_token_response(db, next_token)


# ──────────────── Start Serving ────────────────

@router.post("/{counter_id}/start-serving", response_model=TokenResponse)
def start_serving(counter_id: str, db: Session = Depends(get_db)):
    counter = db.query(Counter).filter(Counter.id == counter_id).first()
    if not counter:
        raise HTTPException(status_code=404, detail="Counter not found")

    if not counter.current_token_id:
        raise HTTPException(status_code=400, detail="No token at this counter")

    token = db.query(Token).filter(Token.id == counter.current_token_id).first()
    if not token or token.status != TokenStatus.CALLED:
        raise HTTPException(status_code=400, detail="Token is not in called state")

    token.status = TokenStatus.SERVING
    token.served_at = datetime.utcnow()

    db.commit()
    db.refresh(token)

    return build_token_response(db, token)


# ──────────────── Complete Service ────────────────

@router.post("/{counter_id}/complete", response_model=TokenResponse)
def complete_service(counter_id: str, db: Session = Depends(get_db)):
    counter = db.query(Counter).filter(Counter.id == counter_id).first()
    if not counter:
        raise HTTPException(status_code=404, detail="Counter not found")

    if not counter.current_token_id:
        raise HTTPException(status_code=400, detail="No token at this counter")

    token = db.query(Token).filter(Token.id == counter.current_token_id).first()
    if not token or token.status != TokenStatus.SERVING:
        raise HTTPException(status_code=400, detail="Token is not being served")

    now = datetime.utcnow()
    token.status = TokenStatus.COMPLETED
    token.completed_at = now

    # Log for analytics
    wait_duration = (token.served_at - token.joined_at).total_seconds() / 60
    service_duration = (now - token.served_at).total_seconds() / 60

    log = ServingLog(
        venue_id=token.venue_id,
        service_type_id=token.service_type_id,
        counter_id=counter.id,
        token_id=token.id,
        wait_duration_minutes=round(wait_duration, 2),
        service_duration_minutes=round(service_duration, 2),
    )
    db.add(log)

    # Free up counter
    counter.current_token_id = None

    db.commit()
    db.refresh(token)

    return build_token_response(db, token)


# ──────────────── Mark No-Show ────────────────

@router.post("/{counter_id}/no-show", response_model=TokenResponse)
def mark_no_show(counter_id: str, db: Session = Depends(get_db)):
    counter = db.query(Counter).filter(Counter.id == counter_id).first()
    if not counter:
        raise HTTPException(status_code=404, detail="Counter not found")

    if not counter.current_token_id:
        raise HTTPException(status_code=400, detail="No token at this counter")

    token = db.query(Token).filter(Token.id == counter.current_token_id).first()
    if not token:
        raise HTTPException(status_code=400, detail="Token not found")

    token.status = TokenStatus.NO_SHOW
    counter.current_token_id = None

    db.commit()
    db.refresh(token)

    return build_token_response(db, token)