'use strict';
// اختبار سجل التذاكر ورضا العميل (csdesk.js) — node test/csdesk.test.js
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(Math.abs((+g) - (+w)) <= 0.011, l, `متوقع ${w} · طلع ${g}`);
const same = (g, w, l) => ok(String(g) === String(w), l, `متوقع ${w} · طلع ${g}`);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'csdesk-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
// 2026-12-21: operations مفيهاش client ولا client_name — الموديول نفسه بيـJOIN على offers/parties (csdesk.js:140).
// الفيكستشر بقى على نفس الموديل بدل أعمدة مخترعة.
db.exec(`CREATE TABLE operations (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, offer TEXT, status TEXT, start_date TEXT, delivery_date TEXT, is_test INTEGER DEFAULT 0);
CREATE TABLE offers (code TEXT PRIMARY KEY, client TEXT);
CREATE TABLE parties (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, name TEXT);`);
db.prepare('INSERT INTO parties(code,name) VALUES(?,?)').run('C-1', 'شركة أ');
db.prepare('INSERT INTO offers(code,client) VALUES(?,?)').run('OF-1', 'C-1');
const io = db.prepare('INSERT INTO operations(code,offer,status,start_date,delivery_date,is_test) VALUES(?,?,?,?,?,0)');
io.run('OP-1', 'OF-1', 'تم التسليم', '2026-12-01', '2026-12-02');
io.run('OP-2', 'OF-1', 'تم التسليم', '2026-12-03', '2026-12-04');
io.run('OP-3', 'OF-1', 'جاري التنفيذ', '2026-12-10', '');

const settings = { kpi: { ticket_sla_hours: 48, satisfaction_target: 4 } };
const S = require('../csdesk').setDb({ db, getSettings: () => settings, setSetting: (k, v) => { settings[k] = v; }, noTest: () => '' });
S.ensure();

const t = S.createTicket({ party: 'C-1', operation: 'OP-1', subject: 'تأخير في التسليم', category: 'تأخير تسليم', priority: 'عالية' }, { username: 'cs1' });
ok(t.ok, 'فتح تذكرة');
same(t.code, 'TK-001', 'كود التذكرة');
ok(t.due_at, 'مهلة التذكرة محسوبة من الإعدادات', t.due_at);
let err = null; try { S.createTicket({ subject: '  ' }, { username: 'x' }); } catch (e) { err = e.message; }
ok(err && /اكتب موضوع/.test(err), 'تذكرة من غير موضوع مرفوضة', err);
let l = S.tickets({});
eq(l.summary.total, 1, 'عدد التذاكر');
eq(l.summary.open, 1, 'المفتوحة');
same(l.rows[0].party_name, 'شركة أ', 'اسم العميل على التذكرة');
err = null; try { S.updateTicket('TK-001', { status: 'تم الحل' }, { username: 'cs1' }); } catch (e) { err = e.message; }
ok(err && /حل مكتوب/.test(err), 'إغلاق من غير حل مرفوض', err);
const u1 = S.updateTicket('TK-001', { status: 'تحت المعالجة', assignee: 'cs2' }, { username: 'cs1' });
same(u1.status, 'تحت المعالجة', 'تغيير حالة التذكرة');
const u2 = S.updateTicket('TK-001', { status: 'تم الحل', resolution: 'اتصلنا بالعميل واعتذرنا' }, { username: 'cs1' });
same(u2.status, 'تم الحل', 'إغلاق بحل');
l = S.tickets({});
eq(l.summary.closed, 1, 'المقفولة');
eq(l.summary.open, 0, 'مفيش مفتوحة');
ok(!!l.rows[0].first_response_at, 'وقت أول رد مسجّل');
ok(!!l.rows[0].closed_at, 'وقت الإغلاق مسجّل');
eq(S.tickets({ status: 'تم الحل' }).rows.length, 1, 'فلترة بالحالة');
ok(S.updateTicket('TK-999', { status: 'جديد' }) === null, 'تذكرة غير موجودة = null');

const s1 = S.recordSatisfaction({ operation: 'OP-1', party: 'C-1', score: 5, comment: 'خدمة ممتازة' }, { username: 'cs1' });
ok(s1.ok, 'تسجيل تقييم رضا');
same(s1.code, 'CS-001', 'كود التقييم');
const s2 = S.recordSatisfaction({ operation: 'OP-1', party: 'C-1', score: 3 }, { username: 'cs1' });
same(s2.code, 'CS-001', 'تقييم تاني لنفس النقلة بيحدّث مش بيكرر');
err = null; try { S.recordSatisfaction({ operation: 'OP-1', score: 9 }, {}); } catch (e) { err = e.message; }
ok(err && /من ١ لـ٥/.test(err), 'تقييم خارج المدى مرفوض', err);
err = null; try { S.recordSatisfaction({ score: 4 }, {}); } catch (e) { err = e.message; }
ok(err && /اختار النقلة/.test(err), 'تقييم من غير نقلة مرفوض', err);
S.invite('OP-2', { username: 'cs1' });
const sat = S.satisfaction('2026-12');
eq(sat.count, 1, 'عدد التقييمات');
eq(sat.avg, 3, 'متوسط الرضا');
eq(sat.delivered, 2, 'النقلات المنفّذة في الشهر');
eq(sat.response_rate, 50, 'نسبة الاستجابة = ١ تقييم / ٢ نقلة');
eq(sat.invited, 1, 'عدد الدعوات المفتوحة');
same(sat.status, 'bad', 'الحالة: أقل من الهدف');
eq(sat.distribution.length, 5, 'توزيع ١..٥');
eq(sat.distribution.find((d) => d.score === 3).n, 1, 'توزيع التقييم ٣');
eq(sat.clients.length, 1, 'الرضا لكل عميل');
eq(sat.clients[0].avg, 3, 'متوسط رضا العميل');
eq(sat.trend.length, 6, 'اتجاه ٦ شهور');
const sm = S.summary('2026-12');
eq(sm.tickets.total, 1, 'الملخص: تذاكر');
eq(sm.satisfaction.avg, 3, 'الملخص: رضا');

try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { }
console.log(fails ? `\nFAIL ${fails}` : '\nOK csdesk all checks');
process.exit(fails ? 1 : 0);
