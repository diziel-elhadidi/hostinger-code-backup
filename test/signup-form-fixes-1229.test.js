// ٢٩ ديسمبر ٢٠٢٦: خمس عوائق في فورم التسجيل/صفحة الدخول.
// الفحوص النصّية مكتوب عليها «بنيوي» صريح؛ والسلوكي بيتشغل فعليًا.
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');

let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };
const pick = (name) => { const i = APP.indexOf('function ' + name + '('); if (i < 0) throw new Error('مش لاقي ' + name); const j = APP.indexOf('\n}', i); return APP.slice(i, j + 2); };

// ١) نوع العميل: القيمة في الحالة من الأول (سلوكي على الكود المسحوب)
const signupSrc = pick('showSignup');
const m = signupSrc.match(/const v = \{([^}]*)\}/);
ok(!!m && /client_class:\s*'شركة'/.test(m[1]), '١) نوع العميل له قيمة افتراضية «شركة» في الحالة', m && m[1].slice(0, 80));
const ctx = { AGENT_REF: { get: () => null }, REF_URL: '' };
vm.createContext(ctx); vm.runInContext('var vv = {' + m[1] + '};', ctx);
ok(ctx.vv.client_class === 'شركة' && ctx.vv.accept_terms === false, '٢) القيمة الفعلية بعد التهيئة = شركة', JSON.stringify(ctx.vv.client_class));

// ١ب) الفورم لازم يعرّف err قبل ما يستخدمه — غيابه كان بيرمي ReferenceError والصفحة ترجع للتسويقي
const iErrDecl = signupSrc.indexOf("const err = h('div', { class: 'err' })");
const iErrUse = signupSrc.indexOf('\n      err, h(');
ok(iErrDecl > 0 && iErrUse > iErrDecl, '٢ب) [بنيوي] showSignup بيعرّف err قبل استخدامه', iErrDecl + ' / ' + iErrUse);

// ٢) توضيح الفرق بين نوع الحساب ونوع العميل (بنيوي)
ok(/الشكل القانوني|الفرد تكفيه/.test(signupSrc), '٣) [بنيوي] تحت «نوع العميل» شرح بيوضّح الفرق');

// ٣) الزرارين في صفحة الدخول مش ملزوقين (بنيوي)
const loginSrc = pick('showLogin');
const iGap = APP.indexOf('display:flex;gap:10px;flex-wrap:wrap;justify-content:center;margin:10px 0 4px');
const seg = iGap >= 0 ? APP.slice(iGap, iGap + 600) : '';
// ٢٩ ديسمبر ٢٠٢٦ (قرار محمد): لينك «اطلب رحلة — من غير حساب» اتشال من الشاشة، فالحاوية بقى فيها زرار واحد.
ok(iGap >= 0 && /إنشاء حساب/.test(seg) && !/من غير حساب/.test(seg), '٤) [بنيوي] زرار «إنشاء حساب» جوه حاوية بمسافة (gap) ومفيش «اطلب رحلة من غير حساب»', iGap >= 0 ? 'حاوية موجودة' : 'مفيش حاوية');

// ٤) الشروط: تشيك بوكس إجباري + لينكات (بنيوي + سلوكي)
ok(/type: 'checkbox'[\s\S]{0,200}accept_terms/.test(signupSrc), '٥) [بنيوي] تشيك بوكس موافقة الشروط موجود');
ok(/href: '\/terms'/.test(signupSrc) && /href: '\/privacy'/.test(signupSrc), '٦) [بنيوي] لينكات الشروط والخصوصية موجودة');
ok(/v\.accept_terms !== true/.test(signupSrc) && /accept_terms: v\.accept_terms === true/.test(signupSrc), '٧) [بنيوي] التسجيل بيتوقف لو مفيش موافقة، والموافقة بتتبعت للسيرفر');

// ٥) نص «الحساب موقوف» — سلوكي على السيرفر
const DIR = path.join(os.homedir(), '.dz-test-formfix-1229');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { } } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db.js'));
const { server } = require(path.join(ROOT, 'server.js'));
const post = (port, p, body) => new Promise((resolve, reject) => {
  const data = JSON.stringify(body || {});
  const req = http.request({ host: '127.0.0.1', port, path: p, method: 'POST', headers: { 'Content-Type': 'application/json', 'x-requested-with': 'app' } }, (res) => {
    let b = ''; res.setEncoding('utf8'); res.on('data', (c) => { b += c; }); res.on('end', () => resolve({ status: res.statusCode, body: b }));
  });
  req.on('error', reject); req.write(data); req.end();
});

server.listen(0, '127.0.0.1', async () => {
  const port = server.address().port;
  try {
    // حساب حقيقي بكلمة سر صحيحة، وبعدها نوقفه — عشان نوصل لفحص «موقوف» مش «بيانات غلط»
    const sg = await post(port, '/api/signup', { kind: 'client', name: 'حساب موقوف', phone: '01112223344', password: 'Test12345!', client_class: 'فرد', accept_terms: true });
    const row = D.withTest(() => D.db.prepare("SELECT id FROM users WHERE phone='01112223344'").get());
    D.db.prepare('UPDATE users SET active=0 WHERE id=?').run(row.id);
    const r = await post(port, '/api/login', { username: '01112223344', password: 'Test12345!' });
    ok(r.status === 403, '٨) حساب موقوف ⇒ ٤٠٣', r.status);
    ok(/استنى رسالة التفعيل/.test(r.body) && /info@diziel\.com/.test(r.body), '٩) النص بيقول الحالة والخطوة الجاية (تفعيل · واتساب/إيميل)', r.body.slice(0, 120));
    ok(!/^\{?"?error"?:"?الحساب معطّل\. تواصل مع الشركة/.test(r.body), '١٠) النص القديم «الحساب معطّل. تواصل مع الشركة.» اتشال');
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.message)); }
  console.log('\n' + (fail ? 'FAILED ' + fail + '/' + (pass + fail) : 'OK ' + pass + '/' + (pass + fail)));
  try { server.close(); } catch (e) { }
  process.exit(fail ? 1 : 0);
});
