"""
routes/products.py
-------------------
Blueprint exposing GET /products with cursor (keyset) pagination and
optional category filtering.

See utils/cursor.py for the full rationale behind choosing cursor
pagination over OFFSET pagination. This module focuses on translating
that design into a concrete, validated, indexed SQL query.
"""

from flask import Blueprint, jsonify, request, current_app
from sqlalchemy import tuple_, and_

from models import db, Product
from utils.cursor import encode_cursor, decode_cursor, InvalidCursorError

products_bp = Blueprint("products", __name__)

# Valid categories are fixed/known ahead of time for this assignment.
# Validating against this set turns a typo'd category into a clear 400
# instead of a silent "always empty result" — better UX and easier to
# debug than letting an arbitrary string reach the database.
VALID_CATEGORIES = {
    "Electronics",
    "Books",
    "Clothing",
    "Home",
    "Sports",
    "Beauty",
    "Toys",
    "Grocery",
}


@products_bp.route("/products", methods=["GET"])
def list_products():
    """
    GET /products?limit=20&cursor=<opaque>&category=Electronics

    Query Parameters
    ----------------
    limit    : int, optional. Default 20, capped at 100.
    cursor   : str, optional. Opaque cursor from a previous response's
               `next_cursor`. Omit for the first page.
    category : str, optional. One of VALID_CATEGORIES.

    Response
    --------
    {
      "products": [ {...}, ... ],
      "next_cursor": "<opaque-string-or-null>",
      "has_more": true/false
    }
    """

    # ---- 1. Parse & validate `limit` -----------------------------------
    default_limit = current_app.config.get("DEFAULT_PAGE_LIMIT", 20)
    max_limit = current_app.config.get("MAX_PAGE_LIMIT", 100)

    raw_limit = request.args.get("limit", default_limit)
    try:
        limit = int(raw_limit)
    except (TypeError, ValueError):
        return jsonify({"error": f"`limit` must be an integer, got: {raw_limit!r}"}), 400

    if limit < 1:
        return jsonify({"error": "`limit` must be at least 1."}), 400
    if limit > max_limit:
        return jsonify({"error": f"`limit` cannot exceed {max_limit}."}), 400

    # ---- 2. Parse & validate `category` --------------------------------
    category = request.args.get("category", None)
    if category is not None:
        category = category.strip()
        if category not in VALID_CATEGORIES:
            return (
                jsonify(
                    {
                        "error": f"Invalid category: {category!r}.",
                        "valid_categories": sorted(VALID_CATEGORIES),
                    }
                ),
                400,
            )

    # ---- 3. Parse & validate `cursor` -----------------------------------
    cursor_str = request.args.get("cursor", None)
    cursor_created_at = None
    cursor_id = None
    if cursor_str:
        try:
            cursor_created_at, cursor_id = decode_cursor(cursor_str)
        except InvalidCursorError as exc:
            return jsonify({"error": f"Invalid cursor: {exc}"}), 400

    # ---- 4. Build the query ---------------------------------------------
    # Base ordering matches the composite indexes exactly:
    #   ix_products_created_at_id            (created_at DESC, id DESC)
    #   ix_products_category_created_at_id   (category, created_at DESC, id DESC)
    # This lets Postgres use an Index Scan (already sorted) instead of a
    # Sort node, and (with the WHERE below) seek directly to the cursor
    # position instead of scanning from the start of the table.
    query = db.session.query(Product)

    if category:
        query = query.filter(Product.category == category)

    if cursor_created_at is not None and cursor_id is not None:
        # Keyset condition: fetch rows strictly "after" the cursor in
        # (created_at DESC, id DESC) order. Using a row-value tuple
        # comparison (created_at, id) < (cursor_created_at, cursor_id)
        # is the standard, correct way to express "strictly past this
        # point" for a multi-column DESC sort, and maps directly onto a
        # single index range scan — no OR'd branches needed.
        query = query.filter(
            tuple_(Product.created_at, Product.id) < (cursor_created_at, cursor_id)
        )

    query = query.order_by(Product.created_at.desc(), Product.id.desc())

    # Fetch one extra row beyond `limit` purely to answer `has_more`
    # without a separate COUNT(*) query (which would be a slow full
    # scan/approximation at 200k+ rows and is unnecessary here).
    rows = query.limit(limit + 1).all()

    has_more = len(rows) > limit
    page_rows = rows[:limit]

    # ---- 5. Build next_cursor from the last row actually returned -------
    next_cursor = None
    if has_more and page_rows:
        last = page_rows[-1]
        next_cursor = encode_cursor(last.created_at, last.id)

    return jsonify(
        {
            "products": [p.to_dict() for p in page_rows],
            "next_cursor": next_cursor,
            "has_more": has_more,
        }
    )


@products_bp.route("/categories", methods=["GET"])
def list_categories():
    """
    GET /categories

    Convenience endpoint for the frontend's category dropdown. Returns
    the fixed, known set of categories rather than a DISTINCT query —
    a DISTINCT scan over 200k+ rows is unnecessary work when the set of
    categories is small and known ahead of time for this assignment.
    """
    return jsonify({"categories": sorted(VALID_CATEGORIES)})
