'use strict';
// ============================================================================
// TRIP-LAST-SEEN-AGE — كارت النقلة بيعرف عمر آخر موقع (متوقف بعد ١٥ دقيقة)
//   /api/operations كان بيرجّع النقلة من غير عمر آخر موقع من truck_positions.
//   الإصلاح: 3fcc72b6 · الأب: 3fcc72b6^
// ============================================================================
const H = require('./_evharness').boot('lastseen');
let pass = 0, fail = 0;
const CODE = 'TRIP-LAST-SEEN-AGE';
const ok = (l, c, x) => { if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); } else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } };
const rowsOf = (b) => { if (Array.isArray(b)) return b; const a = (b && (b.rows || b.operations || b.data)) || []; return Array.isArray(a) ? a : []; };
const getOp = async (ck) => {
  const r = await H.call('GET', '/api/operations', { cookie: ck });
  let b = (r && (r.body || r.json)) || {};
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
  return { status: r && r.status, row: rowsOf(b).find((x) => x && x.code === 'OP-LS1') || {}, n: rowsOf(b).length };
};
(async () => {
  try {
    const uid = H.user('qa-adm-ls', 'admin');
    const ck = H.sess(uid);
    const D = require('../db');
    H.ins('trucks', { code: 'TR-LS1', head_plate: 'ق ل س ٧٧٧', type: 'ستارة', status: 'نشط', approval: 'معتمد' });
    H.ins('operations', { code: 'OP-LS1', truck: 'TR-LS1', status: 'في الطريق', approval: 'معتمد', start_date: '2026-12-20', c_cur: 'EGP', c_rate: 1000, tons: 10 });
    // (أ) من غير أي نبضة موقع
    const a = await getOp(ck);
    ok('النقلة رجعت من المسار', a.row.code === 'OP-LS1', { status: a.status, n: a.n });
    ok('من غير نبضة: الحقول موجودة والموقع متوقف', a.row.last_seen_stale === true && 'last_seen_at' in a.row, { stale: a.row.last_seen_stale, at: a.row.last_seen_at });
    // (ب) نبضة موقع حالية
    D.db.prepare('INSERT INTO truck_positions (truck, ts, source, lat, lng) VALUES (?,?,?,?,?)').run('TR-LS1', Date.now() - 40 * 60000, 'radar', 30.1, 31.2);
    const b = await getOp(ck);
    ok('بنبضة قديمة ٤٠ دقيقة: الموقع متوقف', b.row.last_seen_stale === true, b.row.last_seen_stale);
    ok('والعمر ٤٠ دقيقة (مش null)', Math.abs(+b.row.last_seen_age_min - 40) <= 1, b.row.last_seen_age_min);
    D.db.prepare('UPDATE truck_positions SET ts=? WHERE truck=?').run(Date.now(), 'TR-LS1');
    const c = await getOp(ck);
    ok('بنبضة حالية: الموقع مش متوقف', c.row.last_seen_stale === false, c.row.last_seen_stale);
    ok('والعمر صفر دقيقة', +c.row.last_seen_age_min === 0, c.row.last_seen_age_min);
  } catch (e) { ok('السيناريو كامل بيشتغل', false, (e && e.message) || String(e)); }
  console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
  process.exit(fail ? 1 : 0);
})();
