'use strict';
// ============================================================================
// test/p197-truck-maint-km.test.js — بند ١٩٧: صيانة العربية بالكيلومترات (FM-33)
//   node test/p197-truck-maint-km.test.js
// ============================================================================
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const { DatabaseSync } = require('node:sqlite');

let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };
const eq = (g, w, label) => ok(+g === +w, label, `متوقع ${w} · طلع ${g}`);

const DIR = fs.mkdtempSync(path.join(os.homedir(), '.p197-'));
const db = new DatabaseSync(':memory:');
db.exec(`CREATE TABLE operations (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, truck TEXT, odo_end REAL, delivery_date TEXT, start_date TEXT, created_at TEXT, is_test INTEGER DEFAULT 0)`);
db.exec(`CREATE TABLE audit (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, user TEXT, action TEXT, entity TEXT, code TEXT, detail TEXT)`);
db.exec(`CREATE TABLE settings (k TEXT PRIMARY KEY, v TEXT)`);
const op = db.prepare('INSERT INTO operations(code,truck,odo_end,delivery_date,start_date,created_at) VALUES(?,?,?,?,?,?)');
op.run('OP-1', 'T-100', 95000, '2026-12-01', '2026-11-28', '2026-11-27');
op.run('OP-2', 'T-100', 104500, '2026-12-15', '2026-12-12', '2026-12-11');   // آخر قراءة للعداد
op.run('OP-3', 'T-200', 5000, '2026-12-10', '2026-12-08', '2026-12-07');

const settings = {};
const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
stub('../db', {
  DATA_DIR: DIR, db, now: () => '2026-12-18T01:00:00.000Z', getSettings: () => settings, setSetting: (k, v) => { settings[k] = v; },
  getRow: () => null, bump: () => {}, audit: (u, a, e, c, d) => db.prepare('INSERT INTO audit(at,user,action,entity,code,detail) VALUES(?,?,?,?,?,?)').run('x', u, a, e, c, JSON.stringify(d)),
  noTest: () => '', prepare: (q) => db.prepare(q), db2: db,
});
let T;
try { T = require('../truckmaint'); }
catch (e) { console.log('✗ تحميل truckmaint فشل: ' + (e && e.message)); process.exit(1); }

// ---------- ١) العداد من النقلات ----------
eq(T.odoOf('T-100'), 104500, 'عداد العربية = آخر قراءة عدّاد في نقلاتها (١٠٤٬٥٠٠)');
eq(T.odoOf('T-200'), 5000, 'عداد عربية تانية ٥٬٠٠٠');
ok(T.odoOf('T-999') === null, 'عربية من غير نقلات: عداد مش معروف (مش صفر)');

// ---------- ٢) الدورية من الإعدادات ----------
const iv = T.intervals();
eq(iv['زيت وفلاتر'], 10000, 'دورية الزيت الافتراضية ١٠٬٠٠٠ كم');
settings.maint_intervals = { 'زيت وفلاتر': 15000 };
eq(T.intervals()['زيت وفلاتر'], 15000, 'الدورية بتتغير من الإعدادات');
settings.maint_intervals = { 'زيت وفلاتر': 10000, 'فرامل': 20000 };

// ---------- ٣) أول مرة: مفيش صيانة مسجلة ----------
const s0 = T.status('T-100');
eq(s0.items.length, 2, 'نوعين صيانة في الحالة');
ok(s0.items.every(x => x.never === true && x.due === false), 'من غير سجل: معلّمة «لسه مسجلتش» ومش مستحقة تلقائيًا');
eq(s0.due.length, 0, 'مفيش مستحق قبل أول تسجيل');

// ---------- ٤) تسجيل صيانة ----------
const r1 = T.log({ truck: 'T-100', kind: 'زيت وفلاتر', at_km: 100000 }, 'mech');
eq(r1.next_km, 110000, 'تسجيل زيت عند ١٠٠٬٠٠٠ → الصيانة الجاية عند ١١٠٬٠٠٠');
const s1 = T.status('T-100');
const oil1 = s1.items.find(x => x.kind === 'زيت وفلاتر');
eq(oil1.remaining_km, 5500, 'الباقي على الزيت ٥٬٥٠٠ كم');
ok(oil1.due === false, 'الزيت مش مستحق لسه');
ok(s1.items.find(x => x.kind === 'فرامل').never === true, 'الفرامل لسه من غير سجل');

// ---------- ٥) لما العداد يعدي الموعد: مستحقة ----------
T.log({ truck: 'T-100', kind: 'زيت وفلاتر', at_km: 110000 }, 'mech');
op.run('OP-4', 'T-100', 121000, '2026-12-17', '2026-12-16', '2026-12-15');
const s2 = T.status('T-100');
const oil2 = s2.items.find(x => x.kind === 'زيت وفلاتر');
eq(oil2.next_km, 120000, 'بعد التسجيل التاني: الجاية عند ١٢٠٬٠٠٠');
eq(oil2.remaining_km, -1000, 'العداد ١٢١٬٠٠٠ → فات ١٬٠٠٠ كم');
ok(oil2.due === true, 'الزيت مستحق (فات الموعد)');
ok(s2.due.includes('زيت وفلاتر'), 'قايمة المستحق فيها الزيت');
ok(s2.items[0].kind === 'زيت وفلاتر', 'المستحق بيطلع أول الحالة');

// ---------- ٦) قايمة المستحق على كل العربيات ----------
const dl = T.dueList();
ok(dl.length === 1 && dl[0].truck === 'T-100', 'قايمة المستحق فيها عربية واحدة بس', JSON.stringify(dl.map(x => x.truck)));

// ---------- ٧) الحمايات ----------
let threw = 0;
try { T.log({ truck: 'T-100', kind: 'زيت وفلاتر', at_km: 90000 }, 'x'); } catch (e) { threw++; }
ok(threw === 1, 'عداد أقل من آخر صيانة: مرفوض');
threw = 0;
try { T.log({ truck: 'T-100', kind: 'نوع مش موجود', at_km: 120000 }, 'x'); } catch (e) { threw++; }
ok(threw === 1, 'نوع صيانة غير معروف: مرفوض');
threw = 0;
try { T.log({ truck: '', kind: 'فرامل', at_km: 1000 }, 'x'); } catch (e) { threw++; }
ok(threw === 1, 'من غير كود عربية: مرفوض');
threw = 0;
try { T.log({ truck: 'T-999', kind: 'فرامل', at_km: '' }, 'x'); } catch (e) { threw++; }
ok(threw === 1, 'عربية من غير قراءة عدّاد ومن غير at_km: مرفوض برسالة واضحة');

// ---------- ٨) التسجيل في التدقيق ----------
const aud = db.prepare("SELECT COUNT(*) n FROM audit WHERE action='truck_maint_log'").get().n;
ok(aud >= 2, 'كل تسجيل صيانة بيتسجل في التدقيق', 'العدد: ' + aud);

try { db.close(); fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
console.log(fails ? `\n${fails} فشل` : '\nكله نجح');
process.exit(fails ? 1 : 0);
