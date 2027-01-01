'use strict';
// ============================================================================
// UJ-VR-01 — تسجيل كل نوع حساب (عميل فرد/شركة · مورد عام/فرد/خدمة · سائق · وكيل)
//   node test/uj-vr-01-all-kinds.test.js
//
// الشرط اللي البند بيقيسه: التسجيل الذاتي بيفتح لكل نوع حساب، وكل نوع بياخد
// بياناته الإجبارية الصح، والحساب/طلب التسجيل/خانات المستندات بيتعملوا بالنوع الصح،
// والمدخل الناقص بيترفض برسالة مفهومة بدل ٥٠٠ أو حساب ناقص.
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-vr01');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
process.env.DIZIEL_OTP_ECHO_FILE = path.join(DIR, 'otp.txt');
process.env.ADMIN_PASSWORD = 'Vr01!pass1234'; process.env.FEATURE_2FA = '0';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db.js'));
const { server } = require(path.join(ROOT, 'server.js'));
server.listen = (p, h, cb) => { setImmediate(cb); return server; };
const _inproc = require('./_inproc')(server);

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 300) : '')); } };

let ipN = 0;
const post = (url, body) => _inproc('POST', url, { body, ip: '10.7.' + (++ipN) + '.1' });
const row = (sql, ...a) => D.db.prepare(sql).get(...a);
const all = (sql, ...a) => D.db.prepare(sql).all(...a);
const signupOf = (uid) => row('SELECT * FROM signups WHERE user_id=? ORDER BY id DESC LIMIT 1', uid);
const userRow = (email) => row('SELECT * FROM users WHERE lower(email)=? ORDER BY id DESC LIMIT 1', email);
const docTitles = (sid) => all('SELECT title, optional FROM signup_docs WHERE signup_id=?', sid).map((r) => r.title);

const PW = 'Passw0rd!x';
const base = { accept_terms: true, password: PW };

(async () => {
try {
  // ---------- ١) قايمة أنواع الحساب من السيرفر ----------
  const opt = await _inproc('GET', '/api/signup/options', {});
  const kinds = ((opt.json || {}).kinds || []).map((k) => k.kind);
  ok(opt.status === 200 && ['client', 'supplier', 'driver', 'agent'].every((k) => kinds.includes(k)), '١) الخيارات فيها الأربع أنواع (عميل · مورد · سائق · وكيل)', JSON.stringify(kinds));
  ok(((opt.json || {}).partner_types || []).length === 4, '٢) أنواع تطبيق الشريك أربعة (مالك · وكيل · سائق · مزود خدمة)');
  ok(((opt.json || {}).client_classes || []).some((c) => c.key === 'فرد') && ((opt.json || {}).client_classes || []).some((c) => c.key === 'شركة'), '٣) نوع العميل (فرد · شركة) جاي من السيرفر');

  // ---------- ٢) عميل فرد: الرقم القومي إجباري ----------
  const c1 = await post('/api/signup', Object.assign({}, base, { kind: 'client', name: 'عميل فرد تجريبي', phone: '01010000001', email: 'vr01-ind@example.test', client_class: 'فرد', national_id: '29001011234567' }));
  ok(c1.status === 200 && c1.json && c1.json.need_email_otp === true, '٤) عميل فرد اتسجل وبعت كود إيميل (مفيش جلسة قبل التأكيد)', JSON.stringify(c1.json).slice(0, 200));
  const u1 = userRow('vr01-ind@example.test'), s1 = u1 ? signupOf(u1.id) : null;
  ok(!!u1 && u1.role === 'portal', '٥) حساب العميل اتعمل بدور «بوابة»', u1 && u1.role);
  ok(!!s1 && s1.kind === 'client' && s1.client_class === 'فرد', '٦) صف التسجيل بنوع client وتصنيف «فرد»', s1 && s1.kind + '/' + s1.client_class);
  ok(!!s1 && s1.national_id === '29001011234567', '٧) الرقم القومي محفوظ على صف التسجيل', s1 && s1.national_id);
  const p1 = u1 && u1.party ? D.withTest(() => row('SELECT * FROM parties WHERE code=?', u1.party)) : null;
  ok(!!p1 && p1.national_id === '29001011234567', '٨) الرقم القومي محفوظ على الطرف نفسه (مش التسجيل بس)', p1 && p1.national_id);
  const d1 = s1 ? docTitles(s1.id) : [];
  ok(d1.includes('بطاقة الرقم القومي') && d1.length === 3, '٩) خانات مستندات العميل الفرد (رقم قومي إجباري + سجل/ضريبة اختياري)', d1.join(' · '));

  // ---------- ٣) عميل شركة: مفيش رقم قومي ----------
  const c2 = await post('/api/signup', Object.assign({}, base, { kind: 'client', name: 'شركة تجريبية للنقل', phone: '01010000002', email: 'vr01-co@example.test', client_class: 'شركة' }));
  const u2 = userRow('vr01-co@example.test'), s2 = u2 ? signupOf(u2.id) : null;
  const p2 = u2 && u2.party ? D.withTest(() => row('SELECT * FROM parties WHERE code=?', u2.party)) : null;
  ok(c2.status === 200 && !!p2 && p2.client_class === 'شركة', '١٠) عميل شركة اتسجل من غير رقم قومي والتصنيف محفوظ على الطرف', c2.status + ' ' + (p2 && p2.client_class));
  const d2c = s2 ? docTitles(s2.id) : [];
  ok(d2c.length === 6 && d2c.includes('السجل التجاري') && d2c.includes('بطاقة الرقم القومي للمسؤول'), '١٠-ب) مستندات العميل الشركة (سجل تجاري + بطاقة المسؤول + عقد الخدمة)', d2c.join(' · '));

  // ---------- ٤) مورد عام / فرد / مزود خدمة ----------
  const sp1 = await post('/api/signup', Object.assign({}, base, { kind: 'supplier', name: 'مورد عام تجريبي', phone: '01010000003', email: 'vr01-sup@example.test', supplier_class: 'عام' }));
  const us1 = userRow('vr01-sup@example.test'), ss1 = us1 ? signupOf(us1.id) : null;
  ok(sp1.status === 200 && !!ss1 && ss1.supplier_class === 'عام', '١١) مورد «عام» اتسجل', sp1.status + ' ' + (ss1 && ss1.supplier_class));
  ok(!!userRow('vr01-sup@example.test'), '١٢) حساب المورد اتعمل (role=applicant قبل الاعتماد)', (userRow('vr01-sup@example.test') || {}).role);

  const sp2 = await post('/api/signup', Object.assign({}, base, { kind: 'supplier', name: 'مزود خدمة تجريبي', phone: '01010000004', email: 'vr01-svc@example.test', supplier_class: 'خدمة', provider_specialty: 'زيوت' }));
  const us2 = userRow('vr01-svc@example.test'), ss2 = us2 ? signupOf(us2.id) : null;
  const d2 = ss2 ? docTitles(ss2.id) : [];
  ok(sp2.status === 200 && !!ss2 && ss2.provider_specialty === 'زيوت', '١٣) مزود خدمة اتسجل بتخصصه', sp2.status + ' ' + (ss2 && ss2.provider_specialty));
  ok(d2.length === 2 && d2.includes('السجل التجاري') && d2.includes('البطاقة الضريبية'), '١٤) مستندات مزود الخدمة خفيفة (سجل تجاري + بطاقة ضريبية بس)', d2.join(' · '));

  // ---------- ٥) سائق ----------
  const dv = await post('/api/signup', Object.assign({}, base, { kind: 'driver', name: 'سائق تجريبي', phone: '01010000005', email: 'vr01-drv@example.test' }));
  const ud = userRow('vr01-drv@example.test'), sd = ud ? signupOf(ud.id) : null;
  ok(dv.status === 200 && !!sd && sd.kind === 'driver', '١٥) سائق اتسجل', dv.status + ' ' + (sd && sd.kind));
  const dd = sd ? docTitles(sd.id) : [];
  ok(dd.includes('رخصة القيادة') && dd.includes('بطاقة الرقم القومي'), '١٦) خانات مستندات السائق (رخصة قيادة + رقم قومي + الإجباري)', dd.join(' · '));
  const dOpt = sd ? all('SELECT title FROM signup_docs WHERE signup_id=? AND optional=1', sd.id).map((r) => r.title) : [];
  ok(dOpt.includes('تصريح دخول') && dOpt.includes('تأشيرة'), '١٦-ب) مستندات السائق الاختيارية معلّمة «اختياري» (مش بتعطّل التفعيل)', dOpt.join(' · '));

  // ---------- ٦) وكيل: مجال الوكالة + المحافظة ----------
  const ag = await post('/api/signup', Object.assign({}, base, { kind: 'agent', name: 'وكيل تجريبي', phone: '01010000006', email: 'vr01-agt@example.test', address: 'القاهرة - مدينة نصر', contact: 'استقطاب سائقين وملاك فقط' }));
  const ua = userRow('vr01-agt@example.test'), sa = ua ? signupOf(ua.id) : null;
  ok(ag.status === 200 && !!sa && sa.kind === 'agent', '١٧) وكيل اتسجل بمجال وكالة صحيح', ag.status + ' ' + (sa && sa.kind));
  const da = sa ? docTitles(sa.id) : [];
  ok(da.length === 5 && da.includes('السجل التجاري'), '١٧-ب) مستندات الوكيل (رقم قومي + سجل + ضريبة + عقد وكالة + تعهد)', da.join(' · '));

  // ---------- ٧) الرفض المفهوم للمدخل الناقص (٤٠٠ مش ٥٠٠) ----------
  const r1 = await post('/api/signup', Object.assign({}, base, { kind: 'client', name: 'بدون تصنيف', phone: '01010000007', email: 'vr01-r1@example.test', national_id: '29001011234567' }));
  ok(r1.status === 400 && /نوع العميل/.test((r1.json || {}).error || ''), '١٨) عميل من غير تصنيف (فرد/شركة) = ٤٠٠ برسالة واضحة', r1.status + ' ' + ((r1.json || {}).error || ''));
  const r2 = await post('/api/signup', Object.assign({}, base, { kind: 'client', name: 'بدون رقم قومي', phone: '01010000008', email: 'vr01-r2@example.test', client_class: 'فرد' }));
  ok(r2.status === 400 && /الرقم القومي/.test((r2.json || {}).error || ''), '١٩) عميل فرد من غير رقم قومي = ٤٠٠', r2.status + ' ' + ((r2.json || {}).error || ''));
  const r3 = await post('/api/signup', Object.assign({}, base, { kind: 'client', name: 'رقم قومي ناقص', phone: '01010000009', email: 'vr01-r3@example.test', client_class: 'فرد', national_id: '1234' }));
  ok(r3.status === 400 && /١٤/.test((r3.json || {}).error || ''), '٢٠) رقم قومي مش ١٤ رقم = ٤٠٠', r3.status + ' ' + ((r3.json || {}).error || ''));
  const r4 = await post('/api/signup', Object.assign({}, base, { kind: 'supplier', name: 'مزود خدمة بلا تخصص', phone: '01010000010', email: 'vr01-r4@example.test', supplier_class: 'خدمة' }));
  ok(r4.status === 400 && /تخصص/.test((r4.json || {}).error || ''), '٢١) مزود خدمة من غير تخصص = ٤٠٠', r4.status + ' ' + ((r4.json || {}).error || ''));
  const r5 = await post('/api/signup', Object.assign({}, base, { kind: 'agent', name: 'وكيل بلا مجال', phone: '01010000011', email: 'vr01-r5@example.test', address: 'الجيزة' }));
  ok(r5.status === 400 && /مجال الوكالة/.test((r5.json || {}).error || ''), '٢٢) وكيل من غير مجال وكالة = ٤٠٠', r5.status + ' ' + ((r5.json || {}).error || ''));
  const r6 = await post('/api/signup', Object.assign({}, base, { kind: 'client', name: 'رقم مكرر', phone: '01010000001', email: 'vr01-r6@example.test', client_class: 'فرد', national_id: '29001011234567' }));
  ok(r6.status === 400 && /حساب بالفعل/.test((r6.json || {}).error || ''), '٢٣) رقم موبايل مسجل قبل كده = ٤٠٠', r6.status + ' ' + ((r6.json || {}).error || ''));
  const r7 = await post('/api/signup', Object.assign({}, base, { kind: 'driver', name: 'إيميل مكرر', phone: '01010000012', email: 'vr01-ind@example.test' }));
  ok(r7.status === 400 && /الإيميل/.test((r7.json || {}).error || ''), '٢٤) إيميل مسجل قبل كده = ٤٠٠', r7.status + ' ' + ((r7.json || {}).error || ''));
  const r8 = await post('/api/signup', Object.assign({}, base, { kind: 'nonsense', name: 'نوع غلط', phone: '01010000013', email: 'vr01-r8@example.test' }));
  ok(r8.status === 400 && /نوع الحساب/.test((r8.json || {}).error || ''), '٢٥) نوع حساب غير معروف = ٤٠٠', r8.status + ' ' + ((r8.json || {}).error || ''));

  // ---------- ٨) مورد من غير باسورد = طلب انضمام بدون حساب ----------
  const nw = await post('/api/signup', { kind: 'supplier', name: 'طلب انضمام تجريبي', phone: '01010000014', email: 'vr01-nopw@example.test', supplier_class: 'فرد' });
  const nwS = row('SELECT * FROM signups WHERE lower(email)=? ORDER BY id DESC LIMIT 1', 'vr01-nopw@example.test');
  ok(!!nwS && nwS.no_account === 1 && nwS.status === 'بانتظار المراجعة', '٢٦-ب) طلب الانضمام مسجّل بحالة «بانتظار المراجعة» وعلامة «بدون حساب»', nwS && nwS.status + '/' + nwS.no_account);
  ok(nw.status === 200 && nw.json && nw.json.pending === true, '٢٦) مورد من غير باسورد = طلب انضمام بانتظار المراجعة', JSON.stringify(nw.json).slice(0, 160));
  ok(!userRow('vr01-nopw@example.test'), '٢٧) طلب الانضمام مابيعملش حساب مستخدم', !!userRow('vr01-nopw@example.test'));
} catch (e) {
  fail++; console.log('✗ استثناء غير متوقع — ' + (e && e.stack || e));
}
try { server.close(); } catch (e) { }
console.log('\nUJ-VR-01: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
})();
