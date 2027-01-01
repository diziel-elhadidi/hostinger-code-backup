'use strict';
// governance.js — WP-27 خطوة ١ و٢: ورق الحوكمة معتمد ومرفوع في مستودع المستندات.
//   ١) نظام اجتماعات الشركاء وقراراتها.
//   ٢) سياسة تعارض المصالح والإفصاح.
//   ٣) اتفاقية الشريك وشروطها (نموذج بيتعبّى من سجل الشريك).
//   ٤) إنهاء الشراكة (نموذج إخطار وتسوية).
// الورق بيتخزن هنا بنسخة مرقّمة (version + sha256)، والاعتماد بإيد المالك/الإدارة وبيسجل في التدقيق،
// والرفع في المستندات (قسم «الورق الرسمي» و«العقود») بيمشي على نفس جدول documents وملفات docstore.
const fs = require('node:fs'); const path = require('node:path'); const crypto = require('node:crypto');
const D = require('./db');
const DOCS = require('./governance-docs');

const FIN_ROLES = ['admin', 'executive', 'fin_mgr', 'acc_mgr', 'accountant'];
const APPROVE_ROLES = ['admin', 'executive'];
const PUBLISH_ROLES = ['admin', 'executive'];
const isPartnerAccount = (u) => !!(u && u._pg);

D.db.exec(`CREATE TABLE IF NOT EXISTS gov_docs (
  key TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  body TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  section TEXT NOT NULL DEFAULT 'official',
  status TEXT NOT NULL DEFAULT 'مسودة',
  approved_by TEXT,
  approved_at TEXT,
  doc_id INTEGER,
  updated_at TEXT
)`);

const now = () => D.now();
const sha = (s) => crypto.createHash('sha256').update(String(s), 'utf8').digest('hex');

function ensure() {
  const ins = D.db.prepare('INSERT INTO gov_docs(key,title,version,body,sha256,section,status,updated_at) VALUES(?,?,?,?,?,?,?,?)');
  for (const d of DOCS) {
    const ex = D.db.prepare('SELECT key, sha256, body FROM gov_docs WHERE key=?').get(d.key);
    if (!ex) { ins.run(d.key, d.title, 1, d.body, sha(d.body), d.section, 'مسودة', now()); continue; }
    // نص جديد في الكود = نسخة جديدة عندنا. الاعتماد القديم بيتشال لحد ما الإدارة تعتمد النسخة الجديدة.
    if (ex.sha256 !== sha(d.body)) {
      D.db.prepare('UPDATE gov_docs SET title=?, version=version+1, body=?, sha256=?, section=?, status=?, approved_by=NULL, approved_at=NULL, doc_id=NULL, updated_at=? WHERE key=?')
        .run(d.title, d.body, sha(d.body), d.section, 'مسودة', now(), d.key);
    }
  }
}
ensure();

function list() {
  const rows = D.db.prepare('SELECT key, title, version, section, status, approved_by, approved_at, doc_id, updated_at, length(body) AS chars FROM gov_docs ORDER BY rowid').all();
  return rows.map((r) => Object.assign({}, r, { doc_code: r.doc_id ? (D.db.prepare('SELECT code FROM documents WHERE id=?').get(r.doc_id) || {}).code || null : null }));
}
function get(key) { return D.db.prepare('SELECT * FROM gov_docs WHERE key=?').get(String(key || '')) || null; }

function approve(key, actor) {
  const d = get(key); if (!d) { const e = new Error('المستند غير موجود'); e.status = 404; throw e; }
  D.db.prepare('UPDATE gov_docs SET status=?, approved_by=?, approved_at=?, updated_at=? WHERE key=?').run('معتمد', actor, now(), now(), d.key);
  D.audit(actor, 'gov_doc_approve', 'gov_docs', d.key, { version: d.version });
  D.bump();
  return get(key);
}

// الرفع في مستودع المستندات: ملف نصي في docstore + صف في documents بنفس مسار الرفع اليدوي
function publish(key, actor) {
  const d = get(key); if (!d) { const e = new Error('المستند غير موجود'); e.status = 404; throw e; }
  if (d.doc_id) { const row = D.db.prepare('SELECT id, code FROM documents WHERE id=? AND deleted_at IS NULL').get(d.doc_id); if (row) return { ok: true, already: true, code: row.code, doc_id: row.id }; }
  const DOCSVC = require('./documents');
  const ext = '.txt';
  const name = d.title + ' (نسخة ' + d.version + ').txt';
  const buf = Buffer.from(d.body, 'utf8');
  const digest = sha(d.body);
  const dup = D.db.prepare('SELECT id, code FROM documents WHERE sha256=? AND deleted_at IS NULL').get(digest);
  if (dup) { D.db.prepare('UPDATE gov_docs SET doc_id=?, updated_at=? WHERE key=?').run(dup.id, now(), d.key); return { ok: true, duplicate: true, code: dup.code, doc_id: dup.id }; }
  const stored = crypto.randomBytes(16).toString('hex') + ext;
  fs.mkdirSync(DOCSVC.DIR, { recursive: true });
  const dest = path.join(DOCSVC.DIR, stored);
  fs.writeFileSync(dest, buf, { mode: 0o600 });
  const roles = (DOCSVC.sections().find((s) => s.key === d.section) || {}).roles || 'admin,executive';
  const info = D.db.prepare(`INSERT INTO documents(code,name,mime,ext,kind,size,stored,sha256,orig_stored,orig_sha256,orig_size,orig_mime,orig_ext,orig_name,section,section_by,shipment_ref,classify_note,description,tags,visible_roles,uploaded_by,uploaded_by_name,uploaded_at,updated_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(null, name, 'text/plain', ext, 'text', buf.length, stored, digest,
    stored, digest, buf.length, 'text/plain', ext, name, d.section, 'governance', null, 'حوكمة الشركاء (WP-27)', 'نسخة معتمدة من مستند الحوكمة', 'governance', roles,
    'system:governance', 'حوكمة الشركاء', now(), now());
  const id = Number(info.lastInsertRowid);
  const code = 'DOC-' + String(id).padStart(5, '0');
  D.db.prepare('UPDATE documents SET code=? WHERE id=?').run(code, id);
  D.db.prepare('UPDATE gov_docs SET doc_id=?, updated_at=? WHERE key=?').run(id, now(), d.key);
  D.audit(actor, 'gov_doc_publish', 'documents', code, { key: d.key, version: d.version });
  D.bump();
  return { ok: true, code, doc_id: id };
}

// تعبئة النموذج من سجل الشريك (الاتفاقية وإنهاء الشراكة)
function render(key, partnerCode) {
  const d = get(key); if (!d) { const e = new Error('المستند غير موجود'); e.status = 404; throw e; }
  let body = d.body;
  if (String(key) === 'agreement' || String(key) === 'termination') {
    if (!partnerCode) { const e = new Error('حدد الشريك عشان النموذج يتعبّى.'); e.status = 400; throw e; }
    const p = D.getRow('partners', String(partnerCode));
    if (!p) { const e = new Error('الشريك غير موجود'); e.status = 404; throw e; }
    const S = D.getSettings() || {};
    const map = {
      '{{company}}': S.company_name || 'الشركة',
      '{{partner}}': p.name || '',
      '{{partner_code}}': p.code || '',
      '{{share_pct}}': p.share_pct == null || p.share_pct === '' ? '—' : (Number.isFinite(Number(p.share_pct)) ? String(Math.round(Number(p.share_pct) * 10000) / 100) : String(p.share_pct)),   // الحصة متخزنة كسر (0.55) — الوثيقة بتطبع نسبة (55)
      '{{capital}}': p.capital == null || p.capital === '' ? '—' : (Number.isFinite(Number(p.capital)) ? Number(p.capital).toLocaleString('en-US') : String(p.capital)),
      '{{join_date}}': p.join_date || '—',
      '{{notice_days}}': p.notice_days == null || p.notice_days === '' ? '٩٠' : String(p.notice_days),
      '{{exit_valuation}}': p.exit_valuation || 'صافي قيمة الأصول × النسبة، أو مضاعف ربح آخر ١٢ شهر — يحددها الطرفان وقت الخروج.',
      '{{agreement_no}}': p.agreement_no || '—',
      '{{date}}': new Date().toISOString().slice(0, 10),
    };
    for (const [k, v] of Object.entries(map)) body = body.split(k).join(v);
  }
  return { key: d.key, title: d.title, version: d.version, status: d.status, body };
}

async function route(ctx) {
  const { res, url, p, method, u, send, bad, forbid } = ctx;
  if (p[0] !== 'governance') return false;
  if (!u) { const e = new Error('سجّل الدخول'); e.status = 401; throw e; }
  const partner = isPartnerAccount(u);
  const fin = FIN_ROLES.includes(String(u.role || ''));
  if (method === 'GET' && p[1] === 'docs' && !p[2]) {
    if (!fin && !partner) throw forbid('مستندات الحوكمة للإدارة والماليات والشركاء');
    return send(res, 200, { docs: list() }), true;
  }
  if (method === 'GET' && p[1] === 'docs' && p[2]) {
    if (!fin && !partner) throw forbid('مستندات الحوكمة للإدارة والماليات والشركاء');
    const d = get(decodeURIComponent(p[2])); if (!d) throw bad('المستند غير موجود');
    return send(res, 200, { key: d.key, title: d.title, version: d.version, status: d.status, approved_by: d.approved_by, approved_at: d.approved_at, body: d.body }), true;
  }
  if (method === 'GET' && p[1] === 'agreement') {
    if (!fin && !partner) throw forbid('نماذج الاتفاقيات للإدارة والماليات والشركاء');
    const code = String(url.searchParams.get('partner') || '');
    const partnerCode = partner ? require('./partners').myPartnerCode(u) : code;
    if (partner && code && code !== partnerCode) throw forbid('تقدر تشوف نموذج اتفاقيتك بس');
    return send(res, 200, render(String(url.searchParams.get('doc') || 'agreement'), partnerCode)), true;
  }
  if (method === 'POST' && p[1] === 'docs' && p[3] === 'approve') {
    if (!APPROVE_ROLES.includes(String(u.role || ''))) throw forbid('اعتماد ورق الحوكمة للإدارة');
    return send(res, 200, { ok: true, doc: approve(decodeURIComponent(p[2]), u.username) }), true;
  }
  if (method === 'POST' && p[1] === 'docs' && p[3] === 'publish') {
    if (!PUBLISH_ROLES.includes(String(u.role || ''))) throw forbid('رفع ورق الحوكمة في المستندات للإدارة');
    return send(res, 200, publish(decodeURIComponent(p[2]), u.username)), true;
  }
  return false;
}

module.exports = { route, ensure, list, get, approve, publish, render, DOCS };

// ROLE-LISTS-EXPORTED (١ يناير ٢٠٢٧): القوايم دي كانت حبيسة جوه الملف — مفيش مصدر واحد
// للصلاحيات بسببها. تصدير بحت، مفيش سلوك بيتغيّر.
try { module.exports.FIN_ROLES = FIN_ROLES; } catch (e) {}
try { module.exports.APPROVE_ROLES = APPROVE_ROLES; } catch (e) {}
try { module.exports.PUBLISH_ROLES = PUBLISH_ROLES; } catch (e) {}
