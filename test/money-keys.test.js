'use strict';
// ============================================================================
// money-keys.test.js — حارس المفاتيح المالية.
//   المفتاح الغلط = نفس الرقم بلبس تاني. الحارس بيمسك حاجتين:
//     ١) مفتاح مالي بيتقرأ بره بيته (مش من moneyrule/settings الرسمي).
//     ٢) نفس القيمة بتتقرأ بمفتاحين مختلفين (أسماء بديلة).
//
//   node test/money-keys.test.js
//   node test/money-keys.test.js --update-baseline
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const CFG = require('./money-keys.config');
const ROOT = path.join(__dirname, '..');
const ESCAPE = 'MONEY-KEY:';

// settings.<key> · S.<key> · getSettings().<key> · ['<key>'] · "key":
const RE = /\.\s*([a-z][a-z0-9_]{2,40})\b|\[\s*['"]([a-z][a-z0-9_]{2,40})['"]\s*\]/g;

function scanFile(rel) {
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) return [];
  const out = [];
  fs.readFileSync(abs, 'utf8').split('\n').forEach((line, i) => {
    if (line.includes(ESCAPE)) return;
    const t = line.trim();
    if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return;
    let m;
    RE.lastIndex = 0;
    while ((m = RE.exec(line)) !== null) {
      const key = m[1] || m[2];
      if (!CFG.financialKey.test(key)) continue;
      out.push({ file: rel, line: i + 1, key, text: t.slice(0, 90) });
    }
  });
  return out;
}

function violations() {
  const all = [];
  for (const rel of CFG.scan) all.push(...scanFile(rel));

  const out = [];
  // ١) مفتاح مالي بره بيته
  for (const v of all) {
    if (CFG.homes.includes(v.file)) continue;
    out.push(v.file + ':' + v.line + '  [' + v.key + ']  مفتاح مالي بره بيته — اقراه من moneyrule/settings الرسمي  | ' + v.text);
  }
  // ٢) نفس القيمة بمفتاحين
  for (const group of CFG.aliases) {
    const used = new Map();
    for (const v of all) if (group.includes(v.key) && !used.has(v.key)) used.set(v.key, v);
    if (used.size > 1) {
      const keys = [...used.keys()];
      for (const k of keys.slice(1)) {
        const v = used.get(k);
        out.push(v.file + ':' + v.line + '  [' + k + ']  نفس القيمة بمفتاح تاني (' + keys[0] + ')  | ' + v.text);
      }
    }
  }
  return [...new Set(out)];
}

const basePath = path.join(__dirname, 'money-keys-baseline.txt');
const found = violations();

if (process.argv.includes('--update-baseline')) {
  fs.writeFileSync(basePath, found.join('\n') + (found.length ? '\n' : ''));
  console.log('كتبت خط الأساس: ' + found.length + ' مخالفة.');
  process.exit(0);
}
if (!fs.existsSync(basePath)) {
  console.log('مفيش خط أساس بعد — تقرير فقط، مش فشل.');
  console.log(found.length ? found.join('\n') : 'مفيش مفاتيح مالية بره بيوتها.');
  console.log('\nلتشغيل الحارس: node test/money-keys.test.js --update-baseline');
  process.exit(0);
}
// ١ يناير ٢٠٢٧: المقارنة بخط الأساس بتتجاهل رقم السطر — كل إضافة سطر فوق مفتاح كانت بتخلي كل
//   السطور اللي بعده «مخالفة جديدة» وهي هي نفسها. الحارس بيقيس المخالفة نفسها (ملف + مفتاح + الكود)،
//   مش مكانها في الملف. رقم السطر بيفضل في خط الأساس للقراءة بس.
const normEntry = (x) => String(x).replace(/^([a-z0-9_]+\.js):\d+/, '$1');
const known = new Set(fs.readFileSync(basePath, 'utf8').split('\n').filter(Boolean).map(normEntry));
const fresh = found.filter((v) => !known.has(normEntry(v)));
if (fresh.length) {
  console.error('مفاتيح مالية مخالفة — ' + fresh.length + ' جديدة:');
  for (const v of fresh) console.error('  ' + v);
  console.error('\nالقايمة المسموحة: test/money-keys.config.js');
  process.exit(1);
}
console.log('تمام — مفيش مفاتيح مالية جديدة بره بيوتها (' + known.size + ' معروفة).');
