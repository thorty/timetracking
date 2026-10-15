"""
Database configuration and session management
"""
import os
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker
from dotenv import load_dotenv

# Load environment variables
load_dotenv()

# Get database URL from environment
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./timetracking.db")

# Create SQLAlchemy engine
engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False}  # Needed for SQLite
)

# Create SessionLocal class
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

# Base class for models
Base = declarative_base()


def initialize_database(db_engine=engine):
    """Create tables and upgrade existing databases while preserving project order."""
    Base.metadata.create_all(bind=db_engine)
    with db_engine.begin() as connection:
        columns = {column["name"] for column in inspect(connection).get_columns("projects")}
        if "position" not in columns:
            connection.execute(text(
                "ALTER TABLE projects ADD COLUMN position INTEGER NOT NULL DEFAULT 0"
            ))
            connection.execute(text("UPDATE projects SET position = id"))


# Dependency for getting DB session
def get_db():
    """
    Dependency function to get database session.
    Yields a session and closes it after use.
    """
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
