"""
Initialize database with correct schema
"""
from database import initialize_database
import models

# Create all tables
initialize_database()
print("Database initialized successfully with all tables!")
