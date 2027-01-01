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
// الوصف والنصوص: أي وعد بسعر لازم يكون متحوّط بـpricesOn (مش وعد ثابت والأسعار مقفولة)
const promiseLines = S.split('\n').map((l, i2) => [i2 + 1, l]).filter(([, l]) => /سعر استرشادي/.test(l) && /(description:|desc:|sx-lead|<h1)/.test(l) && !/if \(main\)|priceStr\(/.test(l));
const unguarded = promiseLines.filter(([, l]) => !/pricesOn\(/.test(l)).map(([n, l]) => n + ': ' + l.trim().slice(0, 70));
ok(unguarded.length === 0, 'UI-198 · كل نص بيوعد بسعر متحوّط بـpricesOn', unguarded);
done('UI-198');
