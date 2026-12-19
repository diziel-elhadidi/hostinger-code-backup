'use strict';
// ============================================================================
// اختبار شاشة «سير العمل» — من غير سيرفر ومن غير قاعدة حقيقية.
//   node test/workflow.test.js
// بيبني قاعدة SQLite مؤقتة بنفس جداول dev_plan وdev_plan_proof وdev_plan_hist،
// وبيتأكد من: الحالة من الدليل · الفلاتر الخمسة · العدّادات · البحث بالرقم والاسم ·
// آخر تحديث · التحميل على دفعات · القراءة فقط · وربط الشاشة (سيرفر + قايمة + راوت + كتالوج الإنجليزي).
// ============================================================================
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const WF = require('../workflow');
const GO = require('../gateof');

let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };

// ---------- قاعدة مؤقتة بنفس أعمدة الجداول الحقيقية ----------
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'workflow-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
db.exec(`CREATE TABLE dev_plan (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, status TEXT NOT NULL, pct INTEGER NOT NULL DEFAULT 0, pct_set INTEGER NOT NULL DEFAULT 0, owner TEXT, owner_kind TEXT, note TEXT, ref TEXT, updated_by TEXT, updated_at TEXT, created_at TEXT, phase INTEGER NOT NULL DEFAULT 0, deployed_at TEXT, dept TEXT, depends_on TEXT, plan_id INTEGER NOT NULL DEFAULT 1, gate TEXT)`);
db.exec(`CREATE TABLE dev_plan_proof (id INTEGER PRIMARY KEY AUTOINCREMENT, plan_id INTEGER NOT NULL, kind TEXT NOT NULL, title TEXT, url TEXT, name TEXT, mime TEXT, size INTEGER, stored TEXT, review_status TEXT NOT NULL DEFAULT 'بانتظار المراجعة', review_by TEXT, review_at TEXT, review_note TEXT, by TEXT, at TEXT)`);
db.exec(`CREATE TABLE dev_plan_hist (id INTEGER PRIMARY KEY AUTOINCREMENT, item_id INTEGER NOT NULL, at TEXT NOT NULL, by TEXT, action TEXT NOT NULL, field TEXT, before TEXT, after TEXT)`);

const plan = db.prepare('INSERT INTO dev_plan(id,title,status,owner,owner_kind,note,gate,updated_at) VALUES(?,?,?,?,?,?,?,?)');
plan.run(1, 'بوليصة الشحن', 'قيد التنفيذ', 'وكيل التطوير والاختبار', 'ذكاء اصطناعي', '', null, '2026-12-10T10:00:00.000Z');
plan.run(2, 'شاشة سير العمل', 'منفذ', 'وكيل التطوير والاختبار', 'ذكاء اصطناعي', '', null, '2026-12-12T10:00:00.000Z');
plan.run(3, 'ترخيص الشاحنة إلزامي', 'تحت الرفع', 'وكيل التطوير والاختبار', 'ذكاء اصطناعي', '', null, '2026-12-11T10:00:00.000Z');
plan.run(4, 'أول ١٠ نقلات بفلوس', 'جديد', 'المالك', 'شخص', '', null, '2026-12-09T10:00:00.000Z');
plan.run(5, 'تحسين نصوص الواجهة', 'جديد', 'وكيل التصميم', 'ذكاء اصطناعي', '', null, '2026-12-08T10:00:00.000Z');
plan.run(6, 'بند بلا كلمات بوابة', 'قيد التنفيذ', 'وكيل التشغيل', 'ذكاء اصطناعي', '', 'ops', '2026-12-13T10:00:00.000Z');
plan.run(7, 'شاشة المستندات', 'منفذ', 'وكيل التطوير والاختبار', 'ذكاء اصطناعي', '', null, '2026-12-14T10:00:00.000Z');

const proof = db.prepare('INSERT INTO dev_plan_proof(plan_id,kind,title,url,name,review_status,review_by,review_at,by,at) VALUES(?,?,?,?,?,?,?,?,?,?)');
proof.run(2, 'link', 'تجربة الشاشة', 'https://example.com/screen', null, 'تمت المراجعة', 'مراجع', '2026-12-15T09:00:00.000Z', 'وكيل', '2026-12-14T09:00:00.000Z');
proof.run(3, 'file', 'صورة الترخيص', null, 'license.png', 'بانتظار المراجعة', null, null, 'وكيل', '2026-12-16T09:00:00.000Z');
proof.run(4, 'link', 'دليل مرفوض', 'https://example.com/bad', null, 'مرفوض: محتاج إثبات أفضل', 'مراجع', '2026-12-15T09:00:00.000Z', 'وكيل', '2026-12-15T08:00:00.000Z');
proof.run(7, 'link', 'دليل قديم', 'https://example.com/old', null, 'تمت المراجعة', 'مراجع', '2026-12-15T09:00:00.000Z', 'وكيل', '2026-12-14T11:00:00.000Z');
proof.run(7, 'link', 'دليل جديد', 'https://example.com/new', null, 'بانتظار المراجعة', null, null, 'وكيل', '2026-12-17T11:00:00.000Z');

db.prepare('INSERT INTO dev_plan_hist(item_id,at,by,action,field,before,after) VALUES(?,?,?,?,?,?,?)').run(1, '2026-12-18T08:00:00.000Z', 'وكيل', 'تعديل', 'الحالة', 'جديد', 'قيد التنفيذ');

const D = { db };
const run = (o) => WF.build(D, Object.assign({ gateOf: GO.gateOf, gateLabel: GO.GATE_LABEL }, o || {}));
const rowOf = (d, id) => d.rows.find((r) => r.id === id);
const ids = (d) => d.rows.map((r) => r.id).join(',');

// ---------- ١) الحالة من الدليل ----------
const all = run({});
ok(all.filter === 'all', 'الفلتر الافتراضي = الكل (كل البنود)', all.filter);
ok(all.counts.total === 7, 'كل البنود ظاهرة', all.counts.total);
ok(all.shown === 7, 'كل البنود بترجع في صفحة واحدة لو العدد صغير', all.shown);
ok(rowOf(all, 1).status === 'open' && rowOf(all, 1).status_label === 'مفتوح', 'بند من غير إثبات = مفتوح');
ok(rowOf(all, 2).status === 'closed' && rowOf(all, 2).status_label === 'مقفول بدليل', 'إثبات معتمد = مقفول بدليل');
ok(rowOf(all, 3).status === 'waiting' && rowOf(all, 3).status_label === 'مستني مراجعة', 'إثبات بانتظار المراجعة = مستني مراجعة');
ok(rowOf(all, 4).status === 'open', 'إثبات مرفوض لوحده = مفتوح');
ok(rowOf(all, 7).status === 'closed', 'معتمد + بانتظار = مقفول بدليل (المعتمد بيكسب)');
ok(WF.statusOf([]) === 'open' && WF.statusOf([{ review_status: 'تمت المراجعة' }]) === 'closed' && WF.statusOf([{ review_status: 'بانتظار المراجعة' }]) === 'waiting', 'دالة الحالة لوحدها');

// ---------- ٢) «بدليل» و«بلا دليل» ----------
ok(rowOf(all, 1).has_proof === false, 'بند من غير إثبات: بلا دليل');
ok(rowOf(all, 3).has_proof === true, 'بند بإثبات (حتى لو مستني): عنده دليل');
ok(rowOf(all, 4).has_proof === true, 'الإثبات المرفوض برضه دليل مسجّل');
ok(all.counts.with_proof === 4 && all.counts.no_proof === 3, 'عدّاد بدليل/بلا دليل صح', JSON.stringify(all.counts));

// ---------- ٣) الفلاتر ----------
const nodoc = run({ filter: 'nodoc' });
ok(ids(nodoc) === '1,5,6', 'فلتر بلا دليل', ids(nodoc));
const waiting = run({ filter: 'waiting' });
ok(ids(waiting) === '3', 'فلتر بانتظار مراجعة', ids(waiting));
const closed = run({ filter: 'closed' });
ok(ids(closed) === '2,7', 'فلتر مقفول بدليل', ids(closed));
const blocking = run({ filter: 'blocking' });
ok(ids(blocking) === '1,4,6,3', 'فلتر بيمنع الإطلاق (المفتوح الأول ثم المستني)', ids(blocking));
ok(blocking.counts.blocking === 4, 'عدد اللي بيمنع الإطلاق = 4', blocking.counts.blocking);
ok(!rowOf(all, 2).blocking && rowOf(all, 1).blocking && rowOf(all, 6).blocking, 'علامة blocking: المقفول لأ، والواقف على بوابة آه');
ok(rowOf(all, 1).gate === 'legal' && rowOf(all, 1).gate_label === 'جاهز قانونيًا', 'البوابة مستنتجة من الكلام ومسمّاة');
ok(rowOf(all, 6).gate === 'ops', 'البوابة من العمود زي ما هي');
ok(!rowOf(all, 5).gate, 'بند مش على أي بوابة');

// ---------- ٤) العدّادات ----------
ok(all.counts.open === 4 && all.counts.waiting === 1 && all.counts.closed === 2, 'عدّاد الحالات صح', JSON.stringify(all.counts));
ok(all.counts.total === all.counts.with_proof + all.counts.no_proof, 'الإجمالي = بدليل + بلا دليل');

// ---------- ٥) البحث بالرقم والاسم ----------
const sNum = run({ q: '3' });
ok(sNum.shown === 1 && sNum.rows[0].id === 3, 'البحث برقم 3 يرجّع بند 3', ids(sNum));
const sCode = run({ q: 'PL-0006' });
ok(sCode.shown === 1 && sCode.rows[0].id === 6, 'البحث بالكود PL-0006 يرجّع بند ٦', ids(sCode));
const sTitle = run({ q: 'ترخيص' });
ok(sTitle.shown === 1 && sTitle.rows[0].id === 3, 'البحث بالاسم العربي يرجّع البند', ids(sTitle));
const sNorm = run({ q: 'بوليصة' });
ok(sNorm.shown === 1 && sNorm.rows[0].id === 1, 'البحث بيتجاهل فرق الهمزة/التاء', ids(sNorm));
ok(run({ q: 'كلمة مش موجودة خالص' }).shown === 0, 'بحث من غير نتيجة بيرجع فاضي');
ok(run({ filter: 'blocking', q: 'شاشة سير العمل' }).shown === 0, 'البحث جوه الفلتر مش بيرجّع بند برّا الفلتر');

// ---------- ٦) آخر تحديث ----------
ok(rowOf(all, 1).updated_at === '2026-12-18T08:00:00.000Z', 'آخر تحديث = أحدث حركة في سجل التعديلات');
ok(rowOf(all, 3).updated_at === '2026-12-16T09:00:00.000Z', 'آخر تحديث = تاريخ الإثبات لو أحدث من البند');
ok(rowOf(all, 5).updated_at === '2026-12-08T10:00:00.000Z', 'من غير إثبات ولا سجل: تاريخ تحديث البند');

// ---------- ٧) الترتيب والتحميل على دفعات ----------
ok(all.rows[0].status === 'open' && all.rows[all.rows.length - 1].status === 'closed', 'الترتيب: المفتوح الأول والمقفول الآخر');
const p1 = run({ limit: 2 });
ok(p1.rows.length === 2 && p1.matched === 7 && p1.next_offset === 2, 'الدفعة الأولى: صفين وnext_offset=2', JSON.stringify({ n: p1.rows.length, next: p1.next_offset }));
const p2 = run({ limit: 2, offset: 2 });
ok(p2.rows.length === 2 && p2.next_offset === 4 && p2.rows[0].id !== p1.rows[0].id, 'الدفعة التانية بتكمل من غير تكرار');
const p4 = run({ limit: 2, offset: 6 });
ok(p4.rows.length === 1 && p4.next_offset === null, 'آخر دفعة: صف واحد ومفيش next');
ok(run({ limit: 999 }).limit === 200, 'حد أقصى 200 صف في الطلب');
const paged = [].concat(p1.rows, p2.rows, run({ limit: 2, offset: 4 }).rows, p4.rows).map((r) => r.id).sort((a, b) => a - b);
ok(paged.join(',') === '1,2,3,4,5,6,7', 'كل البنود بتتجاب على دفعات من غير ما يضيع بند', paged.join(','));

// ---------- ٨) دليل بند واحد ----------
const pr = WF.proofsOf(D, 7);
ok(pr.length === 2 && pr[0].id > pr[1].id, 'إثباتات البند بترجع الأحدث الأول');
ok(pr[0].review_status === 'بانتظار المراجعة', 'حالة الإثبات ظاهرة في القايمة');
ok(WF.proofsOf(D, 999).length === 0, 'بند من غير إثباتات = قايمة فاضية');

// ---------- ٩) قراءة فقط ----------
const before = db.prepare('SELECT COUNT(*) n FROM dev_plan').get().n;
run({ filter: 'all', q: 'شاشة' });
ok(db.prepare('SELECT COUNT(*) n FROM dev_plan').get().n === before, 'الشاشة مش بتكتب في البنود');
const wfSrc = fs.readFileSync(path.join(__dirname, '..', 'workflow.js'), 'utf8');
ok(!/\b(INSERT|UPDATE|DELETE|DROP|ALTER)\b/i.test(wfSrc), 'workflow.js مفيهوش أي كتابة على القاعدة');

// ---------- ١٠) الربط: السيرفر والقايمة والراوت والكتالوج ----------
const ROOT = path.join(__dirname, '..');
const server = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok(/if \(p\[0\] === 'workflow'\)/.test(server), 'السيرفر فيه راوت workflow');
ok(/سير العمل للمالك والأدمن والمراجع/.test(server), 'صلاحية الراوت: المالك والأدمن والمراجع');
ok(/require\('\.\/workflow'\)/.test(server) && /require\('\.\/gateof'\)/.test(server), 'الراوت بيستخدم workflow.js وgateof.js');
ok(/url\.searchParams\.get\('limit'\)/.test(server) && /url\.searchParams\.get\('offset'\)/.test(server), 'الراوت بيقرا limit/offset للتحميل على دفعات');
const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
ok(/else if \(k === 'workflow'/.test(app), 'الراوت في الواجهة موجود');
ok(/\['workflow', 'سير العمل'\]/.test(app), 'الشاشة في القايمة باسم «سير العمل»');
ok(/'النظام', \['docs', 'workflow'/.test(app), 'الشاشة جوه قسم «النظام»');
ok(/m\.user\.role === 'reviewer' \? \['dashboard','workflow'/.test(app), 'المراجع شايف الشاشة');
const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
ok(/<script src="\/workflow\.js\?v=/.test(html), 'ملف الشاشة متحمّل في index.html');
const ui = fs.readFileSync(path.join(ROOT, 'public', 'workflow.js'), 'utf8');
for (const k of ['بلا دليل', 'بانتظار مراجعة', 'مقفول بدليل', 'بيمنع الإطلاق', 'عرض المزيد', 'التوثيق']) ok(ui.includes(k), 'الواجهة فيها: ' + k);
ok(/const PAGE = 100/.test(ui) && /offset=/.test(ui), 'الواجهة بتحمّل على دفعات');
const i18n = fs.readFileSync(path.join(ROOT, 'public', 'i18n-en.js'), 'utf8');
for (const k of ['"سير العمل"', '"بيمنع الإطلاق"', '"مقفول بدليل"', '"مستني مراجعة"', '"بلا دليل"', '"التوثيق"', '"آخر تحديث"', '"الرقم"', '"المسؤول"', '"إجمالي {}"', '"بدليل {}"', '"عرض المزيد"']) {
  ok(i18n.includes(k + ':'), 'ترجمة إنجليزي: ' + k);
}
const devplan = fs.readFileSync(path.join(ROOT, 'devplan.js'), 'utf8');
ok(/require\('\.\/gateof'\)/.test(devplan) && /GATE_RULES, gateOf/.test(devplan), 'devplan.js بياخد البوابات من gateof.js (بدون تكرار)');

try { db.close(); } catch (e) {}
try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {}
console.log(fails ? '\nFAILED: ' + fails : '\nتمام: 0 فشل');
process.exit(fails ? 1 : 0);
