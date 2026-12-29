// ٢٩ ديسمبر ٢٠٢٦ (قرار محمد): التسجيل من غير إيميل خالص — ٢٠٠ + جلسة دخول على طول،
//   والتسجيل بالإيميل (لحساب قديم/مسار تاني) لسه شغال زي ما هو. وشاشة الدخول: زرار جوجل بدل كود الإيميل،
//   ومفيش «اطلب رحلة من غير حساب».
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-noemail-1229');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
process.env.DIZIEL_OTP_ECHO_FILE = path.join(DIR, 'otp.txt');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { } } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db.js'));
const { server } = require(path.join(ROOT, 'server.js'));
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };
const call = (port, method, p, body, cookie) => new Promise((resolve, reject) => {
  const data = body == null ? null : JSON.stringify(body);
  const headers = { 'Content-Type': 'application/json', 'x-requested-with': 'app' };
  if (cookie) headers.Cookie = cookie;
  const req = http.request({ host: '127.0.0.1', port, path: p, method, headers }, (res) => {
    let b = ''; res.setEncoding('utf8'); res.on('data', (c) => { b += c; });
    res.on('end', () => { let j = null; try { j = JSON.parse(b); } catch (e) { } resolve({ status: res.statusCode, body: b, json: j, headers: res.headers }); });
  });
  req.on('error', reject); if (data) req.write(data); req.end();
});
const cookiesOf = (r) => (r.headers['set-cookie'] || []).map((x) => String(x).split(';')[0]).join('; ');
server.listen(0, '127.0.0.1', async () => {
  const port = server.address().port;
  try {
    const P1 = '01007770001';
    const r1 = await call(port, 'POST', '/api/signup', { kind: 'client', name: 'عميل بدون إيميل', phone: P1, password: 'Test1234', client_class: 'شركة', accept_terms: true });
    ok(r1.status === 200, '١) تسجيل من غير إيميل بيرجّع ٢٠٠', r1.status + ' ' + r1.body.slice(0, 140));
    ok(!(r1.json && r1.json.need_email_otp), '٢) مفيش need_email_otp لما مفيش إيميل', r1.body.slice(0, 120));
    const ck = cookiesOf(r1);
    ok(!!ck, '٣) الرد فيه كوكي جلسة', ck || 'مفيش Set-Cookie');
    const me = await call(port, 'GET', '/api/meta', null, ck);
    ok(me.status === 200, '٤) الجلسة شغالة: /api/meta بـ٢٠٠ بالكوكي', me.status + ' ' + me.body.slice(0, 100));
    const u = D.db.prepare('SELECT id,username,email,active,role FROM users WHERE phone=?').get(P1);
    ok(!!u && !u.email, '٥) الحساب اتكتب من غير إيميل', JSON.stringify(u));
    // بالإيميل: نفس السلوك القديم (كود تأكيد بريد)
    const r2 = await call(port, 'POST', '/api/signup', { kind: 'client', name: 'عميل بإيميل', phone: '01007770002', password: 'Test1234', client_class: 'شركة', accept_terms: true, email: 'with@example.com' });
    ok(r2.status === 200 && r2.json && r2.json.need_email_otp === true, '٦) التسجيل بإيميل لسه بيرجّع كود تأكيد (زي الأول)', r2.status + ' ' + r2.body.slice(0, 120));
    const u2 = D.db.prepare('SELECT email FROM users WHERE phone=?').get('01007770002');
    ok(!!u2 && u2.email === 'with@example.com', '٧) إيميل الحساب القديم اتكتب زي ما هو', JSON.stringify(u2));
    // ------- بنيوي على الواجهة -------
    const appjs = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
    ok(!/inp\('email'/.test(appjs), '٨) بنيوي: فورم التسجيل مبقى فيه حقل إيميل');
    ok(!/email: v\.email/.test(appjs), '٩) بنيوي: التسجيل مبقى بيبعت email');
    ok(!/onclick: \(\) => loginByEmailCode\(\)/.test(appjs) && !/>الدخول بكود على الإيميل</.test(appjs), '١٠) بنيوي: مفيش زرار «الدخول بكود على الإيميل» في الشاشة');
    ok(!/need_email_otp\) \{[^}]*signup\/resend/.test(appjs), '١١) بنيوي: مسار كود بريد التسجيل اتشال من الواجهة');
    ok(/id: 'google-btn'/.test(appjs), '١٢) بنيوي: زرار «الدخول بجوجل» موجود');
    ok(/developers\.google\.com\/identity\/images\/g-logo\.png/.test(appjs), '١٣) بنيوي: علامة جوجل الرسمية (صورة جوجل، مش رسم في الكود)');
    ok(!/اطلب رحلة — من غير حساب|اطلب رحلة من غير حساب|اطلب الرحلة — من غير حساب/.test(appjs), '١٤) بنيوي: مفيش «اطلب رحلة من غير حساب» في الواجهة');
    ok(/link\('\/calculator', 'احسب السعر', true\)/.test(appjs), '١٥) بنيوي: «احسب السعر» فضل زي ما هو');
    // قاموس الترجمة: النصوص الجديدة ليها مقابل إنجليزي
    const cat = JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n', 'catalog.json'), 'utf8'));
    const vals = Object.values(cat.entries || cat).map(x => x && x.ar);   // الكتالوج بقى {meta, entries} — التيست كان بيقرا الشكل القديم
    ok(vals.indexOf('الدخول بجوجل') >= 0, '١٦) قاموس: «الدخول بجوجل» له مدخل');
    const en = fs.readFileSync(path.join(ROOT, 'public', 'i18n-en.js'), 'utf8');
    ok(/"الدخول بجوجل":"Sign in with Google"/.test(en), '١٧) قاموس: المقابل الإنجليزي «Sign in with Google» موجود');
  } catch (e) { fail++; console.log('✗ استثناء: ' + e.message); }
  console.log('\n' + pass + ' ناجح · ' + fail + ' فاشل');
  server.close(); process.exit(fail ? 1 : 0);
});
