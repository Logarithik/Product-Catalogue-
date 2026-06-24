# Product Catalog API

A production-ready backend for browsing a 200,000-row product catalog with **fast, correct pagination under concurrent writes**. Built with Flask, SQLAlchemy, and PostgreSQL.

This README explains setup, the pagination design, performance characteristics, and deployment to Render + Neon.

---

## Table of Contents

1. [Why Cursor Pagination (not OFFSET)](#why-cursor-pagination-not-offset)
2. [Project Structure](#project-structure)
3. [Local Setup](#local-setup)
4. [Environment Variables](#environment-variables)
5. [Database Setup & Migrations](#database-setup--migrations)
6. [Seeding the Database](#seeding-the-database)
7. [Running the App](#running-the-app)
8. [API Reference](#api-reference)
9. [Performance Notes](#performance-notes)
10. [Frontend](#frontend)
11. [Deployment (Render + Neon)](#deployment-render--neon)
12. [Design Decisions Summary](#design-decisions-summary)

---

## Why Cursor Pagination (not OFFSET)

This is the central engineering decision in the project, so it's worth explaining up front.

**The problem with `LIMIT 20 OFFSET 4000`:**

1. **Gets slower as you go deeper.** Postgres has to walk and discard all 4000 preceding rows before returning the next 20 — there's no index shortcut for "skip N rows." At page 1 this is invisible; at page 5,000 of 200k rows it can mean scanning hundreds of thousands of rows per request.
2. **Gives wrong results while data changes.** If a new row is inserted while a user is browsing page 3 (sorted newest-first), every row shifts down one position. The next request for "page 4" (`OFFSET 60`) now starts one row too early — the last row of page 3 gets shown again, **or** (depending on where the insert landed) a row gets skipped entirely. Position-based paging breaks the moment the position of anything shifts.

**The fix — keyset (cursor) pagination:**

Instead of "skip N rows," the API returns an opaque cursor encoding the **sort key** (`created_at`, `id`) of the last row on the current page. The next request says "give me rows *after* this exact point":

```sql
WHERE (created_at, id) < (:cursor_created_at, :cursor_id)
ORDER BY created_at DESC, id DESC
LIMIT 20
```

This is a direct index range condition. Postgres seeks straight to that position using the `(created_at DESC, id DESC)` index and reads forward — cost is `O(limit)`, **not** `O(offset)`, no matter how deep you page.

**Why this avoids duplicates and skips:**

- The cursor is anchored to actual row identity, not row count. A newly inserted row either sorts *before* the cursor (if it's newer than anything the user has seen — it simply appears on a future "page 1," never retroactively inserted into pages already consumed) or *after* it (if it's older — it appears in its correct position on a page not yet reached). Either way, the boundary the user has already paged past is never touched.
- `id` (a UUID) is included as a tiebreaker because `created_at` is **not** guaranteed unique — two products can share a timestamp (this happens in the seeded data, and could happen with concurrent real-world inserts too). Without a unique tiebreaker, rows sharing a timestamp at a page boundary could be split unpredictably across requests. With `id` included, the sort key `(created_at, id)` is strictly totally ordered, which is what guarantees **zero duplicates and zero skips**, full stop.

This was verified empirically during development: a script paginated through all 200,000 rows via the live API while a separate process inserted new rows mid-pagination (both "newer" and "older" timestamps were tested, and tested again with a category filter active). Result: 0 duplicate rows returned, 0 rows missing, across 2000 pages — see [`Design Decisions Summary`](#design-decisions-summary) for the index/query specifics that make this possible.

---

## Project Structure

```
project/
├── app.py                  # Flask application factory
├── config.py                # Environment-based configuration
├── models.py                 # Product model + composite indexes
├── seed.py                    # Bulk seed script (200k rows)
├── requirements.txt
├── README.md
│
├── routes/
│   └── products.py           # GET /products, GET /categories
│
├── utils/
│   └── cursor.py              # Cursor encode/decode (the core algorithm)
│
├── migrations/                # Flask-Migrate / Alembic migration history
│
├── templates/
│   └── index.html             # Frontend shell
│
└── static/
    ├── style.css               # Frontend styling
    └── app.js                   # Frontend pagination logic
```

---

## Local Setup

### Prerequisites

- Python 3.11+
- PostgreSQL 14+ (running locally, or a Neon connection string — see [Deployment](#deployment-render--neon))

### 1. Clone and create a virtual environment

```bash
python3 -m venv venv
source venv/bin/activate      # Windows: venv\Scripts\activate
pip install -r requirements.txt
```

### 2. Configure environment variables

Copy the example below into a `.env` file in the project root (see [Environment Variables](#environment-variables) for full details):

```bash
FLASK_ENV=development
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/products_db
SECRET_KEY=dev-secret-key-change-me
```

### 3. Create the database

```bash
# Using psql:
createdb products_db
# or:
psql -c "CREATE DATABASE products_db;"
```

### 4. Run migrations

```bash
export FLASK_APP=app.py
flask db upgrade
```

### 5. Seed 200,000 products

```bash
python seed.py
```

### 6. Run the app

```bash
python app.py
# or, for development with auto-reload:
flask --app app run --debug
```

Visit `http://localhost:5000` for the frontend, or hit `http://localhost:5000/products` directly.

---

## Environment Variables

| Variable             | Required | Default                                                      | Description                                                              |
|----------------------|----------|---------------------------------------------------------------|---------------------------------------------------------------------------|
| `DATABASE_URL`       | Yes      | `postgresql://postgres:postgres@localhost:5432/products_db`   | Full Postgres connection string. Neon/Render provide this directly.       |
| `FLASK_ENV`          | No       | `development`                                                  | `development` or `production`.                                            |
| `SECRET_KEY`         | No       | `dev-secret-key-change-me`                                      | Flask session secret. **Set a real value in production.**                |
| `DEFAULT_PAGE_LIMIT` | No       | `20`                                                             | Default `limit` for `/products` when not specified.                       |
| `MAX_PAGE_LIMIT`     | No       | `100`                                                            | Hard ceiling on `limit`; requests above this return `400`.                |
| `DB_POOL_SIZE`       | No       | `5`                                                              | SQLAlchemy connection pool size.                                          |
| `DB_MAX_OVERFLOW`    | No       | `10`                                                             | Extra connections allowed beyond pool size under load.                    |
| `PORT`               | No       | `5000`                                                           | Port the Flask dev server binds to (Render sets this automatically).      |

> Note on `postgres://` vs `postgresql://`: Some providers (Neon, Heroku-style) hand out connection strings with the legacy `postgres://` scheme. `config.py` automatically rewrites this to `postgresql://`, since modern SQLAlchemy requires the latter.

---

## Database Setup & Migrations

The `Product` model (`models.py`) defines:

| Column       | Type                          | Notes                                  |
|--------------|-------------------------------|------------------------------------------|
| `id`         | `UUID` (primary key)            | Generated via `uuid.uuid4()`             |
| `name`       | `VARCHAR(255)`                  |                                           |
| `category`   | `VARCHAR(100)`, indexed          | One of 8 fixed categories                |
| `price`      | `NUMERIC(10,2)`                  | Decimal, not float — avoids rounding bugs |
| `created_at` | `TIMESTAMPTZ`                     |                                           |
| `updated_at` | `TIMESTAMPTZ`                      | Auto-updates `onupdate`                  |

Plus two composite indexes, created explicitly to match the pagination query's `ORDER BY` exactly:

```sql
CREATE INDEX ix_products_created_at_id
    ON products (created_at DESC, id DESC);

CREATE INDEX ix_products_category_created_at_id
    ON products (category, created_at DESC, id DESC);
```

**Why these specific indexes?** See [Performance Notes](#performance-notes) below for the full rationale and `EXPLAIN ANALYZE` output, but in short: a B-Tree index whose leading columns match `ORDER BY` exactly lets Postgres do an **Index Scan** (already sorted, no separate Sort step) and, combined with the cursor's `WHERE (created_at, id) < (...)` condition, lets it **seek directly** to the right position instead of scanning from the start.

### Running migrations

This project uses Flask-Migrate (Alembic under the hood).

```bash
# Apply all pending migrations (run this after cloning/pulling):
flask db upgrade

# If you change models.py and need a new migration:
flask db migrate -m "Describe your change"
flask db upgrade

# Roll back one migration:
flask db downgrade
```

---

## Seeding the Database

`seed.py` generates realistic fake products using Faker and bulk-inserts them.

```bash
python seed.py                          # 200,000 rows, batches of 5,000
python seed.py --count 50000            # custom row count
python seed.py --batch-size 10000       # custom batch size
```

**Performance approach (why it's fast):**

- Row data is generated in-memory as plain Python dicts, **not** ORM objects — avoids per-object SQLAlchemy session overhead.
- Insertion uses SQLAlchemy Core's `connection.execute(table.insert(), list_of_dicts)`, which compiles into a genuine **multi-row INSERT** (the Core equivalent of psycopg2's `execute_values`) — one round trip per batch, not one per row.
- Each batch is committed independently (not one giant 200k-row transaction), keeping transaction size bounded and making partial failures easy to resume/retry.
- Categories, prices, and timestamps are all randomized so the seeded data has a realistic, non-trivial distribution for testing pagination and filtering.

On a typical local Postgres instance, seeding 200,000 rows completes in well under a minute (observed: ~49 seconds, ~4,100 rows/sec) and prints a summary on completion:

```
Seeding 200,000 products in batches of 5,000...
  Inserted 5,000/200,000 (4,530 rows/sec)
  ...
  Inserted 200,000/200,000 (4,106 rows/sec)
------------------------------------------------------------
Done. Inserted 200,000 products in 48.71 seconds (4,106 rows/sec average).
```

---

## API Reference

### `GET /products`

Cursor-paginated, optionally category-filtered product listing.

**Query parameters:**

| Param      | Type   | Required | Constraints                          |
|------------|--------|----------|----------------------------------------|
| `limit`    | int    | No       | Default `20`, max `100`. Returns `400` if invalid or out of range. |
| `cursor`   | string | No       | Opaque value from a previous response's `next_cursor`. Omit for page 1. |
| `category` | string | No       | One of: `Electronics`, `Books`, `Clothing`, `Home`, `Sports`, `Beauty`, `Toys`, `Grocery`. Returns `400` for unknown values. |

**Response shape:**

```json
{
  "products": [
    {
      "id": "b99615dc-34e2-455a-99ec-d37d2d05c087",
      "name": "Lynch-Banks Professional Cookbook",
      "category": "Books",
      "price": 990.13,
      "created_at": "2026-06-22T04:27:17.016642+00:00",
      "updated_at": "2026-06-25T11:44:57.016642+00:00"
    }
  ],
  "next_cursor": "eyJjcmVhdGVkX2F0IjoiMjAyNi0wNi0yMlQwNDoyMjoyMC43Mzc0ODkrMDA6MDAiLCJpZCI6ImE3ZmQ0N2Y1LTA1ZDYtNDFlZS04OWU5LTkzOTkzMzU0ZGI5MSJ9",
  "has_more": true
}
```

`next_cursor` is `null` and `has_more` is `false` on the last page.

**Examples:**

```bash
# First page, default limit (20)
GET /products

# First page, custom limit
GET /products?limit=50

# Filter by category
GET /products?category=Electronics

# Next page (cursor from a previous response)
GET /products?cursor=eyJjcmVhdGVkX2F0...

# Category filter + cursor combined
GET /products?category=Books&cursor=eyJjcmVhdGVkX2F0...
```

**Error responses (400):**

```json
{ "error": "Invalid category: 'Foo'.", "valid_categories": ["Beauty", "Books", ...] }
{ "error": "Invalid cursor: Cursor is not validly encoded: ..." }
{ "error": "`limit` cannot exceed 100." }
```

### `GET /categories`

Returns the fixed list of valid categories, for populating a UI dropdown.

```json
{ "categories": ["Beauty", "Books", "Clothing", "Electronics", "Grocery", "Home", "Sports", "Toys"] }
```

### `GET /health`

Health check for uptime monitoring / Render health checks.

```json
{ "status": "ok" }
```

---

## Performance Notes

Verified against the live 200,000-row dataset using `EXPLAIN ANALYZE`:

**Unfiltered first page:**
```
Limit  (actual time=0.036..0.130 rows=21 loops=1)
  ->  Index Scan using ix_products_created_at_id on products
      (actual time=0.034..0.127 rows=21 loops=1)
Execution Time: 0.155 ms
```

**Cursor lookup 1,000 rows deep:**
```
Limit  (actual time=0.024..0.119 rows=21 loops=1)
  ->  Index Scan using ix_products_created_at_id on products
      Index Cond: (ROW(created_at, id) < ROW('2026-06-18 09:47:52...'))
Execution Time: 0.159 ms
```

**Category-filtered:**
```
Limit  (actual time=0.030..0.134 rows=21 loops=1)
  ->  Index Scan using ix_products_category_created_at_id on products
      Index Cond: ((category)::text = 'Electronics'::text)
Execution Time: 0.156 ms
```

The key takeaway: **execution time is flat (~0.15ms) regardless of how deep into the dataset the cursor points.** An OFFSET-based equivalent would show execution time growing linearly with offset depth — this is the entire point of the design.

`has_more` is computed by requesting `limit + 1` rows and checking whether an extra row came back, rather than running a separate `COUNT(*)` — a `COUNT(*)` over 200k+ filtered rows is comparatively expensive and provides no benefit here since we only need a boolean, not an exact count.

---

## Frontend

A vanilla HTML/CSS/JS frontend is served at `/` (no framework, no build step).

**Features:**

- Product table with name, category, price, created date
- Category dropdown (populated from `GET /categories`)
- Page-size selector (10/20/50/100)
- Next / Previous page buttons
- Loading skeleton rows + status indicator
- Responsive layout (column collapsing on narrow viewports)

**How "Previous" works with cursor pagination:** keyset pagination is inherently forward-seeking — a cursor only encodes "give me rows after this point," not "go back N rows." The frontend (`static/app.js`) implements **Previous** by keeping a client-side stack of cursors it has already visited *in the current browsing session*. Clicking **Next** pushes the current cursor onto the stack before fetching the next page; clicking **Previous** pops the stack and re-fetches that page. Every actual network request to `/products` is still a pure forward keyset lookup — this just gives the user a working back button without resurrecting OFFSET semantics anywhere.

---

## Deployment (Render + Neon)

### 1. Create a Neon Postgres database

1. Sign up at [neon.tech](https://neon.tech) and create a new project.
2. Copy the connection string shown in the dashboard (it looks like `postgresql://user:password@ep-xxxx.region.aws.neon.tech/dbname?sslmode=require`).
3. Keep this string handy — it becomes `DATABASE_URL`.

### 2. Push your code to GitHub

Render deploys from a Git repository.

### 3. Create a Render Web Service

1. In the Render dashboard: **New → Web Service**, connect your repo.
2. **Build Command:**
   ```bash
   pip install -r requirements.txt
   ```
3. **Start Command:**
   ```bash
   gunicorn app:app
   ```
4. **Environment variables** (Render dashboard → Environment):
   | Key | Value |
   |---|---|
   | `DATABASE_URL` | *(your Neon connection string)* |
   | `FLASK_ENV` | `production` |
   | `SECRET_KEY` | *(generate a random secret)* |

### 4. Run migrations against Neon

From your local machine (with `DATABASE_URL` pointed at Neon) or via Render's Shell tab:

```bash
export DATABASE_URL="<your-neon-connection-string>"
flask db upgrade
```

### 5. Seed the database

```bash
export DATABASE_URL="<your-neon-connection-string>"
python seed.py
```

> Seeding 200k rows over a network connection to Neon will be slower than local (network round-trips dominate), but batched bulk inserts still keep this in the range of a few minutes rather than hours. If you need to seed faster, increase `--batch-size`.

### 6. Verify

Visit your Render service URL — the frontend should load and `GET /products` should return data.

**Notes on Neon specifics:**
- Neon's pooled connection string (often with `-pooler` in the hostname) is recommended for a web service handling concurrent requests; the pool settings in `config.py` (`DB_POOL_SIZE`, `DB_MAX_OVERFLOW`) are tuned for this.
- Neon auto-suspends idle compute by default; `pool_pre_ping=True` in `config.py` ensures SQLAlchemy detects and transparently reconnects after a cold-start/suspend cycle instead of raising stale-connection errors.

---

## Design Decisions Summary

A condensed reference of the "why" behind each major choice, for code review purposes:

| Decision | Rationale |
|---|---|
| **Cursor pagination over OFFSET** | OFFSET degrades linearly with page depth and produces duplicate/skipped rows when data changes mid-browse. Cursor pagination is `O(limit)` at any depth and is anchored to row identity, not row position, so it's immune to concurrent inserts. |
| **`(created_at, id)` composite sort key, not `created_at` alone** | `created_at` is not guaranteed unique (two rows can share a timestamp). Without `id` as a tiebreaker, rows sharing a timestamp at a page boundary could be skipped or duplicated even with zero concurrent writes. Adding the UUID `id` makes the sort key strictly unique. |
| **Two composite indexes, matching `ORDER BY` exactly, DESC included** | Postgres needs an index whose column order *and sort direction* match the query's `ORDER BY` to do an Index Scan instead of a Sort node. `(category, created_at DESC, id DESC)` lets the category-filtered query also avoid scanning unrelated categories. |
| **UUID primary key (not auto-increment int)** | Globally unique without a central sequence — convenient for bulk/parallel seeding — and doubles as the cursor tiebreaker. |
| **`NUMERIC(10,2)` for price, not `FLOAT`** | Floats introduce rounding errors for currency; `NUMERIC` is exact. |
| **Fetch `limit + 1` to compute `has_more`** | Avoids a separate `COUNT(*)` query, which would be a comparatively expensive full/filtered scan for a value we only need as a boolean. |
| **Fixed category whitelist, validated server-side** | A typo'd category returns a clear `400` instead of a silently-empty result set. |
| **Bulk multi-row INSERT in `seed.py`, batched commits** | Per-row inserts for 200k rows would mean 200k network round trips; bulk inserts reduce this by orders of magnitude while batched (not single-transaction) commits keep each transaction's lock/WAL footprint bounded. |
| **Client-side cursor stack for "Previous"** | Keyset pagination has no native "go back" operation. Tracking visited cursors client-side preserves correct forward-only server semantics while still giving users a working back button for pages they've already seen this session. |
