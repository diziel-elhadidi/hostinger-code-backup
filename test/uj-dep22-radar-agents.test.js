'use strict';
// ============================================================================
// UJ-DEP-22 — الوكلاء في الرادار
//   node test/uj-dep22-radar-agents.test.js
//
// اللي بيثبته:
//   ١) رادار العربيات الفاضية بيرجّع وكيل كل عربية بالاسم (مش الكود لوحده) + مالكها.
//   ٢) العربية اللي في نقلة مش بتظهر في الرادار (الرادار للفاضي بس).
//   ٣) الموقع اللي جاي من تطبيق السواق بيظهر بحالته (مباشر/قديم) في نفس الصف.
//   ٤) الشاشة موجودة ومتركّبة: public/radarview.js + راوتر app.js + تحميلها في index.html + صلاحيتها.
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata-ujdep22');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');

try {
  const ep = require.resolve('../envguard');
  require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: {
    ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {},
    drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
    envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
  } };
} catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

const ROOT = path.join(__dirname, '..');
const D = require('../db');
const RD = require('../radar');

let pass = 0, fail = 0;
const t = async (label, fn) => { try { await fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };
const eq = (a, b, m) => ok(String(a) === String(b), (m || '') + ' — متوقع ' + b + ' · طلع ' + a);
const now = () => new Date().toISOString();

function mkAgent(code, name) {
  D.db.prepare('INSERT INTO agents(code,name,phone,status,join_date,created_at) VALUES(?,?,?,?,?,?)').run(code, name, '0100000000', 'نشط', '2026-01-01', now());
}
function mkTruck(code, extra) {
  const o = Object.assign({ head_plate: 'ن ق ل ' + code.slice(-4), type: 'تريلا ستارة', tons: 30, status: 'متاحة' }, extra || {});
  D.db.prepare('INSERT INTO trucks(code,head_plate,type,tons,status,agent,owner1,supplier,is_archived,created_at) VALUES(?,?,?,?,?,?,?,?,0,?)')
    .run(code, o.head_plate, o.type, o.tons, o.status, o.agent || null, o.owner1 || null, o.supplier || null, now());
}
async function callRadar(role) {
  let out = null, code = 200;
  const u = new URL('http://x/api/radar/empty-trucks');
  const ctx = {
    req: { url: u.pathname, headers: {} }, res: {}, url: u, p: ['radar', 'empty-trucks'], method: 'GET', u: { id: 1, username: 'qa', role },
    send: (r, c, b) => { out = b; code = c; }, readBody: async () => ({}),
    bad: (m) => Object.assign(new Error(m), { status: 400 }), forbid: (m) => Object.assign(new Error(m || 'ممنوع'), { status: 403 }),
  };
  try { const handled = await RD.route(ctx); if (handled === false) { code = 404; out = { error: 'not handled' }; } } catch (e) { code = e.status || 500; out = { error: e.message }; }
  return { code, out };
}

(async () => {
  mkAgent('AG-001', 'وكيل الشرقية');
  mkAgent('AG-002', 'وكيل الإسكندرية');
  mkTruck('T-1001', { agent: 'AG-001', owner1: 'مالك أول', supplier: 'مورد أول' });
  mkTruck('T-1002', { agent: 'AG-002', owner1: 'مالك تاني' });
  mkTruck('T-1003', { owner1: 'مالك تالت' });                     // من غير وكيل
  mkTruck('T-1004', { agent: 'AG-001', status: 'في عملية' });
  // العربية T-1004 عليها نقلة شغالة ⇒ لازم تختفي من الرادار
  D.db.prepare("INSERT INTO operations(code,status,truck,start_date,created_at) VALUES(?,?,?,?,?)").run('OP-9001', 'في الطريق', 'T-1004', '2026-12-20', now());
  // موقع حي للعربية T-1001 (من تطبيق السواق)
  RD.save('T-1001', 'DR-1', { lat: 30.5, lng: 31.2, acc: 25, speed: 40, source: 'driver_app' });

  await t('UJ-DEP-22 الرادار بيرجّع وكيل كل عربية فاضية بالاسم + مالكها', () => {
    const list = RD.emptyTrucks();
    const a = list.find((x) => x.truck === 'T-1001');
    ok(a, 'العربية الفاضية مش في الرادار');
    eq(a.agent, 'AG-001', 'كود الوكيل');
    eq(a.agent_name, 'وكيل الشرقية', 'اسم الوكيل لازم يظهر — مش الكود لوحده');
    eq(a.owner, 'مالك أول', 'المالك');
    eq(a.supplier, 'مورد أول', 'المورد');
    const b = list.find((x) => x.truck === 'T-1002');
    eq(b.agent_name, 'وكيل الإسكندرية', 'اسم وكيل تاني');
    const c = list.find((x) => x.truck === 'T-1003');
    ok(c && !c.agent && !c.agent_name, 'العربية اللي من غير وكيل تفضل موجودة بوكيل فاضي');
  });

  await t('UJ-DEP-22 العربية اللي في نقلة مش بتظهر في الرادار', () => {
    const list = RD.emptyTrucks();
    ok(!list.some((x) => x.truck === 'T-1004'), 'عربية مشغولة ظهرت في الرادار');
  });

  await t('UJ-DEP-22 الموقع الحي بيظهر في نفس الصف بحالته', () => {
    const a = RD.emptyTrucks().find((x) => x.truck === 'T-1001');
    ok(a.last, 'الموقع مش ظاهر');
    eq(a.last.state, 'live', 'حالة الموقع');
    ok(a.last.age_min <= 1, 'عمر الموقع بالدقايق');
    eq(Math.round(a.last.acc), 25, 'دقة الموقع');
  });

  await t('UJ-DEP-22 المسار محمي: العمليات/الإدارة بس', async () => {
    const okRes = await callRadar('operations');
    eq(okRes.code, 200, 'العمليات لازم تقرا الرادار');
    ok(Array.isArray(okRes.out.trucks) && okRes.out.trucks.length >= 3, 'قايمة العربيات');
    ok(okRes.out.trucks.some((x) => x.agent_name === 'وكيل الشرقية'), 'اسم الوكيل لازم يوصل للشاشة');
    const no = await callRadar('sales');
    eq(no.code, 403, 'المبيعات مش من حقها الرادار');
  });

  await t('UJ-DEP-22 الشاشة موجودة ومتركّبة (ملف + راوتر + تحميل + صلاحية)', () => {
    const view = path.join(ROOT, 'public', 'radarview.js');
    ok(fs.existsSync(view), 'public/radarview.js مش موجود');
    const src = fs.readFileSync(view, 'utf8');
    ok(/window\.pageRadar\s*=/.test(src), 'الشاشة مش معرّفة كـwindow.pageRadar');
    ok(src.indexOf('radar/empty-trucks') > 0, 'الشاشة مش بتقرا مسار الرادار');
    ok(src.indexOf('الوكيل') > 0, 'الشاشة مش بتعرض عمود الوكيل');
    const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
    ok(app.indexOf("['radar', 'رادار العربيات الفاضية']") > 0, 'الشاشة مش في القايمة');
    ok(/k === 'radar'\)/.test(app), 'مفيش سطر في الراوتر للرادار');
    ok(app.indexOf('window.pageRadar') > 0, 'الراوتر مش بينادي الشاشة');
    const idx = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
    ok(idx.indexOf('/radarview.js') > 0, 'الملف مش متحمّل في index.html');
  });

  console.log('\n' + (fail ? '✗' : '✓') + ' UJ-DEP-22: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ انفجار: ' + (e && e.stack || e)); process.exit(1); });
