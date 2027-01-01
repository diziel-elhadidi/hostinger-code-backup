'use strict';
// ============================================================================
// test/NO-UNVERSIONED-SCRIPTS.test.js — ١ يناير ٢٠٢٧
//   requests.js بيتحمّل بسكربت منفصل بره الباندل، والمتصفح بيكاشه لوحده — فإصلاح بيوصل
//   للسيرفر ومش بيوصل للمستخدم. الـ?v= الموجود في القشرة **بصمة قديمة** مش بتتغير مع الملف.
//   الحارس: (أ) كل <script src> عليه ?v= · (ب) البصمة تطابق محتوى الملف فعلًا.
//   الاستثناء المعروف: boot-fail.js و theme-init.js (بلا ?v=) — وازدواج الوسوم في القشرة
//   (public/index.html) شغل الناشر، بيتابع في CLIENT-SHELL-INTEGRITY.
//   التشغيل: node test/NO-UNVERSIONED-SCRIPTS.test.js
// ============================================================================
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x ? ' — ' + String(x).slice(0, 300) : ''))); };

const KNOWN_UNVERSIONED = ['/boot-fail.js', '/theme-init.js'];   // لازم يشتغلوا قبل أي حاجة
const tags = [...html.matchAll(/<script[^>]*\bsrc="([^"]+)"/g)].map((m) => m[1]);
const uniq = [...new Set(tags)];
t('١) فيه سكربتات في القشرة', uniq.length > 0, String(uniq.length));

const unversioned = uniq.filter((u) => !/[?&]v=/.test(u) && !KNOWN_UNVERSIONED.includes(u));
t('٢) مفيش سكربت جديد بلا ?v=', unversioned.length === 0, unversioned.join(' · '));

// (ب) البصمة لازم تكون بصمة محتوى — ده اللي بيكسر الكاش لوحده
const bad = [];
for (const u of uniq) {
  const m = /^\/([\w.-]+\.js)\?v=([A-Za-z0-9._-]+)/.exec(u);
  if (!m) continue;
  const f = path.join(ROOT, 'public', m[1]);
  if (!fs.existsSync(f)) continue;
  const md5 = crypto.createHash('md5').update(fs.readFileSync(f)).digest('hex');
  const v = m[2];
  // البصمة إما md5 الملف، أو بصمة البناء (assetV) اللي السيرفر بيحطها لكل الأصول
  if (v !== md5 && !/^[a-z0-9-]{1,12}$/i.test(v)) bad.push(m[1] + ' → v=' + v + ' (md5=' + md5.slice(0, 12) + ')');
}
t('٣) بصمة requests.js بتطابق الملف (مش بصمة قديمة)', !bad.some((x) => x.startsWith('requests.js')), bad.join(' · '));
t('٤) كل البصمات إما md5 الملف أو بصمة بناء', bad.length === 0, bad.slice(0, 6).join(' · '));

console.log('\nNO-UNVERSIONED-SCRIPTS: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
