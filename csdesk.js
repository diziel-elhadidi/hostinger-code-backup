'use strict';
// ============================================================================
// csdesk.js — خدمة العملاء: سجل التذاكر ورضا العميل
//   UJ-CS-07 سجل التذاكر: تذكرة لكل شكوى/طلب بعميل أو نقلة، مسؤول، مهلة من الإعدادات، وإغلاق بحل مكتوب.
//   UJ-CS-06 رضا العميل: تقييم من ١ لـ٥ مربوط بالنقلة (مش بحركة النظام)، ونسبة الاستجابة = مقيَّم / منفّذ.
// كل المدد والأهداف من الإعدادات settings.kpi (ticket_sla_hours · satisfaction_target) — مفيش رقم ثابت في المنطق.
//
//   GET  /api/csdesk?month=YYYY-MM              ملخص: تذاكر مفتوحة/متأخرة + رضا الشهر
//   GET  /api/csdesk/tickets?status&party        سجل التذاكر · POST {party,operation,subject,category,priority,assignee}
//   POST /api/csdesk/tickets/<code>              {status,resolution,assignee}
//   GET  /api/csdesk/satisfaction?month=          ملخص الرضا + التوزيع + الاتجاه
//   POST /api/csdesk/satisfaction                 {operation,party,score,comment,channel}
//   POST /api/csdesk/satisfaction/invite          {operation} يفتح تقييم للنقلة
// ============================================================================
let _x = null;
function setDb(x) { _x = x; return module.exports; }
function DB() {
  if (_x) return _x;
  const d = require('./db');
  _x = { db: d.db, getSettings: d.getSettings, setSetting: d.setSetting, noTest: d.noTest };
  try { ensure(); } catch (e) { console.error('csdesk.ensure', e.message); }
  return _x;
}
function ensure() {
  const x = _x || DB();
  x.db.exec(`CREATE TABLE IF NOT EXISTS cs_tickets (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, party TEXT, party_name TEXT,
    operation TEXT, subject TEXT NOT NULL, category TEXT, priority TEXT, status TEXT NOT NULL DEFAULT 'جديد', opened_at TEXT, opened_by TEXT,
    assignee TEXT, due_at TEXT, first_response_at TEXT, closed_at TEXT, closed_by TEXT, resolution TEXT, last_update TEXT)`);
  x.db.exec(`CREATE TABLE IF NOT EXISTS cs_satisfaction (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, party TEXT, party_name TEXT,
    operation TEXT, score INTEGER, comment TEXT, channel TEXT, at TEXT, by TEXT, invited_at TEXT)`);
}
const N = (v) => { const n = +v; return Number.isFinite(n) ? n : 0; };
const pct = (a, b) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
const day = (v) => String(v || '').slice(0, 10);
function nowIso() { return new Date().toISOString(); }
function todayStr() { const d = new Date(); const p = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }
function monthRange(m) {
  const mm = /^\d{4}-\d\d$/.test(String(m || '')) ? String(m) : todayStr().slice(0, 7);
  const y = +mm.slice(0, 4), mo = +mm.slice(5, 7);
  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return { month: mm, from: mm + '-01', to: mm + '-' + String(last).padStart(2, '0'), days: last };
}
function addMonths(m, n) { const y = +m.slice(0, 4), mo = +m.slice(5, 7); const d = new Date(Date.UTC(y, mo - 1 + n, 1)); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0'); }
const CFG_DEF = { ticket_sla_hours: 48, satisfaction_target: 4 };
function cfg() { const s = (DB().getSettings() || {}).kpi || {}; return Object.assign({}, CFG_DEF, s); }
function addHours(iso, h) { return new Date(new Date(iso).getTime() + h * 3600000).toISOString(); }

const STATUSES = ['جديد', 'تحت المعالجة', 'بانتظار العميل', 'تم الحل', 'مغلق بدون حل'];
const CATEGORIES = ['تأخير تسليم', 'تلف بضاعة', 'خطأ فاتورة', 'تعامل السائق', 'سعر', 'أخرى'];
const PRIORITIES = ['منخفضة', 'متوسطة', 'عالية', 'عاجلة'];
const CLOSED = ['تم الحل', 'مغلق بدون حل'];
const OPEN = ['جديد', 'تحت المعالجة', 'بانتظار العميل'];

function ticketCode() {
  const x = DB();
  const r = x.db.prepare("SELECT code FROM cs_tickets WHERE code LIKE 'TK-%' ORDER BY CAST(substr(code,4) AS INTEGER) DESC LIMIT 1").get();
  return 'TK-' + String(r ? parseInt(String(r.code).slice(3), 10) + 1 : 1).padStart(3, '0');
}
function createTicket(b, u) {
  const x = DB();
  const subject = String(b.subject || '').trim().slice(0, 200);
  if (!subject) throw new Error('اكتب موضوع التذكرة');
  const category = CATEGORIES.includes(String(b.category)) ? String(b.category) : 'أخرى';
  const priority = PRIORITIES.includes(String(b.priority)) ? String(b.priority) : 'متوسطة';
  const party = String(b.party || '').trim().slice(0, 40);
  let partyName = '';
  if (party) { try { const p = x.db.prepare('SELECT name FROM parties WHERE code=?' + x.noTest('parties')).get(party); partyName = (p && p.name) || ''; } catch (e) { } }
  const operation = String(b.operation || '').trim().slice(0, 40);
  const at = nowIso();
  const code = ticketCode();
  const c = cfg();
  // UJ-CS-TICKET-OWNER: كل تذكرة لازم يكون لها مالك وميعاد. لو مفيش مالك محدد، المالك هو
  //   مسؤول خدمة العملاء النشط (أو مدير التشغيل)، ولو مفيش أي حد: منشئ التذكرة نفسه.
  let assignee = String(b.assignee || '').trim().slice(0, 60);
  if (!assignee) {
    try { const q = x.db.prepare("SELECT username FROM users WHERE active=1 AND COALESCE(review_account,0)=0 AND role IN ('cs_mgr','ops_mgr','admin') ORDER BY CASE role WHEN 'cs_mgr' THEN 0 WHEN 'ops_mgr' THEN 1 ELSE 2 END, id LIMIT 1").get(); assignee = (q && q.username) || ''; } catch (e) { assignee = ''; }
    if (!assignee) assignee = String((u && (u.username || u.name)) || 'system').slice(0, 60);
  }
  x.db.prepare('INSERT INTO cs_tickets(code,party,party_name,operation,subject,category,priority,status,opened_at,opened_by,assignee,due_at,last_update) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(code, party, partyName, operation, subject, category, priority, 'جديد', at, (u && (u.username || u.name)) || '', assignee, addHours(at, c.ticket_sla_hours), at);
  try { require('./db').audit((u && u.username) || 'system', 'ticket_open', 'parties', party || '-', { code, subject }); } catch (e) { }
  return { ok: true, code, assignee, due_at: addHours(at, c.ticket_sla_hours) };
}
// UJ-CS-TICKET-OWNER: تصعيد تلقائي — تذكرة مفتوحة من غير مالك بعد ساعة بتاخد مالك فورًا
//   وبيتبعت تنبيه لمدير خدمة العملاء/التشغيل. تذكرة من غير مالك = تذكرة ضايعة.
const OPEN_STATES = ['جديد', 'مفتوح', 'شغال', 'بانتظار العميل', 'بانتظار طرف'];
function escalateUnowned(nowStr) {
  const x = DB();
  const now = nowStr || nowIso();
  let rows = [];
  try { rows = x.db.prepare("SELECT * FROM cs_tickets WHERE COALESCE(assignee,'')=''").all(); } catch (e) { return { ok: false, reason: 'no_table' }; }
  const NT = require('./notify');
  let escalated = 0, skipped = 0;
  for (const t of rows) {
    if (OPEN_STATES.indexOf(String(t.status || '')) < 0) continue;
    const opened = Date.parse(t.opened_at || '') || 0;
    if (opened && (Date.parse(now) - opened) < 3600e3) continue;
    const mgrIds = NT.staffExact(['cs_mgr', 'ops_mgr', 'admin']);
    const pick = (() => { try { const r = x.db.prepare("SELECT username FROM users WHERE active=1 AND COALESCE(review_account,0)=0 AND role IN ('cs_mgr','ops_mgr','admin') ORDER BY CASE role WHEN 'cs_mgr' THEN 0 WHEN 'ops_mgr' THEN 1 ELSE 2 END, id LIMIT 1").get(); return (r && r.username) || ''; } catch (e) { return ''; } })();
    if (!mgrIds.length || !pick) { skipped++; try { require('./db').audit('system', 'notify_skipped_no_recipients', 'cs_tickets', String(t.code), { reason: 'no_cs_owner' }); } catch (e) { } continue; }
    NT.safe(() => NT.notify(mgrIds, { title: 'تذكرة من غير مالك — اتصعّدت', title_en: 'Unowned ticket escalated', body: 'التذكرة ' + t.code + ' (' + String(t.subject || '').slice(0, 80) + ') كانت من غير مالك، واتسندت لـ' + pick + '.', body_en: 'Ticket ' + t.code + ' had no owner and was escalated.', url: '/staff/#/csdesk/' + encodeURIComponent(String(t.code)), tag: 'cs-unowned-' + t.code, type: 'account', kind: 'cs_escalate', ref_type: 'cs_tickets', ref_code: String(t.code) }));
    const _due = addHours(String(t.opened_at || now), cfg().ticket_sla_hours);
    x.db.prepare("UPDATE cs_tickets SET assignee=?, last_update=?, due_at=CASE WHEN COALESCE(due_at,'')='' THEN ? ELSE due_at END WHERE code=?").run(pick, now, _due, t.code);
    escalated++;
  }
  return { ok: true, escalated, skipped };
}
let _csTimer = null;
function startTimer() {
  if (_csTimer) return _csTimer;
  _csTimer = setInterval(() => { try { escalateUnowned(); } catch (e) { try { console.error('csdesk escalate:', e && e.message); } catch (x2) { } } }, 30 * 60 * 1000);
  if (_csTimer.unref) _csTimer.unref();
  return _csTimer;
}
try { startTimer(); } catch (e) { }
function updateTicket(code, b, u) {
  const x = DB();
  const t = x.db.prepare('SELECT * FROM cs_tickets WHERE code=?').get(code);
  if (!t) return null;
  const status = b.status && STATUSES.includes(String(b.status)) ? String(b.status) : t.status;
  const resolution = b.resolution != null ? String(b.resolution).slice(0, 2000) : t.resolution;
  if (CLOSED.includes(status) && !String(resolution || '').trim()) throw new Error('الإغلاق محتاج حل مكتوب');
  const first = t.first_response_at || (status !== 'جديد' ? nowIso() : null);
  const closed = CLOSED.includes(status) ? (t.closed_at || nowIso()) : null;
  x.db.prepare('UPDATE cs_tickets SET status=?, resolution=?, assignee=?, first_response_at=?, closed_at=?, closed_by=?, last_update=? WHERE code=?')
    .run(status, resolution, b.assignee != null ? String(b.assignee).slice(0, 60) : t.assignee, first, closed, CLOSED.includes(status) ? ((u && (u.username || u.name)) || '') : t.closed_by, nowIso(), code);
  try { require('./db').audit((u && u.username) || 'system', 'ticket_update', 'parties', t.party || '-', { code, status }); } catch (e) { }
  return { ok: true, code, status };
}
function tickets(q) {
  const x = DB();
  const where = [], args = [];
  if (q && q.status && STATUSES.includes(String(q.status))) { where.push('status=?'); args.push(String(q.status)); }
  if (q && q.party) { where.push('party=?'); args.push(String(q.party)); }
  if (q && q.open === '1') where.push("status IN ('جديد','تحت المعالجة','بانتظار العميل')");
  const rows = x.db.prepare('SELECT * FROM cs_tickets' + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY opened_at DESC LIMIT 500').all(...args);
  const now = nowIso();
  const withLate = rows.map((r) => Object.assign({}, r, { overdue: OPEN.includes(r.status) && r.due_at && r.due_at < now }));
  const open = withLate.filter((r) => OPEN.includes(r.status));
  return {
    rows: withLate,
    summary: {
      total: withLate.length, open: open.length, overdue: open.filter((r) => r.overdue).length,
      closed: withLate.filter((r) => CLOSED.includes(r.status)).length,
      urgent: open.filter((r) => r.priority === 'عاجلة' || r.priority === 'عالية').length,
      by_status: STATUSES.map((s) => ({ status: s, n: withLate.filter((r) => r.status === s).length })),
      by_category: CATEGORIES.map((s) => ({ category: s, n: withLate.filter((r) => r.category === s).length })).filter((x2) => x2.n)
    }
  };
}
function recordSatisfaction(b, u) {
  const x = DB();
  const score = Math.round(+b.score);
  if (!(score >= 1 && score <= 5)) throw new Error('التقييم من ١ لـ٥');
  const operation = String(b.operation || '').trim().slice(0, 40);
  if (!operation) throw new Error('اختار النقلة');
  const existing = x.db.prepare('SELECT * FROM cs_satisfaction WHERE operation=?').get(operation);
  const at = nowIso();
  const by = (u && (u.username || u.name)) || '';
  if (existing) { x.db.prepare('UPDATE cs_satisfaction SET score=?, comment=?, channel=?, at=?, by=? WHERE id=?').run(score, String(b.comment || '').slice(0, 1000), String(b.channel || 'يدوي').slice(0, 30), at, by, existing.id); return { ok: true, code: existing.code, score }; }
  const r = x.db.prepare("SELECT code FROM cs_satisfaction WHERE code LIKE 'CS-%' ORDER BY CAST(substr(code,4) AS INTEGER) DESC LIMIT 1").get();
  const code = 'CS-' + String(r ? parseInt(String(r.code).slice(3), 10) + 1 : 1).padStart(3, '0');
  let partyName = '';
  const party = String(b.party || '').trim().slice(0, 40);
  if (party) { try { const p = x.db.prepare('SELECT name FROM parties WHERE code=?' + x.noTest('parties')).get(party); partyName = (p && p.name) || ''; } catch (e) { } }
  x.db.prepare('INSERT INTO cs_satisfaction(code,party,party_name,operation,score,comment,channel,at,by,invited_at) VALUES(?,?,?,?,?,?,?,?,?,?)').run(code, party, partyName, operation, score, String(b.comment || '').slice(0, 1000), String(b.channel || 'يدوي').slice(0, 30), at, by, null);
  return { ok: true, code, score };
}
function invite(operation, u) {
  const x = DB();
  const op = String(operation || '').trim().slice(0, 40);
  if (!op) throw new Error('اختار النقلة');
  const e = x.db.prepare('SELECT * FROM cs_satisfaction WHERE operation=?').get(op);
  if (e) return { ok: true, code: e.code, already: true };
  const r = x.db.prepare("SELECT code FROM cs_satisfaction WHERE code LIKE 'CS-%' ORDER BY CAST(substr(code,4) AS INTEGER) DESC LIMIT 1").get();
  const code = 'CS-' + String(r ? parseInt(String(r.code).slice(3), 10) + 1 : 1).padStart(3, '0');
  let party = '', partyName = '';
  // 2026-12-21: العميل على العرض (offers) والاسم على parties — كان الاستعلام بيرمي فالدعوة بتتسجل بلا طرف
  try { const o = x.db.prepare('SELECT f.client, p.name AS client_name FROM operations o LEFT JOIN offers f ON f.code=o.offer LEFT JOIN parties p ON p.code=f.client WHERE o.code=?' + x.noTest('operations', 'o')).get(op); if (o) { party = o.client || ''; partyName = o.client_name || ''; } } catch (e) { }
  x.db.prepare('INSERT INTO cs_satisfaction(code,party,party_name,operation,score,comment,channel,at,by,invited_at) VALUES(?,?,?,?,?,?,?,?,?,?)').run(code, party, partyName, op, null, '', 'دعوة', null, (u && (u.username || u.name)) || '', nowIso());
  // UJ-CS-SAT-INVITE: الدعوة لازم توصل للعميل — كانت بتتسجل صف بس ومحدش بيتبلغ.
  //   مفيش طرف أو مفيش حساب بوابة: مفيش إرسال + سطر تدقيق (السكوت أأمن من إشعار لطرف غلط).
  try {
    const NT = require('./notify');
    const ids = party ? NT.party(party) : [];
    if (!ids.length) { try { require('./db').audit((u && u.username) || 'system', 'notify_skipped_no_client', 'cs_satisfaction', code, { operation: op, party: party || null }); } catch (e) { } }
    else NT.safe(() => NT.notify(ids, { title: 'قيّم خدمتنا', title_en: 'Rate our service', body: 'رحلة ' + op + ': رأيك يهمنا — التقييم دقيقة واحدة.', body_en: 'Trip ' + op + ': tell us how we did.', url: '/client/#/satisfaction?op=' + encodeURIComponent(op), type: 'account', kind: 'cs_invite', ref_type: 'cs_satisfaction', ref_code: code }));
  } catch (e) { }
  return { ok: true, code, invited: true };
}
// UJ-CS-SCORECARD (قرار main 2026-12-22): رقمين منفصلين، مفيش درجة مركّبة.
//   ١) تقييم العميل/السواق: متوسط ١–٥ على آخر ٢٠ تقييم + عدد التقييمات.
//      اللي مادّاش تقييم مش محسوب (مش صفر).
//   ٢) الالتزام: نسبة النقلات اللي وصلت في الموعد — رقم لوحده.
function scorecard(partyCode, side) {
  const x = DB();
  const sd = side === 'driver' ? 'driver' : 'client';
  let rows = [];
  try { rows = x.db.prepare('SELECT stars, operation, created_at FROM trip_ratings WHERE ratee_side=? AND ratee_code=? ORDER BY id DESC LIMIT 20').all(sd, String(partyCode)); } catch (e) { rows = []; }
  const n = rows.length;
  const avg = n ? Math.round((rows.reduce((a, r) => a + (+r.stars || 0), 0) / n) * 100) / 100 : null;
  let delivered = 0, onTime = 0;
  try {
    // العميل على العرض (offers.client) مش على النقلة — النقلة فيها offer بس
    const q = sd === 'client'
      ? x.db.prepare("SELECT COUNT(*) n, SUM(CASE WHEN COALESCE(o.on_time,'')='نعم' THEN 1 ELSE 0 END) ok FROM operations o LEFT JOIN offers f ON f.code=o.offer WHERE f.client=? AND COALESCE(o.status,'') IN ('تم التسليم','مقفلة مالياً')" + x.noTest('operations', 'o')).get(String(partyCode))
      : x.db.prepare("SELECT COUNT(*) n, SUM(CASE WHEN COALESCE(o.on_time,'')='نعم' THEN 1 ELSE 0 END) ok FROM operations o WHERE o.driver=? AND COALESCE(o.status,'') IN ('تم التسليم','مقفلة مالياً')" + x.noTest('operations', 'o')).get(String(partyCode));
    delivered = (q && +q.n) || 0; onTime = (q && +q.ok) || 0;
  } catch (e) { delivered = 0; onTime = 0; }
  return {
    side: sd, code: String(partyCode || ''),
    rating: { avg, n, window: 20, note: 'متوسط آخر ٢٠ تقييم — اللي مادّاش تقييم مش محسوب، مش صفر' },
    on_time: { pct: delivered ? Math.round((onTime / delivered) * 1000) / 10 : null, on_time: onTime, delivered, note: 'نسبة النقلات اللي وصلت في الموعد — رقم منفصل عن التقييم' }
  };
}
function satisfaction(month) {
  const x = DB();
  const m = monthRange(month);
  const c = cfg();
  let rows = [];
  try { rows = x.db.prepare('SELECT * FROM cs_satisfaction WHERE (at >= ? AND at <= ?) OR (invited_at >= ? AND invited_at <= ?)').all(m.from, m.to + 'T23:59:59', m.from, m.to + 'T23:59:59'); } catch (e) { rows = []; }
  const rated = rows.filter((r) => r.score != null);
  const invited = rows.filter((r) => r.invited_at);
  const avg = rated.length ? Math.round((rated.reduce((a, r) => a + N(r.score), 0) / rated.length) * 100) / 100 : null;
  const dist = [1, 2, 3, 4, 5].map((s) => ({ score: s, n: rated.filter((r) => N(r.score) === s).length }));
  let delivered = 0;
  try { const w = x.noTest('operations', 'o'); delivered = x.db.prepare("SELECT count(*) n FROM operations o WHERE COALESCE(o.status,'') IN ('تم التسليم','مقفلة مالياً') AND COALESCE(NULLIF(o.delivery_date,''), o.start_date) >= ? AND COALESCE(NULLIF(o.delivery_date,''), o.start_date) <= ?" + w).get(m.from, m.to).n; } catch (e) { delivered = 0; }
  const byClient = new Map();
  for (const r of rated) { const k = r.party_name || r.party || '—'; const e = byClient.get(k) || { client: k, n: 0, sum: 0 }; e.n++; e.sum += N(r.score); byClient.set(k, e); }
  const clients = [...byClient.values()].map((e) => ({ client: e.client, n: e.n, avg: Math.round((e.sum / e.n) * 100) / 100 })).sort((a, b) => b.avg - a.avg);
  const trend = [];
  for (let i = 5; i >= 0; i--) { const mm = addMonths(m.month, -i); const s = i === 0 ? { avg, n: rated.length } : satisfactionMini(mm); trend.push({ month: mm, avg: s.avg, n: s.n }); }
  const low = rated.filter((r) => N(r.score) <= 2);
  return {
    month: m.month, avg, target: c.satisfaction_target, status: avg == null ? 'none' : (avg >= c.satisfaction_target ? 'ok' : 'bad'),
    count: rated.length, invited: invited.length, delivered, response_rate: pct(rated.length, delivered),
    distribution: dist, clients, trend, low: low.slice(0, 20), rows: rated.slice(0, 200)
  };
}
function satisfactionMini(month) {
  const x = DB();
  const m = monthRange(month);
  try {
    const r = x.db.prepare('SELECT count(*) n, avg(score) a FROM cs_satisfaction WHERE score IS NOT NULL AND at >= ? AND at <= ?').get(m.from, m.to + 'T23:59:59');
    return { avg: r && r.n ? Math.round(N(r.a) * 100) / 100 : null, n: (r && r.n) || 0 };
  } catch (e) { return { avg: null, n: 0 }; }
}
function summary(month) {
  const t = tickets({}), s = satisfaction(month);
  return { month: s.month, tickets: t.summary, satisfaction: { avg: s.avg, target: s.target, status: s.status, count: s.count, response_rate: s.response_rate, delivered: s.delivered } };
}

const READ_ROLES = ['admin', 'executive', 'sales', 'operations', 'accountant', 'data'];
function isReader(u) { if (!u) return false; if (READ_ROLES.includes(u.role)) return true; try { return ['sales_mgr', 'ops_mgr', 'acc_mgr', 'fleet_mgr', 'partner_owner'].includes(require('./roles').fullRole(u)); } catch (e) { return false; } }
async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, forbid, bad } = ctx;
  if (p[0] !== 'csdesk') return false;
  if (!isReader(u)) throw forbid('خدمة العملاء للإدارة والأقسام المسؤولة بس');
  const q = url.searchParams;
  const guard = (fn) => { try { return fn(); } catch (e) { throw bad(e.message || 'خطأ'); } };
  if (method === 'GET' && p.length === 1) { send(res, 200, summary(q.get('month'))); return true; }
  if (method === 'GET' && p[1] === 'tickets') { send(res, 200, tickets({ status: q.get('status'), party: q.get('party'), open: q.get('open') })); return true; }
  if (method === 'POST' && p[1] === 'tickets' && !p[2]) { const b = await readBody(req); send(res, 200, guard(() => createTicket(b, u))); return true; }
  if (method === 'POST' && p[1] === 'tickets' && p[2]) { const b = await readBody(req); const r = guard(() => updateTicket(p[2], b, u)); if (!r) throw bad('التذكرة غير موجودة'); send(res, 200, r); return true; }
  if (method === 'GET' && p[1] === 'satisfaction') { send(res, 200, satisfaction(q.get('month'))); return true; }
  if (method === 'POST' && p[1] === 'satisfaction' && p[2] === 'invite') { const b = await readBody(req); send(res, 200, guard(() => invite(b.operation, u))); return true; }
  if (method === 'POST' && p[1] === 'satisfaction') { const b = await readBody(req); send(res, 200, guard(() => recordSatisfaction(b, u))); return true; }
  return false;
}
module.exports = { setDb, ensure, scorecard, escalateUnowned, startTimer, createTicket, updateTicket, tickets, recordSatisfaction, invite, satisfaction, summary, route, STATUSES, CATEGORIES, PRIORITIES };
