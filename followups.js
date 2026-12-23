'use strict';
// شاشة المتابعات (بند محمد 92447053): كل ما يحتاج متابعة في مكان واحد.
// الصلاحيات: مصفوفة شاشات التشغيل نفسها (meta.entities.operations) — وليست أوسع.
const D = require('./db');
const M = require('./meta');
const OPS = (M.entities && M.entities.operations) || { read: [], create: [], update: [] };
const CAN_READ = (u) => !!u && (OPS.read || []).includes(u.role);
const CAN_CREATE = (u) => !!u && (OPS.create || []).includes(u.role);
const CAN_UPDATE = (u) => !!u && (OPS.update || []).includes(u.role);
const STATUSES = ['مفتوح', 'مستني رد', 'متعطل', 'مقفول'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const now = () => new Date().toISOString();
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());   // «متأخر» بتوقيت القاهرة
const clean = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
const FIELDS = { title: [200, 'البند'], party: [120, 'الجهة'], owner: [120, 'المسؤول'], last_action: [400, 'آخر إجراء'], last_action_at: [40, 'وقت آخر إجراء'], next_step: [400, 'الخطوة الجاية'], due_date: [10, 'تاريخ الاستحقاق'], status: [20, 'الحالة'], evidence: [600, 'الإثبات'] };

// الجدول يُنشأ بـfollowups-migrate.js فقط. تحميل الموديول لا يغيّر القاعدة.
const hasTable = () => !!D.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='followups'").get();
// سجل التواصل (UJ-FU-01): كل تواصل مع طرف بيتسجل صف — النوع · النتيجة · الموعد الجاي · مين عمله.
// الجدول ده تاريخ كامل، مش آخر إجراء بس. مفيش كتابة على followups نفسها غير الملخّص.
const KINDS = ['مكالمة', 'رسالة في المحادثة', 'واتساب', 'إيميل', 'زيارة', 'اجتماع', 'أخرى'];
function ensureLog() {
  D.db.prepare(`CREATE TABLE IF NOT EXISTS followup_log (id INTEGER PRIMARY KEY AUTOINCREMENT, followup_id INTEGER NOT NULL, at TEXT NOT NULL, by_user TEXT, kind TEXT NOT NULL, result TEXT, note TEXT, next_at TEXT, next_step TEXT)`).run();
  D.db.prepare('CREATE INDEX IF NOT EXISTS ix_followup_log ON followup_log(followup_id, id)').run();
  const cols = D.db.prepare('PRAGMA table_info(followups)').all().map((c) => c.name);
  for (const [c, t] of [['escalated_at', 'TEXT'], ['reminded_at', 'TEXT'], ['op', 'TEXT'], ['channel', 'TEXT']]) if (cols.indexOf(c) < 0) { try { D.db.exec('ALTER TABLE followups ADD COLUMN ' + c + ' TEXT'); } catch (e) { 
    console.error('[swallow-fixed] followups.js:26 — الكتابة فشلت:', e && e.message);
} }
}
function logRows(id, limit) { ensureLog(); return D.db.prepare('SELECT id,at,by_user,kind,result,note,next_at,next_step FROM followup_log WHERE followup_id=? ORDER BY id DESC LIMIT ?').all(+id, +limit > 0 ? +limit : 50); }
function addLog(u, id, b, bad) {
  ensureLog();
  const cur = D.db.prepare('SELECT * FROM followups WHERE id=?').get(+id);
  if (!cur) throw bad('البند غير موجود');
  const kind = clean(b.kind, 30) || 'أخرى';
  if (KINDS.indexOf(kind) < 0) throw bad('نوع التواصل لازم يكون واحد من: ' + KINDS.join(' · '));
  const result = clean(b.result, 300), note = clean(b.note, 600), nextStep = clean(b.next_step, 400);
  const nextAt = clean(b.next_at, 40);
  if (nextAt && !DATE.test(nextAt.slice(0, 10))) throw bad('الموعد الجاي لازم يكون تاريخ بالشكل 2026-12-31');
  if (!result && !note) throw bad('اكتب نتيجة التواصل أو ملاحظة');
  const at = now();
  const ins = D.db.prepare('INSERT INTO followup_log(followup_id,at,by_user,kind,result,note,next_at,next_step) VALUES(?,?,?,?,?,?,?,?)').run(+id, at, String(u && u.username || ''), kind, result, note, nextAt || null, nextStep || null);
  const summary = kind + (result ? ' — ' + result : '');
  D.db.prepare('UPDATE followups SET last_action=?, last_action_at=?, next_step=?, due_date=?, status=?, reminded_at=NULL, escalated_at=NULL, updated_at=? WHERE id=?')
    .run(summary.slice(0, 400), at, (nextStep || cur.next_step || '').slice(0, 400), (nextAt || cur.due_date || '').slice(0, 10), (nextAt ? 'مستني رد' : cur.status), at, +id);
  D.audit(u && u.username, 'followup_log', 'followups', String(id), { kind, result: result.slice(0, 80), next_at: nextAt || null });
  return { ok: true, id: Number(ins.lastInsertRowid), row: shape(D.db.prepare('SELECT * FROM followups WHERE id=?').get(+id)) };
}
// التذكير والتصعيد (UJ-FU-02): الميعاد النهارده = تذكير لصاحب البند، وفايت أكتر من يومين = تصعيد لمدير التشغيل.
//   كل واحد بيتبعت مرة واحدة في اليوم (tag بيومه)، فالسويب يقدر يشتغل كل شوية من غير إزعاج.
function sweep(nowIso) {
  ensureLog();
  if (!hasTable()) return { ok: false, reason: 'no_table' };
  const today = String(nowIso || today()).slice(0, 10);
  const rows = D.db.prepare("SELECT * FROM followups WHERE status<>'مقفول' AND COALESCE(due_date,'')<>'' AND due_date<=?").all(today);
  let reminded = 0, escalated = 0;
  const NT = require('./notify');
  for (const r of rows) {
    const late = Math.round((Date.parse(today + 'T00:00:00Z') - Date.parse(String(r.due_date).slice(0, 10) + 'T00:00:00Z')) / 864e5);
    const ownerIds = r.owner ? D.db.prepare('SELECT id FROM users WHERE active=1 AND (username=? OR name=? OR employee=?)').all(r.owner, r.owner, r.owner).map((x) => x.id) : [];
    if (!ownerIds.length) { try { D.audit('system', 'notify_skipped_no_recipients', 'followups', String(r.id), { reason: 'no_owner_user', owner: r.owner || null }); } catch (e) { } }
    if (!r.reminded_at) {
      if (ownerIds.length) NT.safe(() => NT.notify(ownerIds, { title: 'متابعة مستحقة النهارده', title_en: 'Follow-up due today', body: String(r.title || '').slice(0, 120) + (r.party ? ' — ' + r.party : ''), body_en: 'Follow-up due today', url: '/staff/#/followups', tag: 'fu-due-' + r.id + '-' + today, type: 'followup', kind: 'followup_due', ref_type: 'followups', ref_code: String(r.id) }));
      D.db.prepare('UPDATE followups SET reminded_at=? WHERE id=?').run(nowIso || now(), r.id); reminded++;
    }
    if (late > 2 && !r.escalated_at) {
      const mgr = NT.staffExact(['ops_mgr', 'admin']);
      const to = [...new Set(ownerIds.concat(mgr))];
      if (to.length) NT.safe(() => NT.notify(to, { title: 'متابعة فات ميعادها ' + late + ' يوم', title_en: 'Follow-up overdue', body: String(r.title || '').slice(0, 120) + (r.owner ? ' — المسؤول: ' + r.owner : ''), body_en: 'Follow-up overdue', url: '/staff/#/followups', tag: 'fu-late-' + r.id + '-' + today, type: 'followup', kind: 'followup_overdue', ref_type: 'followups', ref_code: String(r.id) }));
      D.db.prepare("UPDATE followups SET escalated_at=?, status='متعطل' WHERE id=?").run(nowIso || now(), r.id); escalated++;
    }
  }
  return { ok: true, scanned: rows.length, reminded, escalated };
}
// سجل التواصل بتاع العميل نفسه (UJ-FU-03): من البوابة، لطرف العميل بس، ومن غير أي بنود داخلية.
function mine(u) {
  ensureLog();
  if (!hasTable() || !u || !u.party) return { rows: [] };
  let kind = 'client'; try { kind = require('./portal').kindOf(D.db.prepare('SELECT * FROM parties WHERE code=?').get(String(u.party)) || {}) || 'client'; } catch (e) { kind = 'client'; }
  if (kind !== 'client' && kind !== 'supplier') return { rows: [] };
  const rows = D.db.prepare('SELECT * FROM followups WHERE party=? ORDER BY id DESC LIMIT 100').all(String(u.party));
  return { rows: rows.map((r) => Object.assign(shape(r), { log: logRows(r.id, 50) })), kinds: KINDS };
}

const shape = (r) => ({ id: r.id, title: r.title || '', party: r.party || '', owner: r.owner || '', last_action: r.last_action || '', last_action_at: r.last_action_at || '', next_step: r.next_step || '', due_date: r.due_date || '', status: r.status || 'مفتوح', evidence: r.evidence || '', created_at: r.created_at || '', updated_at: r.updated_at || '' });

function list() {
  const rows = D.db.prepare("SELECT * FROM followups ORDER BY CASE WHEN status='مقفول' THEN 1 ELSE 0 END, CASE WHEN due_date IS NULL OR due_date='' THEN 1 ELSE 0 END, due_date, id DESC").all();
  const parties = [...new Set(rows.map(r => r.party).filter(Boolean))].sort();
  return { rows: rows.map(shape), statuses: STATUSES, parties, today: today() };
}

// الحقول القادمة في الطلب فقط. وما يزيد على الحد يُرفض برسالة، ولا يُقص.
function pick(b, bad) {
  const v = {};
  for (const [k, [max, label]] of Object.entries(FIELDS)) {
    if (b[k] === undefined) continue;
    v[k] = clean(b[k]);
    if (v[k].length > max) throw bad(label + ' أطول من ' + max + ' حرف');
  }
  if ('title' in v && v.title.length < 2) throw bad('اكتب اسم البند');
  if ('status' in v && !STATUSES.includes(v.status)) throw bad('الحالة غير صحيحة');
  if (v.due_date && !DATE.test(v.due_date)) throw bad('تاريخ الاستحقاق يجب أن يكون بالشكل 2026-12-31');
  return v;
}

function save(u, b, bad) {
  const v = pick(b, bad);
  const id = +b.id || 0; const at = now();
  if (id) {
    const cur = D.db.prepare('SELECT id FROM followups WHERE id=?').get(id);
    if (!cur) throw bad('البند غير موجود');
    const keys = Object.keys(v);   // أسماء الأعمدة من FIELDS بس
    if (!keys.length) throw bad('لا يوجد ما يُعدَّل');
    D.db.prepare('UPDATE followups SET ' + keys.map((k) => k + '=?').join(',') + ',updated_at=? WHERE id=?').run(...keys.map((k) => v[k]), at, id);
    D.audit(u.username, 'followup_update', 'followups', String(id), v);
    return shape(D.db.prepare('SELECT * FROM followups WHERE id=?').get(id));
  }
  if (!v.title) throw bad('اكتب اسم البند');
  const row = Object.assign(Object.fromEntries(Object.keys(FIELDS).map((k) => [k, ''])), v, { status: v.status || 'مفتوح', created_at: at, updated_at: at });
  const keys = Object.keys(row);
  const r = D.db.prepare('INSERT INTO followups(' + keys.join(',') + ') VALUES(' + keys.map(() => '?').join(',') + ')').run(...keys.map((k) => row[k]));
  const newId = Number(r.lastInsertRowid);
  D.audit(u.username, 'followup_add', 'followups', String(newId), { title: row.title, status: row.status });
  return shape(D.db.prepare('SELECT * FROM followups WHERE id=?').get(newId));
}

function setStatus(u, id, status, bad) {
  const st = clean(status, 20);
  if (!STATUSES.includes(st)) throw bad('الحالة غير صحيحة');
  const cur = D.db.prepare('SELECT * FROM followups WHERE id=?').get(+id);
  if (!cur) throw bad('البند غير موجود');
  D.db.prepare('UPDATE followups SET status=?, updated_at=? WHERE id=?').run(st, now(), +id);
  D.audit(u.username, 'followup_status', 'followups', String(id), { from: cur.status, to: st });
  return shape(D.db.prepare('SELECT * FROM followups WHERE id=?').get(+id));
}

async function route({ req, res, p, method, u, send, readBody, bad, forbid }) {
  if (p[0] !== 'followups') return false;
  if (u && u.must_change) throw forbid('لازم تغيّر كلمة المرور المؤقتة أولاً');   // السطر في server.js قبل البوابة العامة
  if (method === 'GET' && !p[1]) {
    if (!u) throw forbid('سجّل الدخول');
    if (!CAN_READ(u)) throw forbid('شاشة المتابعات لفرق التشغيل والإدارة');
    if (!hasTable()) throw bad('شاشة المتابعات غير مفعَّلة على هذا السيرفر بعد (الجدول غير موجود)');
    let sq = null; try { sq = syncQuotes(); } catch (e) { sq = null; }   // UJ-PRICE-12: ردود الموردين بتتحدّث قبل العرض
    return send(res, 200, Object.assign(list(), { can: { create: CAN_CREATE(u), update: CAN_UPDATE(u) }, quotes_sync: sq })), true;
  }
  if (method === 'POST' && !p[1]) {
    if (req.headers['x-requested-with'] !== 'app') throw forbid('طلب غير صالح');
    if (!u) throw forbid('سجّل الدخول');
    if (!CAN_CREATE(u) && !CAN_UPDATE(u)) throw forbid('إضافة أو تعديل المتابعات لفرق التشغيل والإدارة');
    const b = (await readBody(req, 100000)) || {};
    if (+b.id ? !CAN_UPDATE(u) : !CAN_CREATE(u)) throw forbid(+b.id ? 'مالكش صلاحية تعديل المتابعات' : 'مالكش صلاحية إضافة متابعة');
    if (!hasTable()) throw bad('شاشة المتابعات غير مفعَّلة على هذا السيرفر بعد (الجدول غير موجود)');
    return send(res, 200, { ok: true, row: save(u, b, bad) }), true;
  }
  if (method === 'GET' && p[1] === 'mine') {   // UJ-FU-03: العميل/المورد بيشوف سجل التواصل بتاعه
    if (!u) throw forbid('سجّل الدخول');
    if (!hasTable()) return send(res, 200, { rows: [], kinds: KINDS }), true;
    return send(res, 200, mine(u)), true;
  }
  if (method === 'GET' && p[1] && p[2] === 'log') {   // سجل التواصل الكامل لبند
    if (!u) throw forbid('سجّل الدخول');
    if (!CAN_READ(u)) throw forbid('شاشة المتابعات لفرق التشغيل والإدارة');
    if (!hasTable()) throw bad('شاشة المتابعات غير مفعَّلة على هذا السيرفر بعد');
    return send(res, 200, { rows: logRows(p[1], 200), kinds: KINDS }), true;
  }
  if (method === 'POST' && p[1] && p[2] === 'log') {   // UJ-FU-01: تسجيل تواصل
    if (req.headers['x-requested-with'] !== 'app') throw forbid('طلب غير صالح');
    if (!u) throw forbid('سجّل الدخول');
    if (!CAN_UPDATE(u) && !CAN_CREATE(u)) throw forbid('تسجيل التواصل لفرق التشغيل والإدارة');
    if (!hasTable()) throw bad('شاشة المتابعات غير مفعَّلة على هذا السيرفر بعد');
    const b = (await readBody(req, 100000)) || {};
    return send(res, 200, addLog(u, p[1], b, bad)), true;
  }
  if (method === 'POST' && p[1] === 'status' && p[2]) {
    if (req.headers['x-requested-with'] !== 'app') throw forbid('طلب غير صالح');
    if (!u) throw forbid('سجّل الدخول');
    if (!CAN_UPDATE(u)) throw forbid('مالكش صلاحية تغيير حالة المتابعة');
    if (!hasTable()) throw bad('شاشة المتابعات غير مفعَّلة على هذا السيرفر بعد (الجدول غير موجود)');
    const b = await readBody(req, 10000);
    return send(res, 200, { ok: true, row: setStatus(u, p[2], b.status, bad) }), true;
  }
  return false;
}


// ---------- UJ-PRICE-12: متابعة ردود الموردين بلا اتصالات ----------
// كل طلب سعر بيتبعت لمورد = بند متابعة هنا، وحالته «مستني رد» لحد ما المورد يرد أو يعتذر،
// وبيتقفل لوحده بعد كده. المتابعة من النظام (تذكير وتنبيه) — من غير أي مكالمات تليفون.
// المفتاح الثابت لكل بند هو رقم طلب السعر نفسه في عمود الإثبات، فالمزامنة ما بتكررش الصفوف.
const SQ_TAG = 'supplier_quote:';
const sqRow = (code) => D.db.prepare('SELECT * FROM followups WHERE evidence=?').get(SQ_TAG + String(code || ''));

function quoteFollowupValues(q, nowIso) {
  const at = nowIso || now();
  const replied = !!(q && q.replied_at && String(q.replied_at).trim());
  const late = !replied && q && q.deadline ? Date.parse(q.deadline) < Date.parse(at) : false;
  const name = String((q && (q.supplier_name || q.supplier)) || '').slice(0, 120);
  const status = replied ? 'مقفول' : late ? 'متعطل' : 'مستني رد';
  return {
    title: ('رد ' + name + ' على طلب سعر ' + String((q && q.offer) || '')).slice(0, 200),
    party: String((q && q.supplier) || '').slice(0, 120),
    owner: String((q && (q.requested_name || q.requested_by)) || '').slice(0, 120),
    last_action: replied ? ('رد المورد' + (q.price != null ? ' بسعر ' + q.price : ' (اعتذار)') + ' — ' + String(q.replied_at).slice(0, 16)) : (late ? 'فات ميعاد الرد ومفيش رد' : 'اتبعت للمورد ومستني الرد'),
    last_action_at: String((replied ? q.replied_at : (q && q.requested_at)) || '').slice(0, 40),
    next_step: replied ? '' : 'متابعة من النظام: تذكير وتنبيه من غير مكالمات',
    due_date: q && q.deadline ? String(q.deadline).slice(0, 10) : '',
    status,
    evidence: SQ_TAG + String((q && q.code) || '')
  };
}

function upsertQuoteFollowup(q, nowIso) {
  if (!hasTable() || !q || !q.code) return null;
  const v = quoteFollowupValues(q, nowIso);
  const cur = sqRow(q.code);
  const at = now();
  if (!cur) {
    const r = D.db.prepare('INSERT INTO followups(title,party,owner,last_action,last_action_at,next_step,due_date,status,evidence,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
      .run(v.title, v.party, v.owner, v.last_action, v.last_action_at, v.next_step, v.due_date, v.status, v.evidence, at, at);
    return { id: Number(r.lastInsertRowid), created: true, status: v.status };
  }
  D.db.prepare('UPDATE followups SET title=?,party=?,owner=?,last_action=?,last_action_at=?,next_step=?,due_date=?,status=?,updated_at=? WHERE id=?')
    .run(v.title, v.party, v.owner, v.last_action, v.last_action_at, v.next_step, v.due_date, v.status, at, cur.id);
  return { id: cur.id, created: false, status: v.status };
}

function closeQuote(code, text, nowIso) {
  if (!hasTable()) return null;
  const cur = sqRow(code);
  if (!cur) return null;
  if (cur.status === 'مقفول') return { id: cur.id, status: 'مقفول', already: true };
  D.db.prepare("UPDATE followups SET status='مقفول', last_action=?, last_action_at=?, next_step='', updated_at=? WHERE id=?")
    .run(String(text || 'رد المورد').slice(0, 400), String(nowIso || now()).slice(0, 40), now(), cur.id);
  return { id: cur.id, status: 'مقفول' };
}

// مزامنة كل طلبات الموردين: المفتوح «مستني رد» (أو «متعطل» لو فات الميعاد)، واللي اترد عليه «مقفول».
// بتتنادى من مؤقّت quotes.js ومن الراوت اليدوي — مش وقت القراءة.
function syncQuotes(nowIso) {
  if (!hasTable()) return { ok: false, reason: 'جدول المتابعات غير موجود' };
  let rows = [];
  try { rows = D.db.prepare('SELECT code, offer, supplier, status, deadline, requested_by, requested_name, requested_at, replied_at, price FROM supplier_quotes').all(); } catch (e) { return { ok: false, reason: 'supplier_quotes غير موجود' }; }
  const names = new Map();
  try { for (const p of D.db.prepare('SELECT code, name FROM parties WHERE 1=1' + D.noTest('parties')).all()) names.set(p.code, p.name); } catch (e) {}
  let open = 0, closed = 0, changed = 0;
  for (const q of rows) {
    const before = sqRow(q.code);
    const r = upsertQuoteFollowup(Object.assign({}, q, { supplier_name: names.get(q.supplier) || q.supplier }), nowIso);
    if (!r) continue;
    if (!before || before.status !== r.status) changed++;
    if (r.status === 'مقفول') closed++; else open++;
  }
  return { ok: true, rows: rows.length, open, closed, changed };
}

// مؤقّت التذكير: السويب بيشتغل كل نص ساعة — التذكير والتصعيد مايستنوش حد يفتح الشاشة.
let _fuTimer = null;
function startTimer() {
  if (_fuTimer) return _fuTimer;
  _fuTimer = setInterval(() => { try { sweep(); } catch (e) { try { console.error('followups sweep:', e && e.message); } catch (x) { } } }, 30 * 60 * 1000);
  if (_fuTimer.unref) _fuTimer.unref();
  return _fuTimer;
}
try { startTimer(); } catch (e) { }
module.exports = { route, list, save, startTimer, setStatus, addLog, logRows, sweep, mine, KINDS, ensureLog, syncQuotes, upsertQuoteFollowup, closeQuote, quoteFollowupValues, STATUSES, CAN_READ, CAN_CREATE, CAN_UPDATE };
