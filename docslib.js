// 2026-12-13: قسم المستندات — جدول docs + API قراءة للكل وكتابة/اعتماد للمالك والمدير.
const D = require('./db');
const iso = () => new Date().toISOString();
const WRITE = ['admin', 'owner'];

function ensure() {
  D.db.exec("CREATE TABLE IF NOT EXISTS docs (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, title TEXT, category TEXT, content TEXT, version INTEGER DEFAULT 1, status TEXT DEFAULT 'مسودة', created_at TEXT, updated_at TEXT, updated_by TEXT)");
}
const isWriter = (u) => !!u && (WRITE.includes(String(u.role)) || (() => { try { return require('./itperms').isOwner(u); } catch (e) { return false; } })());

function list(q) {
  ensure();
  const wh = [], args = [];
  if (q.category) { wh.push('category = ?'); args.push(String(q.category)); }
  if (q.q) { wh.push('(title LIKE ? OR code LIKE ? OR content LIKE ?)'); const s = '%' + String(q.q) + '%'; args.push(s, s, s); }
  const rows = D.db.prepare('SELECT code, title, category, version, status, updated_at, updated_by, length(content) AS bytes FROM docs' + (wh.length ? ' WHERE ' + wh.join(' AND ') : '') + ' ORDER BY category, title').all(...args);
  const cats = D.db.prepare('SELECT category, COUNT(*) n FROM docs GROUP BY category ORDER BY n DESC').all();
  return { count: rows.length, rows, categories: cats };
}
function get(code) { ensure(); return D.db.prepare('SELECT * FROM docs WHERE code=?').get(String(code)); }

function log(u, code, fields, reason, taskRef) {
  try { D.audit(String((u && u.username) || '-'), 'field_diff', 'docs', code, { fields, reason: String(reason || ''), task_ref: String(taskRef || '') }); } catch (e) {}
}

function create(u, b, taskRef) {
  ensure();
  if (!isWriter(u)) throw Object.assign(new Error('الكتابة في المستندات للمالك والمدير بس'), { status: 403 });
  const code = String(b.code || '').trim().toUpperCase().slice(0, 40);
  const title = String(b.title || '').trim().slice(0, 200);
  const category = String(b.category || '').trim().slice(0, 80) || 'عام';
  const content = String(b.content || '');
  if (!code || !title) throw Object.assign(new Error('الكود والعنوان مطلوبين'), { status: 400 });
  if (get(code)) throw Object.assign(new Error('يوجد مستند بهذا الكود'), { status: 409 });
  D.db.prepare('INSERT INTO docs(code,title,category,content,version,status,created_at,updated_at,updated_by) VALUES(?,?,?,?,1,?,?,?,?)')
    .run(code, title, category, content, String(b.status || 'مسودة'), iso(), iso(), String(u.username || ''));
  log(u, code, [{ f: 'title', before: '', after: title, kind: 'text' }, { f: 'category', before: '', after: category, kind: 'text' }], b.reason, taskRef);
  return get(code);
}

function update(u, code, b, taskRef) {
  ensure();
  if (!isWriter(u)) throw Object.assign(new Error('الكتابة في المستندات للمالك والمدير بس'), { status: 403 });
  const cur = get(code);
  if (!cur) throw Object.assign(new Error('المستند غير موجود'), { status: 404 });
  const fields = [];
  const next = { title: cur.title, category: cur.category, content: cur.content, status: cur.status };
  for (const k of ['title', 'category', 'content', 'status']) {
    if (!(k in b)) continue;
    const v = String(b[k] == null ? '' : b[k]);
    if (v !== String(cur[k] == null ? '' : cur[k])) { fields.push({ f: k, before: k === 'content' ? String(cur[k] || '').slice(0, 120) : String(cur[k] || ''), after: k === 'content' ? v.slice(0, 120) : v, kind: 'text' }); next[k] = v; }
  }
  if (!fields.length) return { doc: cur, changed: [] };
  D.db.prepare('UPDATE docs SET title=?, category=?, content=?, status=?, version=version+1, updated_at=?, updated_by=? WHERE code=?')
    .run(next.title, next.category, next.content, next.status, iso(), String(u.username || ''), code);
  log(u, code, fields, b.reason, taskRef);
  return { doc: get(code), changed: fields.map((f) => f.f) };
}

module.exports = { ensure, list, get, create, update, isWriter };
