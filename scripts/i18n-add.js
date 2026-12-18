'use strict';
/**
 * scripts/i18n-add.js — إضافة نص للقاموس المرجعي الواحد بمفتاح جديد.
 *
 *   node scripts/i18n-add.js --src error --ar "الرسالة العربية" --en "English text"
 *   node scripts/i18n-add.js --src ui --file /tmp/batch.json      // [{"ar":"…","en":"…"}, …]
 *
 * بعد الإضافة بيتبني public/i18n-en.js تلقائيًا. المفتاح الجديد بيتطبع عشان
 * تستخدمه في الكود: T.t('ui.6030', 'en').
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const CAT_PATH = path.join(ROOT, 'i18n', 'catalog.json');

function arg(name) {
  const i = process.argv.indexOf('--' + name);
  return i > -1 ? process.argv[i + 1] : null;
}

const src = arg('src') || 'ui';
if (!['ui', 'error'].includes(src)) {
  console.error('--src لازم يكون ui أو error');
  process.exit(2);
}

const items = [];
const file = arg('file');
if (file) {
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const it of raw) items.push(it);
} else {
  const ar = arg('ar');
  const en = arg('en');
  if (!ar || !en) { console.error('لازم --ar و--en، أو --file'); process.exit(2); }
  items.push({ ar, en });
}

const cat = JSON.parse(fs.readFileSync(CAT_PATH, 'utf8'));
cat.meta = cat.meta || { version: 1, next: {} };
cat.meta.next = Object.assign({ err: 1, ui: 1, enum: 1 }, cat.meta.next);
const byAr = new Map();
for (const [id, e] of Object.entries(cat.entries)) if (e && e.ar && e.src !== 'enum') byAr.set(e.ar, id);

const added = [];
for (const it of items) {
  const ar = String(it.ar || '').trim();
  const en = String(it.en == null ? '' : it.en);
  if (!ar || !en.trim()) { console.error('متخطي (ناقص): ' + ar.slice(0, 40)); continue; }
  if (byAr.has(ar)) {
    const id = byAr.get(ar);
    if (!cat.entries[id].en) cat.entries[id].en = en;
    added.push({ id, ar, reused: true });
    continue;
  }
  const family = src === 'error' ? 'err' : 'ui';
  const id = family + '.' + String(cat.meta.next[family]++).padStart(4, '0');
  cat.entries[id] = { ar, en, src };
  byAr.set(ar, id);
  added.push({ id, ar, reused: false });
}

fs.writeFileSync(CAT_PATH, JSON.stringify(cat, null, 1) + '\n');
execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'i18n-build.js')], { stdio: 'inherit' });
console.log(JSON.stringify({ added: added.length, keys: added.slice(0, 10) }, null, 1));
