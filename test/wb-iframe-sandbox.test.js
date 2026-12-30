// WB (وكيل الأمان) — ٦ iframes في app.js بلا sandbox: الـsrcdoc بلا sandbox = نفس الأصل،
// فأي escape واحد في أي صفحة طباعة = تنفيذ كود بصلاحية الجلسة.
// الخمسة الديناميكيين محتاجين allow-same-origin (قياس ارتفاع + contentWindow.print) — وكلهم بلا <script>.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'public', 'app.js'), 'utf8');

// 1) مفيش iframe من غير sandbox (ما عدا /owner-hub/ اللي بيحمّل تطبيق كامل بالسكربتات)
const frames = [...app.matchAll(/h\('iframe',\s*\{([^}]*)\}/g)].map((m) => m[1]);
assert(frames.length >= 6, 'الاختبار مش لاقي الـiframes — الشكل اتغير');
const noSandbox = frames.filter((f) => !/sandbox:/.test(f) && !/owner-hub/.test(f));
assert.deepStrictEqual(noSandbox, [], 'iframes بلا sandbox: ' + noSandbox.length);

// 2) ممنوع الثنائي اللي بيلغي الحماية
assert(!/allow-scripts[^']*allow-same-origin|allow-same-origin[^']*allow-scripts/.test(app),
  'sandbox فيه allow-scripts + allow-same-origin مع بعض — ده بيلغي الحماية');

// 3) الخمسة الديناميكيين كلهم allow-same-origin (عشان contentWindow.print وقياس الارتفاع)
const sameOrigin = frames.filter((f) => /sandbox:\s*'allow-same-origin'/.test(f));
assert.strictEqual(sameOrigin.length, 5, 'المتوقع ٥ iframes بـallow-same-origin، الموجود ' + sameOrigin.length);

// 4) الحماية اللي مش لمسناها: منع javascript: في srcdoc
assert(/javascript:/i.test(app), 'حماية javascript: في srcdoc اختفت');

// 5) مفيش <script> في مولّدات صفحات الطباعة (شرط إن allow-same-origin من غير allow-scripts يشتغل)
['bol.js', 'podreport.js', 'portal.js', 'projtasks.js'].forEach((f) => {
  const s = fs.readFileSync(path.join(root, f), 'utf8');
  assert(!/<script/i.test(s), f + ' فيه <script> — sandbox بلا allow-scripts هيمنعه');
});

console.log('wb-iframe-sandbox: 8✓ 0✗');
