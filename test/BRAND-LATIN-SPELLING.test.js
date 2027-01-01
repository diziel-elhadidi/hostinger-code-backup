'use strict';
// ============================================================================
// test/BRAND-LATIN-SPELLING.test.js — ١ يناير ٢٠٢٧
//   الاسم اللاتيني المعتمد للبراند «Diziel» (الدومين diziel.com · بروفايل جوجل «Diziel - ديزل» ·
//   الكيت ستور · <title>) — مش «Diesel». والعربي «ديزل» هو نفسه اسم الوقود «السولار» في الإنجليزي.
//   الفرق مش في النص الإنجليزي — الفرق في **المفتاح العربي**:
//     مفتاحه فيه «ديزل»  ⇒ براند ⇒ لازم Diziel
//     مفتاحه فيه «سولار» ⇒ وقود  ⇒ لازم يفضل Diesel
//   التشغيل: node test/BRAND-LATIN-SPELLING.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 400) : ''))); };
const ROOT = path.join(__dirname, '..');
const cat = JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n', 'catalog.json'), 'utf8'));
const built = fs.readFileSync(path.join(ROOT, 'public', 'i18n-en.js'), 'utf8');
const E = Object.entries(cat.entries);

// ١) براند مكتوب Diesel ⇒ أحمر
const brandWrong = E.filter(([, e]) => /ديزل/.test(String(e.ar || '')) && /Diesel/.test(String(e.en || ''))).map(([id, e]) => id + ': ' + e.ar);
t('١) مفيش براند (مفتاحه «ديزل») مكتوب Diesel', brandWrong.length === 0, brandWrong);

// ٢) وقود اتغيّر لـDiziel ⇒ أحمر
const fuelWrong = E.filter(([, e]) => /سولار/.test(String(e.ar || '')) && /Diziel/.test(String(e.en || ''))).map(([id, e]) => id + ': ' + e.ar);
t('٢) مفيش وقود (مفتاحه «سولار») اتغيّر لـDiziel', fuelWrong.length === 0, fuelWrong);

// ٣) الوقود لسه Diesel
const fuel = E.filter(([, e]) => /سولار/.test(String(e.ar || '')) && /Diesel/.test(String(e.en || '')));
t('٣) الوقود لسه Diesel (مفيش تغيير)', fuel.length >= 7, fuel.length);

// ٤) البراند اتغيّر فعلًا في القاموس
const brand = E.filter(([, e]) => /ديزل/.test(String(e.ar || '')) && /Diziel/.test(String(e.en || '')));
t('٤) البراند بقى Diziel في الكتالوج', brand.length >= 70, brand.length);

// ٥) الملف المبني متزامن ومفيهوش Diesel للبراند
t('٥) i18n-en.js متزامن مع الكتالوج', (() => {
  const m = built.match(/"ديزل"\s*:\s*"([^"]*)"/g) || [];
  return m.length > 0 && m.every((x) => !/Diesel/.test(x));
})(), (built.match(/"ديزل"\s*:\s*"[^"]*Diesel[^"]*"/g) || []).slice(0, 3));
t('٦) الوقود في الملف المبني لسه Diesel', /"السولار"\s*:\s*"Diesel"/.test(built));

console.log('\nBRAND-LATIN-SPELLING: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
