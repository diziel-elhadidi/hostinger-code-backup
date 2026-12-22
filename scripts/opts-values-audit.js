'use strict';
// جرد قوايم الحقول (opts) في ميتا: أي قيمة الكود بيكتبها في حقل ومش موجودة في قايمة الحقل.
//   node scripts/opts-values-audit.js [--out /tmp/opts.json] [--quiet]
// بيخرج بكود ١ لو فيه عدم تطابق مش مسجّل في EXCEPTIONS، وكود ٠ غير كده.
//
// حدود الفحص (مهمة — الفحص بيقول حدوده بدل ما يدّعي الشمول):
//  ١) بيلقط القيم **الحرفية** بس (`key: 'قيمة'` / `key = 'قيمة'`). أي قيمة جاية من متغير أو ثابت أو
//     template string مش متغطية، فممكن يكون فيه عدم تطابق مش ظاهر هنا.
//  ٢) القوايم المسماة بتتحل من تعريفات meta.js (M.FIXED / M.DEFAULT_LISTS) — يعني الافتراضي اللي
//     بيتشحن مع الكود، **مش** إعدادات برود الحقيقية. مدير ممكن يكون زوّد قيم في «قوايم» على السيرفر.
//  ٣) مستثنى: test/ · public/ · scripts/ · patches/ · app-private/ (كود مُصرَّف) · i18n/.
//  ٤) النداء لازم يكون قريب من اسم الجدول (±٥٠٠ حرف) — عشان نقلل خلط الحقول اللي بنفس الاسم
//     (`status` · `type` · `method` · `unit`) بين جداول مختلفة. ده بيقلل الإيجابيات الكاذبة،
//     وفي نفس الوقت ممكن يخفي كتابة حقيقية بعيدة عن اسم الجدول.
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const args = process.argv.slice(2);
const outPath = (() => { const i = args.indexOf('--out'); return i >= 0 ? args[i + 1] : '/tmp/opts-values-audit.json'; })();
const quiet = args.includes('--quiet');

// استثناءات معروفة: كل واحدة لازم تكون مكتوبة بالاسم والسبب، وأي حاجة جديدة برّاها = فشل.
// شكل السجل: { entity, key, file, value, reason }
const EXCEPTIONS = [
  { entity: 'operations', key: 'status', file: 'pflow.js', value: 'مرفوضة من المورد',
    reason: 'رفض المورد للنقلة بيكتب حالة مش في قايمة operations.status — محتاج قرار: تتضاف للقايمة ولا تتحول لحالة موجودة (ملغاة) والسبب في حقل السبب' },
  { entity: 'tasks', key: 'status', file: 'aiclose.js', value: 'منفذ',
    reason: 'db.js:703 بيحوّل «منفذ» → «مكتملة» على D.insert/D.update بس؛ السطر ده SQL خام فبيعدّي التحويل وينزل «منفذ»' },
  { entity: 'tasks', key: 'review_state', file: 'closeguard.js', value: 'مفتوح — مقفول من غير دليل',
    reason: 'مراجعة المهمة بتتكتب بقيمة مش في قايمتها (لم تُراجع · اتمراجعت)' },
  { entity: 'tasks', key: 'review_state', file: 'taskreview.js', value: 'متراجعتش',
    reason: 'backfill بيكتب «متراجعتش» بدل القيمة القانونية «لم تُراجع»' },
];

const M = require(path.join(ROOT, 'meta'));

const fields = [];
for (const [ent, def] of Object.entries(M.entities || {})) {
  for (const f of (def.fields || [])) {
    if (!f || !f.k || f.opts == null) continue;
    let opts = null;
    if (Array.isArray(f.opts)) opts = f.opts.slice();
    else if (typeof f.opts === 'string') opts = (M.FIXED || {})[f.opts] || (M.DEFAULT_LISTS || {})[f.opts] || null;
    if (!opts || !opts.length) continue;
    fields.push({ entity: ent, key: f.k, label: f.l, opts, named: typeof f.opts === 'string' ? f.opts : null });
  }
}

const files = [];
(function walk(d) {
  for (const n of fs.readdirSync(d)) {
    if (['node_modules', '.git', 'test', 'public', 'i18n', 'app-private', 'patches', 'scripts'].includes(n)) continue;
    const p = path.join(d, n);
    const st = fs.statSync(p);
    if (st.isDirectory()) walk(p);
    else if (/\.(js|cjs|mjs)$/.test(n)) files.push(p);
  }
})(ROOT);
const src = files.map((p) => ({ p, t: fs.readFileSync(p, 'utf8') }));

const mismatches = [];
for (const f of fields) {
  const k = f.key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp('(?:^|[^\\w.])' + k + "\\s*[:=]\\s*(?:'([^'\\n]{1,80})'|\"([^\"\\n]{1,80})\")", 'g');
  for (const { p, t } of src) {
    let m;
    while ((m = re.exec(t))) {
      const v = m[1] != null ? m[1] : m[2];
      if (!v || f.opts.includes(v)) continue;
      // قيم ASCII على حقل قايمته عربية = غالبًا مفتاح تقني مش قيمة الحقل (req.method · status:'closed' لجدول تاني)
      const arabicOpts = f.opts.some((o) => /[\u0600-\u06FF]/.test(o));
      if (arabicOpts && !/[\u0600-\u06FF]/.test(v)) continue;
      // لازم اسم الجدول يكون في نفس الجملة (من آخر ; أو سطر جديد) — نافذة عريضة بتمزج جمل متجاورة
      const stStart = Math.max(t.lastIndexOf(';', m.index), t.lastIndexOf('\n', m.index)) + 1;
      const stEnd = (() => { const e = t.indexOf(';', m.index); return e < 0 ? Math.min(t.length, m.index + 400) : e + 1; })();
      const stmt = t.slice(stStart, stEnd);
      const ent = f.entity.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const near = new RegExp("(?:insert|update|upsert|insertOrReplace|prepare)\\(\\s*['\"]" + ent + "['\"]").test(stmt)
        || new RegExp("(?:UPDATE|INSERT\\s+INTO|REPLACE\\s+INTO)\\s+[\\\"']?" + ent + "\\b", 'i').test(stmt);
      if (!near) continue;
      mismatches.push({ entity: f.entity, key: f.key, file: path.relative(ROOT, p), line: t.slice(0, m.index).split('\n').length, value: v, opts: f.opts.slice(0, 12) });
    }
  }
}

const known = (x) => EXCEPTIONS.some((e) => e.entity === x.entity && e.key === x.key && e.file === x.file && e.value === x.value);
const unknown = mismatches.filter((x) => !known(x));
const stale = EXCEPTIONS.filter((e) => !mismatches.some((x) => x.entity === e.entity && x.key === e.key && x.file === e.file && x.value === e.value));

const report = {
  fields_with_opts: fields.length,
  fields_named_lists: fields.filter((f) => f.named).length,
  fields_inline_lists: fields.filter((f) => !f.named).length,
  mismatches: mismatches.length,
  known_exceptions: EXCEPTIONS.length,
  unknown,
  stale_exceptions: stale,
};
fs.writeFileSync(outPath, JSON.stringify(report, null, 1));

if (!quiet) {
  console.log('حقول بقايمة: ' + report.fields_with_opts + ' (' + report.fields_inline_lists + ' مكتوبة بإيد · ' + report.fields_named_lists + ' قايمة مسماة)');
  for (const x of unknown) console.log('✗ ' + x.entity + '.' + x.key + ' = «' + x.value + '» — ' + x.file + ':' + x.line + ' | القايمة: ' + x.opts.join(' · '));
  for (const e of stale) console.log('• استثناء مش متكرر (اتشال؟): ' + e.entity + '.' + e.key + ' — ' + e.file + ' = «' + e.value + '»');
  console.log((unknown.length ? '✗ ' : '✓ ') + 'عدم تطابق جديد: ' + unknown.length + ' · معروف: ' + (mismatches.length - unknown.length));
}
process.exit(unknown.length ? 1 : 0);
