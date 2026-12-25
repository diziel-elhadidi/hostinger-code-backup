'use strict';
// test/uj-aqc-7-client-retention.test.js — UJ-AQC-7 (الاحتفاظ بالعميل)
//   التقرير: لكل عميل آخر طلب · عدد الطلبات في آخر ١٢ شهر · متوسط الفترة بين الطلبات · «ساكن».
//   الرقم X (كام يوم يبقى ساكن) **مش مثبّت في الكود**: بيتقرا من settings.retention_days والافتراضي ٩٠.
//   التيست بيثبت إن نفس البيانات بتتغير حالتها لما X يتغير — يعني الرقم إعداد مش قاعدة كود.
//   node test/uj-aqc-7-client-retention.test.js
const path = require('node:path'); const fs = require('node:fs');
const DIR = process.env.AQC7_DIR || path.join(require('node:os').homedir(), '.dz-test-aqc7');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db'); const RT = require('../retention');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const db = D.db;
const iso = (minusDays) => { const d = new Date(); d.setUTCDate(d.getUTCDate() - minusDays); return d.toISOString().slice(0, 10); };

db.prepare("INSERT INTO parties(code,type,name,status,approval) VALUES(?,?,?,?,?)").run('CL-A', 'عميل مباشر', 'عميل نشط', 'نشط', 'معتمد');
db.prepare("INSERT INTO parties(code,type,name,status,approval) VALUES(?,?,?,?,?)").run('CL-B', 'عميل مباشر', 'عميل ساكن', 'نشط', 'معتمد');
db.prepare("INSERT INTO parties(code,type,name,status,approval) VALUES(?,?,?,?,?)").run('CL-C', 'عميل مباشر', 'عميل جديد', 'نشط', 'معتمد');
const mkOffer = (code, client, date, status) => db.prepare("INSERT INTO offers(code,client,date,status) VALUES(?,?,?,?)").run(code, client, date, status || 'تم الاتفاق');
mkOffer('OF-A1', 'CL-A', iso(200)); mkOffer('OF-A2', 'CL-A', iso(100)); mkOffer('OF-A3', 'CL-A', iso(10));
mkOffer('OF-B1', 'CL-B', iso(300)); mkOffer('OF-B2', 'CL-B', iso(200));
mkOffer('OF-C1', 'CL-C', iso(5));

const byCode = (r) => { const m = {}; for (const c of r.clients) m[c.client] = c; return m; };

// ١) الافتراضي لما الإعداد مش متسجل
const r0 = RT.report();
ok(r0.days === 90 && r0.days_source === 'default', 'UJ-AQC-7: القيمة الافتراضية ٩٠ من الإعدادات مش من الكود', JSON.stringify({ d: r0.days, s: r0.days_source }));
ok(r0.days_changeable === true, 'UJ-AQC-7: التقرير بيقول إن الرقم قابل للتغيير', String(r0.days_changeable));

let m = byCode(r0);
ok(m['CL-A'].state === 'نشط' && m['CL-A'].idle_days === 10, 'UJ-AQC-7: عميل آخر طلب ١٠ أيام → نشط', JSON.stringify(m['CL-A']));
ok(m['CL-B'].state === 'ساكن' && m['CL-B'].needs_followup === true, 'UJ-AQC-7: عميل آخر طلب ٢٠٠ يوم → ساكن وفي قايمة المتابعة', JSON.stringify(m['CL-B']));
ok(m['CL-C'].state === 'نشط', 'UJ-AQC-7: عميل جديد بطالب واحد → نشط', JSON.stringify(m['CL-C']));
ok(m['CL-A'].orders_total === 3 && m['CL-A'].avg_gap_days === 95, 'UJ-AQC-7: متوسط الفترة بين الطلبات (٢٠٠→١٠٠→١٠ = ٩٥)', JSON.stringify({ n: m['CL-A'].orders_total, g: m['CL-A'].avg_gap_days }));
ok(m['CL-B'].orders_12m === 2 && m['CL-A'].orders_12m === 3, 'UJ-AQC-7: عدد الطلبات في آخر ١٢ شهر لكل عميل', JSON.stringify({ b: m['CL-B'].orders_12m, a: m['CL-A'].orders_12m }));
ok(r0.sleeping === 1 && r0.followup.length === 1, 'UJ-AQC-7: قايمة المتابعة فيها الساكن بس', JSON.stringify(r0.sleeping));

// ٢) تغيير الرقم في الإعدادات بيغيّر الحكم على نفس البيانات (بدون أي تعديل كود)
D.setSetting('retention_days', 30, 'test'); try { D.bump(); } catch (e) { }
const r30 = RT.report();
m = byCode(r30);
ok(r30.days === 30 && r30.days_source === 'settings', 'UJ-AQC-7: الرقم بيتقرا من الإعدادات', JSON.stringify({ d: r30.days, s: r30.days_source }));
ok(m['CL-C'].state === 'نشط' && m['CL-A'].state === 'نشط', 'UJ-AQC-7: بمعيار ٣٠ يوم، اللي عدّى ٥ و١٠ أيام لسه نشطين', JSON.stringify({ c: m['CL-C'].state, a: m['CL-A'].state }));
const r7 = RT.report({ days: 7 });
ok(byCode(r7)['CL-C'].state === 'نشط' && byCode(r7)['CL-A'].state === 'ساكن', 'UJ-AQC-7: بمعيار ٧ أيام، اللي عدّى ١٠ أيام يبقى ساكن', JSON.stringify({ c: byCode(r7)['CL-C'].state, a: byCode(r7)['CL-A'].state }));

// ٣) معيار من الـquery للعرض بس
const rq = RT.report({ days: 4 });
ok(rq.days === 4 && byCode(rq)['CL-C'].state === 'ساكن' && RT.report().days === 30, 'UJ-AQC-7: تقدر تعرض بمعيار مختلف من غير ما تحفظه', JSON.stringify({ d: rq.days, c: byCode(rq)['CL-C'].state, saved: RT.report().days }));

const src = fs.readFileSync(path.join(__dirname, '..', 'retention.js'), 'utf8');
ok(/settings\.retention_days/.test(src) || /s\.retention_days/.test(src), 'UJ-AQC-7: الرقم من الإعدادات في الكود', 'مش موجود');
ok(!/const X = 90|days = 90;/.test(src), 'UJ-AQC-7: مفيش ٩٠ مثبّت كقاعدة', 'مثبّت');
const srv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
ok(/require\('\.\/retention'\)\.route/.test(srv), 'UJ-AQC-7: التقرير متوصل في السيرفر (/api/retention)', 'مش متوصل');

console.log('\nuj-aqc-7: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
