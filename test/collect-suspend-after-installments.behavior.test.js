'use strict';
// ============================================================================
// test/collect-suspend-after-installments.behavior.test.js
//   COLLECT-SUSPEND-AFTER-INSTALLMENTS — عيب فلوس مباشر في collect.js (status):
//   القسط المتأخر كان بيتضاف على overdue **بعد** حساب suspended، فعميل متأخراته
//   ٤٠٠٠ وحد الإيقاف ٢٠٠٠ (mode=block) كان بياخد خدمة. القرار دلوقتي على الرقم النهائي.
//   كل الأرقام في الفحص مقاسة من COL.status() — نفس اللي الشاشة بتنادي عليه.
// ============================================================================
const H = require('./_evharness').boot('collectsusp');
const D = H.D;
const DP = require('../debtplans');
const COL = require('../collect');
const U = H.user('collectadmin', 'admin');

const iso = (d) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
const cfg = (o) => { try { COL.ensure(); } catch (e) { } D.setSetting('collect', Object.assign({}, (D.getSettings() || {}).collect || {}, { service_stop_mode: 'block', service_stop_days: 5, service_stop_min_amount: 2000 }, o || {})); D.bump(); };
const party = (code) => H.ins('parties', { code, type: 'عميل مباشر', name: code, phone: '0100000' + code.slice(-2), status: 'نشط', approval: 'معتمد', client_class: 'شركة' });
const inv = (no, code, due, total) => H.ins('invoices', { invoice_no: no, party_code: code, party_name: code, issue_date: due, due_date: due, total, status: 'صادرة', created_at: new Date().toISOString(), subtotal: total, vat_amount: 0, created_by: 't' });
const plan = (code, total, start) => DP.createPlan({ party: code, total, count: 1, start_date: start, note: 'قسط' }, { username: 'collectadmin' });
const rowOf = (code) => { const st = COL.status(code); return { st, row: (st.clients || []).find((r) => r.party === code) || {} }; };

// S1: فاتورة ١٠٠٠ متأخرة ١٠ يوم، مفيش أقساط ⇒ تحت الحد
party('S1'); inv('INV-S1', 'S1', iso(-10), 1000);
// S2: أقساط ٣٠٠٠ بس (الفاتورة لسه مش مستحقة) ⇒ فوق الحد — ده اللي الأب بيفشل فيه
party('S2'); inv('INV-S2', 'S2', iso(20), 1000); plan('S2', 3000, iso(-62));
// S3: فاتورة ١٠٠٠ + أقساط ٣٠٠٠ = ٤٠٠٠
party('S3'); inv('INV-S3', 'S3', iso(-10), 1000); plan('S3', 3000, iso(-62));
// S4: نفس S3 بس mode=warn
party('S4'); inv('INV-S4', 'S4', iso(-10), 1000); plan('S4', 3000, iso(-62));
// S5: ٣٠٠٠ مستحقة بكرة (لسه مش متأخرة)
party('S5'); inv('INV-S5', 'S5', iso(1), 1000); plan('S5', 3000, iso(1));
// S6: تحكّم — عميل سليم
party('S6'); inv('INV-S6', 'S6', iso(30), 1000);

DP.refreshOverdue();

// S1
cfg({}); let r = rowOf('S1');
H.ok(r.row.overdue === 1000 && r.row.suspended === false, 'S1: فاتورة ١٠٠٠ تحت الحد ⇒ مش موقوف', [r.row.overdue, r.row.suspended]);
// S2
cfg({ service_stop_days: 0 }); r = rowOf('S2');
H.ok(r.row.overdue === 3000 && r.row.suspended === true, 'S2: أقساط ٣٠٠٠ فوق الحد ⇒ موقوف', [r.row.overdue, r.row.suspended]);
// S3
cfg({}); r = rowOf('S3');
H.ok(r.row.overdue === 4000 && r.row.suspended === true, 'S3: ١٠٠٠ فاتورة + ٣٠٠٠ أقساط = ٤٠٠٠ ⇒ موقوف', [r.row.overdue, r.row.suspended]);
// S4
cfg({ service_stop_mode: 'warn' }); r = rowOf('S4');
H.ok(r.row.overdue === 4000 && r.row.mode === 'warn', 'S4: نفس الأرقام بوضع warn ⇒ نفس المديونية والوضع warn', [r.row.overdue, r.row.mode]);
// القرار الفعلي في وضع warn = تحذير مش وقف (الحارس بيرجّع ok مع warn، وmode=block بيرمي SERVICE_STOP)
let g4 = null; try { g4 = COL.guard('S4', { username: 'x', role: 'ops' }, {}); } catch (e) { g4 = { thrown: e.code }; }
H.ok(g4 && g4.ok === true && g4.warn === true, 'S4: وضع warn ⇒ الحارس بيعدّي بتحذير (مش بيوقف)', JSON.stringify(g4 && { ok: g4.ok, warn: g4.warn, thrown: g4.thrown }));
// الحارس في وضع block على S3: لازم يوقف (القسط لوحده كان بيعدّي)
cfg({}); let g3 = null; try { g3 = COL.guard('S3', { username: 'x', role: 'ops' }, {}); } catch (e) { g3 = { thrown: e.code, status: e.status }; }
H.ok(g3 && g3.thrown === 'SERVICE_STOP', 'S3: وضع block ⇒ الحارس بيوقف الخدمة (SERVICE_STOP)', JSON.stringify(g3));
let g1 = null; try { g1 = COL.guard('S1', { username: 'x', role: 'ops' }, {}); } catch (e) { g1 = { thrown: e.code }; }
H.ok(g1 && g1.ok === true && !g1.thrown, 'S1: تحت الحد ⇒ الحارس بيعدّي', JSON.stringify(g1 && { ok: g1.ok, thrown: g1.thrown }));

// S5
cfg({}); r = rowOf('S5');
H.ok(r.row.overdue === 0 && r.row.suspended === false, 'S5: ٣٠٠٠ بكرة ⇒ مش متأخر ومش موقوف', [r.row.overdue, r.row.suspended]);
// S6
r = rowOf('S6');
H.ok(r.row.overdue === 0 && r.row.suspended === false, 'S6 (تحكّم): عميل سليم ⇒ مش موقوف', [r.row.overdue, r.row.suspended]);

// الحماية من الظلم: أي عميل overdue=0 يفضل مش موقوف في كل الأوضاع
['block', 'warn', 'off'].forEach((m) => {
  cfg({ service_stop_mode: m, service_stop_days: 0, service_stop_min_amount: 0 });
  const x = rowOf('S6');
  H.ok(x.row.suspended === false && x.row.overdue === 0, 'حماية: عميل سليم مش بيتوقف في وضع ' + m, [x.row.overdue, x.row.suspended]);
});

H.done('COLLECT-SUSPEND-AFTER-INSTALLMENTS');
