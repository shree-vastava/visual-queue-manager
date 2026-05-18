import uuid
from datetime import datetime

from sqlalchemy import String, Integer, Float, Boolean, ForeignKey, DateTime, Enum
from sqlalchemy.orm import Mapped, mapped_column, relationship
import enum

from app.database import Base


class TokenStatus(str, enum.Enum):
    WAITING = "waiting"
    CALLED = "called"
    SERVING = "serving"
    COMPLETED = "completed"
    NO_SHOW = "no_show"
    CANCELLED = "cancelled"


class CounterStatus(str, enum.Enum):
    ACTIVE = "active"
    INACTIVE = "inactive"
    BREAK = "break"


def generate_uuid() -> str:
    return str(uuid.uuid4())


class Venue(Base):
    __tablename__ = "venues"

    id: Mapped[str] = mapped_column(String, primary_key=True, default=generate_uuid)
    name: Mapped[str] = mapped_column(String, nullable=False)
    address: Mapped[str] = mapped_column(String, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    counters: Mapped[list["Counter"]] = relationship(back_populates="venue", cascade="all, delete-orphan")
    service_types: Mapped[list["ServiceType"]] = relationship(back_populates="venue", cascade="all, delete-orphan")
    tokens: Mapped[list["Token"]] = relationship(back_populates="venue", cascade="all, delete-orphan")


class ServiceType(Base):
    __tablename__ = "service_types"

    id: Mapped[str] = mapped_column(String, primary_key=True, default=generate_uuid)
    venue_id: Mapped[str] = mapped_column(ForeignKey("venues.id"), nullable=False)
    name: Mapped[str] = mapped_column(String, nullable=False)  # e.g. "New Account", "Complaint"
    avg_service_time: Mapped[float] = mapped_column(Float, default=5.0)  # minutes, updated by predictor

    venue: Mapped["Venue"] = relationship(back_populates="service_types")
    counters: Mapped[list["Counter"]] = relationship(back_populates="service_type")
    tokens: Mapped[list["Token"]] = relationship(back_populates="service_type")


class Counter(Base):
    __tablename__ = "counters"

    id: Mapped[str] = mapped_column(String, primary_key=True, default=generate_uuid)
    venue_id: Mapped[str] = mapped_column(ForeignKey("venues.id"), nullable=False)
    service_type_id: Mapped[str] = mapped_column(ForeignKey("service_types.id"), nullable=True)
    number: Mapped[int] = mapped_column(Integer, nullable=False)  # Counter 1, 2, 3...
    status: Mapped[CounterStatus] = mapped_column(Enum(CounterStatus), default=CounterStatus.INACTIVE)
    current_token_id: Mapped[str] = mapped_column(String, nullable=True)

    venue: Mapped["Venue"] = relationship(back_populates="counters")
    service_type: Mapped["ServiceType"] = relationship(back_populates="counters")


class Token(Base):
    __tablename__ = "tokens"

    id: Mapped[str] = mapped_column(String, primary_key=True, default=generate_uuid)
    venue_id: Mapped[str] = mapped_column(ForeignKey("venues.id"), nullable=False)
    service_type_id: Mapped[str] = mapped_column(ForeignKey("service_types.id"), nullable=False)
    token_number: Mapped[str] = mapped_column(String, nullable=False)  # e.g. "A001", "B015"
    status: Mapped[TokenStatus] = mapped_column(Enum(TokenStatus), default=TokenStatus.WAITING)
    phone_number: Mapped[str] = mapped_column(String, nullable=True)  # for notifications
    counter_id: Mapped[str] = mapped_column(String, nullable=True)  # assigned counter

    joined_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    called_at: Mapped[datetime] = mapped_column(DateTime, nullable=True)
    served_at: Mapped[datetime] = mapped_column(DateTime, nullable=True)
    completed_at: Mapped[datetime] = mapped_column(DateTime, nullable=True)

    venue: Mapped["Venue"] = relationship(back_populates="tokens")
    service_type: Mapped["ServiceType"] = relationship(back_populates="tokens")


class ServingLog(Base):
    __tablename__ = "serving_logs"

    id: Mapped[str] = mapped_column(String, primary_key=True, default=generate_uuid)
    venue_id: Mapped[str] = mapped_column(ForeignKey("venues.id"), nullable=False)
    service_type_id: Mapped[str] = mapped_column(ForeignKey("service_types.id"), nullable=False)
    counter_id: Mapped[str] = mapped_column(ForeignKey("counters.id"), nullable=False)
    token_id: Mapped[str] = mapped_column(ForeignKey("tokens.id"), nullable=False)

    wait_duration_minutes: Mapped[float] = mapped_column(Float, nullable=False)
    service_duration_minutes: Mapped[float] = mapped_column(Float, nullable=False)
    completed_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)