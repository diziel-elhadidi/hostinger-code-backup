// UJ-CLIENT-01 — «إنشاء الحساب» (عميل): الشيت «خطة الإقفال — الشيت النضيف» صف ٢٣٣٠.
// شرط الخلص: نوع الحساب (عميل) + الاسم + الموبايل + الباسورد، الحقول كلها موجودة وبتتحقق،
//            ونوع الحساب بيتحدد صح، والتسجيل بيكمل من غير خطأ.
// ٣١ ديسمبر ٢٠٢٦ — اللي اتبني في البند:
//   • الرقم القومي بقى حقل إجباري للعميل الفرد على الشاشة وعلى السيرفر (قاعدة محمد: الرقم القومي إجباري
//     لكل شخص طبيعي — persons.js قرار ٢٠٢٦-١٢-١٠). العميل الشركة بيتعرف بالسجل التجاري وبطاقة المسؤول.
//   • الرقم بيتحفظ على signups وparties، والطرف بيتسجل كشخص في persons ويتربط بيه (persons.linkAfterInsert).
//   • التحقق قبل الفتح: التسجيل بيفضل «بانتظار المراجعة» والطرف «بانتظار الموافقة»، وبوابة الهوية
//     (idverify) بتطلب بطاقة الرقم القومي للفرد قبل التفعيل.
// الدليل المطلوب في الشيت: التيست ده بيمر + سكرين من شاشة التسجيل على تيست.
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-uj-client-01');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
process.env.DIZIEL_OTP_ECHO_FILE = path.join(DIR, 'otp.txt');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { } } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db.js'));
const { server } = require(path.join(ROOT, 'server.js'));
server.listen = (p, h, cb) => { setImmediate(cb); return server; };
const _inproc = require('./_inproc')(server);
const IDV = require(path.join(ROOT, 'idverify.js'));

let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };
const signup = (body) => _inproc('POST', '/api/signup', { body });
// صفوف التيست (is_test=1) مخفية ورا فلتر التيست — القراءة بتلف بـwithTest زي شاشة الإدارة
const db1 = (sql, ...a) => D.withTest(() => D.db.prepare(sql).get(...a));
const NID = '29812310101234';   // ١٤ رقم

server.listen(0, '127.0.0.1', async () => {
  try {
    // ===== ١) التسجيل الكامل: كل الحقول موجودة وبتمشي =====
    const r = await signup({ kind: 'client', name: 'عميل البند', phone: '01001119001', password: 'Abc12345', client_class: 'فرد', national_id: NID, email: 'ujclient01@example.com', accept_terms: true });
    ok(r.status === 200 && r.json && r.json.ok === true, '١) التسجيل بالحقول الأربعة + الرقم القومي بيرجع ٢٠٠', r.status + ' ' + String(r.body).slice(0, 160));
    // قرار محمد ٣١ ديسمبر ٢٠٢٦: الإيميل إجباري — الرد بيطلب كود تأكيد قبل أي جلسة.
    ok(r.json && r.json.need_email_otp === true, '٢) الرد بيطلب كود تأكيد على الإيميل (الإيميل إجباري — قرار ٣١ ديسمبر)', r.json && JSON.stringify(r.json));
    const ck = (x) => { const h = (x && x.headers) || {}; const v = h['set-cookie'] || h['Set-Cookie'] || []; return (Array.isArray(v) ? v : [v]).map((c) => String(c).split(';')[0]).join('; '); };
    const otpCode = (() => { try { const ls = fs.readFileSync(path.join(DIR, 'otp.txt'), 'utf8').split('\n').filter(Boolean); for (let i = ls.length - 1; i >= 0; i--) { const f = ls[i].split(' '); if (f[0] === '01001119001') return f[2]; } } catch (e) { } return null; })();
    ok(/^\d{6}$/.test(String(otpCode || '')), '٣أ) كود التحقق اتبعت فعلًا على الإيميل (٦ أرقام في سجل الإرسال)', String(otpCode));
    const vr = await _inproc('POST', '/api/signup/verify', { cookie: ck(r), body: { phone: '01001119001', code: otpCode } });
    ok(vr.status === 200 && !!ck(vr), '٣) بعد كود الإيميل التسجيل بيفتح جلسة (مش رجوع للدخول)', vr.status + ' ' + String(vr.body).slice(0, 140));

    // ===== ٢) نوع الحساب بيتحدد صح =====
    const u = db1('SELECT * FROM users WHERE username=?', '01001119001');
    ok(!!u, '٤) الحساب اتعمل باسم الموبايل (اسم المستخدم)', u && u.username);
    ok(u && u.role === 'portal', '٥) نوع الحساب عميل = دور البوابة (portal) مش ستاف ولا أدمن', u && u.role);
    let perms = {}; try { perms = JSON.parse((u && u.perms) || '{}'); } catch (e) { }
    ok(perms.kind === 'client', '٦) نوع الحساب محفوظ على الحساب نفسه (perms.kind=client)', JSON.stringify(perms).slice(0, 120));
    const p = db1('SELECT * FROM parties WHERE code=?', u && u.party);
    ok(p && p.type === 'عميل مباشر', '٧) الطرف اتعمل نوعه «عميل مباشر»', p && p.type);
    ok(p && p.client_class === 'فرد', '٨) تصنيف العميل «فرد» محفوظ على الطرف', p && p.client_class);

    // ===== ٣) الرقم القومي: إجباري، بيتحقق، وبيتحفظ =====
    ok(p && p.national_id === NID, '٩) الرقم القومي محفوظ على الطرف', p && p.national_id);
    const sg = db1('SELECT * FROM signups WHERE user_id=?', u && u.id);
    ok(sg && sg.national_id === NID, '١٠) الرقم القومي محفوظ على طلب التسجيل', sg && sg.national_id);
    ok(sg && sg.status === 'بانتظار المراجعة', '١١) طلب التسجيل بيفضل «بانتظار المراجعة» (التحقق قبل الفتح)', sg && sg.status);
    ok(p && p.approval === 'بانتظار الموافقة', '١٢) الطرف بيفضل «بانتظار الموافقة» لحد المراجعة', p && p.approval);
    let person = null; try { person = db1('SELECT * FROM persons WHERE national_id=?', NID); } catch (e) { }
    ok(!!person, '١٣) الشخص اتسجل في سجل الأشخاص بنفس الرقم القومي', person && person.code);
    let link = null; try { link = db1("SELECT * FROM person_links WHERE entity_type='parties' AND entity_code=?", String(u && u.party)); } catch (e) { }
    ok(!!link && person && link.person_code === person.code, '١٤) الطرف مربوط بالشخص (كيانات متعددة لنفس الشخص)', link && JSON.stringify(link).slice(0, 120));

    // ===== ٤) الحقول بتتحقق (رفض واضح، مش ٥٠٠) =====
    const noNid = await signup({ kind: 'client', name: 'عميل بلا رقم', phone: '01001119002', password: 'Abc12345', client_class: 'فرد', accept_terms: true });
    ok(noNid.status === 400 && /الرقم القومي/.test(String(noNid.body)), '١٥) عميل فرد من غير رقم قومي = ٤٠٠ برسالة بتسمّي الرقم القومي', noNid.status + ' ' + String(noNid.body).slice(0, 120));
    const shortNid = await signup({ kind: 'client', name: 'عميل رقم ناقص', phone: '01001119003', password: 'Abc12345', client_class: 'فرد', national_id: '2981231010123', accept_terms: true });
    ok(shortNid.status === 400 && /١٤/.test(String(shortNid.body)), '١٦) رقم قومي ١٣ رقم = ٤٠٠ برسالة بتقول ١٤', shortNid.status + ' ' + String(shortNid.body).slice(0, 120));
    const arNid = await signup({ kind: 'client', name: 'عميل أرقام عربية', phone: '01001119004', password: 'Abc12345', client_class: 'فرد', national_id: '٢٩٨١٢٣١٠١٠١٢٣٤', email: 'ujclient01.ar@example.com', accept_terms: true });
    ok(arNid.status === 200, '١٧) الرقم القومي بالأرقام العربية بيتقبل ويتطبع (نفس اللي الشاشة بتبعته)', arNid.status + ' ' + String(arNid.body).slice(0, 120));
    const arRow = db1('SELECT national_id FROM signups WHERE user_id=(SELECT id FROM users WHERE username=?)', '01001119004');
    ok(arRow && arRow.national_id === NID, '١٨) الرقم العربي اتحول لأرقام إنجليزي في القاعدة', arRow && arRow.national_id);

    const noKind = await signup({ name: 'بلا نوع', phone: '01001119005', password: 'Abc12345' });
    ok(noKind.status === 400 && /نوع الحساب/.test(String(noKind.body)), '١٩) من غير نوع حساب = ٤٠٠ «اختر نوع الحساب»', noKind.status + ' ' + String(noKind.body).slice(0, 100));
    const shortName = await signup({ kind: 'client', name: 'أب', phone: '01001119006', password: 'Abc12345', client_class: 'فرد', national_id: NID, accept_terms: true });
    ok(shortName.status === 400 && /الاسم/.test(String(shortName.body)), '٢٠) اسم أقل من ٣ حروف = ٤٠٠', shortName.status + ' ' + String(shortName.body).slice(0, 100));
    const badPhone = await signup({ kind: 'client', name: 'عميل رقم غلط', phone: '12345', password: 'Abc12345', client_class: 'فرد', national_id: NID, accept_terms: true });
    ok(badPhone.status === 400 && /الموبايل/.test(String(badPhone.body)), '٢١) موبايل مش مصري = ٤٠٠ برسالة عن الموبايل', badPhone.status + ' ' + String(badPhone.body).slice(0, 100));
    const weakPw = await signup({ kind: 'client', name: 'عميل باسورد ضعيف', phone: '01001119007', password: '123', client_class: 'فرد', national_id: NID, accept_terms: true });
    ok(weakPw.status === 400, '٢٢) باسورد أقصر من سياسة العميل = ٤٠٠', weakPw.status + ' ' + String(weakPw.body).slice(0, 100));
    const dupPhone = await signup({ kind: 'client', name: 'نفس الموبايل', phone: '01001119001', password: 'Abc12345', client_class: 'فرد', national_id: NID, accept_terms: true });
    ok(dupPhone.status === 400 && /حساب بالفعل/.test(String(dupPhone.body)), '٢٣) نفس الموبايل تاني = ٤٠٠ «له حساب بالفعل»', dupPhone.status + ' ' + String(dupPhone.body).slice(0, 100));

    // ===== ٥) الشركة: السجل التجاري مش رقم قومي — مفيش فرض للرقم =====
    const comp = await signup({ kind: 'client', name: 'شركة النقل', phone: '01001119008', password: 'Abc12345', client_class: 'شركة', email: 'ujclient01.co@example.com', accept_terms: true });
    ok(comp.status === 200, '٢٤) عميل شركة من غير رقم قومي بيسجل (أوراقه سجل تجاري + بطاقة المسؤول بعد كده)', comp.status + ' ' + String(comp.body).slice(0, 120));

    // ===== ٦) بوابة الهوية: الفرد محتاج بطاقة الرقم القومي قبل التفعيل =====
    const need = IDV.requirements('client', 'فرد');
    ok(need.includes(IDV.NID), '٢٥) متطلبات التحقق للعميل الفرد فيها بطاقة الرقم القومي', JSON.stringify(need));
    const st = IDV.status('client', 'فرد', []);
    ok(st.ok === false && st.missing.includes(IDV.NID), '٢٦) قبل رفع البطاقة: التحقق ناقص وباسم المستند', JSON.stringify(st));

    // ===== ٧) الشاشة: الحقول الأربعة + الرقم القومي موجودين وبيتبعتوا =====
    const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
    ok(/fld\('رقم الموبايل \*'/.test(app), '٢٧) [بنيوي] شاشة التسجيل فيها حقل الموبايل', '');
    ok(/fld\(pwLabelFor\(kind, S\.pub\)/.test(app), '٢٨) [بنيوي] شاشة التسجيل فيها حقل كلمة المرور', '');
    ok(/fld\(APPS\[kind\]\.name \+ ' \*'/.test(app), '٢٩) [بنيوي] شاشة التسجيل فيها حقل الاسم', '');
    ok(/fld\(v\.client_class === 'فرد' \? 'الرقم القومي \*'/.test(app), '٣٠) [بنيوي] شاشة التسجيل فيها حقل الرقم القومي (إجباري للفرد)', '');
    ok(/national_id: kind === 'client' \? \(v\.national_id \|\| undefined\)/.test(app), '٣١) [بنيوي] الشاشة بتبعت الرقم القومي في جسم التسجيل', '');
    ok(/fld\('نوع الحساب'/.test(app), '٣٢) [بنيوي] شاشة التسجيل فيها اختيار نوع الحساب', '');
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.message)); }
  console.log('\n' + (fail ? 'FAILED ' + fail + '/' + (pass + fail) : 'OK ' + pass + '/' + (pass + fail)));
  try { server.close(); } catch (e) { }
  process.exit(fail ? 1 : 0);
});
