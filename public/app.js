function detectInitialSlug() {
  const pathMatch = window.location.pathname.match(/^\/r\/([a-zA-Z0-9_-]+)/);
  if (pathMatch && pathMatch[1]) return pathMatch[1].toLowerCase();
  const params = new URLSearchParams(window.location.search);
  return (params.get('r') || '').trim().toLowerCase();
}

const state = {
  step: 'menu', // 'menu' | 'details' | 'payment' | 'receipt'
  selectedSlug: detectInitialSlug(),
  restaurants: [],
  info: null,
  menu: [],
  category: 'ALL',
  cart: new Map(), // id -> qty
  serviceType: 'dine_in',
  paymentMethod: 'telebirr',
  timeSlot: 'አሁን',
  activeOrder: null,
  activeOrderId: localStorage.getItem('mesaye_active_order_id') || '',
  activeOrderStream: null
};

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatEthiopianTime(raw) {
  if (!raw) return '';
  const str = String(raw).trim();
  if (str.includes('ሰዓት') || str.includes('አሁን')) return str;
  let h24 = null;
  let mm = '00';
  const ampmMatch = str.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  if (ampmMatch) {
    h24 = parseInt(ampmMatch[1], 10) % 12;
    if (ampmMatch[3].toUpperCase() === 'PM') h24 += 12;
    mm = ampmMatch[2];
  } else {
    const m24 = str.match(/^(\d{1,2}):(\d{2})/);
    if (m24) {
      h24 = parseInt(m24[1], 10);
      mm = m24[2];
    }
  }
  if (h24 === null || Number.isNaN(h24)) return str;
  const period = h24 < 6 ? 'ሌሊት' : (h24 < 12 ? 'ጠዋት' : (h24 < 18 ? 'ቀን' : 'ምሽት'));
  const ethHour = ((h24 + 6) % 12) || 12;
  return `${period} ${ethHour}:${mm} ሰዓት`;
}

const step1View = document.getElementById('step1View');
const step2View = document.getElementById('step2View');
const step3View = document.getElementById('step3View');
const receiptView = document.getElementById('receiptView');
const stepperBar = document.getElementById('stepperBar');
const pillStep1 = document.getElementById('pillStep1');
const pillStep2 = document.getElementById('pillStep2');
const pillStep3 = document.getElementById('pillStep3');

const custNameInput = document.getElementById('custNameInput');
const custPhoneInput = document.getElementById('custPhoneInput');
const custOfficeInput = document.getElementById('custOfficeInput');
const custNoteInput = document.getElementById('custNoteInput');
const paymentRefInput = document.getElementById('paymentRefInput');
const step2ErrBox = document.getElementById('step2ErrBox');
const orderErrBox = document.getElementById('orderErrBox');
const placeOrderBtn = document.getElementById('placeOrderBtn');
const officeFieldWrap = document.getElementById('officeFieldWrap');
const toggleOptionalBtn = document.getElementById('toggleOptionalBtn');
const optionalFieldsWrap = document.getElementById('optionalFieldsWrap');

if (custNameInput) custNameInput.value = localStorage.getItem('mesaye_name') || '';
if (custPhoneInput) custPhoneInput.value = localStorage.getItem('mesaye_phone') || '';
if (custOfficeInput) custOfficeInput.value = localStorage.getItem('mesaye_office') || '';
const lookupPhoneInput = document.getElementById('lookupPhoneInput');
if (lookupPhoneInput && custPhoneInput && custPhoneInput.value) {
  lookupPhoneInput.value = custPhoneInput.value;
}

function goToStep(nextStep) {
  state.step = nextStep;
  if (step1View) step1View.style.display = nextStep === 'menu' ? 'block' : 'none';
  if (step2View) step2View.style.display = nextStep === 'details' ? 'block' : 'none';
  if (step3View) step3View.style.display = nextStep === 'payment' ? 'block' : 'none';
  if (receiptView) receiptView.style.display = nextStep === 'receipt' ? 'block' : 'none';
  if (stepperBar) stepperBar.style.display = nextStep === 'receipt' ? 'none' : 'flex';

  if (pillStep1 && pillStep2 && pillStep3) {
    pillStep1.className = 'step-pill ' + (nextStep === 'menu' ? 'active' : 'done');
    pillStep2.className = 'step-pill ' + (nextStep === 'details' ? 'active' : (nextStep === 'payment' ? 'done' : ''));
    pillStep3.className = 'step-pill ' + (nextStep === 'payment' ? 'active' : '');
  }

  renderActiveMiniBar();
  renderCartSummary();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function renderActiveMiniBar() {
  const bar = document.getElementById('activeMiniBar');
  const txt = document.getElementById('activeMiniText');
  if (!bar || !txt) return;
  if (state.activeOrder && state.step !== 'receipt') {
    txt.textContent = `🧾 የዛሬ ትዕዛዝ: ${state.activeOrder.pickupCode} (${state.activeOrder.restaurantName || ''})`;
    bar.style.display = 'flex';
  } else {
    bar.style.display = 'none';
  }
}

function syncOfficeVisibility() {
  if (officeFieldWrap) {
    officeFieldWrap.style.display = state.serviceType === 'delivery' ? 'block' : 'none';
  }
}
syncOfficeVisibility();

if (toggleOptionalBtn && optionalFieldsWrap) {
  toggleOptionalBtn.addEventListener('click', () => {
    const isHidden = optionalFieldsWrap.style.display === 'none';
    optionalFieldsWrap.style.display = isHidden ? 'grid' : 'none';
    toggleOptionalBtn.textContent = isHidden
      ? '− ደብቅ'
      : '+ ስልክ / ማስታወሻ';
  });
}

async function loadPublicInfo() {
  try {
    const qs = state.selectedSlug ? `?r=${encodeURIComponent(state.selectedSlug)}` : '';
    const res = await fetch(`/api/public/info${qs}`);
    const data = await res.json();
    if (!data || !data.success) return;
    state.restaurants = Array.isArray(data.restaurants) ? data.restaurants : [];
    state.info = data.info;
    if (!state.selectedSlug && state.info && state.info.slug) {
      state.selectedSlug = state.info.slug;
    }
    state.menu = Array.isArray(data.menu) ? data.menu : [];
    renderHotelsDirectory();
    renderHeader();
    renderPaymentBox();
    renderTimeSlots();
    renderMenu();
    renderCartSummary();
  } catch (e) { }
}

function renderHotelsDirectory() {
  const dirCard = document.getElementById('hotelDirectoryCard');
  const grid = document.getElementById('hotelGrid');
  const countEl = document.getElementById('hotelCountEl');
  const showDir = new URLSearchParams(window.location.search).get('directory') === '1';

  // Standalone single-hotel mode by default: never mix multiple hotels on one ordering page.
  if (dirCard) dirCard.style.display = showDir ? 'block' : 'none';
  if (!showDir) return;

  if (countEl) countEl.textContent = state.restaurants.length;
  if (!grid) return;

  if (state.restaurants.length === 0) {
    grid.innerHTML = '<div style="color:#71717a; font-size:13px;">ገና የተመዘገበ ሆቴል የለም</div>';
    return;
  }

  grid.innerHTML = state.restaurants.map(r => {
    const isSel = state.info && r.slug === state.info.slug;
    return `
      <button type="button" class="hotel-card ${isSel ? 'active' : ''}" data-slug="${escapeHtml(r.slug)}">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
          <strong style="font-size:13.5px; color:#18181b;">🏨 ${escapeHtml(r.name)}</strong>
          ${isSel ? '<span style="font-size:11px; font-weight:800; color:#1e3a8a;">✓</span>' : ''}
        </div>
        <div style="font-size:11.5px; color:#71717a; margin-top:2px;">📍 ${escapeHtml(r.area || 'አዲስ አበባ')} • ${r.menuCount} ምግብ</div>
      </button>
    `;
  }).join('');

  grid.querySelectorAll('.hotel-card[data-slug]').forEach(btn => {
    btn.addEventListener('click', () => {
      const nextSlug = btn.getAttribute('data-slug');
      if (!nextSlug || nextSlug === state.selectedSlug) return;
      state.selectedSlug = nextSlug;
      state.cart.clear();
      state.timeSlot = '';
      if (window.history && window.history.replaceState) {
        window.history.replaceState({}, '', `/r/${encodeURIComponent(nextSlug)}`);
      }
      loadPublicInfo();
renderRecentOrders();
    });
  });
}

function renderHeader() {
  const info = state.info;
  if (!info) return;
  const nameEl = document.getElementById('restNameEl');
  const subEl = document.getElementById('restSubEl');
  const cutoffPill = document.getElementById('cutoffPill');
  const eatClockEl = document.getElementById('eatClockEl');
  const deliveryBtn = document.getElementById('deliverySvcBtn');
  const menuHotelBadge = document.getElementById('menuHotelBadge');
  const kitchenLinkEl = document.getElementById('kitchenLinkEl');

  const shortRestName = String(info.restaurantName || '').replace(/\s*\([^)]*\)\s*/g, ' ').trim();
  if (nameEl) nameEl.textContent = `🍽️ ${shortRestName}`;
  if (subEl) subEl.textContent = '';
  if (menuHotelBadge) menuHotelBadge.textContent = shortRestName;
  if (eatClockEl) eatClockEl.textContent = '';
  if (kitchenLinkEl) kitchenLinkEl.href = `/kitchen.html?r=${encodeURIComponent(info.slug)}`;
  if (deliveryBtn) {
    deliveryBtn.textContent = info.deliveryFee > 0
      ? `🛵 ቢሮ (+${info.deliveryFee})`
      : '🛵 ቢሮ';
  }

  if (cutoffPill) {
    const cutoffAm = formatEthiopianTime(info.cutoffTime);
    if (!info.acceptingOrders) {
      cutoffPill.textContent = `🔒 ተዘግቷል (${cutoffAm})`;
      cutoffPill.classList.add('closed');
    } else {
      cutoffPill.textContent = `⏰ እስከ ${cutoffAm}`;
      cutoffPill.classList.remove('closed');
    }
  }

  const preQ = document.getElementById('preOrderQueueBanner');
  if (preQ) {
    const qCount = Number(info.activeQueueCount || 0);
    preQ.textContent = qCount === 0
      ? '🔥 አሁን ወረፋ የለም — ቀድመው ይዘዙ (1ኛ ይሆናሉ)'
      : `⏳ አሁን ከፊትዎ ${qCount} ሰው / ትዕዛዝ ወረፋ ላይ አለ`;
    preQ.style.display = 'block';
  }

  // Show only categories present in the hotel's menu (plus ALL)
  const presentCats = new Set((state.menu || []).map(m => m.category));
  if (state.category !== 'ALL' && !presentCats.has(state.category)) {
    state.category = 'ALL';
  }
  document.querySelectorAll('#catTabs .cat-tab').forEach(btn => {
    const cat = btn.getAttribute('data-cat');
    btn.style.display = (cat === 'ALL' || presentCats.has(cat)) ? '' : 'none';
    btn.classList.toggle('active', cat === state.category);
  });
}

function renderPaymentBox() {
  const info = state.info;
  if (!info) return;
  const cashBtn = document.getElementById('cashMethodBtn');
  if (cashBtn) cashBtn.style.display = info.allowCash ? 'inline-block' : 'none';
  if (!info.allowCash && state.paymentMethod === 'cash') {
    state.paymentMethod = 'telebirr';
  }
  document.querySelectorAll('#paymentMethodGroup .choice-pill').forEach(b => {
    b.classList.toggle('active', b.getAttribute('data-pay') === state.paymentMethod);
  });

  const instrBox = document.getElementById('payInstructionBox');
  const refWrap = document.getElementById('paymentRefWrap');
  const acctLabel = document.getElementById('payAccountLabel');
  const acctNum = document.getElementById('payAccountNumber');

  if (state.paymentMethod === 'cash') {
    if (instrBox) instrBox.style.display = 'none';
    if (refWrap) refWrap.style.display = 'none';
  } else {
    if (instrBox) instrBox.style.display = 'flex';
    if (refWrap) refWrap.style.display = 'block';
    if (state.paymentMethod === 'cbe') {
      if (acctLabel) acctLabel.textContent = 'CBE';
      if (acctNum) acctNum.textContent = info.cbeAccount || info.telebirrNumber || info.phone || '—';
    } else {
      if (acctLabel) acctLabel.textContent = 'Telebirr';
      if (acctNum) acctNum.textContent = info.telebirrNumber || info.phone || '—';
    }
  }
}

function renderTimeSlots() {
  if (!state.timeSlot) state.timeSlot = 'አሁን';
}

function renderMenu() {
  const grid = document.getElementById('menuGrid');
  if (!grid) return;
  const items = state.category === 'ALL'
    ? state.menu
    : state.menu.filter(m => m.category === state.category);

  if (items.length === 0) {
    grid.innerHTML = '<div style="color:#71717a; font-size:13px;">በዚህ ምድብ ምግብ የለም</div>';
    return;
  }

  grid.innerHTML = items.map(item => {
    const qty = state.cart.get(item.id) || 0;
    const isSoldOut = item.available === false;
    const shortName = String(item.name || '').replace(/\s*\([^)]*\)\s*/g, ' ').trim();
    return `
      <div class="menu-item ${qty > 0 ? 'in-cart' : ''} ${isSoldOut ? 'sold-out' : ''}">
        <div class="item-top">
          <div class="item-emoji">${escapeHtml(item.emoji || '🍽️')}</div>
          <div class="item-name">${escapeHtml(shortName)}</div>
        </div>
        <div class="item-bottom">
          <div class="item-price">${Number(item.price).toLocaleString()} ETB</div>
          ${isSoldOut
            ? '<span style="font-size:11px; font-weight:700; color:#b91c1c; background:#fef2f2; padding:4px 8px; border-radius:999px;">አልቋል</span>'
            : qty === 0
              ? `<button type="button" class="qty-btn add" data-add="${escapeHtml(item.id)}">+</button>`
              : `<div class="qty-controls">
                  <button type="button" class="qty-btn" data-dec="${escapeHtml(item.id)}">−</button>
                  <span class="qty-val">${qty}</span>
                  <button type="button" class="qty-btn" data-inc="${escapeHtml(item.id)}">+</button>
                </div>`
          }
        </div>
      </div>
    `;
  }).join('');

  grid.querySelectorAll('[data-add], [data-inc]').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-add') || btn.getAttribute('data-inc');
      const cur = state.cart.get(id) || 0;
      if (cur < 30) state.cart.set(id, cur + 1);
      renderMenu();
      renderCartSummary();
    });
  });

  grid.querySelectorAll('[data-dec]').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-dec');
      const cur = state.cart.get(id) || 0;
      if (cur <= 1) state.cart.delete(id);
      else state.cart.set(id, cur - 1);
      renderMenu();
      renderCartSummary();
    });
  });
}

function getCartDetails() {
  const lines = [];
  let subtotal = 0;
  let totalQty = 0;
  for (const [id, qty] of state.cart.entries()) {
    const item = state.menu.find(m => m.id === id);
    if (!item || item.available === false) continue;
    subtotal += item.price * qty;
    totalQty += qty;
    lines.push({ item, qty, lineTotal: item.price * qty });
  }
  const deliveryFee = (state.serviceType === 'delivery' && totalQty > 0 && state.info)
    ? (Number(state.info.deliveryFee) || 0)
    : 0;
  return { lines, totalQty, subtotal, deliveryFee, total: subtotal + deliveryFee };
}

function renderCartSummary() {
  const box = document.getElementById('cartSummaryBox');
  const stickyBar = document.getElementById('stickyCartBar');
  const stickyText = document.getElementById('stickyCartText');
  const step2MiniTotal = document.getElementById('step2MiniTotal');
  const details = getCartDetails();

  if (step2MiniTotal) {
    step2MiniTotal.textContent = details.totalQty > 0 ? `${details.totalQty} ምግብ • ${details.total.toLocaleString()} ETB` : '';
  }

  if (box && details.totalQty > 0) {
    box.innerHTML = `
      ${details.lines.map(l => `
        <div style="display:flex; justify-content:space-between; font-size:13px; margin-bottom:3px;">
          <span>${l.qty}× ${escapeHtml(l.item.name)}</span>
          <strong>${l.lineTotal.toLocaleString()} ETB</strong>
        </div>
      `).join('')}
      ${details.deliveryFee > 0 ? `
        <div style="display:flex; justify-content:space-between; font-size:12px; color:#71717a; margin-top:4px;">
          <span>🛵 Delivery</span>
          <strong>+${details.deliveryFee.toLocaleString()} ETB</strong>
        </div>` : ''}
      <div style="border-top:1px solid #e4e4e7; margin-top:6px; padding-top:6px; display:flex; justify-content:space-between; font-size:15px; font-weight:800; color:#1e3a8a;">
        <span>ጠቅላላ</span>
        <span>${details.total.toLocaleString()} ETB</span>
      </div>
    `;
  }

  if (stickyBar && stickyText) {
    const stickyItems = document.getElementById('stickyCartItems');
    if (stickyItems) {
      stickyItems.innerHTML = details.lines.map(l => {
        const shortName = String(l.item.name || '').replace(/\s*\([^)]*\)\s*/g, ' ').trim();
        return `<span class="order-pill">${l.qty}× ${escapeHtml(shortName)} • ${l.lineTotal.toLocaleString()} ETB</span>`;
      }).join('');
    }
    stickyText.textContent = `${details.total.toLocaleString()} ETB`;
    stickyBar.style.display = (state.step === 'menu' && details.totalQty > 0) ? 'flex' : 'none';
  }
  const step2OrderSummary = document.getElementById('step2OrderSummary');
  if (step2OrderSummary) {
    if (details.totalQty > 0) {
      step2OrderSummary.innerHTML = `
        ${details.lines.map(l => {
          const shortName = String(l.item.name || '').replace(/\s*\([^)]*\)\s*/g, ' ').trim();
          return `<div style="display:flex; justify-content:space-between; margin-bottom:2px;"><span>${l.qty}× ${escapeHtml(shortName)}</span><strong>${l.lineTotal.toLocaleString()} ETB</strong></div>`;
        }).join('')}
        ${details.deliveryFee > 0 ? `<div style="display:flex; justify-content:space-between; font-size:12px; color:#52525b; margin-top:3px;"><span>🛵 Delivery</span><strong>+${details.deliveryFee.toLocaleString()} ETB</strong></div>` : ''}
        <div style="border-top:1px solid #cbd5e1; margin-top:6px; padding-top:6px; display:flex; justify-content:space-between; font-size:15px; font-weight:800; color:#1e3a8a;">
          <span>ጠቅላላ</span>
          <span>${details.total.toLocaleString()} ETB</span>
        </div>
      `;
      step2OrderSummary.style.display = 'block';
    } else {
      step2OrderSummary.style.display = 'none';
    }
  }
  const menuBottomNextRow = document.getElementById('menuBottomNextRow');
  const menuBottomNextBtn = document.getElementById('menuBottomNextBtn');
  if (menuBottomNextRow) {
    menuBottomNextRow.style.display = (state.step === 'menu' && details.totalQty > 0) ? 'flex' : 'none';
  }
  if (menuBottomNextBtn && details.totalQty > 0) {
    menuBottomNextBtn.textContent = `ቀጥል • ${details.total.toLocaleString()} ETB →`;
  }
  const goToStep3BtnEl = document.getElementById('goToStep3Btn');
  if (goToStep3BtnEl) {
    goToStep3BtnEl.textContent = details.totalQty > 0
      ? `ቀጥል • ${details.total.toLocaleString()} ETB →`
      : 'ቀጥል →';
  }
  if (placeOrderBtn && !placeOrderBtn.disabled) {
    placeOrderBtn.textContent = details.totalQty > 0
      ? `ትዕዛዝ ላክ • ${details.total.toLocaleString()} ETB`
      : 'ትዕዛዝ ላክ';
  }
}

document.querySelectorAll('#catTabs .cat-tab').forEach(btn => {
  btn.addEventListener('click', () => {
    state.category = btn.getAttribute('data-cat') || 'ALL';
    document.querySelectorAll('#catTabs .cat-tab').forEach(b => b.classList.toggle('active', b === btn));
    renderMenu();
  });
});

document.querySelectorAll('#serviceTypeGroup .choice-pill').forEach(btn => {
  btn.addEventListener('click', () => {
    state.serviceType = btn.getAttribute('data-svc') || 'dine_in';
    document.querySelectorAll('#serviceTypeGroup .choice-pill').forEach(b => b.classList.toggle('active', b === btn));
    syncOfficeVisibility();
    renderCartSummary();
  });
});

document.querySelectorAll('#paymentMethodGroup .choice-pill').forEach(btn => {
  btn.addEventListener('click', () => {
    state.paymentMethod = btn.getAttribute('data-pay') || 'telebirr';
    renderPaymentBox();
  });
});

// Wizard navigation buttons
const scrollToCheckoutBtn = document.getElementById('scrollToCheckoutBtn');
if (scrollToCheckoutBtn) {
  scrollToCheckoutBtn.addEventListener('click', () => {
    if (getCartDetails().totalQty === 0) return;
    goToStep('details');
  });
}

const menuBottomNextBtn = document.getElementById('menuBottomNextBtn');
if (menuBottomNextBtn) {
  menuBottomNextBtn.addEventListener('click', () => {
    if (getCartDetails().totalQty === 0) return;
    goToStep('details');
  });
}

const backToStep1Btn = document.getElementById('backToStep1Btn');
if (backToStep1Btn) {
  backToStep1Btn.addEventListener('click', () => goToStep('menu'));
}

const goToStep3Btn = document.getElementById('goToStep3Btn');
if (goToStep3Btn) {
  goToStep3Btn.addEventListener('click', () => {
    if (step2ErrBox) step2ErrBox.style.display = 'none';
    const name = custNameInput ? custNameInput.value.trim() : '';
    const office = custOfficeInput ? custOfficeInput.value.trim() : '';
    if (name.length < 2) {
      if (step2ErrBox) {
        step2ErrBox.textContent = 'እባክዎ ስምዎን ያስገቡ';
        step2ErrBox.style.display = 'block';
      }
      return;
    }
    if (state.serviceType === 'delivery' && office.length < 2) {
      if (step2ErrBox) {
        step2ErrBox.textContent = 'ለቢሮ Delivery የቢሮ / ሕንፃ ስም ያስገቡ';
        step2ErrBox.style.display = 'block';
      }
      return;
    }
    goToStep('payment');
  });
}

const backToStep2Btn = document.getElementById('backToStep2Btn');
if (backToStep2Btn) {
  backToStep2Btn.addEventListener('click', () => goToStep('details'));
}

const viewReceiptBtn = document.getElementById('viewReceiptBtn');
if (viewReceiptBtn) {
  viewReceiptBtn.addEventListener('click', () => {
    if (state.activeOrder) {
      renderActiveOrder(state.activeOrder);
      goToStep('receipt');
    }
  });
}

const newOrderBtn = document.getElementById('newOrderBtn');
if (newOrderBtn) {
  newOrderBtn.addEventListener('click', () => goToStep('menu'));
}

const copyPayAcctBtn = document.getElementById('copyPayAcctBtn');
if (copyPayAcctBtn) {
  copyPayAcctBtn.addEventListener('click', () => {
    const val = document.getElementById('payAccountNumber')?.textContent || '';
    if (!val || val === '—') return;
    navigator.clipboard.writeText(val).then(() => {
      copyPayAcctBtn.textContent = '✅ ተቀድቷል';
      setTimeout(() => { copyPayAcctBtn.textContent = '📋 Copy'; }, 1500);
    });
  });
}

function renderActiveOrder(order) {
  const body = document.getElementById('activeOrderBody');
  if (!body || !order) return;
  state.activeOrder = order;
  renderActiveMiniBar();

  const statusMeta = {
    AWAITING_PAYMENT: { label: '💳 ክፍያዎ በመረጋገጥ ላይ ነው — ሲረጋገጥ ወጥ ቤት ይገባል', color: '#b45309' },
    PENDING: { label: '✅ ክፍያ ተረጋግጧል — ወጥ ቤት ተቀብሎታል', color: '#0369a1' },
    PREPARING: { label: '👨‍🍳 ምግብዎ እየተሠራ ነው!', color: '#1d4ed8' },
    READY: { label: '🎉 ተዘጋጅቷል — አሁን መረከብ ይችላሉ!', color: '#1e3a8a' },
    COMPLETED: { label: '🍽️ ተረክበዋል — መልካም ምግብ!', color: '#52525b' },
    PAYMENT_REJECTED: { label: '❌ ክፍያው ስላልተገኘ ትዕዛዙ ውድቅ ሆኗል', color: '#b91c1c' },
    CANCELLED: { label: '❌ ትዕዛዙ ተሰርዟል', color: '#b91c1c' }
  };
  const meta = statusMeta[order.status] || statusMeta.AWAITING_PAYMENT;
  const svcText = order.serviceType === 'delivery'
    ? `🛵 ቢሮ (${escapeHtml(order.officeName || '')})`
    : (order.serviceType === 'takeaway' ? '🥡 ይዞ መሄድ' : '🪑 ቦታ ላይ');
  const payLabel = order.paymentMethod === 'cash'
    ? '💵 እዚያው (Cash)'
    : `${(order.paymentMethod || 'telebirr').toUpperCase()}`;

  const stepIndexMap = {
    AWAITING_PAYMENT: 0,
    PENDING: 1,
    PREPARING: 2,
    READY: 3,
    COMPLETED: 4
  };
  const curIdx = stepIndexMap[order.status];
  const isCancelled = order.status === 'PAYMENT_REJECTED' || order.status === 'CANCELLED';
  const progLabels = ['1. ክፍያ', '2. ተቀብሏል', '3. እየተሠራ', '4. ዝግጁ'];

  const progressHtml = isCancelled
    ? `<div style="padding:10px 16px; background:#fef2f2; color:#b91c1c; font-size:13px; font-weight:800; border-bottom:1px solid #fecaca;">${meta.label}</div>`
    : `<div class="receipt-progress">
        ${progLabels.map((lbl, idx) => {
          const cls = curIdx > idx ? 'done' : (curIdx === idx ? 'current' : '');
          return `<div class="prog-step ${cls}">${lbl}</div>`;
        }).join('')}
      </div>`;

  const shortRest = String(order.restaurantName || '').replace(/\s*\([^)]*\)\s*/g, ' ').trim();
  const itemsSummary = (order.items || []).map(i => {
    const shortName = String(i.name || '').replace(/\s*\([^)]*\)\s*/g, ' ').trim();
    return `${Number(i.qty || 1)}× ${escapeHtml(shortName)}`;
  }).join(' • ');

  body.innerHTML = `
    <div style="text-align:center; padding: 14px 10px;">
      <div style="font-size:13px; font-weight:700; color:#6b7280;">${escapeHtml(shortRest)}</div>
      <div style="font-size:11.5px; font-weight:700; color:#6b7280; margin-top:10px;">የተራ / መረከቢያ ቁጥር</div>
      <div style="display:inline-block; margin:6px 0 8px; background:#1e3a8a; color:#ffffff; font-size:32px; font-weight:900; padding:10px 26px; border-radius:12px; letter-spacing:0.06em;">
        ${escapeHtml(order.pickupCode)}
      </div>
      <div style="font-size:12px; color:#6b7280;">ምግብዎን ሲረከቡ ይህን ቁጥር ያሳዩ</div>

      <div style="margin:16px 0 12px;">
        ${progressHtml}
      </div>

      <div style="font-size:15px; font-weight:800; color:${meta.color}; padding:10px 12px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px;">
        ${meta.label}
      </div>

      ${['AWAITING_PAYMENT', 'PENDING', 'PREPARING'].includes(order.status) && order.queuePosition ? `
      <div style="margin-top:8px; font-size:13.5px; font-weight:800; color:#1e3a8a; background:#eff6ff; border:1px solid #bfdbfe; border-radius:9px; padding:8px 12px;">
        ${order.ordersAhead === 0
          ? '🔥 አሁን ከፊትዎ ማንም የለም! (1ኛ ነዎት)'
          : `⏳ ከፊትዎ <strong>${order.ordersAhead}</strong> ሰው / ትዕዛዝ አለ (${order.queuePosition}ኛ ነዎት)`}
      </div>` : ''}

      <div style="margin-top:12px; font-size:13px; color:#374151; font-weight:600;">
        ${itemsSummary} • <strong style="color:#1e3a8a;">${Number(order.total).toLocaleString()} ETB</strong>
      </div>
    </div>
  `;

  saveRecentOrder(order, itemsSummary);
  renderRecentOrders();
}

const SHORT_STATUS_LABELS = {
  AWAITING_PAYMENT: '💳 ክፍያ',
  PENDING: '⏳ ተቀብሏል',
  PREPARING: '👨‍🍳 እየተሠራ',
  READY: '✅ ዝግጁ',
  COMPLETED: '📦 ተረክቧል',
  PAYMENT_REJECTED: '❌ ውድቅ',
  CANCELLED: '❌ ተሰርዟል'
};

function getRecentOrders() {
  try {
    const raw = localStorage.getItem('mesaye_recent_orders');
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch (e) {
    return [];
  }
}

let recentPage = 1;
const RECENT_PAGE_SIZE = 5;

function saveRecentOrder(order, itemsSummary) {
  if (!order || !order.id) return;
  const list = getRecentOrders().filter(x => x.id !== order.id);
  list.unshift({
    id: order.id,
    pickupCode: order.pickupCode,
    itemsSummary: itemsSummary || '',
    total: Number(order.total || 0),
    status: order.status || 'AWAITING_PAYMENT'
  });
  try {
    localStorage.setItem('mesaye_recent_orders', JSON.stringify(list.slice(0, 30)));
  } catch (e) { }
  recentPage = 1;
}

function renderRecentOrders() {
  const card = document.getElementById('recentOrdersCard');
  const listEl = document.getElementById('recentOrdersList');
  const countEl = document.getElementById('recentOrdersCount');
  const pagerEl = document.getElementById('recentOrdersPager');
  const pageInfoEl = document.getElementById('recentPageInfo');
  const prevBtn = document.getElementById('recentPrevBtn');
  const nextBtn = document.getElementById('recentNextBtn');
  if (!card || !listEl) return;
  const list = getRecentOrders();
  if (list.length === 0) {
    card.style.display = 'none';
    return;
  }
  card.style.display = 'block';
  if (countEl) countEl.textContent = list.length;

  const totalPages = Math.max(1, Math.ceil(list.length / RECENT_PAGE_SIZE));
  if (recentPage > totalPages) recentPage = totalPages;
  if (recentPage < 1) recentPage = 1;
  const start = (recentPage - 1) * RECENT_PAGE_SIZE;
  const pageItems = list.slice(start, start + RECENT_PAGE_SIZE);

  listEl.innerHTML = pageItems.map(o => `
    <button type="button" data-recent-id="${escapeHtml(o.id)}" style="display:flex; justify-content:space-between; align-items:center; gap:8px; width:100%; text-align:left; background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:9px 12px; cursor:pointer;">
      <div style="min-width:0;">
        <span style="display:inline-block; background:#1e3a8a; color:#fff; font-weight:800; font-size:12px; padding:2px 8px; border-radius:6px; margin-right:6px;">${escapeHtml(o.pickupCode)}</span>
        <span style="font-size:12.5px; font-weight:700; color:#18181b;">${escapeHtml(o.itemsSummary)}</span>
      </div>
      <div style="flex-shrink:0; text-align:right;">
        <div style="font-size:12px; font-weight:800; color:#1e3a8a;">${Number(o.total || 0).toLocaleString()} ETB</div>
        <div style="font-size:11px; font-weight:700; color:#52525b;">${SHORT_STATUS_LABELS[o.status] || escapeHtml(o.status)}</div>
      </div>
    </button>
  `).join('');

  if (pagerEl && pageInfoEl && prevBtn && nextBtn) {
    pagerEl.style.display = totalPages > 1 ? 'flex' : 'none';
    pageInfoEl.textContent = `${recentPage} / ${totalPages}`;
    prevBtn.disabled = recentPage <= 1;
    nextBtn.disabled = recentPage >= totalPages;
    prevBtn.style.opacity = prevBtn.disabled ? '0.45' : '1';
    nextBtn.style.opacity = nextBtn.disabled ? '0.45' : '1';
    if (!pagerEl.dataset.bound) {
      pagerEl.dataset.bound = '1';
      prevBtn.addEventListener('click', () => {
        if (recentPage > 1) { recentPage -= 1; renderRecentOrders(); }
      });
      nextBtn.addEventListener('click', () => {
        recentPage += 1;
        renderRecentOrders();
      });
    }
  }

  listEl.querySelectorAll('[data-recent-id]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-recent-id');
      if (!id) return;
      try {
        const res = await fetch(`/api/orders/${encodeURIComponent(id)}`);
        const d = await res.json();
        if (d && d.success && d.order) {
          renderActiveOrder(d.order);
          subscribeToOrder(d.order.id);
          goToStep('receipt');
        } else {
          alert('ይህ ትዕዛዝ በሰርቨሩ ላይ አልተገኘም');
        }
      } catch (e) { }
    });
  });
}

function subscribeToOrder(orderId) {
  if (!orderId) return;
  state.activeOrderId = orderId;
  localStorage.setItem('mesaye_active_order_id', orderId);
  if (state.activeOrderStream) {
    state.activeOrderStream.close();
    state.activeOrderStream = null;
  }
  const es = new EventSource(`/api/orders/${encodeURIComponent(orderId)}/stream`);
  es.addEventListener('order_status', (ev) => {
    try {
      const order = JSON.parse(ev.data);
      renderActiveOrder(order);
    } catch (e) { }
  });
  es.onerror = () => { };
  state.activeOrderStream = es;
}

if (placeOrderBtn) {
  placeOrderBtn.addEventListener('click', async () => {
    if (orderErrBox) orderErrBox.style.display = 'none';
    const details = getCartDetails();
    if (details.totalQty === 0) {
      goToStep('menu');
      return;
    }

    const customerName = custNameInput ? custNameInput.value.trim() : '';
    const customerPhone = custPhoneInput ? custPhoneInput.value.trim() : '';
    const officeName = custOfficeInput ? custOfficeInput.value.trim() : '';
    const paymentRef = paymentRefInput ? paymentRefInput.value.trim() : '';
    const note = custNoteInput ? custNoteInput.value.trim() : '';

    placeOrderBtn.disabled = true;
    placeOrderBtn.textContent = '⏳ በመላክ ላይ...';
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          restaurantSlug: state.selectedSlug,
          customerName,
          customerPhone,
          officeName,
          serviceType: state.serviceType,
          timeSlot: state.timeSlot,
          paymentMethod: state.paymentMethod,
          paymentRef,
          note,
          items: details.lines.map(l => ({ id: l.item.id, qty: l.qty }))
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error((data && data.message) || 'ትዕዛዝ መላክ አልተቻለም');
      }

      localStorage.setItem('mesaye_name', customerName);
      localStorage.setItem('mesaye_phone', customerPhone);
      localStorage.setItem('mesaye_office', officeName);
      if (lookupPhoneInput) lookupPhoneInput.value = customerPhone;

      state.cart.clear();
      if (custNoteInput) custNoteInput.value = '';
      if (paymentRefInput) paymentRefInput.value = '';
      renderMenu();
      renderActiveOrder(data.order);
      subscribeToOrder(data.order.id);
      goToStep('receipt');
    } catch (err) {
      if (orderErrBox) {
        orderErrBox.textContent = err.message;
        orderErrBox.style.display = 'block';
      }
    } finally {
      placeOrderBtn.disabled = false;
      placeOrderBtn.textContent = '✅ ትዕዛዝ ላክ';
    }
  });
}

const lookupPhoneBtn = document.getElementById('lookupPhoneBtn');
if (lookupPhoneBtn) {
  lookupPhoneBtn.addEventListener('click', async () => {
    const phone = lookupPhoneInput ? lookupPhoneInput.value.trim() : '';
    if (!phone) return;
    try {
      const res = await fetch(`/api/orders/by-phone?phone=${encodeURIComponent(phone)}`);
      const data = await res.json();
      if (data && data.success && Array.isArray(data.orders) && data.orders.length > 0) {
        renderActiveOrder(data.orders[0]);
        subscribeToOrder(data.orders[0].id);
        goToStep('receipt');
      } else {
        alert('ዛሬ በዚህ ስልክ ቁጥር የተላከ ትዕዛዝ አልተገኘም');
      }
    } catch (e) { }
  });
}

const refreshMyOrderBtn = document.getElementById('refreshMyOrderBtn');
if (refreshMyOrderBtn) {
  refreshMyOrderBtn.addEventListener('click', async () => {
    if (!state.activeOrderId) return;
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(state.activeOrderId)}`);
      const data = await res.json();
      if (data && data.success && data.order) renderActiveOrder(data.order);
    } catch (e) { }
  });
}

loadPublicInfo();
renderRecentOrders();
if (state.activeOrderId) {
  fetch(`/api/orders/${encodeURIComponent(state.activeOrderId)}`)
    .then(r => r.json())
    .then(d => {
      if (d && d.success && d.order) {
        renderActiveOrder(d.order);
        subscribeToOrder(d.order.id);
      }
    })
    .catch(() => {});
}
setInterval(loadPublicInfo, 15000);
setInterval(() => {
  if (!state.activeOrderId) return;
  if (state.activeOrder && ['READY', 'COMPLETED', 'PAYMENT_REJECTED', 'CANCELLED'].includes(state.activeOrder.status)) return;
  fetch(`/api/orders/${encodeURIComponent(state.activeOrderId)}`)
    .then(r => r.json())
    .then(d => {
      if (d && d.success && d.order) renderActiveOrder(d.order);
    })
    .catch(() => {});
}, 5000);
