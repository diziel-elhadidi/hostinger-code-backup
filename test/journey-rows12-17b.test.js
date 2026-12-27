'use strict';
// TEST-FIXTURE-FILTER-OFF-1227 (قرار محمد ٢٧ ديسمبر، عبر main): التيست بيعمل صفوف is_test كفيكستشر،
// والفلتر شغال افتراضيًا زي برود — فلازم يتقفل جوه الملف ده بس عشان يقدر يقرا اللي عمله.
// الران كله بيفضل بفلتر شغال (run-all.js زي الأصل) — الإطفاء محلي على مستوى الملف.
process.env.FORCE_TEST_FILTER = '0';
// ============================================================================
// الرحلة التجريبية — دفعة ب (تكملة): صفوف ١٢ · ١٣ · ١٤ · ١٧ على المسار
//   المقيس هنا: حدود البيانات (مين يشوف نقلة مين) + أفعال الأدوار المقفولة.
//   node test/journey-rows12-17b.test.js
// ============================================================================
const D = require('../db');
const K = require('../compute');
const IT = require('../itperms');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } };

const made = { parties: [], trucks: [], ops: [] };
function mkParty(type, name, phone) {
  const PT = D.insert('parties', { name, type, phone, approval: 'معتمد' }, 'qa-b');
  const code = typeof PT === 'string' ? PT : PT.code;
  D.db.prepare("UPDATE parties SET status='نشط', is_test=1 WHERE code=?").run(code);
  made.parties.push(code); return code;
}
function mkTruck(ownerCode) {
  const c = D.insert('trucks', { plate: 'QAJ-O' + Math.floor(Math.random() * 9000 + 1000), type: 'قلاب', status: 'متاحة', owner1: ownerCode }, 'qa-b');
  const code = typeof c === 'string' ? c : c.code;
  D.db.prepare('UPDATE trucks SET is_test=1, owner1=? WHERE code=?').run(ownerCode, code);
  made.trucks.push(code); return code;
}
function mkOp(client, truck, supplier) {
  const c = D.insert('operations', { client, truck, supplier: supplier || null, from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'رمل', status: 'جاري' }, 'qa-b');
  const code = typeof c === 'string' ? c : c.code;
  D.db.prepare('UPDATE operations SET is_test=1 WHERE code=?').run(code);
  made.ops.push(code); return code;
}

try {
  const client = mkParty('عميل مباشر', 'QAJ عميل ب', '01000004001');
  const ownerA = mkParty('مالك فرد', 'QAJ مالك أ', '01000004002');
  const ownerB = mkParty('مالك فرد', 'QAJ مالك ب', '01000004003');
  const suppA = mkParty('مورد', 'QAJ مورد أ', '01000004004');
  const suppB = mkParty('مورد', 'QAJ مورد ب', '01000004005');
  const tr = mkTruck(ownerA);
  const op = mkOp(client, tr, suppA);

  const C = K.computeAll();
  const o = (C.R.operations || []).find((x) => String(x.code) === String(op));
  ok(!!o, 'التهيئة: النقلة ظاهرة في compute', String(op));

  // ---------- صف ١٢: المالك مايشوفش نقلة مش بتاعته ----------
  ok(!!o && String(o._o1) === String(ownerA), '١٢) النقلة متسجلة على مالكها الصح', String(o && o._o1));
  const feedA = (C.R.operations || []).filter((x) => String(x._o1) === String(ownerA) || String(x._o2) === String(ownerA));
  const feedB = (C.R.operations || []).filter((x) => String(x._o1) === String(ownerB) || String(x._o2) === String(ownerB));
  ok(feedA.some((x) => String(x.code) === String(op)), '١٢) المالك أ بيشوف نقلته', 'عدد=' + feedA.length);
  ok(!feedB.some((x) => String(x.code) === String(op)), '١٢) المالك ب ممنوع يشوف نقلة مالك تاني', 'عدد=' + feedB.length);

  // ---------- صف ١٤: المورد مايشوفش نقلة مش بتاعته ----------
  const cols14 = D.db.prepare('PRAGMA table_info(operations)').all().map((c) => c.name);
  const supCol = ['supplier', 'supplier_code', 'sub'].find((k) => cols14.includes(k));
  console.log('OBS ١٤ عمود المورد=' + supCol);
  if (supCol) { D.db.prepare('UPDATE operations SET ' + supCol + '=? WHERE code=?').run(suppA, op); }
  const C2 = supCol ? K.computeAll() : C;
  const o2 = (C2.R.operations || []).find((x) => String(x.code) === String(op));
  if (!supCol) { console.log('UNMEASURED ١٤) مفيش عمود مورد في operations — المورد بيتحدد من مكان تاني'); }
  else { ok(!!o2 && String(o2.supplier) === String(suppA), '١٤) النقلة متسجلة على المورد الصح', String(o2 && o2.supplier)); }
  const sFeedA = (C2.R.operations || []).filter((x) => String(x.supplier) === String(suppA));
  const sFeedB = (C2.R.operations || []).filter((x) => String(x.supplier) === String(suppB));
  if (supCol) {
    ok(sFeedA.some((x) => String(x.code) === String(op)), '١٤) المورد أ بيشوف نقلته', 'عدد=' + sFeedA.length);
    ok(!sFeedB.some((x) => String(x.code) === String(op)), '١٤) المورد ب ممنوع يشوف نقلة مورد تاني', 'عدد=' + sFeedB.length);
  }

  // ---------- صف ١٧: الأفعال المقفولة على المالك ----------
  console.log('OBS ١٧ OWNER_ONLY=' + JSON.stringify(IT.OWNER_ONLY));
  ok(Array.isArray(IT.OWNER_ONLY) && IT.OWNER_ONLY.length > 0, '١٧) فيه أفعال مقفولة على المالك بس', String((IT.OWNER_ONLY || []).length));
  let rejectedForStaff = null;
  try { rejectedForStaff = IT.need({ role: 'sales', owner: false }, (IT.OWNER_ONLY || [])[0]); } catch (e) { rejectedForStaff = 'THROW: ' + e.message; }
  console.log('OBS ١٧ need(staff,' + (IT.OWNER_ONLY || [])[0] + ') = ' + JSON.stringify(rejectedForStaff).slice(0, 120));
  const denied = rejectedForStaff === false || (typeof rejectedForStaff === 'string' && rejectedForStaff.startsWith('THROW'))
    || (typeof rejectedForStaff === 'string' && /للمالك فقط|مقفول/.test(rejectedForStaff));
  ok(denied, '١٧) الفعل المقفول مرفوض للموظف برسالة صريحة', JSON.stringify(rejectedForStaff).slice(0, 80));

} finally {
  for (const o of made.ops) { try { D.db.prepare('DELETE FROM operations WHERE code=?').run(o); } catch (e) {} }
  for (const t of made.trucks) { try { D.db.prepare('DELETE FROM trucks WHERE code=?').run(t); } catch (e) {} }
  for (const c of made.parties) { try { D.db.prepare('DELETE FROM parties WHERE code=?').run(c); } catch (e) {} }
}

console.log(fails ? '\nFAILED batch-b2 — ' + fails + '/' + checks : '\nOK batch-b2 — ' + checks + '/' + checks + ' فحص: حدود بيانات المالك والمورد + الفعل المقفول');
process.exit(fails ? 1 : 0);
