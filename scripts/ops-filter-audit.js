'use strict';
// scripts/ops-filter-audit.js — بيحصي كل قراءة من operations من غير فلتر «ملغاة».
// الاستخدام: node scripts/ops-filter-audit.js [--json]
// CANCELLED-TRIP-NOT-FILTERED: الأساس بيقيس الحجم، والتيست بيمنع زيادة جديدة.
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const SKIP = new Set(['node_modules', 'test', 'public', '.git', 'scripts']);
function files(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) files(p, out);
    else if (e.name.endsWith('.js')) out.push(p);
  }
  return out;
}
// استثناءات مقصودة — كل واحد بسبب مكتوب. مش عيوب، ومش مطلوب فلترتها.
// (قرار main 2026-12-25: الـ١٤ قراءة سجل واحد + عدّادات وجود البيانات + الهجرات)
const EXCEPTIONS = [
  { re: /WHERE\s+(o\.)?code\s*=\s*\?/i, why: 'قراءة نقلة واحدة بالكود — عرض/تعديل/تسوية نقلة ملغاة عملية مشروعة' },
  { file: 'ops/prodguard.js', re: /COUNT\(\*\)/i, why: 'عدّاد وجود بيانات لبرود — لو اتفلتر الحارس يفتكر القاعدة فاضية' },
  { file: 'server.js', re: /COUNT\(\*\) n FROM operations"\)\.get\(\)\.n === 0/, why: 'فحص «القاعدة فاضية» — مش رقم شغل' },
  { file: 'server.js', re: /COUNT\(\*\) c FROM operations WHERE supplier_snap=\?/, why: 'حارس حذف طرف — نقلة ملغاة لسه بتمنع الحذف' },
  { file: 'db.js', re: /flag\('legacy_accounts_done'\)|legacy_accounts_done/, why: 'هجرة بيانات قديمة لمرة واحدة — مش رقم معروض' },
  { file: 'db.js', re: /vat_confirm_done|o\.c_vat, o\.c_rate cr/, why: 'هجرة تأكيد الضريبة لمرة واحدة — مش رقم معروض' },
  { file: 'ops/rates-rollout-1225.js', re: /./, why: 'سكربت ترحيل/تشغيل (ops/) — كل قراءاته لتحديد نطاق التنفيذ مش رقم معروض؛ النقلة الملغاة صف موجود في الجدول ولازم يتحسب في النطاق، وفلترته هتبوّظ الترحيل' }
];
function excepted(file, text) {
  return EXCEPTIONS.some((e) => (!e.file || e.file === file) && e.re.test(text));
}
function scan() {
  const hits = [];
  for (const f of files(ROOT, [])) {
    const lines = fs.readFileSync(f, 'utf8').split('\n');
    lines.forEach((l, i) => {
      if (!/FROM\s+operations\b/i.test(l)) return;
      // الشرط ممكن يكون في نفس السطر أو السطر اللي بعده (استعلامات متعددة الأسطر)
      const ctx = lines.slice(i, i + 4).join(' ');
      if (/ملغاة/.test(ctx) || /opsfilter/.test(ctx) || /COALESCE\(\s*\w*\.?status/.test(ctx)) return;
      if (excepted(path.relative(ROOT, f), ctx)) return;
      hits.push({ file: path.relative(ROOT, f), line: i + 1, text: l.trim().slice(0, 120) });
    });
  }
  return hits;
}
if (require.main === module) {
  const hits = scan();
  if (process.argv.includes('--json')) console.log(JSON.stringify(hits, null, 0));
  else { console.log('قراءات من operations من غير فلتر ملغاة: ' + hits.length); for (const h of hits.slice(0, 20)) console.log('  ' + h.file + ':' + h.line); }
}
module.exports = { scan };
