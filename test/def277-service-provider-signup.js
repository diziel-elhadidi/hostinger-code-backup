'use strict';
// DEF-277 (UJ-VENDOR-05) — «تسجيل مزود الخدمة».
// إيه اللي بيحصل غلط لو التسجيل اتعامل كأنه ناقل: مزود الخدمة (ورشة/خدمة) بيتطلب منه
// مستندات النقل (٥ مستندات) بدل مستنداته (السجل التجاري + البطاقة الضريبية) ⇒ الطلب بيقف
// على مستندات مش بتاعته وما بيتعتمدش، والخدمة ما تتنفذش.
// القرار المنفّذ: مزود الخدمة له SERVICE_PROVIDER_DOCS، والناقل له DEFAULT_DOCS.
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-def277-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
process.env.DIZIEL_OTP_ECHO_FILE = path.join(DIR, 'otp.txt');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false } }; } catch (e) {}
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) {}
const D = require(path.join(ROOT, 'db.js'));
const OB = require(path.join(ROOT, 'onboard.js'));
const { server } = require(path.join(ROOT, 'server.js'));
server.listen = (p, h, cb) => { setImmediate(cb); return server; };
const _inproc = require('./_inproc')(server);

let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ok   ' + n); } else { fail++; console.log('  FAIL ' + n + (x === undefined ? '' : ' — got ' + JSON.stringify(x))); } };

console.log('DEF-277 — تسجيل مزود الخدمة');

// القايمة المعتمدة لمزود الخدمة (من المصدر — مش معاد كتابتها هنا)
const ONB = fs.readFileSync(path.join(ROOT, 'onboard.js'), 'utf8');
ok('قايمة مستندات مزود الخدمة = السجل التجاري + البطاقة الضريبية', /SERVICE_PROVIDER_DOCS = \['السجل التجاري', 'البطاقة الضريبية'\]/.test(ONB));
ok('مزود الخدمة بياخد قايمته في المسارين (بحساب ومن غير حساب)', (ONB.match(/SERVICE_PROVIDER_DOCS/g) || []).length >= 4, (ONB.match(/SERVICE_PROVIDER_DOCS/g) || []).length);

server.listen(0, '127.0.0.1', async () => {
  try {
    const r = await _inproc('POST', '/api/signup', { body: { kind: 'supplier', supplier_class: 'خدمة', provider_specialty: 'قطع غيار', name: 'ورشة تيست ٢٧٧', phone: '01001119277', email: 'vendor277@example.com', password: 'Abc12345', address: 'القاهرة', trucks_count: 0 } });
    ok('التسجيل بيرد ٢٠٠', r.status === 200, r.status + ' ' + String(r.body).slice(0, 140));
    const u = D.db.prepare("SELECT id, role, party FROM users WHERE phone='01001119277' OR username='01001119277'").get();
    ok('الحساب اتعمل', !!u, u);
    // المورد بيفضل «متقدّم» لحد الاعتماد (العميل بس هو اللي بيتحوّل بوابة تلقائيًا)
    ok('دور الحساب «متقدّم» لحد الاعتماد', u && u.role === 'applicant', u && u.role);
    ok('الحساب مربوط بطرف', u && u.party, u && u.party);
    const sg = u ? D.db.prepare('SELECT * FROM signups WHERE user_id=? ORDER BY id DESC LIMIT 1').get(u.id) : null;
    ok('نوع التسجيل «مورد» وفئته «خدمة»', sg && sg.kind === 'supplier' && sg.supplier_class === 'خدمة', sg && { kind: sg.kind, cls: sg.supplier_class });
    const docs = sg ? D.db.prepare('SELECT title, optional FROM signup_docs WHERE signup_id=? ORDER BY id').all(sg.id) : [];
    const titles = docs.map((d) => d.title);
    ok('مستنداته هي مستندات مزود الخدمة (٢)', titles.length === 2 && titles.includes('السجل التجاري') && titles.includes('البطاقة الضريبية'), titles);
    ok('مفيش مستندات نقل اتطلبت منه', !titles.some((t) => /رخصة|شاسيه|سيارة|قاطرة/.test(String(t))), titles);
    ok('المستندين إجباريين', docs.length === 2 && docs.every((d) => !d.optional), docs);
  } catch (e) {
    fail++; console.log('  FAIL استثناء: ' + (e && e.message));
  }
  console.log('\n' + pass + ' ok / ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
});
