'use strict';
// ٢٩ ديسمبر ٢٠٢٦ — بند CLIENT-LOGIN-LINKS-GLUED:
// «اطلب رحلة — من غير حساب» و«إنشاء حساب» كانوا ملزوقين في صفحة الدخول وبيتقروا كلمة واحدة.
// الصواب: أزرار منفصلة بمسافة حقيقية (flex + gap)، ومفيش نص ملزوق.
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const N = require('./_named')('CLIENT-LOGIN-LINKS-GLUED');
const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const login = (app.match(/function showLogin\(note\) \{[\s\S]*?\n\}/) || [''])[0];
N.ok(!!login, '١) [بنيوي] شاشة الدخول موجودة');
N.ok(/SIGNUP-LOGIN-SPACING/.test(app), '٢) [بنيوي] إصلاح المسافة موثّق في الكود بكود البند');
N.ok(/class: 'dz-acts', style: 'display:flex;gap:10px;flex-wrap:wrap;justify-content:center/.test(app), '٣) [بنيوي] الأزرار في حاوية flex بمسافة ١٠px بينهم');
N.ok(/h\('button', \{ class: 'btn ghost', onclick: \(\) => showSignup\(/.test(app), '٤) [بنيوي] «إنشاء حساب» زرار لوحده (مش نص ملزوق)');
N.ok(!/من غير حسابإنشاء|من غير حساب إنشاء حساب/.test(app), '٥) مفيش نص ملزوق في الواجهة');
N.ok(!/اطلب رحلة — من غير حساب/.test(app), '٦) «اطلب رحلة — من غير حساب» اتشال (قرار ٢٩ ديسمبر: الحساب مطلوب)');
N.ok(/dz-login-btn/.test(app) && /dz-signup-btn/.test(app), '٧) [بنيوي] زرار الدخول وزرار التسجيل منفصلين في الهيدر كمان');
N.done();
