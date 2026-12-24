const SUPABASE_URL = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
const SUPABASE_KEY = (
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  ''
).trim();

function isSupabaseEnabled() {
  if (process.env.DISABLE_SUPABASE === '1') return false;
  return Boolean(SUPABASE_URL && SUPABASE_KEY);
}

async function sbFetch(path, options = {}) {
  const headers = {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${SUPABASE_KEY}`,
    'Content-Type': 'application/json',
    ...(options.headers || {})
  };
  const res = await fetch(`${SUPABASE_URL}/rest/v1${path}`, {
    ...options,
    headers
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Supabase error (${res.status}): ${text.slice(0, 200)}`);
  }
  const ct = res.headers.get('content-type') || '';
  if (ct.includes('application/json')) {
    return res.json();
  }
  return null;
}

function toRestaurantRow(r) {
  return {
    slug: r.slug,
    id: r.id,
    name: r.name,
    area: r.area || '',
    subtitle: r.subtitle || '',
    phone: r.phone || '',
    telebirr_number: r.telebirrNumber || '',
    cbe_account: r.cbeAccount || '',
    delivery_fee: Number(r.deliveryFee) || 0,
    cutoff_time: r.cutoffTime || '11:30',
    enforce_cutoff: !!r.enforceCutoff,
    allow_cash: !!r.allowCash,
    kitchen_pin: r.kitchenPin || '1234',
    cashier_pin: r.cashierPin || '1111',
    chef_pin: r.chefPin || '2222',
    active: r.active !== false,
    monthly_fee: Number(r.monthlyFee) || 500,
    subscription_expires_at: r.subscriptionExpiresAt || '',
    time_slots: Array.isArray(r.timeSlots) ? r.timeSlots : [],
    menu: Array.isArray(r.menu) ? r.menu : [],
    updated_at: new Date().toISOString()
  };
}

function fromRestaurantRow(row) {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    area: row.area || '',
    subtitle: row.subtitle || '',
    phone: row.phone || '',
    telebirrNumber: row.telebirr_number || '',
    cbeAccount: row.cbe_account || '',
    deliveryFee: Number(row.delivery_fee) || 0,
    cutoffTime: row.cutoff_time || '11:30',
    enforceCutoff: !!row.enforce_cutoff,
    allowCash: !!row.allow_cash,
    kitchenPin: row.kitchen_pin || '1234',
    cashierPin: row.cashier_pin || '1111',
    chefPin: row.chef_pin || '2222',
    active: row.active !== false,
    monthlyFee: Number(row.monthly_fee) || 500,
    subscriptionExpiresAt: row.subscription_expires_at || '',
    timeSlots: Array.isArray(row.time_slots) ? row.time_slots : [],
    menu: Array.isArray(row.menu) ? row.menu : []
  };
}

function toOrderRow(o) {
  return {
    id: o.id,
    pickup_code: o.pickupCode,
    restaurant_slug: o.restaurantSlug,
    restaurant_name: o.restaurantName,
    order_date: o.orderDate,
    customer_name: o.customerName,
    customer_phone: o.customerPhone || '',
    office_name: o.officeName || '',
    service_type: o.serviceType || 'dine_in',
    time_slot: o.timeSlot || 'አሁን',
    payment_method: o.paymentMethod || 'telebirr',
    payment_ref: o.paymentRef || '',
    payment_verified: !!o.paymentVerified,
    note: o.note || '',
    items: Array.isArray(o.items) ? o.items : [],
    subtotal: Number(o.subtotal) || 0,
    delivery_fee: Number(o.deliveryFee) || 0,
    total: Number(o.total) || 0,
    status: o.status || 'AWAITING_PAYMENT',
    created_at: o.createdAt || new Date().toISOString(),
    updated_at: o.updatedAt || new Date().toISOString()
  };
}

function fromOrderRow(row) {
  return {
    id: row.id,
    pickupCode: row.pickup_code,
    restaurantSlug: row.restaurant_slug,
    restaurantName: row.restaurant_name,
    orderDate: row.order_date,
    customerName: row.customer_name,
    customerPhone: row.customer_phone || '',
    officeName: row.office_name || '',
    serviceType: row.service_type || 'dine_in',
    timeSlot: row.time_slot || 'አሁን',
    paymentMethod: row.payment_method || 'telebirr',
    paymentRef: row.payment_ref || '',
    paymentVerified: !!row.payment_verified,
    note: row.note || '',
    items: Array.isArray(row.items) ? row.items : [],
    subtotal: Number(row.subtotal) || 0,
    deliveryFee: Number(row.delivery_fee) || 0,
    total: Number(row.total) || 0,
    status: row.status || 'AWAITING_PAYMENT',
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

async function fetchAllFromSupabase(defaultRestaurants) {
  const [restRows, orderRows] = await Promise.all([
    sbFetch('/mesaye_restaurants?select=*&order=id.asc'),
    sbFetch('/mesaye_orders?select=*&order=created_at.desc&limit=500')
  ]);

  let restaurants = Array.isArray(restRows) ? restRows.map(fromRestaurantRow) : [];
  if (restaurants.length === 0 && Array.isArray(defaultRestaurants) && defaultRestaurants.length > 0) {
    await sbFetch('/mesaye_restaurants?on_conflict=slug', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(defaultRestaurants.map(toRestaurantRow))
    });
    restaurants = defaultRestaurants;
  }

  const orders = Array.isArray(orderRows) ? orderRows.map(fromOrderRow) : [];
  return { restaurants, orders };
}

async function upsertRestaurant(rest) {
  if (!isSupabaseEnabled() || !rest) return;
  await sbFetch('/mesaye_restaurants?on_conflict=slug', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify([toRestaurantRow(rest)])
  });
}

async function upsertOrder(order) {
  if (!isSupabaseEnabled() || !order) return;
  await sbFetch('/mesaye_orders?on_conflict=id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify([toOrderRow(order)])
  });
}

module.exports = {
  isSupabaseEnabled,
  fetchAllFromSupabase,
  upsertRestaurant,
  upsertOrder
};
