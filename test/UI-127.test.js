'use strict';
// ============================================================================
// test/UI-127.test.js — UI-127-B (٢٩ ديسمبر ٢٠٢٦)
//   البند: رقم التصريح وصلاحية التصريح مش في فورم طلب العميل. المطلوب: يرجعوا جوه قسم
//   «16. التصاريح والتفويضات والمصانع» في خطوة ٤، مطويين تحت «تفاصيل إضافية» زي باقي حقول التشغيل.
//   السيرفر والإرسال مالهمش تغيير: المفاتيح في REQ_OPS_KEYS، وreqOpsPayload بيبعتها،
//   وreqOpsMissing بيتحقق منها لما «تصريح الشاحنة مطلوب؟ = مطلوب».
//   node test/UI-127.test.js
// ============================================================================
const N = require('./_named')('UI-127');
const A = N.read('public/app.js');

const i16 = A.indexOf("'16. التصاريح والتفويضات والمصانع'");
const i17 = A.indexOf("'17. البوليصة'");
N.ok(i16 > 0 && i17 > i16, '٠) قسم ١٦ وقسم ١٧ موجودين وورا بعض', { i16, i17 });
const sec16 = i16 > 0 && i17 > i16 ? A.slice(i16, i17) : '';

// ---- ١) الحقلين موجودين جوه قسم ١٦ ----
N.ok(/fld\('permit_no',\s*'رقم التصريح'/.test(sec16), '١) رقم التصريح حقل في قسم ١٦', '');
N.ok(/fld\('permit_exp',\s*'صلاحية التصريح'/.test(sec16), '١) صلاحية التصريح حقل في قسم ١٦', '');
N.ok(/fld\('permit_exp'[\s\S]{0,120}type:\s*'date'/.test(sec16), '١) صلاحية التصريح منتقي تاريخ (مش نص حر)', '');
N.ok(!/UI-127: رقم وصلاحية التصريح اتنقلوا/.test(A), '١) تعليق «اتنقلوا لفورم التشغيل» القديم اتشال', '');

// ---- ٢) مطويين تحت «تفاصيل إضافية» (نفس قايمة الطي بتاعة stepOps) ----
const foldLine = (A.match(/fold\(\[[^\]]*'نوع التصريح'[^\]]*\]\s*,\s*stepOps\)/) || [''])[0];
N.ok(!!foldLine, '٢) فيه سطر طي على stepOps فيه «نوع التصريح»', foldLine.slice(0, 120));
N.ok(/'رقم التصريح'/.test(foldLine) && /'صلاحية التصريح'/.test(foldLine), '٢) وقايمة الطي فيها رقم التصريح وصلاحيته', foldLine.slice(0, 200));

// ---- ٣) الإرسال: المفاتيح في قايمة الإرسال والدالة بتلف عليها ----
const keysLine = (A.match(/const REQ_OPS_KEYS = \[[^\]]*\]/) || [''])[0];
N.ok(/'permit_no'/.test(keysLine) && /'permit_exp'/.test(keysLine), '٣) المفتاحين في REQ_OPS_KEYS', keysLine.slice(0, 200));
N.ok(/for \(const k of REQ_OPS_KEYS\) if \(w\[k\]/.test(A), '٣) reqOpsPayload بيلف على REQ_OPS_KEYS ويبعت اللي متعبّي', '');

// ---- ٤) سلوك التحقق: نفس دالة reqOpsMissing من الملف ----
const fnSrc = (A.match(/function reqOpsMissing\(w\) \{[\s\S]*?\n\}/) || [''])[0];
N.ok(!!fnSrc, '٤) دالة reqOpsMissing اتقرأت من الملف', '');
let reqOpsMissing = null;
try { reqOpsMissing = new Function('return (' + fnSrc + ')')(); } catch (e) { reqOpsMissing = null; }
N.ok(typeof reqOpsMissing === 'function', '٤) الدالة اتحمّلت للتنفيذ', '');
if (typeof reqOpsMissing === 'function') {
  const el = (v) => ({ value: v });
  N.ok(reqOpsMissing({ permit_no: null, permit_exp: null }).length === 0, '٤) فورم التشغيل (من غير الحقلين) مايتطلبش حاجة', '');
  const miss = reqOpsMissing({ permit_req: el('مطلوب'), permit_type: el('تصريح نقل دولي'), permit_no: el(''), permit_exp: el(''), permit_cargo_auth: el('نعم') });
  N.ok(miss.indexOf('رقم التصريح') >= 0, '٤) تصريح مطلوب برقم فاضي ⇒ «رقم التصريح» ناقص', JSON.stringify(miss));
  N.ok(miss.indexOf('صلاحية التصريح') >= 0, '٤) وتاريخ فاضي ⇒ «صلاحية التصريح» ناقص', JSON.stringify(miss));
  const okAll = reqOpsMissing({ permit_req: el('مطلوب'), permit_type: el('نوع'), permit_no: el('PRM-77'), permit_exp: el('2027-01-31'), permit_cargo_auth: el('نعم') });
  N.ok(okAll.length === 0, '٤) ولما الاتنين متعبّيين مفيش نواقص', JSON.stringify(okAll));
  N.ok(reqOpsMissing({ permit_req: el('مش مطلوب'), permit_no: el(''), permit_exp: el('') }).length === 0, '٤) «مش مطلوب» ⇒ مفيش طلب للرقم ولا التاريخ', '');
}

// ---- ٥) نفس الحقلين لسه في فورم التشغيل (مفيش حقل ضاع) ----
N.ok((A.match(/fld\('permit_no',\s*\(\)/g) || []).length === 1, '٥) فورم التشغيل (quoteHere) لسه فيه رقم التصريح', '');
N.ok((A.match(/fld\('permit_exp',\s*\(\)/g) || []).length === 1, '٥) وفورم التشغيل لسه فيه صلاحية التصريح', '');

N.done();
