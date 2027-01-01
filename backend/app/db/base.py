"""SQLAlchemy declarative base and cross-database column type helpers."""

from sqlalchemy import JSON, String
from sqlalchemy.dialects.postgresql import INET, JSONB
from sqlalchemy.orm import DeclarativeBase


class Base(DeclarativeBase):
    """Base class for all ORM models."""


# Portable JSONB/INET types that use native PostgreSQL types in prod and clean fallbacks in SQLite tests.
JSONBType = JSONB().with_variant(JSON(), "sqlite")
INETType = INET().with_variant(String(45), "sqlite")
