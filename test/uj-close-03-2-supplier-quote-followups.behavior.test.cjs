'use strict';
// ============================================================================
// UJ-CLOSE-03-2 (UJ-PRICE-12) — متابعة ردود الموردين بتتولد من طلبات السعر
//   كل طلب سعر بيتبعت لمورد = بند متابعة بحالة «مستني رد» لحد ما يرد أو يعتذر،
//   وبيتقفل لوحده بعد كده. المزامنة على GET /api/followups.
//   الإصلاح: 9de4664e · الأب: 380b1ef3
// ============================================================================
const H = require('./_evharness').boot('sqfollow');
let pass = 0, fail = 0;
const CODE = 'UJ-CLOSE-03-2';
const ok = (l, c, x) => { if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); } else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } };
(async () => {
  try {
    const uid = H.user('qa-fu', 'admin');
    const ck = H.sess(uid);
    const D = require('../db');
    H.ins('parties', { code: 'PT-SQ1', name: 'مورد المتابعة', type: 'مورد', status: 'نشط', supplier_class: 'عام' });
    const fut = new Date(Date.now() + 3 * 864e5).toISOString();
    const past = new Date(Date.now() - 3 * 864e5).toISOString();
    D.db.prepare("INSERT INTO supplier_quotes (code, offer, supplier, status, deadline, requested_at) VALUES (?,?,?,?,?,?)").run('SQ-FU1', 'OF-FU1', 'PT-SQ1', 'مستني رد', fut, new Date().toISOString());
    D.db.prepare("INSERT INTO supplier_quotes (code, offer, supplier, status, deadline, requested_at) VALUES (?,?,?,?,?,?)").run('SQ-FU2', 'OF-FU1', 'PT-SQ1', 'مستني رد', past, new Date().toISOString());
    const r = await H.call('GET', '/api/followups', { cookie: ck });
    let b = (r && (r.body || r.json)) || {};
    if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
    ok('المسار بيرد ٢٠٠', r && r.status === 200, r && r.status);
    const rows = D.db.prepare("SELECT status, evidence FROM followups WHERE evidence LIKE 'supplier_quote:%'").all();
    ok('اتعمل بند متابعة لكل طلب سعر (٢)', rows.length === 2, rows);
    const waiting = rows.filter((x) => x.status === 'مستني رد').length, late = rows.filter((x) => x.status === 'متعطل').length;
    ok('واحد «مستني رد» (المهلة لسه) وواحد «متعطل» (عدّت المهلة)', waiting === 1 && late === 1, { waiting, late });
    ok('والرد بيرجّع نتيجة المزامنة', !!b.quotes_sync, b.quotes_sync);
  } catch (e) { ok('السيناريو كامل بيشتغل', false, (e && e.message) || String(e)); }
  console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
  process.exit(fail ? 1 : 0);
})();
