'use strict';
// داشبورد السجل — API (2026-12-11)
// 2026-01-02 (SHEET-NODE-LOG-EMPTY · قرار DASH-LOG-READ-DEVPLAN): **القراءة** بقت من dev_plan.
//   قبل كده كانت بتقرا dash_items، ومفيش أي كود في النظام بيكتب في dash_items (لا استيراد ولا بذر
//   ولا راوت إنشاء) — فالشاشة كانت بتعرض ٠ بند · ٠ موصولة · ٠ بلا رابط، وسجل البنود الحقيقي
//   (dev_plan اللي roadmap.js بيملاه من خارطة الطريق) مش واصل لها خالص.
//   قرار main: مصدر واحد للقراءة — dev_plan.
//   الكتابة (POST) لسه على dash_items ومش بتنادى من الشاشة (الشاشة «قراءة فقط») — سايبينها لأن
//   تنبيه الوقف PROJ-STALL-ALERT متوصّل بيها؛ نقل التنبيه لمسار dev_plan بند مستقل.

const D = require('./db');

// مين يعدّل بند
const WRITE_ROLES = ['admin', 'executive', 'operations'];
const REVIEW_ROLES = ['admin', 'executive', 'reviewer'];            // مين يسجل مراجعة
const EXTERNAL_ROLES = ['portal', 'driver', 'agent', 'applicant'];  // حسابات برّه: ممنوعة
const STATUS = ['شغال', 'مفتوح', 'موقوف على طرف خارجي', 'موقوف على قرار محمد', 'خلص'];
const OWNERS = ['المالك', 'وكيل التطبيق', 'وكيل النشر والتشغيل', 'غرفة العمليات', 'وكيل التوثيق والمعايير', 'وكيل القانون والعقود', 'وكيل الأمن والجهات الخارجية'];
const FIELDS = ['status', 'owner', 'evidence_url', 'reviewed_by', 'reviewed_at', 'review_evidence'];

const isStaff = (u) => !!u && !EXTERNAL_ROLES.includes(u.role);
const canWrite = (u) => isStaff(u) && WRITE_ROLES.includes(u.role);
const canReview = (u) => isStaff(u) && REVIEW_ROLES.includes(u.role);
const clean = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max || 200);
const urlOk = (v) => !v || (v.length <= 500 && /^https?:\/\/[^\s]+$/i.test(v));
const isoOk = (v) => !v || /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2})?(\.\d+)?Z?)?$/.test(v);
const nowIso = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z');
const tx = (fn) => { D.db.exec('BEGIN IMMEDIATE'); try { const r = fn(); D.db.exec('COMMIT'); return r; } catch (e) { try { D.db.exec('ROLLBACK'); } catch (e2) { } throw e; } };

// سطر البند زي ما الشاشة عايزاه، من dev_plan. الكود المعروض = ref (كود خارطة الطريق)،
// ولو مفيش ref نستخدم PL-#### (نفس ترقيم شاشة خطة التطوير).
const LOG = `(SELECT i.id,
  COALESCE(NULLIF(TRIM(i.ref),''), 'PL-' || printf('%04d', i.id)) code,
  i.title,
  COALESCE(NULLIF(TRIM(i.group_name),''), NULLIF(TRIM(i.dept),''), 'غير مصنّف') section,
  i.status,
  COALESCE(i.owner,'') owner,
  CASE WHEN i.evidence LIKE 'http%' THEN 1 ELSE 0 END has_link,
  CASE WHEN i.evidence LIKE 'http%' THEN TRIM(i.evidence) ELSE '' END link,
  COALESCE(i.evidence,'') evidence,
  COALESCE(i.due,'') due_date,
  COALESCE(i.updated_at,'') updated_at,
  COALESCE(i.created_at,'') created_at
  FROM dev_plan i)`;

function summary() {
  const one = (sql) => D.db.prepare(sql).get() || {};
  const byStatus = D.db.prepare('SELECT status, count(*) c FROM ' + LOG + ' l GROUP BY status ORDER BY c DESC').all();
  const byOwner = D.db.prepare("SELECT CASE WHEN owner='' THEN 'غير معيّن' ELSE owner END owner, count(*) c FROM " + LOG + ' l GROUP BY 1 ORDER BY c DESC').all();
  const sections = D.db.prepare('SELECT section, count(*) total, SUM(has_link) with_link FROM ' + LOG + ' l GROUP BY section ORDER BY total DESC').all();
  const secStatus = D.db.prepare('SELECT section, status, count(*) c FROM ' + LOG + ' l GROUP BY section, status').all();
  const map = {};
  for (const r of secStatus) { (map[r.section] = map[r.section] || {})[r.status] = r.c; }
  const standards = D.db.prepare("SELECT code,name,version,url,0 items FROM dash_standards ORDER BY sort").all();
  return {
    totals: {
      items: one('SELECT count(*) c FROM ' + LOG + ' l').c,
      with_link: one('SELECT count(*) c FROM ' + LOG + ' l WHERE has_link=1').c,
      no_link: one('SELECT count(*) c FROM ' + LOG + ' l WHERE has_link=0').c,
      flagged_external: 0,
      legacy_no_review: 0,
      done: one("SELECT count(*) c FROM " + LOG + " l WHERE status LIKE 'مقفول%'").c,
      done_without_review: one("SELECT count(*) c FROM " + LOG + " l WHERE status LIKE 'مقفول%' AND has_link=0").c,
      gaps: one('SELECT count(*) c FROM dash_gaps').c,
      events: one('SELECT count(*) c FROM dev_plan_hist').c
    },
    by_status: byStatus, by_owner: byOwner,
    by_section: sections.map((s) => ({ section: s.section, total: s.total, with_link: s.with_link || 0, statuses: map[s.section] || {} })),
    standards,
    undefined_standard_items: 0,
    last_event_at: (one('SELECT MAX(at) m FROM dev_plan_hist').m) || null,
    source: 'dev_plan'
  };
}

function listItems(qs) {
  const w = [], a = [];
  const section = clean(qs.get('section'), 60); if (section) { w.push('l.section=?'); a.push(section); }
  const status = clean(qs.get('status'), 40); if (status) { w.push('l.status=?'); a.push(status); }
  const owner = clean(qs.get('owner'), 60); if (owner) { w.push('l.owner=?'); a.push(owner); }
  if (qs.get('link') === '1') w.push('l.has_link=1');
  if (qs.get('link') === '0') w.push('l.has_link=0');
  const q = clean(qs.get('q'), 80); if (q) { w.push('(l.title LIKE ? OR l.code LIKE ?)'); a.push('%' + q + '%', '%' + q + '%'); }
  const where = w.length ? ' WHERE ' + w.join(' AND ') : '';
  const limit = Math.min(1000, Math.max(1, parseInt(qs.get('limit') || '600', 10) || 600));
  const offset = Math.max(0, parseInt(qs.get('offset') || '0', 10) || 0);
  const rows = D.db.prepare('SELECT l.* FROM ' + LOG + ' l' + where + ' ORDER BY l.section, l.code LIMIT ? OFFSET ?').all(...a, limit, offset);
  const total = D.db.prepare('SELECT count(*) c FROM ' + LOG + ' l' + where).get(...a).c;
  return { total, limit, offset, rows, source: 'dev_plan' };
}

function itemWithEvents(code) {
  const it = D.db.prepare('SELECT * FROM ' + LOG + ' l WHERE l.code=?').get(String(code || ''));
  if (!it) return null;
  const hist = D.db.prepare('SELECT id,at,by,action,field,before,after,decision_txt FROM dev_plan_hist WHERE item_id=? ORDER BY id DESC LIMIT 200').all(+it.id);
  const proofs = D.db.prepare('SELECT id,kind,title,url,name,review_status,by,at FROM dev_plan_proof WHERE plan_id=? ORDER BY id DESC LIMIT 100').all(+it.id);
  const events = hist.map((h) => ({ at: h.at || '', by: h.by || '', status: [h.action, h.field].filter(Boolean).join(' · '), evidence: String(h.after || h.before || '') }))
    .concat(proofs.map((p) => ({ at: p.at || '', by: p.by || '', status: 'إثبات · ' + String(p.kind || ''), evidence: [p.title || p.name || '', p.url || '', p.review_status || ''].filter(Boolean).join(' — ') })))
    .sort((x, y) => String(y.at).localeCompare(String(x.at)));
  return { item: it, events };
}

// تحقق المدخلات: أي حقل غير موجود في القائمة = رفض، وأي قيمة خارج المسموح = رفض برسالة مفهومة
function validate(body, u, cur, H) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new H(400, 'الطلب لازم يكون كائن JSON');
  const keys = Object.keys(body);
  const extra = keys.filter((k) => !FIELDS.includes(k));
  if (extra.length) throw new H(400, 'حقول غير مسموحة: ' + extra.join(', '));
  if (!keys.length) throw new H(400, 'لا يوجد أي تغيير في الطلب');
  const out = {};
  if ('status' in body) { const v = clean(body.status, 40); if (!STATUS.includes(v)) throw new H(400, 'حالة غير معروفة'); out.status = v; }
  if ('owner' in body) { const v = clean(body.owner, 60); if (!OWNERS.includes(v)) throw new H(400, 'مسؤول غير معروف'); out.owner = v; }
  if ('evidence_url' in body) { const v = clean(body.evidence_url, 500); if (!urlOk(v)) throw new H(400, 'لينك الدليل لازم يبدأ بـhttp(s) وبدون مسافات، أو سيب الخانة فاضية'); out.evidence_url = v; }
  const revKeys = ['reviewed_by', 'reviewed_at', 'review_evidence'];
  if (revKeys.some((k) => k in body)) {
    if (!canReview(u)) throw new H(403, 'تسجيل المراجعة لدور المراجعة أو الإدارة بس');
    const by = clean(body.reviewed_by, 80), at = clean(body.reviewed_at, 40), ev = clean(body.review_evidence, 500);
    if (!by || !at || !ev) throw new H(400, 'المراجعة لازم تلاتة مع بعض: مين راجع + إمتى + دليل المراجعة');
    if (!isoOk(at)) throw new H(400, 'تاريخ المراجعة لازم يكون YYYY-MM-DD أو ISO');
    if (by === String(u.username || '')) throw new H(400, 'يجب أن يكون المراجع غير منفّذ التغيير');
    out.reviewed_by = by; out.reviewed_at = at; out.review_evidence = ev;
  }
  const nextStatus = out.status || cur.status;
  const hasReview = (out.reviewed_by || cur.reviewed_by) && (out.reviewed_at || cur.reviewed_at) && (out.review_evidence || cur.review_evidence);
  if (nextStatus === 'خلص' && !hasReview && !cur.legacy_no_review) {
    throw new H(400, 'لا يمكن التحويل إلى «خلص» بدون مراجعة: اكتب مَن راجع + التاريخ + دليل المراجعة');
  }
  if (['خلص','معتمد'].includes(nextStatus)) {
    try { require('./dashgate').enforce(Object.assign({}, cur, out), nextStatus, u && u.username); }
    catch (e) { if (e && e.code === 'GATE_BLOCK') throw new H(422, e.message); throw e; }
  }
  return out;
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, url, HttpErr: H } = ctx;
  if (p[0] !== 'dashboard') return false;
  if (!isStaff(u)) throw new H(401, 'محتاج تسجيل دخول بحساب ستاف');

  if (method === 'GET' && p[1] === 'summary') { send(res, 200, Object.assign(summary(), { can_write: canWrite(u), can_review: canReview(u) })); return true; }
  if (method === 'GET' && p[1] === 'items') { send(res, 200, listItems(url.searchParams)); return true; }
  if (method === 'GET' && p[1] === 'standards') { send(res, 200, { rows: D.db.prepare('SELECT code,name,version,url,note FROM dash_standards ORDER BY sort').all() }); return true; }
  if (method === 'GET' && p[1] === 'gaps') { send(res, 200, { rows: D.db.prepare('SELECT code,gap,prover,evidence,note FROM dash_gaps ORDER BY code').all() }); return true; }
  if (method === 'GET' && p[1] === 'events') {
    const limit = Math.min(500, Math.max(1, parseInt(url.searchParams.get('limit') || '100', 10) || 100));
    const code = clean(url.searchParams.get('code'), 40);
    const rows = code
      ? D.db.prepare('SELECT id,at,item_code,kind,field,from_value,to_value,actor,note FROM dash_events WHERE item_code=? ORDER BY id DESC LIMIT ?').all(code, limit)
      : D.db.prepare('SELECT id,at,item_code,kind,field,from_value,to_value,actor,note FROM dash_events ORDER BY id DESC LIMIT ?').all(limit);
    send(res, 200, { rows }); return true;
  }
  if (p[1] === 'item' && p[2]) {
    const code = clean(p[2], 40);
    if (method === 'GET') { const r = itemWithEvents(code); if (!r) throw new H(404, 'البند غير موجود'); send(res, 200, r); return true; }
    if (method === 'POST') {
      if (!canWrite(u)) throw new H(403, 'التعديل من الشاشة لدور التشغيل أو الإدارة');
      const cur = D.db.prepare('SELECT * FROM dash_items WHERE code=?').get(code);
      if (!cur) throw new H(404, 'البند غير موجود');
      const body = await readBody(req, 64 * 1024);
      const patch = validate(body, u, cur, H);
      const sets = Object.keys(patch);
      if (!sets.length) throw new H(400, 'لا يوجد أي تغيير');
      const actor = String(u.username || u.name || 'unknown').slice(0, 80);   // الفاعل من الجلسة
      try {
        tx(() => {
          D.db.prepare('UPDATE dash_ctx SET actor=? WHERE id=1').run(actor);
          D.db.prepare('UPDATE dash_items SET ' + sets.map((k) => k + '=?').join(',') + ', updated_at=? WHERE code=?')
            .run(...sets.map((k) => patch[k]), nowIso(), code);
        });
      } catch (e) {
        if (/CHECK|constraint/i.test(String(e && e.message))) throw new H(400, 'التغيير اترفض: الحالة «خلص» تحتاج مراجعة كاملة');
        throw e;
      }
      // PROJ-STALL-ALERT (2026-12-25): الحالة اتحولت لـ«موقوف …» ⇒ تنبيه فوري للإدارة وغرفة العمليات.
      // لو التنبيه ماوصلش بنقولها صريحة للشاشة — مفيش «اتحفظ» ساكت على تنبيه ضايع.
      let stallAlert = null;
      try { stallAlert = require('./dashstall').onStatusChange(Object.assign({ code }, cur), Object.assign({ code }, cur, patch), actor); }
      catch (e) { stallAlert = { ok: false, error: String((e && e.message) || e).slice(0, 200) }; }
      try { const AL = require('./actionlog'); const before = {}; sets.forEach((k) => { before[k] = cur[k]; });
        AL.log({ action: 'update', surface: 'dashboard', entity: 'dash_items', entity_id: code, item_code: code, username: actor, role: u.role, before, after: patch, detail: 'dashboard edit: ' + sets.join(' | ') }); } catch (e) { }   // GOV-003
      const _out = itemWithEvents(code);
      if (stallAlert && stallAlert.ok === false) _out.alert_warning = 'اتحفظ، بس تنبيه الوقف ماوصلش: ' + String(stallAlert.error || '').slice(0, 200);
      send(res, 200, _out); return true;
    }
  }
  if (!p[1]) return false;   // 2026-12-13: /api/dashboard الفارغ يخدمه server.js:1498 لا هذا الموديول
  throw new H(404, 'مسار غير موجود');
}

module.exports = { route, summary, isStaff, canWrite, canReview, STATUS, OWNERS };
