'use strict';
// ============================================================================
// custodyack.js — العهدة (قرار محمد ١٩ ديسمبر ٢٠٢٦، عبر main)
// ١) العهدة بتتاخد في موقع التحميل قبل ما العربية تتحرك من التحميل — مش «قبل التحرك» عمومًا.
// ٢) إقرار مزدوج منفصل: العميل يقر إنه دفع، والسواق يقر إنه استلم — كل واحد بوقته واسمه.
// ٣) تفويض: العميل يفوّض حد من التشغيل أو المالية، والسواق يفوّض من ينوب عنه — بالاسم والوقت وصورة اختيارية.
// ٤) «تحرك من التحميل» (مرحلة «في الطريق») مايتفتحش غير لما الطرفين يأكدوا.
// ============================================================================
const D = require('./db');
const { ST } = require('./statuses');   // GATES-KEYED-ON-FREE-TEXT: «نعم» من مصدر واحد
const ET = require('./errtext');
const AL = require('./actionlog');
const crypto = require('node:crypto');

let ready = false;
function ensure() {
  if (ready) return;
  const cols = [['custody_client_ack', 'TEXT'], ['custody_driver_ack', 'TEXT'], ['custody_delegations', 'TEXT']];
  try { const have = new Set(D.db.prepare('PRAGMA table_info(operations)').all().map((r) => r.name)); for (const [c, t] of cols) if (!have.has(c)) D.db.exec('ALTER TABLE operations ADD COLUMN ' + c + ' ' + t); } catch (e) {}
  ready = true;
}
const now = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z');
const parse = (v) => { try { return v ? JSON.parse(v) : null; } catch (e) { return null; } };
const opRow = (code) => { try { return D.db.prepare('SELECT * FROM operations WHERE code=?').get(String(code || '')); } catch (e) { return null; } };
const err = (status, msg) => { const e = new Error(msg); e.status = status; return e; };

// ---------------------------------------------------------------------------
// نص الإقرار اللي السواق بيشوفه قبل «تأكيد» (نص محمد، ٢٣ ديسمبر ٢٠٢٦ — بالحرف).
// أي تغيير في النص = نسخة جديدة، والبصمة (sha256) بتتسجل مع كل إقرار عشان
// نعرف بالظبط السواق شاف أنهي نص. الإقرار مايتسجلش من غير نسخة + بصمة مطابقة.
const ACK_TEXT_VERSION = '2026-12-23.2';
const ACK_TEXT = [
  // 2026-12-23: تصحيح اسم الزرار في النص — ٢٣ ديسمبر (النص كان بيسمّي «استلمت البضاعة» والزرار «استلمت — بعد التحميل»).
  'الضغط على «استلمت — بعد التحميل» إقرار منك باستلام البضاعة والعهدة، ومسؤوليتك عنها من التحميل لحد التسليم والتفريغ.',
  'في نقص أو تلف؟ سجّله قبل ما تضغط — بعد الضغط النقص بيتحسب عليك.',
].join('\n');
const ackTextHash = () => crypto.createHash('sha256').update(ACK_TEXT, 'utf8').digest('hex');
function ackTextInfo() { return { version: ACK_TEXT_VERSION, text: ACK_TEXT, hash: ackTextHash() }; }
// بيتحقق إن اللي جاي من الشاشة هو نفس النسخة اللي عندنا — وإلا يرفض قبل أي كتابة
function checkAckText({ version, hash }) {
  const v = String(version || '').trim(); const h = String(hash || '').trim().toLowerCase();
  if (!v || !h) throw err(400, 'الإقرار لازم يتسجل من شاشة النص (نسخة النص + بصمتها).');
  if (v !== ACK_TEXT_VERSION) throw err(409, 'نسخة نص الإقرار اتغيّرت. افتح الشاشة تاني واقرأ النص الحالي.');
  if (h !== ackTextHash()) throw err(409, 'بصمة النص اللي اتعرض مش مطابقة للنص المعتمد.');
  return { version: ACK_TEXT_VERSION, hash: ackTextHash() };
}

function delegations(o) { const l = parse(o && o.custody_delegations); return Array.isArray(l) ? l : []; }
function ackOf(o, side) { return parse(o && (side === 'client' ? o.custody_client_ack : o.custody_driver_ack)); }
function custodyRequired(o) { return !!(o && (o.has_custody === ST.YES || Number(o.c_custody) > 0 || Number(o.s_custody) > 0)); }
function state(o) {
  const client = ackOf(o, 'client'), driver = ackOf(o, 'driver');
  return { required: custodyRequired(o), client: client || null, driver: driver || null, client_ok: !!client, driver_ok: !!driver, both: !!(client && driver), delegations: delegations(o) };
}
function bothOk(o) { const s = state(o); return !s.required || s.both; }
function missingSide(o) { const s = state(o); if (!s.client_ok && !s.driver_ok) return 'الطرفين'; if (!s.client_ok) return 'العميل'; if (!s.driver_ok) return 'السواق'; return ''; }

// العميل صاحب النقلة؟ (نفس منطق بوابة العميل)
function clientOwns(u, o) { try { const K = require('./compute'); const c = K.computeAll(); const x = c.maps.ops.get(String(o.code)); return !!x && String(x.client || '') === String((u && u.party) || ''); } catch (e) { return false; } }
function driverCodeOf(u) { try { if (String(u.role || '') === 'driver') { const r = D.db.prepare('SELECT code FROM drivers WHERE user_id=?').get(u.id); return String((r && r.code) || u.party || ''); } return ''; } catch (e) { return ''; } }
// ٢) العهدة بتتاخد في موقع التحميل: لازم «وصلت للتحميل» مسجّلة الأول
function arrivedAtLoad(o) {
  if (o && o.load_arrived_at) return true;
  const d = parse(o && o.dwell_json) || {}; const m = d.marks || {};
  return !!(m.load_arrived && m.load_arrived.at);
}
// ٢٠٢٦-١٢-١٩ (قرار محمد): التفويض ماينفعش يقر مكان حد غير بعد ما المفوَّض نفسه يقبل
function findDelegate(o, side, user) { return delegations(o).find((x) => x && x.side === side && x.active !== false && x.status === 'accepted' && x.delegate_user && String(x.delegate_user) === String(user && user.username)); }
function pendingFor(o, side, user) { return delegations(o).find((x) => x && x.side === side && x.active !== false && x.status === 'pending' && x.delegate_user && String(x.delegate_user) === String(user && user.username)); }
// قبول/رفض المفوَّض نفسه — بيتسجل بوقته
function answer({ op, id, accept, user, note, ip }) {
  ensure();
  const o = opRow(op); if (!o) throw err(404, 'النقلة غير موجودة');
  const list = delegations(o);
  const rec = list.find((x) => x && String(x.id) === String(id || ''));
  if (!rec) throw err(404, 'التفويض غير موجود');
  if (!rec.delegate_user || String(rec.delegate_user) !== String((user && user.username) || '')) throw err(403, 'الرد على التفويض من حق المفوَّض نفسه بس');
  if (rec.status !== 'pending') throw err(409, 'التفويض ده اترد عليه بالفعل (' + rec.status + ').');
  rec.status = accept ? 'accepted' : 'rejected';
  if (accept) rec.accepted_at = now(); else { rec.rejected_at = now(); rec.reject_note = String(note || '').trim().slice(0, 300) || null; }
  save(o, { custody_delegations: JSON.stringify(list) }, accept ? 'custody_delegate_accept' : 'custody_delegate_reject', (accept ? 'قبول' : 'رفض') + ' تفويض عهدة — ' + rec.name, user, ip);
  try {
    const owner = rec.user ? D.db.prepare('SELECT id FROM users WHERE username=?').get(rec.user) : null;
    if (owner && owner.id) { const NT = require('./notify'); NT.safe(() => NT.notify([owner.id], { title: accept ? 'المفوَّض قبل التفويض' : 'المفوَّض رفض التفويض', body: 'النقلة ' + o.code + ': ' + rec.name + (accept ? ' قبل يقبل بالعهدة مكانك.' : ' رفض التفويض — اختار حد تاني.') + (rec.reject_note ? ' (السبب: ' + rec.reject_note + ')' : ''), url: '/staff/#/operations/' + o.code, tag: 'custdelans-' + o.code + '-' + rec.id, type: 'custody' })); }
  } catch (e) {}
  return { ok: true, delegation: rec, delegations: list };
}

function save(o, patch, action, detail, user, ip) {
  const sets = Object.keys(patch).map((k) => k + '=?').join(', ');
  // CUSTODYACK-SWALLOWED-AUDIT (٢٥ ديسمبر ٢٠٢٦): التحديث والتدقيق في معاملة واحدة.
  // قبل كده الصف كان بيتكتب الأول والتدقيق في try/catch بيسكت — يعني إقرار عهدة/دفع يقدر
  // ينجح من غير أي أثر في السجل، والإقرار يبقى مش قابل للإثبات. دلوقتي فشل التدقيق بيرتفع،
  // والمعاملة بترجع، فاللي بيشوف خطأ مابيشوفش إقرار.
  D.tx(() => {
    D.db.prepare('UPDATE operations SET ' + sets + ' WHERE code=?').run(...Object.keys(patch).map((k) => patch[k]), o.code);
    // 2026-12-23 (أمر main، عيلة AUDIT-FALLBACK): سجل الأحداث ليه fallback خاص بيه (ملف) — مش شرط للنجاح.
    try { AL.log({ surface: 'api', role: user && user.role, ip: ip || '-', action: action, entity: 'operations', entity_id: o.code, before: null, after: patch, detail: detail, username: user && user.username, request_id: action + '-' + o.code }); } catch (e) { try { require('./auditfail').write({ action: action, entity: 'operations', entity_id: o.code, username: user && user.username, detail: detail }, e); } catch (x) {} }
    // التدقيق نفسه: مفيش إقرار من غير سجل. الفشل بيتسجل في auditfail وبعدها بيرتفع (فالمعاملة بترجع).
    try { D.audit(user && user.username, action, 'operations', o.code, { detail: detail, device: ip || null }); }
    catch (e) { try { require('./auditfail').write({ action: action + ':audit', entity: 'operations', entity_id: o.code, username: user && user.username }, e); } catch (x) {} throw e; }
  });
  try { D.bump(); } catch (e) { try { require('./procsafe').note('bump_failed', e, { where: 'custodyack.js:save' }); } catch (x) { try { require('./auditfail').write({ action: 'bump_failed', entity: 'operations', entity_id: o.code }, e); } catch (y) {} } }
}

// ٣) تفويض: العميل يفوّض من التشغيل/المالية، والسواق يفوّض من ينوب عنه
const OPS_FIN_ROLES = ['operations', 'ops_mgr', 'accountant', 'acc_mgr', 'admin', 'executive'];
function delegate({ op, side, user, name, delegate_user, note, photo_id, ip }) {
  ensure();
  const o = opRow(op); if (!o) throw err(404, 'النقلة غير موجودة');
  const sd = String(side || '');
  if (sd !== 'client' && sd !== 'driver') throw err(400, 'حدد الطرف: client أو driver');
  if (sd === 'client') { if (!clientOwns(user, o)) throw err(403, 'التفويض من حق العميل صاحب النقلة بس'); }
  else { const dc = driverCodeOf(user); if (!dc || String(o.driver || '') !== dc) throw err(403, 'التفويض من حق سواق النقلة بس'); }
  const nm = String(name || '').trim();
  if (nm.length < 3) throw err(400, 'اكتب اسم المفوَّض (٣ حروف على الأقل)');
  // ٢٠٢٦-١٢-١٩: تفويض العميل لازم يكون لحد من التشغيل أو المالية — لو محدد حساب للمفوَّض بنتحقق من دوره
  let du = null, dur = null;
  const dn = String(delegate_user || '').trim();
  if (dn) {
    const row = D.db.prepare('SELECT id, username, name, role, active FROM users WHERE username=? OR phone=? LIMIT 1').get(dn, dn);
    if (!row || !row.active) throw err(400, 'مفيش حساب بالموبايل/اسم المستخدم ده');
    if (sd === 'client' && OPS_FIN_ROLES.indexOf(String(row.role || '')) < 0) throw err(400, 'تفويض العميل لازم يكون لحد من إدارة التشغيل أو المالية');
    if (sd === 'driver' && String(row.role || '') !== 'driver') throw err(400, 'تفويض السواق لازم يكون لسواق تاني مسجّل');
    du = row.username; dur = row.role;
  }
  const list = delegations(o);
  const rec = { id: 'dlg-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6), side: sd, name: nm.slice(0, 120), user: String((user && user.username) || ''), user_role: String((user && user.role) || ''), delegate_user: du, delegate_role: dur, status: 'pending', accepted_at: null, rejected_at: null, note: String(note || '').trim().slice(0, 300) || null, photo_id: photo_id == null ? null : Number(photo_id) || null, at: now(), active: true, by: String((user && user.username) || '') };
  list.push(rec);
  save(o, { custody_delegations: JSON.stringify(list) }, 'custody_delegate', 'تفويض عهدة — ' + (sd === 'client' ? 'العميل' : 'السواق') + ': ' + rec.name, user, ip);
  // ٢٠٢٦-١٢-١٩: المفوَّض لازم يعرف إن فيه تفويض مستني قبوله
  try {
    const du2 = rec.delegate_user ? D.db.prepare('SELECT id FROM users WHERE username=?').get(rec.delegate_user) : null;
    if (du2 && du2.id) { const NT = require('./notify'); NT.safe(() => NT.notify([du2.id], { title: 'تفويض عهدة بانتظار قبولك', body: (sd === 'client' ? 'العميل' : 'السواق') + ' فوّضك تقر بالعهدة على النقلة ' + o.code + '. اقبل أو ارفض من شاشة النقلة.', url: (sd === 'client' ? '/staff/#/operations/' : '/staff/#/operations/') + o.code, tag: 'custdel-' + o.code + '-' + rec.id, type: 'custody' })); }
  } catch (e) {}
  return { ok: true, delegation: rec, delegations: list };
}

// إقرار العميل إنه دفع
function clientAck({ op, user, note, photo_id, ip }) {
  ensure();
  const o = opRow(op); if (!o) throw err(404, 'النقلة غير موجودة');
  const isOwner = clientOwns(user, o); const del = findDelegate(o, 'client', user);
  if (!isOwner && !del) { if (pendingFor(o, 'client', user)) throw err(403, 'التفويض لسه بانتظار قبولك — اقبل التفويض الأول وبعدها تقدر تقر بالدفع.'); throw err(403, 'الإقرار ده للعميل صاحب النقلة أو اللي فوضه. مش حسابك.'); }
  if (!custodyRequired(o)) throw err(400, 'مفيش عهدة على النقلة دي، فمفيش إقرار دفع.');
  if (!arrivedAtLoad(o)) throw err(409, 'العهدة بتتاخد في موقع التحميل — سجّل «وصلت للتحميل» الأول، وبعدها أقر بالدفع.');
  const prev = ackOf(o, 'client'); if (prev && prev.at) throw err(409, 'إقرار الدفع مسجّل بالفعل في ' + prev.at + '.');
  const rec = { at: now(), by: String((user && user.username) || ''), by_name: String((user && user.name) || (del && del.name) || ''), delegate: !isOwner, delegate_name: del ? del.name : null, note: String(note || '').trim().slice(0, 300) || null, photo_id: photo_id == null ? null : Number(photo_id) || null };
  save(o, { custody_client_ack: JSON.stringify(rec) }, 'custody_client_ack', 'إقرار العميل بدفع العهدة' + (rec.delegate ? ' (بالتفويض: ' + rec.delegate_name + ')' : ''), user, ip);
  return Object.assign({ ok: true }, state(opRow(o.code)));
}

// إقرار السواق إنه استلم
function driverAck({ op, user, note, photo_id, ip, text_version, text_hash }) {
  ensure();
  const o = opRow(op); if (!o) throw err(404, 'النقلة غير موجودة');
  // قرار محمد ٢٠٢٦-١٢-٢٣: مفيش إقرار من غير ما السواق يشوف النص ويأكده — النسخة والبصمة لازمين
  const _tx = checkAckText({ version: text_version, hash: text_hash });
  const dc = driverCodeOf(user); const del = findDelegate(o, 'driver', user);
  if ((!dc || String(o.driver || '') !== dc) && !del) { if (pendingFor(o, 'driver', user)) throw err(403, 'التفويض لسه بانتظار قبولك — اقبل التفويض الأول وبعدها تقدر تقر بالاستلام.'); throw err(403, 'الإقرار ده لسواق النقلة أو اللي فوضه. مش حسابك.'); }
  if (!custodyRequired(o)) throw err(400, 'مفيش عهدة على النقلة دي، فمفيش إقرار استلام.');
  if (!arrivedAtLoad(o)) throw err(409, 'العهدة بتتاخد في موقع التحميل — سجّل «وصلت للتحميل» الأول، وبعدها أقر بالاستلام.');
  const prev = ackOf(o, 'driver'); if (prev && prev.at) throw err(409, 'إقرار الاستلام مسجّل بالفعل في ' + prev.at + '.');
  const rec = { at: now(), by: String((user && user.username) || ''), by_name: String((user && user.name) || (del && del.name) || ''), delegate: !(dc && String(o.driver || '') === dc), delegate_name: del ? del.name : null, note: String(note || '').trim().slice(0, 300) || null, photo_id: photo_id == null ? null : Number(photo_id) || null, driver_code: dc || null, op: String(o.code || ''), text_version: _tx.version, text_hash: _tx.hash, at_source: 'server', ip: ip || null };
  // DRIVER-CUSTODY-ACK-MISSING (٢ يناير ٢٠٢٧): مصدرين لنفس الحقيقة. البوابة في driver.js بتشترط
  //   `bothOk` (بيقرا العمود) **و** `custodyflow.gate` (بيقرا جدول custody_acks). الإقرار من هنا كان
  //   بيكتب العمود بس ⇒ السواق يعدّي الشرط الأول ويقف على التاني برسالة «أكّد استلام العهدة الأول» وهو مقتنع
  //   إنه أقر. الحل توحيد المصدر: صف custody_acks الأول (اللي البوابة بتقراه)، وبعده العمود.
  //   الاتجاه التاني (`recordDriverAck`) بيعمل نفس التزامن — مفيش تجاوز جديد ومفيش توسيع بوابة.
  try { require('./custodyflow').writeAck(o.code, 'driver', { mode: 'electronic', signer_kind: 'driver', signer_name: rec.by_name || rec.by || null, signer_role: 'سائق', at: rec.at, by_user: rec.by || null, ip: rec.ip || null, note: rec.note || null }); }
  catch (e) {
    // قاعدة عليها الجدول = فشل كتابة حقيقي ⇒ منسيبش الإقرار نص-مسجل. قاعدة قديمة/اختبار مفيهاش الجدول ⇒
    // العمود بيتكتب زي الأول والفشل بيتسجل في auditfail بدل ما يضيّع الإقرار.
    const _hasTable = (() => { try { D.db.prepare('SELECT 1 FROM custody_acks LIMIT 1').get(); D.db.prepare('SELECT 1 FROM custody LIMIT 1').get(); return true; } catch (x) { return false; } })();
    if (_hasTable) throw err(500, 'الإقرار مااتسجلش في سجل العهدة اللي بوابة التحرك بتقراه — مش هسجله نص-مسجل: ' + ((e && e.message) || e));
    try { require('./auditfail').write({ action: 'custody_ack_mirror_skipped', entity: 'operations', entity_id: String(o.code || ''), detail: { err: String((e && e.message) || e) } }, e); } catch (x) {}
  }
  save(o, { custody_driver_ack: JSON.stringify(rec) }, 'custody_driver_ack', 'إقرار السواق باستلام العهدة' + (rec.delegate ? ' (بالتفويض: ' + rec.delegate_name + ')' : ''), user, ip);
  return Object.assign({ ok: true }, state(opRow(o.code)));
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, bad, forbid, nf } = ctx;
  ensure();
  const ip = (req.socket && req.socket.remoteAddress) || null;
  const wrap = (fn) => { try { return fn(); } catch (e) { if (e.status === 404) throw nf(e.message); if (e.status === 403) throw forbid(e.message); throw bad(e.message); } };
  // العميل: /api/portal/ops/<op>/custody-ack | custody-delegate
  if (p[0] === 'portal' && p[1] === 'ops' && p[2] && (p[3] === 'custody-ack' || p[3] === 'custody-delegate') && method === 'POST') {
    const b = (await readBody(req, 8000)) || {};
    if (p[3] === 'custody-ack') return send(res, 200, wrap(() => clientAck({ op: p[2], user: u, note: b.note, photo_id: b.photo_id, ip }))), true;
    return send(res, 200, wrap(() => delegate({ op: p[2], side: 'client', user: u, name: b.name, delegate_user: b.delegate_user, note: b.note, photo_id: b.photo_id, ip }))), true;
  }
  // السواق: /api/driver/ops/<op>/custody-ack | custody-delegate
  if (p[0] === 'driver' && p[1] === 'ops' && p[2] && (p[3] === 'custody-ack' || p[3] === 'custody-delegate') && method === 'POST') {
    const b = (await readBody(req, 8000)) || {};
    // CUSTODYACK-TEXT-DROPPED (٢٨ ديسمبر ٢٠٢٦): الراوتر كان بينادي driverAck من غير نسخة النص وبصمتها،
    // وdriverAck بيرفض الإقرار من غيرهم ⇒ المسار كان بيرد ٤٠٠ لكل حد، يعني السواق مايقدرش يقر في الإنتاج.
    // بنمرر الاتنين بأسماء الحقلين (ack_text_* زي تطبيق السواق، أو text_* زي التستات).
    if (p[3] === 'custody-ack') return send(res, 200, wrap(() => driverAck({ op: p[2], user: u, note: b.note, photo_id: b.photo_id, ip, text_version: b.ack_text_version || b.text_version, text_hash: b.ack_text_hash || b.text_hash }))), true;
    return send(res, 200, wrap(() => delegate({ op: p[2], side: 'driver', user: u, name: b.name, delegate_user: b.delegate_user, note: b.note, photo_id: b.photo_id, ip }))), true;
  }
  // المفوَّض: قبول/رفض التفويض — /api/portal/ops/<op>/custody-delegate-answer و /api/driver/ops/<op>/custody-delegate-answer
  if (((p[0] === 'portal' && p[1] === 'ops') || (p[0] === 'driver' && p[1] === 'ops')) && p[2] && p[3] === 'custody-delegate-answer' && method === 'POST') {
    const b = (await readBody(req, 4000)) || {};
    if (typeof b.accept !== 'boolean') throw bad('حدد accept: true للقبول أو false للرفض');
    return send(res, 200, wrap(() => answer({ op: p[2], id: b.id, accept: b.accept, user: u, note: b.note, ip }))), true;
  }
  // الستاف: /api/ops/<op>/custody (قراءة الحالة)
  if (p[0] === 'ops' && p[1] && p[2] === 'custody' && method === 'GET') {
    const o = opRow(p[1]); if (!o) throw nf('النقلة غير موجودة.');
    return send(res, 200, Object.assign({ op: o.code }, state(o))), true;
  }
  return false;
}

module.exports = { ensure, route, state, bothOk, missingSide, clientAck, driverAck, delegate, answer, arrivedAtLoad, custodyRequired, ACK_TEXT, ACK_TEXT_VERSION, ackTextInfo, ackTextHash, checkAckText };
