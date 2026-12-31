"""
Workingtime endpoints: bookings, absences and weekly target.
All stored times are naive UTC with minute precision.
"""
from datetime import date, datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

import models
import schemas
from auth import get_current_user
from database import get_db

router = APIRouter(prefix="/api/worktime", tags=["workingtime"])


def to_minute(value: datetime) -> datetime:
    if value.tzinfo:
        value = value.astimezone(timezone.utc).replace(tzinfo=None)
    return value.replace(second=0, microsecond=0)


def now() -> datetime:
    return to_minute(datetime.now(timezone.utc))


def bookings_of(db: Session, user: models.User):
    return db.query(models.WorkBooking).filter(models.WorkBooking.user_id == user.id)


def running_booking(db: Session, user: models.User) -> Optional[models.WorkBooking]:
    return bookings_of(db, user).filter(models.WorkBooking.end.is_(None)).first()


def overlapping(db: Session, user: models.User, start: datetime, end: Optional[datetime]):
    """Bookings sharing time with [start, end); an open end is unbounded."""
    query = bookings_of(db, user).filter(
        or_(models.WorkBooking.end.is_(None), models.WorkBooking.end > start)
    )
    if end is not None:
        query = query.filter(models.WorkBooking.start < end)
    return query


def ensure_not_absent(db: Session, user: models.User, day: date):
    if db.query(models.Absence).filter_by(user_id=user.id, date=day).first():
        raise HTTPException(409, "This day is marked as absent")


def validate_times(db, user, start, end, booking_id=None):
    latest = now() + timedelta(minutes=1)  # tolerate small clock differences
    if start > latest or (end is not None and end > latest):
        raise HTTPException(400, "Bookings cannot be in the future")
    if end is not None and end <= start:
        raise HTTPException(400, "End must be after start")
    query = overlapping(db, user, start, end)
    if booking_id is not None:
        query = query.filter(models.WorkBooking.id != booking_id)
    if query.first():
        raise HTTPException(409, "Booking overlaps another booking")


def own_booking(db, user, booking_id) -> models.WorkBooking:
    booking = bookings_of(db, user).filter(models.WorkBooking.id == booking_id).first()
    if not booking:
        raise HTTPException(404, "Booking not found")
    return booking


def weekly_hours(db, user) -> float:
    settings = db.get(models.WorkSettings, user.id)
    return settings.weekly_hours if settings else 40


@router.get("", response_model=schemas.WorktimeResponse)
def get_worktime(
    start: datetime,
    end: datetime,
    first_day: date,
    last_day: date,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Bookings starting in [start, end), absences in the date range and the running booking."""
    bookings = bookings_of(db, user).filter(
        models.WorkBooking.start >= to_minute(start),
        models.WorkBooking.start < to_minute(end),
    ).order_by(models.WorkBooking.start).all()
    absences = db.query(models.Absence).filter(
        models.Absence.user_id == user.id,
        models.Absence.date.between(first_day, last_day),
    ).all()
    return {
        "weekly_hours": weekly_hours(db, user),
        "bookings": bookings,
        "absences": [absence.date for absence in absences],
        "running": running_booking(db, user),
    }


@router.post("/start", response_model=schemas.WorkBookingResponse, status_code=201)
def start_work(
    body: schemas.WorkDay,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ensure_not_absent(db, user, body.day)
    if running_booking(db, user):
        raise HTTPException(409, "A booking is already running")
    start = now()
    if overlapping(db, user, start, None).first():
        raise HTTPException(409, "Booking overlaps another booking")
    booking = models.WorkBooking(user_id=user.id, start=start)
    db.add(booking)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "A booking is already running")
    return booking


@router.post("/stop", status_code=204)
def stop_work(user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    booking = running_booking(db, user)
    if not booking:
        raise HTTPException(409, "No booking is running")
    end = now()
    if end <= booking.start:
        db.delete(booking)  # started and stopped within the same minute
    else:
        booking.end = end
    db.commit()
    return Response(status_code=204)


@router.post("/bookings", response_model=schemas.WorkBookingResponse, status_code=201)
def create_booking(
    body: schemas.WorkBookingCreate,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ensure_not_absent(db, user, body.day)
    start = to_minute(body.start)
    end = to_minute(body.end) if body.end else None
    validate_times(db, user, start, end)
    booking = models.WorkBooking(user_id=user.id, start=start, end=end)
    db.add(booking)
    db.commit()
    return booking


@router.put("/bookings/{booking_id}", response_model=schemas.WorkBookingResponse)
def update_booking(
    booking_id: int,
    body: schemas.WorkBookingUpdate,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    booking = own_booking(db, user, booking_id)
    ensure_not_absent(db, user, body.day)
    start = to_minute(body.start)
    end = to_minute(body.end) if body.end else None
    if end is None and booking.end is not None:
        raise HTTPException(400, "A finished booking needs an end time")
    validate_times(db, user, start, end, booking.id)
    booking.start, booking.end = start, end
    db.commit()
    return booking


@router.delete("/bookings/{booking_id}", status_code=204)
def delete_booking(
    booking_id: int,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    db.delete(own_booking(db, user, booking_id))
    db.commit()
    return Response(status_code=204)


@router.put("/absences/{day}", status_code=204)
def set_absence(
    day: date,
    body: schemas.AbsenceCreate,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if day.weekday() >= 5:
        raise HTTPException(400, "Only weekdays can be marked as absent")
    has_booking = bookings_of(db, user).filter(
        models.WorkBooking.start >= to_minute(body.day_start),
        models.WorkBooking.start < to_minute(body.day_end),
    ).first()
    if has_booking:
        raise HTTPException(409, "This day already has bookings")
    if not db.query(models.Absence).filter_by(user_id=user.id, date=day).first():
        db.add(models.Absence(user_id=user.id, date=day))
        db.commit()
    return Response(status_code=204)


@router.delete("/absences/{day}", status_code=204)
def delete_absence(
    day: date,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    db.query(models.Absence).filter_by(user_id=user.id, date=day).delete()
    db.commit()
    return Response(status_code=204)


@router.put("/settings", response_model=schemas.WorkSettings)
def update_work_settings(
    body: schemas.WorkSettings,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    db.merge(models.WorkSettings(user_id=user.id, weekly_hours=body.weekly_hours))
    db.commit()
    return body
