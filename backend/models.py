"""
SQLAlchemy models for the timetracking application
"""
from datetime import datetime
from sqlalchemy import Column, Integer, String, DateTime, ForeignKey, Date, Float, Index, UniqueConstraint, text
from sqlalchemy.orm import relationship
from database import Base
import bcrypt


class User(Base):
    """User model - represents an authenticated user"""
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    username = Column(String, unique=True, index=True, nullable=False)
    hashed_password = Column(String, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    # Relationships
    projects = relationship("Project", back_populates="user", cascade="all, delete-orphan")
    time_entries = relationship("TimeEntry", back_populates="user", cascade="all, delete-orphan")
    settings = relationship("PomodoroSettings", back_populates="user", uselist=False, cascade="all, delete-orphan")

    def verify_password(self, password: str) -> bool:
        """Verify password against hashed password"""
        return bcrypt.checkpw(password.encode('utf-8'), self.hashed_password.encode('utf-8'))

    @staticmethod
    def hash_password(password: str) -> str:
        """Hash a password using bcrypt"""
        return bcrypt.hashpw(password.encode('utf-8'), bcrypt.gensalt()).decode('utf-8')


class Project(Base):
    """Project model - represents a work project"""
    __tablename__ = "projects"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    name = Column(String, nullable=False)
    color = Column(String, nullable=False)
    position = Column(Integer, nullable=False, default=0, server_default="0")
    is_completed = Column(Integer, default=0)  # SQLite: 0=False, 1=True
    created_at = Column(DateTime, default=datetime.utcnow)

    # Relationships
    user = relationship("User", back_populates="projects")
    todos = relationship("Todo", back_populates="project", cascade="all, delete-orphan")
    time_entries = relationship("TimeEntry", back_populates="project", cascade="all, delete-orphan")


class Todo(Base):
    """Todo model - represents a task within a project"""
    __tablename__ = "todos"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    title = Column(String, nullable=False)
    status = Column(String, default="todo")  # todo | in-progress | done
    created_at = Column(DateTime, default=datetime.utcnow)

    # Relationships
    project = relationship("Project", back_populates="todos")
    time_entries = relationship("TimeEntry", back_populates="todo", cascade="all, delete-orphan")


class TimeEntry(Base):
    """TimeEntry model - tracks time spent on a todo"""
    __tablename__ = "time_entries"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    todo_id = Column(Integer, ForeignKey("todos.id", ondelete="CASCADE"), nullable=False)
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    duration = Column(Integer, nullable=False)  # Duration in seconds
    timestamp = Column(DateTime, default=datetime.utcnow)

    # Relationships
    user = relationship("User", back_populates="time_entries")
    todo = relationship("Todo", back_populates="time_entries")
    project = relationship("Project", back_populates="time_entries")


class PomodoroSettings(Base):
    """PomodoroSettings model - user-specific timer configuration"""
    __tablename__ = "pomodoro_settings"

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, unique=True)
    focus_duration = Column(Integer, default=25)  # Minutes
    break_duration = Column(Integer, default=5)   # Minutes

    # Relationships
    user = relationship("User", back_populates="settings")


class WorkBooking(Base):
    """A workingtime block. Times are naive UTC; end is NULL while it is running."""
    __tablename__ = "work_bookings"

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    start = Column(DateTime, nullable=False)
    end = Column(DateTime, nullable=True)

    __table_args__ = (
        Index("ux_work_bookings_running", "user_id", unique=True, sqlite_where=text("end IS NULL")),
    )


class Absence(Base):
    """A full weekday that is credited as worked (local calendar date of the user)."""
    __tablename__ = "absences"

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    date = Column(Date, nullable=False)

    __table_args__ = (UniqueConstraint("user_id", "date"),)


class WorkSettings(Base):
    """User-specific workingtime configuration"""
    __tablename__ = "work_settings"

    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    weekly_hours = Column(Float, nullable=False, default=40)
