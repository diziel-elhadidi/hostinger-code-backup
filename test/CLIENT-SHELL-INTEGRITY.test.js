'use strict';
// ============================================================================
// CLIENT-SHELL-INTEGRITY — قالب الشل (/client/ و/وغيرها) بيتحمّل مرة واحدة.
//   العيب اللي ضيّع يوم كامل: public/index.html فيه </body> مرتين وكل <script> مكرر،
//   والباندل الأساسي بيتحمّل مرتين ⇒ الـDOM بيتبني مرتين، صفر inputs، صفر أخطاء.
//   الفحص: </body> و</html> مرة واحدة · كل <script src> فريد · الباندل الأساسي مرة واحدة.
//   التشغيل: node test/CLIENT-SHELL-INTEGRITY.test.js
// ============================================================================
const fs = require('fs'), path = require('path');
const file = path.join(__dirname, '..', 'public', 'index.html');
const html = fs.readFileSync(file, 'utf8');
let pass = 0, fail = 0;
const t = (n, ok, d) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (d === undefined ? '' : ' — ' + String(d).slice(0, 200)))); };

const count = (re) => (html.match(re) || []).length;
t('١) </body> مرة واحدة', count(/<\/body>/g) === 1, count(/<\/body>/g) + ' مرة');
t('٢) </html> مرة واحدة', count(/<\/html>/g) === 1, count(/<\/html>/g) + ' مرة');
t('٣) <body> مرة واحدة', count(/<body[ >]/g) === 1, count(/<body[ >]/g) + ' مرة');

const srcs = [...html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map((m) => m[1]);
const dupes = Object.entries(srcs.reduce((a, s) => (a[s] = (a[s] || 0) + 1, a), {})).filter(([, n]) => n > 1);
t('٤) كل <script src> فريد (' + srcs.length + ' سكريبت)', dupes.length === 0, dupes.slice(0, 4).map(([s, n]) => s + '×' + n).join(' · '));

// الباندل الأساسي: /app.js أو /app.<hash>.js — مش app-boot.js ولا app-fallback.js
const bundle = srcs.filter((s) => /^\/app\.js(\?|$)/.test(s) || /^\/app\.[0-9a-f]{6,}\.js(\?|$)/.test(s));
t('٥) الباندل الأساسي موجود مرة واحدة بالظبط', bundle.length === 1, bundle.join(' · ') || 'مفيش باندل خالص');

// إثبات الحقن: تكرار أي سطر سكريبت لازم يقع
const dupHtml = html.replace('</body>', html.match(/<script[^>]*src="[^"]+"[^>]*><\/script>/)[0] + '</body>');
const dupSrcs = [...dupHtml.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map((m) => m[1]);
const dupCount = Object.entries(dupSrcs.reduce((a, s) => (a[s] = (a[s] || 0) + 1, a), {})).filter(([, n]) => n > 1).length;
t('٦) إثبات الحقن: تكرار سكريبت بيقع', dupCount > 0, 'التكرار مالوش أثر');

console.log('\nCLIENT-SHELL-INTEGRITY: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
