'use strict';
// ============================================================================
// test/overload-decree-907-settings.test.js — OVERLOAD-DECREE-907
//   العيب القديم: شرائح قرار ٩٠٧/٢٠٢٦ (٣٥/٥٠/١٠٠ ج/طن) وسقف منع الكوبري (٢٥٪) كانوا ثابتين في axleload.js
//   — أي تعديل فيهم محتاج نشر كود. الحساب نفسه كان شغال، الناقص كان الإعداد والتدقيق.
//   الإصلاح: مفتاح settings.decree_907 {enabled, advisory, brackets, bridge_ban_pct} + تحقق على السيرفر + تدقيق قبل/بعد.
//   الأرقام المعتمدة (محمد ٢٩ ديسمبر ٢٠٢٦ — استرشادي) تفضل الافتراضي في الكود.
// ============================================================================
const H = require('./_evharness').boot('decree907');
const { db } = H;
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 300) : '')); } };

const uid = H.user('adm-907', 'admin');
const ck = H.sess(uid);
try { require('../itperms').grant('owner-907', 'adm-907', 'settings', 30); } catch (e) { console.log('grant: ' + e.message); }
const A = require('../axleload');

(async () => {
  const d0 = A.decree();
  ok(d0.enabled === true && d0.advisory === true && d0.brackets.length === 3 && d0.bridge_ban_pct === 25, 'الافتراضي: ٣ شرائح · منع كوبري ٢٥٪ · استرشادي', d0);

  const f0 = A.assess(55000, 47000).fee_egp;
  ok(Math.abs(f0 - 329.5) < 0.01, 'قبل التعديل: ٥٥ طن على حد ٤٧ طن = ٣٢٩٫٥ج', f0);
  const b0 = A.assess(60000, 47000);
  ok(b0.bridge_banned === true && Math.abs(b0.fee_egp - 642) < 0.01, 'قبل التعديل: ٦٠ طن = ٦٤٢ج + منع كوبري', b0);

  const r = await H.call('PUT', '/api/settings', { cookie: ck, body: { decree_907: { enabled: true, advisory: true, brackets: [{ from_pct: 0, to_pct: 10, egp_per_ton: 40 }, { from_pct: 10, to_pct: 25, egp_per_ton: 60 }, { from_pct: 25, to_pct: null, egp_per_ton: 120 }], bridge_ban_pct: 20 } } });
  ok(r.status === 200, 'حفظ الشرائح من الإعدادات ٢٠٠', r.status + ' ' + String(r.body || '').slice(0, 160));

  const d1 = A.decree();
  ok(d1.brackets[0].egp_per_ton === 40 && d1.brackets[1].egp_per_ton === 60 && d1.bridge_ban_pct === 20, 'الإعداد الساري بقى اللي اتحفظ', d1);

  const f1 = A.assess(55000, 47000).fee_egp;
  ok(Math.abs(f1 - 386) < 0.01 && f1 !== f0, "الغرامة اتحسبت بالشرائح الجديدة (٣٨٦ج: ٤٫٧طن×٤٠ + ٣٫٣طن×٦٠ = ١٨٨+١٩٨)", f1);   // 2026-12-30: التوقع القديم ٣٨٥٫٩٦ كان حساب يدوي غلط — الحساب الصح ١٨٨+١٩٨=٣٨٦ بالظبط (نفس شرائح القرار، مفيش تغيير في الكود)
  ok(A.assess(60000, 47000).bridge_banned === true, 'منع الكوبري بقى عند ٢٠٪', A.assess(60000, 47000).over_pct);

  const row = db.prepare("SELECT * FROM audit WHERE action='settings_decree_907' ORDER BY id DESC LIMIT 1").get();
  ok(!!row && String(row.user) === 'adm-907', 'التعديل اتسجل في التدقيق بمين', row && row.user);
  let det = {}; try { det = JSON.parse((row && row.detail) || '{}'); } catch (e) { det = {}; }
  ok(!!det.before && !!det.after && det.after.brackets[0].egp_per_ton === 40, 'التدقيق فيه قبل/بعد', det);

  const bad = await H.call('PUT', '/api/settings', { cookie: ck, body: { decree_907: { brackets: [{ from_pct: 0, to_pct: 10, egp_per_ton: 40 }, { from_pct: 5, to_pct: 20, egp_per_ton: 60 }] } } });
  ok(bad.status === 400, 'شرائح متداخلة مرفوضة ٤٠٠', bad.status);
  ok(A.decree().brackets[0].egp_per_ton === 40, 'القيمة المرفوضة ما غيّرتش حاجة');

  const exec = H.user('exec-907', 'executive');
  const ck2 = H.sess(exec);
  const noPerm = await H.call('PUT', '/api/settings', { cookie: ck2, body: { decree_907: { brackets: [{ from_pct: 0, to_pct: null, egp_per_ton: 1 }] } } });
  ok(noPerm.status === 403, 'التنفيذي ممنوع ٤٠٣ (مالك/أدمن فقط)', noPerm.status);

  console.log('\n' + (fail ? '✗' : '✓') + ' OVERLOAD-DECREE-907: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
