'use strict';
// test/browser-lang-not-detected.test.js — ٢٨ ديسمبر ٢٠٢٦ · BROWSER-LANG-NOT-DETECTED
// المشكلة: لغة أول زيارة مكانتش بتتحدد من المتصفح (browserLang اتشالت) — فأول شاشة للعميل تطلع بلغة غلط.
// الحل الموجود: server.js:5577 بيحدد `lang` في سياق الطلب من هيدر Accept-Language قبل أي راوت.
// الفحص سلوكي: بنمرر طلب حقيقي على معالج السيرفر وبنقرا سياق الطلب اللي اتبنى (`D.reqCtx`).
const { boot, harness } = require('./_ujops');
const { D } = boot('browser-lang');
const H = harness();
const { server } = require('../server');
const handle = server._events.request;

function mkReq(url, headers) {
  const { Readable } = require('node:stream');
  const r = new Readable({ read() {} });
  r.method = 'GET'; r.url = url; r.headers = Object.assign({ host: '127.0.0.1' }, headers || {});
  r.socket = { remoteAddress: '127.0.0.1' }; r.connection = r.socket;
  r.push(null);
  return r;
}
function mkRes() {
  const res = { statusCode: 0, headersSent: false, finished: false };
  res.setHeader = () => {}; res.getHeader = () => undefined; res.removeHeader = () => {}; res.getHeaders = () => ({});
  res.writeHead = (c) => { res.statusCode = c; res.headersSent = true; return res; };
  res.write = () => true; res.end = () => { res.finished = true; return res; };
  res.on = () => res; res.once = () => res; res.emit = () => false; res.removeListener = () => res;
  return res;
}
async function langOf(acceptLanguage) {
  let captured = null;
  const orig = D.reqCtx.run.bind(D.reqCtx);
  D.reqCtx.run = (store, fn) => { captured = store; return orig(store, fn); };
  try { await handle(mkReq('/api/version', acceptLanguage ? { 'accept-language': acceptLanguage } : {}), mkRes()); } catch (e) { /* الراوت مش موضوع الفحص */ }
  finally { D.reqCtx.run = orig; }
  return captured;
}

(async () => {
  const en = await langOf('en-US,en;q=0.9');
  H.ok('متصفح إنجليزي (en-US) ⇒ لغة الطلب en', !!en && en.lang === 'en', JSON.stringify(en && { lang: en.lang }));
  const ar = await langOf('ar-EG,ar;q=0.9');
  H.ok('متصفح عربي (ar-EG) ⇒ لغة الطلب ar', !!ar && ar.lang === 'ar', JSON.stringify(ar && { lang: ar.lang }));
  const none = await langOf(null);
  H.ok('من غير Accept-Language ⇒ الافتراضي ar (مش فاضي)', !!none && none.lang === 'ar', JSON.stringify(none && { lang: none.lang }));
  const enGb = await langOf('en-GB');
  H.ok('أي إنجليزي (en-GB) بيتقري en', !!enGb && enGb.lang === 'en', JSON.stringify(enGb && { lang: enGb.lang }));
  H.ok('السياق بيتبني لكل طلب /api (مش للستاتيك)', !!en && !!en.surface, JSON.stringify(en && { surface: en.surface }));
  H.done();
})();
