// ٢٩ ديسمبر ٢٠٢٦ (قرار محمد): مفيش «اطلب رحلة من غير حساب» — /quote تحوّل على التسجيل،
//   والنص اللي بيقول «تقدر تطلب من غير حساب» اتشال. والجولة التعريفية ترجع تشتغل على /client/.
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), vm = require('vm');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-quote-1229');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { } } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db.js'));
const { server } = require(path.join(ROOT, 'server.js'));
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };
const get = (port, p) => new Promise((resolve, reject) => {
  const req = http.request({ host: '127.0.0.1', port, path: p, method: 'GET', headers: { 'x-requested-with': 'app' } }, (res) => {
    let b = ''; res.setEncoding('utf8'); res.on('data', (c) => { b += c; }); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: b }));
  }); req.on('error', reject); req.end();
});
server.listen(0, '127.0.0.1', async () => {
  const port = server.address().port;
  try {
    for (const u of ['/quote', '/quote.html']) {
      const r = await get(port, u);
      ok(r.status === 302 && String(r.headers.location || '') === '/index.html#signup', '١) ' + u + ' بيحوّل على التسجيل (٣٠٢)', r.status + ' → ' + r.headers.location);
    }
    const calc = await get(port, '/calculator');
    ok(calc.status === 200, '٢) /calculator (احسب السعر) لسه شغال', calc.status);
    const a404 = fs.readFileSync(path.join(ROOT, 'public', '404.html'), 'utf8');
    const hww = fs.readFileSync(path.join(ROOT, 'public', 'how-we-work.html'), 'utf8');
    ok(a404.indexOf('/quote') < 0 && a404.indexOf('من غير حساب') < 0, '٣) بنيوي: 404.html مبقى فيه لينك ولا نص «من غير حساب»');
    ok(hww.indexOf('/quote') < 0 && hww.indexOf('من غير حساب') < 0, '٤) بنيوي: how-we-work.html مبقى فيه «تقدر تطلب من غير حساب»');
    // الجولة التعريفية على /client/ — بتشتغل فعلًا (النداء بيتبعت)
    const html = '<!doctype html><html><body><div id="main"></div></body></html>';
    const dom = new JSDOM(html, { url: 'https://dashboard.diziel.app/client/', runScripts: 'outside-only' });
    const w = dom.window; const calls = [];
    w.fetch = (u) => { calls.push(String(u)); return Promise.resolve({ ok: false, status: 401, json: async () => ({}), text: async () => '' }); };
    const ctx = dom.getInternalVMContext();
    let loadErr = null; try { vm.runInContext(fs.readFileSync(path.join(ROOT, 'public', 'tour.js'), 'utf8'), ctx, { filename: 'tour.js' }); } catch (e) { loadErr = e; }
    ok(!loadErr, '٥) tour.js اتحمّل', loadErr && loadErr.message);
    try { vm.runInContext('window.DZTOUR.maybeAuto()', ctx); } catch (e) { loadErr = e; }
    await new Promise(r => setTimeout(r, 120));
    ok(calls.some(c => c.indexOf('/api/tour/next') === 0), '٦) على /client/ الجولة بتسأل السيرفر عن التشغيل التلقائي', JSON.stringify(calls));
    // ونفس الشيء على صفحة تسويقية فيها هيدر الموقع: ما تشتغلش لوحدها
    const dom2 = new JSDOM('<!doctype html><html><body><div class="dz-top"></div></body></html>', { url: 'https://dashboard.diziel.app/', runScripts: 'outside-only' });
    const w2 = dom2.window; const calls2 = []; w2.fetch = (u) => { calls2.push(String(u)); return Promise.resolve({ ok: false, status: 401, json: async () => ({}), text: async () => '' }); };
    const ctx2 = dom2.getInternalVMContext();
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'public', 'tour.js'), 'utf8'), ctx2, { filename: 'tour.js' });
    vm.runInContext('window.DZTOUR.maybeAuto()', ctx2);
    await new Promise(r => setTimeout(r, 120));
    ok(calls2.length === 0, '٧) على الصفحة التسويقية الجولة لسه ما بتفتحش لوحدها', JSON.stringify(calls2));
    dom.window.close(); dom2.window.close();
  } catch (e) { fail++; console.log('✗ استثناء: ' + e.message); }
  console.log('\n' + pass + ' ناجح · ' + fail + ' فاشل');
  server.close(); process.exit(fail ? 1 : 0);
});
