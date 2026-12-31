'use strict';
// ============================================================================
// CREDIT-GATE-OFF-SKIPS-ACCEPT (٢٦ ديسمبر ٢٠٢٦ — قرار main)
//   البوابة مطفية = تخطي مسجّل، مش ممنوع ومش صامت.
//   (١) credit_gate_off=on ⇒ check() بترجّع ok:true · blocked:false · mode:'off' · code CREDIT_GATE_OFF
//   (٢) سطر تدقيق credit_gate_skip بيتكتب: العميل · المبلغ · السبب
//   (٣) البوابة شغالة ⇒ عميل حده صفر + آجل لسه بيترفض
//       (evaluate ⇒ CREDIT_LIMIT_ZERO · check ⇒ CREDIT_OVER_LIMIT)
//   (٤) رجوع البوابة شغالة ⇒ المانع رجع، ومفيش أثر دايم من التعطيل
//   node test/credit-gate-off-skips-accept.named.test.cjs
// ============================================================================
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('crgateoff-');
const D = require('../db');
let pass = 0, fail = 0;
const ok = (n, c, e) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (e ? ' :: ' + String(e).slice(0, 240) : '')); } };

// compute مزيّف: عميل بحد صفر وعميل بحد — بدل بناء نقلات كاملة (نفس أسلوب credit-gate-offer-accept-402)
const cmpPath = require.resolve('../compute');
require.cache[cmpPath] = { id: cmpPath, filename: cmpPath, loaded: true, exports: {
  computeAll: () => ({ R: { parties: [
    { code: 'C-ZERO', name: 'عميل بلا حد', credit_limit: 0, balance: 0, open_wo_value: 0 },
    { code: 'C-LIM', name: 'عميل بحد', credit_limit: 10000, balance: 0, open_wo_value: 0 },
  ], offers: [], operations: [] } }),
} };

const CG = require('../credit-gate');
const ins = D.db.prepare("INSERT OR REPLACE INTO offers(code,client,price,trucks_needed,pay_terms,status,currency) VALUES(?,?,?,?,?,?,?)");
ins.run('OFF-ZERO-CREDIT', 'C-ZERO', 10000, 1, 'آجل ٣٠ يوم', 'جديد', 'EGP');
ins.run('OFF-LIM-CREDIT', 'C-LIM', 8000, 1, 'آجل ٣٠ يوم', 'جديد', 'EGP');

const auditRows = () => { try { return D.db.prepare("SELECT * FROM audit WHERE action='credit_gate_skip'").all(); } catch (e) { return []; } };
const disableRows = () => { try { return D.db.prepare("SELECT * FROM audit WHERE action IN ('credit_gate_disabled','credit_gate_enabled')").all(); } catch (e) { return []; } };
// التعطيل من المسار الحقيقي (setGateOff) — نفس اللي شاشة الإعدادات بتناديه في server.js
const setGate = (on) => CG.setGateOff(on, 'tester');

// (٣) الأول: البوابة شغالة — القاعدة لسه واقفة
setGate(false);
let r = CG.check('OFF-ZERO-CREDIT');
ok('البوابة شغالة: حد صفر + آجل ⇒ ممنوع', r && r.ok === false && r.blocked === true, JSON.stringify(r && { ok: r.ok, blocked: r.blocked, code: r.code }));
ok('البوابة شغالة: الكود CREDIT_OVER_LIMIT', r && r.code === 'CREDIT_OVER_LIMIT', r && r.code);
const ev = CG.evaluate('C-ZERO', 10000, { payTerms: 'آجل ٣٠ يوم' });
ok('evaluate: صفر + آجل ⇒ CREDIT_LIMIT_ZERO', ev && ev.ok === false && ev.code === 'CREDIT_LIMIT_ZERO', JSON.stringify(ev && { ok: ev.ok, code: ev.code }));
ok('البوابة شغالة: مفيش سطر تخطي', auditRows().length === 0, 'rows=' + auditRows().length);
r = CG.check('OFF-LIM-CREDIT');
ok('البوابة شغالة: داخل الحد ⇒ بيعدي', r && r.ok === true && r.blocked === false && r.mode === 'block', JSON.stringify(r && { ok: r.ok, mode: r.mode }));

// (١) البوابة مطفية — من مسار setGateOff الحقيقي
setGate(true);
const dis = disableRows();
ok('التعطيل نفسه متسجل باسم المنفّذ', dis.length >= 1 && String(dis[dis.length - 1].user || '') === 'tester', JSON.stringify(dis.map((x) => ({ a: x.action, u: x.user }))));
r = CG.check('OFF-ZERO-CREDIT');
ok('البوابة مطفية: check() بترجّع ok:true', r && r.ok === true, JSON.stringify(r && { ok: r.ok, code: r.code }));
ok('البوابة مطفية: blocked=false', r && r.blocked === false, r && r.blocked);
ok('البوابة مطفية: mode=off', r && r.mode === 'off', r && r.mode);
ok('البوابة مطفية: code=CREDIT_GATE_OFF', r && r.code === 'CREDIT_GATE_OFF', r && r.code);

// (٢) التخطي مسجّل — مين/امتى/العميل/المبلغ/السبب
const rows = auditRows();
ok('البوابة مطفية: سطر تدقيق credit_gate_skip اتكتب', rows.length >= 1, 'rows=' + rows.length);
const last = rows[rows.length - 1] || {};
// المنفّذ في سطر التخطي = 'system' لحد ما مسار القبول يبعت المستخدم لـcheck() (offers-accept بينادي check(code) بس)
ok('سطر التخطي فيه منفّذ مسجل', String(last.user || '').length > 0, last.user);
ok('سطر التخطي فيه العميل', String(last.code || '') === 'C-ZERO', last.code);
let det = {}; try { det = JSON.parse(last.detail || '{}'); } catch (e) {}
ok('سطر التخطي فيه المبلغ', Number(det.amount) === 10000, JSON.stringify(det));
ok('سطر التخطي فيه السبب', /credit_gate_off/.test(String(det.reason || '')), String(det.reason || ''));
ok('سطر التخطي فيه العملية', String(det.operation || '') === 'offer_accept', String(det.operation || ''));

// (٤) رجوع البوابة شغالة
setGate(false);
r = CG.check('OFF-ZERO-CREDIT');
ok('رجعت شغالة: المانع رجع', r && r.ok === false && r.blocked === true, JSON.stringify(r && { ok: r.ok, blocked: r.blocked }));
ok('رجعت شغالة: مفيش سطر تخطي جديد', auditRows().length === rows.length, 'rows=' + auditRows().length);

console.log((fail ? '✗ ' : '✓ ') + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
