'use strict';
// claimhold.js — حجز مستحق الناقل لحد ما شكوى النقلة تتقفل (أمر-٢٨٠/أ · قرار محمد)
//
// القاعدة: أي شكوى مفتوحة على نقلة توقف **صرف** مستحق الناقل عليها.
// المستحق نفسه (sinv) ما بيتغيّرش: بيتفضل محسوب وظاهر، وبيتضاف عليه held + hold_reason،
// ومسار الصرف هو اللي يرفض. الإفراج: قفل الشكوى، أو استثناء بصلاحية شخصية + سبب مكتوب.
//
// الحالات اللي بتعد «شكوى مفتوحة» بتتاخد من claimfile.STATUS — مصدر واحد، مفيش نصوص مكررة هنا.
const D = require('./db');
const CF = require('./claimfile');

const S = CF.STATUS;
const OPEN_STATUSES = [S.OPEN, S.MISSING, S.FILED];   // مفتوحة · مستندات ناقصة · متقدمة
const CLOSED_STATUSES = [S.ACCEPTED, S.REJECTED];      // مقبولة · مرفوضة

// أمر-٢٧٧: استثناء البوابة صلاحية على الحساب نفسه. المالك بس يمنحها لشخص بالاسم (caps.grant).
const OVERRIDE_CAP = 'money:gate_override';
const REASON_FIELD = 'claim_hold_override';
const MIN_REASON = 5;

// كود الشكوى المفتوحة على النقلة، أو null
function holdFor(opCode) {
  const op = String(opCode == null ? '' : opCode).trim();
  if (!op) return null;
  const ph = OPEN_STATUSES.map(() => '?').join(',');
  try {
    const r = D.db.prepare(
      'SELECT c.code FROM claims c JOIN incidents i ON i.code = c.incident ' +
      'WHERE i.operation = ? AND c.status IN (' + ph + ') ORDER BY c.id DESC LIMIT 1'
    ).get(op, ...OPEN_STATUSES);
    return r ? String(r.code) : null;
  } catch (e) { return null; }
}

// هل الحساب ده شايل صلاحية الاستثناء؟ (المالك دايمًا معاه)
function overrideAllowed(u) {
  try { return require('./caps').can(u, OVERRIDE_CAP); } catch (e) { return false; }
}

function reasonOf(input) { return String((input && input[REASON_FIELD]) || '').trim(); }

// قرار مسار الصرف. ok=false معناه القيد يترفض.
// لو الاستثناء اتقبل، log(code) بيتنادى بعد الحفظ ويسجّل مين · إمتى · النقلة · الشكوى · المبلغ · السبب.
function guardPay(o) {
  const op = String((o && o.op) == null ? '' : o.op).trim();
  if (!op) return { ok: true };
  const claim = holdFor(op);
  if (!claim) return { ok: true };
  const u = o.u || null;
  if (!overrideAllowed(u)) {
    return {
      ok: false, claim,
      message: 'مستحق الناقل على النقلة ' + op + ' موقوف: فيه شكوى مفتوحة (' + claim + '). '
        + 'الصرف بيتفتح لما الشكوى تتقفل، أو باستثناء صاحب الصلاحية بسبب مكتوب.'
    };
  }
  const why = reasonOf(o.input);
  if (why.length < MIN_REASON) {
    return {
      ok: false, claim,
      message: 'مستحق الناقل على النقلة ' + op + ' موقوف: فيه شكوى مفتوحة (' + claim + '). '
        + 'الاستثناء محتاج سببًا مكتوبًا (' + MIN_REASON + ' حروف على الأقل) في (' + REASON_FIELD + ') وبيتسجل في التدقيق.'
    };
  }
  const amount = Number(o.amount) || 0;
  const log = (code) => {
    try {
      D.audit((u && u.username) || 'system', 'claim_hold_override', 'ledger', code,
        { operation: op, claim, amount, reason: why.slice(0, 300) });
    } catch (e) { }
  };
  return { ok: true, claim, override: true, log };
}

// نص العرض في الكشوف: «مستحق موقوف — شكوى #…»
function note(claimCode) {
  const c = String(claimCode == null ? '' : claimCode).trim();
  return c ? 'مستحق موقوف — شكوى ' + c : '';
}

module.exports = { holdFor, overrideAllowed, guardPay, note, OPEN_STATUSES, CLOSED_STATUSES, OVERRIDE_CAP, REASON_FIELD, MIN_REASON };
