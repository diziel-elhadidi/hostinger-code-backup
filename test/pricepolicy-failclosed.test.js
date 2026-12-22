'use strict';
// ============================================================================
// test/pricepolicy-failclosed.test.js — سياسة السعر تفشل مقفولة
//   كان: bestRow() بيمسك أي خطأ ويرجع null ⇒ «مفيش حد أدنى» ⇒ البيع تحت الحد
//   الأدنى بيعدي، والشاشة تقول مفيش حدود. الفشل مش فراغ.
//   node test/pricepolicy-failclosed.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-pp-failclosed-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) {}

const D = require(path.join(ROOT, 'db'));
const PP = require(path.join(ROOT, 'pricepolicy'));
const user = { username: 'owner_test', role: 'admin' };
const Q = { quote: 'SQ-FC', line: 1, price: 8000, from: 'القاهرة', to: 'الإسكندرية', truck: 'تريلا', currency: 'EGP', reference: 12000 };

const orig = D.db.prepare.bind(D.db);
D.db.prepare = (sql) => { if (/price_floors/.test(String(sql))) throw new Error('database disk image is malformed'); return orig(sql); };
let g1 = null, threw = null;
try { g1 = PP.gate(Q); } catch (e) { threw = e.message; }
D.db.prepare = orig;
ok(!threw, 'gate() مابيرميش على المستدعي', threw);
ok(g1 && g1.ok === false, 'فشل قراءة الحد الأدنى ⇒ البيع مرفوض (مش مفتوح)', JSON.stringify(g1 && { ok: g1.ok, code: g1.code }));
ok(g1 && g1.code === 'POLICY_UNAVAILABLE', 'الكود واضح: POLICY_UNAVAILABLE', g1 && g1.code);

// (١-ب) من غير مرجع كمان: القراءة الفاشلة كانت بتعدّي البيع (NO_REFERENCE) — ده التسريب
D.db.prepare = (sql) => { if (/price_floors/.test(String(sql))) throw new Error('database disk image is malformed'); return orig(sql); };
let g1b = null; try { g1b = PP.gate({ quote: 'SQ-FC', line: 2, price: 8000, from: 'القاهرة', to: 'الإسكندرية', truck: 'تريلا', currency: 'EGP', reference: null }); } catch (e) {}
D.db.prepare = orig;
ok(g1b && g1b.ok === false && g1b.code === 'POLICY_UNAVAILABLE', 'ومن غير مرجع كمان: فشل القراءة بيقفل البيع (مش NO_REFERENCE)', JSON.stringify(g1b && { ok: g1b.ok, code: g1b.code }));

const g2 = PP.gate(Object.assign({}, Q, { price: 12000 }));
ok(g2 && g2.ok === true, 'مفيش حد أدنى مسجّل ⇒ البيع عند المرجع بيعدي زي الأول', JSON.stringify(g2 && { ok: g2.ok, code: g2.code }));

PP.upsertFloor({ to_place: 'الإسكندرية', from_place: 'القاهرة', truck: 'تريلا', currency: 'EGP', min_price: 9000, unit: 'للنقلة', note: 'فحص' }, user);
const g3 = PP.gate(Q);
ok(g3 && g3.ok === false && g3.code === 'BELOW_MIN', 'الحد الأدنى المسجّل بيمنع ٨٠٠٠', g3 && g3.code);

D.db.prepare = (sql) => { if (/FROM price_floors/.test(String(sql))) throw new Error('database disk image is malformed'); return orig(sql); };
let lfErr = null; try { PP.listFloors(); } catch (e) { lfErr = e.message; }
D.db.prepare = orig;
ok(!!lfErr, 'listFloors() بترمي عند الفشل بدل ما ترجع []', lfErr);

console.log(fail ? ('\nFAILED — ' + pass + '/' + (pass + fail)) : ('\nALL OK — ' + pass + ' فحص'));
process.exit(fail ? 1 : 0);
