/**
 * checkout.js — Demo checkout page (no real payments)
 */

document.getElementById("headerMount").innerHTML = HEADER_HTML;
updateCartBadge();

const items = Cart.get();

// ── Order summary ─────────────────────────────────────────────────────────
const subtotal  = items.reduce((s,i)=>s+i.price*i.qty, 0);
const discount  = subtotal * 0.12;
const total     = subtotal - discount;
const itemCount = items.reduce((s,i)=>s+i.qty, 0);

document.getElementById("coSubtotal").textContent = formatPrice(subtotal);
document.getElementById("coDiscount").textContent = `-${formatPrice(discount)}`;
document.getElementById("coTotal").textContent    = formatPrice(total);

const coItems = document.getElementById("coItems");
if (!items.length) {
  coItems.innerHTML = `<p style="color:var(--ink-soft);font-size:14px;padding:10px 0">Your cart is empty. <a href="/" style="color:var(--blue)">Go Shopping</a></p>`;
} else {
  items.forEach(item => {
    const el = document.createElement("div");
    el.className = "co-item";
    el.innerHTML = `
      <img class="co-item__img" src="${item.image}" alt="${item.name}"
        onerror="this.outerHTML='<div class=&quot;co-item__img&quot; style=&quot;background:#F8F8F8;display:flex;align-items:center;justify-content:center;font-size:24px&quot;>${item.emoji||"📦"}</div>'">
      <div>
        <div class="co-item__name">${item.name}</div>
        <div class="co-item__meta">Qty: ${item.qty}</div>
      </div>
      <div class="co-item__price">${formatPrice(item.price * item.qty)}</div>`;
    coItems.appendChild(el);
  });
}

// ── Redirect empty cart ───────────────────────────────────────────────────
if (!items.length) {
  document.getElementById("placeOrderBtn") && (document.getElementById("placeOrderBtn").disabled = true);
  document.getElementById("continueToPayment") && (document.getElementById("continueToPayment").disabled = true);
}

// ── Delivery type → delivery fee ─────────────────────────────────────────
const deliverySelect = document.getElementById("deliveryType");
const deliveryFees   = { standard: 0, express: 4.99, same: 9.99 };
deliverySelect?.addEventListener("change", () => {
  const fee = deliveryFees[deliverySelect.value] || 0;
  document.getElementById("coDelivery").textContent = fee > 0 ? formatPrice(fee) : "FREE";
  document.getElementById("coDelivery").style.color = fee > 0 ? "var(--ink)" : "var(--green)";
  const newTotal = total + fee;
  document.getElementById("coTotal").textContent = formatPrice(newTotal);
});

// ── Payment method tabs ───────────────────────────────────────────────────
document.querySelectorAll(".pay-method").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".pay-method").forEach(b => {
      b.style.borderColor = "var(--line)";
      b.style.background  = "#fff";
      b.classList.remove("pay-method--active");
    });
    btn.style.borderColor = "var(--blue)";
    btn.style.background  = "var(--blue-soft)";
    btn.classList.add("pay-method--active");

    const method = btn.dataset.method;
    document.getElementById("cardFields").style.display = method === "card" ? "grid" : "none";
    document.getElementById("upiFields").style.display  = method === "upi"  ? "block" : "none";
    document.getElementById("codFields").style.display  = method === "cod"  ? "block" : "none";
  });
});

// ── Card number formatting ────────────────────────────────────────────────
const cardNumberInput = document.getElementById("cardNumber");
cardNumberInput?.addEventListener("input", e => {
  let v = e.target.value.replace(/\D/g,"").slice(0,16);
  e.target.value = v.replace(/(.{4})/g,"$1 ").trim();
});
const cardExpiryInput = document.getElementById("cardExpiry");
cardExpiryInput?.addEventListener("input", e => {
  let v = e.target.value.replace(/\D/g,"").slice(0,4);
  if (v.length >= 2) v = v.slice(0,2)+"/"+v.slice(2);
  e.target.value = v;
});

// ── Step 1: continue to payment ───────────────────────────────────────────
document.getElementById("continueToPayment")?.addEventListener("click", () => {
  const required = ["firstName","lastName","email","phone","pincode","address","city"];
  let valid = true;
  required.forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    if (!el.value.trim()) { el.classList.add("error"); valid = false; }
    else el.classList.remove("error");
  });
  if (!valid) {
    alert("Please fill in all required fields.");
    return;
  }
  // Advance steps
  document.getElementById("step2").classList.replace("step--active","step--done");
  document.getElementById("step2").querySelector(".step__num").textContent = "✓";
  document.getElementById("step3").classList.add("step--active");
  document.getElementById("line23").classList.add("step__line--done");

  document.getElementById("deliveryPanel").style.opacity = "0.6";
  document.getElementById("deliveryPanel").style.pointerEvents = "none";
  document.getElementById("paymentPanel").style.display = "block";
  document.getElementById("paymentPanel").scrollIntoView({behavior:"smooth"});
});

// ── Step 2: place order ───────────────────────────────────────────────────
document.getElementById("placeOrderBtn")?.addEventListener("click", () => {
  if (!items.length) { alert("Your cart is empty."); return; }

  const method = document.querySelector(".pay-method--active")?.dataset.method || "card";
  if (method === "card") {
    const cn = document.getElementById("cardNumber")?.value.replace(/\s/g,"");
    const ex = document.getElementById("cardExpiry")?.value;
    const cv = document.getElementById("cardCvv")?.value;
    const nm = document.getElementById("cardName")?.value;
    if (!cn||cn.length<12||!ex||!cv||!nm) {
      alert("Please enter complete card details.");
      return;
    }
  } else if (method === "upi") {
    const upi = document.getElementById("upiId")?.value;
    if (!upi||!upi.includes("@")) { alert("Please enter a valid UPI ID."); return; }
  }

  // Advance steps
  document.getElementById("step3").classList.replace("step--active","step--done");
  document.getElementById("step3").querySelector(".step__num").textContent = "✓";
  document.getElementById("step4").classList.add("step--active","step--done");
  document.getElementById("step4").querySelector(".step__num").textContent = "✓";
  document.getElementById("line34").classList.add("step__line--done");

  const orderId = "PH-" + Date.now().toString(36).toUpperCase() + "-" + Math.random().toString(36).slice(2,6).toUpperCase();
  const name    = `${document.getElementById("firstName")?.value} ${document.getElementById("lastName")?.value}`.trim();
  const addr    = `${document.getElementById("address")?.value}, ${document.getElementById("city")?.value}`;
  const delivType = deliverySelect?.options[deliverySelect?.selectedIndex]?.text || "Standard";

  document.getElementById("successOrderId").textContent = `Order ID: ${orderId}`;
  document.getElementById("successDeliveryInfo").innerHTML = `
    <b>Delivering to:</b> ${name || "Customer"}<br>
    <b>Address:</b> ${addr}<br>
    <b>Delivery:</b> ${delivType}<br>
    <b>Payment:</b> ${method === "card" ? "Credit/Debit Card" : method === "upi" ? "UPI" : "Cash on Delivery"}<br>
    <b>Items:</b> ${itemCount} item${itemCount !== 1 ? "s" : ""}<br>
    <b>Amount paid:</b> ${formatPrice(total)}`;

  Cart.clear();
  updateCartBadge();

  document.getElementById("successOverlay").style.display = "block";
  document.getElementById("successOverlay").scrollTop = 0;
  window.scrollTo(0, 0);
});
