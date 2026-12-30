// ٢٩ ديسمبر ٢٠٢٦: مصدر واحد لسياسة كلمة السر — /api/public من pwpolicy.cfg()، ونفس اللي /api/signup بيستخدمه.
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-pwp-1229');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { } } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db.js'));
const PWP = require(path.join(ROOT, 'pwpolicy.js'));
const { server } = require(path.join(ROOT, 'server.js'));
server.listen = (p, h, cb) => { setImmediate(cb); return server; };   // IN-PROCESS-CALL: no port
const _inproc = require('./_inproc')(server);

let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };
// IN-PROCESS-CALL: request inside the same process, no port, no connect.
const call = (port, method, p, body) => _inproc(method, p, { body });

server.listen(0, '127.0.0.1', async () => {
  const port = 0;   // IN-PROCESS-CALL
  try {
    // السياسة اللي محمد قررها: ٦ لغير الموظفين · ١٢ للموظفين
    // 2026-12-30 (main): القيمة ٦/١٢ كانت مطابقة لثوابت password.js، فالتيست كان بيعدّي حتى لو /api/public رجع للمصدر التاني.
    // بنجرّب ٧/١٤ الأول عشان نثبت إن الرقم جاي من الإعداد فعلًا، مش من ثابت في الكود.
    D.setSetting('password_policy', JSON.stringify({ partner: 7, staff: 14 }));
    const pub0 = await call(port, 'GET', '/api/public');
    ok(pub0.json.pw_min === 7 && pub0.json.pw_min_staff === 14, '٠) مصدر واحد: /api/public بيتبع الإعداد ٧/١٤ مش ثوابت الكود', pub0.json.pw_min + '/' + pub0.json.pw_min_staff);
    D.setSetting('password_policy', JSON.stringify({ partner: 6, staff: 12 }));

    const pub = await call(port, 'GET', '/api/public');
    ok(pub.status === 200, '١) /api/public بتفتح', pub.status);
    ok(pub.json.pw_min === PWP.minFor('client'), '٢) pw_min === pwpolicy.minFor(client)', pub.json.pw_min + ' vs ' + PWP.minFor('client'));
    ok(pub.json.pw_min_staff === PWP.minFor('staff'), '٣) pw_min_staff === pwpolicy.minFor(staff)', pub.json.pw_min_staff + ' vs ' + PWP.minFor('staff'));
    ok(pub.json.pw_min === 6 && pub.json.pw_min_staff === 12, '٤) القيم من الإعداد ٦/١٢', pub.json.pw_min + '/' + pub.json.pw_min_staff);

    // ٦ حروف يتقبل فعلًا في التسجيل
    const six = await call(port, 'POST', '/api/signup', { kind: 'client', name: 'عميل ستة', phone: '01001112220', password: 'Abc123', client_class: 'فرد', accept_terms: true });
    ok(six.status === 200, '٥) كلمة سر ٦ حروف بتتقبل في /api/signup', six.status + ' ' + six.body.slice(0, 70));
    // ٥ حروف يترفض
    const five = await call(port, 'POST', '/api/signup', { kind: 'client', name: 'عميل خمسة', phone: '01001112221', password: 'Abc12', client_class: 'فرد', accept_terms: true });
    ok(five.status === 400, '٦) كلمة سر ٥ حروف بتترفض', five.status + ' ' + five.body.slice(0, 80));
    ok(/6/.test(five.body), '٧) رسالة الرفض بتقول الحد الأدنى الصح (٦)', five.body.slice(0, 90));

    // الموظف ١٢ — ١١ يترفض
    const st = await call(port, 'POST', '/api/signup', { kind: 'staff', name: 'موظف حداشر', phone: '01001112222', password: 'Abcdefgh123', accept_terms: true });
    ok(st.status === 400, '٨) الموظف بكلمة ١١ حرف بيترفض', st.status + ' ' + st.body.slice(0, 80));

    // مفيش أرقام ثابتة في الويب: اللابل بيقرا من السيرفر
    const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
    ok(!/٨ حروف على الأقل/.test(APP), '٩) [بنيوي] مفيش رقم ثابت ٨ في لابل التسجيل');
    ok(/function pwMinFor\(/.test(APP) && /pw_min_staff/.test(APP), '١٠) [بنيوي] اللابل بيقرا pw_min / pw_min_staff من السيرفر');
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.message)); }
  console.log('\n' + (fail ? 'FAILED ' + fail + '/' + (pass + fail) : 'OK ' + pass + '/' + (pass + fail)));
  try { server.close(); } catch (e) { }
  process.exit(fail ? 1 : 0);
});
