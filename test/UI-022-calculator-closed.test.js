'use strict';
// UI-022 — الحاسبة مقفولة من الإعدادات (pricing.enabled=false أو public_on=false):
//   الـAPI ما يرجّعش أي سعر، والصفحة بتقول «الحاسبة مش متاحة دلوقتي» من غير أي رقم.
const fs = require('node:fs');
const path = require('node:path');
const DIR = require('./_drill').mk('uicalc-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('uicalc');
const PR = require('../pricing');
const D = H.D;
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + m); };
const setPricing = (obj) => { const S = D.getSettings() || {}; S.pricing = Object.assign({}, S.pricing || {}, obj); try { D.saveSettings ? D.saveSettings(S) : D.db.prepare("INSERT INTO settings(key,value) VALUES('x',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(JSON.stringify(S)); } catch (e) { } try { D.setSetting('pricing', S.pricing); } catch (e) { } };

(async () => {
  try {
    // ١) مقفولة من enabled
    setPricing({ enabled: false, public_on: true });
    let r = await H.call('GET', '/api/pricing/options', {});
    ok(r.status === 200 && r.json && r.json.enabled === false, '١) options: enabled=false لما الحاسبة مقفولة', JSON.stringify(r.json).slice(0, 120));
    let q = await H.call('POST', '/api/pricing/quote', { body: { from: 'القاهرة', to: 'أسيوط', tons: 30 } });
    ok(q.status === 404, '٢) الاقتباس بيرفض (٤٠٤) لما الحاسبة مقفولة', q.status);
    ok(/الحاسبة غير متاحة/.test(String((q.json && q.json.error) || '')), '٣) ورسالة واضحة «الحاسبة غير متاحة حالياً»', q.json && q.json.error);
    ok(!/\d{4,}/.test(JSON.stringify(q.json || {})), '٤) مفيش أي سعر في رد الرفض', JSON.stringify(q.json).slice(0, 120));

    // ٢) مقفولة من public_on
    setPricing({ enabled: true, public_on: false });
    r = await H.call('GET', '/api/pricing/options', {});
    ok(r.json && r.json.enabled === false, '٥) options: enabled=false لما public_on مقفول', JSON.stringify(r.json).slice(0, 120));
    q = await H.call('POST', '/api/pricing/quote', { body: { from: 'القاهرة', to: 'أسيوط', tons: 30 } });
    ok(q.status === 404 && /الحاسبة غير متاحة/.test(String((q.json && q.json.error) || '')), '٦) والاقتباس مرفوض برضه', q.status + ' ' + (q.json && q.json.error));

    // ٣) الصفحة: فيها فرع «مش متاحة» ومش بتطبع سعر ثابت
    const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
    const i = app.indexOf('async function siteCalcPage');
    const body = app.slice(i, i + 9000);
    ok(/الحاسبة مش متاحة/.test(body), '٧) صفحة الحاسبة فيها رسالة الإقفال');
    ok(/if \(opt\.enabled\) run\(true\);/.test(body) && /else resBox\.replaceChildren/.test(body), '٨) بتعرض النتيجة بس لما enabled، وإلا رسالة الإقفال', '');
    ok(!/28[٬,]?500/.test(body), '٩) مفيش سعر ثابت مكتوب باليد في الصفحة', '');

    // ٤) لما تتفتح: الاقتباس بيرجع سعر (مفيش كسر)
    setPricing({ enabled: true, public_on: true });
    r = await H.call('GET', '/api/pricing/options', {});
    ok(r.json && r.json.enabled === true, '١٠) لما تتفتح: options enabled=true', JSON.stringify(r.json).slice(0, 80));
  } catch (e) { bad++; console.log('✗ استثناء: ' + (e && e.message)); }
  try { H.done(null, { pass: n - bad, fail: bad }); } catch (x) { }
  if (bad) process.exitCode = 1;
})();
