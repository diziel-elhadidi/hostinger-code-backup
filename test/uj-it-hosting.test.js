'use strict';
// ============================================================================
// UJ-IT-1 · السيرفرات والاستضافة — hosting.validate() على التخطيط الحقيقي
// قبل: التخطيط (hosting.json) والفحص (ops/hosting-check.js) مالهمش أي تيست،
//       فأي حقل ناقص أو سر بيتكتب في الملف بيمر صامت لحد ما الفحص يفشل على السيرفر.
//   node test/uj-it-hosting.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const ROOT = path.join(__dirname, '..');
const H = require('../hosting');

const specPath = path.join(ROOT, 'hosting.json');
ok(fs.existsSync(specPath), 'hosting.json موجود في جذر الشجرة');
const s = JSON.parse(fs.readFileSync(specPath, 'utf8'));
const p = H.validate(s);
ok(Array.isArray(p) && p.length === 0, 'التخطيط الحقيقي سليم (صفر مشاكل)', JSON.stringify(p));
ok(s.spec && /UJ-IT-1/.test(s.spec), 'الملف معلّم ببند UJ-IT-1', String(s.spec));
ok(s.host && s.host.home === '/home/u203575446', 'بيت الحساب مكتوب', String(s.host && s.host.home));
ok(s.host && Array.isArray(s.host.services) && s.host.services.length > 0, 'قايمة الخدمات موجودة');
ok(s.environments && Object.keys(s.environments).length >= 2, 'بيئتين على الأقل (برود وتيست)', String(s.environments && Object.keys(s.environments).length));

// ---------- حالات مرفوضة ----------
const clone = () => JSON.parse(JSON.stringify(s));
const bad = (mut, label) => { const c = clone(); mut(c); const pr = H.validate(c); ok(pr.length > 0, label, JSON.stringify(pr)); };
bad((c) => { delete c.host.provider; }, 'provider ناقص = مرفوض');
bad((c) => { c.host.home = 'C:/diziel'; }, 'home مش /home/<user> = مرفوض');
bad((c) => { c.host.node_min = 'twenty'; }, 'node_min مش رقم إصدار = مرفوض');
bad((c) => { c.host.http_port_default = 99999; }, 'بورت غلط = مرفوض');
bad((c) => { c.host.services = []; }, 'خدمات فاضية = مرفوض');
bad((c) => { c.environments = {}; }, 'مفيش بيئات = مرفوض');
bad((c) => { const k = Object.keys(c.environments)[0]; c.environments[k].domains = []; }, 'بيئة بلا دومين = مرفوض');
bad((c) => { const k = Object.keys(c.environments)[0]; c.environments[k].data_dir = '/home/u203575446/ops-data'; }, 'data_dir مكتوب في التخطيط = مرفوض');
bad((c) => { c.host.password = 'hunter2'; }, 'مفتاح شكله سر = مرفوض');
bad((c) => { c.host.note = 'ghp_' + 'a'.repeat(30); }, 'قيمة شكلها توكن = مرفوض');

// ---------- أدوات مساعدة ----------
ok(H.cmpVer('22.13', '22.9') === 1, 'cmpVer بيفهم أرقام مش نص', String(H.cmpVer('22.13', '22.9')));
ok(H.cmpVer('22.13.0', '22.13') === 0, 'cmpVer بيساوي 22.13.0 و22.13');
ok(H.dataDirForCodePath('/home/u203575446/domains/dashboard.diziel.app/hbuilds/current/nodejs') === '/home/u203575446/domains/dashboard.diziel.app/ops-data', 'قاعدة مجلد البيانات من مسار الكود', String(H.dataDirForCodePath('/home/u203575446/domains/dashboard.diziel.app/hbuilds/current/nodejs')));
ok(H.dataDirForCodePath('/tmp/x') === null, 'مسار غريب = null مش تخمين');

// ---------- الفحص مربوط بالسيرفر ----------
const chk = fs.readFileSync(path.join(ROOT, 'ops', 'hosting-check.js'), 'utf8');
ok(/--require-host/.test(chk), 'ops/hosting-check.js بيقبل --require-host');
ok(/process\.exit\(r\.ok \? 0 : 1\)/.test(chk), 'خروج الفحص 0/1 حسب النتيجة');

console.log('\nRESULT ' + (checks - fails) + '/' + checks + (fails ? ' FAILS=' + fails : ' ALL PASS'));
process.exit(fails ? 1 : 0);
