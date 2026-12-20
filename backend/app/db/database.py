from collections.abc import Generator
from threading import Lock

from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import settings


class Base(DeclarativeBase):
    pass


_engine_lock = Lock()
_engines: dict[str, Engine] = {}
_factories: dict[str, sessionmaker] = {}


def get_session_factory() -> sessionmaker:
    if not settings.database_url:
        raise RuntimeError("DATABASE_URL is required")
    url = settings.database_url
    with _engine_lock:
        factory = _factories.get(url)
        if factory is None:
            engine = create_engine(url, pool_pre_ping=True)
            factory = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
            _engines[url] = engine
            _factories[url] = factory
        return factory


def dispose_engines() -> None:
    with _engine_lock:
        for engine in _engines.values():
            engine.dispose()
        _engines.clear()
        _factories.clear()


def get_db() -> Generator[Session, None, None]:
    factory = get_session_factory()
    with factory() as session:
        yield session
