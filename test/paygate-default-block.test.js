'use strict';
// ============================================================================
// test/paygate-default-block.test.js — أمر-٢٦٨: بوابتا التحرك والتحميل `block` افتراضي
//
// بيحل محل test/paygate-default-warn.test.js (كان بيثبت الافتراضي warn بقرار محمد 224344404
// — ٢٣ ديسمبر ١٢:٤٨ص). أمر-٢٦٨ (محمد، ٢٣ ديسمبر ٢٠٢٦) بيقلب الافتراضي لـblock،
// فالتيست القديم بقى بيثبت عكس المطلوب واتشال.
//
//   node test/paygate-default-block.test.js
// ============================================================================
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('payblk-');
process.env.NODE_ENV = 'test';

const D = require('../db');
const PG = require('../paygate');
const PS = require('../paysched');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

D.db.exec('CREATE TABLE IF NOT EXISTS ledger(id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT, offer TEXT, net REAL, currency TEXT, type TEXT, void TEXT, review TEXT)');

const setK = (k, v) => { try { D.setSetting(k, v, 'qa-paygate'); } catch (e) { D.db.prepare('INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, JSON.stringify(v)); } try { if (D._dropSetCache) D._dropSetCache(); } catch (e) {} };

// ---------- ١) الافتراضي نفسه ----------
ok(PG.DEF_MODE === 'block', 'DEF_MODE = block', PG.DEF_MODE);
ok(PG.mode() === 'block', 'بوابة التحميل الافتراضية = block', PG.mode());
ok(PG.moveMode() === 'block', 'بوابة التحرك الافتراضية = block', PG.moveMode());

// ---------- ٢) نقلة بلا ديبوزيت معتمد ⇒ مرفوضة ----------
const OP = { code: 'OP-PB-1', status: 'جاري التنفيذ', client_price: 10000, c_class: 'فرد', c_cur: 'EGP', client: 'CL-PB', offer: 'OF-PB', truck: 'TR-1', driver: 'DR-1' };
const comp = { maps: { ops: new Map([[OP.code, OP]]) }, R: { operations: [OP] } };
const want = Math.round((10000 * PS.pcts()[0] / 100 + Number.EPSILON) * 100) / 100;
const r = PG.checkMove(OP.code, comp);
ok(r.ok === false && r.missing === want, 'التحرك مرفوض: ناقص عربون ' + want, { ok: r.ok, missing: r.missing, why: r.why });

let threw = null, res = null;
try { res = PG.guardMove(OP.code, { username: 'u-pb', name: 'مستخدم اختبار', role: 'operations' }, {}, comp); } catch (e) { threw = e; }
ok(!!threw && threw.code === 'MOVE_PAY_GATE', 'الحارس بيرمي MOVE_PAY_GATE (مش تحذير)', threw && threw.code);
ok(!res, 'ومفيش رد «عدّى»', res);

// ---------- ٣) بوابة التحميل نفس الحكم ----------
let threw2 = null, res2 = null;
try { res2 = PG.guard(OP.code, { username: 'u-pb', name: 'مستخدم اختبار', role: 'operations' }, {}, comp); } catch (e) { threw2 = e; }
ok(!!threw2, 'بوابة التحميل بتمنع كمان في الافتراضي', threw2 && threw2.code);
ok(!res2, 'ومفيش رد «عدّى» من بوابة التحميل', res2);

// ---------- ٤) الشركة مستثناة من بوابة التحرك (سلوك محفوظ) ----------
const OPC = Object.assign({}, OP, { code: 'OP-PB-2', c_class: 'شركة' });
const compC = { maps: { ops: new Map([[OPC.code, OPC]]) }, R: { operations: [OPC] } };
const rc = PG.checkMove(OPC.code, compC);
ok(rc.ok === true && rc.why === 'CLIENT_EXEMPT', 'الشركة مستثناة من بوابة التحرك', { ok: rc.ok, why: rc.why });

// ---------- ٥) warn صريح ⇒ بيسجّل وبيعدّي ----------
setK('move_pay_gate_mode', 'warn'); setK('load_pay_gate_mode', 'warn');
ok(PG.moveMode() === 'warn' && PG.mode() === 'warn', 'الوضع الصريح warn بيتقرا', [PG.moveMode(), PG.mode()]);
let threw3 = null, res3 = null;
try { res3 = PG.guardMove(OP.code, { username: 'u-pb', name: 'مستخدم اختبار', role: 'operations' }, {}, comp); } catch (e) { threw3 = e; }
ok(!threw3, 'warn: التحرك بيعدّي', threw3 && threw3.code);
ok(res3 && res3.warn === true, 'والرد معلّم warn', res3 && { warn: res3.warn });
const aud = (() => { try { return D.db.prepare("SELECT COUNT(*) n FROM audit WHERE action='move_pay_gate_warn' AND code=?").get(OP.code).n; } catch (e) { return -1; } })();
ok(aud >= 1, 'والتحذير متسجل في audit', aud);

// ---------- ٦) off ⇒ مفتوحة ----------
setK('move_pay_gate_mode', 'off'); setK('load_pay_gate_mode', 'off');
const rOff = PG.checkMove(OP.code, comp);
ok(rOff.ok === true && rOff.why === 'OFF', 'off: البوابة مفتوحة', { ok: rOff.ok, why: rOff.why });

// ---------- ٧) بعد سداد العربون ⇒ بتعدّي في block ----------
setK('move_pay_gate_mode', 'block'); setK('load_pay_gate_mode', 'block');
D.db.prepare("INSERT INTO ledger(operation, net, currency, type, review) VALUES(?,?,?,?,?)").run(OP.code, want, 'EGP', 'تحصيل من عميل', 'معتمد');
const rPaid = PG.checkMove(OP.code, comp);
ok(rPaid.ok === true, 'بعد سداد العربون: التحرك عدّى', { ok: rPaid.ok, why: rPaid.why, missing: rPaid.missing });

console.log('\nPAYGATE-DEFAULT-BLOCK: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
