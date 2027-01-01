'use strict';
// test/escalation-359.test.cjs — بند ٣٥٩: تصعيد القسم المتأخر بقرار مكتوب في مراجعة الأسبوع.
const path = require('node:path'); const fs = require('node:fs');
const EXT = process.env.DATA_DIR || null;
const DIR = EXT || process.env.ES_DIR || path.join(__dirname, '..', '.testdata-es359');
const OWN = !EXT;
if (OWN) { fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); }
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db');
const ES = require('../escalation');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const db = D.db;

// خطة قسمين: واحد متأخر (فرق) وواحد مطابق
db.exec('CREATE TABLE IF NOT EXISTS dept_plans (id INTEGER PRIMARY KEY AUTOINCREMENT, dept TEXT, period TEXT, target REAL, actual REAL, explained_at TEXT, explained_by TEXT, explain_note TEXT)');
db.prepare("INSERT INTO dept_plans(dept,period,target,actual) VALUES('المبيعات','2026-12',20,14)").run();
db.prepare("INSERT INTO dept_plans(dept,period,target,actual) VALUES('التشغيل','2026-12',30,30)").run();

const per = ES.currentPeriod();
ok(/^\d{4}-W\d{2}$/.test(per), 'صيغة أسبوع المراجعة YYYY-Www', per);

// ---- ١) المتأخر يظهر مستني قرار ----
let rows = ES.pending(per);
ok(rows.length === 1 && rows[0].dept === 'المبيعات', 'القسم المتأخر بس هو اللي محتاج قرار', JSON.stringify(rows.map((r) => r.dept)));
ok(rows[0].decided === false, 'لسه من غير قرار');
ok(rows[0].diff && rows[0].diff.under === true, 'الفرق ظاهر (تحت الخطة)', JSON.stringify(rows[0].diff));

// ---- ٢) قرار من غير سبب/بقرار غلط = مرفوض ----
let e = null; try { ES.decide({ dept: 'المبيعات', period: per, decision: 'خطة تعويض', reason: 'قصير', user: { username: 'adm' } }); } catch (x) { e = x; }
ok(e && e.status === 400, 'سبب قصير → مرفوض');
e = null; try { ES.decide({ dept: 'المبيعات', period: per, decision: 'نعمل اللي نقدر عليه', reason: 'قرار غير معتمد في القايمة', user: { username: 'adm' } }); } catch (x) { e = x; }
ok(e && e.status === 400, 'قرار خارج القايمة → مرفوض');

// ---- ٣) القرار المكتوب ----
const d = ES.decide({ dept: 'المبيعات', period: per, decision: 'خطة تعويض', reason: 'تأخير توريد من موردين + خطة تعويض بـ٦ طلبات الأسبوع الجاي', user: { username: 'admin1', name: 'admin' } });
ok(d.ok && d.decision === 'خطة تعويض' && d.by === 'admin', 'القرار اتسجل باسم صاحبه', JSON.stringify(d));
rows = ES.pending(per);
ok(rows[0].decided === true && rows[0].decision === 'خطة تعويض', 'القسم بقى «اتقرر فيه»');
const rec = db.prepare('SELECT * FROM dept_escalations WHERE dept=? AND period=?').get('المبيعات', per);
ok(rec && rec.reason.includes('خطة تعويض'), 'السبب محفوظ كامل في السجل');

// ---- ٤) تعديل القرار بيستبدله (مش يكرر) ----
ES.decide({ dept: 'المبيعات', period: per, decision: 'تمديد بسبب', reason: 'المورد مدّد التسليم أسبوعين — تمديد معتمد من الإدارة', user: { username: 'admin1' } });
const cnt = db.prepare('SELECT COUNT(*) c FROM dept_escalations WHERE dept=? AND period=?').get('المبيعات', per).c;
ok(cnt === 1, 'قرار واحد لكل قسم في الأسبوع (تعديل مش تكرار)', String(cnt));
ok(ES.pending(per)[0].decision === 'تمديد بسبب', 'القرار اتحدّث');

// ---- ٤ب) بند ٤٢٢: وضع خطة القسم ----
const sp = ES.setPlan({ dept: 'الحسابات', period: '2026-12', target: 12, user: { username: 'acc_mgr1', name: 'مدير الحسابات' } });
ok(sp.ok && sp.target === 12, 'خطة قسم اتحددت', JSON.stringify(sp));
ok(ES.plans('2026-12').some((r) => r.dept === 'الحسابات' && Number(r.target) === 12), 'الخطة ظاهرة في قايمة الشهر');
ES.setPlan({ dept: 'الحسابات', period: '2026-12', target: 15, user: { username: 'acc_mgr1' } });
const pcnt = ES.plans('2026-12').filter((r) => r.dept === 'الحسابات').length;
ok(pcnt === 1 && Number(ES.plans('2026-12').find((r) => r.dept === 'الحسابات').target) === 15, 'تعديل الخطة بيستبدل مش يكرر', String(pcnt));
let se = null; try { ES.setPlan({ dept: 'الحسابات', period: '12-2026', target: 5, user: { username: 'x' } }); } catch (x) { se = x; }
ok(se && se.status === 400, 'شهر بصيغة غلط → مرفوض');

// ---- ٥) الصلاحية ----
(async () => {
  const mk = (u, method, p, body) => { let sent = null; return { ctx: { req: { url: '/api/escalations' }, res: {}, p, method, u, send: (r, c, b) => { sent = { c, b }; }, readBody: async () => body || {}, forbid: (m) => Object.assign(new Error(m || 'forbidden'), { status: 403 }), bad: (m) => Object.assign(new Error(m), { status: 400 }), nf: (m) => Object.assign(new Error(m || 'nf'), { status: 404 }) }, out: () => sent }; };
  let x = mk({ id: 4, username: 'ops1', role: 'operations' }, 'GET', ['escalations']);
  let code = 0; try { await ES.route(x.ctx); } catch (err) { code = err.status; }
  ok(code === 403, 'الأوبريشن ممنوع من مراجعة التصعيد', String(code));
  x = mk({ id: 1, username: 'adm', role: 'executive' }, 'GET', ['escalations']);
  await ES.route(x.ctx);
  ok(x.out() && x.out().c === 200 && x.out().b.count >= 1, 'التنفيذي بيشوف قايمة التصعيد');
  let y = mk({ id: 6, username: 'sales1', role: 'sales' }, 'POST', ['dept-plan'], { dept: 'المبيعات', period: '2026-12', target: 30 });
  let c2 = 0; try { await ES.route2(y.ctx); } catch (err) { c2 = err.status; }
  ok(c2 === 403, 'السيلز ما يضعش خطة قسم', String(c2));
  y = mk({ id: 7, username: 'sm', role: 'sales_mgr' }, 'POST', ['dept-plan'], { dept: 'المبيعات', period: '2026-12', target: 30 });
  await ES.route2(y.ctx);
  ok(y.out() && y.out().c === 200 && y.out().b.target === 30, 'مدير القسم بيضع خطته');
  console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
