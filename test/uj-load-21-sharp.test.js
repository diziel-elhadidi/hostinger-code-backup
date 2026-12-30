'use strict';
// TEST-FIXTURE-FILTER-OFF-1227 (قرار محمد ٢٧ ديسمبر، عبر main): التيست بيعمل صفوف is_test كفيكستشر،
// والفلتر شغال افتراضيًا زي برود — فلازم يتقفل جوه الملف ده بس عشان يقدر يقرا اللي عمله.
// الران كله بيفضل بفلتر شغال (run-all.js زي الأصل) — الإطفاء محلي على مستوى الملف.
process.env.FORCE_TEST_FILTER = '0';
// test/uj-load-21-sharp.test.js — UJ-LOAD-21 (إصدار البوليصة)
// البند: زر «إصدار البوليصة» مقفول بقايمة تحقق (شروط الإصدار بأسمائها ومسؤوليها)،
// والإصدار بيمشي لما الشروط تقفل، وبوليصة واحدة لكل نقلة (BOL_EXISTS).
// ملاحظة: كود البند أقدم من تاريخ git — الدليل هنا «وجود وسلوك على الرأس».
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-load21-'));
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const D = require('../db');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const B = require('../bol');

const SNAP = {
  parties: { shipper: { name: 'شركة الدلتا', address: 'القاهرة', tax: '100-200-300', contact: 'مسؤول الشحن', phone: '01000000001' }, receiver: { name: 'مصنع الإسكندرية', due: '2026-12-22' }, broker: { name: 'ديزل', license: 'TR-11' }, operator: { name: 'ناقل معتمد', tax_no: '200-300-400', transport_license: 'OP-9' } },
  route: { from_place: 'القاهرة', to_place: 'الإسكندرية', distance_km: 220, load_times: {}, unload_times: {} },
  cargo: { type: 'حديد', count: '1', weight: '20 طن', declared_value: 500000 },
  truck: { plate: 'أ ب ج 1234', ins_policy_no: 'POL-7788', driver: { name: 'سواق تجريبي', license_no: 'LIC-778' } },   // رقم وثيقة تأمين الناقل — قاعدة محمد ٢٥ ديسمبر ٢٠٢٦ ٩:٠١م: مفيش تحميل من غير الرقم
  money: { client_total: 25000, client_prevat: 21929.82, vat: 3070.18, vat_rate: 0.14 },
  delivery: {},
};

const conds = B.gateConditions(SNAP, { lawyer_draft: true, broker_reg_ready: false, vat_base: { ok: false, why: 'الضريبة غير محسوبة' } });
const keys = conds.map((c) => c.key);
ok(keys.includes('lawyer_review') && keys.includes('broker_reg') && keys.includes('vat_base'), 'قايمة التحقق فيها شروط الإصدار الأساسية', keys);
ok(conds.every((c) => c.label && c.owner), 'كل شرط ليه عنوان ومسؤول', conds.map((c) => c.owner));
ok(conds.some((c) => c.key === 'lawyer_review' && c.ok === false), 'شرط المحامي ظاهر «مش مقفول» والنموذج مسودة');

const blocked = B.gateReasons(SNAP, { lawyer_draft: true, broker_reg_ready: false, vat_base: { ok: false } });
ok(blocked.length > 0, 'شروط ناقصة = أسباب قفل موجودة', blocked.length);
const open = B.gateReasons(SNAP, { lawyer_draft: false, broker_reg_ready: true, vat_base: { ok: true } });
ok(open.length === 0, 'الشروط كلها مقفولة = الإصدار بيمشي', open);

// ٢٥ ديسمبر ٢٠٢٦ (قرار محمد ٩:٠١م): مفيش تحميل من غير رقم وثيقة تأمين الناقل — الفحص ده بيثبت المنع نفسه.
{
  const noPol = JSON.parse(JSON.stringify(SNAP)); delete noPol.truck.ins_policy_no;
  const r = B.gateReasons(noPol, { lawyer_draft: false, broker_reg_ready: true, vat_base: { ok: true } });
  ok(!r.some((x) => /وثيقة تأمين الناقل/.test(String(x))), 'من غير رقم وثيقة التأمين = مفيش قفل (الرقم اختياري — قرار ٢٥٨٠٩٠٢٣٢)', r);
}
const b1 = B.issue({ opCode: 'OP-L21', woCode: 'WO-L21', snapshot: SNAP, isTest: true }, 'qa21');
ok(!!b1 && b1.version === 1, 'البوليصة اتصدرت v1', b1 && b1.version);
ok(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(String(b1.verify_code)), 'معاها كود تحقق مطبوع', b1 && b1.verify_code);
ok(b1.status === 'valid', 'حالتها valid', b1 && b1.status);
let dup = null; try { B.issue({ opCode: 'OP-L21', woCode: 'WO-L21', snapshot: SNAP, isTest: true }, 'qa21'); } catch (e) { dup = e.message; }
ok(dup === 'BOL_EXISTS', 'إصدار تاني على نفس النقلة = BOL_EXISTS', dup);
ok(Number(D.db.prepare("SELECT COUNT(*) c FROM bols WHERE op_code='OP-L21'").get().c) === 1, 'بوليصة واحدة بس للنقلة في القاعدة');

console.log('\nUJ-LOAD-21: ' + pass + ' passed, ' + fail + ' failed');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
process.exit(fail ? 1 : 0);
