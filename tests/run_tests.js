process.env.DISABLE_SUPABASE = '1';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { createLunchApp } = require('../server');

const ROOT = path.join(__dirname, '..');
const TMP_STORE = path.join(__dirname, 'tmp_store.json');

(async () => {
  if (fs.existsSync(TMP_STORE)) fs.unlinkSync(TMP_STORE);
  const { server } = createLunchApp({ storePath: TMP_STORE, tokenSecret: 'test_secret_lunch_v2' });
  await new Promise(resolve => server.listen(4099, '127.0.0.1', resolve));

  try {
    const base = 'http://127.0.0.1:4099';

    // 1. Restaurant directory & public info
    const dirRes = await fetch(`${base}/api/restaurants`).then(r => r.json());
    assert.strictEqual(dirRes.success, true);
    assert.strictEqual(dirRes.restaurants.length, 2);
    assert.deepStrictEqual(dirRes.restaurants.map(r => r.slug), ['enat', 'sunrise']);

    const infoEnat = await fetch(`${base}/api/public/info?r=enat`).then(r => r.json());
    assert.strictEqual(infoEnat.success, true);
    assert.strictEqual(infoEnat.info.slug, 'enat');
    assert.strictEqual(infoEnat.info.allowCash, false);
    assert.ok(infoEnat.menu.length >= 4);

    // 2. Static pages, shareable /r/:slug routes, path traversal & admin inline script syntax check
    assert.strictEqual((await fetch(`${base}/`)).status, 200);
    assert.strictEqual((await fetch(`${base}/r/enat`)).status, 200);
    assert.strictEqual((await fetch(`${base}/r/sunrise`)).status, 200);
    assert.strictEqual((await fetch(`${base}/kitchen.html`)).status, 200);
    assert.strictEqual((await fetch(`${base}/admin.html`)).status, 200);
    assert.strictEqual((await fetch(`${base}/../package.json`)).status, 404);

    const adminHtml = fs.readFileSync(path.join(ROOT, 'public', 'admin.html'), 'utf8');
    const scriptMatch = adminHtml.match(/<script>([\s\S]*?)<\/script>/);
    assert.ok(scriptMatch && scriptMatch[1], 'admin.html inline script missing');
    new vm.Script(scriptMatch[1], { filename: 'public/admin.html' });

    // 3. Reject cash when allowCash === false, and reject missing/short paymentRef
    const cashRejected = await fetch(`${base}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        restaurantSlug: 'enat',
        customerName: 'Abebe',
        customerPhone: '0911223344',
        officeName: 'CBE 4th Floor',
        serviceType: 'delivery',
        timeSlot: 'ቀን 6:15 ሰዓት',
        paymentMethod: 'cash',
        items: [{ id: 'm1', qty: 1 }]
      })
    });
    assert.strictEqual(cashRejected.status, 400);

    const shortRefRejected = await fetch(`${base}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        restaurantSlug: 'enat',
        customerName: 'Abebe',
        customerPhone: '0911223344',
        officeName: 'CBE 4th Floor',
        serviceType: 'delivery',
        timeSlot: 'ቀን 6:15 ሰዓት',
        paymentMethod: 'telebirr',
        paymentRef: '12',
        items: [{ id: 'm1', qty: 1 }]
      })
    });
    assert.strictEqual(shortRefRejected.status, 400);

    // 4. Place valid Telebirr prepaid order with full receipt URL -> AWAITING_PAYMENT
    const ordRes = await fetch(`${base}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        restaurantSlug: 'enat',
        customerName: 'Abebe Kebede',
        customerPhone: '0911223344',
        officeName: 'CBE Head Office 4th Floor',
        serviceType: 'delivery',
        timeSlot: 'ቀን 6:15 ሰዓት',
        paymentMethod: 'telebirr',
        paymentRef: 'Receipt: https://transactioninfo.ethiotelecom.et/receipt/ab12cd34',
        note: 'ያለ ሚጥሚጣ',
        items: [{ id: 'm1', qty: 2 }, { id: 'm3', qty: 1 }]
      })
    });
    assert.strictEqual(ordRes.status, 200);
    const ordJson = await ordRes.json();
    assert.strictEqual(ordJson.success, true);
    assert.strictEqual(ordJson.order.pickupCode, '#1');
    assert.strictEqual(ordJson.order.paymentRef, 'AB12CD34');
    assert.strictEqual(ordJson.order.status, 'AWAITING_PAYMENT');
    assert.strictEqual(ordJson.order.paymentVerified, false);
    assert.strictEqual(ordJson.order.subtotal, 220 * 2 + 380);
    assert.strictEqual(ordJson.order.deliveryFee, 20);
    assert.strictEqual(ordJson.order.total, 840);

    // 5. Reject duplicate TXN ref even on another hotel or customer
    const dupRef = await fetch(`${base}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        restaurantSlug: 'sunrise',
        customerName: 'Fake User',
        customerPhone: '0933445566',
        serviceType: 'dine_in',
        timeSlot: 'ቀን 6:15 ሰዓት',
        paymentMethod: 'telebirr',
        paymentRef: 'ab12cd34',
        items: [{ id: 's1', qty: 1 }]
      })
    });
    assert.strictEqual(dupRef.status, 400);

    // 6. Phone lookup finds order, and ordering WITHOUT phone works cleanly
    const byPhone = await fetch(`${base}/api/orders/by-phone?phone=0911223344`).then(r => r.json());
    assert.strictEqual(byPhone.orders.length, 1);
    assert.strictEqual(byPhone.orders[0].pickupCode, ordJson.order.pickupCode);

    const noPhoneOrdRes = await fetch(`${base}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        restaurantSlug: 'sunrise',
        customerName: 'Selam',
        customerPhone: '',
        serviceType: 'dine_in',
        timeSlot: '6:30 (12:30 PM)',
        paymentMethod: 'telebirr',
        paymentRef: 'TXNNOPHONE1',
        items: [{ id: 's1', qty: 1 }]
      })
    });
    assert.strictEqual(noPhoneOrdRes.status, 200);
    const noPhoneOrd = await noPhoneOrdRes.json();
    assert.strictEqual(noPhoneOrd.order.customerPhone, '');
    assert.strictEqual(noPhoneOrd.order.status, 'AWAITING_PAYMENT');

    const byPhoneAfter = await fetch(`${base}/api/orders/by-phone?phone=0911223344`).then(r => r.json());
    assert.strictEqual(byPhoneAfter.orders.length, 1);

    // 7. Kitchen auth & multi-hotel isolation
    assert.strictEqual((await fetch(`${base}/api/kitchen/dashboard`)).status, 403);
    assert.strictEqual((await fetch(`${base}/api/kitchen/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug: 'enat', pin: 'wrong' })
    })).status, 401);

    const enatLogin = await fetch(`${base}/api/kitchen/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug: 'enat', pin: '1234' })
    }).then(r => r.json());
    assert.strictEqual(enatLogin.success, true);
    const enatToken = enatLogin.token;

    const sunriseLogin = await fetch(`${base}/api/kitchen/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug: 'sunrise', pin: '5678' })
    }).then(r => r.json());
    assert.strictEqual(sunriseLogin.success, true);
    const sunriseToken = sunriseLogin.token;

    // Sunrise sees only its own phone-less order (not Enat's) and cannot modify Enat's order
    const sunriseDash = await fetch(`${base}/api/kitchen/dashboard`, {
      headers: { 'x-kitchen-token': sunriseToken }
    }).then(r => r.json());
    assert.strictEqual(sunriseDash.orders.length, 1);
    assert.strictEqual(sunriseDash.orders[0].id, noPhoneOrd.order.id);

    const crossHotelUpd = await fetch(`${base}/api/kitchen/orders/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-kitchen-token': sunriseToken },
      body: JSON.stringify({ orderId: ordJson.order.id, status: 'PENDING' })
    });
    assert.strictEqual(crossHotelUpd.status, 400);

    // 8. Enat dashboard before payment verification: dishTally & totalRevenue MUST be empty/0
    const dashBefore = await fetch(`${base}/api/kitchen/dashboard`, {
      headers: { 'x-kitchen-token': enatToken }
    }).then(r => r.json());
    assert.strictEqual(dashBefore.counts.AWAITING_PAYMENT, 1);
    assert.strictEqual(dashBefore.dishTally.length, 0);
    assert.strictEqual(dashBefore.totalRevenue, 0);

    // 9. Cashier verifies payment (PENDING) -> dishTally & totalRevenue populate, then PREPARING -> READY -> COMPLETED
    const verifyRes = await fetch(`${base}/api/kitchen/orders/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-kitchen-token': enatToken },
      body: JSON.stringify({ orderId: ordJson.order.id, status: 'PENDING' })
    }).then(r => r.json());
    assert.strictEqual(verifyRes.order.status, 'PENDING');
    assert.strictEqual(verifyRes.order.paymentVerified, true);

    const dashAfterVerify = await fetch(`${base}/api/kitchen/dashboard`, {
      headers: { 'x-kitchen-token': enatToken }
    }).then(r => r.json());
    assert.strictEqual(dashAfterVerify.counts.PENDING, 1);
    assert.strictEqual(dashAfterVerify.totalRevenue, 840);
    assert.strictEqual(dashAfterVerify.dishTally.find(d => d.id === 'm1').qty, 2);
    assert.strictEqual(dashAfterVerify.dishTally.find(d => d.id === 'm3').qty, 1);

    for (const nextSt of ['PREPARING', 'READY', 'COMPLETED']) {
      const up = await fetch(`${base}/api/kitchen/orders/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-kitchen-token': enatToken },
        body: JSON.stringify({ orderId: ordJson.order.id, status: nextSt })
      }).then(r => r.json());
      assert.strictEqual(up.order.status, nextSt);
    }

    // 10. Fake/rejected payment: PAYMENT_REJECTED frees TXN ref & never blocks phone (NO blacklist)
    const suspectOrd = await fetch(`${base}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        restaurantSlug: 'enat',
        customerName: 'Dawit',
        customerPhone: '0955667788',
        serviceType: 'takeaway',
        timeSlot: '6:30 (12:30 PM)',
        paymentMethod: 'cbe',
        paymentRef: 'FT99887766',
        items: [{ id: 'm2', qty: 1 }]
      })
    }).then(r => r.json());
    assert.strictEqual(suspectOrd.success, true);

    const rejectRes = await fetch(`${base}/api/kitchen/orders/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-kitchen-token': enatToken },
      body: JSON.stringify({ orderId: suspectOrd.order.id, status: 'PAYMENT_REJECTED' })
    }).then(r => r.json());
    assert.strictEqual(rejectRes.order.status, 'PAYMENT_REJECTED');

    const dashAfterReject = await fetch(`${base}/api/kitchen/dashboard`, {
      headers: { 'x-kitchen-token': enatToken }
    }).then(r => r.json());
    assert.strictEqual(dashAfterReject.totalRevenue, 840);
    assert.strictEqual(dashAfterReject.dishTally.length, 0);

    // Same phone can still order cleanly with a real TXN (proving zero blacklist)
    const retryReal = await fetch(`${base}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        restaurantSlug: 'enat',
        customerName: 'Dawit',
        customerPhone: '0955667788',
        serviceType: 'takeaway',
        timeSlot: '6:30 (12:30 PM)',
        paymentMethod: 'cbe',
        paymentRef: 'FT99887766',
        items: [{ id: 'm2', qty: 1 }]
      })
    });
    assert.strictEqual(retryReal.status, 200);

    // 11. Sold-out toggle blocks unavailable dishes
    await fetch(`${base}/api/kitchen/menu/toggle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-kitchen-token': enatToken },
      body: JSON.stringify({ itemId: 'm4', available: false })
    });
    const soldOutTry = await fetch(`${base}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        restaurantSlug: 'enat',
        customerName: 'Hanna',
        customerPhone: '0944556677',
        serviceType: 'dine_in',
        timeSlot: '6:30 (12:30 PM)',
        paymentMethod: 'telebirr',
        paymentRef: 'TXN778899',
        items: [{ id: 'm4', qty: 1 }]
      })
    });
    assert.strictEqual(soldOutTry.status, 400);

    // 12. Cutoff enforcement blocks ordering after passed time
    await fetch(`${base}/api/kitchen/settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-kitchen-token': enatToken },
      body: JSON.stringify({ cutoffTime: '00:01', enforceCutoff: true })
    });
    const cutoffTry = await fetch(`${base}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        restaurantSlug: 'enat',
        customerName: 'Mekdes',
        customerPhone: '0977889900',
        serviceType: 'dine_in',
        timeSlot: '6:30 (12:30 PM)',
        paymentMethod: 'telebirr',
        paymentRef: 'TXN112233',
        items: [{ id: 'm1', qty: 1 }]
      })
    });
    assert.strictEqual(cutoffTry.status, 400);

    // 13. Super Admin auth, hotel creation & suspension
    assert.strictEqual((await fetch(`${base}/api/super/overview`)).status, 403);
    assert.strictEqual((await fetch(`${base}/api/super/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: 'wrong' })
    })).status, 401);

    const superLogin = await fetch(`${base}/api/super/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '9999' })
    }).then(r => r.json());
    assert.strictEqual(superLogin.success, true);
    const superToken = superLogin.token;

    const createHotel = await fetch(`${base}/api/super/restaurants/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-super-token': superToken },
      body: JSON.stringify({
        name: 'ብሉ ስካይ ሆቴል (Blue Sky)',
        slug: 'bluesky',
        area: 'ካዛንቺስ (Kazanchis)',
        telebirrNumber: '0966554433',
        cbeAccount: '1000555666777',
        kitchenPin: '2468'
      })
    }).then(r => r.json());
    assert.strictEqual(createHotel.success, true);
    assert.strictEqual(createHotel.restaurant.slug, 'bluesky');

    const dirAfterAdd = await fetch(`${base}/api/restaurants`).then(r => r.json());
    assert.ok(dirAfterAdd.restaurants.some(r => r.slug === 'bluesky'));

    // Suspend sunrise -> public info returns 404 and kitchen login returns 403
    const suspendSunrise = await fetch(`${base}/api/super/restaurants/toggle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-super-token': superToken },
      body: JSON.stringify({ slug: 'sunrise', active: false })
    }).then(r => r.json());
    assert.strictEqual(suspendSunrise.restaurant.active, false);

    assert.strictEqual((await fetch(`${base}/api/public/info?r=sunrise`)).status, 404);
    assert.strictEqual((await fetch(`${base}/api/kitchen/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug: 'sunrise', pin: '5678' })
    })).status, 403);

    console.log('LUNCH_PREORDER_MULTI_ALL_TESTS_PASSED!');
  } finally {
    server.close();
    if (fs.existsSync(TMP_STORE)) fs.unlinkSync(TMP_STORE);
  }
})();
