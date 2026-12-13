'use strict';
// patch: العارض مرحلة (ب) — ختم الصورة وتقديمها + إخفاء أسماء الرخص من القايمة لحد الموافقة
const fs = require('fs');
function rep(file, oldS, newS, what) {
  let s = fs.readFileSync(file, 'utf8');
  if (s.split(oldS).length !== 2) { console.error('STOP: ' + what + ' مش موجود مرة واحدة في ' + file); process.exit(3); }
  fs.writeFileSync(file, s.replace(oldS, newS));
  console.log('OK: ' + what);
}

// (١) docacl.js — بدل 501: ختم الصورة وتقديمها + سطر viewed
rep('docacl.js',
  `    return reply(501, { error: 'العارض المحمي لسه مش متفعّل (العلامة المائية في مرحلة تانية).', locked: true });`,
  `    return sendMarked({ res, u, a, requestId: id, send, reply });`,
  'doc-view: ختم الصورة');

// (٢) docacl.js — دالة الختم + إخفاء أسماء الرخص
rep('docacl.js',
  `function adminIds() {`,
  `const ROLE_AR = { admin: 'مدير النظام', executive: 'مدير تنفيذي', operations: 'عمليات', ops_mgr: 'مدير عمليات', accountant: 'محاسب', acc_mgr: 'مدير حسابات', fleet_mgr: 'مدير أسطول', sales: 'مبيعات', sales_mgr: 'مدير مبيعات', portal: 'عميل / طرف', driver: 'سائق', agent: 'وكيل', data: 'بيانات', partner_owner: 'شريك' };

// ختم الرخصة وتقديمها: النص = المستخدم • الدور • الوقت (القاهرة) • رقم الطلب
function sendMarked({ res, u, a, requestId, send, reply }) {
  const fs = require('node:fs'), px = require('node:path'), os = require('node:os'), cp = require('node:child_process');
  const who = D.db.prepare('SELECT username, name, role FROM users WHERE id=?').get(u.id) || { username: 'user' + u.id, name: '', role: u.role };
  const cairo = new Date(Date.now() + 2 * 3600 * 1000).toISOString().slice(0, 16).replace('T', ' ');
  const text = (who.name || who.username) + ' • ' + (ROLE_AR[who.role] || who.role) + ' • ' + cairo + ' (القاهرة) • طلب #' + requestId;
  const src = px.join(D.DATA_DIR, 'files', String(a.stored || ''));
  const tmpOut = px.join(os.tmpdir(), 'marked-' + requestId + '-' + Date.now() + '.png');
  const script = px.join(__dirname, 'docmark.py');
  let ok = false;
  try {
    cp.execFileSync('python3', [script, src, tmpOut, text, '0.35'], { timeout: 20000, stdio: 'pipe' });
    ok = fs.existsSync(tmpOut) && fs.statSync(tmpOut).size > 1024;
  } catch (e) { try { console.error('docmark fail: ' + String(e.message).slice(0, 200)); } catch {} }
  if (!ok) { logRow({ request_id: requestId, user_id: u.id, role: u.role, attachment_id: a.id, action: 'corrupt' }); return reply(500, { error: 'تعذر ختم المستند. بلّغ الإدارة.' }); }
  logRow({ request_id: requestId, user_id: u.id, role: u.role, attachment_id: a.id, owner_ref: String(a.ref_code || ''), action: 'viewed' });
  const buf = fs.readFileSync(tmpOut); try { fs.unlinkSync(tmpOut); } catch {}
  res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': buf.length, 'Cache-Control': 'no-store, no-cache, must-revalidate, private', 'Pragma': 'no-cache', 'Content-Disposition': 'inline; filename="license-marked.png"', 'X-Content-Type-Options': 'nosniff' });
  res.end(buf);
  return true;
}

function adminIds() {`,
  'sendMarked + ROLE_AR');

// (٣) docs.js — أسماء الرخص تختفي لحد ما يبقى فيه طلب موافق عليه
rep('docs.js',
  `function canSee(who, id) { return listFor(who).some(a => a.id === +id); }`,
  `function canSee(who, id) { return listFor(who).some(a => a.id === +id); }
// مرحلة (ب): أسماء الرخص بتختفي عن أي حد مالوش طلب موافق عليه (الاسم لوحده بيفضح وجود الرخصة)
const LIC_KINDS = require('./docacl').LICENSE_KINDS;
function visibleDocs(who, u) {
  const list = listFor(who);
  if (!u || u.role === 'admin' || require('./itperms').isOwner(u)) return list;
  const ok = new Set(D.db.prepare("SELECT attachment_id FROM document_access_requests WHERE requester_id=? AND status='approved' AND (expires_at IS NULL OR expires_at>datetime('now'))").all(u.id).map(r => r.attachment_id));
  return list.filter(a => !LIC_KINDS.includes(String(a.kind || '')) || ok.has(a.id));
}`,
  'docs.js: visibleDocs');

rep('docs.js',
  `  if (!p[2]) return send(res, 200, { docs: listFor(who) }), true;`,
  `  if (!p[2]) return send(res, 200, { docs: visibleDocs(who, u) }), true;`,
  'docs.js: القايمة');

rep('docs.js',
  `    if (!canSee(who, p[2])) throw nf('المستند غير موجود');`,
  `    if (!visibleDocs(who, u).some(a => a.id === +p[2])) throw nf('المستند غير موجود');`,
  'docs.js: حارس الملف');
