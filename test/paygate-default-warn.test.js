'use strict';
// ============================================================================
// test/paygate-default-warn.test.js — بوابة الديبوزيت: الافتراضي warn (تسجّل ومش بتمنع)
// قرار محمد 224344404 (٢٣ ديسمبر ٢٠٢٦، ١٢:٤٨ ص): البوابة تفضل warn الليلة زي برود دلوقتي.
//   • paygate.DEF_MODE = 'warn' — زي 6b4d42c0 بالحرف (كان 'block' على الفرع).
//   • مفيش مفتاح load_pay_gate_mode في meta.js (كان 'block' — و6b4d42c0 ماكانش فيه المفتاح أصلاً).
//   • النتيجة: نقلة بلا ديبوزيت معتمد **بتعدّي**، والتحذير بيتسجل في audit باسم move_pay_gate_warn.
//   node test/paygate-default-warn.test.js
// ============================================================================
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('paywarn-');
process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => true, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const PG = require('../paygate');
const PS = require('../paysched');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

D.db.exec('CREATE TABLE IF NOT EXISTS ledger(id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT, offer TEXT, net REAL, currency TEXT, type TEXT, void TEXT, review TEXT)');

// ---------- ١) الافتراضي نفسه ----------
ok(PG.DEF_MODE === 'warn', 'DEF_MODE = warn (زي 6b4d42c0)', PG.DEF_MODE);

const S = D.getSettings() || {};
ok(String(S.load_pay_gate_mode || '') !== 'block', 'meta.js مش بيفرض load_pay_gate_mode=block', S.load_pay_gate_mode);
ok(String(S.move_pay_gate_mode || '') !== 'block', 'ومفيش move_pay_gate_mode=block', S.move_pay_gate_mode);
ok(PG.mode() === 'warn', 'بوابة التحميل الفعلية = warn', PG.mode());
ok(PG.moveMode() === 'warn', 'بوابة التحرك/الديبوزيت الفعلية = warn', PG.moveMode());

// ---------- ٢) نقلة بلا ديبوزيت معتمد ----------
const OP = { code: 'OP-PW-1', status: 'جاري التنفيذ', client_price: 10000, c_class: 'فرد', c_cur: 'EGP', client: 'CL-PW', offer: 'OF-PW', truck: 'TR-1', driver: 'DR-1' };
const comp = { maps: { ops: new Map([[OP.code, OP]]) }, R: { operations: [OP] } };
const want = Math.round((10000 * PS.pcts()[0] / 100 + Number.EPSILON) * 100) / 100;
const r = PG.checkMove(OP.code, comp);
ok(r.ok === false && r.missing === want, 'النقلة ناقصة عربون ' + want + ' (مفيش تحصيل معتمد)', { ok: r.ok, missing: r.missing, why: r.why });

// ---------- ٣) الحارس بيعدّيها ويسجل — مش بيمنع ----------
let threw = null, res = null;
try { res = PG.guardMove(OP.code, { username: 'u-pw', name: 'مستخدم اختبار', role: 'operations' }, {}, comp); } catch (e) { threw = e; }
ok(!threw, 'الوضع الافتراضي: النقلة بتعدّي — مفيش MOVE_PAY_GATE', threw && (threw.code + ': ' + threw.message));
ok(res && res.warn === true, 'والرد معلّم warn', res && { warn: res.warn, missing: res.missing });

const aud = (() => { try { return D.db.prepare("SELECT COUNT(*) n FROM audit WHERE action='move_pay_gate_warn' AND code=?").get(OP.code).n; } catch (e) { return -1; } })();
ok(aud >= 1, 'والتحذير متسجل في audit (move_pay_gate_warn)', aud);

// ---------- ٣ب) الشركة مستثناة من بوابة التحرك (زي 6b4d42c0) ----------
const OPC = Object.assign({}, OP, { code: 'OP-PW-2', c_class: 'شركة' });
const compC = { maps: { ops: new Map([[OPC.code, OPC]]) }, R: { operations: [OPC] } };
const rc = PG.checkMove(OPC.code, compC);
ok(rc.ok === true && rc.why === 'CLIENT_EXEMPT', 'الشركة مستثناة من بوابة التحرك (CLIENT_EXEMPT)', { ok: rc.ok, why: rc.why });

// ---------- ٤) البوابة التانية (التحميل) نفس الحكم ----------
let threw2 = null, res2 = null;
try { res2 = PG.guard(OP.code, { username: 'u-pw', name: 'مستخدم اختبار', role: 'operations' }, {}, comp); } catch (e) { threw2 = e; }
ok(!threw2, 'بوابة التحميل كمان مابتمنعش في warn', threw2 && (threw2.code + ': ' + threw2.message));

console.log('\nPAYGATE-DEFAULT-WARN: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
