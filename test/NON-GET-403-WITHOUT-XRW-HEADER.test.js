'use strict';
// ============================================================================
// NON-GET-403-WITHOUT-XRW-HEADER — server.js:2087 بيرفض أي طلب غير GET من غير هيدر
//   X-Requested-With: app بـ٤٠٣ «طلب غير صالح» في أجزاء من الثانية. ده حارس (CSRF) مش عطل،
//   والفحص المطلوب: الحارس يشتغل على كل الأفعال غير GET، ويسمح بالاستثناءات المتفق عليها
//   (مفتاح API، توكن Bearer مش بكوكي)، وميسيبش GET يتأثر.
//   node test/NON-GET-403-WITHOUT-XRW-HEADER.test.js
// ============================================================================
const H = require('./_evharness').boot('xrwguard');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(String(g) === String(w), l, 'متوقع ' + w + ' · طلع ' + g);
const isGuard = (r) => r.status === 403 && /طلب غير صالح/.test(String(r.body || ''));

const NONE = { 'x-requested-with': '' };            // الهارنس بيحط الهيدر افتراضيًا — بنلغيه صريح
const APP = { 'x-requested-with': 'app' };

(async () => {
  // ---------- ١) الأفعال غير GET من غير الهيدر ⇒ ٤٠٣ الحارس ----------
  for (const m of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    const r = await H.call(m, '/api/zzz-guard-probe', { headers: NONE });
    ok(isGuard(r), m + ' من غير X-Requested-With ⇒ ٤٠٣ «طلب غير صالح»', { status: r.status, body: String(r.body).slice(0, 120) });
  }

  // ---------- ٢) GET من غير الهيدر ⇒ مابيتأثرش بالحارس ----------
  const g = await H.call('GET', '/api/health', { headers: NONE });
  eq(g.status, 200, 'GET /api/health من غير الهيدر ⇒ ٢٠٠ (الحارس مش على GET)');
  ok(!isGuard(g), 'GET مابيرجعش رسالة الحارس');

  // ---------- ٣) نفس الطلب بالهيدر ⇒ بيعدّي الحارس (وبيرجع ٤٠١/٤٠٠ من المصادقة مش الحارس) ----------
  const w = await H.call('POST', '/api/zzz-guard-probe', { headers: APP });
  ok(!isGuard(w), 'POST بالهيدر بيعدّي الحارس', { status: w.status, body: String(w.body).slice(0, 120) });
  ok(w.status !== 403 || !isGuard(w), 'الرفض (لو حصل) مش من الحارس', w.status);

  // ---------- ٤) مفتاح API مستثنى ----------
  const k = await H.call('POST', '/api/zzz-guard-probe', { headers: { 'x-requested-with': '', 'x-api-key': 'test-key-غير-صالح' } });
  ok(!isGuard(k), 'POST بمفتاح API بيعدّي حارس الهيدر (والرفض بعد كده من المفتاح نفسه)', { status: k.status, body: String(k.body).slice(0, 120) });

  // ---------- ٥) توكن Bearer مش بكوكي مستثنى ----------
  const t = await H.call('POST', '/api/zzz-guard-probe', { headers: { 'x-requested-with': '', authorization: 'Bearer test-token' } });
  ok(!isGuard(t), 'POST بـ Authorization: Bearer (بدون كوكي) بيعدّي الحارس', { status: t.status, body: String(t.body).slice(0, 120) });

  // ---------- ٦) L3: التوكن مع كوكي جلسة ⇒ الحارس بيرجع (الكوكي لازم الهيدر) ----------
  const u = H.user('xrw-staff', 'staff');
  const cookie = H.sess(u);
  const cb = await H.call('POST', '/api/zzz-guard-probe', { headers: { 'x-requested-with': '', authorization: 'Bearer test-token' }, cookie });
  ok(isGuard(cb), 'POST بتوكن + كوكي جلسة ⇒ الحارس بيرجع ٤٠٣ (الكوكي مش بيتغطى بالتوكن)', { status: cb.status, body: String(cb.body).slice(0, 120) });
  const cw = await H.call('POST', '/api/zzz-guard-probe', { headers: APP, cookie });
  ok(!isGuard(cw), 'نفس الطلب بالهيدر + الكوكي بيعدّي الحارس', { status: cw.status, body: String(cw.body).slice(0, 120) });

  H.done('NON-GET-403-WITHOUT-XRW-HEADER', { pass: 13, fail: fails });
})();
