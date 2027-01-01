'use strict';
// ============================================================================
// UJ-VR-05 — رفع مستندات التسجيل: المتقدم يرفع، الإدارة تعتمد، والتفعيل بيتقفل بالناقص
//   node test/uj-vr-05-docs-upload.test.js
//
// اللي البند بيقيسه: خانات المستندات بتتزرع مع التسجيل، والرفع بيتحقق من نوع الملف
// وتوقيعه وحجمه، والمستند المرفوع بيبان للإدارة وتتعتمد، والمستند المعتمد مايتعدلش،
// والتفعيل مستحيل ومستند إلزامي ناقص. وكمان: العميل (دور بوابة) بيشوف مستنداته؟
// ============================================================================
const _fs = require('node:fs'), _os = require('node:os'), _path = require('node:path');
const _DIR = _path.join(_os.homedir(), '.dz-test-vr05');
_fs.rmSync(_DIR, { recursive: true, force: true }); _fs.mkdirSync(_DIR, { recursive: true });
process.env.DATA_DIR = _DIR; process.env.DIZIEL_OTP_ECHO_FILE = _path.join(_DIR, 'otp.txt');
const H = require('./_evharness').boot('vr05');
const D = H.D;
const ok = H.ok;
const row = (sql, ...a) => D.db.prepare(sql).get(...a);
const all = (sql, ...a) => D.db.prepare(sql).all(...a);
const PDF = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n').toString('base64');
// جلسة حقيقية بالمسار اللي المستخدم بيمشي فيه: كود إيميل التسجيل ثم التأكيد
function cookieFrom(res, name) {
  const sc = res.headers['Set-Cookie'] || res.headers['set-cookie'];
  const list = Array.isArray(sc) ? sc : (sc ? [sc] : []);
  for (const c of list) { const m = String(c).match(new RegExp('(?:^|,\\s*)' + name + '=([^;]+)')); if (m) return name + '=' + m[1]; }
  return null;
}
function lastCode(email) {
  const lines = _fs.readFileSync(process.env.DIZIEL_OTP_ECHO_FILE, 'utf8').split('\n').filter(Boolean);
  const hit = lines.filter((l) => l.includes(email)).pop();
  return hit ? hit.trim().split(/\s+/).pop() : null;
}
async function loginByEmail(email, signupRes) {
  const dzo = signupRes ? cookieFrom(signupRes, 'dzo') : null;
  const v = await H.call('POST', '/api/signup/verify', { body: { email, code: lastCode(email) }, cookie: dzo });
  if (v.status !== 200) return null;
  return cookieFrom(v, 'csid') || cookieFrom(v, 'sid');
}
const PNG = 'data:image/png;base64,' + Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]).toString('base64');

(async () => {
try {
  const admin = H.user('vr05admin', 'admin');
  const adminCk = H.sess(admin);

  // ---------- ١) التسجيل بيزرع خانات المستندات ----------
  const su = await H.call('POST', '/api/signup', { body: { kind: 'supplier', name: 'مورد مستندات', phone: '01050000001', email: 'vr05-sup@example.test', password: 'Passw0rd!x', accept_terms: true, supplier_class: 'عام' } });
  ok(su.status === 200, '١) تسجيل المورد بيمشي', su.status + ' ' + JSON.stringify(su.json || {}).slice(0, 120));
  const u = row("SELECT * FROM users WHERE email='vr05-sup@example.test'");
  const s = u ? row('SELECT * FROM signups WHERE user_id=? ORDER BY id DESC LIMIT 1', u.id) : null;
  const docs = s ? all('SELECT * FROM signup_docs WHERE signup_id=? ORDER BY id', s.id) : [];
  ok(docs.length === 7 && docs.every((d) => d.status === 'مطلوب'), '٢) سبع خانات مستندات اتزرعت بحالة «مطلوب»', docs.length + ' ' + docs.map((d) => d.title).join(' · '));
  const supCk = await loginByEmail('vr05-sup@example.test', su);

  // ---------- ٢) المتقدم بيشوف مستنداته ----------
  const onb = await H.call('GET', '/api/me/onboarding', { cookie: supCk });
  ok(onb.status === 200 && (onb.json.docs || []).length === 7, '٣) المتقدم بيشوف خانات مستنداته في شاشة التسجيل', onb.status + ' ' + ((onb.json || {}).docs || []).length);
  ok(((onb.json || {}).docs || []).every((d) => d.has_file === false), '٤) كل الخانات فاضية قبل الرفع', JSON.stringify(((onb.json || {}).docs || [])[0] || {}).slice(0, 100));

  // ---------- ٣) الرفع ----------
  const d1 = docs[0];
  const up1 = await H.call('POST', '/api/me/docs/' + d1.id, { cookie: supCk, body: { name: 'national.pdf', data: PDF } });
  ok(up1.status === 200, '٥) رفع PDF بيعدي', up1.status + ' ' + JSON.stringify(up1.json || {}).slice(0, 100));
  const d1b = row('SELECT * FROM signup_docs WHERE id=?', d1.id);
  ok(d1b.status === 'مرفوع' && !!d1b.stored && d1b.size > 0, '٦) الخانة بقت «مرفوع» والملف متخزن باسمه وحجمه', d1b && (d1b.status + ' ' + d1b.size));
  const aud = row("SELECT * FROM audit WHERE action='signup_doc_upload' AND code=?", String(s.id));
  ok(!!aud, '٧) الرفع متسجل في سجل التدقيق', !!aud);

  const exe = await H.call('POST', '/api/me/docs/' + docs[1].id, { cookie: supCk, body: { name: 'virus.exe', data: PDF } });
  ok(exe.status === 400 && /نوع الملف/.test(exe.json.error || ''), '٨) امتداد غير مسموح = ٤٠٠', exe.status + ' ' + (exe.json && exe.json.error));
  const fake = await H.call('POST', '/api/me/docs/' + docs[1].id, { cookie: supCk, body: { name: 'fake.pdf', data: 'data:application/pdf;base64,' + Buffer.from('hello world').toString('base64') } });
  ok(fake.status === 400 && /يطابق/.test(fake.json.error || ''), '٩) محتوى مش مطابق للامتداد = ٤٠٠ (توقيع الملف)', fake.status + ' ' + (fake.json && fake.json.error));
  const empty = await H.call('POST', '/api/me/docs/' + docs[1].id, { cookie: supCk, body: { name: 'empty.pdf', data: 'data:application/pdf;base64,' } });
  ok(empty.status === 400 && /فارغ/.test(empty.json.error || ''), '١٠) ملف فاضي = ٤٠٠', empty.status + ' ' + (empty.json && empty.json.error));

  const file = await H.call('GET', '/api/me/docs/' + d1.id + '/file', { cookie: supCk });
  ok(file.status === 200 && /pdf/i.test(String(file.headers['Content-Type'] || '')), '١١) المتقدم يقدر يفتح الملف اللي رفعه', file.status + ' ' + file.headers['Content-Type']);

  // ---------- ٤) العزل: مستند حد تاني ----------
  const su2 = await H.call('POST', '/api/signup', { body: { kind: 'supplier', name: 'مورد تاني', phone: '01050000002', email: 'vr05-sup2@example.test', password: 'Passw0rd!x', accept_terms: true, supplier_class: 'فرد' } });
  const u2 = row("SELECT * FROM users WHERE email='vr05-sup2@example.test'");
  const sup2Ck = await loginByEmail('vr05-sup2@example.test', su2);
  const cross = await H.call('POST', '/api/me/docs/' + d1.id, { cookie: sup2Ck, body: { name: 'x.pdf', data: PDF } });
  ok(cross.status === 404, '١٢) متقدم تاني مايقدرش يرفع على خانة غيره (٤٠٤)', cross.status);

  // ---------- ٥) الاعتماد ----------
  const apr = await H.call('POST', '/api/signups/' + s.id + '/docs/' + d1.id + '/approve', { cookie: adminCk, body: {} });
  ok(apr.status === 200, '١٣) الإدارة تعتمد المستند', apr.status + ' ' + JSON.stringify(apr.json || {}).slice(0, 100));
  const d1c = row('SELECT * FROM signup_docs WHERE id=?', d1.id);
  ok(d1c.status === 'معتمد' && d1c.decided_by === 'vr05admin', '١٤) المستند بقى «معتمد» بموافقة موظف بالاسم', d1c && d1c.status + ' / ' + d1c.decided_by);
  const reup = await H.call('POST', '/api/me/docs/' + d1.id, { cookie: supCk, body: { name: 'again.pdf', data: PDF } });
  ok(reup.status === 400 && /اعتُمد/.test(reup.json.error || ''), '١٥) مستند معتمد مايتبدلش (٤٠٠)', reup.status + ' ' + (reup.json && reup.json.error));

  // ---------- ٦) رفض المستند ----------
  const up2 = await H.call('POST', '/api/me/docs/' + docs[1].id, { cookie: supCk, body: { name: 'cr.pdf', data: PDF } });
  const rej = await H.call('POST', '/api/signups/' + s.id + '/docs/' + docs[1].id + '/reject', { cookie: adminCk, body: { note: 'الصورة مش واضحة' } });
  const d2 = row('SELECT * FROM signup_docs WHERE id=?', docs[1].id);
  ok(up2.status === 200 && rej.status === 200 && d2.status === 'مرفوض' && /مش واضحة/.test(String(d2.note || '')), '١٦) الرفض بيرجّع المستند «مرفوض» بسبب مكتوب', (d2 && d2.status) + ' / ' + (d2 && d2.note));

  // ---------- ٧) التفعيل مستحيل ومستند ناقص ----------
  // الإدارة بتصنّف المورد الأول (زي شاشة المراجعة)، وبعدها تحاول التفعيل ⇒ بيتقفل على المستندات
  const act = await H.call('POST', '/api/signups/' + s.id + '/approve', { cookie: adminCk, body: { supplier_class: 'عام' } });
  ok(act.status === 400 && /مستند|ناقص/.test(act.json.error || ''), '١٧) اعتماد الطلب بيتقفل طالما فيه مستند إلزامي ناقص/مرفوض — والرسالة بتسمّي الناقص', act.status + ' ' + String((act.json || {}).error || '').slice(0, 200));

} catch (e) {
  ok(false, 'استثناء غير متوقع', e && e.stack || e);
}
H.done();
})();
