"""Async database session and Redis connection providers with local-dev fallbacks."""

import logging
from collections.abc import AsyncGenerator

from redis.asyncio import Redis, from_url
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import get_settings

logger = logging.getLogger("phishguard.db")
settings = get_settings()

_is_sqlite = settings.DATABASE_URL.startswith("sqlite")

engine = create_async_engine(
    settings.DATABASE_URL,
    echo=settings.DEBUG,
    pool_pre_ping=not _is_sqlite,
)

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)

_redis_client: Redis | None = None
_sqlite_initialized = False


async def init_dev_database_if_sqlite() -> None:
    """Ensure local SQLite tables exist automatically when running without Postgres/Docker."""
    global _sqlite_initialized
    if not _is_sqlite or _sqlite_initialized:
        return
    import app.models  # noqa: F401
    from app.db.base import Base

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    _sqlite_initialized = True
    logger.info("Initialized local SQLite database schema.")


async def get_redis_client() -> Redis:
    """Return a shared async Redis client, falling back to in-memory FakeRedis in dev if needed."""
    global _redis_client
    if _redis_client is not None:
        return _redis_client

    if settings.REDIS_URL.startswith("memory://"):
        import fakeredis.aioredis

        _redis_client = fakeredis.aioredis.FakeRedis(decode_responses=True)
        logger.info("Using in-memory Redis (memory://) for local development.")
        return _redis_client

    client = from_url(settings.REDIS_URL, decode_responses=True)
    try:
        await client.ping()
        _redis_client = client
        return _redis_client
    except Exception as exc:
        await client.aclose()
        if settings.ENVIRONMENT in ("development", "test"):
            import fakeredis.aioredis

            logger.warning(
                "Redis unreachable at %s (%s); using in-memory FakeRedis for %s.",
                settings.REDIS_URL,
                exc,
                settings.ENVIRONMENT,
            )
            _redis_client = fakeredis.aioredis.FakeRedis(decode_responses=True)
            return _redis_client
        raise


async def close_connections() -> None:
    """Dispose database engine and close Redis pool on shutdown."""
    global _redis_client
    await engine.dispose()
    if _redis_client is not None:
        await _redis_client.aclose()
        _redis_client = None


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """FastAPI dependency yielding an async SQLAlchemy session."""
    if _is_sqlite and not _sqlite_initialized:
        await init_dev_database_if_sqlite()
    async with AsyncSessionLocal() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise


async def get_redis() -> Redis:
    """FastAPI dependency returning the Redis client."""
    return await get_redis_client()
