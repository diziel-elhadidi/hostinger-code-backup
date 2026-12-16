'use strict';
// منع تكرار البيانات: الموبايلات واللوحات والأرقام القومية وأسماء الشركات تتسجل مرة واحدة بس.
// قبل أي مقارنة كل الحروف المتشابهة بتتقري حرف واحد (ا أ إ آ ٱ / ى ي / ة ه / ؤ و / ئ ي)، والأرقام العربية زي الإنجليزية، والمسافات والشَّرط مالهاش أثر.
// اللوحات بتتحفظ بشكل واحد ثابت: الحروف منفصلة بمسافة ثم الأرقام (مثال: ن ق ل 4521). الموبايلات المصرية بتتحفظ 01xxxxxxxxx.

const AR_DIGITS = /[٠-٩۰-۹]/g;
const digits = (s) => String(s ?? '').replace(AR_DIGITS, (d) => { const c = d.charCodeAt(0); return String(c >= 0x6F0 ? c - 0x6F0 : c - 0x660); });
// شكل واحد للحرف: يُستخدم في المقارنة فقط (والعرض في اللوحات)
function normText(s) {
  return digits(s).normalize('NFKC').replace(/[ً-ٰٟـ]/g, '')   // تشكيل وتطويل
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/[ڤ]/g, 'ف').replace(/[گ]/g, 'ك')
    .toLowerCase().replace(/\s+/g, ' ').trim();
}
// رقم موبايل للمقارنة والحفظ: المصري يتحول 01xxxxxxxxx، وغيره أرقام فقط
function phoneKey(v) {
  let d = digits(v).replace(/[^\d]/g, ''); if (!d) return '';
  if (d.startsWith('0020')) d = '0' + d.slice(4); else if (d.startsWith('20') && d.length === 12) d = '0' + d.slice(2); else if (d.length === 10 && d.startsWith('1')) d = '0' + d;
  return d;
}
const plateKey = (v) => normText(v).replace(/[^0-9a-zء-ي]/g, '');
const idKey = (v) => normText(v).replace(/[^0-9a-zء-ي]/g, '');
const nameKey = (v) => normText(v).replace(/[.,،؛;:'"`()\-_/\\]+/g, ' ').replace(/^(شركه|مؤسسه)\s+/, '').replace(/\s+/g, ' ').trim();
const emailKey = (v) => String(v ?? '').trim().toLowerCase();
const KEY = { plate: plateKey, phone: phoneKey, id: idKey, name: nameKey, email: emailKey };

// الشكل المحفوظ
function canonPlate(v) {
  const t = normText(v).replace(/[^0-9a-zء-ي]/g, ''); if (!t) return null;
  const letters = [...t].filter(c => !/\d/.test(c)).map(c => /[a-z]/.test(c) ? c.toUpperCase() : c), nums = [...t].filter(c => /\d/.test(c)).join('');
  return [letters.join(' '), nums].filter(Boolean).join(' ');
}
function canonPhone(v) { const raw = String(v ?? '').trim(); if (!raw) return null; const k = phoneKey(raw); return /^01[0125]\d{8}$/.test(k) ? k : (k || raw); }
const canonId = (v) => { const t = digits(v).replace(/\s+/g, '').trim(); return t || null; };
const CANON = { plate: canonPlate, phone: canonPhone, id: canonId, email: (v) => emailKey(v) || null };

// القواعد: كل مجموعة حقول بتتقارن ببعضها في كل سجلات الكيان (والسجل نفسه).
//   also: كيانات تانية بيتقارن بيها نفس الرقم (عميل محتمل لنفس رقم عميل موجود مثلاً)
//   when: شرط على السجل عشان يدخل المقارنة
// 2026-12-15 (قرار main): الشركة تتقرا من owner_class الأول (فرد/قاصر/ورثة/غامض = شخص، جهة = شركة)،
// وبعدها من النوع. ورثة وقاصر مش شركة، وجهة شركة، حتى لو النوع اتسع في القايمة.
const PERSON_CLASSES = ['فرد', 'قاصر', 'ورثة', 'غامض'];
const COMPANY = (r) => {
  const oc = String((r && r.owner_class) || '').trim();
  if (oc) return !PERSON_CLASSES.includes(oc);
  return !['مالك فرد', 'ورثة', 'قاصر'].includes(String(r.type || '').trim());
};
// S14 (2026-12-16): تفرّد اللوحة على مستوى «المشغّل» مش النظام كله. المشغّل = نفس تعبير own في S6/links.js ownTrucks:
// الطرف اللي العربية بتظهر عنده في «عربياتي» (supplier أو owner1 أو owner2). نفس اللوحة عند مشغّلين مختلفين مسموحة.
// عربية من غير أي مشغّل بتتقارن بغيرها من غير مشغّل (fail closed) — مش بتعدّي من غير فحص.
const operatorsOf = (r) => new Set([r && r.supplier, r && r.owner1, r && r.owner2].map(x => String(x == null ? '' : x).trim()).filter(Boolean));
const sameOperator = (a, b) => { const x = operatorsOf(a), y = operatorsOf(b); if (!x.size && !y.size) return true; for (const k of x) if (y.has(k)) return true; return false; };
const RULES = {
  trucks: [{ fields: ['head_plate'], kind: 'plate', what: 'لوحة القاطرة', perOp: true }, { fields: ['chassis'], kind: 'id', what: 'رقم الشاسيه' }, { fields: ['motor'], kind: 'id', what: 'رقم الموتور' }, { fields: ['gps_no'], kind: 'id', what: 'رقم جهاز التتبع' }],
  trailers: [{ fields: ['plate'], kind: 'plate', what: 'لوحة المقطورة' }, { fields: ['chassis'], kind: 'id', what: 'رقم شاسيه المقطورة' }],
  parties: [{ fields: ['phone', 'phone2'], kind: 'phone', what: 'رقم التليفون', also: [['leads', ['phone'], (r) => !r.client]] }, { fields: ['national_id'], kind: 'id', what: 'الرقم القومي / السجل التجاري' }, { fields: ['name'], kind: 'name', what: 'الاسم', when: COMPANY }],
  drivers: [{ fields: ['phone', 'phone2'], kind: 'phone', what: 'رقم التليفون' }, { fields: ['national_id'], kind: 'id', what: 'الرقم القومي' }, { fields: ['license_no'], kind: 'id', what: 'رقم رخصة القيادة' }],
  employees: [{ fields: ['phone'], kind: 'phone', what: 'رقم التليفون' }],
  leads: [{ fields: ['phone'], kind: 'phone', what: 'رقم التليفون', when: (r) => !r.client, also: [['parties', ['phone', 'phone2'], () => true]] }, { fields: ['email'], kind: 'email', what: 'الإيميل', when: (r) => !r.client }, { fields: ['name'], kind: 'name', what: 'الاسم', when: (r) => !r.client, also: [['parties', ['name'], COMPANY]] }],
};
const NOUN = { trailers: 'المقطورة', trucks: 'الشاحنة', parties: 'الطرف', drivers: 'السائق', employees: 'الموظف', leads: 'العميل المحتمل' };
const labelOf = (e, r) => `${NOUN[e]} ${r.code}${r.name || r.head_plate || r.plate ? ' — ' + (r.name || r.head_plate || r.plate) : ''}`;

// توحيد الشكل قبل الحفظ (للحقول اللي اتبعتت بس)
function canonize(e, out) {
  for (const rule of RULES[e] || []) { const fn = CANON[rule.kind]; if (!fn) continue; for (const k of rule.fields) if (k in out && out[k] != null && out[k] !== '') out[k] = fn(out[k]); }
}
// فحص التكرار: يتفحص بس الحقول اللي اتغيرت (عشان تكرار قديم ما يوقفش تعديل حاجة تانية في نفس السجل)
function check(e, full, existing, comp, bad, opts = {}) {
  for (const rule of RULES[e] || []) {
    if (rule.when && !rule.when(full)) continue; const key = KEY[rule.kind]; const mine = [];
    for (const k of rule.fields) { const v = full[k]; const kk = v == null || v === '' ? '' : key(v); if (!kk) continue;
      if (existing && key(existing[k] ?? '') === kk) { mine.push([k, kk, false]); continue; } mine.push([k, kk, true]); }
    // نفس الرقم مرتين في نفس السجل (تليفون وتليفون آخر مثلاً)
    const seen = new Map(); for (const [k, kk] of mine) { if (seen.has(kk)) throw bad(`${rule.what} (${full[k]}) مكتوب مرتين في نفس السجل`); seen.set(kk, k); }
    const fresh = mine.filter(x => x[2]); if (!fresh.length) continue;
    const pools = [[e, rule.fields, rule.when], ...(rule.also || [])];
    for (const [k, kk] of fresh) for (const [pe, pf, pw] of pools) for (const r of comp.R[pe] || []) {
      if (pe === e && existing && r.code === existing.code) continue; if (opts.skip && opts.skip[pe] === r.code) continue; if (pw && !pw(r)) continue;
      if (pf.some(f => r[f] != null && r[f] !== '' && key(r[f]) === kk)) {
        if (rule.perOp && pe === e && !sameOperator(full, r)) continue;   // S14: نفس اللوحة عند مشغّل تاني مسموحة
        const hint = pe === 'leads' && e === 'parties' ? ' حوّل العميل المحتمل لعميل من صفحته بدل ما تضيفه من جديد.' : pe === 'parties' && e === 'leads' ? ' ده عميل مسجّل بالفعل.' : '';
        if (rule.perOp && pe === e) { const ce = bad(`رقم اللوحة مسجل عند نفس المشغّل: ${rule.what} (${full[k]}) موجودة في ${labelOf(pe, r)}.`); ce.status = 409; ce.plateConflict = { plate: String(full[k]), existing: r.code }; throw ce; }   // S14: 409
        throw bad(`${rule.what} (${full[k]}) مسجّل بالفعل في ${labelOf(pe, r)}.${hint}`);
      }
    }
  }
}
// تقرير البيانات المكررة الموجودة من قبل (للإدارة تراجعها وتصلحها)
function duplicates(comp) {
  const out = [];
  for (const [e, rules] of Object.entries(RULES)) for (const rule of rules) {
    const key = KEY[rule.kind]; const groups = new Map();
    for (const r of comp.R[e] || []) { if (rule.when && !rule.when(r)) continue; const ks = new Set(rule.fields.map(f => r[f] == null || r[f] === '' ? '' : key(r[f])).filter(Boolean));
      const ops = rule.perOp && e === 'trucks' ? [...operatorsOf(r)] : [''];   // S14: التقرير بالمشغّل مش بالنظام كله
      for (const kk0 of ks) for (const op of (ops.length ? ops : ['(بلا مشغّل)'])) { const kk = rule.perOp ? op + '|' + kk0 : kk0; (groups.get(kk) || groups.set(kk, []).get(kk)).push({ code: r.code, label: r.name || r.head_plate || r.plate || r.code, value: rule.fields.map(f => r[f]).filter(Boolean).join(' / ') }); } }
    for (const [, rows] of groups) if (rows.length > 1) out.push({ entity: e, what: rule.what, rows });
  }
  return out;
}
// تحويل البيانات القديمة لنفس الشكل (اللوحات والموبايلات). آمن للتكرار.
function migrate(db) {
  const n = { plates: 0, phones: 0 };
  for (const [e, rules] of Object.entries(RULES)) for (const rule of rules) { const fn = CANON[rule.kind]; if (!fn || rule.kind === 'id') continue;
    const cols = new Set(db.prepare(`PRAGMA table_info("${e}")`).all().map(c => c.name));
    for (const k of rule.fields) { if (!cols.has(k)) continue; for (const r of db.prepare(`SELECT code, "${k}" v FROM "${e}" WHERE "${k}" IS NOT NULL AND "${k}" != ''`).all()) { const c = fn(r.v); if (c && c !== r.v) { db.prepare(`UPDATE "${e}" SET "${k}"=? WHERE code=?`).run(c, r.code); n[rule.kind === 'plate' ? 'plates' : 'phones']++; } } } }
  return n;
}

// 2026-12-09: شكل اللوحة المصرية — مش رفض، بس تعليم «محتاج مراجعة» (المصدر: لوحات تسجيل المركبات في مصر — حروف عربية + أرقام، القاهرة 000-xxx والجيزة 0000-xx وغيرها 0000-xxx، واللاتيني مقابل للحروف)
const AR_LETTERS = 'ابتثجحخدذرزسشصضطظعغفقكلمنهويىةءأإآؤئ';
const LAT_LETTERS = 'abtgdrscTefqklmnhwiopzjuvxyz';
function plateShape(plate) {
  const raw = String(plate == null ? '' : plate);
  const s = raw.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).toUpperCase();
  let letters = 0, digits = 0, other = 0;
  for (const ch of s) {
    if (/[0-9]/.test(ch)) digits++;
    else if (AR_LETTERS.includes(ch.toLowerCase()) || AR_LETTERS.includes(ch) || /[A-Z]/.test(ch)) letters++;
    else if (/[\s\-\/.]/.test(ch)) continue;
    else other++;
  }
  const ok = !other && ((letters === 2 || letters === 3) && digits >= 3 && digits <= 6);   // 2026-12-15 (قرار محمد): حروف وأرقام من غير عدد محدد — 3 لـ6 أرقام
  return { ok, letters, digits, other, needs_review: !ok };
}

module.exports = { plateShape, normText, phoneKey, plateKey, canonPlate, canonPhone, canonize, check, duplicates, migrate, RULES, COMPANY };
