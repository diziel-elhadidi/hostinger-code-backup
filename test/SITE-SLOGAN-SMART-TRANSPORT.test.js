'use strict';
// SITE-SLOGAN-SMART-TRANSPORT — قرار محمد ٣٠/١٢ ١٠:٢٠: الشعار «معًا لنقل أذكى» /
// "Together for smarter transport" في h1 وتذييل صفحات الموقع، وحذف الشعار القديم
// وجملة الهيرو المحظورة من كل ملف منشور.
const named = require('./_named')('SITE-SLOGAN-SMART-TRANSPORT');
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..', 'public');
const AR = 'معًا لنقل أذكى', EN = 'Together for smarter transport';
const BANNED = ['شحنتك لها طريق', 'معًا نحو', 'Your shipment has a road', 'Together toward'];
function walk(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(html|json|js|css)$/.test(e.name)) out.push(p);
  }
  return out;
}
try {
  const files = ['site-preview', 'site-preview-v1'].flatMap((d) => walk(path.join(ROOT, d), []));
  const hits = [];
  for (const f of files) {
    const t = fs.readFileSync(f, 'utf8');
    for (const b of BANNED) if (t.includes(b)) hits.push(path.relative(ROOT, f) + ' :: ' + b);
  }
  named.ok(hits.length === 0, 'مفيش أي صيغة قديمة أو جملة محظورة', hits.slice(0, 3));
  const html = files.filter((f) => f.endsWith('.html'));
  const withSlogan = html.filter((f) => { const t = fs.readFileSync(f, 'utf8'); return t.includes(AR) || t.includes(EN); });
  named.ok(withSlogan.length >= 37, 'الشعار في ٣٧ صفحة على الأقل (' + withSlogan.length + ')');
  const ar = fs.readFileSync(path.join(ROOT, 'site-preview/prerender/ar.html'), 'utf8');
  named.ok(/<h1>معًا لنقل أذكى<\/h1>/.test(ar), 'h1 العربي = الشعار');
  const en = fs.readFileSync(path.join(ROOT, 'site-preview/prerender/en.html'), 'utf8');
  named.ok(new RegExp('<h1>' + EN + '</h1>').test(en), 'h1 الإنجليزي = الشعار');
  named.ok(!html.some((f) => fs.readFileSync(f, 'utf8').includes('hx-tagline')), 'شريط الشعار المكرر فوق العنوان اتشال');
  const js = fs.readFileSync(path.join(ROOT, 'site-preview/entry.js'), 'utf8');
  const esc = (s) => [...s].map((c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')).join('');
  named.ok(js.includes(esc(AR)), 'البندل بيطلع نفس h1 العربي بعد الترطيب');
  named.done();
} catch (e) { named.ok(false, 'الفحص وقع', String(e && e.message || e)); named.done(); }
