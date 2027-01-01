'use strict';
// DOC-COVER — كل خانة مطلوبة لازم يكون ليها نوع معروض واحد على الأقل بيغطيها.
// التيست بيقرا الخانات من docscore.js بالتنفيذ (require) مش بـregex،
// وأي شكل مش معروف أو قايمة معروضة فشل استخراجها ⇒ التيست يسقط، مش يتجاهل.
const fs = require('fs'), path = require('path');
const MISSING = [];
const R = (f) => { try { return fs.readFileSync(path.join(__dirname, '..', f), 'utf8'); } catch (e) { MISSING.push(f); return ''; } };
const AK = require('../attachkinds');
const CK = (x) => AK.canonKind(x, null) || String(x || '');
const problems = [], slots = [];

// ---------- ١) الخانات المطلوبة: من الكائن الحقيقي ----------
const DS = require('../docscore');
const req = DS && DS.DEFAULTS && DS.DEFAULTS.requirements;
if (!req || typeof req !== 'object') { console.error('FAIL: docscore.DEFAULTS.requirements مش موجود — الشكل اتغير'); process.exit(1); }
for (const [key, val] of Object.entries(req)) {
  if (!Array.isArray(val)) { problems.push(key + ': شكل غير معروف (' + typeof val + ')'); continue; }
  if (!val.length) { problems.push(key + ': قايمة فاضية'); continue; }
  if (typeof val[0] === 'string') { slots.push({ slot: key, kinds: val.filter((x) => typeof x === 'string') }); continue; }
  for (const item of val) {
    if (!item || typeof item !== 'object') { problems.push(key + ': عنصر مش object'); continue; }
    const any = Array.isArray(item.any) ? item.any : null;
    const kinds = any ? any.filter((s) => s && typeof s.kind === 'string').map((s) => s.kind) : [];
    const hasField = any ? any.some((s) => s && typeof s.field === 'string') : false;
    const id = item.k || item.ar || JSON.stringify(item).slice(0, 40);
    if (!kinds.length && !hasField) problems.push(key + '.' + id + ': مالهاش أنواع ولا حقول بديلة');
    if (kinds.length) slots.push({ slot: key + '.' + id, kinds });
  }
}
if (!slots.length) problems.push('مفيش أي خانة اتقريت من docscore');

// ---------- ٢) الأنواع المعروضة: كل مصدر لازم يتقرا فعلًا ----------
function quoted(s) { return (s.match(/'([^']*)'/g) || []).map((x) => x.slice(1, -1)); }
function arrayAfter(src, head) {
  const i = src.indexOf(head); if (i < 0) return [];
  const j = src.indexOf('[', i), k = src.indexOf(']', j);
  return j < 0 || k < 0 ? [] : quoted(src.slice(j, k + 1));
}
function allConsts(src) {
  const out = [];
  for (const m of src.matchAll(/const\s+[A-Z_]+\s*=\s*(\[[^\]]*\]|'[^']*')\s*;/g)) out.push(...quoted(m[1]));
  return out;
}
const SRC = [
  ['trucklicence.FILE_KINDS', arrayAfter(R('trucklicence.js'), 'const FILE_KINDS ='), 5],
  ['uploads.driver', arrayAfter(R('uploads.js'), 'const driver ='), 2],
  ['uploads.trip', arrayAfter(R('uploads.js'), 'const trip ='), 3],
  ['docreq.ALL', allConsts(R('docreq.js')), 10],
  ['meta.attach_kinds', arrayAfter(R('meta.js'), 'attach_kinds: ['), 20]
];
const offered = [];
for (const [name, list, min] of SRC) {
  if (list.length < min) { problems.push(name + ': اتقرأ ' + list.length + ' نوع — أقل من المتوقع (' + min + ') ⇒ الاستخراج اتكسر'); continue; }
  offered.push(...list);
}
const uniq = [...new Set(offered)];

// ---------- ٣) التغطية ----------
const missing = [];
for (const s of slots) if (!uniq.some((o) => s.kinds.some((a) => CK(a) === CK(o)))) missing.push(s.slot + ' (' + s.kinds.join(' / ') + ')');

console.log('خانات مطلوبة:', slots.length, '| أنواع معروضة:', uniq.length, '| من غير غطاء:', missing.length, '| مشاكل قراءة:', problems.length);
missing.forEach((x) => console.log('  من غير غطاء:', x));
problems.forEach((x) => console.log('  مشكلة:', x));
MISSING.forEach((f) => problems.push('ملف مش موجود: ' + f));
if (missing.length || problems.length) { console.error('DOC-COVER FAIL'); process.exit(1); }
console.log('DOC-COVER PASS');
