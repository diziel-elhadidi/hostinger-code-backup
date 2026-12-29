// ٢٩ ديسمبر ٢٠٢٦ (قرار محمد): الحساب الجديد «بانتظار المراجعة» — بس بيدخل ويطلب أول طلب.
//   مفيش اعتماد تلقائي، ومفيش «الحساب موقوف».
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-pending-1229');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { } } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db.js'));
const { server } = require(path.join(ROOT, 'server.js'));
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };
const call = (port, method, p, body, cookie) => new Promise((resolve, reject) => {
  const data = body == null ? null : JSON.stringify(body);
  const headers = { 'Content-Type': 'application/json', 'x-requested-with': 'app' }; if (cookie) headers.Cookie = cookie;
  const req = http.request({ host: '127.0.0.1', port, path: p, method, headers }, (res) => {
    let b = ''; res.setEncoding('utf8'); res.on('data', (c) => { b += c; });
    res.on('end', () => { let j = null; try { j = JSON.parse(b); } catch (e) { } resolve({ status: res.statusCode, body: b, json: j, headers: res.headers }); });
  }); req.on('error', reject); if (data) req.write(data); req.end();
});
const ck = (r) => (r.headers['set-cookie'] || []).map(x => String(x).split(';')[0]).join('; ');
const PH = '01007775001';
server.listen(0, '127.0.0.1', async () => {
  const port = server.address().port;
  try {
    const su = await call(port, 'POST', '/api/signup', { kind: 'client', name: 'عميل مراجعة', phone: PH, password: 'Test1234', client_class: 'شركة', accept_terms: true });
    ok(su.status === 200, '١) التسجيل ٢٠٠', su.status + ' ' + su.body.slice(0, 120));
    const srow = D.db.prepare('SELECT status FROM signups WHERE phone=?').get(PH);
    ok(!!srow && srow.status === 'بانتظار المراجعة', '٢) حالة التسجيل «بانتظار المراجعة» (مش معتمد)', JSON.stringify(srow));
    const urow = D.db.prepare('SELECT id,role,active,party FROM users WHERE phone=?').get(PH);
    ok(!!urow && urow.role === 'portal', '٣) الدور «بوابة» (مش متقدم)', JSON.stringify(urow));
    ok(!!urow && Number(urow.active) === 1, '٤) الحساب مش موقوف (active=1)', JSON.stringify(urow));
    try { D.db.prepare('UPDATE parties SET is_test=0').run(); } catch (e) { }   // سياق التيست: الطرف بيتكتب is_test=1 وقراءة البوابة بتستثنيه
    const prow = D.db.prepare('SELECT status,approval FROM parties WHERE code=?').get(urow && urow.party);
    ok(!!prow && prow.status === 'نشط' && prow.approval === 'بانتظار الموافقة', '٥) الطرف «نشط» (مش معطّل) والاعتماد «بانتظار الموافقة» (مفيش اعتماد تلقائي)', JSON.stringify(prow));
    // دخول بحساب بانتظار المراجعة
    const li = await call(port, 'POST', '/api/login', { username: PH, password: 'Test1234' });
    ok(li.status === 200, '٦) الدخول ٢٠٠ (الدخول مش مربوط بالموافقة)', li.status + ' ' + li.body.slice(0, 140));
    ok(!/موقوف|معطّل|معلّق/.test(li.body), '٧) مفيش أي رسالة «موقوف» في رد الدخول', li.body.slice(0, 100));
    const c = ck(li);
    const home = await call(port, 'GET', '/api/portal/home', null, c);
    ok(home.status === 200, '٨) شاشة العميل بتفتح (٢٠٠)', home.status + ' ' + home.body.slice(0, 100));
    // بوابة المستندات شرط مستقل عن المراجعة (٢٩ ديسمبر ٢٠٢٦): بنجهّز ورق الشركة عشان التيست يقيس «المراجعة» بس،
    // من غير ما نلمس شرط المستندات نفسه.
    { const _pc = urow && urow.party; for (const _k of ['السجل التجاري', 'البطاقة الضريبية']) D.db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,created_at,is_test) VALUES('parties',?,?,?,'application/pdf',1024,'seed.pdf',?,0)").run(_pc, _k, _k + '.pdf', D.now()); }
    // أول طلب
    const rq = await call(port, 'POST', '/api/portal/requests', { from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'بضاعة عامة', tons: 10, truck_type: 'ترلة', unit: 'طن', calc: 'بالوزن (طن)', pickup_mode: 'now', ins_type: 'uninsured', cargo_value: 50000, deliver_by: '2026-12-31', unload_papers: 'واتساب', from_lat: 30.0444, from_lng: 31.2357, to_lat: 31.2001, to_lng: 29.9187 }, c);
    ok(rq.status === 200 || rq.status === 201, '٩) إنشاء أول طلب ٢٠٠ (مش محجوز على الموافقة)', rq.status + ' ' + rq.body.slice(0, 140));
    ok(!/موقوف|بانتظار المراجعة.*مش|اعتماد التسجيل/.test(rq.body), '١٠) مفيش رفض بسبب المراجعة في رد الطلب', rq.body.slice(0, 100));
  } catch (e) { fail++; console.log('✗ استثناء: ' + e.message); }
  console.log('\n' + pass + ' ناجح · ' + fail + ' فاشل');
  server.close(); process.exit(fail ? 1 : 0);
});
