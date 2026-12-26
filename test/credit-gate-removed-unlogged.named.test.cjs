'use strict';
// ============================================================================
// CREDIT-GATE-REMOVED-UNLOGGED — البوابة متشالة ⇒ التعدية بتتسجل، مش سكوت
//   العيب: لما credit_gate_off=on، الطلب اللي فوق سقف العميل بيعدي ومحدش بيعرف:
//   مفيش سطر تدقيق، فمفيش أثر لمين عدّى ولا بأي مبلغ.
//   القياس: (١) البوابة شغالة ⇒ فوق السقف ممنوع، صفر سطور تخطي
//           (٢) البوابة متشالة ⇒ بيعدي، وكل تعدية ليها سطر credit_gate_skip بالعميل والمبلغ
//           (٣) رجوع البوابة ⇒ المانع رجع (التعدية مش أثر دايم)
//   الإصلاح: 191fa9ea · الأب: 191fa9ea^
//   node test/credit-gate-removed-unlogged.named.test.cjs
// ============================================================================
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('crgate-removed-');
const D = require('../db');
let pass = 0, fail = 0;
const CODE = 'CREDIT-GATE-REMOVED-UNLOGGED';
const ok = (l, c, x) => {
  if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); }
  else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 220) : '')); }
};

const cmpPath = require.resolve('../compute');
require.cache[cmpPath] = { id: cmpPath, filename: cmpPath, loaded: true, exports: {
  computeAll: () => ({ R: { parties: [
    { code: 'C-ZERO', name: 'عميل بلا حد', credit_limit: 0, balance: 0, open_wo_value: 0 },
  ], offers: [], operations: [] } }),
} };

const CG = require('../credit-gate');
D.db.prepare("INSERT OR REPLACE INTO offers(code,client,price,trucks_needed,pay_terms,status,currency) VALUES(?,?,?,?,?,?,?)")
  .run('OFF-RU-CREDIT', 'C-ZERO', 10000, 1, 'آجل ٣٠ يوم', 'جديد', 'EGP');
const skips = () => { try { return D.db.prepare("SELECT * FROM audit WHERE action='credit_gate_skip'").all(); } catch (e) { return []; } };

// (١) البوابة شغالة — فوق السقف ممنوع، ومفيش تخطي مسجل
CG.setGateOff(false, 'tester');
let r = CG.check('OFF-RU-CREDIT');
ok('البوابة شغالة: فوق السقف ⇒ ممنوع', r && r.ok === false && r.blocked === true, JSON.stringify(r && { ok: r.ok, code: r.code }));
ok('البوابة شغالة: صفر سطور تخطي', skips().length === 0, 'rows=' + skips().length);

// (٢) البوابة متشالة — التعدية مسجلة
CG.setGateOff(true, 'tester');
r = CG.check('OFF-RU-CREDIT');
ok('البوابة متشالة: الطلب فوق السقف بيعدي', r && r.ok === true && r.blocked === false, JSON.stringify(r && { ok: r.ok, blocked: r.blocked, code: r.code }));
const rows = skips();
ok('البوابة متشالة: التعدية مسجلة — مش سكوت', rows.length === 1, 'rows=' + rows.length);
const last = rows[rows.length - 1] || {};
const blob = JSON.stringify(last);
ok('السطر فيه العميل', blob.indexOf('C-ZERO') >= 0, blob.slice(0, 240));
ok('السطر فيه المبلغ ١٠٠٠٠', blob.indexOf('10000') >= 0, blob.slice(0, 240));
ok('السطر فيه السبب (credit_gate_off)', /credit_gate_off/i.test(blob), blob.slice(0, 240));
ok('السطر فيه المنفّذ', !!String(last.user || ''), last.user);

// كل تعدية سطرها — التانية بتزوّد صف
CG.check('OFF-RU-CREDIT');
ok('تعدية تانية ⇒ سطر تاني', skips().length === 2, 'rows=' + skips().length);

// (٣) رجوع البوابة — المانع رجع
CG.setGateOff(false, 'tester');
r = CG.check('OFF-RU-CREDIT');
ok('رجوع البوابة: المانع رجع', r && r.ok === false && r.blocked === true, JSON.stringify(r && { ok: r.ok, code: r.code }));

console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
