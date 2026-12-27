'use strict';
// ============================================================================
// TRIP-TIMING — المكتب يسجّل «تحرك للتسليم» (١٠) والنقلة تتحرك لـ«في الطريق»
//   العيب: ١٠ مكانتش في OFFICE_STAGES → ٤٠٠ «مرحلة غير صالحة»، والنقلة تفضل
//   «تم التحميل» والسواق ما يقدرش يسجّل «وصلت للتسليم».
//   الإصلاح: 6d3c56db · الأب: 6d3c56db^
// ============================================================================
const H = require('./_evharness').boot('triptiming');
let pass = 0, fail = 0;
const CODE = 'TRIP-TIMING';
const ok = (l, c, x) => { if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); } else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } };
(async () => {
  try {
    const uid = H.user('qa-office', 'operations');
    const ck = H.sess(uid);
    const D = require('../db');
    H.ins('trucks', { code: 'TR-TT1', head_plate: 'ق ل ت ٧٧٧', type: 'ستارة', status: 'نشط', approval: 'معتمد' });
    H.ins('operations', { code: 'OP-TT1', truck: 'TR-TT1', status: 'تم التحميل', approval: 'معتمد', start_date: '2026-12-20', c_cur: 'EGP', c_rate: 1000, tons: 10 });
    // المرحلة اللي قبل ١٠ (العهدة ٩) مسجلة — الفيكستشر بيبدأ منها
    const cols = D.db.prepare('PRAGMA table_info(op_stage_events)').all().map((c) => c.name);
    const mk = (st) => ({ op: 'OP-TT1', stage: st, at: new Date().toISOString(), event_at: new Date().toISOString(), recorded_at: new Date().toISOString(), by: 'qa-office', user: 'qa-office', role: 'operations' });
    for (const st of [8, 9]) { const row = mk(st);
    const keys = Object.keys(row).filter((k) => cols.includes(k));
    D.db.prepare('INSERT INTO op_stage_events (' + keys.join(',') + ') VALUES (' + keys.map(() => '?').join(',') + ')').run(...keys.map((k) => row[k])); }
    const r = await H.call('POST', '/api/op-stages', { cookie: ck, body: { code: 'OP-TT1', stage: 10 } });
    let b = (r && (r.body || r.json)) || {};
    if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
    ok('المكتب سجّل مرحلة ١٠ (مش ٤٠٠ «مرحلة غير صالحة»)', r && r.status === 200, { status: r && r.status, body: String(JSON.stringify(b)).slice(0, 160) });
    const op = D.db.prepare("SELECT status FROM operations WHERE code='OP-TT1'").get() || {};
    ok('وحالة النقلة بقت «في الطريق»', op.status === 'في الطريق', op.status);
    const ev = D.db.prepare("SELECT COUNT(*) n FROM op_stage_events WHERE op='OP-TT1' AND stage=10").get() || {};
    ok('والمرحلة اتسجلت في سجل المراحل', +ev.n === 1, ev.n);
  } catch (e) { ok('السيناريو كامل بيشتغل', false, (e && e.message) || String(e)); }
  console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
  process.exit(fail ? 1 : 0);
})();
