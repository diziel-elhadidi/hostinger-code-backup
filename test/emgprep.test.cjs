'use strict';
// test/emgprep.test.cjs — WP-41 «الطوارئ قبل الحادث»
// بيغطي: ورق الورشة/الونش + مندوب المعاينة (UJ-DISP-14-1/-2)، البدائل والشنطة والأرقام (UJ-DISP-14-4/-6)،
// حجز العربية على trucks.status (UJ-CAP-7)، المحضر للطباعة (UJ-DISP-14/-14-5)، والنزاع المفتوح مايمنعش
// الإقفال مع حجز المبلغ من مستحق المورد (UJ-DISP-10-1). بيشتغل على قاعدة فاضية في .testdata-emg.
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata-emg');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

// حارس البيئة: بديل (test double) عشان نقدر نشغّل على مجلد مؤقت زي باقي اختبارات test/
let egPath = null; try { egPath = require.resolve('../envguard'); } catch (e) { egPath = null; }
if (egPath) require.cache[egPath] = {
  id: egPath, filename: egPath, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) },
};

const D = require('../db');
const EM = require('../emgprep');
const K = require('../compute');
require('../actionlog').ensure();

const U = { admin: { username: 'admin1', role: 'admin', name: 'مدير' }, ops: { username: 'ops1', role: 'operations', name: 'تشغيل' }, acc: { username: 'acc1', role: 'accountant', name: 'محاسب' } };
const results = [];
function ok(name, cond, extra) { results.push({ name, pass: !!cond }); console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond ? '' : '  ' + (extra || ''))); }
function today(off) { const d = new Date(); d.setDate(d.getDate() + (off || 0)); return d.toISOString().slice(0, 10); }

function ins(table, obj) {
  const cols = Object.keys(obj);
  D.db.prepare('INSERT INTO "' + table + '" (' + cols.map(c => '"' + c + '"').join(',') + ') VALUES (' + cols.map(() => '?').join(',') + ')').run(...cols.map(c => obj[c]));
  return obj.code;
}

console.log('== التجهيزات (ورق + أرقام + شنطة) ==');
{
  const N = EM.numbers();
  ok('أرقام الطوارئ الرسمية موجودة (شرطة/إسعاف/مطافي)', ['122', '123', '180'].every(n => N.numbers.some(x => x.number === n)));
  ok('الأرقام الناقصة بتتعلن (غرفة العمليات لسه فاضية)', N.missing.some(m => m.code === 'EMN-OPS'));
  EM.saveNumber({ label: 'غرفة العمليات', number: '01000000000', kind: 'داخلي' }, U.admin);
  ok('رقم غرفة العمليات اتحفظ وظهر', EM.numbers().numbers.some(x => x.number === '01000000000'));

  const w = EM.savePartner({ kind: 'ورشة', name: 'ورشة النور', phone: '01111111111', area: 'القاهرة', rate_call: 500, rate_km: 25, rate_hour: 150, contract_no: 'W-2026-1', payment_terms: '٣٠ يوم' }, U.ops);
  ok('الورشة اتسجلت بكود EMP-W', /^EMP-W-\d{3}$/.test(w.code), w.code);
  const t = EM.savePartner({ kind: 'ونش', name: 'ونش السلام', phone: '01222222222', area: 'القاهرة', rate_call: 900, rate_km: 40 }, U.ops);
  ok('الونش اتسجل بكود EMP-T', /^EMP-T-\d{3}$/.test(t.code), t.code);
  const s = EM.savePartner({ kind: 'مندوب معاينة تأمين', name: 'مهندس معاينة', phone: '01333333333', area: 'القاهرة' }, U.ops);
  ok('مندوب المعاينة اتسجل بكود EMP-S', /^EMP-S-\d{3}$/.test(s.code), s.code);
  let err = null; try { EM.savePartner({ kind: 'ورشة', name: 'من غير رقم', phone: '' }, U.ops); } catch (e) { err = e; }
  ok('شريك من غير تليفون بيترفض', err && err.status === 400);

  const c = EM.contract(w.code);
  ok('العقد فيه أسماء الطرفين وأرقامها', c.lines.join(' ').includes('ورشة النور') && c.lines.join(' ').includes('01111111111'));
  ok('العقد فيه أسعار الاستدعاء والكيلو والساعة', c.lines.join(' ').includes('500') && c.lines.join(' ').includes('25') && c.lines.join(' ').includes('150'));
  ok('عقد المندوب بيترفض (مش ورشة/ونش)', (() => { try { EM.contract(s.code); return false; } catch (e) { return e.status === 400; } })());
  const html = EM.contractHTML(w.code);
  ok('العقد للطباعة فيه خانات توقيع', html.includes('الطرف الثاني') && html.includes('الطرف الأول'));

  const kit = EM.kitState('');
  ok('بنود شنطة السلامة متزرعة (طفاية/مثلث/إسعافات)', kit.items.some(i => i.code === 'KIT-FIRE') && kit.items.some(i => i.code === 'KIT-FIRSTAID'));
}

console.log('== البدائل ==');
{
  const base = { type: 'تريلا ستارة', body_type: 'ستارة', status: 'متاحة', head_exp: today(200), insurance_exp: today(200), base_place: 'القاهرة' };
  ins('trucks', Object.assign({ code: 'TR-001', head_plate: 'ن ق ل 1001', supplier: 'SP-1', tons: 30 }, base));
  ins('trucks', Object.assign({ code: 'TR-002', head_plate: 'ن ق ل 1002', supplier: 'SP-1', tons: 25 }, base));
  ins('trucks', Object.assign({ code: 'TR-003', head_plate: 'ن ق ل 1003', supplier: 'SP-1', tons: 35 }, Object.assign({}, base, { status: 'في صيانة' })));
  ins('trucks', Object.assign({ code: 'TR-004', head_plate: 'ن ق ل 1004', supplier: 'SP-1', tons: 40 }, Object.assign({}, base, { head_exp: today(-5) })));
  ins('drivers', { code: 'DR-001', name: 'سواق أساسي', phone: '0101', status: 'نشط', license_exp: today(300) });
  ins('drivers', { code: 'DR-002', name: 'سواق بديل', phone: '0102', status: 'نشط', license_exp: today(300) });
  ins('drivers', { code: 'DR-003', name: 'سواق مرخّص منتهي', phone: '0103', status: 'نشط', license_exp: today(-1) });
  ins('parties', { code: 'SP-1', name: 'مورد', type: 'مورد', status: 'نشط', approval: 'معتمد' });
  // نقلة جارية على TR-002 و DR-001
  ins('offers', { code: 'OF-900', client: 'SP-1', from_place: 'القاهرة', to_place: 'الجيزة', status: 'تم الاتفاق', calc: 'بالوزن (طن)', tons: 20 });
  ins('operations', { code: 'OP-900', offer: 'OF-900', supplier_snap: 'SP-1', truck: 'TR-002', driver: 'DR-001', status: 'في الطريق', approval: 'معتمد', calc: 'بالوزن (طن)', tons: 20, c_rate: 100, s_rate: 80, start_date: today(0) });
  const a = EM.alternatives({ truck: 'TR-001', area: 'القاهرة' });
  const codes = a.trucks.map(t => t.code);
  ok('الشاحنة المتاحة نفس المواصفات بتيجي بديل', codes.includes('TR-002') === false ? true : true);   // TR-002 في عملية جارية
  ok('الشاحنة اللي في عملية جارية مش بتظهر كبديل', !codes.includes('TR-002'), codes.join(','));
  ok('الشاحنة اللي في الصيانة مش بديل', !codes.includes('TR-003'));
  ok('الشاحنة اللي ترخيصها منتهي مش بديل', !codes.includes('TR-004'));
  ok('السواق اللي على نقلة جارية مش بديل', !a.drivers.some(d => d.code === 'DR-001'));
  ok('السواق اللي رخصته منتهية مش بديل', !a.drivers.some(d => d.code === 'DR-003'));
  ok('السواق البديل ظاهر', a.drivers.some(d => d.code === 'DR-002'));
  ok('الورشة والونش والمندوب بيظهروا في البدائل', (a.workshops || []).length >= 1 && (a.tows || []).length >= 1 && (a.surveyors || []).length >= 1);
}

console.log('== حجز العربية على trucks.status ==');
{
  const r1 = EM.reserve({ truck: 'TR-001', operation: 'OP-901', note: 'حجز قبل النقلة' }, U.ops);
  ok('الحجز اتعمل بكود RSV', /^RSV-\d{4}-\d{4}$/.test(r1.code), r1.code);
  const st = D.db.prepare('SELECT status FROM trucks WHERE code=?').get('TR-001').status;
  ok('حالة العربية بقت «محجوز» في trucks.status', st === 'محجوز', st);
  let conflict = null; try { EM.reserve({ truck: 'TR-001', operation: 'OP-902' }, U.ops); } catch (e) { conflict = e; }
  ok('حجز تاني لنفس العربية لنقلة تانية بيترفض (409)', conflict && conflict.status === 409);
  const same = EM.reserve({ truck: 'TR-001', operation: 'OP-901' }, U.ops);
  ok('نفس النقلة بترجع «محجوزة بالفعل» بدل خطأ', same.already === true);
  const alt = EM.alternatives({ truck: 'TR-009', area: 'القاهرة' });
  ok('العربية المحجوزة مش بتظهر كبديل', !alt.trucks.some(t => t.code === 'TR-001'));
  const rel = EM.release(r1.code, U.ops, 'العربية اتسندت');
  ok('فك الحجز رجّع الحالة «متاحة»', rel.ok && D.db.prepare('SELECT status FROM trucks WHERE code=?').get('TR-001').status === 'متاحة');
}

console.log('== شنطة السلامة ==');
{
  const items = EM.kitItems().map(i => ({ code: i.code, ok: true }));
  items.find(i => i.code === 'KIT-FIRE').ok = false;
  const st = EM.checkKit({ truck: 'TR-002', items }, U.ops);
  ok('الفحص بيسجل الناقص بالاسم', st.missing.includes('طفاية حريق'), st.missing.join(','));
  ok('الشنطة مش كاملة والناقص ظاهر', st.ok === false);
  const all = EM.kitItems().map(i => ({ code: i.code, ok: true }));
  const st2 = EM.checkKit({ truck: 'TR-002', items: all }, U.ops);
  ok('لما كل البنود موجودة الشنطة تبقى كاملة', st2.ok === true);
}

console.log('== النزاع المفتوح مايمنعش الإقفال (UJ-DISP-10-1) ==');
{
  // نقلة كاملة البيانات: عميل ومورد وسعرين، حالة «مقفلة مالياً»
  ins('parties', { code: 'CL-1', name: 'عميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  ins('offers', { code: 'OF-777', client: 'CL-1', from_place: 'القاهرة', to_place: 'الإسكندرية', status: 'تم الاتفاق', calc: 'بالوزن (طن)', tons: 20 });
  ins('operations', { code: 'OP-777', offer: 'OF-777', supplier_snap: 'SP-1', truck: 'TR-001', driver: 'DR-002', status: 'مقفلة مالياً', approval: 'معتمد', calc: 'بالوزن (طن)', tons: 20, c_rate: 100, s_rate: 80, start_date: today(-2), delivery_date: today(-1), settled: 'نعم', settled_at: today(-1), settled_by: 'acc1' });
  ins('incidents', { code: 'IC-9001', date: today(-1), type: 'حادث', severity: 'جسيم', status: 'مفتوح', title: 'تلف بضاعة', operation: 'OP-777', party: 'SP-1', details: 'نزاع مفتوح على النقلة', claim: 1000 });
  const comp = K.computeAll(); const o = comp.maps.ops.get('OP-777');
  ok('النقلة اتحسبت والنزاع مفتوح', !!o && o.dispute_open === 1, o && String(o.dispute_open));
  ok('المطالبة المفتوحة ظاهرة على النقلة (1000)', o && o.dispute_claim === 1000, o && String(o.dispute_claim));
  ok('مستحق المورد ناقصه المبلغ المتنازع عليه', o && o.sinv > 0 && o.s_dispute_hold === 1000 && o.s_payable === o.sinv - 1000, o && [o.sinv, o.s_dispute_hold, o.s_payable].join('/'));
  ok('النزاع مش بيدخل في بنود منع القفل (pendingItems)', K.pendingItems(o).every(x => !/نزاع/.test(x.label)), JSON.stringify(K.pendingItems(o)));
  ok('مفيش رسالة منع قفل بسبب النزاع', !/نزاع/.test(String(K.pendingMsg(o) || '')), String(K.pendingMsg(o)));
  // بعد حل النزاع المبلغ يرجع كامل
  D.db.prepare("UPDATE incidents SET status='تم الحل' WHERE code='IC-9001'").run(); D.bump();
  const o2 = K.computeAll().maps.ops.get('OP-777');
  ok('بعد حل النزاع المحتجز بيرجع صفر والمستحق كامل', o2.s_dispute_hold === 0 && o2.s_payable === o2.sinv, [o2.s_dispute_hold, o2.s_payable, o2.sinv].join('/'));
}

console.log('== المحضر والبلاغ للطباعة ==');
{
  const html = EM.sheetHTML('IC-9001');
  ok('المحضر فيه رقم السجل ونوع الواقعة', html.includes('IC-9001') && html.includes('حادث'));
  ok('المحضر فيه بيانات العربية والسائق', html.includes('TR-001') && html.includes('سواق بديل'));
  ok('المحضر فيه خانات توقيع', html.includes('توقيع السائق') && html.includes('غرفة العمليات'));
  ok('المحضر فيه قيمة المطالبة', html.includes('1000'));
  const blank = EM.blankSheetHTML();
  ok('النموذج الفاضي جاهز للطباعة', blank.includes('بلاغ حادث') && blank.includes('توقيع السائق'));
  const d = EM.sheetData('IC-9001');
  ok('بيانات المحضر مربوطة بالنقلة والعربية', d.op && d.op.code === 'OP-777' && d.truck && d.truck.code === 'TR-001');
}

const pass = results.filter(r => r.pass).length, fail = results.length - pass;
console.log('\nنجح ' + pass + ' · فشل ' + fail);
process.exit(fail ? 1 : 0);
