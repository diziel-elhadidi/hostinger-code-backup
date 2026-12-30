'use strict';
// TEST-FIXTURE-FILTER-OFF-1227 (قرار محمد ٢٧ ديسمبر، عبر main): التيست بيعمل صفوف is_test كفيكستشر،
// والفلتر شغال افتراضيًا زي برود — فلازم يتقفل جوه الملف ده بس عشان يقدر يقرا اللي عمله.
// الران كله بيفضل بفلتر شغال (run-all.js زي الأصل) — الإطفاء محلي على مستوى الملف.
process.env.FORCE_TEST_FILTER = '0';
// ============================================================================
// UJ-AQA-2 — «اللي بيقنعهم»: تتبع المستقطب لكل سواق وطرف
//   node test/uj-acquirer.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata-ujacq2');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

try {
  const ep = require.resolve('../envguard');
  require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: {
    ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {},
    drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
    envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
  } };
} catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

const D = require('../db');
const ACQ = require('../acquire');

let pass = 0, fail = 0;
const t = async (label, fn) => { try { await fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

// سجلات: سواقين + أطراف، بأسماء مستقطبين مختلفة ومصادر مختلفة
const mkDriver = (name, by, src, at, status) => D.insert('drivers', { name, phone: '010000004' + Math.floor(Math.random() * 90 + 10), status: status || 'نشط', approval: 'معتمد', license_no: 'L', license_exp: '2030-01-01', national_id: '29001011234567', acquired_by: by, acquired_source: src, acquired_at: at }, 'test');
const mkParty = (name, type, by, src, at, status) => D.insert('parties', { name, type, status: status || 'نشط', approval: 'معتمد', phone: '011000004' + Math.floor(Math.random() * 90 + 10), acquired_by: by, acquired_source: src, acquired_at: at }, 'test');

mkDriver('سواق أول', 'محمد سيد', 'ترشيح', '2026-12-01', 'نشط');
mkDriver('سواق تاني', 'محمد سيد', 'معرض', '2026-12-05', 'نشط');
mkDriver('سواق تالت', 'احمد فتحي', 'كود حملة', '2026-11-20', 'غير نشط');
mkParty('عميل أول', 'عميل مباشر', 'احمد فتحي', 'تليفون', '2026-11-25', 'نشط');
mkParty('مورد أول', 'مورد', 'غير مسجل', null, null, 'نشط');   // من غير مستقطب ولا مصدر
mkParty('عميل قديم', 'عميل مباشر', 'محمد سيد', 'ترشيح', '2026-06-01', 'نشط'); // بره النافذة الزمنية

const call = async (mod, p, role, qs) => {
  let out = null, code = 200;
  const u = new URL('http://x/api/' + p.join('/') + (qs || ''));
  const ctx = {
    req: { url: u.pathname + u.search, headers: {} }, res: {}, url: u, p, method: 'GET', u: { id: 1, username: 'qa', role: role || 'admin' },
    send: (r, c, b) => { out = b; code = c; }, readBody: async () => ({}),
    bad: (m) => Object.assign(new Error(m), { status: 400 }), forbid: (m) => Object.assign(new Error(m || 'ممنوع'), { status: 403 }), nf: (m) => Object.assign(new Error(m || 'مش موجود'), { status: 404 }),
  };
  try { const handled = await mod(ctx); if (handled === false) { code = 404; out = { error: 'not handled' }; } } catch (e) { code = e.status || 500; out = { error: e.message }; }
  return { code, out };
};

(async () => {
  await t('UJ-AQA-2 أعمدة المستقطب موجودة على السواقين والأطراف', () => {
    for (const tbl of ['drivers', 'parties']) {
      const have = D.db.prepare('PRAGMA table_info(' + tbl + ')').all().map((r) => r.name);
      for (const c of ['acquired_by', 'acquired_source', 'acquired_at', 'acquired_by_user']) ok(have.includes(c), tbl + ' ناقصه ' + c);
    }
  });

  await t('UJ-AQA-2 التقرير بيجمع بالسواق والطرف مع بعض', async () => {
    const { code, out } = await call(ACQ.route, ['acquirer-report']);
    ok(code === 200 && out && Array.isArray(out.rows), 'الرد: ' + code + ' ' + JSON.stringify(out).slice(0, 120));
    ok(out.totals.all === 6, 'إجمالي السجلات: ' + out.totals.all);
    const moh = out.rows.find((r) => r.by === 'محمد سيد');
    ok(moh && moh.total === 3, 'سجلات محمد سيد: ' + (moh && moh.total));
    ok(moh.sources['ترشيح'] === 2 && moh.sources['معرض'] === 1, 'مصادر محمد سيد: ' + JSON.stringify(moh.sources));
    ok(moh.kinds['سواق'] === 2 && moh.kinds['عميل مباشر'] === 1, 'أنواع محمد سيد: ' + JSON.stringify(moh.kinds));
  });

  await t('UJ-AQA-2 «النشط» بيتحسب صح (المؤرشف وغير النشط مش نشط)', async () => {
    const { out } = await call(ACQ.route, ['acquirer-report']);
    const ah = out.rows.find((r) => r.by === 'احمد فتحي');
    ok(ah && ah.total === 2 && ah.active === 1, 'نشط/إجمالي أحمد فتحي: ' + JSON.stringify({ t: ah && ah.total, a: ah && ah.active }));
  });

  await t('UJ-AQA-2 اللي من غير مستقطب بيتسجل «غير مسجل» ومصدره الافتراضي «مباشر»', async () => {
    const { out } = await call(ACQ.route, ['acquirer-report']);
    const un = out.rows.find((r) => r.by === 'غير مسجل');
    ok(un && un.total === 1, 'صف «غير مسجل»: ' + JSON.stringify(un));
    ok(un.sources['مباشر'] === 1, 'المصدر الافتراضي مش «مباشر»: ' + JSON.stringify(un.sources));
  });

  await t('UJ-AQA-2 فلتر التاريخ بيقصّر النافذة', async () => {
    const { out } = await call(ACQ.route, ['acquirer-report'], 'admin', '?from=2026-11-01&to=2026-12-31');
    const moh = out.rows.find((r) => r.by === 'محمد سيد');
    ok(moh && moh.total === 2, 'داخل النافذة: ' + (moh && moh.total));
    ok(out.totals.all === 4, 'إجمالي النافذة: ' + out.totals.all);
    // السجل اللي من غير تاريخ ميلاد لا يقع في نافذة زمنية — بيختفي مع الفلتر وبيرجع من غيره
    ok(!out.rows.some((r) => r.by === 'غير مسجل'), 'سجل بلا تاريخ اتعدّى الفلتر');
  });

  await t('UJ-AQA-2 الوكيل/السواق ممنوعين من التقرير', async () => {
    const { code } = await call(ACQ.route, ['acquirer-report'], 'portal');
    ok(code === 403, 'الكود: ' + code);
  });

  await t('UJ-AQA-2 اقتراحات المستقطب بتجمّع نفس الاسم بكتابة مختلفة', async () => {
    D.insert('parties', { name: 'عميل تاني', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01200000411', acquired_by: 'أحمد فتحي', acquired_source: 'ترشيح', acquired_at: '2026-12-02' }, 'test');
    const { code, out } = await call(ACQ.route2, ['acquirer-suggestions']);
    ok(code === 200 && out && Array.isArray(out.names), 'الرد: ' + code);
    const merged = out.names.find((n) => n.name === 'احمد فتحي' || n.name === 'أحمد فتحي');
    ok(merged && merged.count === 3, 'التجميع: ' + JSON.stringify(merged));
    ok(out.names.filter((n) => ACQ.normName(n.name) === ACQ.normName('احمد فتحي')).length === 1, 'الاسم متكرر مرتين في الاقتراحات');
  });

  console.log(fail ? `\n${fail} فشل · ${pass} نجح` : `\n${pass} نجح · 0 فشل`);
  process.exit(fail ? 1 : 0);
})();
