'use strict';
// test/uj-pay-08-3-insurance-claim.test.js — UJ-PAY-08-3 (مطالبة التأمين) — إثبات اللي موجود
//   الشيت حاطّه «ناقص». الفحص بيبيّن إن disputeins.js مبني بالكامل: شركة · وثيقة · قيمة معلنة ·
//   رقم مطالبة · حالة · مبلغ · مسترد · تواريخ، وسقفين: المطالبة ما تزيدش عن القيمة المعلنة،
//   والمسترد ما يزيدش عن المطالبة. مفيش أي تعديل على الكود ولا على أي رقم.
//   node test/uj-pay-08-3-insurance-claim.test.js
const path = require('node:path'); const fs = require('node:fs');
const DIR = process.env.P083_DIR || path.join(require('node:os').homedir(), '.dz-test-p083');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db'); const DI = require('../disputeins');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const db = D.db;
const u = { username: 'tester', role: 'operations' };
const trySave = (b) => { try { return { ok: true, v: DI.save('INC-83', b, u) }; } catch (e) { return { ok: false, msg: String(e.message || e) }; } };

db.prepare("INSERT INTO operations(code,status,start_date,declared_value) VALUES(?,?,?,?)").run('OP-83', 'في الطريق', '2026-12-18', 10000);
db.prepare("INSERT INTO incidents(code,date,type,status,title,operation,details) VALUES(?,?,?,?,?,?,?)").run('INC-83', '2026-12-19', 'تلف بضاعة', 'مفتوح', 'تلف شحنة', 'OP-83', 'كسر ٣ كراتين');

const noCompany = trySave({ claim_status: 'مطالبة مقدمة' });
ok(noCompany.ok === false && /شركة التأمين/.test(String(noCompany.msg || '')), 'UJ-PAY-08-3: مطالبة من غير شركة تأمين → مرفوضة', String(noCompany.msg || '').slice(0, 120));

const good = trySave({ ins_company: 'مصر للتأمين', ins_policy_no: 'POL-83', claim_status: 'مطالبة مقدمة', claim_amount: 5000 });
ok(good.ok === true, 'UJ-PAY-08-3: مطالبة بشركة ووثيقة ومبلغ → بتتسجل', JSON.stringify(good).slice(0, 200));
const v = DI.view('INC-83');
ok(v.insurance && v.insurance.company === 'مصر للتأمين' && v.insurance.claim_amount === 5000, 'UJ-PAY-08-3: المطالبة ظاهرة على سجل النزاع بمبلغها', JSON.stringify(v.insurance));
ok(v.insurance.claim_status === 'مطالبة مقدمة' && !!v.insurance.filed_at, 'UJ-PAY-08-3: الحالة وتاريخ التقديم بيتسجلوا', JSON.stringify({ s: v.insurance.claim_status, f: v.insurance.filed_at }));
ok(v.declared_value === 10000 && ['النقلة', 'النزاع'].includes(v.declared_from), 'UJ-PAY-08-3: القيمة المعلنة محفوظة (مصدرها النقلة، وبتتنسخ على النزاع أول حفظ)', JSON.stringify({ d: v.declared_value, from: v.declared_from }));

const over = trySave({ ins_company: 'مصر للتأمين', claim_status: 'مطالبة مقدمة', claim_amount: 20000 });
ok(over.ok === false && /أكبر من القيمة المعلنة/.test(String(over.msg || '')), 'UJ-PAY-08-3: مطالبة أكبر من القيمة المعلنة → مرفوضة', String(over.msg || '').slice(0, 140));

const badStatus = trySave({ ins_company: 'مصر للتأمين', claim_status: 'حالة مخترعة' });
ok(badStatus.ok === false && /حالة مطالبة غير معروفة/.test(String(badStatus.msg || '')), 'UJ-PAY-08-3: حالة مطالبة مش من القايمة → مرفوضة', String(badStatus.msg || '').slice(0, 140));

const badRecovered = trySave({ ins_company: 'مصر للتأمين', claim_status: 'مسددة', claim_amount: 5000, recovered_amount: 7000 });
ok(badRecovered.ok === false && /المسترد أكبر من المطالبة/.test(String(badRecovered.msg || '')), 'UJ-PAY-08-3: المسترد أكبر من المطالبة → مرفوض', String(badRecovered.msg || '').slice(0, 140));

const src = fs.readFileSync(path.join(__dirname, '..', 'disputeins.js'), 'utf8');
ok(/ins_claim_amount/.test(src) && /ins_recovered_amount/.test(src) && /ins_filed_at/.test(src), 'UJ-PAY-08-3: الحقول كلها متخزنة على سجل النزاع (مش شاشة بس)', 'ناقص');

console.log('\nuj-pay-08-3: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
