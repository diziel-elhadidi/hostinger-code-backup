'use strict';
// test/uj-aqo-1-owner-adds-truck.test.js — UJ-AQO-1 «إزاي بيدخل عربيته» (C-UJ-AQO-1)
// المواصفة: المالك بيسجل من الموقع أو من بوابة الشريك، وبيضيف شاحنته ببياناتها ومستنداتها.
// التيست بيمشي المسار فعلًا على سيرفر في-العملية: مالك فرد بيدخل، يضيف عربية من البوابة
// (POST /api/portal/trucks)، يرفع رخصتها (POST /api/portal/trucks/<code>/docs)، والعربية تظهر
// مكتوب عليها إنه مالكها ومستنية اعتماد ديزل. وحساب مش مالك ولا مورد مايقدرش يضيف.
const H = require('./_harness');
H.prepare('aqo1');
process.env.COOKIE_SECURE = '0';
const D = require('../db');
const { server } = require('../server');
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
let fails = 0, passes = 0;
const ok = (c, m, got) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (c ? '' : ' — ' + JSON.stringify(got))); if (c) passes++; else fails++; };
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function client() {
  const jar = {};
  return async function call(base, method, p, data) {
    const cookie = Object.entries(jar).map(([k, v]) => k + '=' + v).join('; ');
    const r = await fetch(base + p, { method, redirect: 'manual', headers: { 'X-Requested-With': 'app', 'X-App-Area': 'partner', 'Content-Type': 'application/json', cookie: H.withGate(cookie) }, body: data && method !== 'GET' ? JSON.stringify(data) : undefined });
    for (const c of r.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); }
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) { }
    return { status: r.status, j };
  };
}
function mkPortalUser(name, type, uname, phone, perms) {
  const PT = D.insert('parties', { name, type, phone, approval: 'معتمد' }, 'test');
  const party = typeof PT === 'string' ? PT : PT.code;
  D.db.prepare("UPDATE parties SET status='نشط' WHERE code=?").run(party);
  const pw = 'Qa!' + crypto.randomBytes(9).toString('base64url'); const h = D.hashPw(pw);
  D.db.prepare("INSERT INTO users(username,name,role,salt,hash,party,perms,must_change,active,created_at,email,phone) VALUES(?,?,'portal',?,?,?,?,0,1,?,?,?)").run(uname, name, h.salt, h.hash, party, JSON.stringify(perms || { accounts: true }), D.now(), uname + '@example.com', phone);
  // release: الدخول بيطلب بريد متأكد (need_email_otp) — الحساب هنا جاهز زي اللي أكّد بالكود
  try { D.db.prepare('UPDATE users SET email_verified=1 WHERE username=?').run(uname); } catch (e) { }
  return { party, pw, uname };
}

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const call = client();
  try { await call(base, 'GET', '/__gate'); } catch (e) { console.log('SKIP: loopback مقفول — ' + (e && e.message)); process.exit(0); }
  try { process.env.DZ_TEST_GATE_KEY = process.env.DZ_TEST_GATE_KEY || fs.readFileSync(path.join(__dirname, '..', '.testgate-token'), 'utf8').trim(); } catch (e) { }
  await H.openGate((m, p, d) => call(base, m, p, d));
  D.setSetting('portal_login_otp', false);
  D.setSetting('task_ref_guard', 'off');
  // قاعدة التيست مفيهاش أنواع المقطورات القياسية (بتتزرع مع أول cargo_types) — نزرعها من نفس مصدر الكود
  { const CG = require('../cargo'); try { CG.seedIfEmpty(); } catch (e) { }
    if (!CG.stdBodyNames().length) { let i = 0; for (const [c, ar, en] of CG.SEED_TRAILERS) D.db.prepare('INSERT OR IGNORE INTO trailer_types (code,name_ar,name_en,active,sort) VALUES (?,?,?,1,?)').run(c, ar, en, ++i); } }
  const BODY = (require('../cargo').stdBodyNames() || [])[0] || null;

  console.log('== حساب مالك من غير «الأسطول» (قبل OWNER-FLEET-ON-APPROVAL كان ده حال كل مالك متسجل من الموقع) ==');
  const callR = client();
  await H.openGate((m, p, d) => callR(base, m, p, d));
  const reg = mkPortalUser('مالك من الموقع', 'مالك فرد', 'qa-aqo1-reg', '01000000073', { accounts: true, driver_phone: true, map: true });
  await callR(base, 'POST', '/api/login', { username: reg.uname, password: reg.pw, remember: 1 });
  const regAdd = await callR(base, 'POST', '/api/portal/trucks', { head_plate: 'ق ر م 7109', type: 'تريلا ستارة', tons: '40', brand: 'مان', chassis: 'CH-AQO1-0009', license_owner_name: 'مالك من الموقع' });
  // M-162 (محمد ١ يناير): المالك والوكيل ليهم إدارة كاملة للعربيات — قرار ٢٢ ديسمبر (٤٠٣ من غير «الأسطول») اتلغى.
  // صاحب الحساب بيسجّل عربيته بنفسه (OWNER-SELF-TRUCK): مفيش ٤٠٣ صلاحية؛ الرد هنا ٤٠٠ على بيانات ناقصة بس.
  ok(regAdd.status !== 403 && !/صلاحية إضافة شاحنات/.test((regAdd.j && regAdd.j.error) || ''), 'مالك من غير منح «الأسطول» مش ممنوع من تسجيل عربيته (M-162)', regAdd);

  console.log('== مالك فرد ممنوح «الأسطول»: يدخل ويضيف عربيته من البوابة ==');
  const own = mkPortalUser('محمود مالك تجربة', 'مالك فرد', 'qa-aqo1-owner', '01000000071', { accounts: true, driver_phone: true, map: true, fleet: true });
  ok((await call(base, 'POST', '/api/login', { username: own.uname, password: own.pw, remember: 1 })).status === 200, 'المالك دخل بوابة الشريك');
  const miss = await call(base, 'POST', '/api/portal/trucks', { head_plate: 'ق ر م 7101' });
  ok(miss.status === 400 && /لازم تكمل/.test((miss.j && (miss.j.error || miss.j.message)) || ''), 'عربية ناقصة البيانات مرفوضة برسالة الناقص', miss);
  const body = { head_plate: 'ق ر م 7101', type: 'تريلا ستارة', tons: '40', brand: 'مرسيدس', chassis: 'CH-AQO1-0001', license_owner_name: 'محمود مالك تجربة', year: '2018', axles: '3', body_type: BODY, head_exp: '2027-10-01', insurance_exp: '2027-09-01' };
  const add = await call(base, 'POST', '/api/portal/trucks', body);
  ok(add.status === 200 && add.j && /^[A-Z]/.test(String(add.j.code || '')), 'العربية اتضافت ورجع كودها', add);
  const code = add.j && add.j.code;
  const row = code ? D.db.prepare('SELECT * FROM trucks WHERE code=?').get(code) : null;
  ok(!!row && row.owner1 === own.party, 'العربية مكتوب عليها المالك (owner1) — مش مورد', row && { owner1: row.owner1, supplier: row.supplier });
  ok(!!row && row.head_plate === 'ق ر م 7101' && String(row.chassis) === 'CH-AQO1-0001', 'بيانات العربية اتحفظت (لوحة · شاسيه)', row && { p: row.head_plate, c: row.chassis });
  ok(!!row && add.j.poa_state === 'مطابق', 'الاسم في الرخصة مطابق للمالك ⇒ مش مستني توكيل', add.j);

  console.log('== المستندات ==');
  const doc = code ? await call(base, 'POST', '/api/portal/trucks/' + encodeURIComponent(code) + '/docs', { kind: 'رخصة العربية', name: 'license.png', data: PNG }) : { status: 0 };
  ok(doc.status === 200 && doc.j && doc.j.id > 0, 'رخصة العربية اترفعت من البوابة', doc);
  const att = code ? D.db.prepare("SELECT * FROM attachments WHERE entity='trucks' AND ref_code=? AND kind='رخصة العربية'").get(code) : null;
  ok(!!att, 'المستند مربوط بالعربية في المرفقات', att);
  const badDoc = code ? await call(base, 'POST', '/api/portal/trucks/' + encodeURIComponent(code) + '/docs', { kind: 'حاجة غريبة', name: 'x.png', data: PNG }) : { status: 0 };
  ok(badDoc.status === 400, 'نوع مستند مش معروف مرفوض', badDoc);

  console.log('== الاعتماد عند ديزل ==');
  const apr = row ? String(row.approval || '') : '';
  ok(!!row && apr !== 'معتمد', 'العربية مش معتمدة لوحدها — مستنية مراجعة ديزل', apr);

  console.log('== حساب عميل مايضيفش عربية ==');
  const call2 = client();
  await H.openGate((m, p, d) => call2(base, m, p, d));
  const cl = mkPortalUser('عميل تجربة أكو', 'عميل مباشر', 'qa-aqo1-client', '01000000072');
  await call2(base, 'POST', '/api/login', { username: cl.uname, password: cl.pw, remember: 1 });
  const before = D.db.prepare('SELECT COUNT(*) c FROM trucks').get().c;
  const cadd = await call2(base, 'POST', '/api/portal/trucks', Object.assign({}, body, { head_plate: 'ق ر م 7102', chassis: 'CH-AQO1-0002' }));
  const after = D.db.prepare('SELECT COUNT(*) c FROM trucks').get().c;
  ok(cadd.status !== 200 && after === before, 'العميل اترفض ومفيش عربية اتضافت', { status: cadd.status, before, after });

  console.log('\nالنتيجة: ' + passes + ' ✓ / ' + fails + ' ✗');
  console.log('COUNTER ok=' + passes + ' bad=' + fails);
  server.close(); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('✗ ' + (e && e.stack || e)); process.exit(1); });
