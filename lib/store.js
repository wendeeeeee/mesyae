const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const supabase = require('./supabase');

const DATA_DIR = path.join(__dirname, '..', 'data');
const STORE_FILE = path.join(DATA_DIR, 'store.json');
const RUNTIME_STORE_FILE = process.env.VERCEL
  ? path.join(os.tmpdir(), 'mesaye_store.json')
  : STORE_FILE;

const DEFAULT_TIME_SLOTS = [
  { id: 'asap', label: 'አሁን (በፍጥነት)' },
  { id: '07:00', label: 'ጠዋት 1:00 ሰዓት' },
  { id: '07:30', label: 'ጠዋት 1:30 ሰዓት' },
  { id: '08:00', label: 'ጠዋት 2:00 ሰዓት' },
  { id: '08:30', label: 'ጠዋት 2:30 ሰዓት' },
  { id: '09:00', label: 'ጠዋት 3:00 ሰዓት' },
  { id: '09:30', label: 'ጠዋት 3:30 ሰዓት' },
  { id: '10:00', label: 'ጠዋት 4:00 ሰዓት' },
  { id: '10:30', label: 'ጠዋት 4:30 ሰዓት' },
  { id: '11:00', label: 'ጠዋት 5:00 ሰዓት' },
  { id: '11:30', label: 'ጠዋት 5:30 ሰዓት' },
  { id: '12:00', label: 'ቀን 6:00 ሰዓት' },
  { id: '12:15', label: 'ቀን 6:15 ሰዓት' },
  { id: '12:30', label: 'ቀን 6:30 ሰዓት' },
  { id: '12:45', label: 'ቀን 6:45 ሰዓት' },
  { id: '13:00', label: 'ቀን 7:00 ሰዓት' },
  { id: '13:15', label: 'ቀን 7:15 ሰዓት' },
  { id: '13:30', label: 'ቀን 7:30 ሰዓት' },
  { id: '14:00', label: 'ቀን 8:00 ሰዓት' },
  { id: '15:00', label: 'ቀን 9:00 ሰዓት' },
  { id: '16:00', label: 'ቀን 10:00 ሰዓት' },
  { id: '17:00', label: 'ቀን 11:00 ሰዓት' },
  { id: '18:00', label: 'ምሽት 12:00 ሰዓት' },
  { id: '18:30', label: 'ምሽት 12:30 ሰዓት' },
  { id: '19:00', label: 'ምሽት 1:00 ሰዓት' },
  { id: '19:30', label: 'ምሽት 1:30 ሰዓት' },
  { id: '20:00', label: 'ምሽት 2:00 ሰዓት' },
  { id: '20:30', label: 'ምሽት 2:30 ሰዓት' },
  { id: '21:00', label: 'ምሽት 3:00 ሰዓት' }
];

const DEFAULT_RESTAURANTS = [
  {
    id: 'rest_enat',
    slug: 'enat',
    name: 'እናት ሆቴል (Enat Hotel)',
    area: 'ቦሌ / አትላስ (Bole Atlas)',
    subtitle: 'የምሳ ሰዓት ቅድመ-ትዕዛዝ — ሳይጠብቁ በሰዓቱ ይመገቡ!',
    phone: '0911000000',
    telebirrNumber: '0911000000',
    cbeAccount: '1000123456789',
    deliveryFee: 20,
    cutoffTime: '11:30',
    enforceCutoff: false,
    allowCash: false,
    kitchenPin: (process.env.KITCHEN_PIN || '1234').trim(),
    cashierPin: '1111',
    chefPin: '2222',
    active: true,
    timeSlots: DEFAULT_TIME_SLOTS,
    menu: [
      { id: 'm1', name: 'ልዩ በያይነቱ', category: 'ጾም', price: 220, emoji: '🥗', description: 'እንጀራ፣ ሽሮ፣ ምስር፣ ጎመን', available: true },
      { id: 'm2', name: 'ሽሮ ተጋቢኖ', category: 'ጾም', price: 180, emoji: '🍲', description: 'በሸክላ ሞቅ ያለ ሽሮ', available: true },
      { id: 'm3', name: 'የበግ ጥብስ', category: 'ፍስግ', price: 380, emoji: '🥩', description: 'በቅቤና ሮዝሜሪ', available: true },
      { id: 'm4', name: 'ክትፎ ስፔሻል', category: 'ፍስግ', price: 420, emoji: '🍖', description: 'ከአይብና ጎመን ጋር', available: true },
      { id: 'm5', name: 'ፓስታ', category: 'ጾም', price: 190, emoji: '🍝', description: 'የቲማቲም ስጎ', available: true },
      { id: 'm6', name: 'ውሃ / ለስላሳ', category: 'መጠጥ', price: 45, emoji: '🥤', description: 'ቀዝቃዛ መጠጥ', available: true }
    ]
  },
  {
    id: 'rest_sunrise',
    slug: 'sunrise',
    name: 'ሰንራይዝ ካፌ እና ሬስቶራንት (Sunrise Cafe)',
    area: 'ፒያሳ / ቸርችል (Piazza)',
    subtitle: 'ፈጣን የቢሮ ምሳ — ክፍያ አረጋግጠው ሳይቆሙ ይውሰዱ!',
    phone: '0922000000',
    telebirrNumber: '0922000000',
    cbeAccount: '1000987654321',
    deliveryFee: 25,
    cutoffTime: '11:30',
    enforceCutoff: false,
    allowCash: false,
    kitchenPin: '5678',
    cashierPin: '1111',
    chefPin: '2222',
    active: true,
    timeSlots: DEFAULT_TIME_SLOTS,
    menu: [
      { id: 's1', name: 'ቺክን ራፕ', category: 'ፍስግ', price: 340, emoji: '🌯', description: 'ከችፕስ ጋር', available: true },
      { id: 's2', name: 'ቢፍ በርገር', category: 'ፍስግ', price: 360, emoji: '🍔', description: 'ከቺዝና ችፕስ ጋር', available: true },
      { id: 's3', name: 'የጾም ፍርፍር', category: 'ጾም', price: 170, emoji: '🍛', description: 'በበርበሬ', available: true },
      { id: 's4', name: 'ማኪያቶ + ኬክ', category: 'መጠጥ', price: 90, emoji: '☕', description: 'ትኩስ ማኪያቶ', available: true }
    ]
  }
];

function toEatDate(input = Date.now()) {
  const ms = (input instanceof Date) ? input.getTime() : new Date(input).getTime();
  return new Date(ms + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function getEatClock(input = Date.now()) {
  const ms = (input instanceof Date) ? input.getTime() : new Date(input).getTime();
  const d = new Date(ms + 3 * 60 * 60 * 1000);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function normalizeSlug(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^[-_]+|[-_]+$/g, '')
    .slice(0, 48);
}

function extractPaymentRef(rawRef, paymentMethod) {
  let clean = String(rawRef || '').trim();
  if (!clean) return '';
  if (paymentMethod === 'telebirr') {
    const urlMatch = clean.match(/transactioninfo\.ethiotelecom\.et\/receipt\/([A-Za-z0-9]+)/i);
    if (urlMatch && urlMatch[1]) {
      return urlMatch[1].trim().toUpperCase();
    }
    // Extract common Telebirr SMS TXN ID pattern like "transaction number is CJK49..."
    const smsMatch = clean.match(/transaction\s*(?:number|id|no\.?|ref)?\s*(?:is|:)?\s*([A-Za-z0-9]{6,24})/i);
    if (smsMatch && smsMatch[1]) {
      return smsMatch[1].trim().toUpperCase();
    }
  }
  if (paymentMethod === 'cbe') {
    const cbeMatch = clean.match(/\b(FT[A-Za-z0-9]{6,20})\b/i);
    if (cbeMatch && cbeMatch[1]) {
      return cbeMatch[1].trim().toUpperCase();
    }
  }
  // Single clean token / alphanumeric code
  return clean.replace(/\s+/g, '').toUpperCase().slice(0, 40);
}

class Store {
  constructor(filePath = RUNTIME_STORE_FILE) {
    this.filePath = filePath;
    if (process.env.VERCEL && this.filePath === RUNTIME_STORE_FILE && !fs.existsSync(this.filePath) && fs.existsSync(STORE_FILE)) {
      try {
        fs.copyFileSync(STORE_FILE, this.filePath);
      } catch (e) { }
    }
    this.data = this._load();
  }

  _ensureDir() {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  }

  _load() {
    this._ensureDir();
    try {
      if (fs.existsSync(this.filePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
        // Migrate v1 single-restaurant store cleanly into multi-restaurant v2
        if (!Array.isArray(parsed.restaurants)) {
          const oldSettings = parsed.settings || {};
          const migrated = clone(DEFAULT_RESTAURANTS[0]);
          migrated.name = oldSettings.restaurantName || migrated.name;
          migrated.subtitle = oldSettings.subtitle || migrated.subtitle;
          migrated.phone = oldSettings.phone || migrated.phone;
          migrated.telebirrNumber = oldSettings.telebirrNumber || migrated.telebirrNumber;
          migrated.deliveryFee = oldSettings.deliveryFee ?? migrated.deliveryFee;
          migrated.cutoffTime = oldSettings.cutoffTime || migrated.cutoffTime;
          migrated.enforceCutoff = !!oldSettings.enforceCutoff;
          migrated.kitchenPin = oldSettings.kitchenPin || migrated.kitchenPin;
          if (Array.isArray(parsed.menu) && parsed.menu.length > 0) migrated.menu = parsed.menu;
          const oldOrders = Array.isArray(parsed.orders)
            ? parsed.orders.map(o => ({
              ...o,
              restaurantSlug: o.restaurantSlug || migrated.slug,
              restaurantName: o.restaurantName || migrated.name
            }))
            : [];
          const upgraded = {
            restaurants: [migrated, clone(DEFAULT_RESTAURANTS[1])],
            orders: oldOrders,
            nextOrderSeq: Number.isInteger(parsed.nextOrderSeq) ? parsed.nextOrderSeq : 101,
            superAdminPin: (process.env.SUPER_ADMIN_PIN || '9999').trim()
          };
          this._write(upgraded);
          return upgraded;
        }
        return {
          restaurants: parsed.restaurants,
          orders: Array.isArray(parsed.orders) ? parsed.orders : [],
          nextOrderSeq: Number.isInteger(parsed.nextOrderSeq) ? parsed.nextOrderSeq : 101,
          superAdminPin: parsed.superAdminPin || (process.env.SUPER_ADMIN_PIN || '9999').trim()
        };
      }
    } catch (e) {
      console.error('[Store] Failed reading store.json, using defaults:', e.message);
    }
    const fresh = {
      restaurants: clone(DEFAULT_RESTAURANTS),
      orders: [],
      nextOrderSeq: 101,
      superAdminPin: (process.env.SUPER_ADMIN_PIN || '9999').trim()
    };
    this._write(fresh);
    return fresh;
  }

  _write(payload = this.data) {
    this._ensureDir();
    const tmp = `${this.filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
    fs.renameSync(tmp, this.filePath);
  }

  isSupabaseEnabled() {
    return supabase.isSupabaseEnabled();
  }

  async syncFromSupabase() {
    if (!supabase.isSupabaseEnabled()) return false;
    const { restaurants, orders } = await supabase.fetchAllFromSupabase(clone(DEFAULT_RESTAURANTS));
    this.data.restaurants = restaurants;
    this.data.orders = orders;
    return true;
  }

  async persistOrder(order) {
    if (!supabase.isSupabaseEnabled() || !order) return;
    await supabase.upsertOrder(order);
  }

  async persistRestaurantBySlug(slug) {
    if (!supabase.isSupabaseEnabled()) return;
    const rest = this.getRestaurantBySlug(slug, true);
    if (rest) await supabase.upsertRestaurant(rest);
  }

  _isSubscriptionValid(r, eatDate = toEatDate()) {
    if (!r || r.active === false) return false;
    if (r.subscriptionExpiresAt && r.subscriptionExpiresAt < eatDate) return false;
    return true;
  }

  listPublicRestaurants() {
    const eatDate = toEatDate();
    const eatClock = getEatClock();
    return this.data.restaurants
      .filter(r => this._isSubscriptionValid(r, eatDate))
      .map(r => {
        const isAfterCutoff = !!(r.cutoffTime && eatClock > r.cutoffTime);
        return {
          id: r.id,
          slug: r.slug,
          name: r.name,
          area: r.area || '',
          subtitle: r.subtitle || '',
          telebirrNumber: r.telebirrNumber || r.phone || '',
          cbeAccount: r.cbeAccount || '',
          deliveryFee: Number(r.deliveryFee) || 0,
          cutoffTime: r.cutoffTime || '11:30',
          enforceCutoff: !!r.enforceCutoff,
          allowCash: !!r.allowCash,
          isAfterCutoff,
          acceptingOrders: !r.enforceCutoff || !isAfterCutoff,
          eatDate,
          eatClock,
          menuCount: Array.isArray(r.menu) ? r.menu.filter(m => m.available !== false).length : 0
        };
      });
  }

  getRestaurantBySlug(slug, includeInactive = false) {
    const clean = normalizeSlug(slug);
    if (!clean) return null;
    const found = this.data.restaurants.find(r => r.slug === clean);
    if (!found) return null;
    if (!includeInactive && !this._isSubscriptionValid(found)) return null;
    return found;
  }

  getPublicRestaurantBundle(slug) {
    const r = slug
      ? this.getRestaurantBySlug(slug, false)
      : (this.data.restaurants.find(item => this._isSubscriptionValid(item)) || null);
    if (!r) return null;
    const eatDate = toEatDate();
    const eatClock = getEatClock();
    const isAfterCutoff = !!(r.cutoffTime && eatClock > r.cutoffTime);
    const activeQueueCount = this.data.orders.filter(o =>
      o.restaurantSlug === r.slug &&
      o.orderDate === eatDate &&
      ['AWAITING_PAYMENT', 'PENDING', 'PREPARING'].includes(o.status)
    ).length;
    return {
      info: {
        id: r.id,
        slug: r.slug,
        restaurantName: r.name,
        area: r.area || '',
        subtitle: r.subtitle || '',
        phone: r.phone || '',
        telebirrNumber: r.telebirrNumber || '',
        cbeAccount: r.cbeAccount || '',
        deliveryFee: Number(r.deliveryFee) || 0,
        cutoffTime: r.cutoffTime || '11:30',
        enforceCutoff: !!r.enforceCutoff,
        allowCash: !!r.allowCash,
        isAfterCutoff,
        acceptingOrders: !r.enforceCutoff || !isAfterCutoff,
        activeQueueCount,
        eatDate,
        eatClock,
        timeSlots: r.timeSlots || DEFAULT_TIME_SLOTS
      },
      menu: r.menu || []
    };
  }

  isDuplicatePaymentRef(cleanRef) {
    if (!cleanRef) return false;
    const target = cleanRef.toUpperCase();
    return this.data.orders.some(o =>
      o &&
      o.paymentRef &&
      o.paymentRef.toUpperCase() === target &&
      o.status !== 'PAYMENT_REJECTED' &&
      o.status !== 'CANCELLED'
    );
  }

  createOrder(payload) {
    const slug = normalizeSlug(payload.restaurantSlug || (this.data.restaurants[0] && this.data.restaurants[0].slug));
    const rest = this.getRestaurantBySlug(slug, false);
    if (!rest) {
      throw new Error('የተመረጠው ሬስቶራንት አልተገኘም ወይም ተዘግቷል');
    }

    const eatDate = toEatDate();
    const eatClock = getEatClock();
    const isAfterCutoff = !!(rest.cutoffTime && eatClock > rest.cutoffTime);
    if (rest.enforceCutoff && isAfterCutoff) {
      throw new Error(`⏳ የ ${rest.name} የቅድመ-ትዕዛዝ ሰዓት (${rest.cutoffTime}) አልፏል!`);
    }

    const customerName = String(payload.customerName || '').trim();
    const customerPhone = String(payload.customerPhone || '').trim();
    const officeName = String(payload.officeName || '').trim();
    const serviceType = ['dine_in', 'takeaway', 'delivery'].includes(payload.serviceType)
      ? payload.serviceType
      : 'dine_in';
    const timeSlot = String(payload.timeSlot || 'አሁን').trim().slice(0, 40) || 'አሁን';
    const paymentMethod = ['cash', 'telebirr', 'cbe'].includes(payload.paymentMethod)
      ? payload.paymentMethod
      : 'telebirr';
    const note = String(payload.note || '').trim().slice(0, 200);

    if (customerName.length < 2) {
      throw new Error('እባክዎ ስምዎን ያስገቡ (ቢያንስ 2 ፊደል)');
    }
    const cleanDigits = customerPhone.replace(/[\s\-()]/g, '');
    if (serviceType === 'delivery' && officeName.length < 2) {
      throw new Error('ለቢሮ Delivery እባክዎ የቢሮ/ሕንፃ ስም ያስገቡ');
    }

    if (paymentMethod === 'cash' && !rest.allowCash) {
      throw new Error('💳 የውሸት ትዕዛዝ ለመከላከል መጀመሪያ በ Telebirr ወይም CBE ከፍለው የክፍያ ቁጥር (TXN ID) ማስገባት ግዴታ ነው!');
    }

    let cleanRef = '';
    if (paymentMethod !== 'cash') {
      cleanRef = extractPaymentRef(payload.paymentRef, paymentMethod);
      if (cleanRef.length < 4) {
        throw new Error('⚠️ እባክዎ መጀመሪያ ከፍለው ትክክለኛ የ Telebirr / CBE Transaction ID (ቢያንስ 4 ፊደል/ቁጥር) ያስገቡ!');
      }
      if (this.isDuplicatePaymentRef(cleanRef)) {
        throw new Error(`⚠️ ይህ Transaction ID (${cleanRef}) ቀድሞ ጥቅም ላይ ውሏል! ተደጋጋሚ TXN መጠቀም አይቻልም።`);
      }
    }

    const rawItems = Array.isArray(payload.items) ? payload.items : [];
    if (rawItems.length === 0) {
      throw new Error('እባክዎ ቢያንስ 1 ምግብ ይምረጡ');
    }

    const resolvedItems = [];
    let subtotal = 0;
    for (const reqItem of rawItems) {
      const qty = Math.floor(Number(reqItem.qty) || 0);
      if (qty < 1 || qty > 30) continue;
      const menuItem = (rest.menu || []).find(m => m.id === String(reqItem.id));
      if (!menuItem) throw new Error('የተመረጠው ምግብ አልተገኘም');
      if (menuItem.available === false) {
        throw new Error(`❌ «${menuItem.name}» ዛሬ አልቋል፤ እባክዎ ሌላ ይምረጡ`);
      }
      const lineTotal = menuItem.price * qty;
      subtotal += lineTotal;
      resolvedItems.push({
        id: menuItem.id,
        name: menuItem.name,
        emoji: menuItem.emoji || '🍽️',
        price: menuItem.price,
        qty,
        lineTotal
      });
    }

    if (resolvedItems.length === 0) {
      throw new Error('እባክዎ ትክክለኛ የምግብ ብዛት ይምረጡ');
    }

    const deliveryFee = serviceType === 'delivery' ? (Number(rest.deliveryFee) || 0) : 0;
    const total = subtotal + deliveryFee;
    const todayCount = this.data.orders.filter(
      o => o.restaurantSlug === rest.slug && o.orderDate === eatDate
    ).length;
    const pickupCode = `#${todayCount + 1}`;
    const initialStatus = paymentMethod === 'cash' ? 'PENDING' : 'AWAITING_PAYMENT';

    const order = {
      id: 'ord_' + crypto.randomUUID().slice(0, 10),
      pickupCode,
      restaurantSlug: rest.slug,
      restaurantName: rest.name,
      orderDate: eatDate,
      customerName: customerName.slice(0, 40),
      customerPhone: cleanDigits.slice(0, 20),
      officeName: officeName.slice(0, 50),
      serviceType,
      timeSlot,
      paymentMethod,
      paymentRef: cleanRef,
      paymentVerified: paymentMethod === 'cash',
      note,
      items: resolvedItems,
      subtotal,
      deliveryFee,
      total,
      status: initialStatus,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    this.data.orders.unshift(order);
    if (this.data.orders.length > 3000) {
      this.data.orders = this.data.orders.slice(0, 3000);
    }
    this._write();
    return this._enrichOrderQueue(order);
  }

  _enrichOrderQueue(order) {
    if (!order) return null;
    if (!['AWAITING_PAYMENT', 'PENDING', 'PREPARING'].includes(order.status)) {
      return { ...order, ordersAhead: 0, queuePosition: null };
    }
    const isBefore = (o) => o.createdAt < order.createdAt || (o.createdAt === order.createdAt && o.id < order.id);
    const activeAhead = this.data.orders.filter(o =>
      o.id !== order.id &&
      o.restaurantSlug === order.restaurantSlug &&
      o.orderDate === order.orderDate &&
      isBefore(o) &&
      (
        (order.status === 'AWAITING_PAYMENT' && ['AWAITING_PAYMENT', 'PENDING', 'PREPARING'].includes(o.status)) ||
        (order.status !== 'AWAITING_PAYMENT' && (o.status === 'PENDING' || o.status === 'PREPARING'))
      )
    ).length;
    return { ...order, ordersAhead: activeAhead, queuePosition: activeAhead + 1 };
  }

  getOrdersByPhone(phone, slug = null, orderDate = toEatDate()) {
    const clean = String(phone || '').replace(/[\s\-()]/g, '');
    if (!clean) return [];
    const last9 = clean.length >= 9 ? clean.slice(-9) : clean;
    const cleanSlug = slug ? normalizeSlug(slug) : '';
    return this.data.orders
      .filter(o =>
        o.orderDate === orderDate &&
        (!cleanSlug || o.restaurantSlug === cleanSlug) &&
        !!o.customerPhone &&
        (o.customerPhone === clean || o.customerPhone.endsWith(last9))
      )
      .map(o => this._enrichOrderQueue(o));
  }

  getOrderById(orderId) {
    const found = this.data.orders.find(o => o.id === orderId) || null;
    return this._enrichOrderQueue(found);
  }

  getKitchenSnapshot(slug, date = toEatDate()) {
    const rest = this.getRestaurantBySlug(slug, true);
    if (!rest) return null;
    const dayOrders = this.data.orders.filter(o => o.restaurantSlug === rest.slug && o.orderDate === date);
    const dishTallyMap = new Map();
    let totalRevenue = 0;
    const counts = {
      total: dayOrders.length,
      AWAITING_PAYMENT: 0,
      PENDING: 0,
      PREPARING: 0,
      READY: 0,
      COMPLETED: 0,
      PAYMENT_REJECTED: 0,
      CANCELLED: 0
    };

    for (const o of dayOrders) {
      if (Object.prototype.hasOwnProperty.call(counts, o.status)) {
        counts[o.status] += 1;
      }
      // Count verified revenue ONLY (exclude AWAITING_PAYMENT, PAYMENT_REJECTED, CANCELLED)
      if (['PENDING', 'PREPARING', 'READY', 'COMPLETED'].includes(o.status)) {
        totalRevenue += Number(o.total) || 0;
      }
      // Chef Batch Tally ONLY counts payment-verified PENDING/PREPARING orders (never cook unpaid orders!)
      if (o.status === 'PENDING' || o.status === 'PREPARING') {
        for (const it of (o.items || [])) {
          const cur = dishTallyMap.get(it.id) || { id: it.id, name: it.name, emoji: it.emoji, qty: 0 };
          cur.qty += it.qty;
          dishTallyMap.set(it.id, cur);
        }
      }
    }

    const dishTally = Array.from(dishTallyMap.values()).sort((a, b) => b.qty - a.qty);
    return {
      date,
      counts,
      totalRevenue,
      dishTally,
      orders: dayOrders,
      menu: rest.menu || [],
      info: this.getPublicRestaurantBundle(rest.slug)?.info || null,
      settings: {
        slug: rest.slug,
        restaurantName: rest.name,
        area: rest.area || '',
        subtitle: rest.subtitle || '',
        phone: rest.phone || '',
        telebirrNumber: rest.telebirrNumber || '',
        cbeAccount: rest.cbeAccount || '',
        deliveryFee: rest.deliveryFee ?? 20,
        cutoffTime: rest.cutoffTime || '11:30',
        enforceCutoff: !!rest.enforceCutoff,
        allowCash: !!rest.allowCash,
        active: rest.active !== false,
        timeSlots: rest.timeSlots || DEFAULT_TIME_SLOTS
      }
    };
  }

  updateOrderStatus(slug, orderId, nextStatus) {
    const allowed = ['AWAITING_PAYMENT', 'PENDING', 'PREPARING', 'READY', 'COMPLETED', 'PAYMENT_REJECTED', 'CANCELLED'];
    if (!allowed.includes(nextStatus)) {
      throw new Error('Invalid order status');
    }
    const order = this.data.orders.find(o => o.id === orderId && o.restaurantSlug === normalizeSlug(slug));
    if (!order) throw new Error('ትዕዛዙ አልተገኘም');
    if (nextStatus === 'PENDING' || nextStatus === 'PREPARING' || nextStatus === 'READY' || nextStatus === 'COMPLETED') {
      order.paymentVerified = true;
    }
    if (nextStatus === 'PAYMENT_REJECTED') {
      order.paymentVerified = false;
    }
    order.status = nextStatus;
    order.updatedAt = new Date().toISOString();
    this._write();
    return order;
  }

  toggleMenuItem(slug, itemId, available) {
    const rest = this.getRestaurantBySlug(slug, true);
    if (!rest) throw new Error('ሬስቶራንቱ አልተገኘም');
    const item = (rest.menu || []).find(m => m.id === itemId);
    if (!item) throw new Error('ምግቡ አልተገኘም');
    item.available = available !== undefined ? !!available : !item.available;
    this._write();
    return item;
  }

  addMenuItem(slug, { name, category, price, emoji, description }) {
    const rest = this.getRestaurantBySlug(slug, true);
    if (!rest) throw new Error('ሬስቶራንቱ አልተገኘም');
    const cleanName = String(name || '').trim();
    const numPrice = Math.round(Number(price) || 0);
    if (cleanName.length < 2) throw new Error('የምግብ ስም ያስገቡ');
    if (numPrice < 1 || numPrice > 50000) throw new Error('ትክክለኛ ዋጋ ያስገቡ');
    const item = {
      id: 'm_' + crypto.randomUUID().slice(0, 6),
      name: cleanName.slice(0, 50),
      category: ['ቁርስ', 'ምሳ', 'እራት', 'ጾም', 'ፍስግ', 'መጠጥ'].includes(category) ? category : 'ምሳ',
      price: numPrice,
      emoji: String(emoji || '🍽️').slice(0, 8),
      description: String(description || '').trim().slice(0, 100),
      available: true
    };
    rest.menu = rest.menu || [];
    rest.menu.push(item);
    this._write();
    return item;
  }

  deleteMenuItem(slug, itemId) {
    const rest = this.getRestaurantBySlug(slug, true);
    if (!rest) throw new Error('ሬስቶራንቱ አልተገኘም');
    const before = (rest.menu || []).length;
    rest.menu = (rest.menu || []).filter(m => m.id !== itemId);
    if (rest.menu.length === before) throw new Error('ምግቡ አልተገኘም');
    this._write();
    return true;
  }

  updateRestaurantSettings(slug, patch = {}) {
    const rest = this.getRestaurantBySlug(slug, true);
    if (!rest) throw new Error('ሬስቶራንቱ አልተገኘም');
    if (typeof patch.restaurantName === 'string' && patch.restaurantName.trim().length >= 2) {
      rest.name = patch.restaurantName.trim().slice(0, 60);
    }
    if (typeof patch.area === 'string') {
      rest.area = patch.area.trim().slice(0, 60);
    }
    if (typeof patch.subtitle === 'string') {
      rest.subtitle = patch.subtitle.trim().slice(0, 120);
    }
    if (typeof patch.phone === 'string' && patch.phone.trim().length >= 6) {
      rest.phone = patch.phone.trim().slice(0, 20);
    }
    if (typeof patch.telebirrNumber === 'string' && patch.telebirrNumber.trim().length >= 6) {
      rest.telebirrNumber = patch.telebirrNumber.trim().slice(0, 25);
    }
    if (typeof patch.cbeAccount === 'string') {
      rest.cbeAccount = patch.cbeAccount.trim().slice(0, 30);
    }
    if (patch.deliveryFee !== undefined && Number.isFinite(Number(patch.deliveryFee))) {
      rest.deliveryFee = Math.max(0, Math.min(5000, Math.round(Number(patch.deliveryFee))));
    }
    if (typeof patch.cutoffTime === 'string' && /^\d{2}:\d{2}$/.test(patch.cutoffTime.trim())) {
      rest.cutoffTime = patch.cutoffTime.trim();
    }
    if (patch.enforceCutoff !== undefined) {
      rest.enforceCutoff = !!patch.enforceCutoff;
    }
    if (patch.allowCash !== undefined) {
      rest.allowCash = !!patch.allowCash;
    }
    if (typeof patch.kitchenPin === 'string' && patch.kitchenPin.trim().length >= 4) {
      rest.kitchenPin = patch.kitchenPin.trim().slice(0, 20);
    }
    if (typeof patch.cashierPin === 'string' && patch.cashierPin.trim().length >= 4) {
      rest.cashierPin = patch.cashierPin.trim().slice(0, 20);
    }
    if (typeof patch.chefPin === 'string' && patch.chefPin.trim().length >= 4) {
      rest.chefPin = patch.chefPin.trim().slice(0, 20);
    }
    this._write();
    return this.getKitchenSnapshot(rest.slug)?.settings;
  }

  _pinMatches(expectedStr, providedStr) {
    if (!expectedStr || !providedStr) return false;
    const expected = Buffer.from(String(expectedStr), 'utf8');
    const provided = Buffer.from(String(providedStr).trim(), 'utf8');
    return expected.length === provided.length && crypto.timingSafeEqual(expected, provided);
  }

  verifyKitchenLogin(slug, pin) {
    const rest = this.getRestaurantBySlug(slug, true);
    if (!rest) return null;
    if (rest.active === false) {
      throw new Error('⚠️ ይህ ሬስቶራንት በጊዜያዊነት ታግዷል፤ እባክዎ የሲስተሙን አስተዳዳሪ ያነጋግሩ');
    }
    if (rest.subscriptionExpiresAt && rest.subscriptionExpiresAt < toEatDate()) {
      throw new Error('⚠️ የዚህ ሆቴል ወርሃዊ Subscription ጊዜ አልቋል፤ እባክዎ ክፍያ ፈጽመው ያሳድሱ!');
    }
    if (this._pinMatches(rest.kitchenPin || '1234', pin)) {
      return { restaurant: rest, staffRole: 'manager' };
    }
    if (this._pinMatches(rest.cashierPin || '1111', pin)) {
      return { restaurant: rest, staffRole: 'cashier' };
    }
    if (this._pinMatches(rest.chefPin || '2222', pin)) {
      return { restaurant: rest, staffRole: 'kitchen' };
    }
    return null;
  }

  // Super Admin controls
  verifySuperAdminPin(pin) {
    const expected = Buffer.from(String(this.data.superAdminPin || '9999'), 'utf8');
    const provided = Buffer.from(String(pin || '').trim(), 'utf8');
    return expected.length === provided.length && crypto.timingSafeEqual(expected, provided);
  }

  getSuperAdminOverview(date = toEatDate()) {
    const restaurants = this.data.restaurants.map(r => {
      const orders = this.data.orders.filter(o => o.restaurantSlug === r.slug);
      const todayOrders = orders.filter(o => o.orderDate === date);
      const exp = r.subscriptionExpiresAt || '';
      const daysLeft = exp ? Math.ceil((new Date(`${exp}T00:00:00Z`) - new Date(`${date}T00:00:00Z`)) / 86400000) : null;
      return {
        id: r.id,
        slug: r.slug,
        name: r.name,
        area: r.area || '',
        phone: r.phone || '',
        telebirrNumber: r.telebirrNumber || '',
        cbeAccount: r.cbeAccount || '',
        allowCash: !!r.allowCash,
        active: r.active !== false,
        monthlyFee: Number(r.monthlyFee) || 500,
        subscriptionExpiresAt: exp,
        daysLeft,
        isExpired: !!(exp && exp < date),
        menuCount: (r.menu || []).length,
        todayOrderCount: todayOrders.length,
        totalOrderCount: orders.length
      };
    });
    return { date, restaurants };
  }

  createRestaurant({ name, slug, area, phone, telebirrNumber, cbeAccount, kitchenPin, cashierPin, chefPin, deliveryFee, monthlyFee, subscriptionDays }) {
    const cleanName = String(name || '').trim();
    const cleanSlug = normalizeSlug(slug || cleanName);
    if (cleanName.length < 2) throw new Error('የሆቴል/ሬስቶራንት ስም ያስገቡ');
    if (cleanSlug.length < 2) throw new Error('ትክክለኛ Slug (ለምሳሌ golden-hotel) ያስገቡ');
    if (this.data.restaurants.some(r => r.slug === cleanSlug)) {
      throw new Error(`Slug (${cleanSlug}) ቀድሞ ተይዟል፤ ሌላ ይምረጡ`);
    }
    const pin = String(kitchenPin || '1234').trim();
    if (pin.length < 4) throw new Error('Manager PIN ቢያንስ 4 አሃዝ መሆን አለበት');
    const cPin = String(cashierPin || '1111').trim();
    const kPin = String(chefPin || '2222').trim();
    const days = Math.max(1, Math.min(3650, Math.round(Number(subscriptionDays) || 30)));
    const expMs = new Date(`${toEatDate()}T00:00:00Z`).getTime() + days * 86400000;
    const subscriptionExpiresAt = new Date(expMs).toISOString().slice(0, 10);

    const newRest = {
      id: 'rest_' + crypto.randomUUID().slice(0, 6),
      slug: cleanSlug,
      name: cleanName.slice(0, 60),
      area: String(area || '').trim().slice(0, 60),
      subtitle: 'የምሳ ሰዓት ቅድመ-ትዕዛዝ — ከፍለው ወረፋ ሳይጠብቁ በሰዓቱ ይመገቡ!',
      phone: String(phone || '').trim().slice(0, 20),
      telebirrNumber: String(telebirrNumber || phone || '').trim().slice(0, 25),
      cbeAccount: String(cbeAccount || '').trim().slice(0, 30),
      deliveryFee: Math.max(0, Math.round(Number(deliveryFee) || 20)),
      cutoffTime: '11:30',
      enforceCutoff: false,
      allowCash: false,
      kitchenPin: pin.slice(0, 20),
      cashierPin: (cPin.length >= 4 ? cPin : '1111').slice(0, 20),
      chefPin: (kPin.length >= 4 ? kPin : '2222').slice(0, 20),
      active: true,
      monthlyFee: Math.max(0, Math.round(Number(monthlyFee) || 500)),
      subscriptionExpiresAt,
      timeSlots: clone(DEFAULT_TIME_SLOTS),
      menu: [
        { id: 'm_' + crypto.randomUUID().slice(0, 5), name: 'ልዩ በያይነቱ', category: 'ጾም', price: 220, emoji: '🥗', description: 'ትኩስ እንጀራ በአትክልት እና ሽሮ', available: true },
        { id: 'm_' + crypto.randomUUID().slice(0, 5), name: 'የበግ ጥብስ', category: 'ፍስግ', price: 380, emoji: '🥩', description: 'ትኩስ ጥብስ ከሚጥሚጣ ጋር', available: true }
      ]
    };
    this.data.restaurants.push(newRest);
    this._write();
    return newRest;
  }

  toggleRestaurantActive(slug, active) {
    const rest = this.getRestaurantBySlug(slug, true);
    if (!rest) throw new Error('ሬስቶራንቱ አልተገኘም');
    rest.active = active !== undefined ? !!active : (rest.active === false);
    this._write();
    return rest;
  }

  renewSubscription(slug, days = 30, monthlyFee) {
    const rest = this.getRestaurantBySlug(slug, true);
    if (!rest) throw new Error('ሬስቶራንቱ አልተገኘም');
    const today = toEatDate();
    const base = (rest.subscriptionExpiresAt && rest.subscriptionExpiresAt >= today)
      ? rest.subscriptionExpiresAt
      : today;
    const addDays = Math.max(1, Math.min(3650, Math.round(Number(days) || 30)));
    const nextMs = new Date(`${base}T00:00:00Z`).getTime() + addDays * 86400000;
    rest.subscriptionExpiresAt = new Date(nextMs).toISOString().slice(0, 10);
    if (monthlyFee !== undefined && Number.isFinite(Number(monthlyFee))) {
      rest.monthlyFee = Math.max(0, Math.round(Number(monthlyFee)));
    }
    rest.active = true;
    this._write();
    return rest;
  }
}

module.exports = { Store, toEatDate, getEatClock, extractPaymentRef, normalizeSlug };
