'use strict';
// ============================================================================
// test/hr-endpoints.test.js — بند ٥٣٣ · ٥٣٤ · ٥٣٥ · ٥٣٦ (عقد تطبيق الموظفين)
//   node test/hr-endpoints.test.js
// ============================================================================
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const throwsCode = async (fn, code, label) => { try { await fn(); ok(false, label, 'مافیش خطأ'); } catch (e) { ok((e.status || 0) === code || new RegExp(String(code)).test(String(e.message)), label, 'status=' + e.status + ' · ' + e.message); } };

const db = new DatabaseSync(':memory:');
db.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE, name TEXT, role TEXT, active INTEGER DEFAULT 1, employee TEXT, hr_officer INTEGER DEFAULT 0, party TEXT, perms TEXT, email TEXT, phone TEXT, extra_roles TEXT, is_super INTEGER DEFAULT 0)`);
db.exec(`CREATE TABLE employees (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, name TEXT, role TEXT, phone TEXT, status TEXT, notes TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, manager_code TEXT, dept TEXT, national_id TEXT, id_is_placeholder INTEGER DEFAULT 0, name_ar TEXT, name_en TEXT)`);
db.exec(`CREATE TABLE audit (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, user TEXT, action TEXT, entity TEXT, code TEXT, detail TEXT)`);
db.exec(`CREATE TABLE hr_pay (emp TEXT PRIMARY KEY, salary REAL, leave_days REAL)`);
db.exec(`CREATE TABLE hr_attendance (id INTEGER PRIMARY KEY AUTOINCREMENT, emp TEXT NOT NULL, username TEXT, day TEXT NOT NULL, in_at TEXT NOT NULL, in_lat REAL, in_lng REAL, in_acc REAL, out_at TEXT, out_lat REAL, out_lng REAL, out_acc REAL, note TEXT, site_id INTEGER, site_name TEXT, shift_id INTEGER, shift_name TEXT, late_min INTEGER, in_dist REAL, early_min INTEGER)`);
db.exec(`CREATE TABLE hr_shifts (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, start_t TEXT NOT NULL, end_t TEXT NOT NULL, grace INTEGER DEFAULT 15, active INTEGER DEFAULT 1)`);
db.exec(`CREATE TABLE hr_assign (emp TEXT PRIMARY KEY, shift_id INTEGER, site_ids TEXT)`);
db.exec(`CREATE TABLE hr_sites (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, lat REAL, lng REAL, radius INTEGER DEFAULT 150, active INTEGER DEFAULT 1)`);
db.exec(`CREATE TABLE hr_leaves (id INTEGER PRIMARY KEY AUTOINCREMENT, emp TEXT, kind TEXT, from_date TEXT, to_date TEXT, days REAL, reason TEXT, status TEXT, requested_by TEXT, created_at TEXT, decided_by TEXT, decided_at TEXT, decision_note TEXT)`);
db.exec(`CREATE TABLE hr_payroll (id INTEGER PRIMARY KEY AUTOINCREMENT, emp TEXT, month TEXT, salary REAL, commission REAL, bonus REAL, deductions REAL, advances REAL, unpaid_days REAL, unpaid_amt REAL, net REAL, detail TEXT, status TEXT, posted_by TEXT, posted_at TEXT, void_by TEXT, void_at TEXT, void_note TEXT)`);

const stub = (rel, ex) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports: ex }; };
stub('../db', { db, DATA_DIR: '/tmp', audit: (u, a, e, c, d) => db.prepare('INSERT INTO audit(at,user,action,entity,code,detail) VALUES(?,?,?,?,?,?)').run('x', u, a, e, c, JSON.stringify(d)) });

const H = require('../hrv1');

// مستخدمين
db.prepare("INSERT INTO employees(code,name,name_ar,role,status,dept) VALUES('EM-001','Mona','منى','hr_officer','active','HR')").run();
db.prepare("INSERT INTO employees(code,name,name_ar,role,status,dept) VALUES('EM-002','Ahmed','أحمد','sales','active','Sales')").run();
db.prepare("INSERT INTO employees(code,name,name_ar,role,status,dept) VALUES('EM-003','Sara','سارة','sales','active','Sales')").run();
db.prepare("INSERT INTO users(username,name,role,employee,hr_officer) VALUES('hr1','منى','hr_officer','EM-001',1)").run();
db.prepare("INSERT INTO users(username,name,role,employee) VALUES('emp1','أحمد','sales','EM-002')").run();
db.prepare("INSERT INTO users(username,name,role,employee) VALUES('emp2','سارة','sales','EM-003')").run();
db.prepare("INSERT INTO users(username,name,role) VALUES('adm','المالك','admin')").run();
const U = {
  hr: { id: 1, username: 'hr1', name: 'منى', role: 'hr_officer', employee: 'EM-001', hr_officer: 1 },
  emp: { id: 2, username: 'emp1', name: 'أحمد', role: 'sales', employee: 'EM-002' },
  emp2: { id: 3, username: 'emp2', name: 'سارة', role: 'sales', employee: 'EM-003' },
  adm: { id: 4, username: 'adm', name: 'المالك', role: 'admin' },
};

// شفت وسايت ومهام
db.prepare("INSERT INTO hr_shifts(id,name,start_t,end_t,grace) VALUES(1,'صباحي','08:00','16:00',15)").run();
db.prepare("INSERT INTO hr_sites(id,name,lat,lng) VALUES(1,'المقر',30.1,31.2)").run();
db.prepare("INSERT INTO hr_assign(emp,shift_id,site_ids) VALUES('EM-002',1,'[1]')").run();
db.prepare("INSERT INTO hr_pay(emp,salary,leave_days) VALUES('EM-002',9000,21)").run();
db.prepare("INSERT INTO hr_payroll(emp,month,net,status) VALUES('EM-002','2026-12',9000,'posted')").run();
db.prepare("INSERT INTO hr_leaves(emp,kind,from_date,to_date,days,status) VALUES('EM-002','سنوية','2026-12-10','2026-12-12',3,'معتمدة')").run();

// أدوات الطلب
const mk = (q) => new URL('http://x/api/hr/' + q);
const call = async (u, q, method, body) => {
  const url = mk(q); let out = null, code = 200;
  const send = (res, c, data) => { code = c; out = data; };
  const bad = (m) => { const e = new Error(m); e.status = 400; throw e; };
  const forbid = (m) => { const e = new Error(m || 'ممنوع'); e.status = 403; throw e; };
  const handled = await H.route({ req: {}, res: {}, url, method, u, send, bad, forbid, readBody: async () => body || {} });
  return { handled, code, out };
};
const bad = (m) => { const e = new Error(m); e.status = 400; throw e; };
const forbid = (m) => { const e = new Error(m || 'ممنوع'); e.status = 403; throw e; };

(async () => {
  // 2026-12-19 (عيب حقيقي: تيست بيقرا ساعة الحائط — بان أخضر بالليل وأحمر بعد نص الليل):
  //   الشفت المفتوح لازم يكون بتاريخ **اليوم** اللي السيرفر شايفه (dzday.today)، والصافي قبله بيوم.
  //   كانوا تاريخين ثابتين (2026-12-17 / 2026-12-18)، فأول ما اليوم يتغير الشفت المزروع يبقى «امبارح»
  //   و POST in بيفتح شفت جديد بدل ما يرجّع 409. والنافذة بقت نسبية لنفس السبب.
  const _dz = require('../dzday');
  const _today = _dz.today(), _yest = _dz.addDays(_today, -1), _from = _dz.addDays(_today, -40);
  const WIN = 'from=' + _from + '&to=' + _today;

  // ---------- ١) تقارير HR (533) ----------
  db.prepare("INSERT INTO hr_attendance(emp,day,in_at,out_at,late_min,early_min,site_name,shift_name) VALUES('EM-002',?,?,?,5,0,'المقر','صباحي')").run(_yest, _yest + 'T08:20:00', _yest + 'T16:10:00');
  db.prepare("INSERT INTO hr_attendance(emp,day,in_at,site_name,shift_name) VALUES('EM-002',?,?,'المقر','صباحي')").run(_today, _today + 'T08:05:00');
  const r1 = await call(U.hr, 'reports?' + WIN, 'GET');
  ok(r1.handled && r1.code === 200, 'GET /api/hr/reports بيرد 200');
  const att = r1.out.attendance.find((x) => x.employee === 'EM-002');
  ok(att && att.present_days === 2, 'عدد أيام الحضور ٢', JSON.stringify(att));
  ok(att.late_days === 1, 'يوم متأخر واحد (٠٨:٢٠ بعد ٠٨:١٥)', String(att.late_days));
  ok(att.total_hours > 7.5 && att.total_hours < 8.5, 'الساعات محسوبة من السيرفر', String(att.total_hours));
  ok(r1.out.payroll.currency === 'EGP' && r1.out.payroll.total === 9000, 'إجمالي المرتبات من hr_payroll', JSON.stringify(r1.out.payroll));
  ok(Array.isArray(r1.out.leaves) && r1.out.leaves.length >= 1, 'الإجازات جوه التقرير');
  await throwsCode(() => call(U.hr, 'reports?from=2026-12-31&to=2026-12-01', 'GET'), 400, 'from بعد to → 400');
  await throwsCode(() => call(U.hr, 'reports', 'GET'), 400, 'من غير from/to → 400');
  await throwsCode(() => call(U.emp, 'reports?' + WIN, 'GET'), 403, 'موظف عادي على التقارير → 403');

  // ---------- ٢) الإجازات ----------
  const r2 = await call(U.hr, 'leaves?' + WIN, 'GET');
  ok(r2.code === 200 && r2.out.length === 1 && r2.out[0].kind === 'سنوية', 'GET /api/hr/leaves بيرجّع الإجازة');
  ok(r2.out[0].taken_days === 3 && r2.out[0].balance_days === 18, 'المأخوذ ٣ والباقي ١٨ من رصيد hr_pay', JSON.stringify(r2.out[0]));
  const r2b = await call(U.emp, 'leaves?' + WIN, 'GET');
  ok(r2b.code === 200 && r2b.out.length === 1, 'الموظف بيشوف رصيده هو بس (مش إجازات غيره)');

  // ---------- ٣) الشفتات (535) ----------
  const mine = await call(U.emp, 'attendance/mine?' + WIN, 'GET');
  ok(mine.code === 200 && mine.out.length === 2, 'GET /api/hr/attendance/mine بيرجّع سجل الموظف');
  const today = mine.out.find((x) => x.open);
  ok(!!today, 'الشفت المفتوح ظاهر بـopen=true');
  ok(mine.out.every((x) => x.place === 'المقر' || x.place === ''), 'المكان جاي من hr_sites');
  await throwsCode(() => call(U.emp, 'attendance', 'POST', { action: 'in' }), 409, 'شفت مفتوح بالفعل → 409');
  await throwsCode(() => call(U.emp, 'attendance', 'POST', { action: 'x' }), 400, 'action غلط → 400');
  const outR = await call(U.emp, 'attendance', 'POST', { action: 'out', lat: 30.1, lon: 31.2 });
  ok(outR.code === 200 && outR.out.ok && outR.out.record.out_at, 'POST خروج بيرجّع ok + السجل مقفول');
  await throwsCode(() => call(U.emp, 'attendance', 'POST', { action: 'out' }), 409, 'خروج من غير شفت مفتوح → 409');
  const inR = await call(U.emp, 'attendance', 'POST', { action: 'in', lat: 30.1, lon: 31.2, place: 'المقر' });
  ok(inR.code === 200 && inR.out.record.in_at, 'دخول جديد بعد الإغلاق شغال');
  ok(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(String(inR.out.record.in_at)), 'الوقت ISO محلي من السيرفر', inR.out.record.in_at);

  // ---------- ٤) مهام الموظف (536) ----------
  db.prepare("INSERT INTO hr_tasks(title,assignee,status,priority,due_at) VALUES('زيارة عميل','EM-002','مفتوحة','عالية','2026-12-20')").run();
  db.prepare("INSERT INTO hr_tasks(title,assignee,status,priority) VALUES('تقرير مبيعات','EM-003','قيد التنفيذ','متوسطة')").run();
  const t1 = await call(U.emp, 'employee-tasks', 'GET');
  ok(t1.code === 200 && t1.out.length === 1 && t1.out[0].assignee === 'EM-002', 'الموظف بيشوف مهامه بس');
  ok(t1.out[0].id === '1' && t1.out[0].assignee_name === 'أحمد', 'شكل الرد مطابق للعقد (id · assignee_name)', JSON.stringify(t1.out[0]));
  const t2 = await call(U.hr, 'employee-tasks', 'GET');
  ok(t2.code === 200 && t2.out.length === 2, 'المدير/HR بيشوف الكل');
  await throwsCode(() => call(U.emp, 'employee-tasks/2', 'PUT', { status: 'مكتملة' }), 403, 'موظف بيعدّل مهمة مش بتاعته → 403');
  const upd = await call(U.emp, 'employee-tasks/1', 'PUT', { status: 'قيد التنفيذ' });
  ok(upd.code === 200 && upd.out.ok, 'الموظف بيحرّك مهامه (قيد التنفيذ)');
  await throwsCode(() => call(U.emp, 'employee-tasks/1', 'PUT', { status: 'خلاص' }), 400, 'حالة غير مقبولة → 400');
  await throwsCode(() => call(U.hr, 'employee-tasks/99', 'PUT', { status: 'مكتملة' }), 404, 'مهمة مش موجودة → 404');
  const done = await call(U.hr, 'employee-tasks/1', 'PUT', { status: 'مكتملة' });
  ok(done.code === 200, 'المدير بيعتمد الإكمال');
  await throwsCode(() => call(U.hr, 'employee-tasks/1', 'PUT', { status: 'مفتوحة' }), 409, 'الرجوع من مكتملة → 409');

  // ---------- ٥) إدارة الموظفين (534) ----------
  const e1 = await call(U.hr, 'employees', 'GET');
  ok(e1.code === 200 && e1.out.length === 3, 'GET /api/hr/employees بيرجّع الموظفين');
  const one = e1.out.find((x) => x.employee === 'EM-002');
  ok(one && one.account === 'emp1' && one.active === true && one.hr_officer === false, 'شكل الرد مطابق للعقد (الربط من users.employee)', JSON.stringify(one));
  await throwsCode(() => call(U.hr, 'employees/EM-003', 'PATCH', { active: false }), 403, 'HR مش أدمن: التعطيل → 403');
  const off = await call(U.adm, 'employees/EM-003', 'PATCH', { active: false });
  ok(off.code === 200 && off.out.ok, 'الأدمن بيعطّل موظف');
  ok(db.prepare("SELECT active FROM users WHERE employee='EM-003'").get().active === 0, 'التعطيل اتسجل فعلًا (مفيش DELETE)');
  await throwsCode(() => call(U.adm, 'employees/EM-003', 'PATCH', { account: 'nope@x' }), 400, 'حساب مش موجود → 400');
  const link = await call(U.adm, 'employees/EM-003', 'PATCH', { account: 'emp2' });
  ok(link.code === 200, 'ربط الحساب شغال');
  const unlink = await call(U.adm, 'employees/EM-003', 'PATCH', { account: '' });
  ok(unlink.code === 200 && !db.prepare("SELECT id FROM users WHERE employee='EM-003'").get(), 'account فاضي = فك الربط (مفيش مستخدم مربوط بالموظف)');
  await throwsCode(() => call(U.adm, 'employees/EM-999', 'PATCH', { active: false }), 404, 'موظف مش موجود → 404');

  // ---------- ٦) الراوتر ----------
  const other = await call(U.hr, '../users', 'GET');
  ok(other.handled === false, 'أي مسار مش hr بيرجع false (مش بيعترض)');
  ok(!/DELETE/.test(require('node:fs').readFileSync(path.join(__dirname, '..', 'hrv1.js'), 'utf8').split('async function route')[1] || ''), 'مفيش DELETE في الراوتر');

  console.log(fails ? `\n${fails} فشل` : '\nكله نجح');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.stack)); process.exit(1); });
