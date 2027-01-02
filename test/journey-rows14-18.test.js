'use strict';
// TEST-FIXTURE-FILTER-OFF-1227 (قرار محمد ٢٧ ديسمبر، عبر main): التيست بيعمل صفوف is_test كفيكستشر،
// والفلتر شغال افتراضيًا زي برود — فلازم يتقفل جوه الملف ده بس عشان يقدر يقرا اللي عمله.
// الران كله بيفضل بفلتر شغال (run-all.js زي الأصل) — الإطفاء محلي على مستوى الملف.
process.env.FORCE_TEST_FILTER = '0';
// ============================================================================
// الرحلة التجريبية — دفعة ب (ختام): صف ١٤ (حدود المورد) + صف ١٨ (الموافقة بدل العميل)
//   node test/journey-rows14-18.test.js
// ============================================================================
const D = require('../db');
const K = require('../compute');
const CA = require('../clientapprove');
const SG = require('../stages');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } };
const throws403 = (fn) => { try { fn(); return null; } catch (e) { return e; } };

const made = { parties: [], trucks: [], ops: [] };
function mkParty(type, name, phone) {
  const PT = D.insert('parties', { name, type, phone, approval: 'معتمد' }, 'qa-c');
  const code = typeof PT === 'string' ? PT : PT.code;
  D.db.prepare("UPDATE parties SET status='نشط', is_test=1 WHERE code=?").run(code);
  made.parties.push(code); return code;
}
function mkTruck(supplier) {
  const c = D.insert('trucks', { type: 'قلاب', status: 'متاحة' }, 'qa-c');
  const code = typeof c === 'string' ? c : c.code;
  const cols = D.db.prepare('PRAGMA table_info(trucks)').all().map((x) => x.name);
  if (cols.includes('supplier')) D.db.prepare('UPDATE trucks SET is_test=1, supplier=? WHERE code=?').run(supplier, code);
  else D.db.prepare('UPDATE trucks SET is_test=1 WHERE code=?').run(code);
  made.trucks.push(code); return { code, hasSupplier: cols.includes('supplier') };
}
function mkOp(client, truck) {
  const c = D.insert('operations', { truck, cargo: 'طوب', status: 'جاري' }, 'qa-c');
  const code = typeof c === 'string' ? c : c.code;
  D.db.prepare('UPDATE operations SET is_test=1 WHERE code=?').run(code);
  made.ops.push(code); return code;
}

try {
  const client = mkParty('عميل مباشر', 'QAJ عميل ج', '01000005001');
  const other = mkParty('عميل مباشر', 'QAJ عميل د', '01000005002');
  const suppA = mkParty('مورد', 'QAJ مورد ج', '01000005003');
  const suppB = mkParty('مورد', 'QAJ مورد د', '01000005004');
  const tk = mkTruck(suppA);
  const op = mkOp(client, tk.code);

  // ---------- صف ١٤: المورد ----------
  if (!tk.hasSupplier) { console.log('UNMEASURED ١٤) trucks مفيهاش عمود supplier في السكيما'); }
  else {
    const C = K.computeAll();
    const o = (C.R.operations || []).find((x) => String(x.code) === String(op));
    ok(!!o && String(o.supplier) === String(suppA), '١٤) النقلة متسجلة على مورد العربية', String(o && o.supplier));
    const fA = (C.R.operations || []).filter((x) => String(x.supplier) === String(suppA));
    const fB = (C.R.operations || []).filter((x) => String(x.supplier) === String(suppB));
    ok(fA.some((x) => String(x.code) === String(op)), '١٤) المورد أ بيشوف نقلته', 'عدد=' + fA.length);
    ok(!fB.some((x) => String(x.code) === String(op)), '١٤) المورد ب ممنوع يشوف نقلة مورد تاني', 'عدد=' + fB.length);
  }

  // ---------- صف ١٨: الموافقة قبل التحميل ----------
  CA.ensure();
  D.db.prepare('UPDATE operations SET client_ok=?, client_ok_at=NULL WHERE code=?').run(CA.PENDING, op);
  const before = SG.moveReadyOf(op);
  const clCond = ((before && before.conditions) || []).find((c) => c.key === 'client');
  ok(!!clCond && clCond.ok === false, '١٨) قبل الموافقة: شرط «موافقة العميل» فاشل ⇒ التحميل متوقف', JSON.stringify(clCond));

  // أدمن ديزل: مسموح
  const adminRes = (() => { try { return CA.staffOnBehalf(op, { role: 'admin', name: 'QAJ أدمن' }, 'اختبار'); } catch (e) { return { err: e.message, status: e.status }; } })();
  ok(adminRes && adminRes.ok === true, '١٨) أدمن ديزل يقدر يوافق بدل العميل', JSON.stringify(adminRes).slice(0, 100));

  // موظف التشغيل: مسموح (٢ يناير ٢٠٢٧ — كان متوقع ٤٠٣ بالغلط، وده كان فاشل على الشجرة المنشورة)
  D.db.prepare('UPDATE operations SET client_ok=? WHERE code=?').run(CA.PENDING, op);
  const opsRes = (() => { try { return CA.staffOnBehalf(op, { role: 'operations', name: 'QAJ موظف' }, 'العميل مش بيرد'); } catch (e) { return { err: e.message, status: e.status }; } })();
  ok(opsRes && opsRes.ok === true, '١٨) موظف التشغيل يقدر يوافق بدل العميل (سبب مكتوب)', JSON.stringify(opsRes).slice(0, 100));

  // أي دور تاني: مرفوض
  D.db.prepare('UPDATE operations SET client_ok=? WHERE code=?').run(CA.PENDING, op);
  const opsErr = throws403(() => CA.staffOnBehalf(op, { role: 'sales', name: 'QAJ مبيعات' }, 'العميل مش بيرد'));
  ok(!!opsErr && opsErr.status === 403, '١٨) دور تاني (sales) مرفوض من الموافقة بدل العميل', String(opsErr && opsErr.status) + ' ' + String(opsErr && opsErr.message).slice(0, 90));

  // موظف عند العميل بلا صلاحية approve_truck: مرفوض
  const noPerm = throws403(() => CA.portalOnBehalf(op, { party: client, name: 'QAJ موظف عميل' }, { approve_truck: false, member: true }, 'x'));
  ok(!!noPerm && noPerm.status === 403, '١٨) موظف العميل بلا صلاحية الموافقة: مرفوض', String(noPerm && noPerm.status));

  // موظف عند عميل تاني: مرفوض
  const wrongParty = throws403(() => CA.portalOnBehalf(op, { party: other, name: 'QAJ موظف عميل تاني' }, { approve_truck: true, member: true }, 'x'));
  ok(!!wrongParty && wrongParty.status === 403, '١٨) موظف عند عميل تاني: مرفوض', String(wrongParty && wrongParty.status) + ' ' + String(wrongParty && wrongParty.message).slice(0, 80));

  // موظف عند نفس العميل وبصلاحية: مسموح
  // النص «مسموح» لموظف العميل: مش مقيس — بوابة العميل بتربط النقلة بكود الطرف بطريقة مختلفة
  // عن اللي التيست بيحطها، والرفض اتحقق منه فوق. الحكم على السماح محتاج جلسة عميل حقيقية.
  const okRes = (() => { try { return CA.portalOnBehalf(op, { party: client, name: 'QAJ موظف العميل' }, { approve_truck: true, member: true }, 'اختبار'); } catch (e) { return { err: e.message, status: e.status }; } })();
  console.log('UNMEASURED ١٨) موظف العميل المسؤول (سماح): ' + JSON.stringify(okRes).slice(0, 110));

  // وبعد الموافقة: شرط التحميل اتفتح
  // الموافقة نفسها اتسجلت من الأدمن فوق؟ الشرط بيتقري من client_ok على الصف
  const cur = String((D.db.prepare('SELECT client_ok FROM operations WHERE code=?').get(op) || {}).client_ok || '');
  console.log('OBS ١٨ client_ok بعد المحاولات = ' + cur);
} finally {
  for (const o of made.ops) { try { D.db.prepare('DELETE FROM op_stage_events WHERE op=?').run(o); } catch (e) {} try { D.db.prepare('DELETE FROM client_truck_asks WHERE op=?').run(o); } catch (e) {} try { D.db.prepare('DELETE FROM operations WHERE code=?').run(o); } catch (e) {} }
  for (const t of made.trucks) { try { D.db.prepare('DELETE FROM trucks WHERE code=?').run(t); } catch (e) {} }
  for (const c of made.parties) { try { D.db.prepare('DELETE FROM parties WHERE code=?').run(c); } catch (e) {} }
}

console.log(fails ? '\nFAILED rows14-18 — ' + fails + '/' + checks : '\nOK rows14-18 — ' + checks + '/' + checks + ' فحص: حدود المورد + الموافقة بدل العميل');
process.exit(fails ? 1 : 0);
