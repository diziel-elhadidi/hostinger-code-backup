'use strict';
// ============================================================================
// test/I18N-AR-EQUALS-EN.test.js — ١ يناير ٢٠٢٧
//   قاعدة: `tr()` اللي بيرجّع نفس العربي في اللغتين أسوأ من مفيش tr() — بيوهم إنه مترجم.
//   الحارس: أي مدخل في الكتالوج عربيته = إنجليزيته **وفيه حروف عربية** = مفتاح مزيّف.
//   المستثنى: أسماء علم/صيغ بلا حروف عربية (PDF · Excel · « • {d}» · «{v1}%»).
//   التشغيل: node test/I18N-AR-EQUALS-EN.test.js
// ============================================================================
const fs = require('fs'), path = require('path');
const cat = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'i18n', 'catalog.json'), 'utf8'));
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x ? ' — ' + String(x).slice(0, 300) : ''))); };
const AR = /[\u0600-\u06FF]/;

const entries = Object.entries(cat.entries || {});
t('١) الكتالوج فيه مدخلات', entries.length > 1000, String(entries.length));

const fake = entries.filter(([k, v]) => v && v.ar != null && v.en != null
  && String(v.ar).trim() === String(v.en).trim() && AR.test(String(v.ar)));
t('٢) مفيش مفتاح عربيته = إنجليزيته وفيه حروف عربية', fake.length === 0, fake.slice(0, 8).map(([k, v]) => k + ': ' + String(v.ar).slice(0, 30)).join(' | '));

const empty = entries.filter(([k, v]) => v && v.ar != null && AR.test(String(v.ar)) && !String(v.en || '').trim());
t('٣) مفيش مفتاح عربي بلا إنجليزي', empty.length === 0, empty.slice(0, 5).map(([k]) => k).join(' · '));

console.log('\nI18N-AR-EQUALS-EN: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
