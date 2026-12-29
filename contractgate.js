'use strict';
// contractgate.js — ١٨ ديسمبر ٢٠٢٦ (بند ٣٦٦: «مراجعة كل عقد قبل التوقيع — ١٠٠٪»)
//
// البوابة: مفيش توقيع على عقد قبل ما حد يراجعه. العقد بيتسجل «بانتظار المراجعة»، والمراجعة قرار
// مستقل بيسجل مين راجعه وامتى (وزي ما هو في باقي الموديولات: مفيش اعتماد للي سجّل بنفسه).
// الكيان نفسه (`contracts`) في meta.js — ملك وكيل النشر. الملف ده بيحكم على الصف قبل أي كتابة.
//
// التوصيل (سطر واحد في مسار تحديث الكيان في server.js):
//   require('./contractgate').check(existingRow, patch);
const STATES = { WAIT: 'بانتظار المراجعة', OK: 'مراجَع', NO: 'مرفوض' };

function err(msg, code) { const e = new Error(msg); e.status = 400; if (code) e.code = code; return e; }

// هل العقد اتراجع (مقبول)؟
function isReviewed(row) { return !!row && String(row.review_state || '') === STATES.OK; }

// البوابة: بترمي لو الحركة بتوقّع عقد لسه ما اتراجعش (أو اترفض).
function check(row, patch) {
  const p = patch || {};
  const signing = ('signed_at' in p && p.signed_at) || ('signed_by' in p && p.signed_by) || p.sign === true;
  if (!signing) return { ok: true };
  const state = String((p.review_state != null ? p.review_state : (row && row.review_state)) || '');
  if (state === STATES.OK) return { ok: true };
  // 2026-12-21: warngate — off = نفس السلوك القديم بالحرف.
  const _g = require('./warngate').gate('contractgate', true, (row && row.code) || '', { state: state || STATES.WAIT });
  if (_g.ok !== false) return { ok: true, mode: _g.mode, would_block: !!_g.would_block };
  throw err(state === STATES.NO
    ? 'العقد مرفوض في المراجعة — مينفعش يتوقّع. راجعه من جديد أو سجّل عقد جديد.'
    : 'مفيش توقيع على عقد قبل المراجعة. العقد لسه «' + (state || STATES.WAIT) + '» — لازم حد يراجعه ويعتمده الأول.', 'CONTRACT_NOT_REVIEWED');
}

// المراجعة نفسها: قرار مستقل، بسبب مكتوب عند الرفض، ومفيش مراجعة لعقد سجّله نفس الشخص.
function review(row, u, state, note) {
  if (!row) throw err('العقد غير موجود', 'NOT_FOUND');
  const st = String(state || '');
  if (![STATES.OK, STATES.NO].includes(st)) throw err('المراجعة تكون «' + STATES.OK + '» أو «' + STATES.NO + '»', 'BAD_STATE');
  if (String(row.created_by || '') && String(row.created_by) === String((u && u.username) || '')) throw err('من سجّل العقد لا يراجعه بنفسه — يجب شخص آخر (فصل الصلاحيات).', 'SELF_REVIEW');
  if (st === STATES.NO && String(note || '').trim().length < 5) throw err('اكتب سبب الرفض (٥ أحرف على الأقل)', 'REASON');
  if (isReviewed(row) && String(row.signed_at || '')) throw err('العقد اتراجع واتوقّع — مينفعش تراجعه من جديد.', 'ALREADY_SIGNED');
  return { review_state: st, review_by: (u && (u.username || u.name)) || null, review_at: require('./dzday').today(), review_note: st === STATES.NO ? String(note || '').trim().slice(0, 300) : null };
}

module.exports = { STATES, isReviewed, check, review };
