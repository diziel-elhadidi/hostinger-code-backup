'use strict';
// patch: docacl.js فقط — الختم + مسار بايثون المطلق
const fs = require('fs');
function rep(file, oldS, newS, what) {
  let s = fs.readFileSync(file, 'utf8');
  if (s.split(oldS).length !== 2) { console.error('STOP: ' + what + ' غير موجود مرة واحدة'); process.exit(3); }
  fs.writeFileSync(file, s.replace(oldS, newS));
  console.log('OK: ' + what);
}
rep('docacl.js',
  `    return reply(501, { error: 'العارض المحمي غير مفعّل بعد (العلامة المائية في مرحلة تانية).', locked: true });`,
  `    return sendMarked({ res, u, a, requestId: id, send, reply });`,
  'doc-view: ختم الصورة');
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
    cp.execFileSync(process.env.DIZIEL_PYTHON || '/usr/bin/python3', [script, src, tmpOut, text, '0.35'], { timeout: 20000, stdio: 'pipe' });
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
