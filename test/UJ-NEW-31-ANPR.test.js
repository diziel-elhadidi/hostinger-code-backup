'use strict';
// test/UJ-NEW-31-ANPR.test.js — بريف ١٩ · قارئ لوحات عند البوابة (٣٠ ديسمبر ٢٠٢٦)
//   من غير كاميرا ومن غير شبكة: الجهاز بيتحاكى، والبصمة بتتحسب في التيست.
//   node test/UJ-NEW-31-ANPR.test.js
const crypto = require('crypto');
const A = require('../anpr');

let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const eq = (a, b, n) => ok(a === b, n, a);

const SECRET = 's3cret-gate-1';
function fakeDb(seed) {
  const t = { anpr_devices: [], anpr_events: [], trucks: (seed && seed.trucks) || [], operations: (seed && seed.operations) || [] };
  t.anpr_devices.push({ code: 'GATE-1', gate: 'بوابة ١', place: 'الإسكندرية', direction: 'in', secret_ref: 'anpr:GATE-1', active: 1, last_seen_at: null, disabled_at: null, hb_notified_at: null });
  t.anpr_devices.push({ code: 'GATE-OFF', gate: 'بوابة ٢', place: 'الإسكندرية', direction: 'in', secret_ref: 'anpr:GATE-OFF', active: 1, last_seen_at: null, disabled_at: '2026-12-29T00:00:00Z', hb_notified_at: null });
  let seq = 0;
  return {
    _t: t,
    exec() { return true; },
    prepare(sql) {
      const s = sql.replace(/\s+/g, ' ').trim();
      return {
        run(...a) {
          if (/^INSERT INTO anpr_events/i.test(s)) { seq += 1; t.anpr_events.push({ id: seq, device: a[0], at: a[1], plate_raw: a[2], plate_norm: a[3], truck: a[4], operation: a[5], direction: a[6], matched: a[7], review_state: a[8], note: a[9] }); return { lastInsertRowid: seq }; }
          if (/^UPDATE anpr_devices SET last_seen_at/i.test(s)) { const d = t.anpr_devices.find((x) => x.code === a[1]); if (d) d.last_seen_at = a[0]; return { changes: 1 }; }
          if (/^UPDATE anpr_devices SET hb_notified_at/i.test(s)) { const d = t.anpr_devices.find((x) => x.code === a[1]); if (d) d.hb_notified_at = a[0]; return { changes: 1 }; }
          if (/^UPDATE anpr_events SET review_state/i.test(s)) { const e = t.anpr_events.find((x) => x.id === Number(a[2])); if (e) { e.review_state = a[0]; e.note = (e.note || '') + a[1]; } return { changes: 1 }; }
          return { changes: 0 };
        },
        get(...a) {
          if (/FROM anpr_devices WHERE code=\?/i.test(s)) return t.anpr_devices.find((x) => x.code === a[0]) || undefined;
          if (/FROM trucks WHERE/i.test(s)) return t.trucks.find((x) => x.plate === a[0]) || undefined;
          if (/FROM operations WHERE truck=\?/i.test(s)) return t.operations.find((x) => x.truck === a[0]) || undefined;
          if (/FROM anpr_events WHERE device=\?/i.test(s)) { const rows = t.anpr_events.filter((x) => x.device === a[0] && x.plate_norm === a[1] && x.direction === a[2]); return rows[rows.length - 1] || undefined; }
          if (/FROM anpr_events WHERE id=\?/i.test(s)) return t.anpr_events.find((x) => x.id === Number(a[0])) || undefined;
          return undefined;
        },
        all() { if (/FROM trucks/i.test(s)) return t.trucks; return t.anpr_devices.filter((x) => x.active && !x.disabled_at); }
      };
    }
  };
}
const sign = (body) => crypto.createHmac('sha256', SECRET).update(body).digest('hex');
const NOW_MS = Date.parse('2026-12-30T10:00:00Z');
const dep = (db, extra) => Object.assign({ db, secret: () => SECRET, now: '2026-12-30T10:00:00Z', now_ms: NOW_MS }, extra || {});

// ١) تطبيع اللوحة
{
  eq(A.normalizePlate('أ ب ج ١٢٣'), 'ابج123', '١) أرقام عربية → لاتينية والحروف اتوحدت');
  eq(A.normalizePlate('س ى ة'), 'سيه', '٢) ى → ي و ة → ه');
  eq(A.normalizePlate('ABC-1234'), 'ABC1234', '٣) الشرطة والمسافات اتشالت والحروف كبيرة');
  eq(A.normalizePlate('  '), '', '٤) لوحة فاضية = نص فاضي');
}
// ٢) توقيع الجهاز
{
  const db = fakeDb();
  const body = '{"plate_raw":"ABC1234"}';
  eq(A.verifyDevice('GHOST', NOW_MS, 'x', body, dep(db)).reason, 'unknown_device', '٥) جهاز مش مسجل = unknown_device');
  eq(A.verifyDevice('GATE-OFF', NOW_MS, 'x', body, dep(db)).reason, 'disabled', '٦) جهاز معطّل = disabled');
  eq(A.verifyDevice('GATE-1', NOW_MS - 10 * 60000, sign(body), body, dep(db)).reason, 'skew', '٧) وقت أقدم من ٥ دقايق = skew');
  eq(A.verifyDevice('GATE-1', NOW_MS, 'deadbeef', body, dep(db)).reason, 'bad_sig', '٨) توقيع غلط = bad_sig');
  const good = A.verifyDevice('GATE-1', NOW_MS, sign(body), body, dep(db));
  ok(good.ok === true, '٩) توقيع صحيح = مقبول');
  eq(db._t.anpr_devices[0].last_seen_at, '2026-12-30T10:00:00.000Z', '١٠) آخر ظهور للجهاز اتسجل');
}
// ٣) قراءة مطابقة: عربية + نقلة جارية
{
  const db = fakeDb({ trucks: [{ code: 'TR-1', head_plate: 'أ ب ج ١٢٣٤', trailer_plate: null }], operations: [{ code: 'OP-77', truck: 'TR-1', status: 'في الطريق' }] });
  const r = A.ingest({ device: 'GATE-1', plate_raw: 'أ ب ج ١٢٣٤', direction: 'in' }, dep(db));
  ok(r.ok && r.matched === true, '١١) لوحة معروفة + نقلة جارية = متطابقة', r);
  eq(r.truck, 'TR-1', '١٢) العربية اتحددت');
  eq(r.operation, 'OP-77', '١٣) النقلة الجارية اتحددت');
  eq(r.review_state, 'متطابق', '١٤) الحالة متطابق');
}
// ٤) لوحة غريبة → طابور مراجعة (مفيش تخمين)
{
  const db = fakeDb({ trucks: [{ code: 'TR-1', head_plate: 'أ ب ج ١٢٣٤', trailer_plate: null }], operations: [{ code: 'OP-77', truck: 'TR-1', status: 'في الطريق' }] });
  const r = A.ingest({ device: 'GATE-1', plate_raw: 'XYZ-9999', direction: 'in' }, dep(db));
  ok(r.ok && r.matched === false, '١٥) لوحة غريبة = مش متطابقة');
  eq(r.review_state, 'محتاج مراجعة', '١٦) وراحت طابور المراجعة');
  eq(r.operation, null, '١٧) ومفيش ربط تلقائي بنقلة');
}
// ٥) التكرار: نفس اللوحة ونفس الاتجاه في أقل من ٦٠ ثانية = قراءة واحدة
{
  const db = fakeDb({ trucks: [{ code: 'TR-1', head_plate: 'أ ب ج ١٢٣٤', trailer_plate: null }], operations: [{ code: 'OP-77', truck: 'TR-1', status: 'في الطريق' }] });
  A.ingest({ device: 'GATE-1', plate_raw: 'ABC1234', direction: 'in' }, dep(db));
  const r2 = A.ingest({ device: 'GATE-1', plate_raw: 'ABC 1234', direction: 'in' }, dep(db, { now: '2026-12-30T10:00:30Z', now_ms: NOW_MS + 30000 }));
  ok(r2.deduped === true, '١٨) قراءة تانية في نفس الدقيقة = مكررة واتلغت', r2);
  eq(db._t.anpr_events.length, 1, '١٩) صف واحد بس اتسجل');
  const r3 = A.ingest({ device: 'GATE-1', plate_raw: 'ABC1234', direction: 'in' }, dep(db, { now: '2026-12-30T10:05:00Z', now_ms: NOW_MS + 300000 }));
  ok(!r3.deduped, '٢٠) بعد ٥ دقايق بتتسجل قراءة جديدة');
}
// ٦) المراجعة البشرية
{
  const db = fakeDb();
  const r = A.ingest({ device: 'GATE-1', plate_raw: 'XYZ9999', direction: 'in' }, dep(db));
  const ev = db._t.anpr_events[0];
  const rv = A.review(ev.id, 'تأكيد', { username: 'ops1' }, dep(db));
  eq(rv.review_state, 'مؤكد', '٢١) التأكيد البشري بيتسجل');
  eq(rv.by, 'ops1', '٢٢) مين راجع مسجل');
  let threw = null;
  try { A.review(ev.id, 'حاجة غريبة', { username: 'x' }, dep(db)); } catch (e) { threw = e; }
  ok(!!threw && threw.status === 400, '٢٣) إجراء غير معروف = ٤٠٠', threw && threw.message);
  let threw2 = null;
  try { A.review(999, 'تأكيد', { username: 'x' }, dep(db)); } catch (e) { threw2 = e; }
  ok(!!threw2 && threw2.status === 404, '٢٤) قراءة مش موجودة = ٤٠٤');
}
// ٧) النبض: جهاز مقطوع = إشعار واحد بس
{
  const db = fakeDb();
  db._t.anpr_devices[0].last_seen_at = '2026-12-29T00:00:00Z';
  let notes = 0;
  const first = A.heartbeat(dep(db, { notify: () => { notes++; } }));
  ok(first.length === 1 && first[0].device === 'GATE-1', '٢٥) الجهاز المقطوع اتلقط', first);
  eq(notes, 1, '٢٦) إشعار واحد للأوبس');
  const second = A.heartbeat(dep(db, { notify: () => { notes++; } }));
  eq(second.length, 0, '٢٧) مفيش إشعار تاني لنفس الجهاز');
  eq(notes, 1, '٢٨) العدد لسه واحد');
}
// ٨) مفيش استثناء من قراءة فاسدة
{
  const db = fakeDb();
  const r = A.ingest({ device: 'GATE-1', plate_raw: '', direction: 'in' }, dep(db));
  ok(r.ok === false && r.reason === 'no_plate', '٢٩) قراءة بلا لوحة = رفض مسجل مش استثناء', r);
}

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
