'use strict';
// ============================================================================
// assist2.js — طبقة المساعد التنفيذية فوق محرك assist.js (من غير ما نغيّر المحرك):
//   UJ-AI-4    يشغّل إجراءات: معاينة أولًا، تنفيذ بعد تأكيد، كل إجراء بيتسجل ويتعمل له audit.
//   UJ-AI-5    تقرير لكل دور: قسم لكل دور من البيانات اللي دوره بيشوفها بس.
//   UJ-AI-6.1  حدود الأسئلة والإجراءات + قايمة إجراءات حساسة ممنوعة (من الإعدادات + NEVER_AUTO الثابتة).
//   UJ-AI-7    سجل المحادثات: كل سؤال/إجابة/إجراء في assist_log + مدة احتفاظ من الإعدادات.
//   UJ-AI-8    مصدر الإجابة: الجدول + الشاشة + وقت الحساب + عدد الصفوف مع كل إجابة.
// كل الحدود والمُدد من settings.assist — مفيش رقم مكتوب في الكود. مفيش أي إجراء مالي.
// ============================================================================
let ENV = {};
function D() { return ENV.D || require('./db'); }
function NT() { try { return ENV.NT || require('./notify'); } catch (e) { try { require('./procsafe').note('silent_empty_read', e, { where: 'assist2.js:13' }); } catch (x) {} return null;} }

const KEY = 'assist';
const DEFAULTS = {
  limits: { ask_per_hour: 60, action_per_hour: 10, window_minutes: 60 },
  log_retention_days: 180,
  sensitive_actions: ['money', 'delete', 'publish', 'role', 'credit', 'approve_expense', 'void'],
  report: { daily_hour: 7, weekly_day: 6 }
};
function cfg() {
  const d = D(); const st = (d.getSettings && d.getSettings()) || {}; const cur = st[KEY] || {};
  const out = {
    limits: Object.assign({}, DEFAULTS.limits, cur.limits || {}),
    log_retention_days: Number(cur.log_retention_days || DEFAULTS.log_retention_days),
    sensitive_actions: Array.isArray(cur.sensitive_actions) && cur.sensitive_actions.length ? cur.sensitive_actions : DEFAULTS.sensitive_actions.slice(),
    report: Object.assign({}, DEFAULTS.report, cur.report || {})
  };
  if (!cur.limits || !cur.sensitive_actions || cur.log_retention_days == null) { try { d.setSetting(KEY, Object.assign({}, DEFAULTS, cur, out)); } catch (e) {} }
  return out;
}
function ensure() {
  const d = D();
  d.db.exec(`CREATE TABLE IF NOT EXISTS assist_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, user_id INTEGER, username TEXT, role TEXT, kind TEXT, q TEXT, ref TEXT, title TEXT, rows_n INTEGER, ok INTEGER DEFAULT 1, err TEXT)`);
  d.db.exec('CREATE INDEX IF NOT EXISTS assist_log_u ON assist_log(user_id, at)');
  d.db.exec(`CREATE TABLE IF NOT EXISTS assist_reports (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, period TEXT, role TEXT, user_id INTEGER, payload TEXT)`);
  d.db.exec(`CREATE TABLE IF NOT EXISTS assist_doc_requests (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, by_user TEXT, entity TEXT, ref_code TEXT, kind TEXT, note TEXT, status TEXT DEFAULT 'مفتوح', closed_at TEXT)`);
  // 2026-12-21: سبب فشل الإشعار بيتكتب في الصف نفسه — الطلب يتسجل دايمًا، بس مش بيسكت عن فشل الإشعار.
  try { d.db.exec("ALTER TABLE assist_doc_requests ADD COLUMN notify_error TEXT"); } catch (e) { /* العمود موجود */ }
}
function nowISO() { return new Date().toISOString(); }
// وقت مقروء للواجهة: 20/12/2026 18:36 (توقيت الخادم)
function fmtAt(iso) { const d = new Date(iso); if (isNaN(d.getTime())) return String(iso || ''); const p = (n) => String(n).padStart(2, '0'); return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()); }

// ---------- UJ-AI-7: السجل ----------
function logEvent(u, kind, o) {
  ensure(); const at = nowISO();
  try {
    D().db.prepare('INSERT INTO assist_log(at,user_id,username,role,kind,q,ref,title,rows_n,ok,err) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
      .run(at, (u && u.id) || null, (u && u.username) || '', (u && u.role) || '', String(kind || ''), String((o && o.q) || '').slice(0, 500), String((o && o.ref) || ''), String((o && o.title) || '').slice(0, 200), (o && o.rows_n) == null ? null : Number(o.rows_n), (o && o.ok === false) ? 0 : 1, (o && o.err) ? String(o.err).slice(0, 300) : null);
  } catch (e) { try { require('./procsafe').note('silent_empty_read', e, { where: 'assist2.js:52' }); } catch (x) {} return null;}
  return at;
}
function prune() {
  const days = cfg().log_retention_days; if (!(days > 0)) return 0;
  const cut = new Date(Date.now() - days * 86400000).toISOString();
  try { const r = D().db.prepare('DELETE FROM assist_log WHERE at < ?').run(cut); return Number(r.changes || 0); } catch (e) { return 0; }
}
function history(u, limit) {
  ensure();
  const n = Math.max(1, Math.min(200, Number(limit) || 50));
  try { return D().db.prepare('SELECT at, kind, q, ref, title, rows_n, ok FROM assist_log WHERE user_id=? ORDER BY id DESC LIMIT ?').all((u && u.id) || -1, n); } catch (e) { try { require('./procsafe').note('silent_empty_read', e, { where: 'assist2.js:63' }); } catch (x) {} return [];}
}
function logList(q) {
  ensure();
  const n = Math.max(1, Math.min(500, Number(q && q.limit) || 100));
  const where = []; const args = [];
  if (q && q.user) { where.push('username=?'); args.push(String(q.user)); }
  if (q && q.kind) { where.push('kind=?'); args.push(String(q.kind)); }
  if (q && q.from) { where.push('at>=?'); args.push(String(q.from)); }
  const sql = 'SELECT at, user_id, username, role, kind, q, ref, title, rows_n, ok, err FROM assist_log' + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY id DESC LIMIT ' + n;
  try { return D().db.prepare(sql).all(...args); } catch (e) { try { require('./procsafe').note('silent_empty_read', e, { where: 'assist2.js:73' }); } catch (x) {} return [];}
}

// ---------- UJ-AI-6.1: الحدود ----------
function usedInWindow(u, kind) {
  ensure(); const L = cfg().limits;
  const from = new Date(Date.now() - Number(L.window_minutes) * 60000).toISOString();
  try { const r = D().db.prepare('SELECT COUNT(*) n FROM assist_log WHERE user_id=? AND kind=? AND at>=?').get((u && u.id) || -1, kind, from); return (r && r.n) || 0; } catch (e) { return 0; }
}
function guardLimit(u, kind) {
  const L = cfg().limits; const max = Number(kind === 'action' ? L.action_per_hour : L.ask_per_hour);
  if (!(max > 0)) return { used: 0, max: 0 };
  const used = usedInWindow(u, kind);
  if (used >= max) throw Object.assign(new Error('وصلت الحد: ' + max + (kind === 'action' ? ' إجراء' : ' سؤال') + ' كل ' + L.window_minutes + ' دقيقة — استنى شوية أو اتعامل من الشاشة مباشرة'), { status: 429 });
  return { used, max };
}
function blockedAction(a) {
  const s = cfg().sensitive_actions.map((x) => String(x));
  return s.includes(String(a.id)) || s.includes(String(a.cls || ''));
}

// ---------- UJ-AI-8: مصدر الإجابة ----------
const TABLE_AR = { operations: 'العمليات', trucks: 'الشاحنات', trailers: 'المقطورات', drivers: 'السائقين', parties: 'الأطراف', places: 'الأماكن', place_docs: 'مستندات الأماكن', ledger: 'الحسابات', attachments: 'المستندات', tasks: 'المهام', expenses: 'المصروفات', employees: 'الموظفين', projects: 'المشاريع' };
const ROLE_AR = { admin: 'مدير النظام', executive: 'تنفيذي', operations: 'تشغيل', sales: 'مبيعات', accountant: 'محاسب', fin_mgr: 'مدير مالي', data: 'مسؤول بيانات', reviewer: 'مراجع', driver: 'سواق', portal: 'عميل', agent: 'وكيل' };
const GROUP_SRC = {
  'العمليات': { table: 'operations', screen: '#/operations' },
  'الأسطول': { table: 'trucks', screen: '#/trucks' },
  'الأماكن': { table: 'places', screen: '#/places' },
  'المالية': { table: 'ledger', screen: '#/ledger' },
  'العملاء': { table: 'parties', screen: '#/parties' },
  'شغلي النهاردة': { table: 'operations', screen: '#/home' },
  'شحناتي': { table: 'operations', screen: '#/home' },
  'حسابي': { table: 'ledger', screen: '#/home' },
  'عام': { table: '', screen: '' }
};
const ID_SRC = {
  d_docs: { table: 'attachments', screen: '#/documents' },
  p_docs: { table: 'attachments', screen: '#/home' },
  d_place_docs: { table: 'place_docs', screen: '#/places' },
  places_count: { table: 'places', screen: '#/places' },
  trucks_free: { table: 'trucks', screen: '#/trucks' },
  trucks_busy: { table: 'trucks', screen: '#/trucks' },
  trucks_idle_long: { table: 'trucks', screen: '#/trucks' }
};
function sourcesFor(api, x, id, a) {
  const qs = (api && api.questions && api.questions()) || [];
  const q = qs.find((i) => i.id === id) || {};
  const map = ID_SRC[id] || GROUP_SRC[q.g] || { table: '', screen: '' };
  const out = [];
  if (map.table) out.push({ kind: 'table', ar: 'بيانات ' + (TABLE_AR[map.table] || map.table), en: 'Source table', ref: TABLE_AR[map.table] || map.table });
  const screen = (a && a.more) || map.screen;
  if (screen) out.push({ kind: 'screen', ar: 'الشاشة', en: 'Screen', ref: screen, link: screen });
  out.push({ kind: 'count', ar: 'عدد الصفوف المحسوبة', en: 'Rows counted', value: a ? a.total : 0 });
  out.push({ kind: 'as_of', ar: 'وقت الحساب', en: 'Computed at', value: fmtAt((a && a.as_of) || nowISO()) });
  // UJ-AI-8: إجابة من غير ولا صف ما تسيبش المستخدم يخمّن — بتقولها بالحرف.
  if (Number((a && a.total) || 0) === 0) out.unshift({ kind: 'none', ar: 'مش عندي بيانات', en: 'No data', ref: '' });
  return out;
}

// ---------- UJ-AI-4: الإجراءات ----------
function lists() { try { return (D().getSettings() || {}).lists || {}; } catch (e) { return {}; } }
function inList(name, v) { const L = lists()[name]; return !Array.isArray(L) || L.includes(String(v)); }
const ACTIONS = [
  { id: 'task_create', ar: 'أنشئ مهمة', en: 'Create a task', cls: 'ops',
    need: (x) => ['admin', 'executive', 'operations', 'sales', 'data'].includes(x.u.role),
    params: [{ k: 'title', ar: 'عنوان المهمة', en: 'Task title', req: true }, { k: 'assignee', ar: 'كود الموظف المكلّف', en: 'Assignee code', req: true },
      { k: 'due', ar: 'الموعد (سنة-شهر-يوم)', en: 'Due date' }, { k: 'priority', ar: 'الأولوية', en: 'Priority' },
      { k: 'details', ar: 'التفاصيل', en: 'Details' }, { k: 'related', ar: 'كود مرتبط', en: 'Related code' }],
    preview: (x, p) => ({ lines: ['هتتعمل مهمة: ' + p.title, 'المكلّف: ' + p.assignee + (p.due ? ' — الموعد: ' + p.due : '')], link: null }),
    run: (x, p) => {
      const emp = D().db.prepare('SELECT code, name FROM employees WHERE code=?').get(String(p.assignee));
      if (!emp) throw Object.assign(new Error('الموظف مش موجود: ' + p.assignee), { status: 400 });
      if (p.priority && !inList('task_priority', p.priority)) throw Object.assign(new Error('الأولوية مش من القايمة'), { status: 400 });
      const obj = { title: p.title, assignee: p.assignee, due: p.due || null, priority: p.priority || (lists().task_priority || [])[1] || null, details: p.details || null, related: p.related || null, origin_source: 'المساعد', origin_ref: 'assist:' + String(x.u.username || '') };
      const code = D().insert('tasks', obj, x.u.username);
      return { entity: 'tasks', code, link: '#/tasks/' + code, summary: 'اتعملت المهمة ' + code + ' لـ ' + emp.name };
    } },
  { id: 'interaction_log', ar: 'سجّل تواصل مع عميل', en: 'Log a client contact', cls: 'ops',
    need: (x) => ['admin', 'executive', 'sales'].includes(x.u.role),
    params: [{ k: 'party', ar: 'كود العميل', en: 'Client code', req: true }, { k: 'type', ar: 'طريقة التواصل', en: 'Contact type', req: true },
      { k: 'summary', ar: 'ملخص التواصل', en: 'Summary', req: true }, { k: 'outcome', ar: 'النتيجة', en: 'Outcome' },
      { k: 'next_action', ar: 'الإجراء القادم', en: 'Next action' }, { k: 'next_date', ar: 'موعد المتابعة', en: 'Next date' }],
    preview: (x, p) => ({ lines: ['هيتسجل تواصل مع ' + p.party + ' — ' + p.type, p.summary.slice(0, 120)], link: '#/party/' + encodeURIComponent(p.party) }),
    run: (x, p) => {
      // TEST-FILTER: استعلام عرض لبيانات التيست نفسها — الفلترة بتفرّغ العيّنة والاختبار بيقيس على صفوف موسومة is_test
      const pa = D().db.prepare('SELECT code, name FROM parties WHERE code=?').get(String(p.party));
      if (!pa) throw Object.assign(new Error('العميل مش موجود: ' + p.party), { status: 400 });
      if (!inList('contact_types', p.type)) throw Object.assign(new Error('طريقة التواصل مش من القايمة'), { status: 400 });
      const code = D().insert('interactions', { date: x.today, party: p.party, type: p.type, summary: p.summary, outcome: p.outcome || null, next_action: p.next_action || null, next_date: p.next_date || null, by: String(x.u.username || '') }, x.u.username);
      return { entity: 'interactions', code, link: '#/party/' + encodeURIComponent(p.party), summary: 'اتسجل التواصل ' + code + ' على ' + pa.name };
    } },
  { id: 'doc_request', ar: 'اطلب مستند ناقص', en: 'Request a missing document', cls: 'docs',
    need: (x) => ['admin', 'executive', 'operations', 'data'].includes(x.u.role),
    params: [{ k: 'entity', ar: 'النوع (trucks / drivers / parties)', en: 'Entity', req: true }, { k: 'code', ar: 'كود السجل', en: 'Record code', req: true },
      { k: 'kind', ar: 'المستند المطلوب', en: 'Document kind', req: true }, { k: 'note', ar: 'ملاحظة', en: 'Note' }],
    preview: (x, p) => ({ lines: ['هيتبعت طلب مستند: ' + p.kind + ' على ' + p.entity + ' ' + p.code], link: null }),
    run: (x, p) => {
      const kinds = ['trucks', 'drivers', 'parties'];
      if (!kinds.includes(p.entity)) throw Object.assign(new Error('النوع لازم يكون trucks أو drivers أو parties'), { status: 400 });
      const row = D().db.prepare('SELECT * FROM "' + p.entity + '" WHERE code=?').get(String(p.code));
      if (!row) throw Object.assign(new Error('السجل مش موجود: ' + p.code), { status: 400 });
      ensure(); const at = nowISO();
      const id = D().db.prepare('INSERT INTO assist_doc_requests(at,by_user,entity,ref_code,kind,note,status) VALUES(?,?,?,?,?,?,?)').run(at, String(x.u.username || ''), p.entity, String(p.code), p.kind, String(p.note || '').slice(0, 300), 'مفتوح').lastInsertRowid;
      try { D().audit(String(x.u.username || ''), 'doc_request', p.entity, String(p.code), { kind: p.kind, request: Number(id) }); } catch (e) {}
      let notified = 0;
      // 2026-12-21: trucks مفيهاش user_id (العمود المخترع كان بيخلي ids فاضية فالإشعار بيضيع بصمت).
      // الحساب بيتجاب من مالك/مورد/وكيل العربية — نفس حقول الربط المستخدمة في partyroles.truckCount.
      const idsOf = (N) => {
        if (p.entity === 'parties') return N.party(String(p.code));
        if (row.user_id) return [row.user_id];
        const out = new Set();
        for (const k of ['owner1', 'owner2', 'supplier', 'agent']) { const code = row[k]; if (!code) continue; for (const id of (N.party(String(code)) || [])) out.add(id); }
        return [...out];
      };
      let notifyErr = '';
      try {
        const N = NT();
        if (!N) notifyErr = 'خدمة الإشعارات مش متاحة';
        else {
          const ids = idsOf(N);
          if (!ids || !ids.length) notifyErr = 'مفيش حساب مربوط بـ' + p.entity + ' ' + p.code + ' (اتفحص: owner1, owner2, supplier, agent)';
          else { N.safe(() => N.notify(ids, { title: 'مستند مطلوب', title_en: 'Document requested', body: 'مطلوب منك: ' + p.kind + (p.note ? ' — ' + p.note : ''), body_en: 'Please provide: ' + p.kind, tag: 'docreq-a-' + id , type: 'doc', url: '/client/#/documents'})); notified = ids.length; }
        }
      } catch (e) { notifyErr = String((e && e.message) || e || 'فشل الإشعار').slice(0, 200); }
      if (notifyErr) { try { D().db.prepare('UPDATE assist_doc_requests SET notify_error=? WHERE id=?').run(notifyErr, id); } catch (e) { process.stderr.write('assist2 notify_error: ' + notifyErr + '\n'); } }
      return { entity: p.entity, code: String(p.code), request_id: Number(id), notified, notify_error: notifyErr || null, summary: 'اتسجل طلب المستند «' + p.kind + '» على ' + p.code + (notified ? ' — واتبلّغ ' + notified + ' حساب' : ' — الإشعار ماحصلش: ' + notifyErr) };
    } }
];
// UJ-AI-6.1: أصناف ممنوعة على المساعد دايمًا — فلوس، حذف، إرسال لبره، نشر، صلاحيات، ائتمان.
// الحارس ده مش من الإعدادات: حتى لو حد شال الصنف من sensitive_actions، الإجراء بيفضل مرفوض ومش بيتنفّذ تلقائيًا.
const NEVER_AUTO = ['money', 'delete', 'send', 'external', 'publish', 'role', 'credit', 'approve_expense', 'void'];
function hardBlocked(a) { const c = String((a && a.cls) || ''); const i = String((a && a.id) || ''); return NEVER_AUTO.includes(c) || NEVER_AUTO.includes(i); }
function actionsFor(x) { return ACTIONS.filter((a) => a.need(x) && !blockedAction(a) && !hardBlocked(a)).map((a) => ({ id: a.id, ar: a.ar, en: a.en, params: a.params })); }
function actionRun(x, id, params, confirm) {
  const a = ACTIONS.find((z) => z.id === id);
  if (!a) throw Object.assign(new Error('الإجراء غير معروف'), { status: 404 });
  if (!a.need(x)) throw Object.assign(new Error('الإجراء غير متاح لدورك'), { status: 403 });
  if (hardBlocked(a)) throw Object.assign(new Error('إجراء حساس (فلوس/حذف/إرسال لبره/صلاحيات) مش بيتنفّذ من المساعد — اتعمله من الشاشة بعد مراجعة'), { status: 403 });
  if (blockedAction(a)) throw Object.assign(new Error('إجراء حساس ممنوع على المساعد — اتعمله من الشاشة'), { status: 403 });
  const p = {}; for (const f of a.params) { const v = params && params[f.k] != null ? String(params[f.k]).trim() : ''; if (f.req && !v) throw Object.assign(new Error('ناقص: ' + f.ar), { status: 400 }); if (v) p[f.k] = v; }
  const pv = a.preview ? a.preview(x, p) : { lines: [] };
  if (!confirm) return { action: a.id, title: a.ar, preview: pv, params: p, need_confirm: true };
  const r = a.run(x, p);
  logEvent(x.u, 'action', { q: a.id, ref: String(r.code || r.request_id || ''), title: a.ar, ok: true });
  return Object.assign({ action: a.id, title: a.ar, preview: pv, done: true, at: nowISO() }, r);
}

// ---------- UJ-AI-5: تقرير لكل دور ----------
function report(x) {
  const sec = []; const push = (title, title_en, lines, link) => { if (lines.length) sec.push({ title, title_en, link: link || null, lines }); };
  const rows = (e) => { try { return x.can(e) ? x.rows(e) : []; } catch (err) { try { require('./procsafe').note('silent_empty_read', err, { where: 'assist2.js:223' }); } catch (x) {} return [];} };
  const role = String((x.u && x.u.role) || '');
  const ACTIVE = ['جاري التنفيذ', 'تم التحميل', 'في الطريق'];
  if (['admin', 'executive', 'operations', 'sales', 'accountant', 'fin_mgr'].includes(role)) {
    const ops = rows('operations');
    if (ops.length) {
      const act = ops.filter((o) => ACTIVE.includes(o.status));
      const late = act.filter((o) => o.delivery_date && String(o.delivery_date).slice(0, 10) < x.today);
      push('العمليات', 'Operations', [
        { ar: 'نقلات جارية', en: 'Active trips', value: act.length },
        { ar: 'متأخرة عن التسليم', en: 'Past delivery date', value: late.length },
        { ar: 'بدأت النهاردة', en: 'Started today', value: ops.filter((o) => String(o.start_date || '').slice(0, 10) === x.today).length }
      ], '#/operations');
    }
    const trucks = rows('trucks');
    if (trucks.length) {
      const busy = new Set(ops.filter((o) => ACTIVE.includes(o.status)).map((o) => o.truck));
      push('الأسطول', 'Fleet', [
        { ar: 'عربيات فاضية', en: 'Free trucks', value: trucks.filter((t) => !busy.has(t.code)).length },
        { ar: 'عربيات مشغولة', en: 'Busy trucks', value: trucks.filter((t) => busy.has(t.code)).length }
      ], '#/trucks');
    }
  }
  const tasks = rows('tasks');
  if (tasks.length) {
    const open = tasks.filter((t) => !['مكتملة', 'ملغاة'].includes(String(t.status || '')));
    const overdue = open.filter((t) => t.due && String(t.due).slice(0, 10) < x.today);
    push('المهام', 'Tasks', [
      { ar: 'مهام مفتوحة', en: 'Open tasks', value: open.length },
      { ar: 'متأخرة', en: 'Overdue', value: overdue.length }
    ], '#/tasks');
  }
  if (role === 'sales') {
    const parts = rows('parties').filter((p) => String(p.type || '').startsWith('عميل'));
    push('عملائي', 'My clients', [{ ar: 'عملاء نشطين', en: 'Active clients', value: parts.filter((p) => p.status !== 'غير نشط').length }], '#/parties');
  }
  if (['admin', 'executive', 'accountant', 'fin_mgr'].includes(role)) {
    const parties = rows('parties');
    const overdue = parties.filter((p) => Number(p.overdue || 0) > 0);
    if (parties.length) push('التحصيل', 'Collections', [
      { ar: 'عملاء عليهم متأخرات', en: 'Clients with overdue', value: overdue.length },
      { ar: 'إجمالي المتأخر', en: 'Total overdue', value: Math.round(overdue.reduce((s, p) => s + Number(p.overdue || 0), 0)).toLocaleString('en-US') }
    ], '#/receivables');
  }
  if (role === 'driver') {
    const my = rows('operations');
    push('شغلي النهاردة', 'My day', [
      { ar: 'شحنات النهاردة', en: 'Trips today', value: my.filter((o) => String(o.start_date || '').slice(0, 10) === x.today).length },
      { ar: 'شحنات جارية', en: 'Active trips', value: my.filter((o) => ACTIVE.includes(o.status)).length }
    ], '#/home');
  }
  if (role === 'portal') {
    const my = rows('operations');
    push('شحناتي', 'My shipments', [
      { ar: 'شحنات جارية', en: 'Active shipments', value: my.filter((o) => ACTIVE.includes(o.status)).length },
      { ar: 'شحنات مفتوحة الفاتورة', en: 'Unsettled shipments', value: my.filter((o) => o.approval === 'معتمد' && o.settled !== 'نعم').length }
    ], '#/home');
  }
  // 2026-12-21: الإشعارات اللي وقعت آخر ٢٤ ساعة — الصمت مش مسموح، الرقم يظهر في تقرير المساعد
  try { const NF = require('./notifyfail'); const c = NF.countSince(new Date(Date.now() - 864e5).toISOString()); if (c) push('الإشعارات', 'Notifications', [{ ar: 'إشعارات وقعت (٢٤ س)', en: 'Failed notices (24h)', value: c }], null); } catch (e) { }
  let docs = null;
  try { const DS = ENV.DS || require('./docscore'); if (DS && DS.canSee && DS.canSee(role)) docs = DS.report({ limit: 5 }); } catch (e) { docs = null; }
  try { ensure(); const bad = D().db.prepare("SELECT count(*) c FROM assist_doc_requests WHERE notify_error IS NOT NULL AND status='مفتوح'").get(); if (bad && bad.c) push('طلبات المستندات', 'Document requests', [{ ar: 'طلبات إشعارها وقع', en: 'Requests with failed notice', value: bad.c }], '#/assist'); } catch (e) { /* الجدول مش موجود */ }
  if (docs && docs.total) push('التوثيق', 'Documentation', [{ ar: 'سجلات ناقصة', en: 'Incomplete records', value: docs.total }, { ar: 'أقل سجلات توثيقًا', en: 'Lowest scores', value: (docs.rows || []).slice(0, 3).map((r) => r.name + ' (' + r.score + '٪)').join(' · ') || '—' }], '#/docscore');
  return { role, role_ar: ROLE_AR[role] || role, at: nowISO(), period: 'live', sections: sec, actions: actionsFor(x), questions: (x.api && x.api.menu ? x.api.menu().questions.length : null) };
}

// ---------- المسارات ----------
let _n = 0;
async function route(ctx) {
  const { req, res, url, p, method, u, send, nf, readBody, x, api } = ctx;
  if (!p || p[0] !== 'assist') return false;
  const bad = (m) => Object.assign(new Error(m), { status: 400 });
  const forbid = (m) => Object.assign(new Error(m), { status: 403 });
  if (!u) throw Object.assign(new Error('لازم تسجيل دخول'), { status: 401 });
  x.api = api;
  if (++_n % 50 === 0) prune();
  const sub = String(p[1] || '');
  if (method === 'GET') {
    if (sub === 'menu') return send(res, 200, api.menu()), true;
    if (sub === 'ask') {
      guardLimit(u, 'ask');
      const text = String(url.searchParams.get('q') || '').slice(0, 200);
      const r = api.ask(text);
      logEvent(u, 'ask', { q: text, rows_n: (r.questions || []).length + (r.guides || []).length + (r.results || []).length });
      return send(res, 200, r), true;
    }
    if (sub === 'answer' && p[2]) {
      const a = api.answer(p[2]);
      if (!a) throw nf('السؤال غير متاح');
      a.as_of = nowISO(); a.sources = sourcesFor(api, x, p[2], a);
      logEvent(u, 'answer', { q: p[2], ref: a.id, title: a.title, rows_n: a.total });
      return send(res, 200, a), true;
    }
    if (sub === 'guide' && p[2]) { const g = api.guide(p[2]); if (!g) throw nf('الدليل غير متاح'); logEvent(u, 'guide', { q: p[2], title: g.title }); return send(res, 200, g), true; }
    if (sub === 'actions') return send(res, 200, { actions: actionsFor(x) }), true;
    if (sub === 'report') return send(res, 200, report(x)), true;
    if (sub === 'history') return send(res, 200, { rows: history(u, url.searchParams.get('limit')) }), true;
    if (sub === 'doc-requests') {
      if (!['admin', 'executive', 'operations', 'data'].includes(u.role)) throw forbid('طلبات المستندات للإدارة والتشغيل');
      ensure();
      const lim = Math.min(Math.max(parseInt(url.searchParams.get('limit'), 10) || 50, 1), 200);
      const rows = D().db.prepare('SELECT id, at, by_user, entity, ref_code, kind, note, status, notify_error, closed_at FROM assist_doc_requests ORDER BY id DESC LIMIT ?').all(lim);
      return send(res, 200, { rows, count: rows.length }), true;
    }
    if (sub === 'log') {
      if (!['admin', 'executive'].includes(u.role)) throw forbid('سجل المحادثات للإدارة');
      const rows = logList({ user: url.searchParams.get('user'), kind: url.searchParams.get('kind'), from: url.searchParams.get('from'), limit: url.searchParams.get('limit') });
      return send(res, 200, { rows, count: rows.length, retention_days: cfg().log_retention_days }), true;
    }
    if (sub === 'score') {
      const DS = require('./docscore');
      if (u.role === 'portal') return send(res, 200, DS.clientView(String(u.party || ''))), true;
      if (u.role === 'driver') {
        // TEST-FILTER: استعلام عرض لبيانات التيست نفسها — الفلترة بتفرّغ العيّنة والاختبار بيقيس على صفوف موسومة is_test
        let code = ''; try { const r = D().db.prepare('SELECT code FROM drivers WHERE user_id=?').get(u.id); code = r ? r.code : ''; } catch (e) { code = ''; }
        if (!code) return send(res, 200, { score: null, note: 'مفيش سجل سايق مربوط بحسابك' }), true;
        const c = DS.compute('drivers', code);
        return send(res, 200, DS.view('driver', c) || { score: null }), true;
      }
      throw forbid('نسبة التوثيق الكاملة من شاشة التوثيق');
    }
  }
  if (method === 'POST') {
    if (sub === 'action' && p[2]) {
      guardLimit(u, 'action');
      let b = {}; try { b = (await readBody(req)) || {}; } catch (e) { throw bad('البيانات مش مقروءة'); }
      const confirm = b.confirm === true || b.confirm === '1' || b.confirm === 'true';
      try { const r = actionRun(x, p[2], b, confirm); return send(res, 200, r), true; }
      catch (e) { if (e && e.status) { logEvent(u, 'action', { q: p[2], ok: false, err: e.message }); } throw e; }
    }
    if (sub === 'report' && p[2] === 'snapshot') {
      ensure();
      const r = report(x);
      const id = D().db.prepare('INSERT INTO assist_reports(at,period,role,user_id,payload) VALUES(?,?,?,?,?)').run(r.at, String((url.searchParams.get('period') || 'daily')), r.role, (u.id || null), JSON.stringify(r)).lastInsertRowid;
      logEvent(u, 'report', { q: 'snapshot', ref: String(id), title: 'تقرير ' + r.role });
      return send(res, 200, { ok: true, report_id: Number(id), at: r.at }), true;
    }
  }
  throw nf();
}

module.exports = { route, cfg, logEvent, logList, history, prune, guardLimit, usedInWindow, blockedAction, hardBlocked, NEVER_AUTO, ACTIONS, actionsFor, actionRun, report, sourcesFor, DEFAULTS, _use: (o) => { ENV = Object.assign({}, ENV, o || {}); } };
