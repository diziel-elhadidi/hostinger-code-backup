'use strict';
// DEF-273 — شاشة تسجيل مزود الخدمة في بوابة الشريك (صفحة ويب، عربي كامل، أرقام لاتينية).
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
let ok = 0, bad = 0;
const t = (n, c, x) => { if (c) { ok++; console.log('✓ ' + n); } else { bad++; console.log('✗ ' + n + (x ? ' — ' + x : '')); } };

const file = path.join(root, 'public/partner-join.html');
t('الصفحة موجودة في public (بتتخدم من الموقع)', fs.existsSync(file));
const html = fs.readFileSync(file, 'utf8');

// النصوص الظاهرة بس (من غير السكربت والستايل)
const visible = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
  .replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;/gi, ' ');
const latin = (visible.match(/[A-Za-z]+/g) || []);

t('عربي كامل: مفيش كلمة إنجليزي ظاهرة', latin.length === 0, latin.slice(0, 6).join(' · '));
t('مفيش شرطة طويلة في النص الظاهر', visible.indexOf('—') < 0);
t('العنوان: تسجيل مزود خدمة', html.includes('تسجيل مزود خدمة'));
t('اختيار نوع الحساب موجود', html.includes('نوع الحساب') && html.includes('مزود خدمة') && html.includes('عميل'));
t('حقل الاسم موجود', /id="name"/.test(html));
t('التليفون أرقام لاتينية (inputmode + dir)', /id="phone"[^>]*inputmode="numeric"/.test(html) && /id="phone"[^>]*dir="ltr"/.test(html));
t('التخصص بيتحمّل من السيرفر مش مكتوب في الصفحة', html.includes("fetch('/api/partner/join'") && !/قطع غيار<\/option>/.test(html));
t('الإرسال على نفس المسار', /fetch\('\/api\/partner\/join',\s*\{[\s\S]{0,80}method:\s*'POST'/.test(html));
t('فيه تحقق قبل الإرسال (اسم ٣ حروف · تليفون ٧–١٥)', html.includes('٣ حروف على الأقل') && html.includes('٧ لـ١٥ رقم'));
t('رسالة النجاح فيها كود المتابعة', html.includes('كود المتابعة'));
t('الصفحة RTL', /dir="rtl"/.test(html) && /lang="ar"/.test(html));
t('مفيش مكتبات خارجية (صفر طلبات لغير الموقع)', !/https?:\/\//.test(html.replace(/https?:\/\/www\.w3\.org[^"']*/g, '')));

// الصفحة بتتخدم من serveStatic (public/)
const srv = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
t('الملف جوه public فبيتخدم من الموقع', /const PUB = path\.join\(__dirname, 'public'\)/.test(srv));

console.log('النتيجة: ' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
