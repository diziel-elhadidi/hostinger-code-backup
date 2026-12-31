'use strict';
// ============================================================================
// test/dwell-block-1228.test.js
//
// قرار محمد 317740080 (٣١ ديسمبر ٢٠٢٦): «٦ ساعات تحميل + ٦ ساعات تفريغ مجانًا — منفصلين،
// وبعدها كل ٦ ساعات بلوك: ٥٠٠ فرش · ٧٥٠ براد». (بيلغي تعليق ٢٨ ديسمبر «مفيش بلوك مجاني».)
//   • ٦ ساعات مجانية لكل جهة (تحميل لوحده وتفريغ لوحده) — مش ٦ إجمالي.
//   • أي جزء من البلوك بعد السماح = بلوك كامل (٧ ساعات ⇒ ٥٠٠ · ١٢ ساعة ⇒ ٥٠٠).
//   • كل مكان يقدر يكتب بنوده (places.det_profile: block_hours · block_fee · free_hours).
//   • مصدر واحد: شاشة العطلة والفاتورة بياخدوا نفس الرقم من dwell.compute.
//
//   node test/dwell-block-1228.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-dwellblk-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

const D = require(path.join(ROOT, 'db'));
const DW = require(path.join(ROOT, 'dwell'));

const T0 = Date.parse('2026-12-28T08:00:00Z');
const iso = (h) => new Date(T0 + h * 3600000).toISOString().replace(/\.\d+Z$/, 'Z');
const op = (hours, extra) => Object.assign({
  code: 'DW-' + hours, status: 'تم التسليم', truck: 'TR-1',
  dwell_json: JSON.stringify({ marks: { load_arrived: { at: iso(0), by: 'drv', role: 'سواق' }, load_done: { at: iso(hours), by: 'drv', role: 'سواق' } } })
}, extra || {});

// ١) الإعداد الافتراضي: ٦ ساعات / ٥٠٠ · ٦+٦ سماح منفصلين · براد ٧٥٠
const c0 = DW.cfg();
ok(c0.block_hours === 6 && c0.block_fee === 500, '(١) الافتراضي: بلوك ٦ ساعات بـ٥٠٠', c0);
ok(c0.free_load === 6 && c0.free_unload === 6, '(١) ٦ ساعات تحميل + ٦ تفريغ مجانًا منفصلين (قرار ٣١ ديسمبر)', { load: c0.free_load, unload: c0.free_unload });
ok(c0.block_fee_reefer === 750, '(١) البراد ٧٥٠ للبلوك', c0.block_fee_reefer);

// ٢) الأرقام المطلوبة
const m6 = DW.compute(op(6));
const m12 = DW.compute(op(12));
const m7 = DW.compute(op(7));
ok(m6.blocks.load === 0 && m6.fee_egp === 0, '(٢) عطلة ٦ ساعات = السماح بالظبط ⇒ صفر بلوكات', { blocks: m6.blocks.load, fee: m6.fee_egp });
ok(m12.blocks.load === 1 && m12.fee_egp === 500, '(٢) عطلة ١٢ ساعة ⇒ ٦ زيادة ⇒ بلوك واحد ⇒ ٥٠٠', { blocks: m12.blocks.load, fee: m12.fee_egp });
ok(m7.blocks.load === 1 && m7.fee_egp === 500, '(٢) عطلة ٧ ساعات ⇒ ساعة زيادة ⇒ بلوك كامل ٥٠٠', { blocks: m7.blocks.load, fee: m7.fee_egp });

// ٣) مكان ليه بنوده الخاصة
D.db.prepare("INSERT OR REPLACE INTO places(code,name,det_profile) VALUES(?,?,?)").run('PL-OWN', 'مكان ببنوده', JSON.stringify({ block_hours: 6, block_fee: 800, free_hours: 0 }));
const mPlace = DW.compute(op(6, { from_place: 'PL-OWN' }));
ok(mPlace.fee_egp === 800, '(٣) مكان ببنوده الخاصة ⇒ رقمه هو (٨٠٠)', { fee: mPlace.fee_egp, src: mPlace.source });
const mPlace7 = DW.compute(op(7, { from_place: 'PL-OWN' }));
ok(mPlace7.fee_egp === 1600, '(٣) نفس المكان ٧ ساعات ⇒ بلوكين × ٨٠٠ = ١٬٦٠٠', mPlace7.fee_egp);
const mOther = DW.compute(op(7, { from_place: 'PL-NONE' }));
ok(mOther.fee_egp === 500, '(٣) مكان من غير بنود ⇒ الإعداد العام (ساعة زيادة = بلوك ٥٠٠)', mOther.fee_egp);

// ٤) الفاتورة وشاشة العطلة نفس الرقم
const opA = op(7, { dwell_fee_review: 'معتمد', dwell_fee_approved_egp: m7.fee_egp });
const line = DW.feeInvoiceLine(opA);
ok(line && r2(line.line_total) === r2(m7.fee_egp), '(٤) سطر الفاتورة = رقم شاشة العطلة بالقرش', { line: line && line.line_total, screen: m7.fee_egp });
ok(line && /بلوك/.test(String(line.description)) && r2(line.unit_price) === 500, '(٤) السطر مكتوب بلوكات × ٥٠٠', line && line.description);

// ٤ب) شاشة السواق الحيّة: البلوكات والمبلغ بيظهروا طول ما هو واقف (من غير علامة «خلص»)
const live7 = DW.driverView(op(7, { status: 'جاري التنفيذ' }));
ok(live7.dwell_hidden === false && Number(live7.fee_egp) === 500, '(٤ب) سواق واقف ٧ ساعات: الشاشة بتقول ٥٠٠ حيّ', { fee: live7.fee_egp, blocks: live7.billable_blocks });
const live6 = DW.driverView(op(6, { status: 'جاري التنفيذ' }));
ok(live6.dwell_hidden === true && !Number(live6.fee_egp), '(٤ب) سواق واقف ٦ ساعات: لسه في السماح ⇒ مفيش مبلغ ولا سعر بلوك على شاشته', { hidden: live6.dwell_hidden, fee: live6.fee_egp });
ok(Number(live7.fee_egp) === r2(DW.compute(op(7, { status: 'جاري التنفيذ' })).fee_egp), '(٤ب) الشاشة من نفس دالة العطلة — مفيش حساب تاني', null);
// والسطر في الفاتورة نفس الرقم لما المبلغ يتعتمد
const liveApproved = DW.feeInvoiceLine(op(7, { status: 'جاري التنفيذ', dwell_fee_review: 'معتمد', dwell_fee_approved_egp: 500 }));
ok(liveApproved && r2(liveApproved.line_total) === 500, '(٤ب) سطر الفاتورة = نفس رقم الشاشة (٥٠٠)', liveApproved && liveApproved.line_total);

// ٥) الإعداد بيتقرا من نفس مفاتيح الإعدادات العامة (مصدر واحد)
D.setSetting('det_block_hours', 6);
D.setSetting('det_rate_amount', 750);
D.setSetting('det_free_hours_load', 0);
D.setSetting('det_free_hours_unload', 0);
const c2 = DW.cfg();
ok(c2.block_fee === 750 && c2.block_hours === 6, '(٥) تغيير الإعداد العام بيغيّر الرقم في نفس المصدر', c2);
const m750 = DW.compute(op(6));
ok(m750.fee_egp === 750, '(٥) الحساب بياخد الإعداد الجديد (٧٥٠)', m750.fee_egp);

console.log('\n' + pass + ' ✓ · ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
