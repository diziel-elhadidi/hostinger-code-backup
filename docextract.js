'use strict';
// محرك استخراج الحقول من نص المستندات — اقتراحات فقط.
// كل الدوال هنا pure: لا قاعدة بيانات، لا ملفات، لا شبكة، ولا أي كتابة.
// ما يحدث: نأخذ نصًا (من طبقة نص PDF أو من OCR) ونرجع حقولًا مقترحة + ثقة + دليل.
// القرار بيد المستخدم: لا حقل يُحفظ حتى يوافق عليه من الشاشة (POST /documents/:id/fields).

// ---------- تطبيع الأرقام والحروف (بطول ثابت حتى يبقى الفهرس صحيحًا) ----------
const FOLD = new Map();
'٠١٢٣٤٥٦٧٨٩'.split('').forEach((c, i) => FOLD.set(c, String(i)));        // عربية-هندية
'۰۱۲۳۴۵۶۷۸۹'.split('').forEach((c, i) => FOLD.set(c, String(i)));        // فارسية
[['٫', '.'], ['٬', ','], ['٪', '%'], ['\u060c', ','], ['\u061b', ';']].forEach(([a, b]) => FOLD.set(a, b));
[['أ', 'ا'], ['إ', 'ا'], ['آ', 'ا'], ['ٱ', 'ا'], ['ى', 'ي'], ['ة', 'ه'], ['ؤ', 'و'], ['ئ', 'ي']].forEach(([a, b]) => FOLD.set(a, b));
[['ـ', ' '], ['\u200f', ' '], ['\u200e', ' '], ['\u00a0', ' '], ['\t', ' ']].forEach(([a, b]) => FOLD.set(a, b));

// تطبيع بطول ثابت: كل حرف يتحول لحرف واحد، فالفهرس في النص المطبَّع = الفهرس في الأصل
function fold(s) {
  const src = String(s || '');
  let out = '';
  for (const ch of src) out += (FOLD.get(ch) || ch);
  return out;
}

// تحويل الأرقام العربية-الهندية لأرقام عادية (للعرض والحفظ)
function toAsciiDigits(s) {
  return String(s || '').replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (c) => {
    const code = c.charCodeAt(0);
    return String(code >= 0x06F0 ? code - 0x06F0 : code - 0x0660);
  }).replace(/\u066B/g, '.').replace(/\u066C/g, ',');
}

// ---------- تواريخ ----------
const AR_MONTHS = {
  'يناير': 1, 'فبراير': 2, 'مارس': 3, 'ابريل': 4, 'إبريل': 4, 'مايو': 5, 'يونيو': 6, 'يونيه': 6,
  'يوليو': 7, 'يوليه': 7, 'اغسطس': 8, 'أغسطس': 8, 'سبتمبر': 9, 'اكتوبر': 10, 'أكتوبر': 10,
  'نوفمبر': 11, 'ديسمبر': 12,
};
const EN_MONTHS = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
  january: 1, february: 2, march: 3, april: 4, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
};
const daysIn = (y, m) => [31, (y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1] || 0;
const iso = (y, m, d) => `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
function okDate(y, m, d) {
  if (!(y >= 1900 && y <= 2100) || !(m >= 1 && m <= 12) || !(d >= 1)) return false;
  return d <= daysIn(y, m);
}

// بيقبل: 12/05/2026 · 12-5-2026 · 2026/05/12 · ١٢ مايو ٢٠٢٦ · 12 May 2026
function parseDate(v) {
  const s = toAsciiDigits(String(v || '')).trim().replace(/\s+/g, ' ');
  let m = s.match(/^(\d{1,4})[\/\-.](\d{1,2})[\/\-.](\d{1,4})$/);
  if (m) {
    const a = +m[1], b = +m[2], c = +m[3];
    if (String(m[1]).length === 4) return okDate(a, b, c) ? { iso: iso(a, b, c), amb: false } : null;   // yyyy-mm-dd
    const y = String(m[3]).length <= 2 ? 2000 + c : c;
    if (b > 12 && a <= 12) return okDate(y, a, b) ? { iso: iso(y, a, b), amb: true } : null;              // m/d/y
    return okDate(y, b, a) ? { iso: iso(y, b, a), amb: false } : null;                                   // d/m/y (الشائع في مصر)
  }
  m = s.match(/^(\d{1,2})\s+([^\s\d]{3,12})\s+(\d{4})$/);
  if (m) {
    const d = +m[1], y = +m[3];
    const mon = AR_MONTHS[m[2]] || AR_MONTHS[m[2].replace(/[إأا]/g, 'ا')] || EN_MONTHS[m[2].toLowerCase()];
    return mon && okDate(y, mon, d) ? { iso: iso(y, mon, d), amb: false } : null;
  }
  m = s.match(/^(\d{4})\s+([^\s\d]{3,12})\s+(\d{1,2})$/);
  if (m) {
    const y = +m[1], d = +m[3];
    const mon = AR_MONTHS[m[2]] || EN_MONTHS[m[2].toLowerCase()];
    return mon && okDate(y, mon, d) ? { iso: iso(y, mon, d), amb: false } : null;
  }
  return null;
}

// ---------- مبالغ ----------
const CUR_AFTER = '(?:جنيه|ج\\.?\\s?م|جم|EGP|L\\.?E\\.?|دولار|USD|ريال|SAR|يورو|EUR)';
const CUR_BEFORE = '(?:جنيه|EGP|USD|\\$|EUR|يورو)';
// اسم العملة الذي يُعرض للمستخدم
const CUR_NICE = { 'جنيه': 'جنيه', 'جم': 'جنيه', 'ج.م': 'جنيه', 'ج. م': 'جنيه', 'egp': 'EGP', 'le': 'EGP', 'l.e': 'EGP', 'l.e.': 'EGP', 'دولار': 'دولار', 'usd': 'USD', '$': 'USD', 'ريال': 'ريال', 'sar': 'SAR', 'يورو': 'يورو', 'eur': 'EUR' };
function cleanNumber(raw) {
  let s = toAsciiDigits(String(raw || '')).replace(/[\s\u00a0]/g, '');
  s = s.replace(/[^\d.,]/g, '');
  if (!s) return null;
  if (/,\d{2}$/.test(s) && s.includes('.')) s = s.replace(/\./g, '').replace(',', '.');   // 1.234,56
  else s = s.replace(/,/g, '');
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? { value: n, text: s } : null;
}

// ---------- أدوات بحث ----------
// البحث يحدث على النص المطبَّع (t)، والقيمة ترجع من النص الأصلي (raw) بنفس الفهارس
function grab(t, raw, labels, valueRe) {
  for (const lab of labels) {
    let re;
    try { re = new RegExp(lab + '[ \\t]*[:：=\\-]?[ \\t]*' + valueRe, 'i'); } catch { continue; }
    const m = re.exec(t);
    if (m && m[1]) {
      const gStart = m.index + m[0].indexOf(m[1]);
      const valueRaw = String(raw || '').slice(gStart, gStart + m[1].length).replace(/\s+/g, ' ').trim();
      if (valueRaw) {
        const snip = String(raw || '').slice(Math.max(0, m.index - 8), m.index + m[0].length + 8).replace(/\s+/g, ' ').trim().slice(0, 110);
        return { value: valueRaw, at: gStart, snippet: snip };
      }
    }
  }
  return null;
}
const around = (raw, at, len = 44) => String(raw || '').slice(Math.max(0, at - 12), Math.min(String(raw || '').length, at + len)).replace(/\s+/g, ' ').trim();
const letters = (s) => (String(s || '').match(/[\u0621-\u064Aa-zA-Z]/g) || []).length;

// ---------- تحقق الأرقام (قبل أي قبول) ----------
// الرقم القومي المصري: 14 رقم — قرن + تاريخ ميلاد + كود محافظة + مسلسل + رقم تحقق.
// خوارزمية رقم التحقق الأخير غير منشورة رسميًا، فلا نزعم أننا نتحقق منها؛
// ما نتحقق منه بنيويًا: الطول، القرن، تاريخ ميلاد حقيقي وليس في المستقبل، وكود محافظة في المدى.
function checkNationalId(v) {
  const d = toAsciiDigits(String(v || '')).replace(/\D/g, '');
  if (d.length !== 14) return { ok: false, reason: 'يجب أن يكون ١٤ رقمًا' };
  if (d[0] !== '2' && d[0] !== '3') return { ok: false, reason: 'أول رقم لازم يكون 2 أو 3 (قرن الميلاد)' };
  const y = (d[0] === '2' ? 1900 : 2000) + +d.slice(1, 3);
  const mo = +d.slice(3, 5), da = +d.slice(5, 7);
  if (!okDate(y, mo, da)) return { ok: false, reason: 'تاريخ الميلاد جوّه الرقم غلط' };
  if (y > new Date().getFullYear() - 10) return { ok: false, reason: 'تاريخ الميلاد في المستقبل' };
  const gov = +d.slice(7, 9);
  if (!(gov >= 1 && gov <= 35) && gov !== 88) return { ok: false, reason: 'كود المحافظة خارج المدى' };
  return { ok: true, birth: iso(y, mo, da), governorate_code: gov };
}

// قاعدة تحقق لكل حقل رقمي/مالي — الحقل الذي لا يجتاز القاعدة لا يُقبل
const VERIFIERS = {
  national_id: (v) => checkNationalId(v),
  tax_id: (v) => (/^\d{9}$/.test(String(v || '').trim()) ? { ok: true } : { ok: false, reason: 'الرقم الضريبي 9 أرقام بالظبط' }),
  commercial_register: (v) => (/^\d{3,10}$/.test(String(v || '').trim()) ? { ok: true } : { ok: false, reason: 'السجل التجاري من 3 لـ10 أرقام' }),
  license_no: (v) => (/^[A-Za-z0-9\-\/]{3,24}$/.test(String(v || '').trim()) && /\d/.test(String(v || '')) ? { ok: true } : { ok: false, reason: 'رقم الرخصة حروف وأرقام من 3 لـ24' }),
  waybill_no: (v) => {
    const s = String(v || '').trim().toUpperCase();
    return (/^[A-Z]{2,4}[- ]?\d{4,10}$/.test(s) || /^\d{6,12}$/.test(s)) ? { ok: true } : { ok: false, reason: 'رقم البوليصة يجب أن يكون مثل WB-1042 أو من ٦ إلى ١٢ رقمًا' };
  },
  issue_date: (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) && okDate(+String(v).slice(0, 4), +String(v).slice(5, 7), +String(v).slice(8, 10)) ? { ok: true } : { ok: false, reason: 'تاريخ غير صحيح' }),
  expiry_date: (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) && okDate(+String(v).slice(0, 4), +String(v).slice(5, 7), +String(v).slice(8, 10)) ? { ok: true } : { ok: false, reason: 'تاريخ غير صحيح' }),
  amount: (v) => {
    const n = Number(toAsciiDigits(String(v || '')).replace(/,/g, ''));
    return (Number.isFinite(n) && n > 0 && n <= 1e9) ? { ok: true } : { ok: false, reason: 'مبلغ غير منطقي' };
  },
  name: (v) => {
    // القاعدة ٣ (قرار محمد 2026-12-11): الاسم لازم يتكتب بالعربي زي الورقة — اللاتيني بيقفل الحفظ برسالة مخصوصة.
    const s = String(v || '');
    const ar = (s.match(/[\u0621-\u064A]/g) || []).length, la = (s.match(/[A-Za-z]/g) || []).length;
    if (ar < 3 && la >= 3) return { ok: false, reason: 'الاسم مكتوب بحروف لاتينية — اكتبه بالعربي كما هو مكتوب في الورقة' };
    return letters(s) >= 3 ? { ok: true } : { ok: false, reason: 'الاسم قصير جدًا أو ليس نصًا' };
  },
  issuer: (v) => (letters(v) >= 3 ? { ok: true } : { ok: false, reason: 'الجهة قصيرة جدًا أو ليست نصًا' }),
};
const verifyField = (key, value) => (VERIFIERS[key] ? VERIFIERS[key](value) : { ok: false, reason: 'حقل غير معروف' });

// ---------- الحقول ----------
const FIELDS = [
  {
    key: 'name', label: 'الاسم', label_en: 'Name',
    pick(t, raw) {
      const r = grab(t, raw, [
        'اسم\\s+(?:الشركه|المنشاه|المالك|السائق|صاحب(?:ه)?\\s+(?:الرخصه|السياره)|الموظف|المورد|العميل)',
        'الاسم(?:\\s+الكامل)?',
        'name(?:\\s+of\\s+(?:company|owner|holder))?', 'company\\s+name', 'owner\\s+name', 'full\\s+name',
      ], '([^\\n]{2,80})');
      if (!r) return null;
      let v = r.value.replace(/[.,;:،؛\\/|]+$/g, '').trim();
      // النص ممكن يكون سطر واحد مدمج (زي طبقة نص PDF): نقص عند أول لافتة تانية
      const cut = v.search(/(?:commercial\s+register|tax\s+registration|tax\s+id|issue\s+date|valid\s+until|expiry|السجل\s+التجاري|الرقم\s+الضريبي|تاريخ\s+(?:ال)?(?:اصدار|انتهاء)|رقم\s+الرخصه|الجهه\s+المصدره|\d{5,})/i);
      if (cut > 0) v = v.slice(0, cut).replace(/[.,;:،؛\/|\-]+$/g, '').trim();
      v = v.slice(0, 60).trim();
      if (letters(v) < 3) return null;
      if (/^[\d\s]+$/.test(v)) return null;
      return { value: v, confidence: 78, evidence: r.snippet };
    },
  },
  {
    key: 'national_id', label: 'الرقم القومي', label_en: 'National ID',
    pick(t, raw) {
      const cands = [];
      const labeled = grab(t, raw, ['الرقم\\s+القومي', 'الرقم\\s+القومى', 'رقم\\s+البطاقه', 'national\\s+id', 'id\\s+number'], '([\\d\\s\\-]{14,24})');
      if (labeled) cands.push({ raw: labeled.value, at: labeled.at, snippet: labeled.snippet, conf: 92 });
      const re = /(\d{14})/g;
      let m;
      while ((m = re.exec(t))) cands.push({ raw: m[1], at: m.index, snippet: around(raw, m.index), conf: 58 });
      for (const c of cands) {
        const d = toAsciiDigits(String(c.raw)).replace(/\D/g, '');
        const chk = checkNationalId(d);
        if (!chk.ok) continue;
        return { value: d, confidence: c.conf, evidence: c.snippet, meta: { birth: chk.birth } };
      }
      return null;
    },
  },
  {
    key: 'tax_id', label: 'الرقم الضريبي', label_en: 'Tax registration no.',
    pick(t, raw) {
      const r = grab(t, raw, ['(?:رقم\\s+)?التسجيل\\s+الضريبي', '(?:رقم\\s+)?الرقم\\s+الضريبي', 'tax\\s+(?:registration\\s+)?(?:no\\.?|number)', 'tax\\s+id', 'TRN'], '(?:رقم\\s*)?(\\d[\\d\\s\\-]{7,16})');
      if (!r) return null;
      const d = toAsciiDigits(r.value).replace(/\D/g, '');
      // نرجعه حتى لو لم يكن 9 أرقام — التحقق يعلّمه verified:false والواجهة تعرضه للمستخدم ليراجعه
      if (!d) return null;
      return { value: d, confidence: d.length === 9 ? 90 : 45, evidence: r.snippet };
    },
  },
  {
    key: 'commercial_register', label: 'رقم السجل التجاري', label_en: 'Commercial register no.',
    pick(t, raw) {
      const r = grab(t, raw, ['(?:رقم\\s+)?السجل\\s+التجاري', '(?:رقم\\s+)?سجل\\s+تجاري', 'commercial\\s+(?:register|registration)\\s*(?:no\\.?|number)?'], '(?:رقم\\s*)?(\\d[\\d\\s\\-]{2,12})');
      if (!r) return null;
      const d = toAsciiDigits(r.value).replace(/\D/g, '');
      if (!d) return null;
      return { value: d, confidence: (d.length >= 3 && d.length <= 10) ? 88 : 45, evidence: r.snippet };
    },
  },
  {
    key: 'license_no', label: 'رقم الرخصة', label_en: 'License no.',
    pick(t, raw) {
      const r = grab(t, raw, ['(?:رقم\\s+)?الرخصه', '(?:رقم\\s+)?الترخيص', 'license\\s*(?:no\\.?|number)', 'licence\\s*(?:no\\.?|number)'], '(?:رقم\\s*)?([A-Za-z0-9\\-\\/]{3,24})');
      if (!r) return null;
      const v = toAsciiDigits(r.value).trim();
      if (!v) return null;
      return { value: v, confidence: /\d/.test(v) ? 84 : 45, evidence: r.snippet };
    },
  },
  {
    key: 'waybill_no', label: 'رقم البوليصة', label_en: 'Waybill no.',
    pick(t, raw) {
      const r = grab(t, raw, ['(?:رقم\\s+)?(?:ال)?بوليصة', '(?:رقم\\s+)?(?:ال)?بوليصه', 'waybill\\s*(?:no\\.?|number)?', 'bill\\s+of\\s+lading\\s*(?:no\\.?)?', 'BOL\\s*(?:no\\.?)?'], '([A-Za-z]{0,4}[- ]?\\d{4,12})');
      if (r) {
        const v = String(r.value).trim().toUpperCase();
        if (v) return { value: v, confidence: VERIFIERS.waybill_no(v).ok ? 86 : 45, evidence: r.snippet };
      }
      const re = /\b([A-Z]{2,4}[- ]?\d{4,10})\b/g;
      const m = re.exec(String(raw || '').toUpperCase());
      if (m) return { value: m[1].replace(' ', '-'), confidence: 55, evidence: around(raw, m.index) };
      return null;
    },
  },
  {
    key: 'issue_date', label: 'تاريخ الإصدار', label_en: 'Issue date',
    pick(t, raw) {
      const r = grab(t, raw, ['تاريخ\\s+(?:ال)?اصدار', '(?:ال)?اصدار', 'issue\\s+date', 'date\\s+of\\s+issue', 'issued\\s+on'], '(\\d{1,4}[\\/\\-.]\\d{1,2}[\\/\\-.]\\d{1,4}|\\d{1,2}\\s+[^\\s\\d]{3,12}\\s+\\d{4}|\\d{4}\\s+[^\\s\\d]{3,12}\\s+\\d{1,2})');
      if (!r) return null;
      const p = parseDate(toAsciiDigits(r.value));
      if (!p) return null;
      return { value: p.iso, confidence: p.amb ? 72 : 90, evidence: r.snippet };
    },
  },
  {
    key: 'expiry_date', label: 'تاريخ الانتهاء', label_en: 'Expiry date',
    pick(t, raw) {
      const r = grab(t, raw, ['تاريخ\\s+(?:ال)?انتهاء', '(?:ال)?انتهاء\\s+(?:ال)?صلاحيه', '(?:ال)?انتهاء', 'expiry\\s+date', 'expiration\\s+date', 'valid\\s+until', 'expires?\\s+on'], '(\\d{1,4}[\\/\\-.]\\d{1,2}[\\/\\-.]\\d{1,4}|\\d{1,2}\\s+[^\\s\\d]{3,12}\\s+\\d{4}|\\d{4}\\s+[^\\s\\d]{3,12}\\s+\\d{1,2})');
      if (!r) return null;
      const p = parseDate(toAsciiDigits(r.value));
      if (!p) return null;
      return { value: p.iso, confidence: p.amb ? 72 : 90, evidence: r.snippet };
    },
  },
  {
    key: 'issuer', label: 'الجهة المصدرة', label_en: 'Issuing authority',
    pick(t, raw) {
      const r = grab(t, raw, ['(?:ال)?جهه\\s+(?:ال)?مصدره', 'صادره\\s+من', 'صادر\\s+من', 'issued\\s+by', 'issuing\\s+authority'], '([^\\n]{3,80})');
      if (r && letters(r.value) >= 3) {
        let v = r.value.replace(/[.,;:،؛]+$/g, '').trim();
        const cut = v.search(/(?:total|amount|الإجمالي|المبلغ|\d[\d,.]*\s*(?:EGP|جنيه|USD|\$))/i);
        if (cut > 0) v = v.slice(0, cut).replace(/[.,;:،؛\-]+$/g, '').trim();
        v = v.slice(0, 60).trim();
        return { value: v, confidence: 82, evidence: r.snippet };
      }
      const bodies = [
        ['مصلحه الضرائب المصريه', 'مصلحة الضرائب المصرية'],
        ['الهيئه العامه للاستثمار', 'الهيئة العامة للاستثمار'],
        ['الهيئه العامه للرقابه على الصادرات والواردات', 'الهيئة العامة للرقابة على الصادرات والواردات'],
        ['الهيئه القوميه لتنظيم النقل البري', 'الهيئة القومية لتنظيم النقل البري'],
        ['الغرفه التجاريه', 'الغرفة التجارية'],
        ['وزاره التموين', 'وزارة التموين'],
        ['وزاره الداخليه', 'وزارة الداخلية'],
        ['اداره المرور', 'إدارة المرور'],
      ];
      for (const [pat, nice] of bodies) {
        const i = t.indexOf(pat);
        if (i >= 0) return { value: nice, confidence: 62, evidence: around(raw, i, 30) };
      }
      return null;
    },
  },
  {
    key: 'amount', label: 'المبلغ', label_en: 'Amount',
    pick(t, raw) {
      const out = [];
      let m;
      const reA = new RegExp('(\\d[\\d.,\\s]{0,18})\\s*(' + CUR_AFTER + ')', 'gi');
      while ((m = reA.exec(t))) { const n = cleanNumber(m[1]); if (n) out.push({ n, cur: m[2], at: m.index, snippet: around(raw, m.index) }); }
      const reB = new RegExp('(' + CUR_BEFORE + ')\\s*(\\d[\\d.,\\s]{0,18})', 'gi');
      while ((m = reB.exec(t))) { const n = cleanNumber(m[2]); if (n) out.push({ n, cur: m[1], at: m.index, snippet: around(raw, m.index) }); }
      if (!out.length) return null;
      const best = out.sort((a, b) => b.n.value - a.n.value)[0];
      const cur = CUR_NICE[String(best.cur || '').toLowerCase()] || best.cur || null;
      return { value: String(best.n.value), confidence: 70, evidence: best.snippet, meta: { currency: cur || null } };
    },
  },
];

// ---------- نوع المستند (بيفيد في اقتراح الحقول المناسبة) ----------
// PARTY-DOCS-TYPE (قرار محمد ٢٨ ديسمبر ٢٠٢٦ عبر main): الأنواع اللي الشريط محتاجها من رفع المالك والسواق.
// ملاحظتين على التنفيذ القديم:
//   ١) المدخل بيجي مطبَّع بـfold() (ة→ه · أ→ا · ى→ي)، فأي كلمة مكتوبة بـ«ة» في القايمة عمرها ما طابقت
//      — «رخصة سيارة» كانت ميتة من الأساس. كل الأنماط هنا مطبَّعة.
//   ٢) «بطاقة الرقم القومي» مكانتش في القايمة خالص.
// أي نوع مش واثقين منه بيرجع null — والمستخدم يختار من القايمة، مفيش تخمين.
function detectType(t) {
  // التطبيع جوه الدالة: أي منادي ممكن يبعت نص خام مش مطبَّع، والقايمة مطبَّعة.
  const s0 = fold(String(t == null ? '' : t)).toLowerCase();
  // «ال» التعريف بتكسر الأنماط المكوّنة من كلمتين («السجل التجاري» مش فيه «سجل تجاري»).
  const strip = (x) => x.replace(/(^|[^\p{L}])ال/gu, '$1');
  const s1 = strip(s0);
  // المطابقة في الاتجاهين: النص من غير «ال» والكلمة المفتاحية من غير «ال» كمان
  // («بطاقة رقم قومي» لازم تطابق نمط «الرقم القومي»).
  const hit = (arr) => arr.some((k) => {
    const kk = String(k).toLowerCase(), k1 = strip(kk);
    return s0.includes(kk) || s1.includes(kk) || s0.includes(k1) || s1.includes(k1);
  });
  const RULES = [
    { key: 'national_id', title: 'بطاقة الرقم القومي', any: ['بطاقه الرقم القومي', 'الرقم القومي', 'national id', 'nationalid', 'id card'] },
    { key: 'commercial_register', title: 'سجل تجاري', any: ['سجل تجاري', 'commercial register'] },
    { key: 'tax_card', title: 'بطاقة ضريبية', any: ['بطاقه ضريبيه', 'الرقم الضريبي', 'tax card'] },
    { key: 'driving_license', title: 'رخصة سواق', any: ['رخصه قياده', 'رخصه سواق', 'driving license', 'driving licence'] },
    { key: 'vehicle_license', title: 'رخصة عربية', any: ['رخصه عربيه', 'رخصه سياره', 'رخصه المركبه', 'vehicle license', 'vehicle licence'] },
    { key: 'waybill', title: 'بوليصة', any: ['بوليصه', 'waybill', 'bill of lading'] },
    { key: 'invoice', title: 'فاتورة', any: ['فاتوره', 'invoice'] },
    { key: 'contract', title: 'عقد', any: ['عقد', 'اتفاقيه', 'contract', 'agreement'] },
    { key: 'insurance', title: 'وثيقة تأمين', any: ['تامين', 'insurance'] },
  ];
  const found = RULES.filter((r) => hit(r.any));
  // PARTY-DOCS-TYPE: نوع واحد بس = اقتراح. صفر = مش عارف. **أكتر من نوع = خليط ⇒ null**
  // (نص فيه «رخصة عربية وتأمين» مش حاجة نخمنها — المستخدم يختار).
  if (found.length !== 1) return null;
  return { key: found[0].key, title: found[0].title };
}

// ---------- المدخل الرئيسي ----------
// بيرجّع { ok, doc_type, fields:[{key,label,value,confidence,evidence,meta}], text_len, notes }
// الحقول التي لا نجدها لا ترجع أصلًا — لا تخمين.
function extract(rawText, opts = {}) {
  const raw = String(rawText || '');
  const t = fold(raw);
  const fields = [];
  const notes = [];
  for (const f of FIELDS) {
    let r = null;
    try { r = f.pick(t, raw); } catch { r = null; }
    if (!r || r.value === undefined || r.value === null || r.value === '') continue;
    const vv = verifyField(f.key, r.value);
    fields.push({
      key: f.key, label: f.label, label_en: f.label_en,
      value: String(r.value), confidence: r.confidence || 50,
      evidence: r.evidence || '', meta: r.meta || null,
      verified: !!vv.ok, verify_reason: vv.ok ? null : (vv.reason || null),
    });
  }
  // تعارض منطقي: انتهاء قبل إصدار
  const iss = fields.find((x) => x.key === 'issue_date');
  const exp = fields.find((x) => x.key === 'expiry_date');
  if (iss && exp && exp.value < iss.value) {
    notes.push('تاريخ الانتهاء أقدم من الإصدار — راجعه');
    exp.confidence = Math.min(exp.confidence, 45);
  }
  const docType = detectType(t);
  return {
    ok: fields.length > 0,
    doc_type: docType,
    fields,
    text_len: raw.length,
    notes,
    engine: 'rules-v1',
  };
}

module.exports = { extract, fold, toAsciiDigits, parseDate, cleanNumber, detectType, okDate, FIELDS, verifyField, checkNationalId, VERIFIERS };
