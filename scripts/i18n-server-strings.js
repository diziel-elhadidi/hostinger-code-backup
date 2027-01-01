'use strict';
/**
 * I18N-SERVER-STRINGS — حارس نصوص السيرفر الظاهرة.
 *
 * المشكلة: `compute.js` و`meta.js` بيبعتوا نصوص **ظاهرة** للشاشة (حالة فحص العربية،
 * نوع الجسم، اسم الرخصة الناقصة…) من غير ما تعدّي على قاموس الترجمة. فشاشة عربية
 * تطلع مظبوطة، ونفسها بالإنجليزي تطلع فيها كلمة عربي خام.
 *   (مثال حقيقي: «ناقص المالك» دخلت `compute.js:274` ومكانش لها ترجمة.)
 *
 * الحارس: بيقرا النصوص العربية في الملفين، ويقارن بقايمة أساس. أي نص عربي جديد
 * مالوش مدخل في القاموس = فشل.
 *   node scripts/i18n-server-strings.js                  # فحص (يفشل على الجديد)
 *   node scripts/i18n-server-strings.js --list           # كل اللي في الملفين
 *   node scripts/i18n-server-strings.js --update-baseline
 *   I18N_SERVER_GUARD=report node …                      # يطبع العدد وميفشلش (للنشر بس)
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const FILES = ['compute.js', 'meta.js'];
const BASE_PATH = path.join(ROOT, 'i18n', 'server-strings-baseline.json');
const AR = /[\u0600-\u06FF]{2}/;
const REPORT_ONLY = process.env.I18N_SERVER_GUARD === 'report';

// قاموس الترجمة اللي الصفحة بتقراه فعلاً
function enMap() {
  const src = fs.readFileSync(path.join(ROOT, 'public', 'i18n-en.js'), 'utf8');
  const win = {};
  // eslint-disable-next-line no-new-func
  new Function('window', src)(win);
  return (win && win.I18N_EN) || {};
}

// نشيل الكومنتات عشان ما نمسكش شرح ولا TODO
function stripComments(s) {
  return s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1 ');
}

// كل نص عربي حرفي في الملف: {file, line, text}
function scanText(file, raw) {
  const out = [];
  {
    const code = stripComments(raw);
    const re = /'([^'\\\n]*(?:\\.[^'\\\n]*)*)'|"([^"\\\n]*(?:\\.[^"\\\n]*)*)"|`([^`\\]*(?:\\.[^`\\]*)*)`/g;
    let m;
    while ((m = re.exec(code))) {
      const text = String(m[1] || m[2] || m[3] || '').replace(/\\'/g, "'").replace(/\\"/g, '"');
      if (!AR.test(text)) continue;
      const line = code.slice(0, m.index).split('\n').length;
      out.push({ file, line, text });
    }
  }
  return out;
}

function scan() {
  const out = [];
  for (const f of FILES) {
    const full = path.join(ROOT, f);
    if (!fs.existsSync(full)) continue;
    out.push(...scanText(f, fs.readFileSync(full, 'utf8')));
  }
  return out;
}

const keyOf = (h) => h.file + '|' + h.text;

function check() {
  const EN = enMap();
  const seen = new Map();
  for (const h of scan()) { const k = keyOf(h); if (!seen.has(k)) seen.set(k, h); }
  let base = [];
  try { base = JSON.parse(fs.readFileSync(BASE_PATH, 'utf8')).items || []; } catch (e) { base = []; }
  const known = new Set(base);
  const fresh = [];
  for (const [k, h] of seen) {
    if (known.has(k)) continue;               // معروف في القايمة (حتى لو لسه بلا ترجمة)
    if (Object.prototype.hasOwnProperty.call(EN, h.text)) continue;   // له ترجمة: تمام
    fresh.push(h);
  }
  return { ok: fresh.length === 0 || REPORT_ONLY, fresh, total: seen.size, baselined: base.length, report_only: REPORT_ONLY };
}

function main() {
  const args = process.argv.slice(2);
  const hits = scan();
  const seen = new Map();
  for (const h of hits) { const k = keyOf(h); if (!seen.has(k)) seen.set(k, h); }
  if (args.includes('--list')) {
    const EN = enMap();
    for (const [k, h] of seen) console.log(h.file + ':' + h.line + '\t' + (Object.prototype.hasOwnProperty.call(EN, h.text) ? 'مترجم' : 'بلا ترجمة') + '\t' + h.text.slice(0, 120));
    console.log('الإجمالي: ' + seen.size);
    return;
  }
  if (args.includes('--update-baseline')) {
    fs.writeFileSync(BASE_PATH, JSON.stringify({ note: 'قايمة أساس نصوص compute.js/meta.js العربية اللي كانت موجودة قبل الحارس — بتصغر مع كل ترجمة، وممنوع تكبر.', items: [...seen.keys()].sort() }, null, 1) + '\n');
    console.log('كتبت القايمة: ' + seen.size);
    return;
  }
  const r = check();
  if (r.fresh.length && REPORT_ONLY) { console.log(JSON.stringify({ ok: true, mode: 'report', total: r.total, baselined: r.baselined, fresh: r.fresh.length })); return; }
  if (r.fresh.length) {
    console.error('نصوص عربية جديدة في compute.js/meta.js ومالهاش ترجمة في القاموس: ' + r.fresh.length);
    for (const h of r.fresh.slice(0, 20)) console.error('  ' + h.file + ':' + h.line + '  ' + h.text.slice(0, 110));
    process.exit(1);
  }
  console.log(JSON.stringify({ ok: true, total: r.total, baselined: r.baselined, fresh: 0 }));
}

if (require.main === module) main();

module.exports = { scan, scanText, stripComments, keyOf, check, main };
