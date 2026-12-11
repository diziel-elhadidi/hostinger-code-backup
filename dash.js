'use strict';
// داشبورد السجل — API (2026-12-11)
// المصدر: جداول dash_* في نفس قاعدة البيانات. كل تغيير من الشاشة بيمشي من هنا،
// والفاعل = المستخدم صاحب الجلسة (مش أي قيمة جاية من الفورم).

const D = require('./db');
const EV = require('./evidence');

const WRITE_ROLES = ['admin', 'executive', 'operations', 'data'];   // مين يعدّل بند
const REVIEW_ROLES = ['admin', 'executive', 'reviewer'];            // مين يسجل مراجعة
const EXTERNAL_ROLES = ['portal', 'driver', 'agent', 'applicant'];  // حسابات برّه: ممنوعة
const STATUS = ['شغال', 'مفتوح', 'موقوف على طرف خارجي', 'موقوف على قرار محمد', 'معتمد', 'خلص'];
const OWNERS = ['المالك', 'كلود', 'وكيل الحسابات والتحصيل', 'وكيل التطبيق', 'وكيل النشر والتشغيل', 'غرفة العمليات', 'وكيل التوثيق والمعايير', 'وكيل القانون والعقود', 'وكيل الأمن والجهات الخارجية'];
const FIELDS = ['status', 'owner', 'evidence_url', 'reviewed_by', 'reviewed_at', 'review_evidence'];

const isStaff = (u) => !!u && !EXTERNAL_ROLES.includes(u.role);
const canWrite = (u) => isStaff(u) && WRITE_ROLES.includes(u.role);
const canReview = (u) => isStaff(u) && REVIEW_ROLES.includes(u.role);
const clean = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max || 200);
const urlOk = (v) => !v || (v.length <= 500 && /^https?:\/\/[^\s]+$/i.test(v));
const isoOk = (v) => !v || /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2})?(\.\d+)?Z?)?$/.test(v);
const nowIso = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z');
const tx = (fn) => { D.db.exec('BEGIN IMMEDIATE'); try { const r = fn(); D.db.exec('COMMIT'); return r; } catch (e) { try { D.db.exec('ROLLBACK'); } catch (e2) { } throw e; } };

const SELECT_ITEM = `SELECT i.code,i.title,i.section,i.status,i.owner,i.evidence_url,i.has_link,i.standard_code,
  COALESCE(s.name,'') standard_name, COALESCE(s.version,'') standard_version, i.is_external,i.last_update,i.due_date,i.needed,
  i.reviewed_by,i.reviewed_at,i.review_evidence,i.legacy_no_review,i.updated_at
  FROM dash_items i LEFT JOIN dash_standards s ON s.code=i.standard_code`;

function summary() {
  const one = (sql) => D.db.prepare(sql).get();
  const byStatus = D.db.prepare('SELECT status, count(*) c FROM dash_items GROUP BY status ORDER BY c DESC').all();
  const byOwner = D.db.prepare('SELECT owner, count(*) c FROM dash_items GROUP BY owner ORDER BY c DESC').all();
  const sections = D.db.prepare('SELECT section, count(*) total, SUM(has_link) with_link FROM dash_items GROUP BY section ORDER BY total DESC').all();
  const secStatus = D.db.prepare('SELECT section, status, count(*) c FROM dash_items GROUP BY section, status').all();
  const map = {};
  for (const r of secStatus) { (map[r.section] = map[r.section] || {})[r.status] = r.c; }
  const standards = D.db.prepare(`SELECT s.code,s.name,s.version,s.url,(SELECT count(*) FROM dash_items i WHERE i.standard_code=s.code) items
    FROM dash_standards s ORDER BY s.sort`).all();
  return {
    totals: {
      items: one('SELECT count(*) c FROM dash_items').c,
      with_link: one('SELECT count(*) c FROM dash_items WHERE has_link=1').c,
      no_link: one('SELECT count(*) c FROM dash_items WHERE has_link=0').c,
      flagged_external: one('SELECT count(*) c FROM dash_items WHERE is_external=1').c,
      legacy_no_review: one('SELECT count(*) c FROM dash_items WHERE legacy_no_review=1').c,
      done: one("SELECT count(*) c FROM dash_items WHERE status='خلص'").c,
      done_without_review: one("SELECT count(*) c FROM dash_items WHERE status='خلص' AND (reviewed_by IS NULL OR reviewed_at IS NULL OR review_evidence IS NULL)").c,
      gaps: one('SELECT count(*) c FROM dash_gaps').c,
      events: one('SELECT count(*) c FROM dash_events').c
    },
    by_status: byStatus, by_owner: byOwner,
    by_section: sections.map((s) => ({ section: s.section, total: s.total, with_link: s.with_link, statuses: map[s.section] || {} })),
    standards,
    undefined_standard_items: one("SELECT count(*) c FROM dash_items WHERE standard_code<>'' AND standard_code NOT IN (SELECT code FROM dash_standards)").c,
    last_event_at: (one('SELECT MAX(at) m FROM dash_events') || {}).m || null
  };
}

function decisions(qs) {
  const w = [], a = [];
  const section = clean(qs.get('section'), 60); if (section) { w.push('section=?'); a.push(section); }
  const status = clean(qs.get('status'), 40); if (status) { w.push('status=?'); a.push(status); }
  const q = clean(qs.get('q'), 80); if (q) { w.push('(body LIKE ? OR item_code LIKE ? OR section LIKE ?)'); a.push('%' + q + '%', '%' + q + '%', '%' + q + '%'); }
  const where = w.length ? ' WHERE ' + w.join(' AND ') : '';
  const rows = D.db.prepare('SELECT id,section,item_code,body,decided_at,status,kind FROM dash_decisions' + where + ' ORDER BY section, decided_at DESC, id DESC LIMIT 2000').all(...a);
  const sections = D.db.prepare('SELECT section, count(*) c FROM dash_decisions GROUP BY 1 ORDER BY c DESC').all();
  const statuses = D.db.prepare('SELECT status, count(*) c FROM dash_decisions GROUP BY 1 ORDER BY c DESC').all();
  return { total: rows.length, rows, sections, statuses };
}

function listItems(qs) {
  const w = [], a = [];
  const section = clean(qs.get('section'), 60); if (section) { w.push('i.section=?'); a.push(section); }
  const status = clean(qs.get('status'), 40); if (status) { w.push('i.status=?'); a.push(status); }
  const owner = clean(qs.get('owner'), 60); if (owner) { w.push('i.owner=?'); a.push(owner); }
  if (qs.get('link') === '1') w.push('i.has_link=1');
  if (qs.get('link') === '0') w.push('i.has_link=0');
  if (qs.get('ext') === '1') w.push('i.is_external=1');
  const q = clean(qs.get('q'), 80); if (q) { w.push('(i.title LIKE ? OR i.code LIKE ?)'); a.push('%' + q + '%', '%' + q + '%'); }
  const where = w.length ? ' WHERE ' + w.join(' AND ') : '';
  const limit = Math.min(1000, Math.max(1, parseInt(qs.get('limit') || '600', 10) || 600));
  const offset = Math.max(0, parseInt(qs.get('offset') || '0', 10) || 0);
  const rows = D.db.prepare(SELECT_ITEM + where + ' ORDER BY i.section, i.code LIMIT ? OFFSET ?').all(...a, limit, offset);
  const total = D.db.prepare('SELECT count(*) c FROM dash_items i' + where).get(...a).c;
  return { total, limit, offset, rows };
}

function itemWithEvents(code) {
  const it = D.db.prepare(SELECT_ITEM + ' WHERE i.code=?').get(code);
  if (!it) return null;
  const events = D.db.prepare('SELECT id,at,kind,field,from_value,to_value,actor,note FROM dash_events WHERE item_code=? ORDER BY id DESC LIMIT 200').all(code);
  return { item: it, events };
}

// تحقق المدخلات: أي حقل مش في القايمة = رفض، وأي قيمة خارج المسموح = رفض برسالة مفهومة
function validate(body, u, cur, H) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new H(400, 'الطلب لازم يكون كائن JSON');
  const keys = Object.keys(body);
  const extra = keys.filter((k) => !FIELDS.includes(k));
  if (extra.length) throw new H(400, 'حقول غير مسموحة: ' + extra.join(', '));
  if (!keys.length) throw new H(400, 'مفيش أي تغيير في الطلب');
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
    if (by === String(u.username || '')) throw new H(400, 'اللي يراجع لازم يكون غير اللي نفّذ التغيير');
    out.reviewed_by = by; out.reviewed_at = at; out.review_evidence = ev;
  }
  const nextStatus = out.status || cur.status;
  const hasReview = (out.reviewed_by || cur.reviewed_by) && (out.reviewed_at || cur.reviewed_at) && (out.review_evidence || cur.review_evidence);
  if (nextStatus === 'خلص' && !hasReview && !cur.legacy_no_review) {
    throw new H(400, 'مش ممكن تتحول «خلص» من غير مراجعة: اكتب مين راجع + التاريخ + دليل المراجعة');
  }
  return out;
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, url, HttpErr: H } = ctx;
  if (p[0] !== 'dashboard') return false;
  if (!isStaff(u)) throw new H(401, 'محتاج تسجيل دخول بحساب ستاف');

  if (method === 'GET' && p[1] === 'summary') { send(res, 200, Object.assign(summary(), { can_write: canWrite(u), can_review: canReview(u) })); return true; }
  if (method === 'GET' && p[1] === 'decisions') { send(res, 200, decisions(url.searchParams)); return true; }   // سجل القرارات (dash_decisions)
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
      if (!sets.length) throw new H(400, 'مفيش أي تغيير');
      const actor = String(u.username || u.name || 'unknown').slice(0, 80);   // الفاعل من الجلسة
      // مهمة ٧: «خلص» (أو تغيير دليل بند خلصان) محتاج لينك بيفتح فعلاً، والنتيجة بتتسجل في السجل
      const link = 'evidence_url' in patch ? patch.evidence_url : cur.evidence_url;
      if ((patch.status || cur.status) === 'خلص' && (cur.status !== 'خلص' || ('evidence_url' in patch && link !== cur.evidence_url))) {
        if (!link) throw new H(400, 'مش ممكن تتحول «خلص» من غير لينك دليل');
        const r = await EV.check(link);
        D.db.prepare('INSERT INTO dash_events (at, item_code, kind, field, to_value, actor, note) VALUES (?,?,?,?,?,?,?)').run(nowIso(), code, 'evidence_check', 'evidence_url', link, actor, r.code);
        if (!r.ok) throw new H(400, 'لينك الدليل ما فتحش (' + r.code + '). لازم https وعنوان عام وبيرد 200.');
      }
      try {
        tx(() => {
          D.db.prepare('UPDATE dash_ctx SET actor=? WHERE id=1').run(actor);
          D.db.prepare('UPDATE dash_items SET ' + sets.map((k) => k + '=?').join(',') + ', updated_at=? WHERE code=?')
            .run(...sets.map((k) => patch[k]), nowIso(), code);
        });
      } catch (e) {
        if (/CHECK|constraint/i.test(String(e && e.message))) throw new H(400, 'التغيير اترفض: الحالة «خلص» محتاجة مراجعة كاملة');
        throw e;
      }
      try { const AL = require('./actionlog'); const before = {}; sets.forEach((k) => { before[k] = cur[k]; });
        AL.log({ action: 'update', surface: 'dashboard', entity: 'dash_items', entity_id: code, item_code: code, username: actor, role: u.role, before, after: patch, detail: 'dashboard edit: ' + sets.join(' | ') }); } catch (e) { }   // GOV-003
      send(res, 200, itemWithEvents(code)); return true;
    }
  }
  throw new H(404, 'مسار غير موجود');
}

module.exports = { route, summary, isStaff, canWrite, canReview, STATUS, OWNERS };
