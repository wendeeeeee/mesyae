let kitchenToken = sessionStorage.getItem('mesaye_kitchen_token') || '';
let kitchenSlug = sessionStorage.getItem('mesaye_kitchen_slug') || '';
let staffRole = sessionStorage.getItem('mesaye_staff_role') || 'manager';
let snapshot = null;
let stream = null;
let knownOrderStatuses = new Map();
let hasInitializedOrders = false;
let notifTimer = null;
let ordersPage = 1;
const ORDERS_PAGE_SIZE = 9;

let notifEnabled = localStorage.getItem('mesaye_notif_enabled') !== '0';

function syncNotifBtnLabel() {
  const btn = document.getElementById('enableNotifBtn');
  if (!btn) return;
  btn.textContent = notifEnabled ? '🔔 ማንቂያ (በርቷል)' : '🔕 ማንቂያ አንቃ';
}

document.getElementById('enableNotifBtn')?.addEventListener('click', async () => {
  notifEnabled = !notifEnabled;
  localStorage.setItem('mesaye_notif_enabled', notifEnabled ? '1' : '0');
  syncNotifBtnLabel();
  if (notifEnabled) {
    unlockAudio();
    try {
      if ('Notification' in window && Notification.permission === 'default') {
        await Notification.requestPermission();
      }
    } catch (e) { }
    showStaffNotification(
      '🔔 ማንቂያ በርቷል',
      'አዲስ ትዕዛዝ ሲመጣ በድምፅ ይነገርዎታል',
      'ማንቂያ በርቷል፤ አዲስ ትዕዛዝ ሲመጣ ይነገርዎታል'
    );
  }
});
syncNotifBtnLabel();

function amharicQtyWord(qty) {
  const words = {
    1: 'አንድ', 2: 'ሁለት', 3: 'ሶስት', 4: 'አራት', 5: 'አምስት',
    6: 'ስድስት', 7: 'ሰባት', 8: 'ስምንት', 9: 'ዘጠኝ', 10: 'አስር'
  };
  const n = Math.round(Number(qty) || 1);
  return words[n] || String(n);
}

function amharicOrdinal(idx) {
  const ordinals = [
    'የመጀመሪያው ትዕዛዝ', 'ሁለተኛው ትዕዛዝ', 'ሶስተኛው ትዕዛዝ',
    'አራተኛው ትዕዛዝ', 'አምስተኛው ትዕዛዝ', 'ስድስተኛው ትዕዛዝ',
    'ሰባተኛው ትዕዛዝ', 'ስምንተኛው ትዕዛዝ', 'ዘጠነኛው ትዕዛዝ', 'አስረኛው ትዕዛዝ'
  ];
  return ordinals[idx] || `${idx + 1}ኛው ትዕዛዝ`;
}

function spokenQueueCode(order) {
  const digits = String((order && order.pickupCode) || '').replace(/\D+/g, '');
  if (!digits) return '';
  const n = parseInt(digits, 10);
  return `ተራ ቁጥር ${n <= 10 ? amharicQtyWord(n) : digits}`;
}

function spokenServiceType(order) {
  if (!order) return '';
  if (order.serviceType === 'takeaway') return 'ይዞ የሚሄድ';
  if (order.serviceType === 'delivery') {
    const off = String(order.officeName || '').trim();
    return off ? `ወደ ${off} ቢሮ የሚላክ` : 'ወደ ቢሮ የሚላክ';
  }
  return 'እዚያው የሚበላ';
}

function buildSpokenOrderPhrase(order, suffix) {
  const parts = (order.items || []).map(i => `${amharicQtyWord(i.qty)} ${i.name}`);
  const qPrefix = spokenQueueCode(order);
  const svc = spokenServiceType(order);
  return `${svc}፣ ${qPrefix ? `${qPrefix}፣ ` : ''}${parts.join(' ')} ${suffix}`.trim();
}

function buildOrdersSpeechQueue(ordersList) {
  if (!Array.isArray(ordersList) || ordersList.length === 0) return [];
  if (ordersList.length === 1) {
    return [buildSpokenOrderPhrase(ordersList[0], 'አዲስ ትዕዛዝ መጥቷል')];
  }
  const ordered = [...ordersList].reverse(); // oldest first so "first order" matches queue #1
  const queue = [`${amharicQtyWord(ordered.length)} አዲስ ትዕዛዝ መጥቷል`];
  ordered.slice(0, 6).forEach((o, idx) => {
    const parts = (o.items || []).map(i => `${amharicQtyWord(i.qty)} ${i.name}`);
    const qPrefix = spokenQueueCode(o);
    const svc = spokenServiceType(o);
    queue.push(`${amharicOrdinal(idx)}፣ ${svc}፣ ${qPrefix ? `${qPrefix}፣ ` : ''}${parts.join(' ')}`);
  });
  return queue;
}

function amharicToPhonetic(text) {
  const consonants = {
    0x1200:'h', 0x1208:'l', 0x1210:'h', 0x1218:'m', 0x1220:'s', 0x1228:'r', 0x1230:'s', 0x1238:'sh',
    0x1240:'k', 0x1250:'k', 0x1260:'b', 0x1268:'v', 0x1270:'t', 0x1278:'ch', 0x1280:'h', 0x1290:'n',
    0x1298:'ny', 0x12A0:'', 0x12A8:'k', 0x12B8:'h', 0x12C8:'w', 0x12D0:'', 0x12D8:'z', 0x12E0:'zh',
    0x12E8:'y', 0x12F0:'d', 0x1300:'j', 0x1308:'g', 0x1320:'t', 0x1328:'ch', 0x1330:'p', 0x1338:'ts',
    0x1340:'ts', 0x1348:'f', 0x1350:'p'
  };
  const vowels = ['e', 'u', 'i', 'a', 'e', '', 'o', 'wa'];
  let out = '';
  for (const ch of String(text || '')) {
    const code = ch.codePointAt(0);
    if (code >= 0x1200 && code <= 0x1357) {
      const base = code - ((code - 0x1200) % 8);
      const order = (code - 0x1200) % 8;
      const c = consonants[base];
      if (c !== undefined) {
        out += c + (vowels[order] || '');
        continue;
      }
    }
    out += ch;
  }
  return out;
}

async function playSingleTts(phrase) {
  if (!phrase) return;
  const ttsUrl = `/api/tts?text=${encodeURIComponent(phrase)}`;
  try {
    await unlockAudio();
    if (sharedAudioCtx && sharedAudioCtx.state === 'running') {
      const resp = await fetch(ttsUrl);
      if (resp.ok && resp.status === 200) {
        const arrBuf = await resp.arrayBuffer();
        const audioBuf = await sharedAudioCtx.decodeAudioData(arrBuf);
        await new Promise(resolve => {
          const src = sharedAudioCtx.createBufferSource();
          src.buffer = audioBuf;
          src.connect(sharedAudioCtx.destination);
          src.onended = resolve;
          src.start(0);
        });
        return;
      }
    }
  } catch (e) { }

  // Fallback 1: HTML5 Audio
  try {
    const played = await new Promise(resolve => {
      const audio = new Audio(ttsUrl);
      audio.volume = 1;
      audio.onended = () => resolve(true);
      audio.onerror = () => resolve(false);
      audio.play().catch(() => resolve(false));
    });
    if (played) return;
  } catch (e) { }

  // Fallback 2: Browser speechSynthesis (in case /api/tts is unavailable)
  try {
    if ('speechSynthesis' in window) {
      const voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
      const amVoice = voices.find(v => v.lang && v.lang.toLowerCase().startsWith('am'));
      await new Promise(resolve => {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(amVoice ? phrase : amharicToPhonetic(phrase));
        if (amVoice) {
          utter.voice = amVoice;
          utter.lang = amVoice.lang;
        } else {
          utter.lang = 'en-US';
        }
        utter.volume = 1;
        utter.rate = 0.96;
        utter.onend = resolve;
        utter.onerror = resolve;
        window.speechSynthesis.resume();
        window.speechSynthesis.speak(utter);
        setTimeout(resolve, 5000);
      });
    }
  } catch (e) { }
}

let activeSpeakSeq = 0;
let pendingSpeechQueue = null;
function speakNotification(input) {
  try {
    const phrases = Array.isArray(input) ? input.filter(Boolean) : (input ? [input] : []);
    if (phrases.length === 0) return;
    if (!sharedAudioCtx || sharedAudioCtx.state !== 'running') {
      pendingSpeechQueue = phrases;
    } else {
      pendingSpeechQueue = null;
    }
    const seqId = ++activeSpeakSeq;
    const readyAt = Date.now() + 620;
    const waitRemaining = () => new Promise(r => setTimeout(r, Math.max(0, readyAt - Date.now())));

    (async () => {
      await waitRemaining();
      for (const phrase of phrases) {
        if (seqId !== activeSpeakSeq) return;
        await playSingleTts(phrase);
      }
    })();
  } catch (e) { }
}
if ('speechSynthesis' in window && window.speechSynthesis.onvoiceschanged !== undefined) {
  window.speechSynthesis.onvoiceschanged = () => { window.speechSynthesis.getVoices(); };
}

function showStaffNotification(title, body, spokenText = '') {
  if (notifEnabled) {
    playDingSound();
    if (spokenText) speakNotification(spokenText);
  }
  const toast = document.getElementById('notifToast');
  const tTitle = document.getElementById('notifToastTitle');
  const tBody = document.getElementById('notifToastBody');
  if (toast && tTitle && tBody) {
    tTitle.textContent = title;
    tBody.textContent = body;
    toast.style.display = 'block';
    if (notifTimer) clearTimeout(notifTimer);
    notifTimer = setTimeout(() => { toast.style.display = 'none'; }, 6000);
    toast.onclick = () => { toast.style.display = 'none'; };
  }
  try {
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification(title, { body });
    }
  } catch (e) { }
}

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const ETH_MONTHS = [
  'መስከረም', 'ጥቅምት', 'ኅዳር', 'ታኅሣሥ', 'ጥር', 'የካቲት',
  'መጋቢት', 'ሚያዝያ', 'ግንቦት', 'ሰኔ', 'ሐምሌ', 'ነሐሴ', 'ጳጉሜ'
];

function gregorianYmdToEth(ymd) {
  const m = String(ymd || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const Y = parseInt(m[1], 10);
  const M = parseInt(m[2], 10);
  const D = parseInt(m[3], 10);
  const a = Math.floor((14 - M) / 12);
  const y = Y + 4800 - a;
  const mo = M + 12 * a - 3;
  const jdn = D + Math.floor((153 * mo + 2) / 5) + 365 * y + Math.floor(y / 4) - Math.floor(y / 100) + Math.floor(y / 400) - 32045;
  const r = (jdn - 1723856) % 1461;
  const n = (r % 365) + 365 * Math.floor(r / 1460);
  const year = 4 * Math.floor((jdn - 1723856) / 1461) + Math.floor(r / 365) - Math.floor(r / 1460);
  const month = Math.floor(n / 30) + 1;
  const day = (n % 30) + 1;
  return { year, month, day, label: `${ETH_MONTHS[month - 1] || ''} ${day}, ${year} ዓ.ም.` };
}

function ethToGregorianYmd(year, month, day) {
  const jdn = 1723856 + 365 * year + Math.floor(year / 4) + 30 * (month - 1) + (day - 1);
  let l = jdn + 68569;
  const n = Math.floor((4 * l) / 146097);
  l = l - Math.floor((146097 * n + 3) / 4);
  const i = Math.floor((4000 * (l + 1)) / 1461001);
  l = l - Math.floor((1461 * i) / 4) + 31;
  const j = Math.floor((80 * l) / 2447);
  const D = l - Math.floor((2447 * j) / 80);
  l = Math.floor(j / 11);
  const M = j + 2 - 12 * l;
  const Y = 100 * (n - 49) + i + l;
  return `${String(Y).padStart(4, '0')}-${String(M).padStart(2, '0')}-${String(D).padStart(2, '0')}`;
}

let selectedReportYmd = '';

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

let sharedAudioCtx = null;
async function unlockAudio() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!sharedAudioCtx) sharedAudioCtx = new AudioCtx();
    if (sharedAudioCtx.state === 'suspended') {
      await sharedAudioCtx.resume().catch(() => {});
    }
    if (sharedAudioCtx.state === 'running' && pendingSpeechQueue && notifEnabled) {
      const q = pendingSpeechQueue;
      pendingSpeechQueue = null;
      speakNotification(q);
    }
  } catch (e) { }
}
document.addEventListener('pointerdown', unlockAudio, { passive: true });
document.addEventListener('keydown', unlockAudio, { passive: true });

function playDingSound() {
  try {
    unlockAudio();
    if (!sharedAudioCtx) return;
    const ctx = sharedAudioCtx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1174, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.22, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.56);
  } catch (e) { }
}

const pinOverlay = document.getElementById('pinOverlay');
const loginHotelSelect = document.getElementById('loginHotelSelect');
const pinInput = document.getElementById('pinInput');
const pinLoginBtn = document.getElementById('pinLoginBtn');
const pinErr = document.getElementById('pinErr');

async function loadLoginHotels() {
  if (!loginHotelSelect) return;
  try {
    const res = await fetch('/api/restaurants');
    const data = await res.json();
    const list = (data && data.restaurants) || [];
    const qsSlug = (new URLSearchParams(window.location.search).get('r') || '').trim().toLowerCase();
    loginHotelSelect.innerHTML = list.map(r => `<option value="${escapeHtml(r.slug)}">🏨 ${escapeHtml(r.name)}</option>`).join('');
    if (qsSlug && list.some(r => r.slug === qsSlug)) {
      loginHotelSelect.value = qsSlug;
      loginHotelSelect.style.display = 'none';
      const chosen = list.find(r => r.slug === qsSlug);
      const pinTitle = document.querySelector('#pinOverlay h2');
      const pinDesc = document.querySelector('#pinOverlay p');
      if (pinTitle && chosen) pinTitle.textContent = `👨‍🍳 ${chosen.name}`;
      if (pinDesc) pinDesc.textContent = 'ወደ ወጥ ቤት / ካሼር ለመግባት PIN ያስገቡ';
    } else if (kitchenSlug && list.some(r => r.slug === kitchenSlug)) {
      loginHotelSelect.value = kitchenSlug;
    }
  } catch (e) { }
}

async function kitchenFetch(url, options = {}) {
  const headers = { ...(options.headers || {}), 'x-kitchen-token': kitchenToken };
  const res = await fetch(url, { ...options, headers });
  if (res.status === 401 || res.status === 403) {
    kitchenToken = '';
    kitchenSlug = '';
    sessionStorage.removeItem('mesaye_kitchen_token');
    sessionStorage.removeItem('mesaye_kitchen_slug');
    if (pinOverlay) pinOverlay.style.display = 'flex';
    return null;
  }
  return res;
}

let isLoadingDashboard = false;
async function loadDashboard() {
  if (!kitchenToken || isLoadingDashboard) return;
  isLoadingDashboard = true;
  try {
    const qs = selectedReportYmd ? `?date=${encodeURIComponent(selectedReportYmd)}` : '';
    const res = await kitchenFetch(`/api/kitchen/dashboard${qs}`);
    if (!res) return;
    const data = await res.json();
    if (data && data.success) {
      snapshot = data;
      if (!selectedReportYmd && data.date) {
        selectedReportYmd = data.date;
      }
      syncEthPickerFromYmd(selectedReportYmd || data.date);
      renderDashboard();
    }
  } finally {
    isLoadingDashboard = false;
  }
}

function connectStream() {
  if (!kitchenToken) return;
  if (stream) {
    stream.close();
    stream = null;
  }
  stream = new EventSource(`/api/kitchen/stream?token=${encodeURIComponent(kitchenToken)}`);
  stream.addEventListener('new_order', () => loadDashboard());
  stream.addEventListener('order_updated', () => loadDashboard());
  stream.addEventListener('menu_updated', () => loadDashboard());
}

async function submitPinLogin() {
  await unlockAudio();
  if (pinErr) pinErr.style.display = 'none';
  try {
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission().catch(() => {});
    }
  } catch (e) { }
  const slug = loginHotelSelect ? loginHotelSelect.value : '';
  const pin = pinInput ? pinInput.value.trim() : '';
  try {
    const res = await fetch('/api/kitchen/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug, pin })
    });
    const data = await res.json();
    if (res.ok && data.success && data.token) {
      kitchenToken = data.token;
      kitchenSlug = data.slug;
      staffRole = data.staffRole || 'manager';
      sessionStorage.setItem('mesaye_kitchen_token', kitchenToken);
      sessionStorage.setItem('mesaye_kitchen_slug', kitchenSlug);
      sessionStorage.setItem('mesaye_staff_role', staffRole);
      if (pinOverlay) pinOverlay.style.display = 'none';
      if (pinInput) pinInput.value = '';
      settingsInitialized = false;
      knownOrderStatuses.clear();
      hasInitializedOrders = false;
      await loadDashboard();
      connectStream();
    } else {
      if (pinErr) {
        pinErr.textContent = (data && data.message) || 'የተሳሳተ PIN!';
        pinErr.style.display = 'block';
      }
    }
  } catch (e) {
    if (pinErr) {
      pinErr.textContent = 'የኔትወርክ ስህተት';
      pinErr.style.display = 'block';
    }
  }
}

if (pinLoginBtn) pinLoginBtn.addEventListener('click', submitPinLogin);
if (pinInput) {
  pinInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') submitPinLogin(); });
}

document.getElementById('kRefreshBtn').addEventListener('click', loadDashboard);
document.getElementById('kLogoutBtn').addEventListener('click', () => {
  kitchenToken = '';
  kitchenSlug = '';
  sessionStorage.removeItem('mesaye_kitchen_token');
  sessionStorage.removeItem('mesaye_kitchen_slug');
  if (stream) stream.close();
  if (pinOverlay) pinOverlay.style.display = 'flex';
});

document.querySelectorAll('.tab-btn[data-tab]').forEach(btn => {
  btn.addEventListener('click', () => {
    const tab = btn.getAttribute('data-tab');
    document.querySelectorAll('.tab-btn[data-tab]').forEach(b => b.classList.toggle('active', b === btn));
    document.getElementById('tabOrders').style.display = tab === 'orders' ? 'block' : 'none';
    document.getElementById('tabReport').style.display = tab === 'report' ? 'block' : 'none';
    document.getElementById('tabMenu').style.display = tab === 'menu' ? 'block' : 'none';
    document.getElementById('tabSettings').style.display = tab === 'settings' ? 'block' : 'none';
  });
});

function svcBadge(o) {
  if (o.serviceType === 'delivery') return `🛵 ቢሮ (${escapeHtml(o.officeName)})`;
  if (o.serviceType === 'takeaway') return '🥡 ይዞ መሄድ';
  return '🪑 ቦታ ላይ';
}

function renderDashboard() {
  if (!snapshot) return;
  if (snapshot.staffRole) {
    staffRole = snapshot.staffRole;
    sessionStorage.setItem('mesaye_staff_role', staffRole);
  }
  const roleNames = { manager: '👔 Manager', cashier: '💳 ካሼር', kitchen: '👨‍🍳 ወጥ ቤት' };
  const { counts, totalRevenue, dishTally, orders, menu, settings, info } = snapshot;
  document.getElementById('stAwaitPay').textContent = counts.AWAITING_PAYMENT || 0;
  document.getElementById('stPending').textContent = counts.PENDING || 0;
  document.getElementById('stPreparing').textContent = counts.PREPARING || 0;
  document.getElementById('stReady').textContent = counts.READY || 0;
  document.getElementById('stRev').textContent = `${Number(totalRevenue || 0).toLocaleString()} ETB`;
  document.getElementById('kRestTitle').textContent = `${roleNames[staffRole] || '👨‍🍳'} — ${(info && info.restaurantName) || 'ምሳዬ'}`;
  const ethDateObj = gregorianYmdToEth(snapshot.date);
  const ethDateStr = ethDateObj ? ethDateObj.label : snapshot.date;
  document.getElementById('kDateSub').textContent = `📅 ቀን: ${ethDateStr}`;
  const repLbl = document.getElementById('reportEthDateLabel');
  if (repLbl) repLbl.textContent = `📅 ${ethDateStr}`;

  // Detect new orders for Cashier & Kitchen notifications
  const alertCount = staffRole === 'cashier'
    ? (counts.AWAITING_PAYMENT || 0)
    : (staffRole === 'kitchen' ? (counts.PENDING || 0) : ((counts.AWAITING_PAYMENT || 0) + (counts.PENDING || 0)));
  document.title = alertCount > 0 ? `(${alertCount}) 🔔 አዲስ ትዕዛዝ — ምሳዬ` : '👨‍🍳 ካሼር እና ወጥ ቤት — ምሳዬ';

  const liveBanner = document.getElementById('liveAlertBanner');
  const liveText = document.getElementById('liveAlertText');
  if (liveBanner && liveText) {
    if (alertCount > 0) {
      liveText.textContent = staffRole === 'cashier'
        ? `🔔 ${alertCount} አዲስ ክፍያ ማረጋገጫ የሚጠብቅ ትዕዛዝ አለ!`
        : `🔔 ${alertCount} አዲስ ትዕዛዝ ወደ ወጥ ቤት ገብቷል!`;
      liveBanner.style.display = 'flex';
    } else {
      liveBanner.style.display = 'none';
    }
  }

  if (!hasInitializedOrders) {
    for (const o of (orders || [])) knownOrderStatuses.set(o.id, o.status);
    hasInitializedOrders = true;
    const waiting = (orders || []).filter(o =>
      (o.status === 'AWAITING_PAYMENT' && staffRole !== 'kitchen') ||
      (o.status === 'PENDING' && staffRole !== 'cashier')
    );
    if (waiting.length > 0) {
      const first = waiting[0];
      const itemsText = (first.items || []).map(i => `${i.qty}× ${i.name}`).join(', ');
      showStaffNotification(
        `🔔 ${waiting.length} አዲስ ትዕዛዝ — ተራ ${first.pickupCode}`,
        `${first.customerName} • ${itemsText}`,
        buildOrdersSpeechQueue(waiting)
      );
    }
  } else {
    const newlyArrived = [];
    for (const o of (orders || [])) {
      const prev = knownOrderStatuses.get(o.id);
      if (prev !== o.status) {
        knownOrderStatuses.set(o.id, o.status);
        if ((o.status === 'AWAITING_PAYMENT' && !prev && staffRole !== 'kitchen') ||
            (o.status === 'PENDING' && staffRole !== 'cashier')) {
          newlyArrived.push(o);
        }
      }
    }
    if (newlyArrived.length > 0) {
      const first = newlyArrived[0];
      const itemsText = (first.items || []).map(i => `${i.qty}× ${i.name}`).join(', ');
      const title = newlyArrived.length === 1
        ? `${staffRole === 'kitchen' ? '👨‍🍳 ወደ ወጥ ቤት' : '🔔 አዲስ ትዕዛዝ'} — ተራ ${first.pickupCode}`
        : `🔔 ${newlyArrived.length} አዲስ ትዕዛዝ መጥቷል`;
      showStaffNotification(
        title,
        `${first.customerName} • ${itemsText}`,
        buildOrdersSpeechQueue(newlyArrived)
      );
    }
  }

  // Apply role-based UI visibility
  const menuTabBtn = document.querySelector('.tab-btn[data-tab="menu"]');
  const settingsTabBtn = document.querySelector('.tab-btn[data-tab="settings"]');
  const tabsBar = document.querySelector('.tabs');
  const dishTallyPanel = document.getElementById('dishTallyGrid')?.closest('.panel');
  const ordersPanel = document.getElementById('ordersContainer')?.closest('.panel');
  const stAwaitBox = document.getElementById('stAwaitPay')?.closest('.stat-box');
  const stPendingBox = document.getElementById('stPending')?.closest('.stat-box');
  const stPrepBox = document.getElementById('stPreparing')?.closest('.stat-box');
  const stReadyBox = document.getElementById('stReady')?.closest('.stat-box');
  const stRevBox = document.getElementById('stRev')?.closest('.stat-box');

  if (tabsBar) tabsBar.style.display = '';
  if (menuTabBtn) menuTabBtn.style.display = staffRole === 'cashier' ? 'none' : '';
  if (settingsTabBtn) settingsTabBtn.style.display = staffRole === 'manager' ? '' : 'none';
  if (dishTallyPanel) dishTallyPanel.style.display = staffRole === 'cashier' ? 'none' : '';
  if (ordersPanel) ordersPanel.style.display = staffRole === 'cashier' ? 'none' : '';
  if (stAwaitBox) stAwaitBox.style.display = staffRole === 'kitchen' ? 'none' : '';
  if (stRevBox) stRevBox.style.display = staffRole === 'kitchen' ? 'none' : '';
  if (stPendingBox) stPendingBox.style.display = staffRole === 'cashier' ? 'none' : '';
  if (stPrepBox) stPrepBox.style.display = staffRole === 'cashier' ? 'none' : '';
  if (stReadyBox) stReadyBox.style.display = staffRole === 'cashier' ? 'none' : '';
  if (staffRole === 'cashier' && (document.getElementById('tabMenu').style.display !== 'none' || document.getElementById('tabSettings').style.display !== 'none')) {
    document.querySelector('.tab-btn[data-tab="orders"]')?.click();
  }
  const kCustLink = document.getElementById('kCustomerLink');
  if (kCustLink && settings && settings.slug) {
    kCustLink.href = `/r/${encodeURIComponent(settings.slug)}`;
  }

  // Render Awaiting Payment Verification Queue (Clean Modern Card + Pagination)
  const awaitOrders = (orders || []).filter(o => o.status === 'AWAITING_PAYMENT');
  const verifyPanel = document.getElementById('verifyPayPanel');
  const verifyCont = document.getElementById('verifyPayContainer');
  const verifyCountEl = document.getElementById('verifyPayCount');
  const verifyPagerEl = document.getElementById('verifyPayPager');
  const verifyPageInfo = document.getElementById('verifyPageInfo');
  const verifyPrevBtn = document.getElementById('verifyPrevBtn');
  const verifyNextBtn = document.getElementById('verifyNextBtn');

  window._verifyPage = window._verifyPage || 1;
  const VERIFY_PAGE_SIZE = 5;

  if (staffRole !== 'kitchen' && (awaitOrders.length > 0 || staffRole === 'cashier')) {
    verifyPanel.style.display = 'block';
    if (verifyCountEl) verifyCountEl.textContent = awaitOrders.length > 0 ? `${awaitOrders.length} ትዕዛዝ` : '';
    if (awaitOrders.length === 0) {
      verifyCont.innerHTML = '<div style="padding:20px; text-align:center; color:#71717a; font-size:13px;">✅ ክፍያ የሚጠብቅ ትዕዛዝ የለም</div>';
      if (verifyPagerEl) verifyPagerEl.style.display = 'none';
    } else {
      const totalVPages = Math.max(1, Math.ceil(awaitOrders.length / VERIFY_PAGE_SIZE));
      if (window._verifyPage > totalVPages) window._verifyPage = totalVPages;
      if (window._verifyPage < 1) window._verifyPage = 1;
      const pageAwait = awaitOrders.slice((window._verifyPage - 1) * VERIFY_PAGE_SIZE, window._verifyPage * VERIFY_PAGE_SIZE);

      if (verifyPagerEl && verifyPageInfo && verifyPrevBtn && verifyNextBtn) {
        verifyPagerEl.style.display = totalVPages > 1 ? 'flex' : 'none';
        verifyPageInfo.textContent = `ገጽ ${window._verifyPage} / ${totalVPages}`;
        verifyPrevBtn.disabled = window._verifyPage <= 1;
        verifyNextBtn.disabled = window._verifyPage >= totalVPages;
        verifyPrevBtn.style.opacity = verifyPrevBtn.disabled ? '0.45' : '1';
        verifyNextBtn.style.opacity = verifyNextBtn.disabled ? '0.45' : '1';
        if (!verifyPagerEl.dataset.bound) {
          verifyPagerEl.dataset.bound = '1';
          verifyPrevBtn.addEventListener('click', () => { if (window._verifyPage > 1) { window._verifyPage -= 1; renderDashboard(); } });
          verifyNextBtn.addEventListener('click', () => { window._verifyPage += 1; renderDashboard(); });
        }
      }

      verifyCont.innerHTML = pageAwait.map(o => `
        <div style="border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px 14px; background: #ffffff;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
            <div style="display:flex; align-items:center; flex-wrap:wrap; gap:7px;">
              <span style="background:#1e3a8a; color:#ffffff; padding:3px 9px; border-radius:6px; font-weight:800; font-size:13px;">ተራ ${escapeHtml(o.pickupCode)}</span>
              <strong style="font-size:14.5px; color:#111827;">${escapeHtml(o.customerName)}</strong>
              ${o.customerPhone ? `<span style="color:#6b7280; font-size:12px;">${escapeHtml(o.customerPhone)}</span>` : ''}
            </div>
            <strong style="color:#1e3a8a; font-size:15.5px;">${Number(o.total).toLocaleString()} ETB</strong>
          </div>

          <div style="margin:8px 0; font-size:13px; color:#374151; font-weight:600; display:flex; flex-wrap:wrap; gap:6px; align-items:center;">
            ${(o.items || []).map(i => `<span style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:6px; padding:2px 8px;">${i.qty}× ${escapeHtml(i.name)}</span>`).join('')}
            <span style="font-size:12px; color:#6b7280;">• ${svcBadge(o)}</span>
          </div>

          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; padding-top:8px; border-top:1px solid #f1f5f9;">
            <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
              <span style="background:#f1f5f9; color:#1e3a8a; font-size:11.5px; font-weight:800; padding:3px 8px; border-radius:6px;">${o.paymentMethod === 'cbe' ? 'CBE' : 'TELEBIRR'}</span>
              <code style="font-size:13px; font-weight:800; color:#111827; background:#f8fafc; border:1px solid #e2e8f0; padding:3px 8px; border-radius:6px;">${escapeHtml(o.paymentRef || '—')}</code>
              ${o.paymentRef ? `<button type="button" class="btn btn-gray" style="padding:3px 8px; font-size:11.5px;" onclick="navigator.clipboard?.writeText('${escapeHtml(o.paymentRef)}'); this.textContent='✓'; setTimeout(()=>this.textContent='Copy',1200);">Copy</button>` : ''}
            </div>
            <div style="display:flex; gap:6px;">
              <button type="button" class="btn btn-green" style="padding:7px 12px;" onclick="setOrderStatus('${o.id}', 'PENDING')">✅ አረጋግጥ</button>
              <button type="button" class="btn btn-red" style="padding:7px 11px;" onclick="setOrderStatus('${o.id}', 'PAYMENT_REJECTED')">❌ ውድቅ</button>
            </div>
          </div>
        </div>
      `).join('');
    }
  } else {
    verifyPanel.style.display = 'none';
    verifyCont.innerHTML = '';
    if (verifyPagerEl) verifyPagerEl.style.display = 'none';
  }

  // Cashier Approved Payments & Daily Revenue List (with Pagination)
  const approvedPanel = document.getElementById('cashierApprovedPanel');
  const approvedCont = document.getElementById('cashierApprovedContainer');
  const approvedCountEl = document.getElementById('cashierApprovedCount');
  const approvedPagerEl = document.getElementById('cashierApprovedPager');
  const approvedPageInfo = document.getElementById('approvedPageInfo');
  const approvedPrevBtn = document.getElementById('approvedPrevBtn');
  const approvedNextBtn = document.getElementById('approvedNextBtn');

  window._approvedPage = window._approvedPage || 1;
  const APPROVED_PAGE_SIZE = 6;

  if (approvedPanel && approvedCont) {
    if (staffRole === 'cashier') {
      const approvedOrders = (orders || []).filter(o => ['PENDING', 'PREPARING', 'READY', 'COMPLETED'].includes(o.status));
      approvedPanel.style.display = 'block';
      if (approvedCountEl) {
        approvedCountEl.textContent = `${approvedOrders.length} ትዕዛዝ • ${Number(totalRevenue || 0).toLocaleString()} ETB`;
      }
      if (approvedOrders.length === 0) {
        approvedCont.innerHTML = '<div style="padding:14px; text-align:center; color:#71717a; font-size:13px;">ዛሬ የተረጋገጠ ክፍያ የለም</div>';
        if (approvedPagerEl) approvedPagerEl.style.display = 'none';
      } else {
        const totalAPages = Math.max(1, Math.ceil(approvedOrders.length / APPROVED_PAGE_SIZE));
        if (window._approvedPage > totalAPages) window._approvedPage = totalAPages;
        if (window._approvedPage < 1) window._approvedPage = 1;
        const pageApproved = approvedOrders.slice((window._approvedPage - 1) * APPROVED_PAGE_SIZE, window._approvedPage * APPROVED_PAGE_SIZE);

        if (approvedPagerEl && approvedPageInfo && approvedPrevBtn && approvedNextBtn) {
          approvedPagerEl.style.display = totalAPages > 1 ? 'flex' : 'none';
          approvedPageInfo.textContent = `ገጽ ${window._approvedPage} / ${totalAPages}`;
          approvedPrevBtn.disabled = window._approvedPage <= 1;
          approvedNextBtn.disabled = window._approvedPage >= totalAPages;
          approvedPrevBtn.style.opacity = approvedPrevBtn.disabled ? '0.45' : '1';
          approvedNextBtn.style.opacity = approvedNextBtn.disabled ? '0.45' : '1';
          if (!approvedPagerEl.dataset.bound) {
            approvedPagerEl.dataset.bound = '1';
            approvedPrevBtn.addEventListener('click', () => { if (window._approvedPage > 1) { window._approvedPage -= 1; renderDashboard(); } });
            approvedNextBtn.addEventListener('click', () => { window._approvedPage += 1; renderDashboard(); });
          }
        }

        approvedCont.innerHTML = pageApproved.map(o => `
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:9px 11px; border:1px solid #e4e4e7; border-radius:9px; margin-bottom:7px; background:#ffffff;">
            <div>
              <span style="background:#f1f5f9; color:#1e3a8a; font-weight:800; font-size:12px; padding:2px 8px; border-radius:6px; margin-right:6px;">ተራ ${escapeHtml(o.pickupCode)}</span>
              <strong style="font-size:13.5px; color:#18181b;">${escapeHtml(o.customerName)}</strong>
              <span style="font-size:12px; color:#71717a; margin-left:6px;">${escapeHtml((o.paymentMethod || '').toUpperCase())}${o.paymentRef ? ` • ${escapeHtml(o.paymentRef)}` : ''}</span>
            </div>
            <strong style="font-size:13.5px; color:#1e3a8a; white-space:nowrap;">${Number(o.total).toLocaleString()} ETB</strong>
          </div>
        `).join('');
      }
    } else {
      approvedPanel.style.display = 'none';
      approvedCont.innerHTML = '';
      if (approvedPagerEl) approvedPagerEl.style.display = 'none';
    }
  }

  // Verified Dish Prep Tally
  const tallyGrid = document.getElementById('dishTallyGrid');
  if (Array.isArray(dishTally) && dishTally.length > 0) {
    tallyGrid.innerHTML = dishTally.map(d => `
      <div class="tally-chip">${escapeHtml(d.emoji || '🍽️')} <strong>${d.qty}×</strong> ${escapeHtml(d.name)}</div>
    `).join('');
  } else {
    tallyGrid.innerHTML = '<span style="font-size:12.5px; color:#71717a;">አሁን መሠራት ያለበት የተረጋገጠ ትዕዛዝ የለም</span>';
  }

  renderOrdersList(orders || []);
  renderFullReport(snapshot);
  renderMenuManage(menu || []);
  fillSettingsForm(settings || {});
}

let reportPage = 1;
const REPORT_PAGE_SIZE = 10;

function renderFullReport(snap) {
  const sumEl = document.getElementById('reportSummaryGrid');
  const dishesEl = document.getElementById('reportDishesBody');
  const ordersEl = document.getElementById('reportOrdersBody');
  if (!sumEl || !dishesEl || !ordersEl || !snap) return;

  const orders = snap.orders || [];
  const verified = orders.filter(o => ['PENDING', 'PREPARING', 'READY', 'COMPLETED'].includes(o.status));
  const rejected = orders.filter(o => o.status === 'PAYMENT_REJECTED' || o.status === 'CANCELLED');
  const awaiting = orders.filter(o => o.status === 'AWAITING_PAYMENT');

  let telebirrRev = 0;
  let cbeRev = 0;
  let cashRev = 0;
  for (const o of verified) {
    const amt = Number(o.total || 0);
    if (o.paymentMethod === 'cbe') cbeRev += amt;
    else if (o.paymentMethod === 'cash') cashRev += amt;
    else telebirrRev += amt;
  }

  const showMoney = staffRole !== 'kitchen';
  sumEl.innerHTML = `
    <div class="stat-box"><div class="stat-lbl">📦 ጠቅላላ ትዕዛዝ</div><div class="stat-num" style="color:#18181b;">${orders.length}</div></div>
    <div class="stat-box"><div class="stat-lbl">✅ የተሠራ / የተረጋገጠ</div><div class="stat-num" style="color:#1e3a8a;">${verified.length}</div></div>
    <div class="stat-box"><div class="stat-lbl">⏳ ክፍያ የሚጠብቅ</div><div class="stat-num" style="color:#b45309;">${awaiting.length}</div></div>
    <div class="stat-box"><div class="stat-lbl">❌ ውድቅ / የተሰረዘ</div><div class="stat-num" style="color:#b91c1c;">${rejected.length}</div></div>
    ${showMoney ? `
      <div class="stat-box"><div class="stat-lbl">💰 የዛሬ ጠቅላላ ገቢ</div><div class="stat-num" style="color:#1e3a8a;">${Number(snap.totalRevenue || 0).toLocaleString()} ETB</div></div>
      <div class="stat-box"><div class="stat-lbl">📱 Telebirr / 🏦 CBE</div><div class="stat-num" style="font-size:15px; color:#18181b;">${telebirrRev.toLocaleString()} / ${cbeRev.toLocaleString()} ETB${cashRev > 0 ? ` • 💵 ${cashRev.toLocaleString()}` : ''}</div></div>
    ` : ''}
  `;

  // Aggregate all verified/prepared dishes for the day
  const dishMap = new Map();
  for (const o of verified) {
    for (const it of (o.items || [])) {
      const key = it.name || it.id;
      const cur = dishMap.get(key) || { name: it.name, emoji: it.emoji || '🍽️', qty: 0, rev: 0 };
      const q = Number(it.qty || 1);
      const lineRev = it.lineTotal != null ? Number(it.lineTotal) : (Number(it.price || 0) * q);
      cur.qty += q;
      cur.rev += lineRev;
      dishMap.set(key, cur);
    }
  }
  const dishRows = Array.from(dishMap.values()).sort((a, b) => b.qty - a.qty);
  if (dishRows.length === 0) {
    dishesEl.innerHTML = '<div style="color:#71717a; font-size:13px; padding:10px 0;">ዛሬ የተሠራ / የተረጋገጠ ምግብ የለም</div>';
  } else {
    dishesEl.innerHTML = `
      <table style="width:100%; border-collapse:collapse; font-size:13px;">
        <thead>
          <tr style="border-bottom:1.5px solid #e4e4e7; text-align:left; color:#71717a; font-size:12px;">
            <th style="padding:7px 4px;">ምግብ</th>
            <th style="padding:7px 4px; text-align:center;">ብዛት</th>
            ${showMoney ? '<th style="padding:7px 4px; text-align:right;">ገቢ</th>' : ''}
          </tr>
        </thead>
        <tbody>
          ${dishRows.map(d => `
            <tr style="border-bottom:1px solid #f4f4f5;">
              <td style="padding:8px 4px; font-weight:700;">${escapeHtml(d.emoji)} ${escapeHtml(d.name)}</td>
              <td style="padding:8px 4px; text-align:center; font-weight:800; color:#1e3a8a;">${d.qty}×</td>
              ${showMoney ? `<td style="padding:8px 4px; text-align:right; font-weight:700;">${d.rev.toLocaleString()} ETB</td>` : ''}
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  }

  // Full Orders Table
  const statusMap = {
    AWAITING_PAYMENT: '💳 ክፍያ',
    PENDING: '⏳ ተቀብሏል',
    PREPARING: '👨‍🍳 እየተሠራ',
    READY: '✅ ዝግጁ',
    COMPLETED: '📦 ተረክቧል',
    PAYMENT_REJECTED: '❌ ውድቅ',
    CANCELLED: '❌ ተሰርዟል'
  };
  const pagerEl = document.getElementById('reportOrdersPager');
  const pageInfoEl = document.getElementById('reportPageInfo');
  const prevBtn = document.getElementById('reportPrevBtn');
  const nextBtn = document.getElementById('reportNextBtn');

  if (orders.length === 0) {
    ordersEl.innerHTML = '<div style="color:#71717a; font-size:13px; padding:10px 0;">በዚህ ቀን ምንም ትዕዛዝ የለም</div>';
    if (pagerEl) pagerEl.style.display = 'none';
  } else {
    const totalPages = Math.max(1, Math.ceil(orders.length / REPORT_PAGE_SIZE));
    if (reportPage > totalPages) reportPage = totalPages;
    if (reportPage < 1) reportPage = 1;
    const pageOrders = orders.slice((reportPage - 1) * REPORT_PAGE_SIZE, reportPage * REPORT_PAGE_SIZE);

    if (pagerEl && pageInfoEl && prevBtn && nextBtn) {
      pagerEl.style.display = totalPages > 1 ? 'flex' : 'none';
      pageInfoEl.textContent = `ገጽ ${reportPage} / ${totalPages} (${orders.length} ትዕዛዝ)`;
      prevBtn.disabled = reportPage <= 1;
      nextBtn.disabled = reportPage >= totalPages;
      prevBtn.style.opacity = prevBtn.disabled ? '0.45' : '1';
      nextBtn.style.opacity = nextBtn.disabled ? '0.45' : '1';
      if (!pagerEl.dataset.bound) {
        pagerEl.dataset.bound = '1';
        prevBtn.addEventListener('click', () => {
          if (reportPage > 1) { reportPage -= 1; if (snapshot) renderFullReport(snapshot); }
        });
        nextBtn.addEventListener('click', () => {
          reportPage += 1;
          if (snapshot) renderFullReport(snapshot);
        });
      }
    }

    ordersEl.innerHTML = pageOrders.map(o => `
      <div style="border:1px solid #e2e8f0; border-radius:10px; padding:10px 12px; background:#ffffff;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
          <div style="display:flex; align-items:center; flex-wrap:wrap; gap:6px;">
            <span style="background:#1e3a8a; color:#fff; font-weight:800; font-size:12px; padding:2px 8px; border-radius:6px;">${escapeHtml(o.pickupCode)}</span>
            <strong style="font-size:13.5px; color:#18181b;">${escapeHtml(o.customerName)}</strong>
            <span style="font-size:12px; color:#52525b; font-weight:700;">• ${statusMap[o.status] || escapeHtml(o.status)}</span>
          </div>
          ${showMoney ? `<strong style="font-size:14px; color:#1e3a8a;">${Number(o.total || 0).toLocaleString()} ETB</strong>` : ''}
        </div>
        <div style="margin-top:6px; font-size:13px; color:#18181b; font-weight:600; line-height:1.45;">
          ${(o.items || []).map(i => `<span style="display:inline-block; background:#f8fafc; border:1px solid #e2e8f0; border-radius:6px; padding:2px 8px; margin:2px 4px 2px 0;">🍲 ${i.qty}× ${escapeHtml(i.name)}</span>`).join('')}
        </div>
        ${showMoney ? `
        <div style="margin-top:5px; font-size:11.5px; color:#71717a;">
          💳 ${escapeHtml((o.paymentMethod || '').toUpperCase())}${o.paymentRef ? ` • TXN: ${escapeHtml(o.paymentRef)}` : ''}
        </div>` : ''}
      </div>
    `).join('');
  }
}

function renderOrdersList(orders) {
  const container = document.getElementById('ordersContainer');
  const statusFilter = document.getElementById('filterStatusSelect').value;
  const serviceFilter = document.getElementById('filterServiceSelect')?.value || 'ALL';

  const filtered = orders.filter(o => {
    if (serviceFilter !== 'ALL' && (o.serviceType || 'dine_in') !== serviceFilter) return false;
    if (statusFilter === 'KITCHEN_ACTIVE') return ['PENDING', 'PREPARING', 'READY'].includes(o.status);
    if (statusFilter === 'COMPLETED') return o.status === 'READY' || o.status === 'COMPLETED';
    if (statusFilter === 'REJECTED') return o.status === 'PAYMENT_REJECTED' || o.status === 'CANCELLED';
    return true;
  });

  const pagerEl = document.getElementById('ordersPager');
  const pageInfoEl = document.getElementById('ordersPageInfo');
  const prevBtn = document.getElementById('ordersPrevBtn');
  const nextBtn = document.getElementById('ordersNextBtn');
  const totalPages = Math.max(1, Math.ceil(filtered.length / ORDERS_PAGE_SIZE));
  if (ordersPage > totalPages) ordersPage = totalPages;
  if (ordersPage < 1) ordersPage = 1;
  const pageOrders = filtered.slice((ordersPage - 1) * ORDERS_PAGE_SIZE, ordersPage * ORDERS_PAGE_SIZE);

  if (pagerEl && pageInfoEl && prevBtn && nextBtn) {
    pagerEl.style.display = totalPages > 1 ? 'flex' : 'none';
    pageInfoEl.textContent = `ገጽ ${ordersPage} / ${totalPages} (${filtered.length} ትዕዛዝ)`;
    prevBtn.disabled = ordersPage <= 1;
    nextBtn.disabled = ordersPage >= totalPages;
    prevBtn.style.opacity = prevBtn.disabled ? '0.45' : '1';
    nextBtn.style.opacity = nextBtn.disabled ? '0.45' : '1';
  }

  // Delivered Dishes Report (for Kitchen & Manager)
  const reportBox = document.getElementById('deliveredReportBox');
  if (reportBox) {
    const deliveredOrders = orders.filter(o => o.status === 'READY' || o.status === 'COMPLETED');
    if (staffRole !== 'cashier' && deliveredOrders.length > 0 && (statusFilter === 'COMPLETED' || statusFilter === 'ALL')) {
      const tallyMap = new Map();
      for (const o of deliveredOrders) {
        for (const it of (o.items || [])) {
          const cur = tallyMap.get(it.name) || { name: it.name, emoji: it.emoji || '🍽️', qty: 0 };
          cur.qty += Number(it.qty || 1);
          tallyMap.set(it.name, cur);
        }
      }
      const chips = Array.from(tallyMap.values()).sort((a, b) => b.qty - a.qty);
      reportBox.innerHTML = `
        <div style="font-size:12.5px; font-weight:800; color:#18181b; margin-bottom:7px;">📊 የዛሬ የተረከቡ ምግቦች ሪፖርት (${deliveredOrders.length} ትዕዛዝ)</div>
        <div class="tally-grid">
          ${chips.map(c => `<div class="tally-chip">${escapeHtml(c.emoji)} <strong>${c.qty}×</strong> ${escapeHtml(c.name)}</div>`).join('')}
        </div>
      `;
      reportBox.style.display = 'block';
    } else {
      reportBox.style.display = 'none';
      reportBox.innerHTML = '';
    }
  }

  if (filtered.length === 0) {
    container.innerHTML = '<div style="padding:24px; text-align:center; color:#71717a; font-size:13px;">በዚህ ምርጫ ምንም ትዕዛዝ የለም</div>';
    return;
  }

  const renderOrderCard = (o) => `
    <div class="order-card ${escapeHtml(o.status)}" style="background:#ffffff;">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
        <div style="display:flex; align-items:center; flex-wrap:wrap; gap:6px;">
          <span style="background:#1e3a8a; color:#ffffff; padding:3px 10px; border-radius:7px; font-weight:800; font-size:14px;">ተራ ${escapeHtml(o.pickupCode)}</span>
          <strong style="font-size:14px; color:#18181b;">${escapeHtml(o.customerName)}</strong>
          ${o.serviceType === 'delivery' && o.officeName ? `<span style="font-size:11.5px; color:#1e3a8a; font-weight:700;">• ${escapeHtml(o.officeName)}</span>` : ''}
        </div>
        ${staffRole === 'manager' ? `<span style="font-weight:800; color:#1e3a8a; font-size:13.5px;">${Number(o.total).toLocaleString()} ETB</span>` : ''}
      </div>

      <div style="margin:7px 0 9px; font-size:13px; color:#18181b; font-weight:600;">
        ${(o.items || []).map(i => `<span style="margin-right:8px;"><strong>${i.qty}×</strong> ${escapeHtml(i.name)}</span>`).join('')}
        ${o.note ? `<div style="color:#b45309; font-size:12px; font-weight:600; margin-top:4px;">📝 ${escapeHtml(o.note)}</div>` : ''}
      </div>

      ${staffRole !== 'cashier' ? `
      <div style="display:flex; gap:6px; flex-wrap:wrap;">
        ${o.status === 'PENDING' ? `<button type="button" class="btn btn-blue" onclick="setOrderStatus('${o.id}', 'PREPARING')">👨‍🍳 ጀምር</button>` : ''}
        ${(o.status === 'PENDING' || o.status === 'PREPARING') ? `<button type="button" class="btn btn-green" onclick="setOrderStatus('${o.id}', 'READY')">✅ ዝግጁ</button>` : ''}
        ${o.status === 'READY' ? `<button type="button" class="btn btn-gray" onclick="setOrderStatus('${o.id}', 'COMPLETED')">📦 ተረክቧል</button>` : ''}
        ${(o.status === 'PENDING' || o.status === 'PREPARING') ? `<button type="button" class="btn btn-red" onclick="setOrderStatus('${o.id}', 'CANCELLED')">❌ ሰርዝ</button>` : ''}
      </div>` : ''}
    </div>
  `;

  if (serviceFilter === 'ALL') {
    const groups = [
      { key: 'dine_in', title: '🪑 እዚያው', items: pageOrders.filter(o => (o.serviceType || 'dine_in') === 'dine_in') },
      { key: 'takeaway', title: '🥡 ይዤ', items: pageOrders.filter(o => o.serviceType === 'takeaway') },
      { key: 'delivery', title: '🛵 ቢሮ', items: pageOrders.filter(o => o.serviceType === 'delivery') }
    ];
    container.innerHTML = `
      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:12px; align-items:start;">
        ${groups.map(g => `
          <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; padding:10px;">
            <div style="display:flex; justify-content:space-between; align-items:center; font-weight:800; font-size:13.5px; color:#18181b; margin-bottom:9px; padding-bottom:6px; border-bottom:1px solid #e2e8f0;">
              <span>${g.title}</span>
              <span style="background:#1e3a8a; color:#fff; font-size:11.5px; padding:2px 8px; border-radius:999px;">${g.items.length}</span>
            </div>
            ${g.items.length > 0 ? g.items.map(renderOrderCard).join('') : '<div style="text-align:center; padding:16px 6px; color:#94a3b8; font-size:12px;">ምንም የለም</div>'}
          </div>
        `).join('')}
      </div>
    `;
  } else {
    container.innerHTML = pageOrders.map(renderOrderCard).join('');
  }
}

window.setOrderStatus = async function (orderId, status) {
  const res = await kitchenFetch('/api/kitchen/orders/status', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ orderId, status })
  });
  if (res && res.ok) {
    const data = await res.json().catch(() => null);
    const ord = data && data.order;
    knownOrderStatuses.set(orderId, status);
    if (status === 'PENDING') {
      const code = ord ? `ተራ ${ord.pickupCode}` : 'ትዕዛዙ';
      const who = ord && ord.customerName ? ` (${ord.customerName})` : '';
      const toast = document.getElementById('notifToast');
      const tTitle = document.getElementById('notifToastTitle');
      const tBody = document.getElementById('notifToastBody');
      if (toast && tTitle && tBody) {
        tTitle.textContent = '✅ ወደ ወጥ ቤት ተልኳል!';
        tBody.textContent = `${code}${who} ወደ ወጥ ቤት ተልኳል`;
        toast.style.display = 'block';
        if (notifTimer) clearTimeout(notifTimer);
        notifTimer = setTimeout(() => { toast.style.display = 'none'; }, 4000);
      }
    } else if (status === 'PAYMENT_REJECTED') {
      const toast = document.getElementById('notifToast');
      const tTitle = document.getElementById('notifToastTitle');
      const tBody = document.getElementById('notifToastBody');
      if (toast && tTitle && tBody) {
        tTitle.textContent = '❌ ውድቅ ተደርጓል';
        tBody.textContent = ord ? `ተራ ${ord.pickupCode} ውድቅ ተደርጓል` : 'ትዕዛዙ ውድቅ ተደርጓል';
        toast.style.display = 'block';
        if (notifTimer) clearTimeout(notifTimer);
        notifTimer = setTimeout(() => { toast.style.display = 'none'; }, 4000);
      }
    }
    await loadDashboard();
  } else if (res) {
    const err = await res.json().catch(() => ({}));
    alert(err.message || 'ስህተት ተከስቷል');
    await loadDashboard();
  }
};

function renderMenuManage(menu) {
  const el = document.getElementById('menuManageList');
  el.innerHTML = menu.map(m => `
    <div class="menu-row">
      <div>
        <strong style="color:#18181b;">${escapeHtml(m.emoji || '🍽️')} ${escapeHtml(m.name)}</strong>
        <span style="font-size:12px; color:#71717a; margin-left:6px;">(${escapeHtml(m.category)} • ${Number(m.price).toLocaleString()} ETB)</span>
      </div>
      <div style="display:flex; gap:8px; align-items:center;">
        <button type="button" class="btn ${m.available !== false ? 'btn-green' : 'btn-red'}" onclick="toggleDish('${m.id}', ${m.available === false})">
          ${m.available !== false ? '🟢 አለ (Available)' : '❌ አልቋል (Sold Out)'}
        </button>
        <button type="button" class="btn btn-gray" onclick="deleteDish('${m.id}')">🗑️</button>
      </div>
    </div>
  `).join('');
}

window.toggleDish = async function (itemId, available) {
  const res = await kitchenFetch('/api/kitchen/menu/toggle', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ itemId, available })
  });
  if (res && res.ok) await loadDashboard();
};

window.deleteDish = async function (itemId) {
  if (!confirm('ይህን ምግብ ከሜኑው ማጥፋት ይፈልጋሉ?')) return;
  const res = await kitchenFetch('/api/kitchen/menu/delete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ itemId })
  });
  if (res && res.ok) await loadDashboard();
};

document.getElementById('addDishBtn').addEventListener('click', async () => {
  const name = document.getElementById('newDishName').value.trim();
  const category = document.getElementById('newDishCat').value;
  const price = document.getElementById('newDishPrice').value;
  const emoji = document.getElementById('newDishEmoji').value.trim() || '🍛';
  const description = document.getElementById('newDishDesc').value.trim();
  const res = await kitchenFetch('/api/kitchen/menu/add', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, category, price, emoji, description })
  });
  if (res && res.ok) {
    document.getElementById('newDishName').value = '';
    document.getElementById('newDishPrice').value = '';
    document.getElementById('newDishDesc').value = '';
    await loadDashboard();
  } else if (res) {
    const err = await res.json().catch(() => ({}));
    alert(err.message || 'ስህተት ተከስቷል');
  }
});

let settingsInitialized = false;
function fillSettingsForm(s) {
  const shareBox = document.getElementById('shareLinkBox');
  if (shareBox && s.slug) shareBox.value = `${window.location.origin}/r/${s.slug}`;
  if (settingsInitialized) return;
  settingsInitialized = true;
  document.getElementById('setRestName').value = s.restaurantName || '';
  document.getElementById('setArea').value = s.area || '';
  document.getElementById('setTelebirr').value = s.telebirrNumber || '';
  document.getElementById('setCbe').value = s.cbeAccount || '';
  document.getElementById('setDeliveryFee').value = s.deliveryFee ?? 20;
  const cutoffSel = document.getElementById('setCutoffTime');
  const cutoffVal = s.cutoffTime || '11:30';
  if (cutoffSel) {
    if (!Array.from(cutoffSel.options).some(o => o.value === cutoffVal)) {
      const opt = document.createElement('option');
      opt.value = cutoffVal;
      opt.textContent = formatEthiopianTime(cutoffVal);
      cutoffSel.appendChild(opt);
    }
    cutoffSel.value = cutoffVal;
  }
  document.getElementById('setEnforceCutoff').checked = !!s.enforceCutoff;
  document.getElementById('setAllowCash').checked = !!s.allowCash;
}

document.getElementById('saveSettingsBtn').addEventListener('click', async () => {
  const payload = {
    restaurantName: document.getElementById('setRestName').value,
    area: document.getElementById('setArea').value,
    telebirrNumber: document.getElementById('setTelebirr').value,
    cbeAccount: document.getElementById('setCbe').value,
    deliveryFee: Number(document.getElementById('setDeliveryFee').value),
    cutoffTime: document.getElementById('setCutoffTime').value,
    enforceCutoff: document.getElementById('setEnforceCutoff').checked,
    allowCash: document.getElementById('setAllowCash').checked
  };
  const newPin = document.getElementById('setNewPin').value.trim();
  if (newPin.length >= 4) payload.kitchenPin = newPin;
  const newCashierPin = document.getElementById('setNewCashierPin')?.value.trim() || '';
  if (newCashierPin.length >= 4) payload.cashierPin = newCashierPin;
  const newChefPin = document.getElementById('setNewChefPin')?.value.trim() || '';
  if (newChefPin.length >= 4) payload.chefPin = newChefPin;
  const res = await kitchenFetch('/api/kitchen/settings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  if (res && res.ok) {
    document.getElementById('setNewPin').value = '';
    if (document.getElementById('setNewCashierPin')) document.getElementById('setNewCashierPin').value = '';
    if (document.getElementById('setNewChefPin')) document.getElementById('setNewChefPin').value = '';
    settingsInitialized = false;
    const msg = document.getElementById('settingsSavedMsg');
    msg.style.display = 'block';
    setTimeout(() => { msg.style.display = 'none'; }, 2500);
    await loadDashboard();
  }
});

function showCopyDone() {
  const el = document.getElementById('copyFeedback');
  el.style.display = 'block';
  setTimeout(() => { el.style.display = 'none'; }, 2000);
}

document.getElementById('copyShareLinkBtn').addEventListener('click', () => {
  const url = document.getElementById('shareLinkBox').value || window.location.origin;
  navigator.clipboard.writeText(url).then(showCopyDone);
});

document.getElementById('copyShareMsgBtn').addEventListener('click', () => {
  const name = (snapshot && snapshot.info && snapshot.info.restaurantName) || 'ምግብ ቤታችን';
  const cutoff = (snapshot && snapshot.info && snapshot.info.cutoffTime) || '11:30';
  const url = document.getElementById('shareLinkBox').value || window.location.origin;
  const txt = `🍽️ ${name} — የምሳ ሰዓት ቅድመ-ትዕዛዝ!\nወረፋ ሳይጠብቁ እስከ ${cutoff} ድረስ ከፍለው እዚህ ይዘዙ 👇\n${url}`;
  navigator.clipboard.writeText(txt).then(showCopyDone);
});

const filterSlotEl = document.getElementById('filterSlotSelect');
if (filterSlotEl) filterSlotEl.addEventListener('change', () => snapshot && renderOrdersList(snapshot.orders || []));
const filterServiceEl = document.getElementById('filterServiceSelect');
if (filterServiceEl) filterServiceEl.addEventListener('change', () => { ordersPage = 1; if (snapshot) renderOrdersList(snapshot.orders || []); });
document.getElementById('filterStatusSelect').addEventListener('change', () => { ordersPage = 1; if (snapshot) renderOrdersList(snapshot.orders || []); });
document.getElementById('ordersPrevBtn')?.addEventListener('click', () => {
  if (ordersPage > 1) { ordersPage -= 1; if (snapshot) renderOrdersList(snapshot.orders || []); }
});
document.getElementById('ordersNextBtn')?.addEventListener('click', () => {
  ordersPage += 1;
  if (snapshot) renderOrdersList(snapshot.orders || []);
});

let viewEthYear = 2019;
let viewEthMonth = 4;

function syncEthPickerFromYmd(ymd) {
  const eth = gregorianYmdToEth(ymd);
  if (!eth) return;
  const trigger = document.getElementById('ethCalTrigger');
  if (trigger) trigger.textContent = `📅 ${eth.label} ▾`;
  const popup = document.getElementById('ethCalPopup');
  if (!popup || popup.style.display !== 'block') {
    viewEthYear = eth.year;
    viewEthMonth = eth.month;
    renderEthCalendarGrid();
  }
}

function renderEthCalendarGrid() {
  const titleEl = document.getElementById('ethCalTitle');
  const gridEl = document.getElementById('ethCalGrid');
  if (!titleEl || !gridEl) return;

  titleEl.textContent = `${ETH_MONTHS[viewEthMonth - 1] || ''} ${viewEthYear} ዓ.ም.`;
  const maxDays = viewEthMonth === 13 ? ((viewEthYear % 4 === 3) ? 6 : 5) : 30;
  const firstJdn = 1723856 + 365 * viewEthYear + Math.floor(viewEthYear / 4) + 30 * (viewEthMonth - 1);
  const startDow = (firstJdn + 1) % 7; // 0 = Sunday

  const selEth = gregorianYmdToEth(selectedReportYmd || (snapshot && snapshot.date));
  const todayG = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const todayEth = gregorianYmdToEth(todayG);

  const dows = ['እሑ', 'ሰኞ', 'ማክ', 'ረቡ', 'ሐሙ', 'ዓር', 'ቅዳ'];
  let html = dows.map(d => `<div class="eth-cal-dow">${d}</div>`).join('');
  for (let i = 0; i < startDow; i++) html += '<div></div>';

  for (let d = 1; d <= maxDays; d++) {
    const isSel = selEth && selEth.year === viewEthYear && selEth.month === viewEthMonth && selEth.day === d;
    const isToday = todayEth && todayEth.year === viewEthYear && todayEth.month === viewEthMonth && todayEth.day === d;
    html += `<button type="button" class="eth-cal-day ${isSel ? 'selected' : ''} ${isToday ? 'today' : ''}" data-eday="${d}">${d}</button>`;
  }
  gridEl.innerHTML = html;

  gridEl.querySelectorAll('.eth-cal-day[data-eday]').forEach(btn => {
    btn.addEventListener('click', () => {
      const day = parseInt(btn.getAttribute('data-eday'), 10);
      selectedReportYmd = ethToGregorianYmd(viewEthYear, viewEthMonth, day);
      const popup = document.getElementById('ethCalPopup');
      if (popup) popup.style.display = 'none';
      hasInitializedOrders = false;
      knownOrderStatuses.clear();
      loadDashboard();
    });
  });
}

const ethCalTrigger = document.getElementById('ethCalTrigger');
const ethCalPopup = document.getElementById('ethCalPopup');
if (ethCalTrigger && ethCalPopup) {
  ethCalTrigger.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = ethCalPopup.style.display === 'block';
    ethCalPopup.style.display = open ? 'none' : 'block';
    if (!open) renderEthCalendarGrid();
  });
  ethCalPopup.addEventListener('click', (e) => e.stopPropagation());
  document.addEventListener('click', () => { ethCalPopup.style.display = 'none'; });
}

document.getElementById('ethCalPrev')?.addEventListener('click', () => {
  viewEthMonth -= 1;
  if (viewEthMonth < 1) { viewEthMonth = 13; viewEthYear -= 1; }
  renderEthCalendarGrid();
});

document.getElementById('ethCalNext')?.addEventListener('click', () => {
  viewEthMonth += 1;
  if (viewEthMonth > 13) { viewEthMonth = 1; viewEthYear += 1; }
  renderEthCalendarGrid();
});

document.getElementById('ethTodayBtn')?.addEventListener('click', () => {
  selectedReportYmd = '';
  if (ethCalPopup) ethCalPopup.style.display = 'none';
  hasInitializedOrders = false;
  knownOrderStatuses.clear();
  loadDashboard();
});
const printReportBtn = document.getElementById('printReportBtn');
if (printReportBtn) {
  printReportBtn.addEventListener('click', () => window.print());
}

function bindStatFilter(statId, filterVal) {
  const box = document.getElementById(statId)?.closest('.stat-box');
  if (!box) return;
  box.style.cursor = 'pointer';
  box.addEventListener('click', () => {
    document.querySelector('.tab-btn[data-tab="orders"]')?.click();
    const sel = document.getElementById('filterStatusSelect');
    if (sel) {
      sel.value = filterVal;
      if (snapshot) renderOrdersList(snapshot.orders || []);
    }
    document.getElementById('ordersContainer')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
}
bindStatFilter('stPending', 'KITCHEN_ACTIVE');
bindStatFilter('stPreparing', 'KITCHEN_ACTIVE');
bindStatFilter('stReady', 'COMPLETED');

loadLoginHotels();
if (kitchenToken) {
  if (pinOverlay) pinOverlay.style.display = 'none';
  loadDashboard();
  connectStream();
}
setInterval(() => { if (kitchenToken) loadDashboard(); }, 5000);
