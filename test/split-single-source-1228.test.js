'use strict';
// ============================================================================
// test/split-single-source-1228.test.js
//
// ٢٨ ديسمبر ٢٠٢٦ (أمر main): «نفس النقلة ليها مجموعتين أرقام توزيع حسب المسار — ده ممنوع.
// محمد قال حرفيًا: رقم واحد، دالة واحدة.»
//
// العيب: compute كان بيمرّر سعر المورد والعمولة من الدالة الواحدة، و/api/trip-split كان
// بيحسب من السعر اللي في الكويري بس (من غير سعر المورد) → العربية ٥٧٬٥٤٩٫٣٣ بدل ٤٩٬٥٠٠
// وديزل ٤٬٩٥٠٫٤٨ بدل ١١٬١٤٣٫٣٨ لنفس النقلة.
//
// الإصلاح: tripsplit.splitOf = مكان التوزيع الوحيد. compute بينده عليها، و/api/trip-split
// بينده عليها بمدخلات النقلة المحسوبة. المدخل ناقص = رفض صريح (SPLIT_INPUT_MISSING).
//
// الحارس: الخمس أرقام (العربية · ديزل · الوكيل · الإداري · اللي العميل بيدفعه) لازم يتطابقوا
// بين المسارين على نفس النقلة. أي اختلاف = فشل.
//
//   node test/split-single-source-1228.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-splitsingle-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

const D = require(path.join(ROOT, 'db'));
const TS = require(path.join(ROOT, 'tripsplit'));

const mk = (code, cRate, sRate, insPrice) => D.db.prepare(
  "INSERT OR REPLACE INTO operations(code,status,start_date,c_rate,s_rate,tons,c_cur,s_cur,calc,qty_plan,c_overnight,c_road,commission_pct,ins_price,c_vat,c_class,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0)"
).run(code, 'تم التسليم', '2026-12-28', cRate, sRate, null, 'جنيه', 'جنيه', 'للنقلة', null, 0, 0, null, insPrice, 'نعم', 'مقاول');

// النقلة المرجعية: عميل ٦٠٬٣٨١ · مورد ٤٩٬٥٠٠ · تأمين ١٬٥٠٠
mk('SS-REF', 60381, 49500, 1500);
// نقلة بنسبة إداري معدّلة على النقلة نفسها (٥٪) — المسارين لازم يمشوا على التعديل
mk('SS-OVR', 20000, 15000, 800);
// نقلة من غير سعر عميل خالص — لازم ترفض، مش تحسب
mk('SS-NOPRICE', null, 10000, 0);
try { TS.setOverride('SS-OVR', { admin_fee_pct: 5, reason: 'اتفاق إداري خاص على النقلة' }, { username: 'test' }); }
catch (e) { console.log('setOverride: ' + (e && e.message)); }
D.bump();

const C = require(path.join(ROOT, 'compute')).computeAll();

// نفس الاستدعاء اللي السيرفر بيعمله لـ/api/trip-split
const callRoute = async (p, qs) => {
  let out = null;
  const ctx = {
    p, method: 'GET', u: { username: 'test', role: 'owner' },
    url: new URL('http://x/api/' + p.join('/') + (qs || '')),
    req: {}, res: {},
    send: (r, s, b) => { out = { status: s, body: b }; return true; },
    readBody: async () => ({}),
    forbid: (m) => Object.assign(new Error(m), { status: 403 }),
    nf: () => Object.assign(new Error('not found'), { status: 404 }),
  };
  const handled = await TS.route(ctx);
  return { handled, out };
};

const five = (src) => ({
  truck: r2(src.truck_take), dizel: r2(src.diesel_net != null ? src.diesel_net : src.dizel_take),
  agent: r2(src.agent_commission != null ? src.agent_commission : src.agent_take),
  admin: r2(src.admin_fee != null ? src.admin_fee : src.split_admin),
  client: r2(src.client_account != null ? src.client_account : src.split_client_account),
});

(async () => {
  // -------------------------------------------------------------------------
  // ١) النقلة المرجعية: المسارين بنفس الخمس أرقام
  // -------------------------------------------------------------------------
  const o = C.maps.ops.get('SS-REF');
  const fromCompute = five(o);
  const { handled, out } = await callRoute(['trip-split', 'SS-REF']);
  const fromRoute = five(out.body.calc);
  ok(handled === true && out && out.status === 200, '(١) /api/trip-split بيرد على النقلة', out && out.status);
  ok(fromCompute.truck === 39600, '(١) العربية = ٨٠٪ من سعر المورد = ٣٩٬٦٠٠ (owner-net-80 — مش pass-through)', fromCompute.truck);
  ok(fromRoute.truck === fromCompute.truck, '(١) العربية: الشاشة = الحساب', { route: fromRoute.truck, compute: fromCompute.truck });
  ok(fromRoute.dizel === fromCompute.dizel, '(١) ديزل: الشاشة = الحساب', { route: fromRoute.dizel, compute: fromCompute.dizel });
  ok(fromRoute.agent === fromCompute.agent, '(١) الوكيل: الشاشة = الحساب', { route: fromRoute.agent, compute: fromCompute.agent });
  ok(fromRoute.admin === fromCompute.admin, '(١) الإداري: الشاشة = الحساب', { route: fromRoute.admin, compute: fromCompute.admin });
  ok(fromRoute.client === fromCompute.client, '(١) اللي العميل بيدفعه: الشاشة = الحساب', { route: fromRoute.client, compute: fromCompute.client });
  ok(JSON.stringify(fromRoute) === JSON.stringify(fromCompute), '(١) الخمس أرقام متطابقة بالكامل', { route: fromRoute, compute: fromCompute });

  // -------------------------------------------------------------------------
  // ٢) السعر اللي في الكويري (?base=) مابيتحسبش — المدخلات من النقلة
  // -------------------------------------------------------------------------
  const q = await callRoute(['trip-split', 'SS-REF'], '?base=99999');
  ok(JSON.stringify(five(q.out.body.calc)) === JSON.stringify(fromCompute), '(٢) ?base= في الكويري مابيغيّرش التوزيع', five(q.out.body.calc));

  // -------------------------------------------------------------------------
  // ٣) نسبة إداري معدّلة على النقلة — المسارين بيتبعوا التعديل
  // -------------------------------------------------------------------------
  const o2 = C.maps.ops.get('SS-OVR');
  const c2 = five(o2);
  const r2r = await callRoute(['trip-split', 'SS-OVR']);
  const r2v = five(r2r.out.body.calc);
  ok(JSON.stringify(r2v) === JSON.stringify(c2), '(٣) نقلة بنسبة إداري ٥٪: الشاشة = الحساب', { route: r2v, compute: c2 });
  ok(r2v.admin > 0 && r2v.admin === c2.admin, '(٣) الإداري في المسارين بنفس القيمة (مش صفر ومتطابق)', { route: r2v.admin, compute: c2.admin });

  // -------------------------------------------------------------------------
  // ٤) مدخلات ناقصة = رفض صريح، مش حساب بأرقام ناقصة
  // -------------------------------------------------------------------------
  let threw = null;
  try { await callRoute(['trip-split', 'SS-NOPRICE']); } catch (e) { threw = e; }
  ok(threw && threw.code === 'SPLIT_INPUT_MISSING', '(٤) نقلة من غير سعر عميل: رفض صريح SPLIT_INPUT_MISSING', threw && { code: threw.code, msg: threw.message });
  ok(threw && threw.status === 400, '(٤) الرفض بحالة 400', threw && threw.status);
  let threw2 = null;
  try { await callRoute(['trip-split', 'NO-SUCH-TRIP']); } catch (e) { threw2 = e; }
  ok(threw2 && threw2.code === 'SPLIT_INPUT_MISSING', '(٤) نقلة مش موجودة: رفض صريح', threw2 && threw2.code);

  // -------------------------------------------------------------------------
  // ٥) المسار التالت (شاشة فلوس العربية truckmoney) بيطلع نفس الخمس أرقام
  // -------------------------------------------------------------------------
  const TM = require(path.join(ROOT, 'truckmoney'));
  const tmL = TM.lines('SS-REF', { username: 'own1', role: 'admin' });
  ok(!!(tmL && tmL.split && tmL.split.calc), '(٥) شاشة فلوس العربية بتحسب التوزيع', tmL && tmL.split && tmL.split.calc ? 'ok' : tmL && tmL.split && tmL.split.why);
  const fromTruck = five(tmL.split.calc);
  ok(JSON.stringify(fromTruck) === JSON.stringify(fromCompute), '(٥) فلوس العربية = الحساب (نفس الخمس أرقام)', { truckmoney: fromTruck, compute: fromCompute });

  // -------------------------------------------------------------------------
  // ٦) دالة التوزيع الواحدة موجودة ومستعملة في المكانين
  // -------------------------------------------------------------------------
  ok(typeof TS.splitOf === 'function' && typeof TS.calcFromSplit === 'function', '(٥) splitOf/calcFromSplit متصدّرين من tripsplit');
  const src = fs.readFileSync(path.join(ROOT, 'compute.js'), 'utf8');
  ok(/tripsplit'\)\.splitOf\(o/.test(src), '(٥) compute بينده على splitOf — مفيش نداء splitPrice تاني فيه', null);
  ok(!/splitPrice\(/.test(src), '(٥) compute.js مابيستدعيش pricelayer.splitPrice مباشرة خلاص');
  const tsrc = fs.readFileSync(path.join(ROOT, 'tripsplit.js'), 'utf8');
  ok((tsrc.match(/PL\.splitPrice\(/g) || []).length === 2, '(٥) tripsplit فيه نداءين لـsplitPrice بس: splitOf والمسار الصريح calc', (tsrc.match(/PL\.splitPrice\(/g) || []).length);

  console.log('\n' + pass + ' ✓ · ' + fail + ' ✗');
  fs.rmSync(DIR, { recursive: true, force: true });
  process.exit(fail ? 1 : 0);
})();
