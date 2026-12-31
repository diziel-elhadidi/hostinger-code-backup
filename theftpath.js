'use strict';
// ============================================================================
// theftpath.js — UJ-DISP-13-4 · DEF-229: سرقة بضاعة أو عربية أو وقود — أول ٣٠ دقيقة
//
// البند بيطلب خمس خطوات في أول نص ساعة:
//   ١) سجل نزاع بالصور والمطالبة        → الحادث (incidents) + ملف المطالبة (claimstore/claims)
//   ٢) إبلاغ الإدارة والتأمين            → إشعار على النقلة + مهلة الإخطار ٢٤ ساعة من claimfile
//   ٣) إيقاف النقلة لو الحمولة اتسرقت    → theft_stop على الحادث + بوابة حركة في stages.js
//   ٤) تجميد مستحقات الطرف لحد القرار    → claimhold بيفتح حجز تلقائي أول ما المطالبة تبقى مفتوحة
//   ٥) دليل كامل                        → الصور إلزامية للبلاغ (need: photos) وباقي المستندات في claimfile
//
// اللي كان ناقص قبل الموديول ده: النوع موجود في الإعدادات، وكتالوج disputeguide موجود، والصور
// والمطالبة كحقول موجودة — بس **مفيش مسار** بيربطهم: مفيش مطالبة بتتفتح من الحادث، والنقلة
// مابتتوقفش لما الحمولة تتسرق، والمستحق مابيتجمّدش غير لو حد فتح مطالبة بإيده.
//
// حدود متعمّدة: مفيش حكم على المسؤولية ولا مبالغ مخترعة. المبلغ بييجي من الحادث أو من اللي بيسجّل،
// ولو مش موجود المطالبة بتتفتح بلا مبلغ وتتسجل «ناقصة» — ما بنخمّنش رقم.
// ============================================================================
const D = require('./db');

const CARGO = 'سرقة بضاعة', VEHICLE = 'سرقة العربية أو الوقود';
const TYPES = [CARGO, VEHICLE];
const CLOSED = ['تم الحل', 'مغلق بدون حل'];
const norm = (s) => String(s || '').trim().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/\s+/g, ' ');

let _cols = false;
function ensure() {
  if (_cols) return;
  try {
    const have = D.db.prepare('PRAGMA table_info(incidents)').all().map((c) => c.name);
    for (const [c, t] of [['theft_scope', 'TEXT'], ['theft_stop', 'TEXT'], ['theft_stop_at', 'TEXT'], ['theft_stopped_by', 'TEXT']]) {
      if (!have.includes(c)) D.db.exec('ALTER TABLE incidents ADD COLUMN ' + c + ' ' + t);
    }
  } catch (e) { /* الجدول مش موجود = الموديول مش مستخدم */ }
  _cols = true;
}

// نوع الحادث ← نطاق السرقة. أي نوع تاني = null (مفيش تخمين)
function scopeOf(type) {
  const t = norm(type);
  if (!t) return null;
  if (t.indexOf(norm(CARGO)) >= 0 || t === norm('سرقة')) return 'cargo';
  if (t.indexOf(norm(VEHICLE)) >= 0 || t.indexOf('سرقه العربيه') >= 0 || t.indexOf('سرقه وقود') >= 0) return 'vehicle';
  return null;
}
const labelOf = (scope) => scope === 'cargo' ? CARGO : scope === 'vehicle' ? VEHICLE : '';

function incidentOf(code) { ensure(); try { return D.db.prepare('SELECT * FROM incidents WHERE code=?').get(String(code || '')) || null; } catch (e) { return null; } }
const isClosed = (inc) => CLOSED.indexOf(String((inc && inc.status) || '')) >= 0;

// هل النقلة فيها سرقة بضاعة مفتوحة ومتسجل عليها إيقاف؟ (بوابة الحركة بتسأل هنا)
function blocksMove(opCode) {
  const op = String(opCode == null ? '' : opCode).trim();
  if (!op) return { ok: true };
  ensure();
  try {
    const r = D.db.prepare(
      "SELECT code, type, status FROM incidents WHERE operation=? AND COALESCE(theft_stop,'')='نعم' ORDER BY id DESC"
    ).all(op).filter((x) => isClosed(x) === false);
    if (!r.length) return { ok: true };
    return { ok: false, incident: r[0].code,
      why: 'النقلة ' + op + ' متوقفة: بلاغ ' + (r[0].type || CARGO) + ' (' + r[0].code + ') — ممنوع أي تحرك جديد لحد قرار الإدارة.' };
  } catch (e) { return { ok: true }; }
}

// مسار السرقة الكامل: بيفتح المطالبة، بيوقف النقلة لو الحمولة اتسرقت، بيبلّغ، وبيرجّع دليل التجميد
function open(input) {
  const i = input || {};
  const inc = incidentOf(i.incident);
  if (!inc) { const e = new Error('الحادث غير موجود'); e.status = 404; throw e; }
  const scope = i.scope === 'cargo' || i.scope === 'vehicle' ? i.scope : scopeOf(inc.type);
  if (!scope) { const e = new Error('الحادث «' + (inc.type || '') + '» مش بلاغ سرقة — المسار ده لسرقة بضاعة أو عربية أو وقود بس'); e.status = 400; throw e; }
  const u = i.user || null;
  const who = (u && (u.name || u.username)) || 'system';
  const now = D.now();
  const need = [];
  const photos = Array.isArray(i.photos) ? i.photos.filter(Boolean) : [];
  if (!photos.length) need.push('photos');
  if (inc.claim_amount == null && i.amount == null && inc.claim == null) need.push('amount');

  // ١+٢) المطالبة ومهلة إخطار التأمين — من claimstore (المصدر الوحيد للمطالبات)
  let claim = null, claimErr = null;
  try { claim = require('./claimstore').open(inc.code, u, { amount: i.amount, policy: i.policy, insurer: i.insurer }); }
  catch (e) { claimErr = e.message; }

  // ٣) إيقاف النقلة — لو الحمولة (البضاعة) هي اللي اتسرقت. عربية/وقود مابيوقفوش الشحنة.
  const opCode = String(inc.operation || '').trim();
  const stop = scope === 'cargo' && !!opCode;
  if (stop) {
    try { D.update('incidents', inc.code, { theft_scope: scope, theft_stop: 'نعم', theft_stop_at: now, theft_stopped_by: who }, who); }
    catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'theftpath.js:stop' }); } catch (x) {} }
  } else {
    try { D.update('incidents', inc.code, { theft_scope: scope }, who); } catch (e) { }
  }

  // ٤) تجميد المستحق: claimhold بيحجز أول ما المطالبة تبقى مفتوحة — بنقراه كدليل، مش بنعمل نسخة تانية
  let held = null;
  try { held = opCode ? require('./claimhold').holdFor(opCode) : null; } catch (e) { held = null; }

  // إبلاغ: على النقلة (التشغيل بيشوفها) + تدقيق
  try {
    const line = 'بلاغ ' + labelOf(scope) + ' (' + inc.code + ')' + (stop ? ' — النقلة متوقفة لحد القرار' : '') + (claim && claim.claim ? ' · مطالبة ' + claim.claim.number : '');
    if (opCode) require('./chat').sys(opCode, line);
  } catch (e) { }
  try { D.audit(who, 'theft_path_open', 'incidents', inc.code, { scope, stop, claim: claim && claim.claim ? claim.claim.number : null, held, photos: photos.length, need }); } catch (e) { }

  return { ok: true, incident: inc.code, scope, scope_label: labelOf(scope), stopped: stop, held_claim: held,
    claim: claim && claim.claim ? { code: claim.claim.number, status: claim.claim.status, notify_by: claim.claim.notifyBy, amount: claim.claim.amount, existing: !!claim.existing } : null,
    claim_error: claimErr, photos: photos.length, need,
    message: 'اتسجل بلاغ ' + labelOf(scope) + ': ' + (claim && claim.claim ? 'مطالبة ' + claim.claim.number + ' مفتوحة' : 'المطالبة لم تُفتح' + (claimErr ? ' (' + claimErr + ')' : '')) +
      (stop ? ' · النقلة متوقفة لحد القرار' : '') + (held ? ' · مستحق الناقل محجوز (' + held + ')' : '') + (need.length ? ' · ناقص: ' + need.join('، ') : '') };
}

function stateOf(incidentCode) {
  const inc = incidentOf(incidentCode);
  if (!inc) return null;
  const scope = scopeOf(inc.type);
  let claim = null;
  try { const c = D.db.prepare('SELECT code, status FROM claims WHERE incident=?').get(String(inc.code)); claim = c || null; } catch (e) { claim = null; }
  const opCode = String(inc.operation || '').trim();
  return { incident: inc.code, type: inc.type, scope, scope_label: labelOf(scope), stop: String(inc.theft_stop || '') === 'نعم',
    stop_at: inc.theft_stop_at || null, claim, held: opCode ? (() => { try { return require('./claimhold').holdFor(opCode); } catch (e) { return null; } })() : null,
    closed: isClosed(inc), blocks_move: opCode ? !blocksMove(opCode).ok : false };
}

module.exports = { open, blocksMove, stateOf, scopeOf, TYPES, CARGO, VEHICLE, ensure };
