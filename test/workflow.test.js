'use strict';
// ============================================================================
// اختبار شاشة «سير العمل» — من غير سيرفر ومن غير قاعدة حقيقية.
//   node test/workflow.test.js
// بيبني قاعدة SQLite مؤقتة بجدول tasks (البنود اللي auto_key بتاعها plan:<رقم>)،
// وبيتأكد من: الحالة من proof_kind · الفلاتر الخمسة · العدّادات · البحث بالرقم والاسم ·
// آخر تحديث · التحميل على دفعات · القراءة فقط · وربط الشاشة (سيرفر + قايمة + راوت + كتالوج الإنجليزي).
// قرار المالك 19 ديسمبر: tasks هو المصدر الوحيد — dev_plan مرجع خطة وdev_plan_proof سجل تاريخي.
// ============================================================================
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const WF = require('../workflow');
const GO = require('../gateof');

let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };

// ---------- قاعدة مؤقتة بنفس أعمدة tasks المستخدمة ----------
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'workflow-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
db.exec(`CREATE TABLE tasks (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, title TEXT, project TEXT, assignee TEXT, due TEXT, priority TEXT, status TEXT, details TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, plan_item INTEGER, plan_label TEXT, dept TEXT, proof_url TEXT, proof_at TEXT, reject_reason TEXT, auto_key TEXT, origin_source TEXT, origin_ref TEXT, proof_kind TEXT, reviewer_name TEXT, reviewed_at TEXT, review_note TEXT, review_state TEXT, approved_by TEXT, approved_at TEXT, approval_note TEXT)`);

// 2026-12-19 (CI): workflow.js بيقرا task_proofs في الاستعلام — الفيكستشر ماكانش بيعمل الجدول
db.exec("CREATE TABLE IF NOT EXISTS task_proofs (id INTEGER PRIMARY KEY AUTOINCREMENT, task_id INTEGER, task_code TEXT, kind TEXT, ref TEXT, note TEXT, at TEXT, by TEXT)");
const ins = db.prepare('INSERT INTO tasks(code,auto_key,plan_item,title,status,priority,dept,details,proof_kind,proof_url,proof_at,review_state,reviewer_name,reviewed_at,approved_by,approved_at,review_note,reject_reason,origin_ref,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
ins.run('PL-1', 'plan:1', 1, 'بوليصة الشحن', 'جديدة', 'عالية', 'الأمن', '', 'none', '', '', 'متراجعتش', '', '', '', '', '', '', '', '2026-12-18T08:00:00.000Z');
ins.run('PL-2', 'plan:2', 2, 'شاشة سير العمل', 'مكتملة', 'متوسطة', 'التطوير', '', 'proof', 'https://example.com/screen', '2026-12-14T09:00:00.000Z', 'اتمراجعت', 'مراجع', '2026-12-15T09:00:00.000Z', 'المالك', '2026-12-16T09:00:00.000Z', 'الدليل واضح', '', 'dev_plan_proof:11', '2026-12-12T10:00:00.000Z');
ins.run('PL-3', 'plan:3', 3, 'ترخيص الشاحنة إلزامي', 'جديدة', 'عالية', 'القانوني', '', 'pending_review', 'license.png', '2026-12-16T09:00:00.000Z', 'بانتظار المراجعة', '', '', '', '', '', '', 'dev_plan_proof:12', '2026-12-11T10:00:00.000Z');
ins.run('PL-4', 'plan:4', 4, 'أول ١٠ نقلات بفلوس', 'جديدة', 'متوسطة', 'التشغيل', '', 'none', '', '', 'مرفوضة', '', '', '', '', '', 'محتاج إثبات أفضل', '', '2026-12-09T10:00:00.000Z');
ins.run('PL-5', 'plan:5', 5, 'تحسين نصوص الواجهة', 'جديدة', 'متوسطة', 'التصميم', '', 'none', '', '', 'متراجعتش', '', '', '', '', '', '', '', '2026-12-08T10:00:00.000Z');
ins.run('PL-6', 'plan:6', 6, 'تشغيل المستودع اليومي', 'قيد التنفيذ', 'عالية', 'التشغيل', '', 'none', '', '', 'متراجعتش', '', '', '', '', '', '', '', '2026-12-13T10:00:00.000Z');
ins.run('PL-7', 'plan:7', 7, 'شاشة المستندات', 'بانتظار الاعتماد', 'متوسطة', 'التطوير', '', 'pending_approval', 'https://example.com/docs', '2026-12-17T11:00:00.000Z', 'اتمراجعت', 'مراجع', '2026-12-17T12:00:00.000Z', '', '', 'اتمراجعت', '', 'dev_plan_proof:13', '2026-12-14T10:00:00.000Z');

const D = { db };
const run = (o) => WF.build(D, Object.assign({ gateOf: GO.gateOf, gateLabel: GO.GATE_LABEL }, o || {}));
const rowOf = (d, id) => d.rows.find((r) => r.id === id);
const ids = (d) => d.rows.map((r) => r.id).join(',');

// ---------- ١) الحالة من proof_kind ----------
// 2026-12-19: القاعدة الحالية «مفيش مقفول من غير دليل مسجّل» — لازم صفوف دليل فعلية للبنود اللي عليها proof/pending
try { const ip = db.prepare("INSERT INTO task_proofs(task_code,kind,ref,note,at,by) VALUES(?,?,?,?,?,?)");
  ip.run('PL-2','file','https://example.com/screen','لقطة الشاشة','2026-12-14T09:00:00.000Z','reviewer');
  ip.run('PL-3','file','license.png','لقطة الترخيص','2026-12-16T09:00:00.000Z','reviewer');
  ip.run('PL-7','file','approve.png','لقطة الاعتماد','2026-12-17T09:00:00.000Z','reviewer'); } catch (e) { console.log('seed proofs:', e.message); }
const all = run({});
ok(all.filter === 'all', 'الفلتر الافتراضي = الكل (كل البنود)', all.filter);
ok(all.counts.total === 7, 'كل بنود الخطة ظاهرة', all.counts.total);
ok(all.shown === 7, 'كل البنود بترجع في صفحة واحدة لو العدد صغير', all.shown);
ok(rowOf(all, 1).status === 'open' && rowOf(all, 1).status_label === 'مفتوح', 'بند من غير إثبات = مفتوح');
ok(rowOf(all, 2).status === 'closed' && rowOf(all, 2).status_label === 'مقفول بدليل', 'إثبات معتمد = مقفول بدليل');
ok(rowOf(all, 3).status === 'waiting' && rowOf(all, 3).status_label === 'مستني مراجعة', 'إثبات بانتظار المراجعة = مستني مراجعة');
ok(rowOf(all, 4).status === 'open', 'إثبات مرفوض = رجع مفتوح');
ok(rowOf(all, 7).status === 'waiting' && rowOf(all, 7).status_label === 'مستني اعتماد', 'اتمراجعت وبانتظار الاعتماد = مستني اعتماد');
ok(WF.stateOf('none') === 'open' && WF.stateOf('proof', 1) === 'closed' && WF.stateOf('operational', 1) === 'closed' && WF.stateOf('pending_review', 1) === 'waiting' && WF.stateOf('pending_approval', 1) === 'waiting', 'دالة الحالة لوحدها');
ok(WF.stateOf('حاجة غريبة') === 'open' && WF.stateOf('proof') === 'open', 'نوع دليل غير معروف بيتعامل كـ«مفتوح» مش كـ«مقفول»');

// ---------- ٢) «بدليل» و«بلا دليل» ----------
ok(rowOf(all, 1).has_proof === false, 'بند من غير إثبات: بلا دليل');
ok(rowOf(all, 3).has_proof === true, 'بند بإثبات (حتى لو مستني): عنده دليل');
ok(rowOf(all, 7).has_proof === true, 'بند بانتظار الاعتماد: عنده دليل');
ok(all.counts.with_proof === 3 && all.counts.no_proof === 4, 'عدّاد بدليل/بلا دليل صح', JSON.stringify(all.counts));

// ---------- ٣) الفلاتر ----------
const nodoc = run({ filter: 'nodoc' });
ok(ids(nodoc) === '1,4,5,6', 'فلتر بلا دليل', ids(nodoc));
const waiting = run({ filter: 'waiting' });
ok(ids(waiting) === '3,7', 'فلتر بانتظار المراجعة/الاعتماد', ids(waiting));
const closed = run({ filter: 'closed' });
ok(ids(closed) === '2', 'فلتر مقفول بدليل', ids(closed));
const blocking = run({ filter: 'blocking' });
ok(ids(blocking) === '1,4,6,3,7', 'فلتر بيمنع الإطلاق (المفتوح الأول ثم المستني)', ids(blocking));
ok(blocking.counts.blocking === 5, 'عدد اللي بيمنع الإطلاق = 5', blocking.counts.blocking);
ok(!rowOf(all, 2).blocking && rowOf(all, 1).blocking && rowOf(all, 6).blocking, 'علامة blocking: المقفول لأ، والواقف على بوابة آه');
ok(rowOf(all, 1).gate === 'legal' && rowOf(all, 1).gate_label === 'جاهز قانونيًا', 'البوابة مستنتجة من الكلام ومسمّاة');
ok(rowOf(all, 6).gate === 'ops', 'بوابة التشغيل مستنتجة من العنوان');
ok(!rowOf(all, 5).gate, 'بند مش على أي بوابة');

// ---------- ٤) العدّادات ----------
ok(all.counts.open === 4 && all.counts.waiting === 2 && all.counts.closed === 1, 'عدّاد الحالات صح', JSON.stringify(all.counts));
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
ok(rowOf(all, 1).updated_at === '2026-12-18T08:00:00.000Z', 'آخر تحديث = تاريخ تحديث البند');
ok(rowOf(all, 3).updated_at === '2026-12-16T09:00:00.000Z', 'آخر تحديث = تاريخ الإثبات لو أحدث من البند');
ok(rowOf(all, 7).updated_at === '2026-12-17T12:00:00.000Z', 'آخر تحديث = تاريخ المراجعة لو الأحدث');
ok(rowOf(all, 5).updated_at === '2026-12-08T10:00:00.000Z', 'من غير إثبات: تاريخ تحديث البند');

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
const pr = WF.proofsOf(D, 2);
ok(pr.length === 1 && pr[0].url === 'https://example.com/screen', 'دليل البند بيرجع اللينك');
ok(WF.proofsOf(D, 3)[0].review_status === 'مستني مراجعة', 'حالة الدليل ظاهرة في القايمة');
ok(WF.proofsOf(D, 1).length === 0, 'بند من غير إثباتات = قايمة فاضية');
ok(WF.proofsOf(D, 999).length === 0, 'بند مش موجود = قايمة فاضية');

// ---------- ٩) قراءة فقط + المصدر ----------
const before = db.prepare('SELECT COUNT(*) n FROM tasks').get().n;
run({ filter: 'all', q: 'شاشة' });
ok(db.prepare('SELECT COUNT(*) n FROM tasks').get().n === before, 'الشاشة مش بتكتب في البنود');
const wfSrc = fs.readFileSync(path.join(__dirname, '..', 'workflow.js'), 'utf8');
ok(!/\b(INSERT|UPDATE|DELETE|DROP|ALTER)\b/i.test(wfSrc), 'workflow.js مفيهوش أي كتابة على القاعدة');
ok(/FROM tasks/.test(wfSrc), 'المصدر الوحيد للبنود هو tasks');
ok(!/FROM dev_plan\b/.test(wfSrc) && !/FROM dev_plan_proof/.test(wfSrc), 'مفيش قراءة مباشرة من dev_plan أو dev_plan_proof');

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
const _sysK = ((app.match(/\['النظام',\s*\[([^\]]*)\]/) || [])[1] || '').split(',').map(x => x.trim().replace(/^'|'$/g, ''));
ok(_sysK.slice(0, 2).join('|') === 'docs|workflow', 'الشاشة جوه قسم «النظام»', _sysK.slice(0, 3));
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
