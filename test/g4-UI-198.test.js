'use strict';
// test/g4-UI-198.test.js — UI-198: pricesOn=false ⇒ مفيش أسعار في صفحات الـSEO،
//   ولازم الـCTA والوصف ما يوعدوش بسعر. الفحص بينفّذ cta() الحقيقية بالوضع المقفول.
const { src, ok, done } = require('./_g4');
const S = src('seo.js');
ok(/const pricesOn = \(c\) => false;/.test(S), 'UI-198 · الأسعار مقفولة (pricesOn=false)');
const i = S.indexOf('const cta = (t) => {');
const j = S.indexOf('\nconst faqHtml', i);
const body = i > 0 && j > i ? S.slice(i, j) : '';
ok(!!body, 'UI-198 · دالة cta موجودة');
let cta = null;
try { cta = new Function('pricesOn', 'esc', 'waLink', body + '\nreturn cta;')(() => false, (x) => String(x), () => '') } catch (e) { ok(false, 'UI-198 · cta اتنفذت', e.message); }
if (cta) {
  const html = cta('');
  ok(!/في ثواني/.test(html), 'UI-198 · الـCTA ما بيوعدش بسعر في ثواني', html.slice(0, 160));
  ok(!/احسب السعر/.test(html), 'UI-198 · زرار الـCTA مش «احسب السعر» والأسعار مقفولة');
  ok(/عرض سعر/.test(html), 'UI-198 · الـCTA بيطلب عرض سعر بدل السعر الفوري');
}
// الوصف: لازم ما يوعدش بسعر استرشادي والأسعار مقفولة
const descs = S.split('\n').filter((l) => /(description: '|const desc = `)[^`']*سعر استرشادي/.test(l));
ok(descs.length === 0, 'UI-198 · مفيش وصف/JSON-LD بيوعد بسعر استرشادي والأسعار مقفولة', descs.map((l) => l.trim().slice(0, 90)));
done('UI-198');
