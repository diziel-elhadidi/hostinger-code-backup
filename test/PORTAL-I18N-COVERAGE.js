'use strict';
// PORTAL-I18N-COVERAGE: محرك الترجمة الحقيقي (من public/app.js) على نصوص portal.js الحقيقية.
// الرقم اللي بيطلع هنا = عدد النصوص اللي لسه عربي في وضع الإنجليزي — مش تقدير ولا grep.
const fs = require('fs'), path = require('path');
function need(m) { try { return require(m); } catch (e) { console.error('MISSING-DEP: ' + m + ' — شغّل npm install قبل التيست'); process.exit(2); } }
const { JSDOM } = need('jsdom');

const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const enJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'i18n-en.js'), 'utf8');

// اقتطاع منطقة محرك الترجمة من app.js بالحرف: من تعريف _dzQlang لحد نهاية trf
const start = app.indexOf('const _dzQlang =');
const trfAt = app.indexOf('function trf(');
if (start < 0 || trfAt < 0) { console.error('HARNESS-BROKEN: مش لاقي محرك الترجمة في app.js'); process.exit(2); }
let i = app.indexOf('{', trfAt), depth = 0, end = -1;
for (let k = i; k < app.length; k++) { const c = app[k]; if (c === '{') depth++; else if (c === '}') { depth--; if (depth === 0) { end = k + 1; break; } } }
const engine = app.slice(start, end);

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://x.test/?lang=en', runScripts: 'outside-only' });
const w = dom.window;
w.eval('window.PREF={lang:"en"};');
// jsdom مابيحمّلش سكربتات خارجية: خلي append تنادي onerror فورًا عشان L10N.ready تتحل (الديكشنري محمّل أصلًا تحت)
w.eval('(function(){var ap=Element.prototype.append;Element.prototype.append=function(){var a=[].slice.call(arguments);for(var i=0;i<a.length;i++){var n=a[i];if(n&&n.tagName===\'SCRIPT\'&&n.onerror){setTimeout(n.onerror,0);}}return ap.apply(this,a);};})();');
w.eval(enJs);
if (!w.I18N_EN) { console.error('HARNESS-BROKEN: i18n-en.js ما حمّلش'); process.exit(2); }
w.eval(engine + '\n;window.__tr=tr;window.__trf=trf;window.__ready=L10N.ready;window.__lang=()=>L10N.lang;window.__miss=()=>[...L10N.miss];');

const AR = /[\u0600-\u06FF]/;
function literals() {
  const raw = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
  const nc = raw.replace(/\/\*[\s\S]*?\*\//g, (m) => '\n'.repeat((m.match(/\n/g) || []).length));
  const lines = nc.split('\n').map((l) => (l.trim().startsWith('//') ? '' : l));
  const bad = /(SELECT|UPDATE|INSERT|DELETE|WHERE|JOIN|=>|function|require\(|\{|\}|;|&&|\|\||\.map\(|\.filter\()/;
  const occ = new Map();
  lines.forEach((l, idx) => {
    const got = [...l.matchAll(/'([^'\n\\]*[\u0600-\u06FF][^'\n\\]*)'/g), ...l.matchAll(/"([^"\n\\]*[\u0600-\u06FF][^"\n\\]*)"/g)].map((m) => m[1]);
    for (const s of got) { if (bad.test(s)) continue; if (!occ.has(s)) occ.set(s, []); occ.get(s).push(idx); }
  });
  return { occ, lines };
}

(async () => {
  await w.__ready;
  if (w.__lang() !== 'en') { console.error('FAIL: اللغة ما اتحولتش لإنجليزي — الديكشنري مش محمّل'); process.exit(1); }
  const { occ, lines } = literals();
  const still = [], ok = [];
  for (const [s, idxs] of occ) {
    const whole = w.__tr(s);
    const withValue = w.__tr(s + 'MSKU1234567');
    const withNum = w.__tr(s + '1200');
    const anyOk = !AR.test(whole) || !AR.test(withValue) || !AR.test(withNum);
    if (anyOk) ok.push(s); else still.push({ s, line: idxs[0] + 1 });
  }
  const pct = ((ok.length / occ.size) * 100).toFixed(1);
  console.log('PORTAL-I18N-COVERAGE: ' + ok.length + '/' + occ.size + ' (' + pct + '%) بقوا إنجليزي · ' + still.length + ' لسه عربي');
  // الجزء اللي بيتحل جوه جملة مجمّعة عندنا قالب ليها في الكاتالوج = مغطّى (مش شغل فاضل).
  const catAr = Object.values(require(path.join(__dirname, '..', 'i18n', 'catalog.json')).entries).map((v) => v.ar);
  const uncovered = still.filter((x) => { const f = x.s.trim(); return f && !catAr.some((k) => k.includes(f)); });
  console.log('  مغطّى بقالب جملة: ' + (still.length - uncovered.length) + ' · محتاج شغل: ' + uncovered.length);
  // تجميع اللي فاضل حسب نوعه: رسالة كاملة (بتتحل لوحدها) ولا جزء محتاج قالب
  const whole = uncovered.filter((x) => { const f = x.s.trim(); return /[\u0600-\u06FF]/.test(f) && f.split(/\s+/).length > 2; });
  const frag = uncovered.filter((x) => !whole.includes(x));
  console.log('  جملة كاملة محتاجة قالب: ' + whole.length + ' · كلمة/جزء قصير: ' + frag.length);
  if (process.argv.includes('--list')) {
    console.log('--- جمل كاملة محتاجة قالب ---'); whole.forEach((x) => console.log('  L' + x.line + ': ' + x.s));
    console.log('--- كلمات/أجزاء قصيرة ---'); frag.forEach((x) => console.log('  L' + x.line + ': ' + x.s));
  }
  fs.writeFileSync('/tmp/portal-i18n-still.json', JSON.stringify({ total: occ.size, ok: ok.length, still }, null, 1));
  if (process.env.EXPECT_MAX) { const max = +process.env.EXPECT_MAX; if (still.length > max) { console.error('FAIL: فاضل ' + still.length + ' نص عربي، المسموح ' + max); process.exit(1); } }
})();
