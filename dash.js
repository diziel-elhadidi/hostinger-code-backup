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
const FIELDS = ['status', 'owner', 'evidence_url', 'reviewed_by', 'reviewed_at', 'review_evidence', 'owner_approval'];
// CH-105: موافقة المالك في عمود مستقل. 0 مش مطلوبة · 1 مستني · 2 تمت
const AWAITING = 'awaiting_owner_approval';
const NOT_READY = 'موافقة المالك لسه ما اتفعّلتش على القاعدة';
const hasApproval = () => D.db.prepare('PRAGMA table_info(dash_items)').all().some((c) => c.name === 'owner_approval');

const isStaff = (u) => !!u && !EXTERNAL_ROLES.includes(u.role);
const canWrite = (u) => isStaff(u) && WRITE_ROLES.includes(u.role);
const canReview = (u) => isStaff(u) && REVIEW_ROLES.includes(u.role);
// CH-105: المكان الوحيد اللي بيقرر مين يوافق: مالك ودوره admin، الاتنين مع بعض. المنفّذ يطلب وما يمنحش.
const isOwner = (u) => { try { return require('./itperms').isOwner(u); } catch (e) { return false; } };
const canApprove = (u, item) => isStaff(u) && u.role === 'admin' && isOwner(u);
const clean = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max || 200);
const urlOk = (v) => !v || (v.length <= 500 && /^https?:\/\/[^\s]+$/i.test(v));
const isoOk = (v) => !v || /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2})?(\.\d+)?Z?)?$/.test(v);
const nowIso = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z');
const tx = (fn) => { D.db.exec('BEGIN IMMEDIATE'); try { const r = fn(); D.db.exec('COMMIT'); return r; } catch (e) { try { D.db.exec('ROLLBACK'); } catch (e2) { } throw e; } };

const selectItem = () => `SELECT i.code,i.title,i.section,i.status,i.owner,i.evidence_url,i.has_link,i.standard_code,
  COALESCE(s.name,'') standard_name, COALESCE(s.version,'') standard_version, i.is_external,i.last_update,i.due_date,i.needed,
  i.reviewed_by,i.reviewed_at,i.review_evidence,i.legacy_no_review,i.updated_at,i.created_at${hasApproval() ? ',i.owner_approval,i.owner_approved_by,i.owner_approved_at' : ''}
  FROM dash_items i LEFT JOIN dash_standards s ON s.code=i.standard_code`;

function summary() {
  const one = (sql) => D.db.prepare(sql).get();
  // CH-105: المستني موافقة بيتعد لوحده، مش ضمن حالته
  const ready = hasApproval();
  const byStatus = D.db.prepare('SELECT status, count(*) c FROM dash_items' + (ready ? ' WHERE owner_approval<>1' : '') + ' GROUP BY status ORDER BY c DESC').all();
  if (ready) byStatus.push({ status: AWAITING, c: one('SELECT count(*) c FROM dash_items WHERE owner_approval=1').c });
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
      done_without_review: one("SELECT count(*) c FROM dash_items WHERE status='خلص' AND (ifnull(reviewed_by,'')='' OR ifnull(reviewed_at,'')='' OR ifnull(review_evidence,'')='')").c,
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
  const status = clean(qs.get('status'), 40);
  if (status === AWAITING && hasApproval()) w.push('i.owner_approval=1');
  else if (status) { w.push('i.status=?' + (hasApproval() ? ' AND i.owner_approval<>1' : '')); a.push(status); }
  const owner = clean(qs.get('owner'), 60); if (owner) { w.push('i.owner=?'); a.push(owner); }
  if (qs.get('link') === '1') w.push('i.has_link=1');
  if (qs.get('link') === '0') w.push('i.has_link=0');
  if (qs.get('ext') === '1') w.push('i.is_external=1');
  const q = clean(qs.get('q'), 80); if (q) { w.push('(i.title LIKE ? OR i.code LIKE ?)'); a.push('%' + q + '%', '%' + q + '%'); }
  const where = w.length ? ' WHERE ' + w.join(' AND ') : '';
  const limit = Math.min(1000, Math.max(1, parseInt(qs.get('limit') || '600', 10) || 600));
  const offset = Math.max(0, parseInt(qs.get('offset') || '0', 10) || 0);
  const rows = D.db.prepare(selectItem() + where + ' ORDER BY i.section, i.code LIMIT ? OFFSET ?').all(...a, limit, offset);
  const total = D.db.prepare('SELECT count(*) c FROM dash_items i' + where).get(...a).c;
  return { total, limit, offset, rows };
}

function itemWithEvents(code) {
  const it = D.db.prepare(selectItem() + ' WHERE i.code=?').get(code);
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
  if ('owner_approval' in body) {
    if (!hasApproval()) throw new H(409, NOT_READY);
    const v = Number(body.owner_approval), was = Number(cur.owner_approval) || 0;
    if (v === 1 && was === 0) out.owner_approval = 1;   // طلب موافقة
    else if (v === 2 && was === 1) {
      if (!canApprove(u, cur)) throw new H(403, 'الموافقة لحساب المالك ولازم يكون دوره admin: تقدر تطلبها بس');
      out.owner_approval = 2; out.owner_approved_by = String(u.username || '').slice(0, 80); out.owner_approved_at = nowIso();
    } else throw new H(400, 'owner_approval: 1 لطلب الموافقة (على بند مش مطلوب له) أو 2 للموافقة (على بند مستني)');
  }
  const nextStatus = out.status || cur.status;
  // CH-105: القفل. نفس الشرط متكرر في تريجرات القاعدة
  if (Number('owner_approval' in out ? out.owner_approval : cur.owner_approval) === 1 && (nextStatus === 'خلص' || nextStatus === 'معتمد')) {
    throw new H(400, 'مش ممكن البند يبقى «' + nextStatus + '» وهو بانتظار موافقة المالك');
  }
  const hasReview = (out.reviewed_by || cur.reviewed_by) && (out.reviewed_at || cur.reviewed_at) && (out.review_evidence || cur.review_evidence);
  if (nextStatus === 'خلص' && !hasReview && !cur.legacy_no_review) {
    throw new H(400, 'مش ممكن تتحول «خلص» من غير مراجعة: اكتب مين راجع + التاريخ + دليل المراجعة');
  }
  return out;
}

// القيم المسموحة للمسؤول من قيد CHECK في القاعدة نفسها
function allowedOwners() {
  const sql = String((D.db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='dash_items'").get() || {}).sql || '');
  const m = /owner\s+IN\s*\(([^)]*)\)/i.exec(sql);
  return m ? OWNERS.filter((o) => m[1].includes("'" + o + "'")) : OWNERS;
}

// CH-105: إنشاء بند من الشاشة. المالك والعنوان إجباريين، والبند بيدخل مستني موافقة المالك.
function createItem(body, u, H) {
  if (!hasApproval()) throw new H(409, NOT_READY);
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new H(400, 'الطلب لازم يكون كائن JSON');
  const extra = Object.keys(body).filter((k) => !['code', 'title', 'owner', 'section'].includes(k));
  if (extra.length) throw new H(400, 'حقول غير مسموحة: ' + extra.join(', '));
  const title = clean(body.title, 500), owner = clean(body.owner, 60), section = clean(body.section, 60);
  let code = clean(body.code, 40);
  const miss = [];
  if (!title) miss.push('عنوان البند');
  if (!owner) miss.push('المالك (مسؤول البند)');
  if (miss.length) throw new H(400, 'ناقص: ' + miss.join(' + '));
  if (!allowedOwners().includes(owner)) throw new H(400, 'مسؤول غير مسموح: ' + owner);
  if (code && !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(code)) throw new H(400, 'كود البند حروف إنجليزي وأرقام وشرطة بس، أو سيبه فاضي');
  const actor = String(u.username || u.name || 'unknown').slice(0, 80);
  tx(() => {
    if (!code) {   // رقم تلقائي، ومش بيعيد استخدام رقم بند اتمسح
      const m = D.db.prepare("SELECT MAX(CAST(substr(c,5) AS INTEGER)) n FROM (SELECT code c FROM dash_items UNION ALL SELECT item_code FROM dash_events) WHERE c LIKE 'NEW-%'").get().n || 0;
      code = 'NEW-' + String(m + 1).padStart(3, '0');
    }
    if (D.db.prepare('SELECT 1 FROM dash_items WHERE code=?').get(code)) throw new H(400, 'كود البند مستخدم قبل كده: ' + code);
    D.db.prepare('UPDATE dash_ctx SET actor=? WHERE id=1').run(actor);
    const at = nowIso();
    D.db.prepare("INSERT INTO dash_items (code,title,section,status,owner,owner_approval,created_at,updated_at) VALUES (?,?,?,'مفتوح',?,1,?,?)").run(code, title, section, owner, at, at);
  });
  try { require('./actionlog').log({ action: 'create', surface: 'dashboard', entity: 'dash_items', entity_id: code, item_code: code, username: actor, role: u.role, after: { title, owner, section, owner_approval: 1 }, detail: 'dashboard create' }); } catch (e) { }
  return itemWithEvents(code);
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, url, HttpErr: H } = ctx;
  if (p[0] !== 'dashboard') return false;
  if (!isStaff(u)) throw new H(401, 'محتاج تسجيل دخول بحساب ستاف');

  if (method === 'GET' && p[1] === 'summary') { send(res, 200, Object.assign(summary(), { can_write: canWrite(u), can_review: canReview(u), can_approve: canApprove(u), approval_ready: hasApproval(), statuses: STATUS, owners: allowedOwners() })); return true; }
  if (method === 'GET' && p[1] === 'decisions') { send(res, 200, decisions(url.searchParams)); return true; }   // سجل القرارات (dash_decisions)
  if (method === 'GET' && p[1] === 'items') { send(res, 200, listItems(url.searchParams)); return true; }
  if (method === 'POST' && p[1] === 'items' && !p[2]) {   // CH-105
    if (!canWrite(u)) throw new H(403, 'إنشاء البنود لدور التشغيل أو الإدارة');
    send(res, 200, createItem(await readBody(req, 64 * 1024), u, H)); return true;
  }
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
        if (/موافقة المالك/.test(String(e && e.message))) throw new H(400, 'التغيير اترفض: البند بانتظار موافقة المالك');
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

module.exports = { route, summary, isStaff, canWrite, canReview, canApprove, STATUS, OWNERS };
