"""
seed.py
-------
Generates and bulk-inserts 200,000 realistic Product rows.

Performance approach
---------------------------------------------------------------------
We explicitly avoid the classic "insert one row at a time in a Python
loop" anti-pattern, which at 200k rows would mean 200k separate round
trips to the database (each with transaction/network overhead) and
would realistically take many minutes to hours.

Instead we:
  1. Generate all row data in memory in batches (as plain dicts).
  2. Use SQLAlchemy Core's `Table.insert()` executed with
     `connection.execute(stmt, list_of_dicts)`, which psycopg2/SQLAlchemy
     compiles into a single multi-row INSERT (executemany / fast-path),
     drastically reducing round trips.
  3. Commit once per batch (not once per row), so we get the throughput
     benefits of bulk inserts while keeping each transaction a
     reasonable, bounded size (avoids one giant 200k-row transaction
     that holds locks/WAL for a long time and is hard to retry on
     failure).

Usage:
    python seed.py                  # seeds 200,000 rows (default)
    python seed.py --count 50000    # seed a custom row count
    python seed.py --batch-size 10000
"""

import argparse
import random
import time
import uuid
from datetime import datetime, timedelta, timezone

from faker import Faker

from app import create_app
from models import db, Product

fake = Faker()

CATEGORIES = [
    "Electronics",
    "Books",
    "Clothing",
    "Home",
    "Sports",
    "Beauty",
    "Toys",
    "Grocery",
]

# Category-aware noun pools make generated names look more "realistic"
# than fully generic Faker words (e.g. an Electronics product reads as
# "Wireless Bluetooth Speaker" rather than a random noun salad).
CATEGORY_NOUNS = {
    "Electronics": ["Speaker", "Headphones", "Charger", "Monitor", "Router", "Webcam", "Drone", "Tablet"],
    "Books": ["Novel", "Cookbook", "Biography", "Guide", "Journal", "Encyclopedia", "Thriller", "Anthology"],
    "Clothing": ["Jacket", "T-Shirt", "Jeans", "Sweater", "Sneakers", "Hoodie", "Dress", "Scarf"],
    "Home": ["Lamp", "Pillow", "Rug", "Blender", "Vase", "Curtain", "Mirror", "Shelf"],
    "Sports": ["Dumbbell", "Yoga Mat", "Bicycle", "Tennis Racket", "Helmet", "Treadmill", "Football", "Backpack"],
    "Beauty": ["Lipstick", "Moisturizer", "Shampoo", "Perfume", "Serum", "Sunscreen", "Mascara", "Conditioner"],
    "Toys": ["Action Figure", "Puzzle", "Building Blocks", "Board Game", "Doll", "RC Car", "Plush Toy", "Kite"],
    "Grocery": ["Coffee", "Olive Oil", "Pasta", "Honey", "Cereal", "Tea", "Spice Mix", "Snack Bar"],
}

ADJECTIVES = [
    "Premium", "Compact", "Wireless", "Eco-Friendly", "Deluxe", "Classic",
    "Portable", "Professional", "Vintage", "Smart", "Ultra", "Organic",
    "Lightweight", "Heavy-Duty", "Modern", "Handmade",
]


def random_product_name(category: str) -> str:
    """Generate a plausible product name scoped to its category."""
    noun = random.choice(CATEGORY_NOUNS[category])
    adjective = random.choice(ADJECTIVES)
    brand = fake.company().split(",")[0].split(" ")[0]  # short, brand-like token
    return f"{brand} {adjective} {noun}"


def random_price() -> float:
    """Random price between 1.99 and 999.99, two decimal places."""
    return round(random.uniform(1.99, 999.99), 2)


def random_timestamp(days_back: int = 730) -> datetime:
    """
    Random timestamp within the last `days_back` days, used for both
    created_at and updated_at so seeded data has a realistic spread
    instead of every row sharing the exact same instant (which would
    make pagination testing trivial/unrealistic since the sort key
    would be nearly constant).
    """
    now = datetime.now(timezone.utc)
    seconds_back = random.randint(0, days_back * 24 * 3600)
    return now - timedelta(seconds=seconds_back)


def generate_batch(batch_size: int):
    """Generate a list of plain dicts (no ORM objects) for one batch."""
    rows = []
    for _ in range(batch_size):
        category = random.choice(CATEGORIES)
        created_at = random_timestamp()
        # updated_at is created_at plus a small non-negative offset, so
        # it's never earlier than created_at (matches real-world semantics).
        updated_at = created_at + timedelta(seconds=random.randint(0, 7 * 24 * 3600))
        rows.append(
            {
                "id": uuid.uuid4(),
                "name": random_product_name(category),
                "category": category,
                "price": random_price(),
                "created_at": created_at,
                "updated_at": updated_at,
            }
        )
    return rows


def seed(total_count: int, batch_size: int):
    app = create_app()
    with app.app_context():
        table = Product.__table__

        print(f"Seeding {total_count:,} products in batches of {batch_size:,}...")
        start_time = time.perf_counter()

        inserted = 0
        with db.engine.connect() as connection:
            while inserted < total_count:
                current_batch_size = min(batch_size, total_count - inserted)
                rows = generate_batch(current_batch_size)

                # Bulk multi-row INSERT in a single statement execution.
                # This is the SQLAlchemy Core equivalent of psycopg2's
                # execute_values — far fewer round trips than per-row
                # `db.session.add()` + commit.
                with connection.begin():
                    connection.execute(table.insert(), rows)

                inserted += current_batch_size
                elapsed = time.perf_counter() - start_time
                rate = inserted / elapsed if elapsed > 0 else 0
                print(
                    f"  Inserted {inserted:,}/{total_count:,} "
                    f"({rate:,.0f} rows/sec)"
                )

        total_elapsed = time.perf_counter() - start_time
        print("-" * 60)
        print(f"Done. Inserted {total_count:,} products in {total_elapsed:.2f} seconds "
              f"({total_count / total_elapsed:,.0f} rows/sec average).")


def parse_args():
    parser = argparse.ArgumentParser(description="Seed the products table with fake data.")
    parser.add_argument(
        "--count", type=int, default=200_000,
        help="Total number of products to generate (default: 200,000).",
    )
    parser.add_argument(
        "--batch-size", type=int, default=5_000,
        help="Rows per bulk-insert batch (default: 5,000).",
    )
    return parser.parse_args()


if __name__ == "__main__":
    args = parse_args()
    seed(total_count=args.count, batch_size=args.batch_size)
