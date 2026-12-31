'use strict';
// اختبار طبقة المساعد التنفيذية (UJ-AI-4 · 5 · 6.1 · 7 · 8) — من غير أي اتصال بالسيرفر.
//   node test/assist2.test.js
const { DatabaseSync } = require('node:sqlite');
const A2 = require('../assist2');

let fails = 0;
const ok = (c, label, extra) => { if (!c) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };
const eq = (g, w, label) => ok(String(g) === String(w), label, `متوقع ${w} · طلع ${g}`);

// ---------- قاعدة مؤقتة في الذاكرة ----------
const db = new DatabaseSync(':memory:');
db.exec("CREATE TABLE employees(code TEXT PRIMARY KEY, name TEXT)");
db.exec("CREATE TABLE tasks(id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, title TEXT, assignee TEXT, due TEXT, priority TEXT, details TEXT, related TEXT, origin_source TEXT, origin_ref TEXT)");
db.exec("CREATE TABLE parties(code TEXT PRIMARY KEY, name TEXT)");
db.exec("CREATE TABLE interactions(id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, date TEXT, party TEXT, type TEXT, summary TEXT)");
// 2026-12-21: trucks مفيهاش user_id في السكيما الحقيقية (اللي بيستخدم user_id هو جداول assist_log/assist_reports)
db.exec("CREATE TABLE trucks(code TEXT PRIMARY KEY, head_plate TEXT, owner1 TEXT, owner2 TEXT, supplier TEXT, agent TEXT)");
db.exec("CREATE TABLE drivers(code TEXT PRIMARY KEY, name TEXT, user_id INTEGER)");
db.prepare('INSERT INTO employees(code,name) VALUES(?,?)').run('EM-1', 'سامي');
db.prepare('INSERT INTO parties(code,name) VALUES(?,?)').run('PT-1', 'شركة النور');
db.prepare('INSERT INTO trucks(code,head_plate,owner1) VALUES(?,?,?)').run('TR-1', 'ط س 123', 'PT-1');

let settings = { lists: { task_priority: ['منخفضة', 'متوسطة', 'عالية'], contact_types: ['مكالمة', 'زيارة'] } };
const audits = []; const inserts = []; const notes = [];
const D = {
  db,
  getSettings: () => settings,
  setSetting: (k, v) => { settings = Object.assign({}, settings, { [k]: v }); },
  audit: (u, a, e, c, d) => audits.push({ u, a, e, c, d }),
  insert: (e, obj, user) => { const code = e === 'tasks' ? 'TK-1' : 'IN-1'; inserts.push({ e, obj, user, code }); return code; },
  now: () => new Date().toISOString()
};
// stub بيعمل زي notify.party الحقيقي: بيرجّع حسابات الطرف بمعرّفه، مش [5,6] لأي كود
const NT = { safe: (f) => f(), notify: (ids) => notes.push(ids), party: (code) => (code === 'PT-1' ? [5] : []) };
A2._use({ D, NT });

// ---------- x و api وهميين ----------
const u = { id: 1, username: 'admin1', role: 'admin' };
const x = { u, can: () => true, rows: () => [], today: '2026-12-20', api: null };
const api = {
  menu: () => ({ questions: [{ id: 'ops_active', q: 'العمليات الجارية', group: 'العمليات' }], guides: [] }),
  ask: (t) => ({ questions: [{ id: 'ops_active', q: 'العمليات الجارية' }], guides: [], results: [] }),
  answer: (id) => ({ id, title: 'العمليات الجارية', columns: ['العملية'], rows: [], total: 3, more: '#/operations' }),
  guide: () => null,
  questions: () => [{ id: 'ops_active', q: 'العمليات الجارية', g: 'العمليات' }]
};
let last = null;
const send = (res, code, body) => { last = { code, body }; return true; };
const nf = (m) => Object.assign(new Error(m || 'not found'), { status: 404 });
const readBody = async () => JSON.parse(readBody.body || '{}');
function ctxOf(p, method, body) { readBody.body = JSON.stringify(body || {}); return { req: {}, res: {}, url: new URL('http://x/api/' + p.join('/')), p, method, u, send, nf, readBody, x, api }; }

(async () => {
  // ---------- UJ-AI-6.1: الحدود ----------
  const L = A2.cfg().limits;
  eq(L.ask_per_hour, 60, 'الحد الافتراضي للأسئلة جاي من الإعدادات (60)');
  eq(L.action_per_hour, 10, 'الحد الافتراضي للإجراءات جاي من الإعدادات (10)');
  settings = Object.assign({}, settings, { assist: { limits: { ask_per_hour: 2, action_per_hour: 1, window_minutes: 60 }, log_retention_days: 180, sensitive_actions: ['money', 'delete', 'publish'] } });
  eq(A2.cfg().limits.ask_per_hour, 2, 'الحد بيتقرأ من الإعدادات لما تتغير (2)');
  await A2.route(ctxOf(['assist', 'ask'], 'GET'));
  await A2.route(ctxOf(['assist', 'ask'], 'GET'));
  let threw = null; try { await A2.route(ctxOf(['assist', 'ask'], 'GET')); } catch (e) { threw = e; }
  ok(threw && threw.status === 429, 'السؤال التالت بيرجع 429 بعد تعدّي الحد (2/ساعة)', threw && threw.message);
  eq(A2.history(u, 10).filter((r) => r.kind === 'ask').length, 2, 'السجل سجّل سؤالين بس (الثالث اتمنع)');

  // ---------- UJ-AI-7: السجل ----------
  const h = A2.history(u, 10);
  ok(h.length >= 2 && h[0].q === 'العمليات الجارية' || h[0].q === '', 'السجل بيرجّع آخر حركات المستخدم', JSON.stringify(h[0] || {}));
  eq(A2.logList({ user: 'admin1' }).length, 2, 'قايمة السجل للإدارة بتفلتر بالمستخدم');
  const row0 = A2.logList({ user: 'admin1' })[0];
  ok(row0 && row0.username === 'admin1' && row0.role === 'admin', 'السجل محفوظ بمين عمل السؤال (اسم ودور)', JSON.stringify(row0));
  ok(row0 && !isNaN(Date.parse(row0.at)), 'السجل محفوظ بامتى (وقت صالح)', row0 && row0.at);
  threw = null; try { await A2.route(ctxOf(['assist', 'log', 'delete'], 'POST')); } catch (e) { threw = e; }
  ok(threw && threw.status === 404, 'المساعد مالوش مسار يمسح السجل');
  threw = null; try { await A2.route(Object.assign(ctxOf(['assist', 'log'], 'GET'), { u: { id: 5, username: 'op1', role: 'operations' } })); } catch (e) { threw = e; }
  ok(threw && threw.status === 403, 'سجل المحادثات للإدارة بس');

  // ---------- UJ-AI-8: مصدر الإجابة ----------
  last = null; await A2.route(ctxOf(['assist', 'answer', 'ops_active'], 'GET'));
  const ans = last.body;
  ok(Array.isArray(ans.sources) && ans.sources.length >= 3, 'الإجابة فيها مصادر', JSON.stringify(ans.sources));
  ok(ans.sources.some((s) => s.kind === 'table' && /العمليات/.test(s.ar)), 'المصدر بيقول البيانات بالعربي: العمليات');
  ok(!ans.sources.some((x) => /^[a-z_]+$/.test(String(x.ref || '')) && x.kind === 'table'), 'اسم الجدول الداخلي مش ظاهر في النص (صفر كود داخلي)');
  ok(ans.sources.some((s) => s.kind === 'screen' && s.link === '#/operations'), 'المصدر بيقول الشاشة و رابطها');
  ok(ans.sources.some((s) => s.kind === 'as_of' && s.value), 'المصدر فيه وقت الحساب');
  eq(ans.sources.find((s) => s.kind === 'count').value, 3, 'المصدر فيه عدد الصفوف المحسوبة (3)');
  // إجابة من غير بيانات: مفيش صف → الإجابة بتقول «مش عندي بيانات»
  api.answer = (id) => id === 'ops_none' ? { id, title: 'مفيش', columns: [], rows: [], total: 0 } : { id, title: 'العمليات الجارية', columns: ['العملية'], rows: [], total: 3, more: '#/operations' };
  last = null; await A2.route(ctxOf(['assist', 'answer', 'ops_none'], 'GET'));
  ok(last.body.sources.some((s) => s.kind === 'none' && /مش عندي بيانات/.test(s.ar)), 'إجابة من غير بيانات بتقول «مش عندي بيانات»');

  // ---------- UJ-AI-4: الإجراءات ----------
  settings = Object.assign({}, settings, { assist: { limits: { ask_per_hour: 2, action_per_hour: 1, window_minutes: 60 }, log_retention_days: 180, sensitive_actions: ['money', 'delete', 'publish'] } });
  last = null; await A2.route(ctxOf(['assist', 'actions'], 'GET'));
  ok(last.body.actions.some((a) => a.id === 'task_create'), 'قايمة الإجراءات فيها إنشاء مهمة');
  // معاينة الأول: مفيش كتابة
  last = null; await A2.route(ctxOf(['assist', 'action', 'task_create'], 'POST', { title: 'كلّم العميل', assignee: 'EM-1' }));
  ok(last.body.need_confirm === true && last.body.done !== true, 'أول نداء بيرجّع معاينة ومش بينفّذ');
  eq(inserts.length, 0, 'المعاينة ماعملتش أي صف');
  // تنفيذ بعد التأكيد
  last = null; await A2.route(ctxOf(['assist', 'action', 'task_create'], 'POST', { title: 'كلّم العميل', assignee: 'EM-1', confirm: true }));
  ok(last.body.done === true && last.body.code === 'TK-1', 'التأكيد بينفّذ ويرجّع كود المهمة', JSON.stringify(last.body));
  eq(inserts.length, 1, 'اتعمل صف مهمة واحد');
  eq(inserts[0].obj.origin_source, 'المساعد', 'المهمة متسجلة إنها جاية من المساعد');
  // الحد: إجراء تاني في نفس الساعة = 429
  threw = null; try { await A2.route(ctxOf(['assist', 'action', 'task_create'], 'POST', { title: 'تاني', assignee: 'EM-1', confirm: true })); } catch (e) { threw = e; }
  ok(threw && threw.status === 429, 'الإجراء التاني في نفس الساعة اتمنع (429)', threw && threw.message);
  // إجراء حساس ممنوع
  settings = Object.assign({}, settings, { assist: { limits: { ask_per_hour: 60, action_per_hour: 10, window_minutes: 60 }, log_retention_days: 180, sensitive_actions: ['money', 'delete', 'publish', 'docs'] } });
  threw = null; try { A2.actionRun(x, 'doc_request', { entity: 'trucks', code: 'TR-1', kind: 'التأمين' }, false); } catch (e) { threw = e; }
  ok(threw && threw.status === 403, 'إجراء حساس (docs) ممنوع على المساعد');
  // UJ-AI-6.1: مفيش تنفيذ تلقائي — كل إجراء لازم تأكيد صريح، مهما كانت البيانات كاملة
  settings = Object.assign({}, settings, { assist: { limits: { ask_per_hour: 600, action_per_hour: 600, window_minutes: 60 }, log_retention_days: 180, sensitive_actions: ['money', 'delete', 'publish'] } });
  const PP = { title: 'مهمة', assignee: 'EM-1', party: 'PT-1', type: 'مكالمة', summary: 'ملخص', entity: 'trucks', code: 'TR-1', kind: 'التأمين' };
  const before = inserts.length;
  for (const a of A2.ACTIONS) { const r = A2.actionRun(x, a.id, PP, false); ok(r && r.need_confirm === true && !r.done, 'إجراء ' + a.id + ' بيرجّع معاينة بس من غير تأكيد'); }
  eq(inserts.length, before, 'ولا إجراء اتنفّذ من غير تأكيد (صفر كتابة)');
  // صنف فلوس/حذف/إرسال لبره: مرفوض دايمًا، حتى لو الإعدادات مفيهاش الصنف وحتى مع تأكيد
  for (const cls of ['money', 'delete', 'send', 'external']) ok(A2.hardBlocked({ id: 'x_' + cls, cls }), 'صنف ' + cls + ' محظور ثابت (مش من الإعدادات)');
  settings = Object.assign({}, settings, { assist: { limits: { ask_per_hour: 600, action_per_hour: 600, window_minutes: 60 }, log_retention_days: 180, sensitive_actions: [] } });
  let paidRan = false;
  A2.ACTIONS.push({ id: 'pay_out', ar: 'تحويل مبلغ', cls: 'money', need: () => true, params: [], run: () => { paidRan = true; return {}; } });
  threw = null; try { A2.actionRun(x, 'pay_out', {}, true); } catch (e) { threw = e; }
  ok(threw && threw.status === 403, 'إجراء مالي مرفوض حتى مع تأكيد وإعدادات فاضية', threw && threw.message);
  ok(!paidRan, 'الإجراء المالي ماتنفّذش');
  A2.ACTIONS.pop();
  // طلب مستند شغّال لما يبقى مش حساس
  settings = Object.assign({}, settings, { assist: { limits: { ask_per_hour: 60, action_per_hour: 10, window_minutes: 60 }, log_retention_days: 180, sensitive_actions: ['money', 'delete', 'publish'] } });
  const dr = A2.actionRun(x, 'doc_request', { entity: 'trucks', code: 'TR-1', kind: 'التأمين', note: 'ناقص' }, true);
  ok(dr.done && dr.request_id > 0, 'طلب المستند اتعمل واتسجل', JSON.stringify(dr));
  eq(dr.notified, 1, 'الحساب المرتبط بالعربية اتبلّغ (1)');
  ok(audits.some((a) => a.a === 'doc_request'), 'طلب المستند اتكتب في audit');

  // ---------- فشل الإشعار مايسكتش: السبب في الصف وفي الرد ----------
  A2._use({ D, NT: { safe: (f) => f(), notify: () => { throw new Error('قناة الإشعار مقفولة'); }, party: () => [5] } });
  const dr2 = A2.actionRun(x, 'doc_request', { entity: 'trucks', code: 'TR-1', kind: 'الرخصة' }, true);
  eq(dr2.notified, 0, 'الإشعار اللي وقع مابيدّعيش إنه اتبعت');
  ok(/قناة الإشعار مقفولة/.test(String(dr2.notify_error || '')), 'سبب فشل الإشعار رجع في الرد', JSON.stringify(dr2));
  const row2 = db.prepare('SELECT notify_error FROM assist_doc_requests WHERE id=?').get(dr2.request_id);
  ok(row2 && /قناة الإشعار مقفولة/.test(String(row2.notify_error || '')), 'سبب فشل الإشعار اتكتب في صف الطلب', JSON.stringify(row2));
  A2._use({ D, NT: { safe: (f) => f(), notify: () => {}, party: () => [] } });
  const dr3 = A2.actionRun(x, 'doc_request', { entity: 'trucks', code: 'TR-1', kind: 'الرخصة' }, true);
  eq(dr3.notified, 0, 'مفيش حساب مربوط = صفر مستلمين');
  ok(/مفيش حساب مربوط/.test(String(dr3.notify_error || '')), 'سبب عدم وجود مستلم اتكتب في الرد', JSON.stringify(dr3));
  A2._use({ D, NT });
  last = null; await A2.route(ctxOf(['assist', 'doc-requests'], 'GET'));
  const dq = last && last.body;
  ok(dq && dq.rows.length >= 3, 'شاشة طلبات المستندات بترجّع الطلبات', JSON.stringify(dq && dq.count));
  ok(dq && dq.rows.some((r) => /قناة الإشعار مقفولة/.test(String(r.notify_error || ''))), 'سبب فشل الإشعار ظاهر في شاشة الطلبات');
  const ctxPortal = Object.assign({}, ctxOf(['assist', 'doc-requests'], 'GET'), { u: { id: 77, username: 'p1', role: 'portal' } });
  threw = null; try { await A2.route(ctxPortal); } catch (e) { threw = e; }
  ok(threw && threw.status === 403, 'شاشة الطلبات ممنوعة على بوابة العملاء (403)');

  // ---------- UJ-AI-5: تقرير لكل دور ----------
  const rep = A2.report({ u: { id: 2, username: 'op1', role: 'operations' }, can: (e) => e === 'operations' || e === 'trucks', rows: (e) => e === 'operations' ? [{ code: 'OP-1', status: 'في الطريق', delivery_date: '2026-12-19', start_date: '2026-12-18', truck: 'TR-1' }] : [{ code: 'TR-1' }, { code: 'TR-2' }], today: '2026-12-20' });
  ok(rep.sections.some((s) => s.title === 'العمليات'), 'تقرير التشغيل فيه قسم العمليات');
  const opsSec = rep.sections.find((s) => s.title === 'العمليات');
  eq(opsSec.lines.find((l) => l.ar === 'متأخرة عن التسليم').value, 1, 'التقرير حسب المتأخر صح (1)');
  eq(rep.sections.find((s) => s.title === 'الأسطول').lines.find((l) => l.ar === 'عربيات فاضية').value, 1, 'التقرير حسب الفاضي صح (1)');
  ok(rep.actions.length >= 1, 'التقرير فيه الإجراءات المتاحة للدور');
  const rep2 = A2.report({ u: { id: 3, username: 'sales1', role: 'sales' }, can: () => false, rows: () => [], today: '2026-12-20' });
  ok(!rep2.sections.some((s) => s.title === 'الأسطول'), 'دور المبيعات مش بيشوف تقرير الأسطول');

  // ---------- مدة الاحتفاظ ----------
  db.prepare("INSERT INTO assist_log(at,user_id,username,role,kind,q) VALUES(?,?,?,?,?,?)").run('2020-01-01T00:00:00.000Z', 9, 'old', 'admin', 'ask', 'قديم');
  const cut = A2.prune();
  ok(cut >= 1, 'السجل القديم اتمسح حسب مدة الاحتفاظ', String(cut));

  console.log(fails ? `\nFAILED (${fails})` : '\nكل الاختبارات نجحت');
  process.exit(fails ? 1 : 0);
})();
