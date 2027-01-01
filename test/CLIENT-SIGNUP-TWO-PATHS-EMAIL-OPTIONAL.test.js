// ٢٩ ديسمبر ٢٠٢٦ — بند CLIENT-SIGNUP-TWO-PATHS-EMAIL-OPTIONAL، **محدَّث ١ يناير ٢٠٢٧**:
// كان بيسجل من غير إيميل · القرار ٣١ ديسمبر خلّى الإيميل إجباري، وقرار ١ يناير وقّف الجلسة قبل تأكيده.
// اللي فضل من البند: التسجيل ليه مسارين في الواجهة (تطبيق/موقع) — لكن **الاتنين** لازم إيميل،
// والدخول بكلمة السر مابيديش جلسة قبل تأكيد البريد (POST /api/auth/otp/send شغال من غير جلسة).
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-signup-paths-1229');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
process.env.DIZIEL_OTP_ECHO_FILE = path.join(DIR, 'otp.txt');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { } } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db.js'));
const { server } = require(path.join(ROOT, 'server.js'));
server.listen = (p, h, cb) => { setImmediate(cb); return server; };
const _inproc = require('./_inproc')(server);

let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };
const ck = (h) => { const v = h && (h['Set-Cookie'] || h['set-cookie']); return Array.isArray(v) ? v.join('; ') : String(v || ''); };
const sess = (h) => (ck(h).match(/(?:csid|sid|dz_sess)=[^;]+/) || [''])[0];

server.listen(0, '127.0.0.1', async () => {
  try {
    // ١–٤) المسار اللي كان «بلا إيميل»: بقى مرفوض ومفيش حساب ولا جلسة
    const p2 = await _inproc('POST', '/api/signup', { body: { kind: 'client', name: 'عميل مسارين', phone: '01001119201', password: 'Abc12345', client_class: 'شركة', accept_terms: true } });
    ok(p2.status === 400 && /الإيميل مطلوب/.test(String(p2.body)), '١) تسجيل من غير إيميل بيترفض ٤٠٠ (كان ٢٠٠)', p2.status + ' ' + String(p2.body).slice(0, 120));
    ok(!sess(p2.headers), '٢) مفيش جلسة من محاولة من غير إيميل', ck(p2.headers).slice(0, 60));
    const u2 = D.db.prepare('SELECT id FROM users WHERE phone=?').get('01001119201');
    ok(!u2, '٣) مفيش حساب اتعمل من غير إيميل', JSON.stringify(u2 || null));
    ok(!(p2.json && p2.json.no_email === true), '٤) الرد مابقاش فيه مسار no_email', JSON.stringify(p2.json || {}).slice(0, 120));

    // ٥–٨) المسار الصح: إيميل + كود، ومن غير جلسة قبل الكود
    const p1 = await _inproc('POST', '/api/signup', { body: { kind: 'client', name: 'عميل بريد', phone: '01001119202', password: 'Abc12345', email: 'two.paths.1229@gmail.com', client_class: 'فرد', national_id: '29001011234555', accept_terms: true } });
    ok(p1.status === 200, '٥) تسجيل بإيميل بينجح', p1.status + ' ' + String(p1.body).slice(0, 140));
    ok(p1.json && p1.json.need_email_otp === true, '٦) الرد بيطلب كود تحقق على البريد', JSON.stringify(p1.json).slice(0, 140));
    ok(!sess(p1.headers), '٧) مفيش جلسة قبل كود البريد');
    const u1 = D.db.prepare('SELECT id, email, email_verified, role, party FROM users WHERE phone=?').get('01001119202');
    ok(!!u1 && String(u1.email || '') === 'two.paths.1229@gmail.com' && Number(u1.email_verified) === 0, '٨) الحساب اتعمل بالإيميل وغير متحقق', JSON.stringify(u1 || null));

    // ٩–١١) الدخول قبل التأكيد: مرفوض · الكود الغلط مرفوض · إعادة الإرسال متاحة من غير جلسة
    const lg = await _inproc('POST', '/api/login', { body: { username: '01001119202', password: 'Abc12345' } });
    ok(lg.status === 403 && lg.json && lg.json.need_email_otp === true, '٩) الدخول قبل تأكيد البريد مرفوض ٤٠٣ ومحتاج كود (كان بيدخل)', lg.status + ' ' + String(lg.body).slice(0, 140));
    ok(!sess(lg.headers) && !(lg.json && lg.json.refresh_token), '١٠) مفيش جلسة ولا refresh_token قبل التأكيد');
    const rs = await _inproc('POST', '/api/auth/otp/send', { body: { email: 'two.paths.1229@gmail.com' } });
    ok(rs.status === 200, '١١) إعادة إرسال الكود متاحة من غير جلسة', rs.status + ' ' + String(rs.body).slice(0, 100));

    // ١٢–١٣) الفورم والمسار موجودين في الكود
    const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
    ok(/email: v\.email/.test(app) || /email:\s*[^,]*email/.test(app), '١٢) [بنيوي] فورم التسجيل بيبعت الإيميل للسيرفر');
    const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
    ok(/p\[0\] === 'auth' && p\[1\] === 'otp'/.test(srv), '١٣) [بنيوي] مسار كود البريد (auth/otp) موجود');
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.message)); }
  console.log('\n' + (fail ? 'FAILED ' + fail + '/' + (pass + fail) : 'OK ' + pass + '/' + (pass + fail)));
  try { server.close(); } catch (e) { }
  process.exit(fail ? 1 : 0);
});
