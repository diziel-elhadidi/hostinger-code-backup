// BTN-ASSETS-404 — شاشة الأصول والإهلاك كانت بتنادي assets / assets/<code>/post ومالهاش راوت.
// الفحص على السيرفر الحقيقي بجلسة محاسب: إضافة أصل ⇒ قايمة ⇒ ترحيل شهر ⇒ مفيش ترحيل مكرر + قيد GL واحد.
const H = require('./_evharness').boot('assetsapi');
const assert = require('assert');
(async () => {
  const ck = H.sess(H.user('as_acct', 'accountant'));
  const D = H.D;

  // أصل: تكلفة ١٢٠٬٠٠٠ · متبقية ٠ · ١٢ شهر · يبدأ الشهر اللي فات
  const now = new Date(); const prev = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
  let r = await H.call('POST', '/api/assets', { cookie: ck, body: { code: 'FA-1', name: 'سيارة نقل', cost: 120000, salvage: 0, months: 12, start_month: prev } });
  assert.strictEqual(r.status, 200, 'إضافة أصل ⇒ ٢٠٠ — الفعلي ' + r.status + ' ' + String(r.body).slice(0, 140));

  r = await H.call('GET', '/api/assets', { cookie: ck });
  assert.strictEqual(r.status, 200, 'القايمة ⇒ ٢٠٠ — الفعلي ' + r.status);
  const list = (JSON.parse(r.body) || {}).assets || [];
  assert.strictEqual(list.length, 1, 'أصل واحد في القايمة — ' + list.length);
  const row = list[0];
  assert.strictEqual(row.monthly, 10000, 'القسط الشهري ١٠٬٠٠٠ — الفعلي ' + row.monthly);
  assert.strictEqual(row.book_value, 120000, 'القيمة الدفترية قبل الترحيل ١٢٠٬٠٠٠ — الفعلي ' + row.book_value);
  assert.strictEqual(row.remaining_months, 12, '١٢ شهر فاضل — الفعلي ' + row.remaining_months);

  // ترحيل الشهر الحالي
  const cur = now.toISOString().slice(0, 7);
  r = await H.call('POST', '/api/assets/FA-1/post', { cookie: ck, body: { period: cur } });
  assert.strictEqual(r.status, 200, 'الترحيل ⇒ ٢٠٠ — الفعلي ' + r.status + ' ' + String(r.body).slice(0, 140));
  let body = JSON.parse(r.body) || {};
  const firstPost = JSON.parse(JSON.stringify(body));
  assert.strictEqual(body.already, false, 'أول ترحيل مش «مترحّل قبل كده»');
  assert.strictEqual(body.amount, 10000, 'قيمة الترحيل ١٠٬٠٠٠ — الفعلي ' + body.amount);
  assert.ok(body.entry_id, 'اتعمل قيد GL — ' + body.entry_id);

  // نفس الشهر تاني ⇒ already، ومفيش قيد جديد
  const entriesBefore = D.db.prepare("SELECT COUNT(*) c FROM gl_entries WHERE source='depreciation'").get().c;
  r = await H.call('POST', '/api/assets/FA-1/post', { cookie: ck, body: { period: cur } });
  body = JSON.parse(r.body) || {};
  assert.strictEqual(body.already, true, 'الترحيل التاني بيقول «مترحّل قبل كده»');
  const entriesAfter = D.db.prepare("SELECT COUNT(*) c FROM gl_entries WHERE source='depreciation'").get().c;
  assert.strictEqual(+entriesAfter, +entriesBefore, 'مفيش قيد مكرر — قبل ' + entriesBefore + ' بعد ' + entriesAfter);

  // القيمة الدفترية نقصت بقسط واحد
  r = await H.call('GET', '/api/assets', { cookie: ck });
  const after = ((JSON.parse(r.body) || {}).assets || [])[0];
  assert.strictEqual(after.book_value, 110000, 'القيمة الدفترية بعد شهر ١١٠٬٠٠٠ — الفعلي ' + after.book_value);
  assert.strictEqual(after.accumulated, 10000, 'المجمّع ١٠٬٠٠٠ — الفعلي ' + after.accumulated);
  assert.strictEqual(after.remaining_months, 11, '١١ شهر فاضل — الفعلي ' + after.remaining_months);

  // أصل مش موجود ⇒ ٤٠٤ «غير موجود» مش «مسار غير موجود»
  r = await H.call('POST', '/api/assets/NOPE/post', { cookie: ck, body: {} });
  assert.strictEqual(r.status, 404, 'أصل مش موجود ⇒ ٤٠٤');
  assert.ok(/الأصل غير موجود/.test(String(r.body)), 'ورسالة «الأصل غير موجود» — ' + String(r.body).slice(0, 80));

  console.log('BTN-ASSETS-ENDPOINTS PASS ' + JSON.stringify({ monthly: row.monthly, first_posted: firstPost.amount, first_entry: firstPost.entry_id, second_already: body.already, book_value: after.book_value }));
  H.done();
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
