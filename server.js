const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Load .env locally if present (Vercel injects env vars directly)
try {
  const envPath = path.join(__dirname, '.env');
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (m && !process.env[m[1]]) {
        process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
      }
    }
  }
} catch (e) { }

const { Store } = require('./lib/store');

const PUBLIC_DIR = path.join(__dirname, 'public');
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png'
};

function createLunchApp({ storePath, tokenSecret } = {}) {
  const store = new Store(storePath);
  const SECRET = (tokenSecret || process.env.KITCHEN_SESSION_SECRET || 'mesaye_lunch_preorder_stable_secret_v1');

  // SSE clients for real-time kitchen alerts (scoped by slug) & customer order status updates
  const kitchenStreams = new Set(); // { res, slug }
  const orderStreams = new Map(); // orderId -> Set<res>

  function signToken(claims, ttlMs = 12 * 60 * 60 * 1000) {
    const payload = Buffer.from(JSON.stringify({ ...claims, exp: Date.now() + ttlMs })).toString('base64url');
    const sig = crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
    return `${payload}.${sig}`;
  }

  function verifyToken(tok, expectedRole) {
    if (!tok || typeof tok !== 'string') return null;
    const dot = tok.indexOf('.');
    if (dot <= 0) return null;
    const payload = tok.slice(0, dot);
    const sig = tok.slice(dot + 1);
    const expected = crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    try {
      const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
      if (!parsed || parsed.role !== expectedRole || Date.now() > parsed.exp) return null;
      return parsed;
    } catch (e) {
      return null;
    }
  }

  function requireKitchenAuth(req) {
    const tok = req.headers['x-kitchen-token'] || '';
    const parsed = verifyToken(String(tok).trim(), 'kitchen');
    return (parsed && parsed.slug) ? parsed : null;
  }

  function requireSuperAuth(req) {
    const tok = req.headers['x-super-token'] || '';
    return verifyToken(String(tok).trim(), 'super_admin');
  }

  function sendJson(res, status, data) {
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff'
    });
    res.end(JSON.stringify(data));
  }

  function readBody(req) {
    return new Promise((resolve, reject) => {
      let raw = '';
      req.on('data', chunk => {
        raw += chunk;
        if (raw.length > 256 * 1024) {
          reject(new Error('Payload too large'));
          req.destroy();
        }
      });
      req.on('end', () => {
        if (!raw) return resolve({});
        try {
          resolve(JSON.parse(raw));
        } catch (e) {
          reject(new Error('Invalid JSON'));
        }
      });
      req.on('error', reject);
    });
  }

  function broadcastKitchenEvent(slug, eventName, payload) {
    const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const entry of kitchenStreams) {
      if (entry.slug !== slug) continue;
      try { entry.res.write(frame); } catch (e) { kitchenStreams.delete(entry); }
    }
  }

  function broadcastOrderUpdate(order) {
    if (!order) return;
    const listeners = orderStreams.get(order.id);
    if (!listeners) return;
    const frame = `event: order_status\ndata: ${JSON.stringify(order)}\n\n`;
    for (const res of listeners) {
      try { res.write(frame); } catch (e) { listeners.delete(res); }
    }
  }

  async function notifyKitchenTelegram(order) {
    const botTok = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
    const chatId = (process.env.KITCHEN_TELEGRAM_CHAT_ID || '').trim();
    if (!botTok || !chatId) return;
    try {
      const itemsText = order.items.map(i => `• ${i.qty}× ${i.name}`).join('\n');
      const svcMap = { dine_in: '🪑 ቦታ ላይ', takeaway: '🥡 ይዞ መሄድ', delivery: `🛵 ቢሮ (${order.officeName})` };
      const payLabel = order.paymentMethod === 'cash'
        ? '💵 Cash'
        : `💳 ${order.paymentMethod.toUpperCase()} TXN: ${order.paymentRef} (ማረጋገጫ ይፈልጋል)`;
      const msg = `🍽️ [${order.restaurantName}] አዲስ ትዕዛዝ (${order.pickupCode})\n👤 ${order.customerName} (${order.customerPhone})\n⏰ ሰዓት: ${order.timeSlot}\n${svcMap[order.serviceType] || ''}\n${payLabel}\n\n${itemsText}\n\n💰 ጠቅላላ: ${order.total} ETB${order.note ? `\n📝 ማስታወሻ: ${order.note}` : ''}`;
      await fetch(`https://api.telegram.org/bot${botTok}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text: msg })
      });
    } catch (e) { }
  }

  const server = http.createServer(async (req, res) => {
    const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = parsedUrl.pathname;
    const method = req.method.toUpperCase();

    try {
      if (pathname === '/api/tts' && method === 'GET') {
        const text = (parsedUrl.searchParams.get('text') || '').trim().slice(0, 180);
        if (!text) {
          res.writeHead(400);
          return res.end();
        }
        try {
          const ttsUrl = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(text)}&tl=am&ttsspeed=0.96&client=tw-ob`;
          const r = await fetch(ttsUrl, {
            headers: { 'User-Agent': 'Mozilla/5.0' },
            signal: AbortSignal.timeout(4500)
          });
          if (!r.ok) {
            res.writeHead(204);
            return res.end();
          }
          const buf = Buffer.from(await r.arrayBuffer());
          res.writeHead(200, {
            'Content-Type': 'audio/mpeg',
            'Cache-Control': 'public, max-age=86400'
          });
          return res.end(buf);
        } catch (e) {
          res.writeHead(204);
          return res.end();
        }
      }

      if (pathname.startsWith('/api/') && store.isSupabaseEnabled()) {
        await store.syncFromSupabase();
      }

      if (pathname === '/health' && method === 'GET') {
        return sendJson(res, 200, { ok: true, service: 'lunch-preorder-multi', supabase: store.isSupabaseEnabled() });
      }

      // Public API: List all active hotels/restaurants
      if (pathname === '/api/restaurants' && method === 'GET') {
        return sendJson(res, 200, {
          success: true,
          restaurants: store.listPublicRestaurants()
        });
      }

      // Public API: Selected hotel info + menu
      if (pathname === '/api/public/info' && method === 'GET') {
        const slug = parsedUrl.searchParams.get('r') || '';
        const bundle = store.getPublicRestaurantBundle(slug);
        if (!bundle) {
          return sendJson(res, 404, { success: false, message: 'ሬስቶራንቱ አልተገኘም' });
        }
        return sendJson(res, 200, {
          success: true,
          restaurants: store.listPublicRestaurants(),
          info: bundle.info,
          menu: bundle.menu
        });
      }

      // Public API: Place a prepaid pre-order
      if (pathname === '/api/orders' && method === 'POST') {
        const body = await readBody(req);
        try {
          const order = store.createOrder(body);
          await store.persistOrder(order);
          broadcastKitchenEvent(order.restaurantSlug, 'new_order', order);
          notifyKitchenTelegram(order);
          return sendJson(res, 200, { success: true, order });
        } catch (err) {
          return sendJson(res, 400, { success: false, message: err.message });
        }
      }

      // Public API: Lookup today's orders by customer phone
      if (pathname === '/api/orders/by-phone' && method === 'GET') {
        const phone = parsedUrl.searchParams.get('phone') || '';
        const slug = parsedUrl.searchParams.get('r') || null;
        const orders = store.getOrdersByPhone(phone, slug);
        return sendJson(res, 200, { success: true, orders });
      }

      // Public API: Order SSE stream
      if (pathname.startsWith('/api/orders/') && pathname.endsWith('/stream') && method === 'GET') {
        const orderId = pathname.split('/')[3];
        const order = store.getOrderById(orderId);
        if (!order) return sendJson(res, 404, { success: false, message: 'Not found' });
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache',
          'Connection': 'keep-alive'
        });
        res.write(`event: order_status\ndata: ${JSON.stringify(order)}\n\n`);
        let set = orderStreams.get(orderId);
        if (!set) {
          set = new Set();
          orderStreams.set(orderId, set);
        }
        set.add(res);
        req.on('close', () => {
          set.delete(res);
          if (set.size === 0) orderStreams.delete(orderId);
        });
        return;
      }

      if (pathname.startsWith('/api/orders/') && method === 'GET') {
        const orderId = pathname.slice('/api/orders/'.length);
        const order = store.getOrderById(orderId);
        if (!order) return sendJson(res, 404, { success: false, message: 'ትዕዛዙ አልተገኘም' });
        return sendJson(res, 200, { success: true, order });
      }

      // Kitchen / Cashier Auth (scoped to hotel slug & staffRole)
      if (pathname === '/api/kitchen/login' && method === 'POST') {
        const body = await readBody(req);
        try {
          const authRes = store.verifyKitchenLogin(body.slug, body.pin);
          if (authRes && authRes.restaurant) {
            const { restaurant: rest, staffRole } = authRes;
            return sendJson(res, 200, {
              success: true,
              slug: rest.slug,
              restaurantName: rest.name,
              staffRole,
              token: signToken({ role: 'kitchen', slug: rest.slug, staffRole })
            });
          }
          return sendJson(res, 401, { success: false, message: '❌ የተሳሳተ ሆቴል ወይም PIN ቁጥር ነው!' });
        } catch (err) {
          return sendJson(res, 403, { success: false, message: err.message });
        }
      }

      // Kitchen SSE stream (receives ONLY its own hotel events)
      if (pathname === '/api/kitchen/stream' && method === 'GET') {
        const tok = parsedUrl.searchParams.get('token') || '';
        const auth = verifyToken(tok, 'kitchen');
        if (!auth || !auth.slug) {
          return sendJson(res, 403, { success: false, message: 'Unauthorized' });
        }
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache',
          'Connection': 'keep-alive'
        });
        res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, slug: auth.slug })}\n\n`);
        const entry = { res, slug: auth.slug };
        kitchenStreams.add(entry);
        req.on('close', () => kitchenStreams.delete(entry));
        return;
      }

      // Protected Kitchen endpoints (strictly scoped to auth.slug)
      if (pathname.startsWith('/api/kitchen/')) {
        const auth = requireKitchenAuth(req);
        if (!auth) {
          return sendJson(res, 403, { success: false, message: 'Unauthorized' });
        }
        const slug = auth.slug;

        if (pathname === '/api/kitchen/dashboard' && method === 'GET') {
          const dateParam = parsedUrl.searchParams.get('date');
          const snap = store.getKitchenSnapshot(slug, dateParam || undefined);
          if (!snap) return sendJson(res, 404, { success: false, message: 'Not found' });
          return sendJson(res, 200, { success: true, staffRole: auth.staffRole || 'manager', ...snap });
        }

        if (pathname === '/api/kitchen/orders/status' && method === 'POST') {
          const body = await readBody(req);
          const role = auth.staffRole || 'manager';
          if (role === 'cashier' && !['PENDING', 'PAYMENT_REJECTED'].includes(body.status)) {
            return sendJson(res, 403, { success: false, message: 'ካሼር ክፍያ ማረጋገጥ ወይም ውድቅ ማድረግ ብቻ ነው የሚችለው' });
          }
          if (role === 'kitchen' && !['PREPARING', 'READY', 'COMPLETED', 'CANCELLED'].includes(body.status)) {
            return sendJson(res, 403, { success: false, message: 'ወጥ ቤት ክፍያ ማረጋገጥ አይችልም (ካሼር ብቻ)' });
          }
          try {
            const order = store.updateOrderStatus(slug, body.orderId, body.status);
            await store.persistOrder(order);
            broadcastOrderUpdate(order);
            broadcastKitchenEvent(slug, 'order_updated', order);
            return sendJson(res, 200, { success: true, order });
          } catch (err) {
            return sendJson(res, 400, { success: false, message: err.message });
          }
        }

        if (pathname === '/api/kitchen/menu/toggle' && method === 'POST') {
          const body = await readBody(req);
          try {
            const item = store.toggleMenuItem(slug, body.itemId, body.available);
            await store.persistRestaurantBySlug(slug);
            broadcastKitchenEvent(slug, 'menu_updated', item);
            return sendJson(res, 200, { success: true, item });
          } catch (err) {
            return sendJson(res, 400, { success: false, message: err.message });
          }
        }

        if (pathname === '/api/kitchen/menu/add' && method === 'POST') {
          const body = await readBody(req);
          try {
            const item = store.addMenuItem(slug, body);
            await store.persistRestaurantBySlug(slug);
            broadcastKitchenEvent(slug, 'menu_updated', item);
            return sendJson(res, 200, { success: true, item });
          } catch (err) {
            return sendJson(res, 400, { success: false, message: err.message });
          }
        }

        if (pathname === '/api/kitchen/menu/delete' && method === 'POST') {
          const body = await readBody(req);
          try {
            store.deleteMenuItem(slug, body.itemId);
            await store.persistRestaurantBySlug(slug);
            broadcastKitchenEvent(slug, 'menu_updated', { deletedId: body.itemId });
            return sendJson(res, 200, { success: true });
          } catch (err) {
            return sendJson(res, 400, { success: false, message: err.message });
          }
        }

        if (pathname === '/api/kitchen/settings' && method === 'POST') {
          const role = auth.staffRole || 'manager';
          if (role !== 'manager') {
            return sendJson(res, 403, { success: false, message: 'ቅንብር እና PIN መቀየር የሚችለው Manager ብቻ ነው' });
          }
          const body = await readBody(req);
          try {
            const updated = store.updateRestaurantSettings(slug, body);
            await store.persistRestaurantBySlug(slug);
            return sendJson(res, 200, { success: true, settings: updated });
          } catch (err) {
            return sendJson(res, 400, { success: false, message: err.message });
          }
        }
      }

      // Super Admin Auth & Multi-Hotel Management
      if (pathname === '/api/super/login' && method === 'POST') {
        const body = await readBody(req);
        if (store.verifySuperAdminPin(body.pin)) {
          return sendJson(res, 200, { success: true, token: signToken({ role: 'super_admin' }) });
        }
        return sendJson(res, 401, { success: false, message: '❌ የተሳሳተ Super Admin PIN!' });
      }

      if (pathname.startsWith('/api/super/')) {
        if (!requireSuperAuth(req)) {
          return sendJson(res, 403, { success: false, message: 'Unauthorized' });
        }

        if (pathname === '/api/super/overview' && method === 'GET') {
          return sendJson(res, 200, { success: true, ...store.getSuperAdminOverview() });
        }

        if (pathname === '/api/super/restaurants/create' && method === 'POST') {
          const body = await readBody(req);
          try {
            const rest = store.createRestaurant(body);
            await store.persistRestaurantBySlug(rest.slug);
            return sendJson(res, 200, { success: true, restaurant: rest });
          } catch (err) {
            return sendJson(res, 400, { success: false, message: err.message });
          }
        }

        if (pathname === '/api/super/restaurants/toggle' && method === 'POST') {
          const body = await readBody(req);
          try {
            const rest = store.toggleRestaurantActive(body.slug, body.active);
            await store.persistRestaurantBySlug(rest.slug);
            return sendJson(res, 200, { success: true, restaurant: rest });
          } catch (err) {
            return sendJson(res, 400, { success: false, message: err.message });
          }
        }

        if (pathname === '/api/super/restaurants/renew' && method === 'POST') {
          const body = await readBody(req);
          try {
            const rest = store.renewSubscription(body.slug, body.days || 30, body.monthlyFee);
            await store.persistRestaurantBySlug(rest.slug);
            return sendJson(res, 200, { success: true, restaurant: rest });
          } catch (err) {
            return sendJson(res, 400, { success: false, message: err.message });
          }
        }
      }

      // Clean shareable hotel URLs: /r/:slug serves customer app
      let relPath = pathname;
      if (pathname === '/' || /^\/r\/[a-zA-Z0-9_-]+\/?$/.test(pathname)) {
        relPath = '/index.html';
      }
      const safePath = path.normalize(path.join(PUBLIC_DIR, relPath));
      if (!safePath.startsWith(PUBLIC_DIR) || !fs.existsSync(safePath) || fs.statSync(safePath).isDirectory()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('Not Found');
      }
      const ext = path.extname(safePath);
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'X-Content-Type-Options': 'nosniff'
      });
      fs.createReadStream(safePath).pipe(res);
    } catch (err) {
      console.error('[Server] Error:', err.message);
      sendJson(res, 500, { success: false, message: 'Server error' });
    }
  });

  return { server, store };
}

if (require.main === module) {
  const PORT = Number(process.env.PORT) || 4000;
  const { server } = createLunchApp();
  server.listen(PORT, () => {
    console.log(`🍽️ Mesaye Multi-Hotel Lunch Pre-Order running at:`);
    console.log(`   👉 Customer Directory : http://localhost:${PORT}/`);
    console.log(`   👉 Enat Hotel Direct  : http://localhost:${PORT}/r/enat`);
    console.log(`   👉 Kitchen / Cashier  : http://localhost:${PORT}/kitchen.html (PIN: 1234 or 5678)`);
    console.log(`   👉 Super Admin        : http://localhost:${PORT}/admin.html (PIN: 9999)`);
  });
}

module.exports = { createLunchApp };
