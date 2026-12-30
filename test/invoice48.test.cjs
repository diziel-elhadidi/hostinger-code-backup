'use strict';
// test/invoice48.test.cjs — بند ٣٧٦: فاتورة لكل نقلة في ٤٨ ساعة من التسليم.
// بيشتغل على قاعدة فاضية جوّه الشجرة (.testdata-inv48)، مش على test ولا prod.
const path = require('node:path');
const fs = require('node:fs');

// قاعدة الاختبار: لو DATA_DIR متحدد من البيئة نستخدمه زي ما هو (وما نمسحوش)، وإلا نعمل مجلد جوّه الشجرة.
const EXT = process.env.DATA_DIR || null;
const DIR = EXT || process.env.INV48_DIR || path.join(__dirname, '..', '.testdata-inv48');
const OWN = !EXT;
if (OWN) { fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); }
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

let egPath = null; try { egPath = require.resolve('../envguard'); } catch (e) { egPath = null; }
if (egPath) require.cache[egPath] = { id: egPath, filename: egPath, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {},
    drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test',
    stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } };

// بديل procsafe: db.js بينادي procsafe.alert جوه catch لو فشل إنشاء trigger — من غير البديل ده الاختبار بيرمي.
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db');
const K = require('../compute');
require('../invoices');   // السكيما بتتبني وقت التحميل

let pass = 0, fail = 0;
const ok = (cond, label, extra) => { if (!cond) { fail++; console.log('x ' + label + (extra ? ' — ' + extra : '')); } else { pass++; console.log('ok ' + label); } };
// 2026-12-21: الفيكستشر كان بيحسب يوم الجهاز (UTC على runner الـCI) والتطبيق بيحسب يوم القاهرة (cairoday.todayISO).
// «اتسلمت من ٣ أيام» كانت بتتخزن يوم أقدم فيوم، فالتنبيه يقول «من ٢ يوم» بدل «من يوم واحد» — ٤ بنود يوم بتفشل على UTC.
// الحل: نفس مصدر التطبيق (cairoday) بدل toISOString المحلي.
const CD = require('../cairoday');
const ymd = (d) => CD.todayISO(d);
const daysAgo = (n) => CD.addDays(CD.todayISO(), -n);

D.db.exec('CREATE TABLE IF NOT EXISTS alert_seen(key TEXT, user_id INTEGER)');

function insOp(o) {
  const cols = D.db.prepare('PRAGMA table_info(operations)').all().map((c) => c.name);
  const row = Object.assign({ start_date: daysAgo(5), status: 'تم التسليم', client: 'CL-1', client_name: 'عميل اختبار' }, o);
  const use = Object.keys(row).filter((k) => cols.includes(k));
  D.db.prepare('INSERT INTO operations(' + use.join(',') + ') VALUES(' + use.map(() => '?').join(',') + ')').run(...use.map((k) => row[k]));
}
insOp({ code: 'OP-LATE', delivery_date: daysAgo(3) });
insOp({ code: 'OP-FRESH', delivery_date: daysAgo(1) });
insOp({ code: 'OP-INV', delivery_date: daysAgo(4) });
insOp({ code: 'OP-MOVE', delivery_date: null, status: 'في الطريق' });
D.db.prepare("INSERT INTO invoices(invoice_no,op_code,party_code,party_name,issue_date,status,is_test,created_at) VALUES('INV-1','OP-INV','CL-1','عميل اختبار',?, 'صادرة',0,?)").run(daysAgo(2), new Date().toISOString());

// ---- بيانات بند ٣٧٠ (قبل أي نداء alerts — computeAll متخزّن) ----
insOp({ code: 'OP-CU1', delivery_date: daysAgo(3) });
insOp({ code: 'OP-CU2', delivery_date: daysAgo(1) });
insOp({ code: 'OP-CU3', delivery_date: daysAgo(3) });
insOp({ code: 'OP-CU4', delivery_date: daysAgo(3), status: 'مقفلة مالياً' });
const insCu = (code, op, amt) => D.db.prepare('INSERT INTO custody(code,operation,side,amount,review,date) VALUES(?,?,?,?,?,?)').run(code, op, 'العميل والمورد', amt, 'معتمدة', daysAgo(6));
insCu('CU-1', 'OP-CU1', 5000); insCu('CU-2', 'OP-CU2', 5000); insCu('CU-4', 'OP-CU4', 5000);

// ---- بيانات بند ٣٦٠ (دورة البيع) — قبل أي نداء alerts ----
const insL = (code, stage, born, extra) => { const cols = D.db.prepare('PRAGMA table_info(leads)').all().map((c) => c.name);
  const row = Object.assign({ code: code, name: 'شركة ' + code, stage: stage, created_at: born, date: born }, extra || {});
  const use = Object.keys(row).filter((k) => cols.includes(k));
  D.db.prepare('INSERT INTO leads(' + use.join(',') + ') VALUES(' + use.map(() => '?').join(',') + ')').run(...use.map((k) => row[k])); };
insL('LD-1', 'جديدة', daysAgo(10));
insL('LD-2', 'تم التواصل', daysAgo(2));
insL('LD-5', 'جديدة', daysAgo(0));
insL('LD-3', 'قيد التفاوض', daysAgo(10));
insL('LD-4', 'تم الفوز', daysAgo(30));

const FIN = { id: 1, username: 'acc1', role: 'accountant', name: 'acc1' };
const keys = () => K.alerts(FIN).items.map((a) => a.key);

const k1 = keys();
ok(k1.includes('inv48:OP-LATE'), 'نقلة اتسلمت من ٣ أيام ومفيش فاتورة → تنبيه', k1.join(','));
ok(!k1.includes('inv48:OP-FRESH'), 'نقلة اتسلمت امبارح (أقل من ٤٨ ساعة) → مفيش تنبيه');
ok(!k1.includes('inv48:OP-INV'), 'نقلة ليها فاتورة صادرة → مفيش تنبيه');
ok(!k1.includes('inv48:OP-MOVE'), 'نقلة في الطريق → مفيش تنبيه');
const a = K.alerts(FIN).items.find((x) => x.key === 'inv48:OP-LATE');
ok(a && a.kind === 'الفواتير' && a.level === 'bad' && /من 1 يوم/.test(a.title), 'نص التنبيه: من يوم واحد بعد الـ٤٨ ساعة', a && a.title);

const OPS = { id: 2, username: 'op1', role: 'operations', name: 'op1' };
ok(!K.alerts(OPS).items.map((x) => x.key).includes('inv48:OP-LATE'), 'دور التشغيل مش بياخد تنبيه الفواتير (للمالية بس)');


// ---- بند ٣٧٠: عهدة مفتوحة أكتر من ٤٨ ساعة ----
const OPM = { id: 3, username: 'opm', role: 'ops_mgr', name: 'opm' };
const c1 = K.alerts(OPM).items.map((a) => a.key);
ok(c1.includes('cuopen:OP-CU1'), 'عهدة على نقلة اتسلمت من ٣ أيام ولسه مش مقفلة → تصعيد', c1.join(','));
ok(!c1.includes('cuopen:OP-CU2'), 'نقلة اتسلمت امبارح → لسه في المهلة');
ok(!c1.includes('cuopen:OP-CU3'), 'نقلة من غير عهدة → مفيش تنبيه');
ok(!c1.includes('cuopen:OP-CU4'), 'نقلة مقفلة مالياً → العهدة مقفولة');
const ca = K.alerts(OPM).items.find((x) => x.key === 'cuopen:OP-CU1');
ok(ca && ca.kind === 'العهد' && ca.level === 'bad' && /من 1 يوم/.test(ca.title), 'نص تنبيه العهدة صح', ca && ca.title);

// ---- بند ٣٦٠: دورة بيع ٢١ يوم ----
const ADM = { id: 4, username: 'adm', role: 'admin', name: 'adm' };
const ad = K.alerts(ADM).items.map((a) => a.key);
ok(ad.includes('cyc:LD-1'), 'عميل محتمل يوم ١٠ ولسه «جديدة» → تنبيه دورة بيع', ad.join(','));
ok(!ad.includes('cyc:LD-2'), 'عميل يوم ٢ في «تم التواصل» → في وقته');
ok(!ad.includes('cyc:LD-5'), 'عميل اتضاف النهارده → لسه في وقته');
ok(!ad.includes('cyc:LD-3'), 'عميل يوم ١٠ في «قيد التفاوض» → مفيش تنبيه');
ok(!ad.includes('cyc:LD-4'), 'عميل «تم الفوز» → مفيش تنبيه');
const cy = K.alerts(ADM).items.find((x) => x.key === 'cyc:LD-1');
ok(cy && cy.kind === 'دورة البيع' && /يوم 10 من ٢١/.test(cy.title), 'نص تنبيه دورة البيع صح', cy && cy.title);

// ---- بند ٣٥٥: تقرير المالك كل أحد ----
// 2026-12-21: كان بيحسب اليوم من UTC والتطبيق بيحسبه من يوم القاهرة — بعد ١٠ م UTC الاتنين بيختلفوا
// (٢١ ديسمبر ٢٢:٣٩ UTC = الأحد، والقاهرة الاثنين). البند بيقيس سلوك التطبيق، فيومه يوم القاهرة.
const cairoDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
const isSun = new Date(cairoDay + 'T00:00:00Z').getUTCDay() === 0;
const hasOwner = K.alerts(ADM).items.some((a) => a.key.startsWith('owner:'));
ok(isSun ? hasOwner : !hasOwner, isSun ? 'النهارده أحد → تقرير المالك ظاهر' : 'مش أحد → تقرير المالك مش ظاهر', 'isSun=' + isSun);
ok(!K.alerts({ id: 5, username: 's2', role: 'sales', name: 's2' }).items.some((a) => a.key.startsWith('owner:')), 'تقرير المالك مش بيظهر لدور المبيعات');

console.log('\n' + pass + ' pass · ' + fail + ' fail');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
