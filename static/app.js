/**
 * app.js — Catalog page (index.html)
 *
 * API contract (backend UNCHANGED):
 *   GET /products?limit=N&cursor=C&category=X → { products, next_cursor, has_more }
 *   GET /categories → { categories }
 *
 * Depends on catalog.js (loaded first) for: imageUrlFor, badgeClassFor,
 * emojiFor, ratingFor, reviewCountFor, formatPrice, formatDate, Cart,
 * Wishlist, updateCartBadge.
 *
 * Product detail navigation: stores product in sessionStorage, navigates
 * to /static/product.html — no new Flask routes needed.
 */

const els = {
  searchInput:    document.getElementById("searchInput"),
  categorySelect: document.getElementById("categorySelect"),
  limitSelect:    document.getElementById("limitSelect"),
  statusText:     document.getElementById("statusText"),
  loadingSpinner: document.getElementById("loadingSpinner"),
  productGrid:    document.getElementById("productGrid"),
  emptyState:     document.getElementById("emptyState"),
  emptyMsg:       document.getElementById("emptyMsg"),
  errorBanner:    document.getElementById("errorBanner"),
  errorMsg:       document.getElementById("errorMsg"),
  prevBtn:        document.getElementById("prevBtn"),
  nextBtn:        document.getElementById("nextBtn"),
  pageIndicator:  document.getElementById("pageIndicator"),
  pagePill:       document.getElementById("pagePill"),
  catNavInner:    document.querySelector(".cat-nav__inner"),
};

// Pagination state
let cursorStack = [], currentCursor = null, currentPage = 1;
let hasMore = false, nextCursorFromServer = null;
let isLoading = false, currentProducts = [];

// ── Render helpers ────────────────────────────────────────────────────────

function setLoading(on) {
  isLoading = on;
  els.loadingSpinner.classList.toggle("is-active", on);
  els.prevBtn.disabled = on || cursorStack.length === 0;
  els.nextBtn.disabled = on || !hasMore;
  if (els.categorySelect) els.categorySelect.disabled = on;
  if (els.limitSelect)    els.limitSelect.disabled    = on;
}

function setStatus(t) { els.statusText.textContent = t; }
function showError(m) { els.errorMsg.textContent = m; els.errorBanner.classList.remove("hidden"); }
function hideError()  { els.errorBanner.classList.add("hidden"); }

function renderSkeleton(n) {
  hideError();
  els.emptyState.classList.add("hidden");
  els.productGrid.classList.remove("hidden");
  const frag = document.createDocumentFragment();
  for (let i = 0; i < n; i++) {
    const c = document.createElement("div");
    c.className = "skeleton-card";
    c.innerHTML = `<div class="skeleton-card__image"></div>
      <div class="skeleton-card__body">
        <div class="skeleton-bar skeleton-bar--badge"></div>
        <div class="skeleton-bar skeleton-bar--name"></div>
        <div class="skeleton-bar skeleton-bar--name2"></div>
        <div class="skeleton-bar skeleton-bar--price"></div>
      </div>`;
    frag.appendChild(c);
  }
  els.productGrid.innerHTML = "";
  els.productGrid.appendChild(frag);
}

function buildCard(product) {
  const card = document.createElement("article");
  card.className = "product-card";
  card.dataset.name = product.name.toLowerCase();

  const isWished = Wishlist.has(product.id);
  const rating = ratingFor(product.id);
  const fullStars = Math.floor(parseFloat(rating));
  const stars = "★".repeat(fullStars) + "☆".repeat(5 - fullStars);

  const wish = document.createElement("button");
  wish.className = `product-card__wish${isWished ? " product-card__wish--active" : ""}`;
  wish.setAttribute("aria-label", "Toggle wishlist");
  wish.innerHTML = isWished ? "♥" : "♡";
  wish.addEventListener("click", e => {
    e.stopPropagation();
    const on = Wishlist.toggle(product.id);
    wish.classList.toggle("product-card__wish--active", on);
    wish.innerHTML = on ? "♥" : "♡";
  });

  const wrap = document.createElement("div");
  wrap.className = "product-card__image-wrap";
  const img = document.createElement("img");
  img.className = "product-card__image";
  img.loading = "lazy";
  img.alt = product.name;
  img.src = imageUrlFor(product);
  img.onerror = function() {
    wrap.removeChild(this);
    const fb = document.createElement("div");
    fb.className = "product-card__image-fallback";
    fb.textContent = emojiFor(product.category);
    wrap.appendChild(fb);
  };
  wrap.appendChild(img);

  const body = document.createElement("div");
  body.className = "product-card__body";
  body.innerHTML = `
    <span class="product-card__badge ${badgeClassFor(product.category)}">${product.category}</span>
    <h3 class="product-card__name" title="${product.name}">${product.name}</h3>
    <div class="product-card__rating">
      <span class="product-card__stars">${stars}</span>
      <span>${rating} (${reviewCountFor(product.id).toLocaleString()})</span>
    </div>
    <div class="product-card__price">${formatPrice(product.price)}</div>
    <div class="product-card__date">Added ${formatDate(product.created_at)}</div>`;

  card.append(wish, wrap, body);
  card.addEventListener("click", () => {
    sessionStorage.setItem("ph_product", JSON.stringify(product));
    window.location.href = "/static/product.html";
  });
  return card;
}

function renderProducts(products) {
  els.productGrid.innerHTML = "";
  if (!products.length) {
    els.productGrid.classList.add("hidden");
    els.emptyState.classList.remove("hidden");
    return;
  }
  els.emptyState.classList.add("hidden");
  els.productGrid.classList.remove("hidden");
  const frag = document.createDocumentFragment();
  products.forEach(p => frag.appendChild(buildCard(p)));
  els.productGrid.appendChild(frag);
}

function applySearchFilter() {
  const term = els.searchInput.value.trim().toLowerCase();
  if (!term) { renderProducts(currentProducts); return; }
  const filtered = currentProducts.filter(p => p.name.toLowerCase().includes(term));
  renderProducts(filtered);
  if (!filtered.length)
    els.emptyMsg.textContent = `No products match "${els.searchInput.value.trim()}" on this page.`;
}

// ── Core fetch (same API contract as before) ──────────────────────────────

async function fetchPage(cursor) {
  setLoading(true); hideError();
  renderSkeleton(Number(els.limitSelect?.value) || 20);
  setStatus("Loading products…");

  const params = new URLSearchParams();
  params.set("limit", els.limitSelect?.value || 20);
  const cat = els.categorySelect?.value || "";
  if (cat)    params.set("category", cat);
  if (cursor) params.set("cursor", cursor);

  try {
    const res = await fetch(`/products?${params}`);
    const ct = res.headers.get("Content-Type") || "";
    if (!ct.includes("application/json")) {
      const body = await res.text();
      throw new Error(`Server returned ${res.status}. Expected JSON, got: ${body.slice(0,200)}`);
    }
    const data = await res.json();
    if (!res.ok) { showError(data.error || `HTTP ${res.status}`); setLoading(false); return; }

    currentProducts = data.products;
    hasMore = data.has_more;
    nextCursorFromServer = data.next_cursor;
    currentCursor = cursor;

    if (els.searchInput?.value.trim()) applySearchFilter();
    else renderProducts(currentProducts);

    els.emptyMsg.textContent = "Try a different category or clear your search.";
    const n = data.products.length, note = cat ? ` in ${cat}` : "";
    setStatus(`${n} product${n !== 1 ? "s" : ""}${note} — Page ${currentPage}`);
    els.pageIndicator.textContent = `Page ${currentPage}`;
    els.pagePill.textContent = `Page ${currentPage}`;
  } catch(err) {
    console.error(err);
    showError(`Failed to load: ${err.message}`);
    setStatus("Could not reach the server.");
    els.productGrid.innerHTML = "";
    els.productGrid.classList.add("hidden");
  } finally {
    setLoading(false);
  }
}

window.retryLoad = () => fetchPage(currentCursor);

function goToFirstPage() {
  cursorStack = []; currentPage = 1;
  if (els.searchInput) els.searchInput.value = "";
  fetchPage(null);
}
function goNext() {
  if (!hasMore || isLoading) return;
  cursorStack.push(currentCursor); currentPage++;
  if (els.searchInput) els.searchInput.value = "";
  fetchPage(nextCursorFromServer);
}
function goPrev() {
  if (!cursorStack.length || isLoading) return;
  currentPage--;
  if (els.searchInput) els.searchInput.value = "";
  fetchPage(cursorStack.pop());
}

// ── Category pills ────────────────────────────────────────────────────────

function setActiveCategory(cat) {
  if (els.categorySelect) els.categorySelect.value = cat;
  els.catNavInner?.querySelectorAll(".cat-pill").forEach(p =>
    p.classList.toggle("cat-pill--active", p.dataset.cat === cat));
  goToFirstPage();
}

function buildCategoryPills(categories) {
  els.catNavInner?.querySelectorAll(".cat-pill:not([data-cat=''])").forEach(p => p.remove());
  categories.forEach(cat => {
    const pill = document.createElement("button");
    pill.className = "cat-pill"; pill.dataset.cat = cat; pill.textContent = cat;
    pill.addEventListener("click", () => setActiveCategory(cat));
    els.catNavInner?.appendChild(pill);
  });
  const all = els.catNavInner?.querySelector("[data-cat='']");
  if (all) all.onclick = () => setActiveCategory("");
}

async function loadCategories() {
  try {
    const res = await fetch("/categories");
    const ct = res.headers.get("Content-Type") || "";
    if (!ct.includes("application/json")) return;
    const data = await res.json();
    const cats = data.categories || [];
    cats.forEach(cat => {
      const opt = document.createElement("option");
      opt.value = cat; opt.textContent = cat;
      els.categorySelect?.appendChild(opt);
    });
    buildCategoryPills(cats);
    // Restore category filter if returning from product page
    const saved = sessionStorage.getItem("ph_cat_filter");
    if (saved) { sessionStorage.removeItem("ph_cat_filter"); setActiveCategory(saved); }
  } catch(err) { console.error("Categories load failed:", err); }
}

// Event listeners
els.nextBtn?.addEventListener("click", goNext);
els.prevBtn?.addEventListener("click", goPrev);
els.categorySelect?.addEventListener("change", () => {
  const cat = els.categorySelect.value;
  els.catNavInner?.querySelectorAll(".cat-pill").forEach(p =>
    p.classList.toggle("cat-pill--active", p.dataset.cat === cat));
  goToFirstPage();
});
els.limitSelect?.addEventListener("change", goToFirstPage);
let searchTimer;
els.searchInput?.addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(applySearchFilter, 150);
});

updateCartBadge();
(async function init() { await loadCategories(); goToFirstPage(); })();
