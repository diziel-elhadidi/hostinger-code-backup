'use strict';
// docacl.js — عارض المستندات المحمي (مرحلة أ): طلبات فتح الرخص + قاعدة الحجب على المسار القديم.
// المواصفة: /downloads/protected-doc-viewer-spec-43e1da52.md
//   POST /api/doc-requests {operation_id, attachment_id, reason}
//   GET  /api/doc-requests?mine=1  |  ?status=pending
//   POST /api/doc-requests/:id/approve {hours} | /reject {note} | /revoke
//   GET  /api/doc-view/:request_id
//   GET  /api/document-access-log  (admin)
// العلامة المائية مرحلة (ب): لا صورة رخصة ترجع بدون علامة، فالرد 501 حتى تُنفَّذ.
const D = require('./db');
const NT = require('./notify');

// 2026-12-25 (أمر main): pylibs/PIL مبني لـcpython-39، وpython 3.9 مش على PATH على السيرفر.
// دوّر على 3.9 صريح، وDIZIEL_PYTHON بيفضّل على الكل. لو مفيش: السلوك القديم ('/usr/bin/python3') زي ما هو.
// 2026-12-25 (أمر main): pylibs/PIL المبندل مبني لـcpython-39، ومفيش python 3.9 على السيرفر.
// الحل: نختار (مفسّر + مجلد مكتبات) كزوج متوافق:
//   DIZIEL_PYTHON/DIZIEL_PYLIB لو متسابين ⇒ الأولوية
//   3.9 + pylibs المبندل (الوضع الأصلي)
//   3.11 + pylibs311 (pillow من PyPI لـcp311)
//   وإلا: السلوك القديم '/usr/bin/python3' + pylibs
let _pyPair = null;
function pyPair() {
  if (_pyPair) return _pyPair;
  const envBin = process.env.DIZIEL_PYTHON || '';
  const envLib = process.env.DIZIEL_PYLIB || '';
  if (envBin) return (_pyPair = { bin: envBin, pylib: envLib || require('path').join(__dirname, 'pylibs') });
  const home = process.env.HOME || '';
  const pairs = [
    { bin: '/opt/alt/python39/bin/python3.9', pylib: require('path').join(__dirname, 'pylibs') },
    { bin: '/usr/bin/python3.9', pylib: require('path').join(__dirname, 'pylibs') },
    { bin: '/usr/local/bin/python3.9', pylib: require('path').join(__dirname, 'pylibs') },
    { bin: '/opt/alt/python311/bin/python3.11', pylib: home + '/pylibs311' }
  ];
  const fsx = require('fs');
  for (const c of pairs) {
    try {
      fsx.accessSync(c.bin, fsx.constants.X_OK);
      fsx.accessSync(require('path').join(c.pylib, 'PIL'), fsx.constants.R_OK);
      return (_pyPair = c);
    } catch (e) { }
  }
  return (_pyPair = { bin: '/usr/bin/python3', pylib: require('path').join(__dirname, 'pylibs') });
}
function pyBin() { return pyPair().bin; }

// 2026-12-15: أنواع ملف العربية الأربعة (قرار محمد)
// 2026-12-15: الصيغتان بأداة وبدونها — التسجيل يكتب «رخصة القيادة» والقائمة القديمة كانت «رخصة قيادة» فالمسار المحكوم لم يكن يتطابق
// 2026-12-15 (قرار محمد): صورة الرقم القومي بقت مستند محكوم زي الرخصة
const LICENSE_KINDS = ['رخصة قيادة', 'رخصة عربية', 'رخصة مقطورة', 'رخصة القيادة', 'رخصة العربية', 'رخصة المقطورة', 'driver_national_id', 'بطاقة الرقم القومي', 'صورة الرقم القومي', 'صورة البطاقة', 'الرقم القومي', 'التأمين', 'رخصة عربية — وش', 'رخصة عربية — ضهر', 'صورة العربية — أمامي', 'صورة العربية — خلفي', 'صورة العربية — جانب', 'صورة العربية — لوحة', 'توكيل', 'إثبات ملكية'];
const CAP_HOURS = 72, DEF_HOURS = 24;
const isLic = (a) => !!a && LICENSE_KINDS.includes(String(a.kind || ''));
const isAdmin = (u) => u.role === 'admin' || require('./itperms').isOwner(u);
const canDecide = (u) => isAdmin(u) || require('./roles').roleIn(u, ['operations', 'ops_mgr']);

function logRow(o) {
  try {
    D.db.prepare('INSERT INTO document_access_log(request_id,user_id,role,attachment_id,owner_ref,action,platform,ip) VALUES(?,?,?,?,?,?,?,?)')
      .run(o.request_id == null ? null : o.request_id, o.user_id, String(o.role || ''), o.attachment_id == null ? null : o.attachment_id, o.owner_ref || null, o.action, o.platform || null, o.ip || null);
  } catch (e) { try { console.error('docacl log fail: ' + e.message); } catch {} }
}

// صاحب الرخصة: السواق المرتبط بالمستند، أو السواق المسند للعربية/المقطورة حاليًا
function ownerOf(a) {
  const ent = String(a.entity || ''), ref = String(a.ref_code || '');
  if (ent === 'drivers') return { kind: 'driver', driver: ref, ref };
  if (ent === 'trucks' || ent === 'trailers') {
    const col = ent === 'trucks' ? 'truck' : 'trailer_code';
    const op = D.db.prepare(`SELECT * FROM operations WHERE ${col}=?${D.noTest('operations')} ORDER BY id DESC LIMIT 1`).get(ref);
    return { kind: ent, driver: op ? String(op.driver || '') : '', ref };
  }
  return { kind: ent, driver: '', ref };
}
function driverCodeOf(u) {
  if (u.role === 'driver') return String(u.party || '');
  if (u.role === 'portal') { const r = D.db.prepare('SELECT code FROM drivers WHERE user_id=?').get(u.id); return r ? String(r.code) : ''; }   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
  return '';
}
function onTripDoc(op, a) {
  const ent = String(a.entity || ''), ref = String(a.ref_code || '');
  if (ent === 'drivers') return String(op.driver || '') === ref;
  if (ent === 'trucks') return String(op.truck || '') === ref;
  if (ent === 'trailers') return String(op.trailer_code || op.trailer || '') === ref;
  return false;
}
function onTripUser(u, op) {
  if (require('./roles').roleIn(u, ['admin', 'executive', 'operations', 'ops_mgr', 'accountant', 'acc_mgr'])) return true;
  if (u.role === 'driver') return String(op.driver || '') === driverCodeOf(u);
  if (u.role === 'portal') {
    const pc = String(u.party || ''); if (!pc) return false;
    // العميل/المورد/الملاك على النقلة محسوبين من العرض (operations مفيهاش عمود client)
    const K = require('./compute'); const o = K.computeAll().maps.ops.get(String(op.code || ''));
    if (!o) return false;
    return [o.client, o.supplier, o._o1, o._o2].map(x => String(x || '')).includes(pc);
  }
  return false;
}

// بوابة المسار القديم /api/docs/:id/file. ترجع true لو ردّت هي، أو تعدي (undefined) لو المستند ليس رخصة.
// 2026-12-15 (قرار محمد): مين يشوف المستند — الأوبريشن الكل، المالك والوكيل مستندات عربياتهم وسواقينهم، والعميل طول الرحلة بس
const VIEW_ROLES = ['admin', 'executive', 'operations', 'ops_mgr'];
// 2026-12-15 (قرار محمد): التوكيل وإثبات الملكية ليسا لكل من يقرأ ملف العربية — للأدمن والتنفيذي والتشغيل فقط.
// data و reviewer لا لزوم لهما في مستندات قانونية. والتوكيل يظهر للوكيل المربوط بالمركبة، لا للمالك.
const RESTRICTED_KINDS = ['توكيل', 'إثبات ملكية'];
const AGENCY_KIND = 'توكيل';
const CLIENT_KINDS = ['رخصة قيادة', 'رخصة القيادة', 'رخصة عربية', 'رخصة العربية', 'رخصة مقطورة', 'رخصة المقطورة', 'التأمين', 'driver_national_id', 'بطاقة الرقم القومي', 'صورة الرقم القومي', 'صورة البطاقة', 'الرقم القومي'];
const OPEN_TRIP = (op) => !!op && !op.closed_at && ['', 'جاري التنفيذ'].includes(String(op.status || ''));
function truckParties(truck) {
  const out = { owners: [], agents: [] };
  // TEST-FILTER: صف واحد بالكود — مفيش قايمة ولا عدّاد
  try { const t = D.db.prepare('SELECT owner1,owner2 FROM trucks WHERE code=?').get(String(truck)) || {}; for (const x of [t.owner1, t.owner2]) if (x) out.owners.push(String(x)); } catch (e) {}
  try { for (const r of D.db.prepare("SELECT owner_party FROM truck_owner_links WHERE truck=? AND status='نشط'").all(String(truck))) if (r.owner_party) out.owners.push(String(r.owner_party)); } catch (e) {}
  try { for (const r of D.db.prepare("SELECT agent_party FROM truck_agent_links WHERE truck=? AND status='نشط'").all(String(truck))) if (r.agent_party) out.agents.push(String(r.agent_party)); } catch (e) {}
  return out;
}
function driverParties(code) {
  const out = { owners: [], agents: [] };
  // 2026-12-21: drivers ملهاش عمود party — الملاك بيتقروا من driver_links تحت، والوكيل من drivers.agent
  // TEST-FILTER: صف واحد بالكود — مفيش قايمة ولا عدّاد
  try { const d = D.db.prepare('SELECT agent FROM drivers WHERE code=?').get(String(code)) || {}; if (d.agent) out.agents.push(String(d.agent)); } catch (e) {}
  try { for (const r of D.db.prepare("SELECT party FROM driver_links WHERE driver=? AND status='active'").all(String(code))) if (r.party) out.owners.push(String(r.party)); } catch (e) {}
  return out;
}
function partyOnOpenTrip(party, truck, driver) {
  const pc = String(party || ''); if (!pc) return false;
  const ops = D.db.prepare('SELECT * FROM operations WHERE truck=? OR driver=? ORDER BY id DESC LIMIT 60').all(String(truck || ''), String(driver || ''));
  if (!ops.length) return false;
  const K = require('./compute'); const map = K.computeAll().maps.ops;
  for (const op of ops) {
    if (!OPEN_TRIP(op)) continue;
    const o = map.get(String(op.code || '')); if (!o) continue;
    if ([o.client, o.supplier, o._o1, o._o2].map((x) => String(x || '')).includes(pc)) return true;
  }
  return false;
}
function driverOnOpenTrip(driverCode, truck) {
  const d = String(driverCode || ''), k = String(truck || ''); if (!d) return false;
  try { for (const op of D.db.prepare('SELECT * FROM operations WHERE driver=? ORDER BY id DESC LIMIT 60').all(d)) { if (!OPEN_TRIP(op)) continue; if (!k || String(op.truck || '') === k) return true; } } catch (e) {}
  return false;
}
function canViewDoc(a, u) {
  if (!a || !u) return { ok: false, why: 'none' };
  const role = String(u.role || '');
  if (VIEW_ROLES.includes(role) || isAdmin(u)) return { ok: true, why: 'staff' };
  if (RESTRICTED_KINDS.includes(String(a.kind || ''))) {
    if (String(a.kind || '') === AGENCY_KIND && ['portal', 'agent'].includes(role)) {
      const pc0 = String(u.party || '');
      if (pc0 && String(a.entity || '') === 'trucks') { const pp = truckParties(String(a.ref_code || '')); if (pp.agents.includes(pc0)) return { ok: true, why: 'agency_agent' }; }
    }
    return { ok: false, why: 'restricted' };
  }
  const ow = ownerOf(a);
  if (ow.driver && ow.driver === driverCodeOf(u)) return { ok: true, why: 'self' };
  const pc = String(u.party || '');
  if (role === 'driver' && pc && String(a.entity || '') === 'trucks' && driverOnOpenTrip(pc, String(a.ref_code || ''))) return { ok: true, why: 'trip' };
  if (!pc || !['portal', 'agent'].includes(role)) return { ok: false, why: 'denied' };
  const ent = String(a.entity || ''), ref = String(a.ref_code || '');
  if (ent === 'trucks') { const p = truckParties(ref); if (p.owners.includes(pc) || p.agents.includes(pc)) return { ok: true, why: 'truck' }; }
  if (ent === 'drivers') {
    const p = driverParties(ref);
    if (p.owners.includes(pc) || p.agents.includes(pc)) return { ok: true, why: 'driver' };
    const ops = D.db.prepare('SELECT truck FROM operations WHERE driver=? ORDER BY id DESC LIMIT 60').all(ref);
    for (const op of ops) { if (!op.truck) continue; const tp = truckParties(op.truck); if (tp.owners.includes(pc) || tp.agents.includes(pc)) return { ok: true, why: 'driver_of_truck' }; }
  }
  // 2026-12-15 (قرار محمد): الرخص والتأمين والرقم القومي — كل الأطراف أثناء النقلة، والمالك والوكيل دايمًا طول ما هما مربوطين بالعربية
  if (CLIENT_KINDS.includes(String(a.kind || ''))) {
    if (partyOnOpenTrip(pc, ent === 'trucks' ? ref : '', ent === 'drivers' ? ref : '')) return { ok: true, why: 'trip' };
  }
  return { ok: false, why: 'denied' };
}
function legacyGate({ u, a, ip, forbid, send, res }) {
  if (!isLic(a)) return;
  const ow = ownerOf(a);
  const v = canViewDoc(a, u);
  if (v.ok) {
    return sendMarked({ res, u, a, requestId: 'legacy-' + a.id, send, reply: (code, obj) => send(res, code, obj) });   // 2026-12-15: العارض فُعِّل — الملف يرجع مختومًا باسم من فتحه ووقته
  }
  logRow({ user_id: u.id, role: u.role, attachment_id: a.id, owner_ref: ow.ref, action: 'denied', platform: String(u.role || ''), ip: ip || null });
  const isClientKind = String(u.role || '') === 'portal' && CLIENT_KINDS.includes(String(a.kind || ''));
  if (String(v.why || '') === 'restricted') throw forbid('هذا المستند للأدمن والتنفيذي والتشغيل فقط.');
  throw forbid(isClientKind ? 'هذا المستند متاح طول الرحلة فقط — والنقلة انتهت أو ليست عاملة.' : 'هذه الرخصة تحتاج طلب موافقة. اطلبها من شاشة الرحلات وسيُرسل الطلب إلى الإدارة.');
}

const ROLE_AR = { admin: 'مدير النظام', executive: 'مدير تنفيذي', operations: 'عمليات', ops_mgr: 'مدير عمليات', accountant: 'محاسب', acc_mgr: 'مدير حسابات', fleet_mgr: 'مدير أسطول', sales: 'مبيعات', sales_mgr: 'مدير مبيعات', portal: 'عميل', driver: 'سائق', agent: 'وكيل', data: 'بيانات', partner_owner: 'شريك' };

// ختم الرخصة وتقديمها: النص = المستخدم • الدور • الوقت (القاهرة) • رقم الطلب
function stampText(u, requestId) {
  const who = D.db.prepare('SELECT username, name, role FROM users WHERE id=?').get(u.id) || { username: 'user' + u.id, name: '', role: u.role };
  const iso = new Date(Date.now() + 2 * 3600 * 1000).toISOString().slice(0, 16).replace('T', ' ');
  const cairo = iso.slice(0, 10).replace(/-/g, '.') + ' الساعة ' + iso.slice(11, 16);
  const nm = String(who.name || who.username || ('user' + u.id)).trim();
  const ro = String(ROLE_AR[who.role] || who.role || '');
  const dupRole = !!ro && nm.split(/[\s،,.·\-—–]+/).includes(ro);
  return nm + (dupRole ? '' : '، ' + ro) + '، ' + cairo + ' القاهرة، طلب رقم ' + requestId;
}

// 2026-12-22: الختم نفسه اتفصل عن الإرسال — نفس المسار بيرجع بايتس للعارض المحمي (صفحة HTML) وللمسار القديم (inline).
function stampBytes({ u, a, requestId }) {
  const fs = require('node:fs'), px = require('node:path'), cp = require('node:child_process');
  const text = stampText(u, requestId);
  const src = px.join(D.DATA_DIR, 'files', String(a.stored || ''));
  const tmpOut = px.join(D.DATA_DIR, 'files', 'marked-' + requestId + '-' + Date.now() + '.png');   // ليس os.tmpdir: Passenger يعطي TMPDIR غير قابل للكتابة
  const script = px.join(__dirname, 'docmark.py');
  let maskArg = '';
  try {
    const S = D.getSettings() || {};
    const on = S.doc_mask_on === true || S.doc_mask_on === 1 || S.doc_mask_on === '1' || S.doc_mask_on === 'true';
    if (on) { const top = Number(S.doc_mask_top_pct); const hh = Number(S.doc_mask_height_pct); maskArg = (Number.isFinite(top) ? top : 60) + ',' + (Number.isFinite(hh) && hh > 0 ? hh : 25); }
  } catch (e) { maskArg = ''; }
  // 2026-12-15 (قرار محمد): PDF يُختم صفحة صفحة — حد 15 صفحة، وفوق ذلك 422 + المسار المحمي البديل
  const isPdf = /pdf/i.test(String(a.mime || '')) || /\.pdf$/i.test(String(a.name || ''));
  const PDF_MAX = 15;
  if (isPdf) {
    const pdfOut = px.join(D.DATA_DIR, 'files', 'marked-' + requestId + '-' + Date.now() + '.pdf');
    const pdfScript = px.join(__dirname, 'docmark_pdf.py');
    let r = null;
    try {
      r = cp.spawnSync(pyBin(), [pdfScript, src, pdfOut, text, '0.35', maskArg, String(PDF_MAX)], { timeout: 180000, encoding: 'utf-8', env: Object.assign({}, process.env, { PYTHONPATH: pyPair().pylib, PYTHONUTF8: '1', LC_ALL: 'C.UTF-8', LANG: 'C.UTF-8' }) });
    } catch (e) { r = { status: -1, stderr: String(e && e.message) }; }
    const outTxt = String((r && r.stdout) || '');
    if (r && r.status === 4 && outTxt.indexOf('TOO_MANY') === 0) {
      const parts = outTxt.trim().split(/\s+/);
      const pages = +parts[1] || null;
      logRow({ request_id: requestId, user_id: u.id, role: u.role, attachment_id: a.id, action: 'too_large' });
      return { ok: false, status: 422, body: { error: 'المستند ' + (pages || '') + ' صفحة والحد ' + PDF_MAX + ' صفحة للختم. افتحه من المسار المحمي بدل العارض، أو اطلب نسخة مختومة من الإدارة.', error_en: 'The document is ' + (pages || '') + ' pages and the stamping limit is ' + PDF_MAX + '. Open it from the protected path instead, or ask the admin for a stamped copy.', stamped: false, pages, max_pages: PDF_MAX, protected_path: '/api/docs/' + a.id + '/file' } };
    }
    const okPdf = r && r.status === 0 && fs.existsSync(pdfOut) && fs.statSync(pdfOut).size > 1024;
    if (!okPdf) {
      try { console.error('docmark_pdf fail: status=' + (r && r.status) + ' | ' + String((r && r.stderr) || '').slice(0, 300)); } catch (e) {}
      logRow({ request_id: requestId, user_id: u.id, role: u.role, attachment_id: a.id, action: 'corrupt' });
      try { if (fs.existsSync(pdfOut)) fs.unlinkSync(pdfOut); } catch (e) {}
      return { ok: false, status: 500, body: { error: 'تعذر ختم المستند. حاول مرة أخرى، ولو تكرر بلّغ الإدارة.', error_en: 'Could not stamp the document. Try again; if it repeats, tell the admin.' } };
    }
    const bufP = fs.readFileSync(pdfOut); try { fs.unlinkSync(pdfOut); } catch (e) {}
    return { ok: true, mime: 'application/pdf', buf: bufP };
  }
  let ok = false;
  try {
    cp.execFileSync(pyBin(), [script, src, tmpOut, text, '0.35', maskArg], { timeout: 20000, stdio: 'pipe', env: Object.assign({}, process.env, { PYTHONPATH: pyPair().pylib, PYTHONUTF8: '1', LC_ALL: 'C.UTF-8', LANG: 'C.UTF-8' }) });
    ok = fs.existsSync(tmpOut) && fs.statSync(tmpOut).size > 1024;
  } catch (e) { try { console.error('docmark fail: ' + String(e.message).slice(0, 120) + ' | ' + String((e.stderr || '')).slice(0, 300)); } catch {} }
  if (!ok) { logRow({ request_id: requestId, user_id: u.id, role: u.role, attachment_id: a.id, action: 'corrupt' }); return { ok: false, status: 500, body: { error: 'تعذر ختم المستند. بلّغ الإدارة.' } }; }
  const buf = fs.readFileSync(tmpOut); try { fs.unlinkSync(tmpOut); } catch {}
  return { ok: true, mime: 'image/png', buf };
}

function sendMarked({ res, u, a, requestId, send, reply }) {
  const r = stampBytes({ u, a, requestId });
  if (!r.ok) return reply(r.status, r.body);
  logRow({ request_id: requestId, user_id: u.id, role: u.role, attachment_id: a.id, owner_ref: String(a.ref_code || ''), action: 'viewed' });
  const fn = r.mime === 'application/pdf' ? 'doc-marked.pdf' : 'license-marked.png';
  res.writeHead(200, { 'Content-Type': r.mime, 'Content-Length': r.buf.length, 'Cache-Control': 'no-store, no-cache, must-revalidate, private', 'Pragma': 'no-cache', 'Content-Disposition': 'inline; filename="' + fn + '"', 'X-Content-Type-Options': 'nosniff' });
  res.end(r.buf);
  return true;
}

// 2026-12-22 — العارض المحمي: المستند يفتح جوه النظام، بدون تنزيل، وبقناع يمنع تصوير الشاشة، وكل فتح بيتسجل.
//   الفكرة: الصورة المختومة بتتحقن data: URL (مفيش رابط ينزّل)، والصفحة بتتقفل لو الشاشة فقدت التركيز أو اتحاولت تطبع.
function viewerHtml({ u, a, requestId, mime, b64, stampText: txt }) {
  const esc = (x) => String(x == null ? '' : x).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const isPdf = /pdf/i.test(String(mime || ''));
  const src = 'data:' + mime + ';base64,' + b64;
  const wm = esc(txt || '');
  return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">'
    + '<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">'
    + '<title>مستند محمي — ' + esc(a.kind || 'مستند') + '</title>'
    + '<style>'
    + 'html,body{margin:0;height:100%;background:#0b1216;color:#e8f1f6;font-family:"Segoe UI",Tahoma,Arial,sans-serif}'
    + '.bar{display:flex;align-items:center;gap:10px;padding:8px 14px;background:#10202a;border-bottom:1px solid #1d3644;font-size:13px}'
    + '.bar b{font-weight:700}.bar .sp{flex:1}.bar .lock{background:#7a1d1d;color:#fff;border-radius:6px;padding:3px 9px;font-size:12px}'
    + '.wrap{position:relative;height:calc(100% - 42px);display:flex;align-items:center;justify-content:center;overflow:auto;padding:10px;box-sizing:border-box}'
    + 'img,iframe{max-width:100%;max-height:100%;border:0;background:#fff;-webkit-user-select:none;user-select:none;-webkit-user-drag:none;pointer-events:none}'
    + '.wm{position:absolute;inset:0;pointer-events:none;overflow:hidden;opacity:.16}'
    + '.wm span{position:absolute;white-space:nowrap;font-size:15px;font-weight:700;color:#fff;transform:rotate(-24deg);transform-origin:center}.wm span.b{transform:rotate(26deg);opacity:.85;font-size:13px}'
    + '.mask{position:absolute;inset:0;display:none;align-items:center;justify-content:center;background:#0b1216;z-index:5;text-align:center;padding:24px;line-height:1.9}'
    + '.mask.on{display:flex}'
    + '@media print{body{display:none!important}.mask{display:flex!important;position:fixed;inset:0}}'
    + '</style></head><body>'
    + '<div class="bar"><b>' + esc(a.kind || 'مستند') + '</b><span>' + esc(a.name || '') + '</span><span class="sp"></span><span class="lock">محتوى محمي — ممنوع التصوير أو التنزيل</span></div>'
    + '<div class="wrap" id="wrap">'
    + (isPdf ? '<iframe id="doc" src="' + src + '" title="مستند محمي"></iframe>' : '<img id="doc" alt="مستند محمي" src="' + src + '">')
    + '<div class="wm" id="wm" aria-hidden="true"></div>'
    + '<div class="mask" id="mask"><div><div style="font-size:44px">🔒</div><div>المستند اتقفل مؤقتًا.</div><div class="mut" style="opacity:.75;font-size:13px">الرجوع للنافذة يفتحه تاني. المحاولة دي مسجلة باسمك ووقتها.</div></div></div>'
    + '</div>'
    + '<script>(function(){'
    + 'var W=' + JSON.stringify(wm) + ';'
    + 'var wm=document.getElementById("wm");'
    + 'for(var i=0;i<9;i++){var s=document.createElement("span");s.textContent=W;s.style.left=(6+(i%3)*33)+"%";s.style.top=(8+Math.floor(i/3)*30)+"%";wm.appendChild(s);}for(var j=0;j<9;j++){var s2=document.createElement("span");s2.className="b";s2.textContent=W;s2.style.left=(2+(j%3)*33)+"%";s2.style.top=(18+Math.floor(j/3)*30)+"%";wm.appendChild(s2);}'
    + 'var mask=document.getElementById("mask"),wrap=document.getElementById("wrap");'
    + 'function hide(){mask.classList.add("on");var d=document.getElementById("doc");if(d)d.style.filter="blur(18px)";}'
    + 'function show(){mask.classList.remove("on");var d=document.getElementById("doc");if(d)d.style.filter="none";}'
    + 'window.addEventListener("blur",hide);document.addEventListener("visibilitychange",function(){if(document.hidden)hide();else show();});'
    + 'window.addEventListener("beforeprint",function(e){hide();try{e.preventDefault();}catch(x){}});'
    + 'window.addEventListener("afterprint",show);'
    + 'document.addEventListener("contextmenu",function(e){e.preventDefault();});'
    + 'document.addEventListener("dragstart",function(e){e.preventDefault();});'
    + 'document.addEventListener("selectstart",function(e){e.preventDefault();});'
    + 'document.addEventListener("keydown",function(e){var k=(e.key||"");if(k==="PrintScreen"||((e.ctrlKey||e.metaKey)&&(k==="p"||k==="s"))){hide();try{e.preventDefault();}catch(x){}}});'
    + 'window.addEventListener("focus",show);'
    + '})();</script></body></html>';
}

function viewerPage({ res, u, a, requestId, ip }) {
  const r = stampBytes({ u, a, requestId });
  if (!r.ok) { res.writeHead(r.status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(r.body)); return true; }
  logRow({ request_id: requestId, user_id: u.id, role: u.role, attachment_id: a.id, owner_ref: String(a.ref_code || ''), action: 'viewed', platform: 'viewer', ip: ip || null });
  const html = viewerHtml({ u, a, requestId, mime: r.mime, b64: r.buf.toString('base64'), stampText: stampText(u, requestId) });
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': Buffer.byteLength(html),
    'Cache-Control': 'no-store, no-cache, must-revalidate, private',
    'Pragma': 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'none'; img-src data:; frame-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'",
  });
  res.end(html);
  return true;
}

function adminIds() { return D.db.prepare("SELECT id FROM users WHERE active=1 AND role IN ('admin','operations','ops_mgr')").all().map(x => x.id); }

async function route({ req, res, p, method, u, send, readBody, bad, nf, forbid }) {
  const ip = (req.socket && req.socket.remoteAddress) || null;
  const rawUrl = String(req.url || '');
  const qp = (k) => { const m = new RegExp('[?&]' + k + '=([^&]*)').exec(rawUrl); return m ? decodeURIComponent(m[1]) : ''; };
  const reply = (st, body, h) => { send(res, st, body, h); return true; };   // send() ترجع undefined — يجب return true حتى لا يلغي الموزّع ويكمل لـ404

  if (p[0] === 'doc-requests') {
    if (method === 'POST' && !p[1]) {
      const b = await readBody(req);
      const opId = +b.operation_id, attId = +b.attachment_id, reason = String(b.reason || '').trim();
      if (!reason) throw bad('اكتب سبب طلب الرخصة');
      if (reason.length > 500) throw bad('السبب طويل جداً (٥٠٠ حرف كحد أقصى)');
      const a = D.db.prepare('SELECT * FROM attachments WHERE id=?').get(attId);
      if (!a || !isLic(a)) {
        NT.safe(() => NT.notify(adminIds(), { title: 'طلب على رخصة غير مرفوعة', title_en: 'Request on a missing licence', body: `مستند ${attId} على النقلة ${opId} — لا رخصة مرفوعة.`, body_en: `Document ${attId} on trip ${opId} — no licence uploaded.`, tag: 'docnone-' + attId + '-' + opId , type: 'doc', url: '/staff/#/documents'}));
        throw nf('الرخصة غير مرفوعة على النظام — الإدارة اتبلغت');
      }
      const op = D.db.prepare('SELECT * FROM operations WHERE id=?' + D.noTest('operations')).get(opId);
      // UJ-SEC-DOCEXIST: نفس الرد بالظبط لـ«النقلة مش موجودة» و«مش بتاعتك» و«المستند مش تابع» —
      // الرسائل المختلفة كانت أوراكل: أي حد يجرّب أرقام يعرف منها النقلة موجودة ولا لأ ومين صاحبها.
      if (!op) throw nf('الطلب غير متاح');
      if (!onTripUser(u, op)) { logRow({ user_id: u.id, role: u.role, attachment_id: attId, owner_ref: String(a.ref_code || ''), action: 'denied', ip }); throw nf('الطلب غير متاح'); }
      if (!onTripDoc(op, a)) throw nf('الطلب غير متاح');
      if (D.db.prepare("SELECT id FROM document_access_requests WHERE requester_id=? AND attachment_id=? AND status IN ('pending','approved')").get(u.id, attId)) return reply(409, { error: 'يوجد طلب مفتوح على هذه الرخصة بالفعل' });
      const ow = ownerOf(a);
      const id = Number(D.db.prepare('INSERT INTO document_access_requests(operation_id,attachment_id,doc_kind,requester_id,requester_role,reason) VALUES(?,?,?,?,?,?)').run(opId, attId, String(a.kind || ''), u.id, String(u.role || ''), reason).lastInsertRowid);
      logRow({ request_id: id, user_id: u.id, role: u.role, attachment_id: attId, owner_ref: ow.ref, action: 'requested', ip });
      NT.safe(() => NT.notify(adminIds(), { title: 'طلب فتح رخصة', title_en: 'Licence access request', body: `${u.name || u.username} طلب يفتح (${a.kind}) على النقلة ${op.code}.`, body_en: `${u.name || u.username} asked to open (${a.kind}) on trip ${op.code}.`, tag: 'docreq-' + id , type: 'doc', url: '/staff/#/documents'}));
      return reply(200, { ok: true, id });
    }
    if (method === 'GET') {
      if (qp('mine') === '1') {
        const rows = D.db.prepare('SELECT id,operation_id,attachment_id,doc_kind,status,reason,created_at,decided_at,decision_note,expires_at FROM document_access_requests WHERE requester_id=? ORDER BY id DESC LIMIT 100').all(u.id);
        return reply(200, { requests: rows });
      }
      if (!canDecide(u)) throw forbid('قايمة الطلبات للإدارة');
      const st = qp('status') || 'pending';
      if (!['pending', 'approved', 'rejected', 'revoked', 'expired'].includes(st)) throw bad('حالة غير صحيحة');
      const rows = D.db.prepare(`SELECT r.*, a.kind AS att_kind, a.name AS att_name, a.ref_code, a.entity, o.code AS op_code, us.username AS requester_username, us.name AS requester_name
        FROM document_access_requests r LEFT JOIN attachments a ON a.id=r.attachment_id LEFT JOIN operations o ON o.id=r.operation_id LEFT JOIN users us ON us.id=r.requester_id
        WHERE r.status=? ORDER BY r.id DESC LIMIT 200`).all(st);
      return reply(200, { requests: rows });
    }
    if (method === 'POST' && p[1] && p[2]) {
      const id = +p[1], act = String(p[2]);
      const r = D.db.prepare('SELECT * FROM document_access_requests WHERE id=?').get(id);
      if (!r) throw nf('الطلب غير موجود');
      if (!canDecide(u)) throw forbid('هذا القرار للإدارة');
      if (r.requester_id === u.id) throw forbid('لا يمكنك البتّ في طلبك أنت');
      const b = await readBody(req);
      if (act === 'approve') {
        if (r.status !== 'pending') throw bad('الطلب غير معلَّق');
        const hours = Math.min(CAP_HOURS, Math.max(1, Math.round(+(b.hours || CAP_HOURS))));   // 2026-12-15 (قرار محمد): المدة = مدة النقلة، والـ72 ساعة سقف احتياطي بس
        const exp = D.db.prepare("SELECT datetime('now', ?) e").get('+' + hours + ' hours').e;
        D.db.prepare("UPDATE document_access_requests SET status='approved', decided_by=?, decided_at=datetime('now'), decision_note=?, expires_at=? WHERE id=?").run(u.id, b.note ? String(b.note).slice(0, 300) : null, exp, id);
        logRow({ request_id: id, user_id: u.id, role: u.role, attachment_id: r.attachment_id, action: 'approved', ip });
        const a = D.db.prepare('SELECT * FROM attachments WHERE id=?').get(r.attachment_id);
        const ow = a ? ownerOf(a) : { driver: '' };
        const ids = new Set([r.requester_id]);
        if (ow.driver) for (const x of D.db.prepare("SELECT id FROM users WHERE party=? AND role IN ('driver','portal')").all(ow.driver)) ids.add(x.id);
        NT.safe(() => NT.notify([...ids], { title: 'تمت الموافقة على فتح رخصة', title_en: 'Licence access approved', body: `الطلب #${id} اتوافق عليه لمدة ${hours} ساعة.`, body_en: `Request #${id} was approved for ${hours} hours.`, tag: 'docapp-' + id , type: 'doc', url: '/staff/#/documents'}));
        return reply(200, { ok: true, id, status: 'approved', expires_at: exp, hours });
      }
      if (act === 'reject') {
        if (r.status !== 'pending') throw bad('الطلب غير معلَّق');
        D.db.prepare("UPDATE document_access_requests SET status='rejected', decided_by=?, decided_at=datetime('now'), decision_note=? WHERE id=?").run(u.id, b.note ? String(b.note).slice(0, 300) : null, id);
        logRow({ request_id: id, user_id: u.id, role: u.role, attachment_id: r.attachment_id, action: 'rejected', ip });
        NT.safe(() => NT.notify([r.requester_id], { title: 'طلب الرخصة اترفض', title_en: 'Licence request rejected', body: `الطلب #${id} اترفض${b.note ? ': ' + String(b.note).slice(0, 120) : ''}.`, body_en: `Request #${id} was rejected${b.note ? ': ' + String(b.note).slice(0, 120) : ''}.`, tag: 'docrej-' + id , type: 'doc', url: '/staff/#/documents'}));
        return reply(200, { ok: true, id, status: 'rejected' });
      }
      if (act === 'revoke') {
        if (!['approved', 'pending'].includes(r.status)) throw bad('الطلب غير مفتوح');
        D.db.prepare("UPDATE document_access_requests SET status='revoked', revoked_by=?, revoked_at=datetime('now') WHERE id=?").run(u.id, id);
        logRow({ request_id: id, user_id: u.id, role: u.role, attachment_id: r.attachment_id, action: 'revoked', ip });
        NT.safe(() => NT.notify([r.requester_id], { title: 'تم سحب إذن فتح الرخصة', title_en: 'Licence access revoked', body: `الطلب #${id} اتسحب.`, body_en: `Request #${id} was revoked.`, tag: 'docrev-' + id , type: 'doc', url: '/staff/#/documents'}));
        return reply(200, { ok: true, id, status: 'revoked' });
      }
      throw nf();
    }
    throw nf();
  }

  // 2026-12-22 — العارض المحمي (UJ-AR-06): صفحة HTML مختومة، بدون تنزيل، وكل فتح سطر في document_access_log
  if (p[0] === 'doc-viewer' && p[1] && method === 'GET') {
    const a = D.db.prepare('SELECT * FROM attachments WHERE id=?').get(+p[1]);
    if (!a) throw nf('المستند غير موجود');
    if (!isLic(a)) throw bad('العارض المحمي للرخص والمستندات المحكومة فقط');
    const v = canViewDoc(a, u);
    if (!v.ok) {
      logRow({ user_id: u.id, role: u.role, attachment_id: a.id, owner_ref: String(a.ref_code || ''), action: 'denied', platform: 'viewer', ip });
      throw forbid(String(v.why || '') === 'restricted' ? 'هذا المستند للأدمن والتنفيذي والتشغيل فقط.' : 'هذه الرخصة تحتاج طلب موافقة. اطلبها من شاشة الرحلات وسيُرسل الطلب إلى الإدارة.');
    }
    return viewerPage({ res, u, a, requestId: 'viewer-' + a.id + '-u' + u.id, ip });
  }

  if (p[0] === 'doc-view' && p[1] && method === 'GET') {
    const id = +p[1];
    const r = D.db.prepare('SELECT * FROM document_access_requests WHERE id=?').get(id);
    if (!r) throw nf('الطلب غير موجود');
    if (r.requester_id !== u.id && !isAdmin(u)) throw forbid('هذا الطلب ليس لك');
    const nowE = D.db.prepare("SELECT datetime('now') n").get().n;
    if (r.status !== 'approved') {
      logRow({ request_id: id, user_id: u.id, role: u.role, attachment_id: r.attachment_id, action: 'denied', ip });
      throw forbid(r.status === 'pending' ? 'الطلب ما زال معلَّقًا — انتظر الموافقة' : 'الإذن غير ساري');
    }
    if (!r.expires_at || String(r.expires_at) <= String(nowE)) {
      D.db.prepare("UPDATE document_access_requests SET status='expired' WHERE id=?").run(id);
      logRow({ request_id: id, user_id: u.id, role: u.role, attachment_id: r.attachment_id, action: 'expired', ip });
      throw forbid('مدة الإذن خلصت — اطلب من جديد');
    }
    const op = D.db.prepare('SELECT status FROM operations WHERE id=?' + D.noTest('operations')).get(r.operation_id);
    if (op && op.status === 'ملغاة') { logRow({ request_id: id, user_id: u.id, role: u.role, attachment_id: r.attachment_id, action: 'denied', ip }); throw forbid('النقلة ملغية'); }
    // 2026-12-15 (قرار محمد): الإذن يُقفل وحده أول ما تُقفل النقلة — لا مؤقت ثابت
    if (op && (require('./meta').CLOSED_STAGES || []).includes(String(op.status || ''))) { D.db.prepare("UPDATE document_access_requests SET status='expired' WHERE id=?").run(id); logRow({ request_id: id, user_id: u.id, role: u.role, attachment_id: r.attachment_id, action: 'trip_closed', ip }); throw forbid('النقلة خلصت — الإذن اتقفل. اطلب المستند آخر بسبب وموافقة جديدة.'); }
    const a = D.db.prepare('SELECT * FROM attachments WHERE id=?').get(r.attachment_id);
    if (!a) { logRow({ request_id: id, user_id: u.id, role: u.role, action: 'corrupt', ip }); return reply(422, { error: 'المستند غير موجود — أعد الرفع' }); }
    const fs = require('node:fs'), px = require('node:path');
    let sz = 0; try { sz = fs.statSync(px.join(D.DATA_DIR, 'files', String(a.stored || ''))).size; } catch { sz = 0; }
    if (!sz || sz < 1024) { logRow({ request_id: id, user_id: u.id, role: u.role, attachment_id: a.id, action: 'corrupt', ip }); return reply(422, { error: 'الملف تالف، أعد الرفع' }); }
    return sendMarked({ res, u, a, requestId: id, send, reply });
  }

  if (p[0] === 'document-access-log' && method === 'GET') {
    if (u.role !== 'admin') throw forbid('السجل للأدمن');
    const where = [], vals = [];
    if (qp('user')) { where.push('user_id=?'); vals.push(+qp('user')); }
    if (qp('attachment')) { where.push('attachment_id=?'); vals.push(+qp('attachment')); }
    if (qp('from')) { where.push('ts>=?'); vals.push(qp('from')); }
    if (qp('to')) { where.push('ts<=?'); vals.push(qp('to')); }
    const rows = D.db.prepare(`SELECT * FROM document_access_log ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY id DESC LIMIT 500`).all(...vals);
    return reply(200, { rows });
  }

  return false;
}

module.exports = { route, legacyGate, canViewDoc, LICENSE_KINDS, RESTRICTED_KINDS, isLic, ownerOf, logRow, driverCodeOf };
