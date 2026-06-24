"""
utils/cursor.py
----------------
Cursor (keyset) pagination encode/decode helpers.

WHY CURSOR PAGINATION INSTEAD OF OFFSET?
-----------------------------------------------------------------------
OFFSET-based pagination (`LIMIT 20 OFFSET 4000`) has two fatal problems
at scale, both of which this assignment explicitly asks us to avoid:

1. Performance degrades linearly with page depth.
   Postgres still has to walk and discard all 4000 preceding rows before
   it can return the next 20 — there's no way to "skip" to row 4000
   using an index. At page 1 this is invisible; at page 5,000 of a
   200k-row table it can mean scanning hundreds of thousands of index
   entries per request.

2. It produces incorrect results while data is changing (the exact
   requirement in this assignment: "correct results while data is
   changing").
   If a new product is inserted while a user is on page 3 (rows ordered
   by created_at DESC), everything shifts down by one position. Page 4
   (OFFSET 60) now starts one row earlier than expected — the row that
   was previously the last row of page 3 is silently repeated, OR (in
   other shift directions) a row gets skipped entirely. The user is
   browsing a "moving target" indexed by position, and position is not
   a stable identity.

CURSOR (KEYSET) PAGINATION fixes both:

- Instead of "skip N rows", the cursor encodes the *sort key values*
  (created_at, id) of the LAST row the client saw. The next page is
  fetched with:
      WHERE (created_at, id) < (last_created_at, last_id)
      ORDER BY created_at DESC, id DESC
      LIMIT 20
  This is a direct index range condition — Postgres seeks directly to
  that position in the (created_at DESC, id DESC) index and reads
  forward. Cost is O(limit), independent of how many pages came before.

- Correctness under concurrent writes: a newly inserted row either sorts
  before or after the cursor position relative to (created_at, id).
    * If it's inserted with a created_at *newer* than anything the user
      has paged through, it sorts at the very top (a "page 1" position)
      and never appears retroactively inside a page the user already
      consumed, and never gets inserted into the middle of pages still
      to come. The user's pagination frontier (everything strictly
      "older" than the cursor) is never touched.
    * If it's inserted with an older created_at "behind" the cursor
      position, it will simply appear in its correct sorted position on
      a future page — nothing is skipped, nothing is duplicated, because
      the WHERE clause is anchored to actual row identity (created_at,
      id), not a row count that shifts as rows are added/removed.
  The only thing that's NOT retroactively reflected is deletions/edits
  to rows the user already paged past — which is the expected, standard
  behavior of keyset pagination (and irrelevant here since we never
  re-fetch consumed pages).

- The (created_at, id) tuple comparison requires `id` as a tiebreaker
  specifically because `created_at` is not guaranteed unique (two
  products can be seeded/inserted in the same millisecond). Without the
  `id` tiebreaker, rows sharing a timestamp at a page boundary could be
  split unpredictably across two requests, causing skips or duplicates
  even with no concurrent writes at all. UUIDs make the composite key
  strictly totally ordered, which is what guarantees zero duplicates and
  zero skips.

CURSOR ENCODING
-----------------------------------------------------------------------
The cursor is a base64url-encoded JSON object: {"created_at": <iso8601>,
"id": <uuid>}. Base64 just makes it a single opaque URL-safe token for
API clients; it is NOT a security boundary (no secrets inside), so we
don't sign or encrypt it. We do, however, validate its shape strictly
on decode and raise a clear error for malformed input, since this value
comes directly from client-controlled query parameters.
"""

import base64
import json
import uuid
from datetime import datetime


class InvalidCursorError(ValueError):
    """Raised when a client-supplied cursor string can't be parsed/validated."""

    pass


def encode_cursor(created_at: datetime, id_: uuid.UUID) -> str:
    """
    Encode the (created_at, id) sort-key position of the last row on the
    current page into an opaque, URL-safe cursor string.
    """
    payload = {
        "created_at": created_at.isoformat(),
        "id": str(id_),
    }
    raw = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    return base64.urlsafe_b64encode(raw).decode("utf-8")


def decode_cursor(cursor_str: str):
    """
    Decode and validate a cursor string back into (created_at: datetime,
    id: uuid.UUID).

    Raises InvalidCursorError on any malformed input so the route layer
    can return a clean 400 response instead of a raw 500.
    """
    if not cursor_str or not isinstance(cursor_str, str):
        raise InvalidCursorError("Cursor must be a non-empty string.")

    try:
        raw = base64.urlsafe_b64decode(cursor_str.encode("utf-8"))
        payload = json.loads(raw)
    except Exception as exc:
        raise InvalidCursorError(f"Cursor is not validly encoded: {exc}") from exc

    if not isinstance(payload, dict) or "created_at" not in payload or "id" not in payload:
        raise InvalidCursorError("Cursor payload missing required fields.")

    try:
        created_at = datetime.fromisoformat(payload["created_at"])
    except Exception as exc:
        raise InvalidCursorError(f"Cursor has invalid created_at: {exc}") from exc

    try:
        id_ = uuid.UUID(str(payload["id"]))
    except Exception as exc:
        raise InvalidCursorError(f"Cursor has invalid id: {exc}") from exc

    return created_at, id_
