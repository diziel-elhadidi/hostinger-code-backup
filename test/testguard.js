'use strict';
// ============================================================================
// TEST-GUARD — حارس ساكن لفلتر is_test (قرار محمد ١١ ديسمبر ٢٠٢٦)
//   node test/testguard.js            → يفشل لو فيه استعلام جديد على جدول فيه is_test
//                                       من غير D.noTest(...) أو تعليق // TEST-FILTER:
//   node test/testguard.js --update   → يكتب/يحدّث test/test-allowlist.txt بالحالة الحالية
//   node test/testguard.js --list     → بيطبع المتبقي (PENDING) مجموعة بالجدول
//
//   سبب هذا الحارس: القاعدة نفسها في scope.js، لكن استعلامات SQL المباشرة لا تمر عليها.
//   أي استعلام جديد على جداول التيست لازم ياخد قرار صريح، وإلا الاختبار بيفشل.
// ============================================================================
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const ROOT = path.join(__dirname, '..');
const TABLES = ['operations', 'trucks', 'bols', 'ledger', 'offers', 'drivers', 'parties', 'signups', 'custody', 'places', 'campaigns', 'content_items', 'expenses', 'interactions', 'rent_bills'];
const SKIP_DIR = new Set(['node_modules', '.git', 'test', 'data', 'backups']);
const RE = new RegExp('\\bfrom\\s+(' + TABLES.join('|') + ')\\b', 'i');

function files(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIR.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) files(p, out);
    else if (/\.js$/.test(e.name)) out.push(p);
  }
  return out;
}
const key = (rel, frag) => rel + '|' + crypto.createHash('sha1').update(String(frag).replace(/\s+/g, ' ').trim()).digest('hex').slice(0, 12);

const hits = [];
for (const abs of files(ROOT, [])) {
  const rel = path.relative(ROOT, abs).replace(/\\/g, '/');
  if (rel === 'secrets.js') continue;
  const raw = fs.readFileSync(abs, 'utf8'); const lines = raw.split('\n');
  const fileAll = /TEST-FILTER-ALL:/.test(lines.slice(0, 40).join('\n'));   // سبب على مستوى الملف (ترحيل/سكريبت/تشخيص)
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(RE);
    if (!m) continue;
    const win = lines.slice(Math.max(0, i - 6), Math.min(lines.length, i + 7)).join('\n');
    const handled = fileAll || /noTest\(/.test(win) || /TEST-FILTER:/.test(win);
    hits.push({ rel, line: i + 1, table: m[1].toLowerCase(), handled, k: key(rel, lines[i]), text: lines[i].trim().slice(0, 90) });
  }
}



// 2026-12-18 (أمر main): خط أساس زي بوابة قيم المنطق — الحارس بيفشل على استعلام جديد
// مش في الأساس، أو على واحد من الأساس اختفى. مش بيفشل على الـ٣٣٤ القديمة.
const BASE_FILE = path.join(__dirname, 'testguard-baseline.json');
const unhandled = hits.filter(h => !h.handled);
let baseKeys = [];
try { baseKeys = (JSON.parse(fs.readFileSync(BASE_FILE, 'utf8')).keys) || []; } catch (e) { baseKeys = []; }
const baseSet = new Set(baseKeys);
if (process.argv.includes('--write-baseline')) {
  const keys = unhandled.map(h => h.k).sort();
  fs.writeFileSync(BASE_FILE, JSON.stringify({ note: 'خط أساس استعلامات testguard — الحارس بيفشل على الجديد أو اللي اختفى. حدّثه بأمر مقصود بس.', count: keys.length, keys: keys }, null, 1) + '\n');
  console.log('كتبت خط الأساس: ' + keys.length + ' استعلام → test/testguard-baseline.json');
  process.exit(0);
}
const pending = unhandled.filter(h => baseSet.has(h.k));
const fresh = unhandled.filter(h => !baseSet.has(h.k));
const nowKeys = new Set(unhandled.map(h => h.k));
const gone = [...baseSet].filter(k => !nowKeys.has(k));

if (process.argv.includes('--list')) {
  const by = {};
  for (const h of pending) by[h.table] = (by[h.table] || 0) + 1;
  console.log('متعالج بـnoTest/TEST-FILTER: ' + hits.filter(h => h.handled).length);
  console.log('PENDING (مسجّل ومحتاج قرار): ' + pending.length, JSON.stringify(by));
  console.log('جديد من غير قرار: ' + fresh.length);
  for (const h of fresh) console.log('  NEW ' + h.rel + ':' + h.line + ' [' + h.table + '] ' + h.text);
  process.exit(0);
}

console.log('استعلامات على جداول فيها is_test: ' + hits.length + ' · متعالجة: ' + hits.filter(h => h.handled).length + ' · PENDING: ' + pending.length + ' · جديدة: ' + fresh.length);
if (gone.length) {
  console.log('\nاستعلامات من خط الأساس اختفت (' + gone.length + ') — لو ده مقصود حدّث الأساس بـ--write-baseline:');
  for (const k of gone.slice(0, 40)) console.log('  - ' + k);
}
if (fresh.length) {
  console.log('\nفشل: استعلامات جديدة على جداول فيها is_test من غير قرار (D.noTest أو // TEST-FILTER:):');
  for (const h of fresh) console.log('  ✗ ' + h.rel + ':' + h.line + ' [' + h.table + '] ' + h.text);
  console.log('\nلو كان الاستعلام لا يُفترض أن يُفلتر (كتابة/ترحيل/سكريبت) فاكتب // TEST-FILTER: السبب فوقه.');
}
if (fresh.length || gone.length) process.exit(1);
console.log('تمام: مفيش استعلام جديد بدون قرار، ومفيش حاجة من خط الأساس اختفت.');
