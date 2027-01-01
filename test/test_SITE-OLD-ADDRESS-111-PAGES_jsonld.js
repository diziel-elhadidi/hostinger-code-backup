'use strict';
// ============================================================================
// test/test_SITE-OLD-ADDRESS-111-PAGES_jsonld.js — SITE-OLD-ADDRESS-111-PAGES
//   العيب (١ يناير ٢٠٢٧): العنوان القديم «٦٦ شارع جامعة الدول العربية، المهندسين، الجيزة»
//   في ١١٢ صفحة — في JSON-LD (اللي بيتغذّى لجوجل) وفي نص ظاهر في صفحات الخصوصية وحذف الحساب.
//   قرار محمد (١ يناير ٢٠٢٧ عبر main): «مصر فقط» — اسم الشارع والحي والمدينة يتشالوا.
//   الفحص بيقرا كل بلوك JSON-LD في كل صفحة ويحلّله JSON.parse حقيقي (مش regex على النص)،
//   وبيتأكد إن العنوان بقى «مصر»/«Egypt» + كود الدولة، وإن مفيش أي أثر للعنوان القديم
//   في صفحة متخدمة. صفح pages/site-preview متستثناة: server.js بيرفضها 403 (INTERNAL_PATH).
//   التشغيل: node test/test_SITE-OLD-ADDRESS-111-PAGES_jsonld.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 220) : '')); } };
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 90000);

const INTERNAL = /(^|\/)(site-preview(-v1)?|preview)\//;
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith('.html')) out.push(p);
  }
  return out;
}
const files = walk(path.join(ROOT, 'public')).filter((f) => !INTERNAL.test(f.replace(ROOT, '')));
const pages = files.map((f) => ({ f, s: fs.readFileSync(f, 'utf8') }));

// ── ١) كل بلوك JSON-LD: العنوان من غير شارع، وفيه كود الدولة ──
const addrs = [];
for (const { f, s } of pages) {
  const re = /<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(s))) {
    let j;
    try { j = JSON.parse(m[1]); } catch (e) { continue; }
    const stack = [j];
    while (stack.length) {
      const o = stack.pop();
      if (!o || typeof o !== 'object') continue;
      if (o.address && typeof o.address === 'object' && o.address['@type'] === 'PostalAddress') addrs.push({ f, a: o.address });
      for (const k in o) if (o[k] && typeof o[k] === 'object') stack.push(o[k]);
    }
  }
}
ok(addrs.length >= 100, 'لقيت بلوكات العنوان في JSON-LD (بيانات حقيقية من الصفحات)', addrs.length);
const withStreet = addrs.filter(({ a }) => a.streetAddress);
ok(withStreet.length === 0, 'مفيش streetAddress في أي JSON-LD', withStreet.slice(0, 3).map((x) => x.f.replace(ROOT, '') + ' → ' + x.a.streetAddress));
const badLoc = addrs.filter(({ a }) => !/^(مصر|Egypt)$/.test(String(a.addressLocality || '').trim()));
ok(badLoc.length === 0, 'العنوان بقى «مصر»/«Egypt» بس (مفيش حي ولا مدينة)', badLoc.slice(0, 3).map((x) => x.f.replace(ROOT, '') + ' → ' + JSON.stringify(x.a)));
const badCountry = addrs.filter(({ a }) => String(a.addressCountry || '') !== 'EG');
ok(badCountry.length === 0, 'كود الدولة EG لسه موجود', badCountry.length);

// ── ٢) مفيش أثر للعنوان القديم في أي صفحة متخدمة (نص ظاهر أو JSON-LD) ──
const OLD = /جامعة الدول|Gameat El Dowal|المهندسين|Mohandessin/;
const leaked = pages.filter(({ s }) => OLD.test(s));
ok(leaked.length === 0, 'مفيش صفحة متخدمة فيها العنوان القديم (شارع/حي)', leaked.slice(0, 3).map((x) => x.f.replace(ROOT, '')));

// ── ٣) الصفحات اللي كان فيها نص ظاهر: العنوان الظاهر بقى «مصر»/«Egypt» ──
for (const rel of ['privacy/index.html', 'ar/privacy/index.html', 'account-deletion/index.html']) {
  const p = path.join(ROOT, 'public', rel);
  if (!fs.existsSync(p)) { ok(false, 'الصفحة موجودة: ' + rel); continue; }
  const s = fs.readFileSync(p, 'utf8');
  ok(/<dd>مصر<\/dd>|العنوان: مصر/.test(s), 'النص الظاهر في ' + rel + ' بقى «مصر»', (s.match(/<dt>العنوان<\/dt><dd>[^<]*<\/dd>/) || [''])[0]);
}

console.log('\nSITE-OLD-ADDRESS-111-PAGES: ' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
