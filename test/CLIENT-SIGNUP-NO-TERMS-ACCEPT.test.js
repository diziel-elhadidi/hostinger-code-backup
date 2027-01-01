// ٢٩ ديسمبر ٢٠٢٦ — بند CLIENT-SIGNUP-NO-TERMS-ACCEPT:
// فورم التسجيل لازم يطلب موافقة على الشروط والأحكام وسياسة الخصوصية، والسيرفر يسجل الموافقة (إصدار + مصدر + IP).
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-signup-terms-1229');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
// قرار محمد ٣١ ديسمبر ٢٠٢٦: الإيميل إجباري في التسجيل — الكود بيتكتب في ملف السجل على التيست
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
    // حالة الموافقة بتتفحص على عميل فرد (مسار الشركة من غير رقم قومي ليه تيست لوحده في UJ-CLIENT-01).
    const a = await _inproc('POST', '/api/signup', { body: { kind: 'client', name: 'عميل موافق', phone: '01001119301', password: 'Abc12345', client_class: 'فرد', national_id: '29001011234506', email: 'terms.ok@example.com', accept_terms: true } });
    ok(a.status === 200, '١) تسجيل مع الموافقة بينجح', a.status + ' ' + String(a.body).slice(0, 120));
    const ua = D.db.prepare('SELECT id,terms_need FROM users WHERE phone=?').get('01001119301');
    ok(!!ua && !Number(ua.terms_need || 0), '٢) الحساب اللي وافق مش متعلّم عليه terms_need');
    const ta = ua ? D.db.prepare('SELECT version,source,ip,accepted_at FROM terms_accept WHERE user_id=?').all(ua.id) : [];
    ok(ta.length >= 1, '٣) صف موافقة متسجل في terms_accept', JSON.stringify(ta));
    ok(ta.length >= 1 && !!ta[0].accepted_at && !!ta[0].version, '٤) الموافقة متسجلة بإصدار وتاريخ', JSON.stringify(ta[0] || {}));

    const b = await _inproc('POST', '/api/signup', { body: { kind: 'client', name: 'عميل بلا موافقة', phone: '01001119302', password: 'Abc12345', client_class: 'فرد', national_id: '29001011234505', email: 'terms.no@example.com' } });
    ok(b.status === 200, '٥) السيرفر مش بيقفل التسجيل القديم (أمر-٣٠٥)', b.status);
    const ub = D.db.prepare('SELECT id,terms_need FROM users WHERE phone=?').get('01001119302');
    ok(!!ub && Number(ub.terms_need || 0) === 1, '٦) اللي مسجلش موافقة بيتعلّم terms_need=1 (البوابة بتطلبه قبل أي خطوة)', JSON.stringify(ub));

    const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
    ok(/SIGNUP-TERMS/.test(app), '٧) [بنيوي] تعليق SIGNUP-TERMS موجود');
    ok(/أوافق على /.test(app) && /'\/terms'/.test(app) && /'\/privacy'/.test(app), '٨) [بنيوي] نص الموافقة فيه لينكات الشروط وسياسة الخصوصية');
    ok(/if \(v\.accept_terms !== true\) \{ err\.textContent = tr\('لازم توافق على الشروط والأحكام وسياسة الخصوصية الأول\.'\); return; \}/.test(app), '٩) [بنيوي] الإرسال بيتوقف لو الموافقة مش متعلمة');
    ok(/accept_terms: v\.accept_terms === true/.test(app), '١٠) [بنيوي] الموافقة بتتبعت للسيرفر كـtrue/false');
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.message)); }
  console.log('\n' + (fail ? 'FAILED ' + fail + '/' + (pass + fail) : 'OK ' + pass + '/' + (pass + fail)));
  try { server.close(); } catch (e) { }
  process.exit(fail ? 1 : 0);
});
