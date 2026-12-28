'use strict';
// TERMS-S2-COMMISSION-AGENT — قرار محمد ٢٧/١٢ (272589158): الشروط ماتقولش «وكيل بالعمولة» — ديزل وسيط.
// التيست بيقرا نصوص العقود الفعلية اللي بتتطبع للعميل (docs/contracts) وبيقيس الصفة المكتوبة فيها.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const BAD = 'وكيل بالعمولة';
const GOOD = 'وسيط';
const FILES = ['docs/contracts/AGR-C-v4.md', 'docs/contracts/AGR-P-v1.md', 'docs/contracts/AGR-S-v3.md'];
let ok = 0, bad = 0;
const t = (name, cond, note) => { if (cond) { ok++; console.log('✓ ' + name); } else { bad++; console.log('✗ ' + name + (note ? ' :: ' + note : '')); } };
const read = (f) => { try { return fs.readFileSync(path.join(ROOT, f), 'utf8'); } catch (e) { return null; } };
for (const f of FILES) {
  const txt = read(f);
  if (txt == null) { t('TERMS-S2-COMMISSION-AGENT · ' + path.basename(f) + ' موجود', false, 'الملف مش موجود'); continue; }
  const hit = txt.split('\n').map((l, i) => [i + 1, l]).filter(([, l]) => l.includes(BAD));
  t('TERMS-S2-COMMISSION-AGENT · ' + path.basename(f) + ' مابيقولش «' + BAD + '»', hit.length === 0, hit.length ? 'سطر ' + hit[0][0] + ': ' + hit[0][1].slice(0, 120) : '');
}
const c = read('docs/contracts/AGR-C-v4.md') || '';
t('TERMS-S2-COMMISSION-AGENT · عقد العميل بيوصف ديزل «' + GOOD + '»', c.includes(GOOD), 'الكلمة مش موجودة في AGR-C');
console.log('\nالنتيجة: نجح ' + ok + ' · فشل ' + bad);
process.exit(bad ? 1 : 0);
