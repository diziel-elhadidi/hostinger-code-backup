'use strict';
// ============================================================================
// test/DET-DECLARED-NO.test.js — ١ يناير ٢٠٢٧
//   العيب: الشاشة بتقرا «حسبة عطلة التحميل/التفريغ» (det_load_yn · det_unload_yn). لما الاتنين «لا»
//   ماكانش بيتبعت أي حاجة عن العطلة خالص ⇒ السيرفر بيسجّل NULL ⇒ «مختارش» و«قال لأ» نفس الحاجة.
//   السيرفر (عند وكيل البيانات) بقى يقرا b.det_declared = 'لا'. الحارس ده بيثبّت إن الشاشة بتبعتها.
//   التشغيل: node test/DET-DECLARED-NO.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + String(x).slice(0, 200) : ''))); };

// نافذة جسم الإرسال: من سطر بند العطلة لحد نهايته
const i = src.indexOf("const dl = mv('det_load_yn', w.det_load_yn) === 'نعم'");
t('١) سطر قراءة الحقلين موجود', i > 0);
const block = i > 0 ? src.slice(i, i + 900) : '';

t('٢) الحقلين بيتقروا من الشاشة الحية (mv/domV) مش من متغيّر مقفول', /mv\('det_load_yn', w\.det_load_yn\)/.test(block) && /mv\('det_unload_yn', w\.det_unload_yn\)/.test(block));
t('٣) حالة «واحد منهم نعم» لسه بتبعت بند العطلة زي الأول', /if \(dl \|\| du\) b\.det_on =/.test(block));
t('٤) حالة «الاتنين لأ» بتبعت إقرار صريح det_declared = «لا»', /else b\.det_declared = 'لا'/.test(block), block.slice(0, 200));
t('٥) القيمة المخزّنة القديمة (det_on) ماتغيّرتش', /'التحميل والتعتيق'/.test(block) && /'التحميل فقط'/.test(block) && /'التعتيق فقط'/.test(block));

// الحقول التلاتة اللي وكيل الـQA بيسأل عنها: بتتبعت من نفس مسار الإرسال لما المستخدم يختارها
const iLoop = src.indexOf("for (const k of ['cargo', 'cargo_safety', 'notes', 'project', 'country'");
t('٦) مسار الإرسال بيضم permit_req وunload_papers', iLoop > 0 && /'permit_req'/.test(src.slice(iLoop, iLoop + 400)) && /'unload_papers'/.test(src.slice(iLoop, iLoop + 400)));
t('٧) price_basis بيتبعت من الشاشة', /b\.price_basis = String\(basisSel\.value \|\| ''\)/.test(src));

console.log('\nDET-DECLARED-NO: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
