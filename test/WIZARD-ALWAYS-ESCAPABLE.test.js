'use strict';
// ============================================================================
// test/WIZARD-ALWAYS-ESCAPABLE.test.js — ١ يناير ٢٠٢٧
//   DRAFT-WIZARD-NO-VISIBLE-EXIT: المودال مكنش فيه زرار إغلاق، والـEscape بيقع على
//   dialog التأكيد اللي مفيش زرار ظاهر بيوصله، والـoverlay بيغطي القايمة الجانبية.
//   المطلوب: مسار ظاهر للإغلاق (X · Escape · ضغط برّه) + القايمة تفضل شغالة،
//   **من غير** ما نلمس منطق تأكيد ضياع البيانات.
//   التشغيل: node test/WIZARD-ALWAYS-ESCAPABLE.test.js
// ============================================================================
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x ? ' — ' + String(x).slice(0, 200) : ''))); };

const mStart = src.indexOf('function modal(title, body, actions, width, opts)');
const mBody = mStart >= 0 ? src.slice(mStart, mStart + 2600) : '';
const cStart = src.indexOf('function closeModal()');
const cBody = cStart >= 0 ? src.slice(cStart, cStart + 700) : '';

t('١) modal بتقبل خيارات', mStart >= 0);
t('٢) فيه زرار إغلاق ظاهر (dz-modal-x) جوّه المودال', /class: 'dz-modal-x'/.test(mBody) && /_mb\.append\(_x\)/.test(mBody));
t('٣) زرار الإغلاق بينادي closeModal', /onclick: \(\) => closeModal\(\)/.test(mBody));
t('٤) Escape بينادي closeModal', /ev\.key === 'Escape'[\s\S]{0,80}closeModal\(\)/.test(mBody));
t('٥) الضغط على الـoverlay نفسه بيقفل', /onmousedown: \(e\) => \{ if \(e\.target === modalEl\) closeModal\(\); \}/.test(mBody));
t('٦) المعالج بيطلب إن القايمة تفضل شغالة', /modal\('طلب نقل جديد', h\('div', \{\}\), \[\], 720, \{ keepSidebar: true \}\)/.test(src));
t('٧) الـoverlay بيتقصّر عن القايمة', /insetInlineStart = Math\.round\(_r\.width\)/.test(mBody));
t('٨) حماية ضياع البيانات لسه موجودة (تأكيد قبل الإغلاق)', /_modalDirty\(\)/.test(cBody) && /askConfirm\(/.test(cBody));
t('٩) المعالج مابيتجاوزش التأكيد', !/noDirtyGuard: true \}\);\s*\/\/ DRAFT-WIZARD-TRAPS/.test(src) && !/طلب نقل جديد'[\s\S]{0,80}noDirtyGuard: true/.test(src));
t('١٠) زرار الإغلاق مالوش نص إنجليزي ثابت (بيعدّي على المترجم)', /'aria-label': tr\('إغلاق'\)/.test(mBody));

console.log('\nWIZARD-ALWAYS-ESCAPABLE: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
