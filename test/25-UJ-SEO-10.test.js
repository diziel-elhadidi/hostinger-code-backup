// test/25-UJ-SEO-10.test.js — UJ-SEO-10 (٣٠ ديسمبر ٢٠٢٦)
// البند: /privacy/en/ و/en/privacy/ نفس المحتوى، وكل واحد كان بيطلع canonical مختلف — ازدواج في الفهرس.
// الحل: /privacy/en/ هو الأساسي (canonical على diziel.com)، و/en/privacy + /en/privacy/ يحوّلوا عليه 301.
// الاختبار بيقوم سيرفر حقيقي على بورت عشوائي وبيضرب الراوتر نفسه — مش دالة معزولة.
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-seo10-1230');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { } } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
require(path.join(ROOT, 'db.js'));
const { server } = require(path.join(ROOT, 'server.js'));
let pass = 0; const fails = [];
const ok = (n, c, x) => { if (c) { pass++; } else { fails.push(n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const get = (port, p) => new Promise((resolve, reject) => {
  const req = http.request({ host: '127.0.0.1', port, path: p, method: 'GET', headers: { 'x-requested-with': 'app' } }, (res) => {
    let b = ''; res.setEncoding('utf8'); res.on('data', (c) => { b += c; }); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: b }));
  }); req.on('error', reject); req.end();
});
const canon = (html) => { const m = String(html).match(/<link rel="canonical" href="([^"]*)"/); return m ? m[1] : null; };
server.listen(0, '127.0.0.1', async () => {
  const port = server.address().port;
  try {
    for (const u of ['/en/privacy', '/en/privacy/']) {
      const r = await get(port, u);
      ok('١) ' + u + ' بيحوّل 301 دائم على /privacy/en/', r.status === 301 && String(r.headers.location || '') === '/privacy/en/', { status: r.status, loc: r.headers.location });
      ok('٢) ' + u + ' مابيرجّعش محتوى (مفيش ازدواج)', String(r.body || '').length === 0, String(r.body || '').slice(0, 60));
    }
    for (const u of ['/privacy/en', '/privacy/en/']) {
      const r = await get(port, u);
      ok('٣) ' + u + ' بيفضل 200', r.status === 200, r.status);
      ok('٤) ' + u + ' الـcanonical على diziel.com/privacy/en/', canon(r.body) === 'https://diziel.com/privacy/en/', canon(r.body));
      ok('٥) ' + u + ' صفحة حقيقية فيها نص الخصوصية', /<html/i.test(r.body) && r.body.length > 500, r.body.length);
    }
    const ar = await get(port, '/privacy/ar');
    ok('٦) /privacy/ar لسه شغال (مالوش علاقة بالإصلاح)', ar.status === 200, ar.status);
    // الحارس بنيوي: التحويل قبل خدمة الملف الثابت — مفيش 200 على /en/privacy في الكود
    const src = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
    ok('٧) الحارس موجود في الراوتر', /\/\^\\\/en\\\/privacy/.test(src) && src.indexOf("Location: '/privacy/en/'") > 0, 'guard');
    console.log('\n25-UJ-SEO-10: ' + pass + ' passed, ' + fails.length + ' failed');
    if (fails.length) { for (const f of fails.slice(0, 12)) console.log('x ' + f); process.exitCode = 1; }
  } catch (e) { console.log('ERR ' + (e && e.message)); process.exitCode = 1; }
  finally { try { server.close(); } catch (e) { } }
});
