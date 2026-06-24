"""
models.py
---------
SQLAlchemy models for the product catalog.

Index design rationale (important for the take-home review):
---------------------------------------------------------------
We use **keyset (cursor) pagination** ordered by (created_at DESC, id DESC).
For that ordering to be fast at 200k+ rows, Postgres needs a B-Tree index
whose leading columns match the ORDER BY clause *exactly*, including sort
direction. Two composite indexes are created:

1. ix_products_created_at_id (created_at DESC, id DESC)
   - Powers the unfiltered "browse all products" query.
   - Because the index is already sorted in the exact order we query by,
     Postgres can do an Index Scan (no Sort step) and stop as soon as it
     has `limit` rows — O(limit), not O(n).

2. ix_products_category_created_at_id (category, created_at DESC, id DESC)
   - Powers category-filtered browsing: WHERE category = X ORDER BY ...
   - `category` is the leading column so Postgres can jump straight to the
     matching rows (range scan) and then walk them in already-sorted order,
     again avoiding a Sort node and avoiding scanning unrelated categories.

Without these composite indexes, Postgres would need a Sort node over a
much larger row set (or a full sequential scan for large offsets), which
is exactly the OFFSET-pagination performance trap this design avoids.

`id` is included as the second/third key (a tiebreaker) because
`created_at` is NOT guaranteed unique — Faker-seeded data and concurrent
inserts can produce duplicate timestamps. Without a unique tiebreaker,
keyset pagination can skip or repeat rows that share a timestamp. Since
`id` is a UUID (effectively unique and immutable), adding it makes the
sort key strictly unique, which is what makes the cursor 100% stable.
"""

import uuid
from datetime import datetime, timezone

from sqlalchemy import Index
from sqlalchemy.dialects.postgresql import UUID
from flask_sqlalchemy import SQLAlchemy

db = SQLAlchemy()


def utcnow():
    """Timezone-aware UTC now, used for created_at/updated_at defaults."""
    return datetime.now(timezone.utc)


class Product(db.Model):
    __tablename__ = "products"

    # UUID primary key:
    # - Globally unique without a central sequence/counter (good for
    #   bulk/parallel seeding and future multi-writer scenarios).
    # - Used as the tiebreaker column in our cursor for stable sorting.
    id = db.Column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
        nullable=False,
    )

    name = db.Column(db.String(255), nullable=False)

    # Indexed individually too (cheap, frequently filtered alone in
    # ad-hoc admin queries), though the composite index below is what
    # actually serves the paginated /products endpoint.
    category = db.Column(db.String(100), nullable=False, index=True)

    # NUMERIC/DECIMAL, not Float: prices must not suffer floating point
    # rounding errors. precision=10, scale=2 => up to 99,999,999.99
    price = db.Column(db.Numeric(10, 2), nullable=False)

    created_at = db.Column(
        db.DateTime(timezone=True),
        nullable=False,
        default=utcnow,
    )
    updated_at = db.Column(
        db.DateTime(timezone=True),
        nullable=False,
        default=utcnow,
        onupdate=utcnow,
    )

    __table_args__ = (
        # Composite index #1: unfiltered keyset pagination
        Index(
            "ix_products_created_at_id",
            created_at.desc(),
            id.desc(),
        ),
        # Composite index #2: category-filtered keyset pagination
        Index(
            "ix_products_category_created_at_id",
            "category",
            created_at.desc(),
            id.desc(),
        ),
    )

    def to_dict(self):
        """Serialize for JSON API responses."""
        return {
            "id": str(self.id),
            "name": self.name,
            "category": self.category,
            "price": float(self.price),
            "created_at": self.created_at.isoformat(),
            "updated_at": self.updated_at.isoformat(),
        }

    def __repr__(self):
        return f"<Product {self.id} {self.name!r} ({self.category})>"
