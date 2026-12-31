'use strict';
// 2026-12-14 (متطلب Google Play + قرار محمد): طلب حذف حساب من غير تسجيل دخول.
// الخطوة ١: contact → كود OTP على الإيميل/الموبايل المسجّل. الخطوة ٢: الكود → صف طلب في account_delete_requests بمهلة ٣٠ يوم.
// لا تسريب لوجود الحساب: الرد واحد في الحالتين.
const D = require('./db');
const EA = require('./emailauth');
const OTP = require('./otp');

const DAY = 86400000, DUE_DAYS = 30, WARN_DAYS = 3;
let ready = false;
function ensure() {
  if (ready) return;
  D.db.exec("CREATE TABLE IF NOT EXISTS account_delete_requests (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, username TEXT, party TEXT, status TEXT, note TEXT, at TEXT)");
  const cols = new Set(D.db.prepare('PRAGMA table_info(account_delete_requests)').all().map((r) => r.name));
  // 2026-12-21 (UJ-PRV-5 · قرار محمد): حساب الأدمن محتاج موافقة المالك فوق الموافقتين — أدمن بيتمسح
  // بموافقتين من زمايله = تصفية حسابات. المالك نفسه ميتشالش من النظام خالص.
  const add = [['source', 'TEXT'], ['contact', 'TEXT'], ['due_at', 'TEXT'], ['verified_at', 'TEXT'], ['appr1', 'TEXT'], ['appr1_at', 'TEXT'], ['appr2', 'TEXT'], ['appr2_at', 'TEXT'], ['owner_appr', 'TEXT'], ['owner_appr_at', 'TEXT'], ['executed_at', 'TEXT'], ['backup_path', 'TEXT'], ['warned_at', 'TEXT'], ['err', 'TEXT']];
  for (const [c, t] of add) if (!cols.has(c)) D.db.exec(`ALTER TABLE account_delete_requests ADD COLUMN ${c} ${t}`);
  ready = true;
}
const HITS = new Map();
function limited(key, max, winMs) {
  const now = Date.now(); const a = (HITS.get(key) || []).filter((t) => now - t < winMs);
  a.push(now); HITS.set(key, a); if (HITS.size > 5000) HITS.clear();
  return a.length > max;
}
const mask = (v) => {
  const s = String(v || '').trim();
  if (s.includes('@')) { const [a, b] = s.split('@'); return (a.length <= 2 ? a.slice(0, 1) : a.slice(0, 2)) + '***@' + b; }
  const d = s.replace(/\D/g, ''); return d.length >= 6 ? d.slice(0, 3) + '***' + d.slice(-2) : '***';
};
const plusDays = (iso, n) => new Date(Date.parse(iso) + n * DAY).toISOString();

function notifyManagers(title, body, url) {
  try { const NT = require('./notify'); const M = require('./meta'); NT.safe(() => NT.notify(NT.staff([...M.MANAGERS]), { title, body, url }), { module: 'accountdel', ref: title }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'accountdel.js:35' }); require('./notifyfail').record({ module: 'accountdel', ref: title }, e); }
}

async function route({ req, res, p, method, send, readBody, bad, forbid, HttpErr, ip, u }) {
  if (p[0] === 'account-deletion') {
    ensure();
    if (!u) throw new HttpErr(401, 'سجّل الدخول الأول.');
    if (!managersOf(u)) throw forbid('الموافقة على حذف الحسابات للمدراء فقط.');
    if (method === 'GET' && p[1] === 'queue') return send(res, 200, { ok: true, rows: staffList() }), true;
    if (method === 'POST' && p[1] === 'approve') {
      const b = await readBody(req, 4096);
      const r = D.db.prepare('SELECT * FROM account_delete_requests WHERE id=?').get(Number(b.id) || 0);
      if (!r) throw bad('لا يوجد طلب بهذا الرقم.');
      if (r.executed_at) throw bad('نُفِّذ هذا الطلب بالفعل.');
      // 2026-12-21 (قرار محمد): حساب دوره admin محتاج موافقة المالك صريحة، منفصلة عن موافقتين الموظفين.
      const _tgt = targetOf(r.user_id);
      const _isAdminTarget = !!(_tgt && _tgt.user && String(_tgt.user.role) === 'admin');
      if (_isAdminTarget && isOwnerU(u)) {
        if (r.owner_appr) throw bad('موافقة المالك مسجّلة على الطلب ده بالفعل.');
        D.db.prepare('UPDATE account_delete_requests SET owner_appr=?, owner_appr_at=? WHERE id=?').run(u.username, D.now(), r.id);
        try { require('./actionlog').log({ action: 'account_delete_owner_approve', entity: 'account_delete_requests', entity_id: String(r.id), detail: 'موافقة المالك ' + u.username }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'accountdel.js:55' });}
        D.audit(u.username, 'account_delete_owner_approve', 'account_delete_requests', String(r.id), {});
        return send(res, 200, { ok: true, id: r.id, slot: 'owner', approvals: [r.appr1, r.appr2].filter(Boolean), owner_appr: u.username }), true;
      }
      if (String(r.appr1 || '') === String(u.username) || String(r.appr2 || '') === String(u.username)) throw bad('أنت وافقت على هذا الطلب بالفعل — يجب أن تكون الموافقة الثانية من موظف آخر.');
      const slot = !r.appr1 ? 'appr1' : (!r.appr2 ? 'appr2' : null);
      if (!slot) throw bad('هذا الطلب لديه موافقتان بالفعل.');
      const before = { appr1: r.appr1, appr2: r.appr2 };
      D.db.prepare('UPDATE account_delete_requests SET ' + slot + '=?, ' + slot + '_at=? WHERE id=?').run(u.username, D.now(), r.id);
      const after = {}; after[slot] = u.username;
      require('./actionlog').log({ action: 'account_delete_approve', entity: 'account_delete_requests', entity_id: String(r.id), detail: slot + ' بواسطة ' + u.username, before, after });
      D.audit(u.username, 'account_delete_approve', 'account_delete_requests', String(r.id), { slot });
      return send(res, 200, { ok: true, id: r.id, slot, approvals: [before.appr1 || (slot === 'appr1' ? u.username : null), before.appr2 || (slot === 'appr2' ? u.username : null)].filter(Boolean) }), true;
    }
    if (method === 'POST' && p[1] === 'execute') {
      if (!(String(u.role || '') === 'admin' || isOwnerU(u))) throw forbid('تنفيذ حذف الحساب للمالك أو مدير النظام بس — المدير التنفيذي بيشوف الطابور من غير تنفيذ.');   // قرار محمد 2026-12-14
      const b = await readBody(req, 4096);
      const r = D.db.prepare('SELECT * FROM account_delete_requests WHERE id=?').get(Number(b.id) || 0);
      if (!r) throw bad('لا يوجد طلب بهذا الرقم.');
      const res1 = executeOne(r, u.username, {});
      if (!res1.ok) return send(res, 409, { ok: false, why: res1.why, blocks: res1.blocks || null }), true;
      return send(res, 200, { ok: true, id: res1.id, kind: res1.kind, code: res1.code, backup: path.basename(res1.backup), users: res1.users, deleted: res1.deleted }), true;
    }
    if (method === 'POST' && p[1] === 'cancel') {
      const b = await readBody(req, 4096);
      const r = D.db.prepare('SELECT * FROM account_delete_requests WHERE id=?').get(Number(b.id) || 0);
      if (!r) throw bad('لا يوجد طلب بهذا الرقم.');
      if (r.executed_at) throw bad('الطلب نُفّذ بالفعل — لا يمكن إلغاؤه.');
      if (r.status === 'ملغي') throw bad('الطلب ملغي بالفعل.');
      D.db.prepare("UPDATE account_delete_requests SET status='ملغي' WHERE id=?").run(r.id);
      require('./actionlog').log({ action: 'account_delete_cancel', entity: 'account_delete_requests', entity_id: String(r.id), before: { status: r.status, source: r.source }, after: { status: 'ملغي' }, detail: 'إلغاء طلب حذف بواسطة ' + u.username, username: u.username, role: u.role, surface: 'dashboard', ip: ip || '-', request_id: 'accdel-' + r.id });
      D.audit(u.username, 'account_delete_cancel', 'account_delete_requests', String(r.id), { source: r.source });
      try { const NT = require('./notify'); const ids = NT.staff([...require('./meta').MANAGERS]); if (ids.length) NT.safe(() => NT.notify(ids, { title: 'إلغاء طلب حذف حساب', body: 'الطلب #' + r.id + ' (' + (r.username || '') + ') اتلغى بواسطة ' + u.username + '.', url: '/staff/#/acctdel', tag: 'accdel-cancel-' + r.id , type: 'account'})); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'accountdel.js:87' });}
      return send(res, 200, { ok: true, id: r.id, status: 'ملغي' }), true;
    }
    if (method === 'POST' && p[1] === 'run-job') {
      const out = runJob({ by: u.username });
      return send(res, 200, { ok: true, job: out }), true;
    }
    if (method === 'GET' && p[1] === 'backup-test') { const f = backupNow('manual-test'); return send(res, 200, { ok: true, file: path.basename(f), bytes: fs.statSync(f).size }), true; }
    throw bad('مسار غير معروف.');
  }
  if (p[0] === 'account-deletion-self') {   // 2026-12-15 (متطلب جوجل بلاي): مسار حذف واحد لكل الأدوار — سواق/وكيل/متقدّم/موظف. الأطراف من بوابة الأطراف.
    ensure();
    if (method !== 'POST') throw bad('POST بس');
    if (!u) throw new HttpErr(401, 'سجّل الدخول الأول.');
    if (String(u.role || '') === 'portal') throw bad('حساب الأطراف بيطلب الحذف من بوابته: «حسابي وخروج» ← «حذف حسابي».');
    const b = (await readBody(req, 4096)) || {};
    if (String(b.confirm || '').trim() !== 'حذف') throw bad('للتأكيد اكتب كلمة «حذف» في الخانة.');
    const t = targetOf(u.id);
    if (!t) throw bad('تعذر العثور على الحساب.');
    if (isOwnerU(t.user) || t.user.id === 4) throw forbid('حساب المالك محمي — لا يُحذف من هنا.');
    const ADel = require('./account-delete');
    let blocks = [], _chk = null;
    try { blocks = ADel.blocked(t.kind, t.code) || []; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'accountdel.js:109' }); _chk = e; blocks = []; }
    if (_chk) {   // 2026-12-17 (main): fail-closed — الفحص الذي يقع ليس معناه أن الحساب سليم
      try { require('./actionlog').log({ action: 'account_delete_check_failed', entity: 'users', entity_id: String(u.id), detail: String((_chk && _chk.message) || _chk).slice(0, 300), ok: 0, username: u.username, role: u.role, surface: 'self', ip: ip || '-' }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'accountdel.js:111' });}
      D.audit(u.username, 'account_delete_check_failed', 'users', u.username, { surface: 'self' });
      return send(res, 503, { ok: false, blocked: true, check_failed: true, error: 'تعذر التحقق من الحساب الآن، حاول بعد قليل' }), true;
    }
    const dup = D.db.prepare("SELECT id, due_at FROM account_delete_requests WHERE user_id=? AND executed_at IS NULL AND status IN ('جديد','بانتظار التنفيذ') ORDER BY id DESC LIMIT 1").get(u.id);
    if (dup) return send(res, 200, { ok: true, id: dup.id, due_at: dup.due_at, existing: true, blocks }), true;
    if (blocks.length) {   // الحذف يتوقف والبديل يُشرح — لا نسجّل طلبًا مستحيل التنفيذ
      try { require('./actionlog').log({ action: 'account_delete_blocked_request', entity: 'users', entity_id: String(u.id), detail: JSON.stringify(blocks).slice(0, 400), ok: 0, username: u.username, role: u.role, surface: 'self', ip: ip || '-' }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'accountdel.js:118' });}
      D.audit(u.username, 'account_delete_blocked_request', 'users', u.username, { blocks });
      let S = {}; try { S = D.getSettings() || {}; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'accountdel.js:120' }); S = {}; }
      const line = S.emergency_whatsapp || S.company_phone || S.company_whatsapp || '';
      return send(res, 409, { ok: false, blocked: true, blocks, alternative: 'يتوقف الحذف حتى تُقفل هذه الالتزامات: ' + blocks.map(x => x.why + ' (' + x.n + ')').join(' · ') + '. والبيانات المالية نفسها لا تُحذف لأن القانون يُلزمنا بالاحتفاظ بها. تواصل مع التشغيل أو الحسابات لإقفال الالتزامات، ثم اطلب الحذف مرة أخرى' + (line ? ' — أو كلّمنا على ' + line : '') + '.' }), true;
    }
    const now = D.now();
    const due = plusDays(now, DUE_DAYS);
    const id = Number(D.db.prepare('INSERT INTO account_delete_requests(user_id,username,party,status,note,at,source,contact,due_at,verified_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
      .run(u.id, u.username, u.party || '', 'بانتظار التنفيذ', String(b.note || '').trim().slice(0, 300), now, 'self', mask(u.phone || u.email || u.username), due, now).lastInsertRowid);
    try { require('./authtok').endSessions(u.id); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'accountdel.js:128' });}   // خروج من كل الأجهزة — الحساب نفسه شغال لحد التنفيذ
    try { require('./fcm').remove(u.id); } catch (e) { console.error('accountdel fcm remove:', e && e.message); }   // توكنات الإشعارات مع الجلسات
    try {
      require('./actionlog').log({ action: 'account_delete_request', entity: 'users', entity_id: String(u.id), before: { active: u.active, party: u.party || null, username: u.username }, after: { request: id, source: 'self', target: t.kind + ':' + t.code, due_at: due }, detail: 'طلب حذف من داخل التطبيق — الحساب فضل شغال لحد التنفيذ', username: u.username, role: u.role, surface: 'self', ip: ip || '-', request_id: 'accdel-' + id });
    } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'accountdel.js:132' });}
    D.audit(u.username, 'account_delete_request', 'users', u.username, { request: id, source: 'self', target: t.kind + ':' + t.code, due_at: due });
    notifyManagers('طلب حذف حساب', `${u.name || u.username} (${u.username} · ${t.kind}:${t.code}) طلب حذف حسابه من التطبيق. التنفيذ بعد ٣٠ يوم (${String(due).slice(0, 10)}) بموافقتين.`, '/staff/#/acctdel');
    return send(res, 200, { ok: true, id, due_at: due, target: t.kind + ':' + t.code }), true;
  }
  if (p[0] !== 'account-deletion-request') return false;
  ensure();
  if (method !== 'POST') throw bad('POST بس');
  if (limited('adr|' + ip, 10, 3600000)) throw new HttpErr(429, 'محاولات كثيرة. حاول بعد شوية.');
  const b = await readBody(req, 8 * 1024);
  const contact = String(b.contact || '').trim().slice(0, 120);
  if (!contact) throw bad('اكتب رقم الموبايل أو الإيميل المسجّل في حسابك.');
  const uu = EA.userByPhone(contact) || EA.userByEmail(contact);

  if (p[1] === 'verify') {
    const code = String(b.code || '').replace(/\D/g, '');
    if (code.length !== 6) throw bad('اكتب الكود السداسي.');
    if (!uu || !OTP.verify(uu, code, OTP.bindOf(req))) { if (uu) D.audit(uu.username, 'account_delete_otp_fail', 'users', uu.username, { ip }); return send(res, 401, { error: 'الكود غلط أو منتهي. اطلب كود جديد.' }), true; }
    const now = D.now();
    const dup = D.db.prepare("SELECT id FROM account_delete_requests WHERE user_id=? AND status IN ('جديد','بانتظار التنفيذ') ORDER BY id DESC LIMIT 1").get(uu.id);
    if (dup) return send(res, 200, { ok: true, id: dup.id, already: true }), true;
    const party = String(uu.party || '');
    let blocks = [], _chk = null;
    try { const _t = targetOf(uu.id); if (_t) blocks = require('./account-delete').blocked(_t.kind, _t.code) || []; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'accountdel.js:155' }); _chk = e; blocks = []; }
    if (_chk) {   // 2026-12-17 (main): fail-closed على مسار الويب أيضًا
      try { require('./actionlog').log({ action: 'account_delete_check_failed', entity: 'users', entity_id: String(uu.id), detail: String((_chk && _chk.message) || _chk).slice(0, 300), ok: 0, username: uu.username, role: uu.role, surface: 'web', ip: ip || '-' }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'accountdel.js:157' });}
      D.audit(uu.username, 'account_delete_check_failed', 'users', uu.username, { surface: 'web' });
      return send(res, 503, { ok: false, blocked: true, check_failed: true, error: 'تعذر التحقق من الحساب الآن، حاول بعد قليل' }), true;
    }
    // قرار محمد 2026-12-17: الرفض يجب أن يصل للعميل قبل أي خروج — لا طلب يُسجَّل وهو مستحيل التنفيذ.
    if (blocks.length) {
      const ADm = require('./account-delete');
      try { require('./actionlog').log({ action: 'account_delete_blocked_request', entity: 'users', entity_id: String(uu.id), detail: JSON.stringify(blocks).slice(0, 400), ok: 0, username: uu.username, role: uu.role, surface: 'web', ip: ip || '-' }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'accountdel.js:164' });}
      D.audit(uu.username, 'account_delete_blocked_request', 'users', uu.username, { blocks, surface: 'web' });
      return send(res, 409, { ok: false, blocked: true, blocks, messages: blocks.map((x) => x.msg || x.why), error: ADm.blockMessage(blocks) || 'الحذف متوقف مؤقتًا.' }), true;
    }
    const id = Number(D.db.prepare('INSERT INTO account_delete_requests (user_id,username,party,status,note,at,source,contact,due_at,verified_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(uu.id, uu.username, party, 'بانتظار التنفيذ', String(b.note || '').trim().slice(0, 300), now, 'web', mask(contact), plusDays(now, DUE_DAYS), now).lastInsertRowid);
    D.audit(uu.username, 'account_delete_request', 'users', uu.username, { request: id, source: 'web', due_at: plusDays(now, DUE_DAYS) });
    notifyManagers('طلب حذف حساب من الموقع', `الحساب ${uu.username} طلب حذف حسابه من صفحة الحذف. التنفيذ التلقائي بعد ٣٠ يوم (${plusDays(now, DUE_DAYS).slice(0, 10)}).`, '/staff/#/acctdel');
    return send(res, 200, { ok: true, id, due_at: plusDays(now, DUE_DAYS), blocks }), true;
  }

  // الخطوة ١ — إرسال الكود (رد واحد سواء الحساب موجود أو لأ)
  if (!uu || !uu.active) return send(res, 200, { ok: true, need_code: true, contact: mask(contact) }), true;
  if (!uu.email) return send(res, 200, { ok: true, need_code: false, manual: true, message: 'لا يوجد بريد مسجَّل على الحساب. أرسل طلبك من البريد أو واتساب المسجَّل في حسابك.' }), true;
  const rr = await EA.issueAndDeliver(uu, 'كود تأكيد حذف الحساب — ديزل');
  if (rr.via === 'cooldown') return send(res, 200, { ok: true, need_code: true, contact: mask(uu.email), cooldown: true }), true;
  if (rr.via === 'failed') throw new HttpErr(503, 'تعذر إرسال الكود. حاول بعد شوية.');
  if (rr.cookie) res.setHeader('Set-Cookie', rr.cookie);
  return send(res, 200, { ok: true, need_code: true, contact: mask(uu.email) }), true;
}


// ============ (ج) إجراء الموظف + الموافقتان + الجوب اليومي ============
const fs = require('node:fs');
const path = require('node:path');
const AD = require('./account-delete');

const MANAGER_ROLES = ['admin', 'executive'];
const KIND_OF_TYPE = { 'عميل مباشر': 'client', 'عميل باطن': 'client', 'مورد': 'supplier', 'بروكر': 'broker', 'مالك فرد': 'owner' };

function managersOf(u) { return !!u && u.active && MANAGER_ROLES.includes(String(u.role || '')); }
function isOwnerU(u) { try { return require('./itperms').isOwner(u); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'accountdel.js:195' }); return false; } }   // 2026-12-15: حساب المالك الحقيقي من owner_accounts، لا id ثابت

function targetOf(userId) {
  const u = D.db.prepare('SELECT id,username,role,party,active FROM users WHERE id=?').get(userId);
  if (!u) return null;
  if (u.party) { const p = D.db.prepare('SELECT code,type FROM parties WHERE code=?').get(u.party); if (p) return { kind: KIND_OF_TYPE[p.type] || 'client', code: p.code, user: u }; }
  if (u.role === 'applicant') return { kind: 'applicant', code: u.username, user: u };
  try { const d = D.db.prepare('SELECT code FROM drivers WHERE user_id=?').get(u.id); if (d && d.code) return { kind: 'driver', code: d.code, user: u }; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'accountdel.js:202' });}
  try { const a = D.db.prepare('SELECT code FROM agents WHERE user_id=?').get(u.id); if (a && a.code) return { kind: 'agent', code: a.code, user: u }; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'accountdel.js:203' });}
  try { const e = D.db.prepare('SELECT code FROM employees WHERE code=(SELECT employee FROM users WHERE id=?)').get(u.id); if (e && e.code) return { kind: 'employee', code: e.code, user: u }; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'accountdel.js:204' });}
  return { kind: (u.role === 'applicant' ? 'applicant' : 'employee'), code: u.username, user: u };   // 2026-12-15: حساب ستاف من غير كود موظف يُعامل كموظف لا كمتقدم
}

// 2026-12-25 (أمر main): نسخة واحدة في اليوم (بتوقيت القاهرة) بدل نسخة لكل طلب.
// السبب: كل نداء كان بيعمل VACUUM INTO كامل (١٦٣ ميجا) ⇒ ١٢٫٢ جيجا في يومين.
// النسخة اليومية بتاخد أول لحظة في اليوم، فبترجّع الحالة قبل أي حذف اتنفّذ في نفس اليوم.
const ACCTDEL_KEEP_DAYS = 14;      // للعرض بس — مفيش مسح تلقائي
function cairoDayNow() {
  const p = {};
  for (const x of new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date())) p[x.type] = x.value;
  return `${p.year}-${p.month}-${p.day}`;
}
function integrityOrThrow(file) {
  const st = fs.statSync(file);
  if (!st.size || st.size < 65536) throw new Error('backup too small: ' + st.size);
  const { DatabaseSync } = require('node:sqlite');
  const c = new DatabaseSync(file, { readOnly: true });
  try { const r = c.prepare('PRAGMA integrity_check').get(); const v = r ? Object.values(r)[0] : null; if (!/^ok$/i.test(String(v))) throw new Error('integrity_check=' + v); }
  finally { try { c.close(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'accountdel.js:223' });} }
}
function acctdelDir() {
  return process.env.DZ_ACCT_DEL_BACKUP_DIR || path.join(path.dirname(D.DATA_DIR), 'private-backups-diziel', 'account-deletions');
}
function backupNow(tag) {
  const dir = acctdelDir();
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const day = cairoDayNow();
  const f = path.join(dir, 'acctdel-' + day + '.db');           // ← اسم ثابت في اليوم
  if (fs.existsSync(f)) {                                        // ← نسخة اليوم موجودة: نعيد استخدامها
    try { integrityOrThrow(f); return f; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'accountdel.js:234' }); /* تالفة ⇒ نعيد البناء */ }
  }
  const tmp = f + '.tmp-' + process.pid;
  try {
    D.db.exec("VACUUM INTO '" + tmp.replace(/'/g, "''") + "'");
    try { fs.chmodSync(tmp, 0o600); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'accountdel.js:239' });}
    integrityOrThrow(tmp);
    fs.renameSync(tmp, f);                                       // ← ذرّي: مفيش ملف نص-مكتوب
  } finally { for (const x of [tmp, tmp + '-wal', tmp + '-shm', tmp + '-journal']) { try { fs.unlinkSync(x); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'accountdel.js:242' });} } }
  return f;
}
// تقرير مسح — مفيش حذف. بيكتب المرشحين في ملف + سطر في لوج الحارس.
function acctdelPruneReport() {
  const dir = acctdelDir();
  const out = { at: new Date().toISOString(), keep_days: ACCTDEL_KEEP_DAYS, candidates: [], total_mb: 0 };
  let fl = []; try { fl = fs.readdirSync(dir).filter((x) => /^acctdel-\d{4}-\d\d-\d\d\.db$/.test(x)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'accountdel.js:249' }); return out; }
  const cut = Date.now() - ACCTDEL_KEEP_DAYS * 86400000;
  for (const name of fl) {
    const p = path.join(dir, name); let st; try { st = fs.statSync(p); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'accountdel.js:252' }); continue; }
    out.total_mb += Math.round(st.size / 1048576);
    if (st.mtimeMs < cut) out.candidates.push({ name, mb: Math.round(st.size / 1048576), at: new Date(st.mtimeMs).toISOString() });
  }
  try { fs.writeFileSync(path.join(dir, 'prune-candidates.json'), JSON.stringify(out)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'accountdel.js:256' });}
  try { fs.appendFileSync(path.join(path.dirname(path.dirname(dir)), 'quota-guard.log'), 'ACCTDEL ' + out.total_mb + 'MB files=' + fl.length + ' candidates=' + out.candidates.length + ' (report only)\n'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'accountdel.js:257' });}
  return out;
}

function deletedRowRow(o) {
  try { D.db.prepare('INSERT INTO deleted_rows (at,tbl,code,row_json,src) VALUES (?,?,?,?,?)').run(D.now(), o.tbl || 'account_delete_requests', String(o.code || ''), JSON.stringify(o.row || {}), o.src || 'accountdel'); } catch (e) { require('./procsafe').note('swallowed_write:deleted_rows', e, { where: 'accountdel.js:deletedRowRow', tbl: o.tbl || 'account_delete_requests', code: String(o.code || '') }); }   // 2026-12-18: كان بيتبلع — الحذف كان بيكمل من غير سجل الصف
}
function alogRow(o) { try { require('./actionlog').log(Object.assign({ username: 'svc:account-delete', role: 'service', surface: 'script' }, o)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'accountdel.js:264' });} }

function warnIfDue(r) {
  try {
    const due = Date.parse(r.due_at || '');
    if (!due) return false;
    if (due - Date.now() > WARN_DAYS * DAY) return false;
    if (r.warned_at) return false;
    const u = D.db.prepare('SELECT id,email FROM users WHERE id=?').get(r.user_id);
    if (!u || !u.email) return false;
    const ML = require('./mail');
    const day = String(r.due_at).slice(0, 10);
    const text = 'طلبك بحذف حسابك في ديزل مسجّل عندنا وهيتنفّذ يوم ' + day + '.\n\nإن غيّرت رأيك، فرد على هذا البريد أو تواصل معنا قبل هذا التاريخ وسنلغي الطلب. وبعد التنفيذ لا نستطيع إرجاع الحساب، لكن السجلات المالية تبقى كما هي (دون بياناتك الشخصية).\n\nديزل';
    Promise.resolve(ML.send([{ to: u.email, subject: 'تنبيه: حذف حسابك في ديزل يوم ' + day, text }]))
      .then((x) => { if (!x || !x.sent) { try { D.audit('system', 'account_delete_warn_blocked', 'users', u.id, { email: u.email, skipped: (x && x.skipped) || 0, err: (x && x.err) || null }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'accountdel.js:278' }); } } })
      .catch(() => {});
    D.db.prepare('UPDATE account_delete_requests SET warned_at=? WHERE id=?').run(D.now(), r.id);
    alogRow({ action: 'account_delete_warn', entity: 'account_delete_requests', entity_id: String(r.id), detail: 'تنبيه ٣ أيام قبل التنفيذ', before: { warned_at: null }, after: { warned_at: D.now() } });
    return true;
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'accountdel.js:283' }); return false; }
}

function executeOne(r, by, opts) {
  require('./actionlog').healthcheck();   // 2026-12-23 (قرار main): حذف بلا أثر ممنوع — السجل لازم يكتب قبل ما نمسح حاجة
  opts = opts || {};
  const out = { id: r.id, ok: false };
  if (r.executed_at) { out.why = 'already executed'; return out; }
  if (!r.appr1 || !r.appr2 || String(r.appr1) === String(r.appr2)) { out.why = 'two distinct approvals required'; return out; }
  if (!opts.forceDue && Date.parse(r.due_at || 0) > Date.now()) { out.why = 'not due yet: ' + r.due_at; return out; }
  const t = targetOf(r.user_id);
  if (!t) { out.why = 'user not found'; return out; }
  if (isOwnerU(t.user) || t.user.id === 4) { out.why = 'owner account protected'; return out; }   // 2026-12-15: المالك الحقيقي (owner_accounts) كان غير محمي — الحماية كانت على id=4 فقط
  // 2026-12-21 (UJ-PRV-5 · قرار محمد): حساب أدمن = موافقتين + موافقة المالك. أدمن بيتمسح بموافقتين من
  // زمايله = تصفية حسابات، فموافقة المالك شرط مش اختيار.
  if (String(t.user.role || '') === 'admin' && !r.owner_appr) { out.why = 'owner approval required for admin accounts'; return out; }
  let backup;
  try { backup = backupNow('req' + r.id); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'accountdel.js:300' });
    const msg = 'backup failed: ' + (e && e.message);
    D.db.prepare('UPDATE account_delete_requests SET err=? WHERE id=?').run(msg.slice(0, 300), r.id);
    alogRow({ action: 'account_delete_backup_fail', entity: 'account_delete_requests', entity_id: String(r.id), detail: msg.slice(0, 400), ok: 0, err: msg.slice(0, 300) });
    out.why = msg; out.retryTomorrow = true; return out;
  }
  let res;
  try { res = AD.deleteAccount(t.kind, t.code, { by: by || 'job' }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'accountdel.js:307' });
    const msg = 'delete failed: ' + (e && e.message);
    D.db.prepare('UPDATE account_delete_requests SET err=? WHERE id=?').run(msg.slice(0, 300), r.id);
    alogRow({ action: 'account_delete_fail', entity: 'account_delete_requests', entity_id: String(r.id), detail: msg.slice(0, 400), ok: 0, err: msg.slice(0, 300) });
    out.why = msg; out.retryTomorrow = true; return out;
  }
  if (!res || !res.ok) {
    const msg = 'blocked: ' + JSON.stringify((res && res.blocked) || []);
    D.db.prepare('UPDATE account_delete_requests SET err=? WHERE id=?').run(msg.slice(0, 300), r.id);
    alogRow({ action: 'account_delete_blocked', entity: 'account_delete_requests', entity_id: String(r.id), detail: msg.slice(0, 400), ok: 0 });
    out.why = msg; out.blocks = res && res.blocked; return out;
  }
  const at = D.now();
  const before = Object.assign({}, r);
  D.db.prepare("UPDATE account_delete_requests SET status='منفذ', executed_at=?, backup_path=?, err=NULL WHERE id=?").run(at, backup, r.id);
  deletedRowRow({ tbl: 'account_delete_requests', code: r.id, src: 'accountdel-execute', row: Object.assign({}, r, { status: 'منفذ', executed_at: at, backup_path: backup }) });
  alogRow({ action: 'account_delete_execute', entity: 'account_delete_requests', entity_id: String(r.id), detail: 'kind=' + t.kind + ' code=' + t.code + ' by=' + (by || 'job'), before, after: { status: 'منفذ', executed_at: at, backup_path: backup } });
  try { D.audit(by || 'job', 'account_delete_executed', t.kind, t.code, { request: r.id, backup: path.basename(backup), deleted: res.deleted, users: res.users }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'accountdel.js:324' });}
  alogRow({ action: 'delete', entity: 'account_delete_requests', entity_id: String(r.id), detail: 'تنفيذ حذف حساب ' + t.kind + ' ' + t.code, before: Object.assign({}, r), after: { status: 'منفذ', executed_at: at, backup_path: backup } });
  notifyManagers('تم تنفيذ حذف حساب', 'الحساب ' + t.code + ' اتحذف/اتعمّى. النسخة الاحتياطية: ' + path.basename(backup) + '. طلب رقم ' + r.id + '.', '/staff/#/users');
  out.ok = true; out.kind = t.kind; out.code = t.code; out.backup = backup; out.deleted = res.deleted; out.users = res.users;
  return out;
}

function runJob(opts) {
  ensure();
  opts = opts || {};
  const at = D.now();
  const rows = D.db.prepare("SELECT * FROM account_delete_requests WHERE executed_at IS NULL AND status IN ('بانتظار التنفيذ','جديد') ORDER BY id").all();
  const out = { at, checked: rows.length, warned: [], executed: [], skipped: [], failed: [] };
  for (const r of rows) {
    if (warnIfDue(r)) out.warned.push(r.id);
    const fresh = D.db.prepare('SELECT * FROM account_delete_requests WHERE id=?').get(r.id);
    if (!fresh || fresh.executed_at) continue;
    if (Date.parse(fresh.due_at || 0) > Date.now()) continue;
    const res = executeOne(fresh, opts.by || 'job', {});
    if (res.ok) out.executed.push({ id: res.id, kind: res.kind, code: res.code, users: res.users, backup: path.basename(res.backup) });
    else if (res.retryTomorrow) out.failed.push({ id: res.id, why: res.why });
    else out.skipped.push({ id: res.id, why: res.why, blocks: res.blocks });
  }
  alogRow({ action: 'account_delete_job', entity: 'account_delete_requests', detail: JSON.stringify({ checked: out.checked, executed: out.executed.length, failed: out.failed.length, skipped: out.skipped.length, warned: out.warned.length }).slice(0, 400), after: out });
  return out;
}

function staffList() {
  ensure();
  const rows = D.db.prepare('SELECT * FROM account_delete_requests ORDER BY id DESC LIMIT 200').all();
  return rows.map((r) => {
    const t = targetOf(r.user_id);
    let blocks = [];
    try { if (t) blocks = AD.blocked(t.kind, t.code) || []; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'accountdel.js:357' }); blocks = [{ why: 'فحص غير متاح', kind: 'check', msg: 'تعذّر فحص الحساب الآن' }]; }
    return Object.assign({}, r, {
      target: t ? t.kind + ':' + t.code : null,
      due_passed: r.due_at ? Date.parse(r.due_at) <= Date.now() : false,
      approvals: [r.appr1, r.appr2].filter(Boolean),
      blocks
    });
  });
}

module.exports = { route, ensure, runJob, executeOne, staffList, backupNow, targetOf, DUE_DAYS, WARN_DAYS, mask };
