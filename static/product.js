/**
 * product.js — Product detail page
 * Reads product from sessionStorage set by app.js on card click.
 * Fetches similar/related products via the existing API — no new routes.
 */

const RELATED_CATEGORIES = {
  Electronics: ["Books","Home"],
  Books:       ["Electronics","Toys"],
  Clothing:    ["Beauty","Sports"],
  Home:        ["Electronics","Grocery"],
  Sports:      ["Clothing","Home"],
  Beauty:      ["Clothing","Grocery"],
  Toys:        ["Books","Electronics"],
  Grocery:     ["Home","Beauty"],
};

function derivedMRP(price, id) {
  const n = parseInt(id.replace(/-/g,"").slice(-2), 16);
  return (price * (1.15 + (n/255)*0.20)).toFixed(2);
}
function discountPct(price, mrp) { return Math.round(((mrp-price)/mrp)*100); }
function starsHTML(rating) {
  const f = Math.floor(parseFloat(rating));
  return "★".repeat(f) + "☆".repeat(5-f);
}

// Inject shared header
document.getElementById("headerMount").innerHTML = HEADER_HTML;

// Read product
const product = (() => {
  try { return JSON.parse(sessionStorage.getItem("ph_product")); }
  catch { return null; }
})();
if (!product) { window.location.href = "/"; }

// Update page title
document.title = `${product.name} — ProductHub`;

// Breadcrumb
document.getElementById("bcName").textContent = product.name;
const bcCatLink = document.getElementById("bcCategoryLink");
bcCatLink.textContent = product.category;
bcCatLink.addEventListener("click", () => {
  sessionStorage.setItem("ph_cat_filter", product.category);
  window.location.href = "/";
});

// ── Gallery ───────────────────────────────────────────────────────────────
const mainImg  = document.getElementById("mainImg");
const thumbs   = document.getElementById("thumbs");
const mainWrap = document.getElementById("mainImgWrap");

const galleryUrls = [0,1,2,3].map(i => imageUrlForGallery(product, i));

mainImg.src = galleryUrls[0];
mainImg.alt = product.name;
mainImg.onerror = function() {
  mainWrap.innerHTML = `<div class="pd-gallery__emoji">${emojiFor(product.category)}</div>`;
};

galleryUrls.forEach((url, i) => {
  const thumb = document.createElement("div");
  thumb.className = `pd-gallery__thumb${i===0?" active":""}`;
  const ti = document.createElement("img");
  ti.src = url; ti.alt = `View ${i+1}`;
  ti.onerror = () => { thumb.innerHTML = `<div style="font-size:28px;display:flex;align-items:center;justify-content:center;height:100%">${emojiFor(product.category)}</div>`; };
  thumb.appendChild(ti);
  thumb.addEventListener("click", () => {
    mainImg.src = url;
    thumbs.querySelectorAll(".pd-gallery__thumb").forEach(t=>t.classList.remove("active"));
    thumb.classList.add("active");
  });
  thumbs.appendChild(thumb);
});

// ── Info panel ────────────────────────────────────────────────────────────
const rating    = ratingFor(product.id);
const reviewCnt = reviewCountFor(product.id);
const mrp       = derivedMRP(product.price, product.id);
const discount  = discountPct(product.price, mrp);

const pdBadge = document.getElementById("pdBadge");
pdBadge.className = `product-card__badge ${badgeClassFor(product.category)} pd-info__badge`;
pdBadge.textContent = product.category;
document.getElementById("pdTitle").textContent = product.name;
document.getElementById("pdStars").innerHTML   = starsHTML(rating);
document.getElementById("pdRatingScore").textContent = rating;
document.getElementById("pdReviewCount").textContent = `${reviewCnt.toLocaleString()} ratings`;
document.getElementById("pdPrice").textContent    = formatPrice(product.price);
document.getElementById("pdMRP").textContent      = formatPrice(mrp);
document.getElementById("pdDiscount").textContent = `${discount}% off`;
document.getElementById("pdDesc").textContent     = descriptionFor(product);
document.getElementById("pdDate").textContent     = `Listed on: ${formatDate(product.created_at)}`;

// ── Quantity ──────────────────────────────────────────────────────────────
let qty = 1;
const qtyDisplay = document.getElementById("qtyVal");
document.getElementById("qtyMinus").addEventListener("click",()=>{ if(qty>1){qty--;qtyDisplay.textContent=qty;} });
document.getElementById("qtyPlus").addEventListener("click", ()=>{ if(qty<10){qty++;qtyDisplay.textContent=qty;} });

// ── Wishlist ──────────────────────────────────────────────────────────────
const wishBtn = document.getElementById("pdWishBtn");
function updateWishBtn() {
  const on = Wishlist.has(product.id);
  wishBtn.classList.toggle("pd-info__wish-btn--active", on);
  wishBtn.innerHTML = `${on?"♥":"♡"} ${on?"Wishlisted":"Add to Wishlist"}`;
}
updateWishBtn();
wishBtn.addEventListener("click",()=>{ Wishlist.toggle(product.id); updateWishBtn(); });

// ── Cart ──────────────────────────────────────────────────────────────────
const addToCartBtn = document.getElementById("addToCartBtn");
addToCartBtn.addEventListener("click",()=>{
  Cart.add(product, qty); updateCartBadge();
  const orig = addToCartBtn.innerHTML;
  addToCartBtn.innerHTML = "✓ Added!";
  addToCartBtn.style.background = "var(--green)";
  setTimeout(()=>{ addToCartBtn.innerHTML=orig; addToCartBtn.style.background=""; }, 1800);
});
document.getElementById("buyNowBtn").addEventListener("click",()=>{
  Cart.add(product, qty);
  window.location.href = "/static/checkout.html";
});

// ── Specs ─────────────────────────────────────────────────────────────────
const specsGrid = document.getElementById("specsGrid");
[
  ["Category",    product.category],
  ["Product ID",  product.id.slice(0,8).toUpperCase()],
  ["Price",       formatPrice(product.price)],
  ["Listed On",   formatDate(product.created_at)],
  ["Rating",      `${rating} / 5.0`],
  ["Reviews",     reviewCnt.toLocaleString()],
  ["Availability","In Stock"],
  ["Ships From",  "ProductHub Warehouse"],
].forEach(([k,v])=>{
  const kEl=document.createElement("div"); kEl.className="spec-key"; kEl.textContent=k;
  const vEl=document.createElement("div"); vEl.className="spec-val"; vEl.textContent=v;
  specsGrid.appendChild(kEl); specsGrid.appendChild(vEl);
});

// ── Reviews ───────────────────────────────────────────────────────────────
const reviewList = document.getElementById("reviewList");
reviewsFor(product).forEach(r=>{
  const card=document.createElement("div"); card.className="review-card";
  card.innerHTML=`
    <div class="review-card__header">
      <div class="review-card__avatar">${r.name[0]}</div>
      <div>
        <div class="review-card__name">${r.name}</div>
        <div class="review-card__stars">${"★".repeat(r.stars)}${"☆".repeat(5-r.stars)}</div>
      </div>
      <span class="review-card__verified">✓ Verified Purchase</span>
    </div>
    <p class="review-card__text">${r.text}</p>`;
  reviewList.appendChild(card);
});

// ── Product row renderer ──────────────────────────────────────────────────
function renderRow(container, products) {
  container.innerHTML = "";
  products.forEach(p=>{
    const card=document.createElement("article"); card.className="product-card"; card.style.cursor="pointer";
    const r=ratingFor(p.id), f=Math.floor(parseFloat(r));
    const imgSrc = imageUrlFor(p);
    card.innerHTML=`
      <div class="product-card__image-wrap">
        <img class="product-card__image" src="${imgSrc}" alt="${p.name}" loading="lazy"
          onerror="this.outerHTML='<div class=&quot;product-card__image-fallback&quot;>${emojiFor(p.category)}</div>'">
      </div>
      <div class="product-card__body">
        <span class="product-card__badge ${badgeClassFor(p.category)}">${p.category}</span>
        <h3 class="product-card__name" title="${p.name}">${p.name}</h3>
        <div class="product-card__rating">
          <span class="product-card__stars">${"★".repeat(f)}${"☆".repeat(5-f)}</span>
          <span>${r}</span>
        </div>
        <div class="product-card__price">${formatPrice(p.price)}</div>
      </div>`;
    card.addEventListener("click",()=>{
      sessionStorage.setItem("ph_product", JSON.stringify(p));
      window.scrollTo(0,0);
      window.location.reload();
    });
    container.appendChild(card);
  });
}

// ── Similar products ──────────────────────────────────────────────────────
async function loadSimilar() {
  try {
    const res = await fetch(`/products?limit=6&category=${encodeURIComponent(product.category)}`);
    if (!(res.headers.get("Content-Type")||"").includes("application/json")) return;
    const data = await res.json();
    const others = data.products.filter(p=>p.id!==product.id).slice(0,5);
    if (!others.length) { document.getElementById("similarSection").classList.add("hidden"); return; }
    renderRow(document.getElementById("similarRow"), others);
  } catch { document.getElementById("similarSection").classList.add("hidden"); }
}

// ── Related products ──────────────────────────────────────────────────────
async function loadRelated() {
  const relCat = (RELATED_CATEGORIES[product.category]||["Electronics"])[0];
  try {
    const res = await fetch(`/products?limit=6&category=${encodeURIComponent(relCat)}`);
    if (!(res.headers.get("Content-Type")||"").includes("application/json")) return;
    const data = await res.json();
    if (!data.products.length) { document.getElementById("relatedSection").classList.add("hidden"); return; }
    renderRow(document.getElementById("relatedRow"), data.products.slice(0,5));
  } catch { document.getElementById("relatedSection").classList.add("hidden"); }
}

updateCartBadge();
loadSimilar();
loadRelated();
