'use strict';
// ============================================================================
// test/fuel-owner-account.test.js — ٢٨ ديسمبر ٢٠٢٦
// قرار محمد (282245115): «السولار بند على المالك أو العربية».
//   node test/fuel-owner-account.test.js
// بيثبت الأربعة اللي main طلبها:
//   ١) مصروف سولار ديزل دفعته ⇒ سطر واحد في حساب العربية (car_entries)
//   ٢) مصروف سولار المالك دفعته (مفيش تعبئة مربوطة) ⇒ صفر سطور
//   ٣) نفس المصروف مرتين ⇒ سطر واحد (مفتاح فريد على expense_id)
//   ٤) إلغاء المصروف ⇒ السطر بيتلغي (مفيش سطر يتيم)
//   + تعديل المبلغ ⇒ السطر بيتعدّل · + كشف التكرار للصفوف القديمة (قراءة بس)
// ============================================================================
const fs = require('node:fs');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(String(g) === String(w), l, 'متوقع ' + w + ' · طلع ' + g);

const DIR = '/tmp/dz-fuel-owner';
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const CX = require('../carexpsync');

const ins = (t, o) => { const k = Object.keys(o); return D.db.prepare('INSERT INTO "' + t + '" (' + k.map((x) => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map((x) => o[x])); };
const rows = (code) => D.db.prepare('SELECT * FROM car_entries WHERE expense_id=?').all(code);

ins('trucks', { code: 'TR1', type: 'تريلا فرش (سطحة)' });
// مصروف سولار ديزل دفعته (له تعبئة في fuel_fills) + مصروف سولار المالك دفعه (مفيش تعبئة)
ins('expenses', { code: 'EX-CO', date: '2026-12-28', category: 'وقود', amount: 2500, truck: 'TR1', status: 'معتمد' });
ins('expenses', { code: 'EX-OWNER', date: '2026-12-28', category: 'وقود', amount: 1800, truck: 'TR1', status: 'معتمد' });
ins('fuel_fills', { code: 'FF-0001', date: '2026-12-28', truck: 'TR1', operation: 'OP-9', liters: 100, price: 25, total: 2500, expense_code: 'EX-CO' });
D.bump();

console.log('— ١) مصروف ديزل دفعته ⇒ سطر واحد —');
{
  const r = CX.sync('EX-CO');
  eq(r.action, 'created', 'اتعمل سطر جديد');
  const rs = rows('EX-CO');
  eq(rs.length, 1, 'سطر واحد بس');
  eq(rs[0].kind, 'expense', 'نوعه مصروف');
  eq(rs[0].category, 'وقود', 'تصنيفه وقود');
  eq(rs[0].amount, 2500, 'المبلغ ٢٬٥٠٠');
  eq(rs[0].truck, 'TR1', 'على العربية');
  eq(rs[0].void, 0, 'مش ملغي');
  ok(/وقود — نقلة OP-9/.test(String(rs[0].note)), 'الاسم واضح وفيه رقم النقلة', rs[0].note);
}

console.log('— ٢) مصروف المالك دفعه ⇒ صفر سطور —');
{
  const r = CX.sync('EX-OWNER');
  eq(r.action, 'none', 'مفيش سطر');
  eq(rows('EX-OWNER').length, 0, 'صفر سطور لحساب العربية');
}

console.log('— ٣) نفس المصروف مرتين ⇒ سطر واحد —');
{
  CX.sync('EX-CO'); CX.sync('EX-CO');
  eq(rows('EX-CO').length, 1, 'لسه سطر واحد بعد تشغيل المزامنة ٣ مرات');
  const all = D.db.prepare("SELECT COUNT(*) n FROM car_entries WHERE kind='expense'").get().n;
  eq(all, 1, 'مفيش سطر تاني في حساب العربية');
}

console.log('— ٤) تعديل المصروف ⇒ السطر يتعدّل —');
{
  D.db.prepare('UPDATE expenses SET amount=3000 WHERE code=?').run('EX-CO'); D.bump();
  const r = CX.sync('EX-CO');
  eq(r.action, 'updated', 'السطر اتعدّل');
  eq(rows('EX-CO')[0].amount, 3000, 'المبلغ بقى ٣٬٠٠٠');
  eq(rows('EX-CO').length, 1, 'لسه سطر واحد');
}

console.log('— ٥) إلغاء المصروف ⇒ السطر بيتلغي —');
{
  D.db.prepare("UPDATE expenses SET status='ملغي' WHERE code=?").run('EX-CO'); D.bump();
  const r = CX.sync('EX-CO');
  eq(r.action, 'voided', 'السطر اتلغي');
  eq(rows('EX-CO')[0].void, 1, 'السطر ملغي — مفيش سطر يتيم');
  // ولو رجع معتمد تاني، السطر يرجع
  D.db.prepare("UPDATE expenses SET status='معتمد' WHERE code=?").run('EX-CO'); D.bump();
  const back = CX.sync('EX-CO');
  eq(back.action, 'updated', 'رجع بعد ما المصروف رجع');
  eq(rows('EX-CO')[0].void, 0, 'السطر شغال تاني');
}

console.log('— ٥ب) التعبئة اتشالت ⇒ السطر بيتلغي —');
{
  ins('expenses', { code: 'EX-CO2', date: '2026-12-29', category: 'وقود', amount: 1200, truck: 'TR1', status: 'معتمد' });
  ins('fuel_fills', { code: 'FF-0002', date: '2026-12-29', truck: 'TR1', operation: 'OP-10', liters: 48, price: 25, total: 1200, expense_code: 'EX-CO2' });
  D.bump();
  eq(CX.sync('EX-CO2').action, 'created', 'سطر جديد للتعبئة التانية');
  eq(rows('EX-CO2').length, 1, 'سطر واحد');
  D.db.prepare('DELETE FROM fuel_fills WHERE code=?').run('FF-0002'); D.bump();
  const r = CX.sync('EX-CO2');
  eq(r.action, 'voided', 'بعد ما التعبئة اتشالت: السطر اتلغي');
  eq(rows('EX-CO2')[0].void, 1, 'مفيش خصم لسولار مش موجود');
}

console.log('— ٦) كشف التكرار (قراءة بس) —');
{
  // صف قديم اتدخل بإيد بنفس العربية والتاريخ والمبلغ — من غير expense_id
  ins('car_entries', { truck: 'TR1', kind: 'expense', category: 'وقود', amount: 3000, date: '2026-12-28', note: 'إدخال يدوي قديم', by_kind: 'owner', by_code: 'OWN-1', created_at: D.now(), void: 0 });
  const d = CX.dupes();
  ok(d.scanned >= 1, 'بيفحص الصفوف اليدوية', d.scanned);
  eq(d.duplicates, 1, 'لقى صف واحد متكرر');
  ok(/إدخال يدوي قديم/.test(String((d.rows[0] || {}).note || '')), 'بيسمّي الصف المتكرر', d.rows[0] && d.rows[0].note);
  const still = D.db.prepare("SELECT COUNT(*) n FROM car_entries WHERE expense_id IS NULL").get().n;
  eq(still, 1, 'مامسحش حاجة — كشف بس');
}

console.log(fails ? ('\nFAILED ' + fails) : '\nALL OK');
process.exit(fails ? 1 : 0);
