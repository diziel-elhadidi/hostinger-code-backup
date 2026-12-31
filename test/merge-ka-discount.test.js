'use strict';
// ============================================================================
// MERGE-DROPPED-CODE — kaDiscount / kaVolumeTiers اللي ضاعوا في دمج 7510e25f
//   node test/merge-ka-discount.test.js
//
// البند: دمج 7510e25f ضيّع kaDiscount/kaVolumeTiers من pricing.js، وkeyaccounts.js:444
// (راوت GET /api/key-accounts/price-preview) بينادي kaDiscount، فغيابها كان بيرمي
// TypeError. التيست بينادي الدالتين الحقيقيتين من pricing.js (مش نسخة) ويتأكد من
// الحساب، وبينادي راوت المعاينة الحقيقي في keyaccounts.route.
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

let pass = 0, fail = 0;
const t = (label, fn) => { try { const r = fn(); if (r && typeof r.then === 'function') throw new Error('async'); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = path.join(os.homedir(), '.dz-test-kadisc');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const PR = require('../pricing');
const KA = require('../keyaccounts');

t('الدالتين موجودتين ومصدّرتين من pricing.js', () => {
  ok(typeof PR.kaDiscount === 'function', 'kaDiscount مش موجودة');
  ok(typeof PR.kaVolumeTiers === 'function', 'kaVolumeTiers مش موجودة');
});

t('kaVolumeTiers بترتّب الشرائح تصاعدي وتقصّ القيم الغلط', () => {
  const out = PR.kaVolumeTiers([{ from_egp: '500000', pct: 3 }, { from_egp: 100000, pct: 150 }, { from_egp: -50, pct: -9 }]);
  ok(out.length === 3, 'عدد الشرائح غلط');
  ok(out[0].from_egp === 0 && out[0].pct === 0, 'الشريحة السالبة ماتقصّتش');
  ok(out[1].from_egp === 100000 && out[1].pct === 100, 'النسبة فوق ١٠٠ ماتقصّتش');
  ok(out[2].from_egp === 500000 && out[2].pct === 3, 'الترتيب التصاعدي غلط');
});

t('kaDiscount بدون شرائح: صفر ونص واضح', () => {
  const d = PR.kaDiscount(900000, []);
  ok(d.pct === 0 && d.tier === null, 'بدون شرائح المفروض خصم صفر');
  ok(typeof d.note === 'string' && d.note.length > 10, 'مفيش نص توضيحي');
});

t('kaDiscount بتاخد أعلى شريحة اتحقق شرطها', () => {
  const tiers = [{ from_egp: 100000, pct: 2 }, { from_egp: 500000, pct: 5 }, { from_egp: 900000, pct: 7 }];
  ok(PR.kaDiscount(120000, tiers).pct === 2, 'شريحة ١٢٠ ألف غلط');
  ok(PR.kaDiscount(500000, tiers).pct === 5, 'الحد بالظبط المفروض يدخل الشريحة');
  ok(PR.kaDiscount(5000000, tiers).pct === 7, 'أعلى شريحة غلط');
  ok(PR.kaDiscount(50000, tiers).pct === 0, 'أقل من أول شريحة المفروض صفر');
});

t('kaDiscount بتستحمل حجم سالب أو نص', () => {
  const tiers = [{ from_egp: 100000, pct: 4 }];
  ok(PR.kaDiscount(-5000, tiers).pct === 0, 'الحجم السالب ادى خصم');
  ok(PR.kaDiscount('x', tiers).pct === 0, 'الحجم غير الرقمي ادى خصم');
});

(async () => {
  let sent = null;
  const send = (res, code, obj) => { sent = { code, obj }; };
  const ctx = {
    req: { method: 'GET', headers: {} }, res: { writeHead: () => { }, end: () => { }, setHeader: () => { } },
    p: ['key-accounts', 'price-preview'], method: 'GET',
    url: new URL('http://x/api/key-accounts/price-preview?client=CL-1&amount=100000'),
    u: { username: 'admin', role: 'admin' },
    send, readBody: async () => ({}),
    bad: (m) => Object.assign(new Error(m), { code: 400 }),
    forbid: (m) => Object.assign(new Error(m), { code: 403 }),
    nf: () => Object.assign(new Error('مش موجود'), { code: 404 }),
  };
  try {
    const out = await KA.route(ctx);
    ok(out === true, 'الراوت مارجعتش true — يعني المسار مش متعرف: ' + String(out));
    ok(sent && sent.code === 200, 'مفيش رد 200: ' + JSON.stringify(sent && sent.obj).slice(0, 150));
    ok(typeof sent.obj.discount_amount === 'number', 'الرد مفيهوش discount_amount');
    console.log('✓ راوت price-preview الحقيقي بيرد 200 من غير TypeError'); pass++;
  } catch (e) {
    console.log('✗ راوت price-preview الحقيقي بيرد 200 من غير TypeError — ' + e.message); fail++;
  }
})();

setTimeout(() => { console.log('\n' + (fail ? fail + ' فشل · ' + pass + ' نجح' : 'كله تمام — ' + pass + ' نجح')); process.exit(fail ? 1 : 0); }, 600);
