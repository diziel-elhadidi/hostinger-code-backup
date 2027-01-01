'use strict';
// _tri18n: بيحمّل محرك الترجمة الحقيقي من public/app.js + الديكشنري الحقيقي public/i18n-en.js في jsdom
// وبيرجّع tr() الحقيقي. مفيش نسخة مقلّدة هنا — نفس الكود اللي بيشتغل في المتصفح.
const fs = require('fs'), path = require('path');
function need(m) { try { return require(m); } catch (e) { console.error('MISSING-DEP: ' + m + ' — شغّل npm install قبل التيست'); process.exit(2); } }
const { JSDOM } = need('jsdom');
const ROOT = path.join(__dirname, '..');
module.exports = async function makeTr() {
  const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  const enJs = fs.readFileSync(path.join(ROOT, 'public', 'i18n-en.js'), 'utf8');
  const start = app.indexOf('const _dzQlang ='), trfAt = app.indexOf('function trf(');
  if (start < 0 || trfAt < 0) { console.error('HARNESS-BROKEN: مش لاقي محرك الترجمة في app.js'); process.exit(2); }
  let depth = 0, end = -1;
  for (let k = app.indexOf('{', trfAt); k < app.length; k++) { const c = app[k]; if (c === '{') depth++; else if (c === '}') { depth--; if (!depth) { end = k + 1; break; } } }
  const engine = app.slice(start, end);
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://x.test/?lang=en', runScripts: 'outside-only' });
  const w = dom.window;
  w.eval('window.PREF={lang:"en"};');
  w.eval(enJs);
  if (!w.I18N_EN) { console.error('HARNESS-BROKEN: i18n-en.js ما حمّلش'); process.exit(2); }
  // jsdom مابيحمّلش سكربتات خارجية: خلي append تنادي onerror عشان L10N.ready تتحل (الديكشنري محمّل فوق)
  w.eval('(function(){var ap=Element.prototype.append;Element.prototype.append=function(){var a=[].slice.call(arguments);for(var i=0;i<a.length;i++){var n=a[i];if(n&&n.tagName===\'SCRIPT\'&&n.onerror){setTimeout(n.onerror,0);}}return ap.apply(this,a);};})();');
  w.eval(engine + '\n;window.__tr=tr;window.__trf=trf;window.__ready=L10N.ready;window.__lang=()=>L10N.lang;window.__miss=()=>[...L10N.miss];');
  await w.__ready;
  if (w.__lang() !== 'en') { console.error('FAIL: اللغة ما اتحولتش لإنجليزي — الديكشنري مش محمّل'); process.exit(1); }
  return { tr: (s) => w.__tr(s), trf: (t, v) => w.__trf(t, v), window: w };
};
