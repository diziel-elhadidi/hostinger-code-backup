// ٢٩ ديسمبر ٢٠٢٦ — بند CLIENT-SIGNUP-LOGIN-PATHS:
// تسجيل ودخول العميل — مسار «موبايل + رقم سري» (دخول فوري) ومسار «إيميل + كود»، وتوثيق الإيميل اختياري.
// ملاحظة: شاشة الويب بتحوّل مسار الإيميل لزرار «الدخول بجوجل» (قرار محمد ٢٩ ديسمبر — GOOGLE-INSTEAD-OF-EMAILCODE)،
//          ومسار «إيميل + كود» لسه شغال على السيرفر (auth/otp) للتطبيقات وأي واجهة تطلبه.
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-login-paths-1229');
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

server.listen(0, '127.0.0.1', async () => {
  try {
    // المسار الأول: موبايل + رقم سري
    const s = await _inproc('POST', '/api/signup', { body: { kind: 'client', name: 'عميل مسارات', phone: '01001119401', password: 'Abc12345', client_class: 'شركة', accept_terms: true } });
    ok(s.status === 200 && s.json && s.json.no_email === true, '١) المسار الأول: تسجيل بالموبايل + رقم سري من غير إيميل', s.status);
    const l1 = await _inproc('POST', '/api/login', { body: { username: '01001119401', password: 'Abc12345' } });
    ok(l1.status === 200 || l1.status === 403, '٢) الدخول بالموبايل + الرقم السري بيوصل لخطوة دخول (مش رفض بيانات)', l1.status + ' ' + String(l1.body).slice(0, 100));
    ok(l1.status !== 401, '٣) الرقم السري الصح مش بيترفض', l1.status);

    // المسار التاني: إيميل + كود (السيرفر)
    const e = await _inproc('POST', '/api/signup', { body: { kind: 'client', name: 'عميل إيميل', phone: '01001119402', password: 'Abc12345', email: 'login.paths.1229@gmail.com', client_class: 'فرد', national_id: '29001011234504', accept_terms: true } });
    ok(e.status === 200 && e.json && e.json.need_email_otp === true, '٤) المسار التاني: تسجيل بإيميل بيطلب كود تحقق', e.status);
    const send = await _inproc('POST', '/api/auth/otp/send', { body: { email: 'login.paths.1229@gmail.com' } });
    ok(send.status === 200, '٥) مسار «إيميل + كود» للدخول شغال على السيرفر (auth/otp/send)', send.status + ' ' + String(send.body).slice(0, 100));

    // توثيق الإيميل اختياري: الحساب اللي بإيميل يدخل بالموبايل من غير ما يأكد البريد
    const l2 = await _inproc('POST', '/api/login', { body: { username: '01001119402', password: 'Abc12345' } });
    ok(l2.status !== 401, '٦) توثيق الإيميل مش شرط: الدخول بالموبايل شغال قبل تأكيد البريد', l2.status);

    // الواجهة
    const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
    ok(/id: 'google-btn'/.test(app), '٧) [بنيوي] شاشة الدخول فيها «الدخول بجوجل»');
    ok(/credPane = h\('div', \{\}, h\('div', \{ class: 'field' \}, h\('label', \{\}, 'رقم الموبايل أو اسم المستخدم'\), u\)/.test(app), '٨) [بنيوي] شاشة الدخول فيها مسار الموبايل/اسم المستخدم + كلمة المرور');
    ok(/GOOGLE-INSTEAD-OF-EMAILCODE/.test(app), '٩) [بنيوي] قرار تحويل كود الإيميل لزرار جوجل موثّق في الكود');
    ok(!/onclick: \(\) => loginByEmailCode\(\)/.test(app), '١٠) [بنيوي] مفيش زرار «الدخول بكود على الإيميل» في شاشة الويب');
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.message)); }
  console.log('\n' + (fail ? 'FAILED ' + fail + '/' + (pass + fail) : 'OK ' + pass + '/' + (pass + fail)));
  try { server.close(); } catch (e) { }
  process.exit(fail ? 1 : 0);
});
