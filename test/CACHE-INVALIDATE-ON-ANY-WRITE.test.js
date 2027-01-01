'use strict';
// ============================================================================
// CACHE-INVALIDATE-ON-ANY-WRITE (١ يناير ٢٠٢٧)
// العيب: `computeAll` بيقارن `cacheV === D.getVersion()`، و`getVersion` بيقرا
//   `settings.data_version` اللي بيتزوّد من `bump()` بتاع التطبيق بس.
//   أي كتابة بـSQL مباشر (سكربت · تصحيح يدوي على برود) ماكانتش بتزوّده ⇒ الكاش شايل القديم للأبد.
//   الدليل على برود: party.approval = NULL في الجدول، و`pending_review: true` في الشاشة.
// الحل: بصمة ملف القاعدة (mtime + حجم + الـWAL) جزء من مفتاح الكاش — أي كتابة من أي مكان تغيّرها.
// ============================================================================
const H = require('./_evharness').boot('cachewrite');
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('✓ ' + m); } else { fail++; console.log('✗ ' + m + (d === undefined ? '' : ' — ' + String(d).slice(0, 200))); } };

const D = H.D;

(async () => {
  H.ins('parties', { code: 'CL-CW1', name: 'عميل الكاش', type: 'عميل مباشر', status: 'نشط', approval: 'بانتظار الموافقة', client_class: 'فرد', phone: '01000002222' });
  H.ins('attachments', { entity: 'parties', ref_code: 'CL-CW1', kind: 'بطاقة الرقم القومي', review: 'معتمد', name: 'id.jpg', mime: 'image/jpeg', size: 10, stored: 'x', created_at: Date.now(), created_by: 'test' });
  const uid = H.user('cw.client', 'portal', { party: 'CL-CW1', perms: JSON.stringify({ request: true, accounts: true, owner: true }) });
  const ck = H.sess(uid);

  const home = async () => { const r = await H.call('GET', '/api/portal/home', { cookie: ck }); try { return JSON.parse(String(r.body)); } catch (e) { return {}; } };

  // ١) الحالة الأولى: الطرف معلّق ⇒ pending_review = true
  D.bump();
  const h1 = await home();
  ok(h1.pending_review === true, '١) الطرف «بانتظار الموافقة» ⇒ pending_review = true', h1.pending_review);

  // ٢) تعديل بـSQL مباشر — من غير bump() (زي أي سكربت تشغيل)
  H.db.prepare("UPDATE parties SET approval='معتمد' WHERE code='CL-CW1'").run();

  // ٣) نفس الشاشة لازم تشوف الجديد (الكاش لازم يبطل لوحده)
  const h2 = await home();
  ok(h2.pending_review === false, '٢) بعد تعديل SQL مباشر من غير bump ⇒ pending_review = false', h2.pending_review);

  // ٤) والقراءة من الكاش المحسوب كمان (مش بس الحقل الحي)
  const c1 = require('../compute').computeAll();
  ok(String((c1.maps.par.get('CL-CW1') || {}).approval) === 'معتمد', '٣) computeAll بيشوف القيمة الجديدة بعد التعديل المباشر', (c1.maps.par.get('CL-CW1') || {}).approval);

  // ٥) والعكس: رجّعها معلّقة بـSQL مباشر ⇒ الشاشة ترجع true
  H.db.prepare("UPDATE parties SET approval='بانتظار الموافقة' WHERE code='CL-CW1'").run();
  const h3 = await home();
  ok(h3.pending_review === true, '٤) رجوعها معلّقة بـSQL مباشر ⇒ pending_review = true', h3.pending_review);

  // ٦) المصدر: البصمة دخلت في مفتاح الكاش
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'db.js'), 'utf8');
  ok(/function _dbPrint\(\)/.test(src) && /return _verCache\.v \+ '\|' \+ _dbPrint\(\)/.test(src), '٥) getVersion بيضم البصمة للمفتاح');

  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  if (fail) process.exitCode = 1;
  H.done(null, { pass: pass, fail: fail });
})().catch((e) => { console.log('✗ التيست وقع: ' + (e && e.stack || e)); process.exitCode = 1; try { H.done(); } catch (x) { } });
