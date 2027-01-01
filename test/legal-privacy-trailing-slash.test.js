'use strict';
// ============================================================================
// PRIVACY-TRAILING-SLASH (١ يناير ٢٠٢٧) — /privacy/ و/privacy/en/ لازم يخدموا من templates/legal.
//   كانوا بيخدموا public/privacy/index.html القديمة خام (SEO-DIR-INDEX · Cache-Control 300)
//   ومفتاح '/privacy/' في خريطة _lg كان ميت (الـlookup بيشيل السلاش).
//   node test/legal-privacy-trailing-slash.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('privslash');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } };

const { server } = require(path.join(ROOT, 'server.js'));
server.listen = (p, h, cb) => { setImmediate(cb); return server; };
const call = require('./_inproc')(server);

const ar = fs.readFileSync(path.join(ROOT, 'templates/legal/privacy.html'), 'utf8');
const en = fs.readFileSync(path.join(ROOT, 'templates/legal/en/privacy.html'), 'utf8');
// بصمة من نص القالب نفسه (مش من public) — أول عنوان <title>
const titleOf = (h) => (h.match(/<title>([^<]*)<\/title>/) || [])[1] || '';
const arT = titleOf(ar), enT = titleOf(en);

(async () => {
  ok(!!arT, 'قالب عربي: فيه <title> (' + arT + ')');
  ok(!fs.existsSync(path.join(ROOT, 'public/privacy/index.html')), 'مفيش نسخة قديمة public/privacy/index.html');
  ok(!fs.existsSync(path.join(ROOT, 'public/privacy/en/index.html')), 'مفيش نسخة قديمة public/privacy/en/index.html');

  for (const u of ['/privacy/', '/privacy']) {
    const r = await call('GET', u, { headers: { accept: 'text/html' } });
    ok(r.status === 200, u + ' ⇒ ٢٠٠', r.status);
    ok(String(r.body || '').includes(arT), u + ' محتواه من templates/legal/privacy.html', String(r.body || '').slice(0, 80));
    const cc = String((r.headers && (r.headers['Cache-Control'] || r.headers['cache-control'])) || '');
    ok(!/max-age=300/.test(cc), u + ' مش بيتخدم من فرع المجلدات الاستاتيك', cc);
  }
  for (const u of ['/privacy/en/', '/privacy/en']) {
    const r = await call('GET', u, { headers: { accept: 'text/html' } });
    ok(r.status === 200 && String(r.body || '').includes(enT), u + ' ⇒ ٢٠٠ من templates/legal/en/privacy.html', r.status);
  }
  const rIndex = await call('GET', '/privacy/index.html', { headers: { accept: 'text/html' } });
  ok(rIndex.status === 404, '/privacy/index.html القديم ⇒ ٤٠٤', rIndex.status);

  console.log('\n' + (fail ? 'FAILED — ' : 'OK — ') + '✓' + pass + ' ✗' + fail);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ crash — ' + (e && e.stack)); process.exit(1); });
