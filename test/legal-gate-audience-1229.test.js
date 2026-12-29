// ٢٩ ديسمبر ٢٠٢٦: عميل كان بيلاقي «إقرار باستلام بيانات السائق ومشاركتها» إجباري عليه في بوابة الموافقة،
//   ولينك «اقرأ النص» كان بيروح /api/legal/<kind> من غير جمهور → 404 «هذا النص لم يُنشر بعد».
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-legal-1229');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { } } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db.js'));
const L = require(path.join(ROOT, 'legal.js'));
const { server } = require(path.join(ROOT, 'server.js'));
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };
const get = (port, p) => new Promise((resolve, reject) => {
  const req = http.request({ host: '127.0.0.1', port, path: p, method: 'GET', headers: { 'x-requested-with': 'app' } }, (res) => {
    let b = ''; res.setEncoding('utf8'); res.on('data', (c) => { b += c; }); res.on('end', () => resolve({ status: res.statusCode, body: b }));
  }); req.on('error', reject); req.end();
});
const pub = (kind, audience, required = 1) => D.db.prepare("INSERT INTO legal_docs(kind,audience,version,title,title_ar,body,body_ar,status,required,created_by,created_at) VALUES(?,?,?,?,?,?,?,'published',?,?,?)")
  .run(kind, audience, 1, kind + '-' + audience, kind + '-' + audience, 'نص تجريبي طويل بما يكفي للاختبار ده (' + kind + '/' + audience + ')', 'نص تجريبي طويل بما يكفي للاختبار ده (' + kind + '/' + audience + ')', required, 'test', D.now());
server.listen(0, '127.0.0.1', async () => {
  const port = server.address().port;
  try {
    // بيانات «زي اللي على برود»: إقرار السواق منشور للجمهور client (الغلط اللي العميل شافه)
    pub('external_ack', 'client'); pub('driver_consent', 'client'); pub('driver_consent', 'driver');
    pub('terms', 'all'); pub('privacy', 'all');
    const kindsClient = L.publishedFor('client').map(d => d.kind);
    ok(kindsClient.indexOf('external_ack') < 0, '١) العميل مش بياخد «إقرار الرحلات الخارجية» (نص سواق)', kindsClient.join(','));
    ok(kindsClient.indexOf('driver_consent') < 0, '٢) العميل مش بياخد «موافقة السائق» (نص سواق)', kindsClient.join(','));
    ok(kindsClient.indexOf('terms') >= 0 && kindsClient.indexOf('privacy') >= 0, '٣) العميل بياخد شروط الخدمة والخصوصية', kindsClient.join(','));
    const kindsDriver = L.publishedFor('driver').map(d => d.kind);
    ok(kindsDriver.indexOf('driver_consent') >= 0, '٤) السواق بياخد «موافقة السائق»', kindsDriver.join(','));
    // النص المنشور للسواق بس: العميل مش بيشوفه، والسواق بيشوفه
    pub('external_ack', 'driver');
    const c2 = L.publishedFor('client').map(d => d.kind), d2 = L.publishedFor('driver').map(d => d.kind);
    ok(c2.indexOf('external_ack') < 0 && d2.indexOf('external_ack') >= 0, '٥) «إقرار الرحلات الخارجية» للسواق بس', 'client=' + c2.join(',') + ' | driver=' + d2.join(','));
    // لينك «اقرأ النص»: بالجمهور بيرجّع النص
    const r1 = await get(port, '/api/legal/external_ack?audience=driver');
    ok(r1.status === 200 && /external_ack/.test(r1.body), '٦) /api/legal/external_ack?audience=driver بيرجّع النص (٢٠٠)', r1.status + ' ' + r1.body.slice(0, 80));
    const r2 = await get(port, '/api/legal/terms?audience=client');
    ok(r2.status === 200, '٧) /api/legal/terms?audience=client بيرجّع شروط الخدمة', r2.status);
    // اللينك القديم (من غير جمهور) هو اللي كان بيرجّع 404
    const r3 = await get(port, '/api/legal/external_ack');
    ok(r3.status === 404, '٨) /api/legal/external_ack من غير ?audience= لسه ٤٠٤ — ده اللي كان العميل بيشوفه', r3.status);
    // بنيوي: الواجهة بتبني اللينك الصح
    const appjs = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
    ok(/href: '\/api\/legal\/' \+ encodeURIComponent\(d\.kind\)/.test(appjs), '٩) بنيوي: لينك «اقرأ النص» على مسار النص المنشور /api/legal/<kind>');
    ok(/\?audience=' \+ encodeURIComponent\(d\.audience\)/.test(appjs), '١٠) بنيوي: اللينك بيبعت audience مع النص');
  } catch (e) { fail++; console.log('✗ استثناء: ' + e.message); }
  console.log('\n' + pass + ' ناجح · ' + fail + ' فاشل');
  server.close(); process.exit(fail ? 1 : 0);
});
