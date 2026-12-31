// ITEM: UJ-VENDOR-08 · UJ-VENDOR-05
'use strict';
// ============================================================================
// UJ-CLIENT-01 · UJ-AGENT-02 · UJ-VENDOR-05 · UJ-VENDOR-08
//   التسجيل: حساب العميل، حساب الوكيل، مزود الخدمة (الدور الرابع)، ومستنداته
//   node test/uj-reg-20261221.test.js
// بيشتغل على قاعدة فاضية في .testdata-ujreg — مش على تيست ولا برود.
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata-ujreg');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';
// كود التحقق بالإيميل بيتكتب في ملف بدل ما يتبعت — نفس طريق التيست في emailauth.js
process.env.DIZIEL_OTP_ECHO_FILE = path.join(DIR, 'otp-echo.log');

let egPath = null; try { egPath = require.resolve('../envguard'); } catch (e) { egPath = null; }
if (egPath) require.cache[egPath] = {
  id: egPath, filename: egPath, loaded: true,
  exports: {
    ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW',
    assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
    envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
  },
};

const D = require('../db');
const OB = require('../onboard');
const M = require('../meta');
const AG = require('../agent');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); pass++; console.log('✓ ' + label); } catch (e) { fail++; console.log('✗ ' + label + ' — ' + e.message); } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };
const eq = (a, b, m) => ok(String(a) === String(b), (m || '') + ' — متوقع ' + b + ' · طلع ' + a);

// ---------- استدعاء مسار التسجيل العام من غير سيرفر ----------
class HttpErr extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const bad = (m) => { const e = new Error(m); e.status = 400; throw e; };
const mkRes = () => ({ headers: {}, writeHead() { }, end() { } });
let out = null;
const send = (res, status, body) => { out = { status, body }; return true; };

async function call(p, method, body, ip) {
  out = null;
  try {
    await OB.publicRoute({
      req: { headers: {}, socket: { remoteAddress: ip || '10.0.0.1' }, headers: { host: 'test.local' } },
      res: mkRes(), p, method, send,
      readBody: async () => body || {},
      bad, HttpErr, ip: ip || '10.0.0.1',
      newSession: () => 'sess=1', staffGoogle: null,
    });
    return out || { status: 0, body: null };
  } catch (e) { return { status: e.status || 500, body: { error: e.message }, threw: true }; }
}

const pw = 'Str0ngPassw0rd-2026x';
let n = 0;
const nextPhone = () => '010' + String(20000000 + (++n)).slice(0, 8);
const nextMail = () => 'u' + (++n) + '@example.com';

function signupBody(over) {
  return Object.assign({ kind: 'client', name: 'حساب تجربة', phone: nextPhone(), email: nextMail(), password: pw, marketing: true, heard_from: 'واتساب' }, over || {});
}

(async () => {
  // ================= UJ-CLIENT-01 =================
  console.log('\n— UJ-CLIENT-01 إنشاء حساب العميل —');

  await t('UJ-CLIENT-01 الحقل المخفي للروبوت: بيرد نجاح من غير ما يعمل حساب', async () => {
    const before = D.db.prepare('SELECT COUNT(*) c FROM users').get().c;
    const r = await call(['signup'], 'POST', signupBody({ website: 'http://spam.example' }), '10.9.0.1');
    eq(r.status, 200, 'رد الروبوت');
    ok(r.body && r.body.ok === true, 'الرد لازم يكون ok بس');
    eq(D.db.prepare('SELECT COUNT(*) c FROM users').get().c, before, 'عدد الحسابات ما اتغيرش');
  });

  await t('UJ-CLIENT-01 اسم قصير وكلمة مرور قصيرة وإيميل غلط بيترفضوا', async () => {
    let r = await call(['signup'], 'POST', signupBody({ name: 'م' }), '10.9.0.2');
    eq(r.status, 400, 'اسم قصير'); ok(/الاسم/.test(r.body.error), 'رسالة الاسم: ' + r.body.error);
    r = await call(['signup'], 'POST', signupBody({ password: '123456' }), '10.9.0.3');
    eq(r.status, 400, 'كلمة مرور قصيرة'); ok(/كلمة المرور/.test(r.body.error), 'رسالة كلمة المرور: ' + r.body.error);
    r = await call(['signup'], 'POST', signupBody({ email: 'not-an-email' }), '10.9.0.4');
    eq(r.status, 400, 'إيميل غلط'); ok(/إيميل/.test(r.body.error), 'رسالة الإيميل: ' + r.body.error);
  });

  await t('UJ-CLIENT-01 التسجيل بيحفظ «عرفتنا منين» وموافقة التسويق ويصدر كود الإحالة', async () => {
    const b = signupBody({ heard_from: 'شريك / صديق' });
    const r = await call(['signup'], 'POST', b, '10.9.0.5');
    eq(r.status, 200, 'التسجيل');
    ok(r.body && r.body.need_email_otp === true, 'لازم يطلب كود تأكيد الإيميل قبل أي جلسة');
    const u = D.db.prepare('SELECT * FROM users WHERE phone=?').get(b.phone);
    ok(!!u, 'الحساب اتعمل');
    const s = D.db.prepare('SELECT * FROM signups WHERE user_id=?').get(u.id);
    eq(s.heard_from, 'شريك / صديق', '«عرفتنا منين» محفوظ');
    eq(s.src_channel, 'شريك', 'قناة المصدر اتطبعت');
    eq(s.marketing_ok, 1, 'موافقة التسويق محفوظة');
    ok(!!u.my_code, 'كود الإحالة اتصدر للحساب الجديد: ' + u.my_code);
  });

  await t('UJ-CLIENT-01 كود إحالة غلط بيمنع إنشاء الحساب', async () => {
    const b = signupBody({ ref_code: 'ZZZZ9999' });
    const r = await call(['signup'], 'POST', b, '10.9.0.6');
    eq(r.status, 400, 'كود إحالة غلط');
    ok(!D.db.prepare('SELECT 1 x FROM users WHERE phone=?').get(b.phone), 'ما ينفعش يتعمل حساب بكود غلط');
  });

  await t('UJ-CLIENT-01 حد ٨ حسابات في الساعة لكل عنوان — التاسع بيترفض 429', async () => {
    const ip = '10.9.1.1';
    for (let i = 0; i < 8; i++) {
      const r = await call(['signup'], 'POST', signupBody({ name: 'حساب رقم ' + (i + 1) }), ip);
      eq(r.status, 200, 'تسجيل رقم ' + (i + 1));
    }
    const r9 = await call(['signup'], 'POST', signupBody({ name: 'حساب رقم تسعة' }), ip);
    eq(r9.status, 429, 'التسجيل التاسع من نفس العنوان');
    ok(/محاولات كثيرة/.test(r9.body.error), 'رسالة الحد: ' + r9.body.error);
  });

  // ================= UJ-AGENT-02 =================
  console.log('\n— UJ-AGENT-02 تسجيل الوكيل —');

  await t('UJ-AGENT-02 الوكيل لازم يكتب المحافظة والمنطقة', async () => {
    const r = await call(['signup'], 'POST', signupBody({ kind: 'agent', contact: AG.TRACKS[0] }), '10.9.2.1');
    eq(r.status, 400, 'من غير عنوان');
    ok(/المحافظة والمنطقة/.test(r.body.error), 'رسالة العنوان: ' + r.body.error);
  });

  await t('UJ-AGENT-02 مجال الوكالة إلزامي ومن المسارات التلاتة', async () => {
    eq(AG.TRACKS.length, 3, 'عدد مسارات الوكالة');
    const r = await call(['signup'], 'POST', signupBody({ kind: 'agent', address: 'الجيزة — الهرم', contact: 'مسار مخترع' }), '10.9.2.2');
    eq(r.status, 400, 'مجال غلط');
    ok(/مجال الوكالة/.test(r.body.error), 'رسالة المجال: ' + r.body.error);
  });

  await t('UJ-AGENT-02 الوكيل بيتسجل بمجاله ومستنداته (بطاقة + سجل تجاري + بطاقة ضريبية)', async () => {
    const b = signupBody({ kind: 'agent', address: 'الجيزة — الهرم', contact: AG.TRACKS[1] });
    const r = await call(['signup'], 'POST', b, '10.9.2.3');
    eq(r.status, 200, 'تسجيل الوكيل');
    const u = D.db.prepare('SELECT * FROM users WHERE phone=?').get(b.phone);
    const s = D.db.prepare('SELECT * FROM signups WHERE user_id=?').get(u.id);
    eq(s.kind, 'agent', 'النوع وكيل');
    eq(s.contact, AG.TRACKS[1], 'مجال الوكالة محفوظ');
    eq(s.address, 'الجيزة — الهرم', 'المحافظة والمنطقة محفوظة');
    const docs = D.db.prepare('SELECT title FROM signup_docs WHERE signup_id=? ORDER BY id').all(s.id).map((x) => x.title);
    ok(docs.includes('السجل التجاري') && docs.includes('البطاقة الضريبية') && docs.includes('بطاقة الرقم القومي'), 'مستندات الوكيل: ' + docs.join(' · '));
  });

  // ================= UJ-VENDOR-05 =================
  console.log('\n— UJ-VENDOR-05 مزود الخدمة: الدور الرابع —');

  await t('UJ-VENDOR-05 أنواع الحساب بتيجي من السيرفر وفيهم «مزود خدمة»', async () => {
    const r = await call(['signup', 'options'], 'GET', null, '10.9.3.1');
    eq(r.status, 200, 'قراءة الأنواع');
    const types = (r.body.partner_types || []).map((x) => x.key);
    eq(types.length, 4, 'عدد أنواع تطبيق الشريك');
    ok(types.includes('owner') && types.includes('agent') && types.includes('driver') && types.includes('service_provider'), 'الأنواع: ' + types.join(' · '));
    const sp = r.body.partner_types.find((x) => x.key === 'service_provider');
    eq(sp.kind, 'supplier', 'مزود الخدمة بيتسجل مورد');
    eq(sp.supplier_class, 'خدمة', 'تصنيفه «خدمة»');
    ok(sp.ar === 'مزود خدمة' && sp.en === 'Service provider', 'الاسم عربي وإنجليزي');
    ok((r.body.supplier_classes || []).some((c) => c.key === 'خدمة'), 'تصنيف «خدمة» في القايمة');
    ok((r.body.provider_specialties || []).length >= 6, 'تخصصات مزود الخدمة من نفس المصدر');
    eq((r.body.tracks || []).length, 3, 'مسارات الوكالة التلاتة في نفس النداء');
  });

  await t('UJ-VENDOR-05 مزود الخدمة لازم يختار تخصصه', async () => {
    const r = await call(['signup'], 'POST', signupBody({ kind: 'supplier', supplier_class: 'خدمة' }), '10.9.3.2');
    eq(r.status, 400, 'من غير تخصص');
    ok(/تخصص مزود الخدمة/.test(r.body.error), 'رسالة التخصص: ' + r.body.error);
  });

  // ================= UJ-VENDOR-08 =================
  console.log('\n— UJ-VENDOR-08 مستندات مزود الخدمة —');

  await t('UJ-VENDOR-08 مستندات المزود سجل تجاري وبطاقة ضريبية بس — مش مستندات ناقل', async () => {
    const spec = M.FIXED.provider_specialties[0];
    const b = signupBody({ kind: 'supplier', supplier_class: 'خدمة', provider_specialty: spec });
    const r = await call(['signup'], 'POST', b, '10.9.4.1');
    eq(r.status, 200, 'تسجيل المزود');
    const u = D.db.prepare('SELECT * FROM users WHERE phone=?').get(b.phone);
    const s = D.db.prepare('SELECT * FROM signups WHERE user_id=?').get(u.id);
    eq(s.supplier_class, 'خدمة', 'التصنيف محفوظ');
    eq(s.provider_specialty, spec, 'التخصص محفوظ');
    const docs = D.db.prepare('SELECT title FROM signup_docs WHERE signup_id=? ORDER BY id').all(s.id).map((x) => x.title);
    eq(docs.length, 2, 'عدد مستندات المزود: ' + docs.join(' · '));
    ok(docs.includes('السجل التجاري') && docs.includes('البطاقة الضريبية'), 'مستنداته: ' + docs.join(' · '));
    ok(!docs.some((d) => /رخصة عربية|التأمين|وش السواق/.test(d)), 'مافيش مستندات ناقل على مزود الخدمة');
  });

  await t('UJ-VENDOR-08 مورد الأسطول لسه مستنداته الخمسة زي ما هي', async () => {
    const b = signupBody({ kind: 'supplier', supplier_class: 'عام' });
    const r = await call(['signup'], 'POST', b, '10.9.4.2');
    eq(r.status, 200, 'تسجيل مورد عام');
    const u = D.db.prepare('SELECT * FROM users WHERE phone=?').get(b.phone);
    const s = D.db.prepare('SELECT * FROM signups WHERE user_id=?').get(u.id);
    const docs = D.db.prepare('SELECT title FROM signup_docs WHERE signup_id=? ORDER BY id').all(s.id).map((x) => x.title);
    eq(docs.length, 5, 'مستندات المورد: ' + docs.join(' · '));
    ok(docs.some((d) => /رخصة عربية/.test(d)), 'رخصة العربية مطلوبة من المورد');
  });

  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' — تسجيل: ' + pass + ' نجح · ' + fail + ' فشل');
  fs.rmSync(DIR, { recursive: true, force: true });
  process.exit(fail ? 1 : 0);
})();
