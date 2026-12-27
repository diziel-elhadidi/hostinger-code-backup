'use strict';
// DOCSGATE-CATCH-OPENS-GATE — تيست سلوكي من الراوت، مش من نص الكود.
// البند: «لو فحص الأوراق وقع، البوابة تقفل مش تفتح».
// السيناريو: حساب توثيق العربية بيرمي خطأ (قاعدة مقفولة) وقت إسناد العربية لنقلة.
// المتوقع: PUT /api/operations/<code> يرفض (٤٠٠) والنقلة تفضل من غير عربية، والخطأ يتسجل.
// على الكود القديم (catch بيرجع بصمت) الراوت بيعدّي ٢٠٠ والعربية بتتسند — التيست بيفشل.
const H = require('./_evharness').boot('docgatebeh');
const DS = require('../docscore');
const D = require('../db');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' :: ' + String(x).slice(0, 300) : '')); } };

(async () => {
  const u = H.user('qa-docgate', 'admin');
  const cookie = H.sess(u);

  H.ins('trucks', { code: 'TRK-1', plate: 'أ ب ج 1234', status: 'نشطة', head_exp: '2027-06-30', insurance_exp: '2027-06-30' });
  const OP = H.ins('operations', { code: 'OP-DG-1', status: 'جاري التنفيذ', start_date: '2026-12-26', is_test: 1 });

  // عطل حقيقي في حساب التوثيق: قراءة الإعدادات بترمي (قاعدة مقفولة/تالفة) — نفس مسار الكود، مفيش تعديل كود
  const realDb = require('../db');
  DS._use({ D: { db: realDb.db, getSettings: () => { throw new Error('database is locked'); }, isTestVal: realDb.isTestVal, audit: function () { return realDb.audit.apply(realDb, arguments); } } });

  const r = await H.call('PUT', '/api/operations/OP-DG-1', { cookie, body: { truck: 'TRK-1' } });

  ok(r.status === 400, 'إسناد عربية فحصها وقع ⇒ الراوت بيرفض (٤٠٠)', 'status=' + r.status + ' body=' + String(r.body).slice(0, 200));
  const msg = String((r.json && (r.json.error || r.json.message)) || r.body || '');
  ok(/الإسناد متوقف|DOCGATE_ERROR|تعذر حساب/.test(msg), 'ورسالة الرفض بتقول إن الإسناد متوقف لحد ما المشكلة تتصلح', msg.slice(0, 200));

  const row = D.db.prepare('SELECT truck FROM operations WHERE code=?').get('OP-DG-1');
  ok(row && !String(row.truck || '').trim(), 'والعربية ماتسندتش فعليًا (مفيش كتابة على النقلة)', row && row.truck);

  let aud = { n: 0 };
  try { aud = D.db.prepare("SELECT count(*) n FROM audit WHERE action='docgate_error'").get() || { n: 0 }; } catch (e) { }
  ok(Number(aud.n) > 0, 'وخطأ البوابة اتسجل في التدقيق (docgate_error)', aud.n);

  DS._use({ D: null });
  console.log('\nDOCSGATE-CATCH-OPENS-GATE: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ x DOCSGATE-CATCH-OPENS-GATE: وقع — ' + (e && e.message)); process.exit(1); });
