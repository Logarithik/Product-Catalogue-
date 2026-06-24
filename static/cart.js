/**
 * cart.js — Shopping cart page
 * Cart state is stored in localStorage via Cart API in catalog.js.
 */

document.getElementById("headerMount").innerHTML = HEADER_HTML;
updateCartBadge();

function renderCart() {
  const items = Cart.get();
  const cartItems = document.getElementById("cartItems");
  const cartCount = document.getElementById("cartCount");

  if (!items.length) {
    cartItems.innerHTML = `
      <div class="cart-empty">
        <div class="cart-empty__icon">🛒</div>
        <h2 class="cart-empty__title">Your cart is empty</h2>
        <p class="cart-empty__sub">Looks like you haven't added anything yet.</p>
        <a href="/" class="cart-empty__link">Start Shopping</a>
      </div>`;
    document.getElementById("orderSummaryPanel").style.opacity = "0.5";
    document.getElementById("checkoutBtn").disabled = true;
    cartCount.textContent = "";
    updateSummary(items);
    return;
  }

  document.getElementById("orderSummaryPanel").style.opacity = "1";
  document.getElementById("checkoutBtn").disabled = false;
  cartCount.textContent = `${items.length} item${items.length !== 1 ? "s" : ""}`;

  cartItems.innerHTML = "";
  items.forEach(item => {
    const row = document.createElement("div");
    row.className = "cart-item";
    row.dataset.id = item.id;

    const subtotal = (item.price * item.qty).toFixed(2);

    row.innerHTML = `
      <div class="cart-item__img-wrap">
        <img class="cart-item__img" src="${item.image}" alt="${item.name}"
          onerror="this.outerHTML='<div class=&quot;cart-item__img-fallback&quot;>${item.emoji || "📦"}</div>'">
      </div>
      <div>
        <div class="cart-item__name">${item.name}</div>
        <span class="product-card__badge cart-item__badge ${badgeClassFor(item.category)}">${item.category}</span>
        <div class="cart-item__price">${formatPrice(item.price)}</div>
        <div class="cart-item__qty">
          <button class="cart-item__qty-btn" data-action="dec">−</button>
          <span class="cart-item__qty-val">${item.qty}</span>
          <button class="cart-item__qty-btn" data-action="inc">+</button>
        </div>
        <button class="cart-item__remove" data-action="remove">Remove</button>
      </div>
      <div class="cart-item__subtotal">${formatPrice(subtotal)}</div>`;

    // Quantity and remove handlers
    row.querySelector("[data-action='dec']").addEventListener("click", () => {
      if (item.qty > 1) { Cart.update(item.id, item.qty - 1); renderCart(); }
      else { Cart.remove(item.id); renderCart(); }
      updateCartBadge();
    });
    row.querySelector("[data-action='inc']").addEventListener("click", () => {
      Cart.update(item.id, item.qty + 1); renderCart(); updateCartBadge();
    });
    row.querySelector("[data-action='remove']").addEventListener("click", () => {
      Cart.remove(item.id); renderCart(); updateCartBadge();
    });

    cartItems.appendChild(row);
  });

  updateSummary(items);
}

function updateSummary(items) {
  const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
  const itemCount = items.reduce((s, i) => s + i.qty, 0);
  // Simulated 12% discount
  const discount = subtotal * 0.12;
  const total = subtotal - discount;

  document.getElementById("sumItems").textContent     = itemCount;
  document.getElementById("sumSubtotal").textContent  = formatPrice(subtotal);
  document.getElementById("sumDiscount").textContent  = `-${formatPrice(discount)}`;
  document.getElementById("sumTotal").textContent     = formatPrice(total);
  document.getElementById("sumSavings").textContent   = items.length
    ? `🎉 You save ${formatPrice(discount)} on this order!` : "";
}

document.getElementById("checkoutBtn").addEventListener("click", () => {
  if (!Cart.count()) return;
  window.location.href = "/static/checkout.html";
});

renderCart();
