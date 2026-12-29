'use strict';
// test/LOAD-CONSOLIDATION.test.js — بريف ١٥ · تجميع الحمولات (٣٠ ديسمبر ٢٠٢٦)
//   من غير قاعدة بيانات ومن غير شبكة: قاعدة البيانات بتتمرر كـstub، وحد العربية بيتحقن.
//   node test/LOAD-CONSOLIDATION.test.js
const C = require('../consolidate');

let pass = 0, fail = 0;
const ok = (cond, name, extra) => { if (cond) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name + (extra !== undefined ? ' — ' + JSON.stringify(extra) : '')); } };
const eq = (a, b, name) => ok(a === b, name, a);

// ---- stub قاعدة بيانات بسيط ----
function fakeDb() {
  const t = { load_groups: [], load_group_members: [] };
  let seq = 0;
  return {
    _t: t,
    exec() { return true; },
    prepare(sql) {
      const s = sql.replace(/\s+/g, ' ').trim();
      return {
        run(...a) {
          if (/^INSERT INTO load_groups/i.test(s)) { seq += 1; t.load_groups.push({ id: seq, line_from: a[0], line_to: a[1], group_date: a[2], tons: a[3], freight_total: a[4], truck: a[5], status: a[6], proposed_by: a[7], proposed_at: a[8], note: a[9], approved_by: null, approved_at: null, converted_at: null, trip_code: null }); return { lastInsertRowid: seq }; }
          if (/^INSERT INTO load_group_members/i.test(s)) { t.load_group_members.push({ group_id: a[0], offer: a[1], tons: a[2], share: a[3], notified_at: null }); return { lastInsertRowid: t.load_group_members.length }; }
          if (/^UPDATE load_group_members SET notified_at/i.test(s)) { t.load_group_members.filter((x) => x.group_id === Number(a[1])).forEach((x) => { x.notified_at = a[0]; }); return { changes: 1 }; }
          if (/^UPDATE load_groups SET status=/i.test(s)) { const r = t.load_groups.find((x) => x.id === Number(a[3])); if (r) { r.status = a[0]; r.approved_by = a[1]; r.approved_at = a[2]; } return { changes: 1 }; }
          if (/^UPDATE load_groups SET converted_at=/i.test(s)) { const r = t.load_groups.find((x) => x.id === Number(a[2])); if (r) { r.converted_at = a[0]; r.trip_code = a[1]; } return { changes: 1 }; }
          return { changes: 0 };
        },
        get(...a) { if (/SELECT count\(\*\) c FROM load_group_members/i.test(s)) return { c: t.load_group_members.filter((x) => x.group_id === Number(a[0]) && !x.notified_at).length }; return t.load_groups.find((x) => x.id === Number(a[0])) || undefined; },
        all(...a) { return t.load_group_members.filter((x) => x.group_id === Number(a[0])); }
      };
    }
  };
}

const D = '2026-12-30';
const off = (code, tons, from, to, date, price) => ({ code, tons, from_place: from, to_place: to, date, price });
const OFFERS = [
  off('OF-1', 10, 'القاهرة', 'الإسكندرية', '2026-12-30', 3000),
  off('OF-2', 8, 'القاهرة', 'الإسكندرية', '2026-12-30', 2400),
  off('OF-3', 6, 'القاهرة', 'الإسكندرية', '2026-12-31', 1800),
  off('OF-4', 5, 'القاهرة', 'الإسكندرية', '2026-12-29', 1500),
  off('OF-5', 4, 'القاهرة', 'الإسكندرية', '2026-12-30', 1300),
  off('OF-T', 9, 'طنطا', 'القاهرة', '2026-12-30', 2000),
  off('OF-FAR', 7, 'القاهرة', 'الإسكندرية', '2027-01-10', 2100)
];
const TRUCKS = [{ code: 'TR-1', payload_tons: 18 }, { code: 'TR-2', payload_tons: 18 }];

// ١) نفس الخط شرط: طنطا بره
{
  const g = C.candidates({ date: D, offers: OFFERS, trucks: TRUCKS });
  const codes = g.flatMap((x) => x.offer_codes);
  ok(!codes.includes('OF-T'), '١) طنطا (خط تاني) مش داخل أي مجموعة', codes);
  ok(!codes.includes('OF-FAR'), '٢) الطلب البعيد (١١ يوم) بره نافذة اليومين', codes);
  ok(codes.includes('OF-1') && codes.includes('OF-2'), '٣) طلبات نفس الخط والنافذة اتجمعت', codes);
  ok(g.every((x) => x.line.from === 'القاهرة' && x.line.to === 'الإسكندرية'), '٤) كل مجموعة على خط واحد بالحرف');
}
// ٢) حد العربية: مفيش مجموعة فوق ١٨ طن
{
  const g = C.candidates({ date: D, offers: OFFERS, trucks: TRUCKS });
  ok(g.length > 0 && g.every((x) => x.tons <= x.limit_tons), '٥) مفيش مجموعة فوق حد العربية', g.map((x) => [x.tons, x.limit_tons]));
}
// ٣) نافذة الأيام من الإعدادات
{
  const g0 = C.candidates({ date: D, settings: { consolidate_window_days: 0 }, offers: OFFERS, trucks: TRUCKS });
  const c0 = g0.flatMap((x) => x.offer_codes);
  ok(!c0.includes('OF-3'), '٦) نافذة ٠ يوم: طلب بكرة مش داخل', c0);
  const two = [off('A', 5, 'القاهرة', 'الإسكندرية', '2026-12-30', 1000), off('B', 5, 'القاهرة', 'الإسكندرية', '2027-01-10', 1000)];
  eq(C.candidates({ date: D, settings: { consolidate_window_days: 2 }, offers: two, trucks: TRUCKS }).length, 0, '٧) نافذة يومين: الطلب البعيد بره فمفيش مجموعة');
  const g20 = C.candidates({ date: D, settings: { consolidate_window_days: 20 }, offers: two, trucks: TRUCKS });
  ok(g20.length === 1 && g20[0].offer_codes.length === 2, '٧ب) نافذة ٢٠ يوم: الطلب البعيد دخل المجموعة', g20.map(x => x.offer_codes));
}
// ٤) مفيش طلبات أو مفيش عربيات = صفر مجموعات
{
  eq(C.candidates({ date: D, offers: [], trucks: TRUCKS }).length, 0, '٨) مفيش طلبات = صفر مجموعات');
  eq(C.candidates({ date: D, offers: OFFERS, trucks: [] }).length, 0, '٩) مفيش عربيات = صفر مجموعات');
  eq(C.candidates({ date: D, offers: OFFERS, trucks: [{ code: 'TR-X', payload_tons: 0 }] }).length, 0, '١٠) عربية بحد مجهول = مش داخلة التجميع');
}
// ٥) الأنصبة: المجموع = النولون بالقرش، وفرق التقريب على أكبر عميل
{
  const s = C.shares({ members: [{ code: 'A', tons: 3 }, { code: 'B', tons: 3 }, { code: 'C', tons: 4 }] }, 10000);
  eq(s.reduce((a, x) => a + x.share, 0), 10000, '١١) مجموع الأنصبة = ١٠٬٠٠٠ بالظبط');
  const big = s.find((x) => x.code === 'C');
  ok(big && big.share >= 4000, '١٢) فرق التقريب على أكبر عميل', s);
  const s3 = C.shares({ members: [{ code: 'A', tons: 1 }, { code: 'B', tons: 1 }, { code: 'C', tons: 1 }] }, 10000);
  eq(s3.reduce((a, x) => a + x.share, 0), 10000, '١٣) ١٠٬٠٠٠ على ٣ متساويين = ١٠٬٠٠٠ بالقرش');
  eq(C.shares({ members: [] }, 10000).length, 0, '١٤) مفيش أعضاء = مفيش أنصبة');
}
// ٦) الحفظ والاعتماد: مقترح → معتمد → تحويل
{
  const db = fakeDb();
  const g = C.candidates({ date: D, offers: OFFERS, trucks: TRUCKS })[0];
  const memberTons = {};
  for (const o of OFFERS) memberTons[o.code] = o.tons;
  const p = C.propose(Object.assign({}, g, { member_tons: memberTons }), { username: 'ops1' }, { db, now: '2026-12-30T10:00:00Z' });
  eq(p.status, 'مقترح', '١٥) الاقتراح بيتحفظ بحالة «مقترح»');
  eq(db._t.load_group_members.filter((m) => m.group_id === p.id).length, p.offer_codes.length, '١٦) كل طلب في المجموعة ليه صف بأنصبه');
  const sumShares = db._t.load_group_members.filter((m) => m.group_id === p.id).reduce((a, m) => a + m.share, 0);
  eq(sumShares, g.freight_total, '١٧) أنصبة المجموعة = نولونها بالقرش');
  let threw = null;
  try { C.toTrip(p.id, { username: 'ops1' }, { db }); } catch (e) { threw = e; }
  ok(!!threw && threw.status === 409, '١٨) مفيش تحويل لنقلة قبل الاعتماد (٤٠٩)', threw && threw.message);
  const a = C.approve(p.id, { username: 'mgr1' }, { db, now: '2026-12-30T11:00:00Z', clients: ['CD-1'], notify: () => {} });
  eq(a.status, 'معتمد', '١٩) الاعتماد بيخليها «معتمد»');
  eq(a.approved_by, 'mgr1', '٢٠) مين اعتمد مسجل بالاسم');
  const t = C.toTrip(p.id, { username: 'ops1' }, { db, trip_code: 'OP-CONS-1' });
  eq(t.trip_code, 'OP-CONS-1', '٢١) بعد الاعتماد بس بتتحول لنقلة واحدة');
  ok(t.members.length === p.offer_codes.length, '٢٢) التحويل شايل كل الأعضاء بأنصبتهم', t.members.length);
  let threw2 = null;
  try { C.propose({ offer_codes: ['OF-1'], freight_total: 100 }, { username: 'x' }, { db }); } catch (e) { threw2 = e; }
  ok(!!threw2 && threw2.status === 400, '٢٣) طلب واحد مش مجموعة (٤٠٠)', threw2 && threw2.message);
}
// ٧) مفيش رقم حمولة في الملف: الحد بييجي من axleload/بيانات العربية
{
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'consolidate.js'), 'utf8');
  ok(/require\('\.\/axleload'\)/.test(src), '٢٤) الحد بييجي من axleload', 'consolidate.js');
  ok(!/\b(18|30|40)\s*\)?\s*;?\s*\/\/\s*حد/.test(src), '٢٥) مفيش رقم حمولة مكتوب في الملف');
  eq(C.defaultLimitOf({ code: 'X', payload_tons: 25 }), 25, '٢٦) الحد من بيانات العربية لما axleload مش لاقي تكوين');
  eq(C.defaultLimitOf(null), 0, '٢٧) عربية مش موجودة = صفر (مش تخمين)');
}


// ٨) إبلاغ العميل شرط: approve بيبلّغ ويسجل notified_at، وto-trip مرفوض قبل الإبلاغ
{
  const db = fakeDb();
  const g = C.candidates({ date: D, offers: OFFERS, trucks: TRUCKS })[0];
  const memberTons = {}; for (const o of OFFERS) memberTons[o.code] = o.tons;
  const p = C.propose(Object.assign({}, g, { member_tons: memberTons }), { username: 'ops1' }, { db });
  const seen = [];
  const a = C.approve(p.id, { username: 'mgr1' }, { db, clients: ['CD-1', 'CD-2'], notify: (n) => seen.push(n) });
  eq(a.notified, 2, '٢٨) الاعتماد بيبلّغ كل عميل في المجموعة');
  ok(seen.length === 2 && seen[0].kind === 'load_consolidation' && seen[0].client === 'CD-1', '٢٩) رسالة الإبلاغ بالنوع والعميل', seen[0]);
  ok(db._t.load_group_members.filter((m) => m.group_id === p.id && m.notified_at).length === p.offer_codes.length, '٣٠) وقت الإبلاغ اتسجل لكل عضو');
  const tt = C.toTrip(p.id, { username: 'ops1' }, { db, trip_code: 'OP-CONS-9' });
  eq(tt.trip_code, 'OP-CONS-9', '٣١) بعد الإبلاغ الكامل التحويل بيمشي');
  const db2 = fakeDb();
  const g2 = C.candidates({ date: D, offers: OFFERS, trucks: TRUCKS })[0];
  const p2 = C.propose(Object.assign({}, g2, { member_tons: memberTons }), { username: 'ops1' }, { db: db2 });
  C.approve(p2.id, { username: 'mgr1' }, { db: db2 });   // اعتماد من غير إبلاغ (مفيش clients ولا notify)
  let threw = null;
  try { C.toTrip(p2.id, { username: 'ops1' }, { db: db2 }); } catch (e) { threw = e; }
  ok(!!threw && threw.status === 409, '٣٢) عضو مش متبلّغ = التحويل مرفوض (٤٠٩)', threw && threw.message);
  ok(Array.isArray(C.approve(p2.id, { username: 'mgr1' }, { db: db2 }).warnings), '٣٣) الاعتماد بيرجع warnings لما الإبلاغ يفشل');
  eq(C.notifyClients({ clients: [] }, { notify: () => { throw new Error('ماكانش المفروض'); } }).notified, 0, '٣٤) مجموعة من غير عملاء = مفيش إبلاغ');
}

// ٨) إبلاغ العميل عند التجميع (شرط البند)
{
  const db = fakeDb();
  const g = C.candidates({ date: D, offers: OFFERS, trucks: TRUCKS })[0];
  const memberTons = {}; for (const o of OFFERS) memberTons[o.code] = o.tons;
  const p = C.propose(Object.assign({}, g, { member_tons: memberTons }), { username: 'ops1' }, { db });
  const seen = [];
  const a = C.approve(p.id, { username: 'mgr1' }, { db, clients: ['CD-1', 'CD-2'], notify: (n) => seen.push(n) });
  eq(a.notified, 2, '٢٨) الاعتماد بيبلّغ كل عميل في المجموعة');
  ok(seen.length === 2 && seen[0].kind === 'load_consolidation' && seen[0].client === 'CD-1', '٢٩) رسالة الإبلاغ للعميل بالنوع والعميل', seen[0]);
  ok(Array.isArray(seen[0].offers) && seen[0].offers.length === p.offer_codes.length, '٣٠) الإبلاغ شايل طلبات العميل في المجموعة');
  const n0 = C.notifyClients({ clients: [] }, { notify: () => { throw new Error('ماكانش المفروض'); } });
  eq(n0.notified, 0, '٣١) مجموعة من غير عملاء = مفيش إبلاغ');
}
console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
