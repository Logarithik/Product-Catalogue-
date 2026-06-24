"""
config.py
---------
Centralized configuration loaded from environment variables.

Why this exists:
- Keeps secrets (DB credentials) out of source code.
- Allows the same codebase to run locally, on Render, and against
  Neon Postgres just by changing env vars.
- Flask-Migrate / SQLAlchemy both read DB connection info from here.
"""

import os
from dotenv import load_dotenv

# Load variables from a local .env file if present (used for local dev).
# On Render/production, env vars are injected by the platform directly,
# so load_dotenv() is a no-op there (no .env file present) and harmless.
load_dotenv()


class Config:
    """Base configuration shared by all environments."""

    # --- Database -----------------------------------------------------
    # Neon/Render both provide a single DATABASE_URL connection string.
    # Format: postgresql://user:password@host:port/dbname?sslmode=require
    SQLALCHEMY_DATABASE_URI = os.environ.get(
        "DATABASE_URL",
        "postgresql://postgres:postgres@localhost:5432/products_db",
    )

    # Neon (and many managed PG providers) sometimes hand out URLs with
    # the legacy "postgres://" scheme, which SQLAlchemy 1.4+/2.x no longer
    # accepts (it requires "postgresql://"). Normalize defensively.
    if SQLALCHEMY_DATABASE_URI.startswith("postgres://"):
        SQLALCHEMY_DATABASE_URI = SQLALCHEMY_DATABASE_URI.replace(
            "postgres://", "postgresql://", 1
        )

    SQLALCHEMY_TRACK_MODIFICATIONS = False

    # --- Connection pooling ---------------------------------------------
    # Tuned for a small-to-medium web service talking to Neon (which has
    # its own pooler in front, "pgbouncer" mode, on the pooled connection
    # string). pool_pre_ping avoids errors from connections that the
    # server (or Neon's autosuspend) has silently closed.
    SQLALCHEMY_ENGINE_OPTIONS = {
        "pool_pre_ping": True,
        "pool_size": int(os.environ.get("DB_POOL_SIZE", 5)),
        "max_overflow": int(os.environ.get("DB_MAX_OVERFLOW", 10)),
        "pool_recycle": 280,  # seconds; recycle before typical 5 min idle timeouts
    }

    # --- App-level settings --------------------------------------------
    JSON_SORT_KEYS = False  # preserve insertion order of keys in responses
    SECRET_KEY = os.environ.get("SECRET_KEY", "dev-secret-key-change-me")

    # Pagination defaults / limits (kept here so they're easy to tune)
    DEFAULT_PAGE_LIMIT = int(os.environ.get("DEFAULT_PAGE_LIMIT", 20))
    MAX_PAGE_LIMIT = int(os.environ.get("MAX_PAGE_LIMIT", 100))


class DevelopmentConfig(Config):
    DEBUG = True


class ProductionConfig(Config):
    DEBUG = False


class TestingConfig(Config):
    TESTING = True
    SQLALCHEMY_DATABASE_URI = os.environ.get(
        "TEST_DATABASE_URL",
        "postgresql://postgres:postgres@localhost:5432/products_test_db",
    )


config_by_name = {
    "development": DevelopmentConfig,
    "production": ProductionConfig,
    "testing": TestingConfig,
}


def get_config():
    env = os.environ.get("FLASK_ENV", "development")
    return config_by_name.get(env, DevelopmentConfig)
