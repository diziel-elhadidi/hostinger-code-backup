'use strict';
// ============================================================================
// test/DEAD-ROUTE-SCAN.test.js — كل موديول عنده راوتر لازم يكون متسجل في server.js
//
//   السبب (٣١ ديسمبر ٢٠٢٦): لقينا تلات موديولات كاملة مكتوبة ومختبرة وراوتاتها **ميتة** لأنها مش
//   موصولة بالسيرفر: `opsaccept-onbehalf` (onbehalf · approve · dispute) و`partnerdesk`
//   (portal/manage · agent/manage). التيستات كانت خضراء لأنها بتنادي الموديول مباشرة مش السيرفر.
//   القاعدة: **التيست اللي بينادي الموديول مباشرة مش دليل** — والراوت لازم يبقى متسجل.
//
//   node test/DEAD-ROUTE-SCAN.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

// استثناءات مكتوبة: كل واحد بسببه وسطر مرجعه. مفيش استثناء بلا سبب.
const EXCEPTIONS = {
  'assets.js': 'مكتبة تسجيل (`register(add)`) — بتسجّل موديولات عند الوكيل، مش راوتر مستقل',
  'coord.js': 'قناة تنسيق للتيست بس (قرار محمد ٢٠٢٦-١٢-١٧) — مكتوب فيها إنها لازم تتأمّن قبل أي استخدام على برود',
  'sso.js': 'دخول البوابة متنفّذ inline في server.js:6111 (`/sso`) — الموديول نسخة تانية مش مستخدمة',
};

const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const all = fs.readdirSync(ROOT).filter((f) => f.endsWith('.js') && !/\.before|\.pre-|\.bak/.test(f));
const otherSources = all.filter((f) => f !== 'server.js')
  .map((f) => { try { return { f, src: fs.readFileSync(path.join(ROOT, f), 'utf8') }; } catch (e) { return { f, src: '' }; } });

const routers = [];
for (const f of all) {
  let src = ''; try { src = fs.readFileSync(path.join(ROOT, f), 'utf8'); } catch (e) { continue; }
  if (!/function route\s*\(/.test(src)) continue;
  if (!/module\.exports\s*=\s*\{[^}]*\broute\b/.test(src)) continue;
  routers.push(f);
}
ok(routers.length > 20, 'الفحص شاف راوترات المشروع (' + routers.length + ' موديول)', routers.length);

const name = (f) => f.replace(/\.js$/, '');
const wiredIn = (f) => {
  const n = name(f);
  const pats = [`require('./${n}')`, `require("./${n}")`, `require('./${n}.js')`, `optReq('./${n}.js')`];
  if (pats.some((p) => srv.includes(p))) return 'server.js';
  for (const o of otherSources) {
    if (o.f === f) continue;
    if (pats.some((p) => o.src.includes(p))) return o.f;
  }
  return null;
};

const dead = [];
for (const f of routers) {
  const where = wiredIn(f);
  if (where) continue;
  if (EXCEPTIONS[f]) continue;
  dead.push(f);
}
ok(dead.length === 0, 'كل موديول عنده راوتر متسجل (مفيش راوت ميت)', dead);

// الاستثناءات لازم تكون ملفات موجودة وليها سبب — ومش بتخفي راوتر متسجل فعلاً (استثناء بايت)
const stale = Object.keys(EXCEPTIONS).filter((f) => !fs.existsSync(path.join(ROOT, f)));
ok(stale.length === 0, 'مفيش استثناء لملف مش موجود', stale);
const pointless = Object.keys(EXCEPTIONS).filter((f) => wiredIn(f));
ok(pointless.length === 0, 'مفيش استثناء لملف متسجل أصلاً (الاستثناء بيخفي مشكلة مش موجودة)', pointless);
const noReason = Object.keys(EXCEPTIONS).filter((f) => String(EXCEPTIONS[f] || '').trim().length < 10);
ok(noReason.length === 0, 'كل استثناء مكتوب بسببه', noReason);

// العيّنة اللي النهاردة: التلاتة اللي كانوا ميتين لازم يكونوا متسجلين
for (const must of ['opsaccept-onbehalf.js', 'partnerdesk.js']) {
  ok(!!wiredIn(must), 'الموديول اللي كان ميت متسجل دلوقتي: ' + must, wiredIn(must));
}

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
