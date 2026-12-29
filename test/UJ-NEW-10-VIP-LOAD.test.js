'use strict';
// test/UJ-NEW-10-VIP-LOAD.test.js — «شغل تحت مظلة ديزل — خدمة VIP» (٣٠ ديسمبر ٢٠٢٦)
//   من غير شبكة: قاعدة البيانات stub، والإشعارات بتتسجل في مصفوفة.
//   node test/UJ-NEW-10-VIP-LOAD.test.js
const V = require('../viploads');

let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const eq = (a, b, n) => ok(a === b, n, a);

function fakeDb() {
  const t = { vip_loads: [], vip_bids: [] };
  let seq = 0;
  return {
    _t: t,
    exec() { return true; },
    prepare(sql) {
      const s = sql.replace(/\s+/g, ' ').trim();
      return {
        run(...a) {
          if (/^INSERT INTO vip_loads/i.test(s)) { t.vip_loads.push({ code: a[0], service_tier: a[1], payout_days: a[2], umbrella: a[3], client: a[4], from_place: a[5], to_place: a[6], tons: a[7], window_from: a[8], window_to: a[9], client_price: a[10], status: a[11], note: a[12], created_at: a[13], created_by: a[14], awarded_bid: null }); return { changes: 1 }; }
          if (/^INSERT INTO vip_bids/i.test(s)) { seq += 1; t.vip_bids.push({ id: seq, load: a[0], bidder_party: a[1], bidder_kind: a[2], carrier_price: a[3], payout_days: a[4], truck: a[5], note: a[6], status: a[7], at: a[8], by: a[9], reject_reason: null }); return { lastInsertRowid: seq }; }
          if (/^UPDATE vip_bids SET status=\?, at=\? WHERE id=\?/i.test(s)) { const b = t.vip_bids.find((x) => x.id === Number(a[2])); if (b) { b.status = a[0]; b.at = a[1]; } return { changes: 1 }; }
          if (/^UPDATE vip_bids SET status=\?, reject_reason=\? WHERE id=\?/i.test(s)) { const b = t.vip_bids.find((x) => x.id === Number(a[2])); if (b) { b.status = a[0]; b.reject_reason = a[1]; } return { changes: 1 }; }
          if (/^UPDATE vip_loads SET status=\?/i.test(s)) { const l = t.vip_loads.find((x) => x.code === a[5]); if (l) { l.status = a[0]; l.awarded_bid = a[1]; l.awarded_at = a[2]; l.awarded_by = a[3]; l.payout_days = a[4]; } return { changes: 1 }; }
          return { changes: 0 };
        },
        get(...a) { if (/FROM vip_loads WHERE code=\?/i.test(s)) return t.vip_loads.find((x) => x.code === a[0]) || undefined; return undefined; },
        all(...a) {
          if (/FROM vip_bids WHERE load=\? AND status=\?/i.test(s)) return t.vip_bids.filter((b) => b.load === a[0] && b.status === a[1]);
          if (/FROM vip_bids WHERE load=\?/i.test(s)) return t.vip_bids.filter((b) => b.load === a[0]);
          if (/FROM vip_loads/i.test(s)) return t.vip_loads.slice();
          return [];
        }
      };
    }
  };
}
const LOAD = { code: 'VL-1', service_tier: 'VIP', umbrella: true, client: 'CD-9', from_place: 'القاهرة', to_place: 'أسوان', tons: 25, payout_days: 30, client_price: 50000, window_from: '2027-01-02', window_to: '2027-01-03' };
const dep = (db, extra) => Object.assign({ db, now: '2026-12-30T10:00:00Z' }, extra || {});

// ١) إنشاء حمل VIP
{
  const db = fakeDb();
  const l = V.create(LOAD, { username: 'ops1' }, dep(db));
  eq(l.service_tier, 'VIP', '١) الحمل اتسجل بفئة VIP');
  eq(l.status, 'بيستقبل عروض', '٢) الحمل منشور وبيستقبل عروض');
  eq(l.umbrella, 1, '٣) المظلة مفعّلة افتراضيًا');
  let threw = null;
  try { V.create({ client: 'CD-9', from_place: 'أ', to_place: 'ب', service_tier: 'بلاتيني' }, { username: 'x' }, dep(db)); } catch (e) { threw = e; }
  ok(!!threw && threw.status === 400, '٤) فئة خدمة غير معروفة = ٤٠٠');
}
// ٢) المنفذ بيشوف المنشور بس، وبلا سعر العميل
{
  const db = fakeDb();
  V.create(LOAD, { username: 'ops1' }, dep(db));
  V.create({ code: 'VL-2', client: 'CD-9', from_place: 'أ', to_place: 'ب' }, { username: 'ops1' }, dep(db));
  db._t.vip_loads[1].status = 'منفذ';
  const list = V.listForBidder(db._t.vip_loads);
  eq(list.length, 1, '٥) المنفذ بيشوف الحمل المنشور بس');
  ok(list[0] && !('client_price' in list[0]), '٦) سعر العميل مش ظاهر للمنفذ', Object.keys(list[0] || {}));
  eq(list[0].vip, true, '٧) علامة VIP ظاهرة على الحمل');
}
// ٣) العروض والإسناد
{
  const db = fakeDb(); const notes = [];
  V.create(LOAD, { username: 'ops1' }, dep(db));
  const b1 = V.bid('VL-1', { bidder_party: 'AG-1', bidder_kind: 'وكيل', carrier_price: 42000, truck: 'TR-1' }, { username: 'ag1' }, dep(db));
  const b2 = V.bid('VL-1', { bidder_party: 'CO-2', bidder_kind: 'شركة نقل', carrier_price: 44000, payout_days: 45 }, { username: 'co2' }, dep(db));
  eq(V.bidsOf('VL-1', dep(db)).length, 2, '٨) العرضين اتسجلوا');
  let threw = null;
  try { V.bid('VL-1', { bidder_party: 'X', bidder_kind: 'سمسار', carrier_price: 1000 }, { username: 'x' }, dep(db)); } catch (e) { threw = e; }
  ok(!!threw && threw.status === 400, '٩) نوع مقدم عرض غير معروف = ٤٠٠');
  const a = V.award('VL-1', b1.id, { username: 'ops1', role: 'operations' }, dep(db, { notify: (n) => notes.push(n) }));
  eq(a.status, 'مسند', '١٠) الحمل اتسند');
  eq(a.rejected, 1, '١١) العرض التاني اترفض تلقائيًا');
  const rej = db._t.vip_bids.find((x) => x.id === b2.id);
  ok(rej.status === 'مرفوض' && /اتقبل عرض تاني/.test(rej.reject_reason || ''), '١٢) الرفض التلقائي بسبب مكتوب', rej);
  eq(a.margin, 8000, '١٣) هامش ديزل = ٥٠٬٠٠٠ − ٤٢٬٠٠٠');
  eq(a.ledger_posted, false, '١٤) مفيش قيد دفتر تلقائي');
  const cl = notes.find((n) => n.to === 'client'), bd = notes.find((n) => n.to === 'bidder');
  ok(cl && /مظلة ديزل/.test(cl.title) && cl.tag === 'vipload:VL-1:awarded', '١٥) إشعار العميل بالمظلة والتاج', cl && cl.tag);
  ok(bd && /اتقبل عرضك/.test(bd.title) && /30|45/.test(bd.body), '١٦) إشعار المنفذ بموعد الصرف', bd && bd.body);
  eq(a.payout_days, 30, '١٧) موعد الصرف متسجل على الحمل');
}
// ٤) العميل بيشوف عرضه المقبول بس
{
  const db = fakeDb();
  V.create(LOAD, { username: 'ops1' }, dep(db));
  const b1 = V.bid('VL-1', { bidder_party: 'AG-1', bidder_kind: 'وكيل', carrier_price: 42000 }, { username: 'ag1' }, dep(db));
  V.bid('VL-1', { bidder_party: 'CO-2', bidder_kind: 'شركة نقل', carrier_price: 44000 }, { username: 'co2' }, dep(db));
  V.award('VL-1', b1.id, { username: 'ops1', role: 'operations' }, dep(db));
  const seen = V.bidsForClient('VL-1', 'CD-9', dep(db));
  ok(seen.length === 1 && seen[0].status === 'مقبول', '١٨) العميل بيشوف العرض المقبول بس', seen.length);
  eq(seen[0].carrier_price, 42000, '١٩) سعر المنفذ ظاهر للعميل في عرضه المقبول');
}
// ٥) الإسناد من العميل محتاج سماح الإدارة + الحمل المسند مايستقبلش عروض
{
  const db = fakeDb();
  V.create(LOAD, { username: 'ops1' }, dep(db));
  const b1 = V.bid('VL-1', { bidder_party: 'AG-1', bidder_kind: 'وكيل', carrier_price: 42000 }, { username: 'ag1' }, dep(db));
  let threw = null;
  try { V.award('VL-1', b1.id, { username: 'cl1', role: 'client' }, dep(db)); } catch (e) { threw = e; }
  ok(!!threw && threw.status === 403, '٢٠) العميل مايسندش من غير سماح الإدارة (٤٠٣)');
  const a = V.award('VL-1', b1.id, { username: 'cl1', role: 'client' }, dep(db, { clientMayAward: true }));
  eq(a.status, 'مسند', '٢١) بسماح الإدارة العميل بيسند');
  let threw2 = null;
  try { V.bid('VL-1', { bidder_party: 'AG-3', bidder_kind: 'وكيل', carrier_price: 40000 }, { username: 'ag3' }, dep(db)); } catch (e) { threw2 = e; }
  ok(!!threw2 && threw2.status === 409, '٢٢) حمل مسند مايستقبلش عروض جديدة (٤٠٩)');
}

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
