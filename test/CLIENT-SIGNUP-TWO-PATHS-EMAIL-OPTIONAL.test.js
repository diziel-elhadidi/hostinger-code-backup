// ٢٩ ديسمبر ٢٠٢٦ — بند CLIENT-SIGNUP-TWO-PATHS-EMAIL-OPTIONAL:
// مسارين للتسجيل والدخول: (١) إيميل + كود، (٢) اسم + موبايل + رقم سري = دخول فوري.
// وتوثيق الإيميل بـOTP اختياري — مش شرط للدخول.
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-signup-paths-1229');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
process.env.DIZIEL_OTP_ECHO_FILE = path.join(DIR, 'otp.txt');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { } } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db.js'));
const { server } = require(path.join(ROOT, 'server.js'));
server.listen = (p, h, cb) => { setImmediate(cb); return server; };
const _inproc = require('./_inproc')(server);

let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };
const ck = (h) => { const v = h && (h['Set-Cookie'] || h['set-cookie']); return Array.isArray(v) ? v.join('; ') : String(v || ''); };
const sess = (h) => (ck(h).match(/(?:csid|dz_sess)=[^;]+/) || [''])[0];

server.listen(0, '127.0.0.1', async () => {
  try {
    const p2 = await _inproc('POST', '/api/signup', { body: { kind: 'client', name: 'عميل مسارين', phone: '01001119201', password: 'Abc12345', client_class: 'شركة', accept_terms: true } });
    ok(p2.status === 200, '١) تسجيل من غير إيميل بينجح', p2.status + ' ' + String(p2.body).slice(0, 120));
    ok(p2.json && p2.json.no_email === true, '٢) الرد بيقول no_email (مسار الموبايل)', JSON.stringify(p2.json).slice(0, 120));
    ok(!(p2.json && p2.json.need_email_otp), '٣) مفيش طلب كود بريد في مسار الموبايل');
    const c2 = sess(p2.headers);
    ok(!!c2, '٤) التسجيل بلا إيميل بيرجّع جلسة (دخول فوري)', ck(p2.headers).slice(0, 60));
    if (c2) { const meta = await _inproc('GET', '/api/meta', { cookie: c2 }); ok(meta.status === 200 && meta.json && meta.json.user, '٥) الجلسة شغالة: /api/meta بيرجّع المستخدم', meta.status); }

    const p1 = await _inproc('POST', '/api/signup', { body: { kind: 'client', name: 'عميل بريد', phone: '01001119202', password: 'Abc12345', email: 'two.paths.1229@gmail.com', client_class: 'فرد', national_id: '29001011234506', accept_terms: true } });
    ok(p1.status === 200, '٦) تسجيل بإيميل بينجح', p1.status + ' ' + String(p1.body).slice(0, 140));
    ok(p1.json && p1.json.need_email_otp === true, '٧) مسار الإيميل بيطلب كود تحقق', JSON.stringify(p1.json).slice(0, 140));
    ok(!sess(p1.headers), '٨) مفيش جلسة قبل كود البريد في مسار الإيميل');

    const lg = await _inproc('POST', '/api/login', { body: { username: '01001119202', password: 'Abc12345' } });
    ok(lg.status !== 401 && lg.status !== 400, '٩) توثيق الإيميل اختياري: الدخول بالموبايل + الرقم السري بينجح من غير كود بريد', lg.status + ' ' + String(lg.body).slice(0, 140));
    const lgBad = await _inproc('POST', '/api/login', { body: { username: '01001119202', password: 'WrongPass999' } });
    ok(lgBad.status === 401 || lgBad.status === 400, '١٠) الرقم السري الغلط بيترفض', lgBad.status);

    const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
    ok(/SIGNUP-NO-EMAIL/.test(app), '١١) [بنيوي] تعليق SIGNUP-NO-EMAIL موجود في فورم التسجيل');
    ok(!/fld\('البريد الإلكتروني|inp\('email'/.test(app), '١٢) [بنيوي] مفيش خانة إيميل في فورم التسجيل');
    const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8') + fs.readFileSync(path.join(ROOT, 'emailauth.js'), 'utf8');
    ok(/auth\/otp\/send/.test(srv) || /'otp',\s*'send'/.test(srv) || /p\[0\] === 'auth' && p\[1\] === 'otp'/.test(srv), '١٣) [بنيوي] مسار كود البريد (auth/otp/send) موجود على السيرفر');
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.message)); }
  console.log('\n' + (fail ? 'FAILED ' + fail + '/' + (pass + fail) : 'OK ' + pass + '/' + (pass + fail)));
  try { server.close(); } catch (e) { }
  process.exit(fail ? 1 : 0);
});
