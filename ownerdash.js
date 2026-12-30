'use strict';
/* ============================================================================
   ownerdash.js — «غرفة المالك» (Owner room)
   ----------------------------------------------------------------------------
   شاشة واحدة للمالك: الأرقام · الخطط · صحة النظام · طابور القرارات · التنبيهات ·
   الفريق · نبض التشغيل.

   قواعد ملزمة (محمد ٣٠ ديسمبر ٢٠٢٦):
   • الشاشة مبتحسبش حاجة. كل رقم بييجي جاهز من هنا (السيرفر) أو من الشيت.
   • كل رقم جنبه مصدره. المصدر بيتكتب في نفس الرد (source) وبيتعرض على الشاشة.
   • مفيش رقم مكتوب بالإيد في الكود. أرقام الخطط بتتقرا من snapshot الشيت.
   • القرارات كروت بزرار. «موافق» بيسجل القرار ويحطه في طابور الكتابة على الشيت
     (od_outbox) — والكتابة الفعلية بتتم في المزامنة (scripts/owner-room-sync.js).

   API (كلها للمالك/الأدمن/التنفيذي فقط):
     GET  /api/owner-room                       → { at, kpis, plans, health, decisions, alerts, team, pulse }
     POST /api/owner-room/decision/:id/action   { action: approve|skip|stop, note? }
     POST /api/owner-room/team/:key/action      { action: approve|skip|stop|on|off, note? }
     GET  /api/owner-room/outbox                (X-Sync-Key) → الطلبات المستنية كتابة على الشيت
     POST /api/owner-room/outbox/:id/ack        (X-Sync-Key) { ok?, error? }
     POST /api/owner-room/ingest                (X-Sync-Key) { plans?, decisions? } — بيحدّث الـsnapshot
   ========================================================================== */

const fs = require('node:fs');
const path = require('node:path');
const D = require('./db');
const P = require('./ownerdash-plans');

const SNAP_DIR = path.join(__dirname, 'data', 'owner-room');
const PLANS_FILE = path.join(SNAP_DIR, 'plans.json');
const DECISIONS_FILE = path.join(SNAP_DIR, 'decisions.json');

const OWNER_ROLES = ['admin', 'executive'];
const ACTIONS = ['approve', 'skip', 'stop', 'on', 'off'];
const ACTION_LABEL = { approve: 'موافق', skip: 'اتخطّاه', stop: 'وقّفه', on: 'شغّل', off: 'اقفله' };

function ensure() {
  D.db.exec(`
    CREATE TABLE IF NOT EXISTS od_state(
      kind TEXT NOT NULL, target TEXT NOT NULL, action TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '', by_user TEXT NOT NULL DEFAULT '',
      at TEXT NOT NULL, PRIMARY KEY(kind, target));
    CREATE TABLE IF NOT EXISTS od_log(
      id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, target TEXT NOT NULL,
      action TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', by_user TEXT NOT NULL DEFAULT '', at TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS od_log_at ON od_log(at DESC);
    CREATE TABLE IF NOT EXISTS od_outbox(
      id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, target TEXT NOT NULL,
      action TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', by_user TEXT NOT NULL DEFAULT '',
      at TEXT NOT NULL, written_at TEXT, error TEXT);
    CREATE INDEX IF NOT EXISTS od_outbox_pending ON od_outbox(written_at);
  `);
}
ensure();

const nowISO = () => new Date().toISOString();
const num = (v) => (v == null || v === '' ? null : +v);
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const safeAll = (sql, ...a) => { try { return D.db.prepare(sql).all(...a); } catch (e) { return []; } };
const safeGet = (sql, ...a) => { try { return D.db.prepare(sql).get(...a) || null; } catch (e) { return null; } };
const canSee = (u) => !!(u && (u.is_owner || OWNER_ROLES.includes(String(u.role || ''))));

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return null; }
}

/* ------------------------------- الخطط ---------------------------------- */
// الأرقام من snapshot الشيت (تاب «خطة الإقفال النهائية»): صف لكل بند
// [الكود, الحالة (F), البند الكبير (Y), المرحلة (Z), يمنع الإطلاق (AB)]
function plansBlock() {
  const snap = readJson(PLANS_FILE);
  if (!snap || !Array.isArray(snap.rows)) {
    return {
      available: false, source_code: 'الشيت: خطة الإقفال النهائية', generated_at: null,
      note_code: 'مفيش snapshot من الشيت على السيرفر — شغّل scripts/owner-room-sync.js',
      totals: null, phases: [], doors: [],
    };
  }
  const agg = P.aggregate(snap);
  return Object.assign({
    available: true,
    source_code: 'الشيت: خطة الإقفال النهائية (F الحالة · Y البند الكبير · Z المرحلة · AB يمنع الإطلاق)',
    generated_at: snap.generated_at || null,
    note_code: 'بعد التصفير — الحالات بتترجع بالفحص',
  }, agg);
}

/* ---------------------------- طابور القرارات ----------------------------- */
function decisionsBlock() {
  const snap = readJson(DECISIONS_FILE);
  const state = new Map(safeAll('SELECT target, action, at FROM od_state WHERE kind=?', 'decision').map((r) => [String(r.target), r]));
  if (!snap || !Array.isArray(snap.rows)) {
    return { available: false, source_code: 'الشيت: محتاجين قرار', generated_at: null, rows: [], note_code: 'تاب «محتاجين قرار» لسه مش موجود في الشيت' };
  }
  const rows = snap.rows.filter((r) => r && r.id).map((r) => {
    const s = state.get(String(r.id));
    return {
      id: String(r.id), prio: String(r.prio || 'P2').toUpperCase(),
      ar: r.ar || '', en: r.en || '', blocked_ar: r.blocked_ar || '', blocked_en: r.blocked_en || '',
      impact_ar: r.impact_ar || '', impact_en: r.impact_en || '',
      src_ar: r.src_ar || '', src_en: r.src_en || '',
      state: s ? s.action : 'open', acted_at: s ? s.at : null,
    };
  });
  const order = { P0: 0, P1: 1, P2: 2 };
  rows.sort((a, b) => (order[a.prio] ?? 3) - (order[b.prio] ?? 3));
  return { available: true, source_code: 'الشيت: محتاجين قرار', generated_at: snap.generated_at || null, rows, note: '' };
}

/* -------------------------------- الأرقام -------------------------------- */
function kpis() {
  const K = require('./compute');
  let R = null;
  try { R = K.computeAll(); } catch (e) { R = null; }
  const today = K.todayISO();
  const out = {};
  if (!R) {
    return { available: false, source: 'السيرفر', rows: [], note: 'تعذّر حساب الأرقام' };
  }
  const ops = (R.operations || []);
  const todayOps = ops.filter((o) => String(o.start_date || '').slice(0, 10) === today);
  const ACTIVE = ['جاري التنفيذ', 'في التحميل', 'في الطريق', 'تم التحميل'];
  // «شغالة» = عربيات من الأسطول نفسه (مش أكواد شاحنات اتشالت) وعليها نقلة بحالة شغالة.
  // المجموع = نفس الأسطول، فالرقم مستحيل يعدّي المقام.
  const fleet = new Set((R.trucks || []).map((t) => String(t.code || '')).filter(Boolean));
  const running = new Set(ops.filter((o) => ACTIVE.includes(String(o.status || ''))).map((o) => String(o.truck || '')).filter((c) => c && fleet.has(c)));
  const OPEN_OFFER = ['جديد', 'قيد التسعير', 'مرسل للعميل', 'تفاوض'];
  const openOffers = (R.offers || []).filter((o) => OPEN_OFFER.includes(String(o.status || '')));
  const unassigned = openOffers.filter((o) => !String(o.truck || '').trim());
  // مستحقات العملاء = مجموع الأرصدة الموجبة للأطراف اللي نوعها «عميل» (نفس تعريف compute)
  const receivable = r2((R.parties || [])
    .filter((p) => String(p.type || '').startsWith('عميل') && (+p.balance || 0) > 0)
    .reduce((a, p) => a + (+p.balance || 0), 0));

  out.trips_today = { value: todayOps.length, unit: 'نقلة', source_code: 'السيرفر · operations.start_date = النهاردة' };
  out.revenue_today = { value: r2(todayOps.reduce((a, o) => a + (+o.client_price || 0), 0)), unit: 'ج.م', source_code: 'السيرفر · مجموع سعر العميل لنقلات النهاردة' };
  out.margin_today = { value: r2(todayOps.reduce((a, o) => a + (+o.margin || 0), 0)), unit: 'ج.م', source_code: 'السيرفر · مجموع هامش نقلات النهاردة' };
  out.dues_total = { value: receivable, unit: 'ج.م', source_code: 'السيرفر · مستحقات العملاء (لوحة التحكم)' };
  out.trucks_running = { value: running.size, total: (R.trucks || []).length, unit: 'عربية', source_code: 'السيرفر · عربيات على نقلات شغالة' };
  out.orders_open = { value: openOffers.length, unassigned: unassigned.length, unit: 'طلب', source_code: 'السيرفر · عروض مفتوحة (جديد/تسعير/مرسل/تفاوض)' };
  return { available: true, source: 'السيرفر', at: nowISO(), today, rows: out };
}

/* ------------------------------ صحة النظام ------------------------------- */
function fileAge(file) {
  try { const st = fs.statSync(file); return { at: st.mtime.toISOString(), age_h: r2((Date.now() - st.mtimeMs) / 36e5) }; } catch (e) { return null; }
}

function health() {
  const rows = [];
  const dbOk = !!safeGet('SELECT 1 AS ok');
  rows.push({ key: 'prod', state: dbOk ? 'ok' : 'bad', label_code: dbOk ? 'شغال' : 'واقف', detail_code: dbOk ? 'قاعدة البيانات متاحة' : 'قاعدة البيانات مش متاحة', vars: {}, source_code: 'السيرفر' });

  const srv = fileAge(path.join(__dirname, 'server.js'));
  rows.push(srv
    ? { key: 'deploy', state: 'info', label_at: srv.at, detail_code: 'آخر تعديل على ملفات السيرفر ({h} ساعة)', vars: { h: srv.age_h }, source_code: 'ملفات السيرفر' }
    : { key: 'deploy', state: 'unknown', label_code: 'غير متاح', detail_code: 'مفيش وقت نشر مسجّل', vars: {}, source_code: 'ملفات السيرفر' });

  const tests = readJson(path.join(D.DATA_DIR, 'test-last.json')) || readJson(path.join(__dirname, 'test', '.last-run.json'));
  rows.push(tests
    ? { key: 'tests', state: tests.failed ? 'warn' : 'ok', label: (tests.passed || 0) + '/' + (tests.total || 0), detail_code: 'آخر رن {at}', vars: { at: tests.at || '' }, source_code: 'سجل التيستات' }
    : { key: 'tests', state: 'unknown', label_code: 'غير متاح', detail_code: 'مفيش سجل رن محفوظ على السيرفر', vars: {}, source_code: 'سجل التيستات' });

  const gate = readJson(path.join(D.DATA_DIR, 'gate-last.json'));
  rows.push(gate
    ? { key: 'gate', state: gate.ok ? 'ok' : 'bad', label_code: gate.ok ? 'عدّى' : 'راسب', detail_at: gate.at || null, vars: {}, source_code: 'بوابة النشر' }
    : { key: 'gate', state: 'unknown', label_code: 'غير متاح', detail_code: 'مفيش سجل بوابة نشر', vars: {}, source_code: 'بوابة النشر' });

  const bdir = path.join(D.DATA_DIR, 'backups');
  let lastBackup = null;
  try {
    const files = fs.readdirSync(bdir).map((f) => ({ f, st: fs.statSync(path.join(bdir, f)) })).sort((a, b) => b.st.mtimeMs - a.st.mtimeMs);
    if (files.length) lastBackup = { at: files[0].st.mtime.toISOString(), age_h: r2((Date.now() - files[0].st.mtimeMs) / 36e5) };
  } catch (e) { /* مفيش مجلد */ }
  rows.push(lastBackup
    ? { key: 'backup', state: lastBackup.age_h <= 30 ? 'ok' : 'warn', label: lastBackup.at.slice(0, 16).replace('T', ' '), detail_code: 'آخر نسخة ({h} ساعة)', vars: { h: lastBackup.age_h }, source_code: 'مجلد النسخ' }
    : { key: 'backup', state: 'unknown', label_code: 'غير متاح', detail_code: 'مفيش نسخة محفوظة على السيرفر', vars: {}, source_code: 'مجلد النسخ' });

  const mon = readJson(path.join(D.DATA_DIR, 'monitor-last.json'));
  rows.push(mon
    ? { key: 'monitor', state: mon.down ? 'bad' : 'ok', label_code: mon.down ? 'فيه تنبيه' : 'سليم', detail_at: mon.at || null, vars: {}, source_code: 'المراقبة' }
    : { key: 'monitor', state: 'unknown', label_code: 'غير متاح', detail_code: 'مفيش سجل مراقبة على السيرفر', vars: {}, source_code: 'المراقبة' });

  const up = process.uptime();
  return { available: true, source_code: 'السيرفر', uptime_h: r2(up / 3600), rows };
}

/* ------------------------------- التنبيهات ------------------------------- */
function alerts() {
  const rows = [];
  const sh = safeGet("SELECT COUNT(*) AS n FROM shortages WHERE status IS NULL OR status='بانتظار القرار'");
  if (sh && sh.n) rows.push({ tone: 'warn', kind: 'shortages', n: sh.n, source_code: 'السيرفر · shortages' });
  const inc = safeGet("SELECT COUNT(*) AS n FROM incidents WHERE status IS NULL OR status NOT IN ('تم الحل','مغلق','مقفول','ملغى')");
  if (inc && inc.n) rows.push({ tone: 'bad', kind: 'incidents', n: inc.n, source_code: 'السيرفر · incidents' });
  const inv = safeGet("SELECT COUNT(*) AS n FROM invoices WHERE status IN ('متأخرة','مستحقة')");
  if (inv && inv.n) rows.push({ tone: 'warn', kind: 'invoices', n: inv.n, source_code: 'السيرفر · invoices' });
  const late = safeGet("SELECT COUNT(*) AS n FROM operations WHERE status IN ('جاري التنفيذ','في الطريق') AND start_date IS NOT NULL AND date(start_date) < date('now','-3 day')");
  if (late && late.n) rows.push({ tone: 'warn', kind: 'late_ops', n: late.n, source_code: 'السيرفر · operations' });
  return { available: true, source_code: 'السيرفر', rows };
}

/* --------------------------------- الفريق -------------------------------- */
function team() {
  const STALE_MS = 30 * 60 * 1000;
  const agents = safeAll('SELECT agent_key, name_ar, name_en, role, state, current_task, last_heartbeat FROM agent_status');
  const state = new Map(safeAll('SELECT target, action, at FROM od_state WHERE kind=?', 'team').map((r) => [String(r.target), r]));
  const rows = agents.map((a) => {
    const hb = Date.parse(String(a.last_heartbeat || ''));
    const stale = !Number.isFinite(hb) || (Date.now() - hb) > STALE_MS;
    const s = state.get('agent:' + a.agent_key);
    let st = String(a.state || '').trim();
    if (!st) st = stale ? 'واقف' : 'شغال';
    if (s && s.action === 'stop') st = 'موقوف';
    if (s && s.action === 'approve') st = 'مقبول';
    return {
      key: 'agent:' + a.agent_key, kind: 'agent', name: a.name_ar || a.agent_key, name_en: a.name_en || '',
      role: a.role || '', state: st, current: a.current_task || '', waiting: stale ? 'من غير نبض' : '',
      acted: s ? s.action : null,
    };
  });
  const humans = safeAll("SELECT username, role, COALESCE(NULLIF(name,''), username) AS name FROM users WHERE COALESCE(active,1)=1 LIMIT 60");
  for (const h of humans) {
    const s = state.get('human:' + h.username);
    rows.push({ key: 'human:' + h.username, kind: 'human', name: h.name, name_en: '', role: h.role || '', state: s && s.action === 'stop' ? 'موقوف' : 'شغال', current: '', waiting: '', acted: s ? s.action : null });
  }
  return { available: true, source_code: 'السيرفر · agent_status + users', agents: rows.filter((r) => r.kind === 'agent').length, humans: rows.filter((r) => r.kind === 'human').length, rows };
}

/* ----------------------------- نبض التشغيل ------------------------------- */
function pulse() {
  const rows = safeAll("SELECT code, status, start_date, truck, driver FROM operations ORDER BY COALESCE(start_date, created_at) DESC, id DESC LIMIT 10");
  return { available: true, source_code: 'السيرفر · operations', rows: rows.map((r) => ({ code: r.code, state: r.status || '', at: r.start_date || '', truck: r.truck || '', driver: r.driver || '' })) };
}

function full() {
  return { at: nowISO(), kpis: kpis(), plans: plansBlock(), health: health(), decisions: decisionsBlock(), alerts: alerts(), team: team(), pulse: pulse() };
}

/* -------------------------------- الأفعال -------------------------------- */
function record(kind, target, action, u, note) {
  const at = nowISO(), by = (u && (u.username || u.name)) || '';
  D.db.prepare('INSERT INTO od_state(kind,target,action,note,by_user,at) VALUES(?,?,?,?,?,?) ON CONFLICT(kind,target) DO UPDATE SET action=excluded.action, note=excluded.note, by_user=excluded.by_user, at=excluded.at')
    .run(kind, target, action, String(note || ''), by, at);
  D.db.prepare('INSERT INTO od_log(kind,target,action,note,by_user,at) VALUES(?,?,?,?,?,?)').run(kind, target, action, String(note || ''), by, at);
  const out = D.db.prepare('INSERT INTO od_outbox(kind,target,action,note,by_user,at) VALUES(?,?,?,?,?,?)').run(kind, target, action, String(note || ''), by, at);
  return { id: Number(out.lastInsertRowid), at };
}

function applyTeam(action, key) {
  // «وقّفه» بيوقف الوكيل فعلاً في جدول حالته؛ «شغّله» بيرجّعه.
  const k = String(key || '').replace(/^agent:/, '');
  if (!k) return false;
  const st = action === 'stop' ? 'موقوف' : action === 'on' ? 'شغال' : null;
  if (!st) return false;
  const r = D.db.prepare('UPDATE agent_status SET state=?, updated_at=? WHERE agent_key=?').run(st, nowISO(), k);
  return r.changes > 0;
}

function route(ctx) {
  const { res, p, method, u, send, readBody, bad, forbid, nf, req } = ctx;
  if (!p || p[0] !== 'owner-room') return false;
  if (!canSee(u)) { forbid('غرفة المالك للمالك والإدارة بس.'); return true; }

  if (p.length === 1 && method === 'GET') { send(res, 200, full()); return true; }

  if (p[1] === 'decision' && p[3] === 'action' && method === 'POST') return (async () => {
    const body = await readBody(req);
    const action = String((body && body.action) || '');
    if (!ACTIONS.includes(action)) throw bad('إجراء غير معروف');
    const target = decodeURIComponent(p[2] || '');
    if (!target) throw bad('مفيش قرار محدد');
    const r = record('decision', target, action, u, body && body.note);
    send(res, 200, { ok: true, target, action, label: ACTION_LABEL[action] || action, at: r.at, queued: r.id });
    return true;
  })();

  if (p[1] === 'team' && p[3] === 'action' && method === 'POST') return (async () => {
    const body = await readBody(req);
    const action = String((body && body.action) || '');
    if (!ACTIONS.includes(action)) throw bad('إجراء غير معروف');
    const key = decodeURIComponent(p[2] || '');
    const applied = applyTeam(action, key);
    const r = record('team', key, action, u, body && body.note);
    send(res, 200, { ok: true, target: key, action, applied, label: ACTION_LABEL[action] || action, at: r.at, queued: r.id });
    return true;
  })();

  // مسارات المزامنة (مفتاح X-Sync-Key زي تصدير الشيت)
  if (p[1] === 'outbox' || p[1] === 'ingest') {
    let keyOk = () => false;
    try { keyOk = require('./sheet-export').keyOk; } catch (e) { keyOk = () => false; }
    const given = String((req && req.headers && (req.headers['x-sync-key'] || req.headers['X-Sync-Key'])) || '');
    if (!keyOk(given)) { send(res, 401, { error: 'مفتاح المزامنة غلط' }); return true; }

    if (p[1] === 'outbox' && method === 'GET') {
      send(res, 200, { at: nowISO(), rows: safeAll('SELECT id, kind, target, action, note, by_user, at FROM od_outbox WHERE written_at IS NULL ORDER BY id LIMIT 200') });
      return true;
    }
    if (p[1] === 'outbox' && p[2] && p[3] === 'ack' && method === 'POST') return (async () => {
      const body = await readBody(req);
      const id = parseInt(p[2], 10);
      if (!id) throw bad('مفيش رقم طلب');
      const ok = !(body && body.error);
      D.db.prepare('UPDATE od_outbox SET written_at=?, error=? WHERE id=?').run(ok ? nowISO() : null, ok ? null : String(body.error).slice(0, 500), id);
      send(res, 200, { ok: true, id, written: ok });
      return true;
    })();
    if (p[1] === 'ingest' && method === 'POST') return (async () => {
      const body = await readBody(req);
      fs.mkdirSync(SNAP_DIR, { recursive: true });
      let wrote = [];
      if (body && body.plans && Array.isArray(body.plans.rows)) {
        fs.writeFileSync(PLANS_FILE, JSON.stringify({ generated_at: body.plans.generated_at || nowISO(), source: body.plans.source || 'sheet', rows: body.plans.rows }));
        wrote.push('plans');
      }
      if (body && body.decisions && Array.isArray(body.decisions.rows)) {
        fs.writeFileSync(DECISIONS_FILE, JSON.stringify({ generated_at: body.decisions.generated_at || nowISO(), source: body.decisions.source || 'sheet', rows: body.decisions.rows }));
        wrote.push('decisions');
      }
      send(res, 200, { ok: true, wrote });
      return true;
    })();
  }

  return false;
}

module.exports = { route, full, plansBlock, decisionsBlock, kpis, health, alerts, team, pulse, canSee, PHASES: P.PHASES, CLOSED: P.CLOSED, SNAP_DIR, PLANS_FILE, DECISIONS_FILE };
