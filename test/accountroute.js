'use strict';
// ============================================================================
// TEST-ACCOUNT-ROUTE — مسار حذف الحساب من جوه التطبيق (قرار محمد ١١ ديسمبر ٢٠٢٦)
//   تشغيل: node test/accountroute.js
//   لا أي بورت TCP: نضرب السيرفر في نفس العملية بـserver.emit('request')،
//   فالمسار بيتنفذ كامل (جلسة → تحقق → محرك الحذف → الرد) من غير ما يفتح شبكة.
// ============================================================================
const path = require('path'), fs = require('fs'), os = require('os'), { EventEmitter } = require('events');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ar-'));
process.env.DATA_DIR = DIR;
process.env.ADMIN_PASSWORD = 'Ar!pass1234';
process.env.FEATURE_2FA = '0';
process.env.DIZIEL_BREAKGLASS = '1';
process.env.NODE_ENV = 'test';

const D = require('../db');
const T = { pass: 0, fail: [] };
const ok = (name, cond, extra) => { if (cond) { T.pass++; } else { T.fail.push(name + (extra !== undefined ? ' :: ' + extra : '')); } };

const hasTable = (t) => !!D.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t);
const cols = (t) => { try { return new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map(r => r.name)); } catch (e) { return new Set(); } };
function ins(t, o) { const have = cols(t); const k = Object.keys(o).filter(x => have.has(x)); if (!k.length || !have.size) return null; return D.db.prepare(`INSERT INTO "${t}" (${k.map(x => `"${x}"`).join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; }
function user(name, role, party, opts) {
  const h = D.hashPw('pw-' + name);
  return ins('users', Object.assign({ username: name, name: name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@example.com', phone: '0100' + name.length, party: party || null }, opts || {}));
}
function sess(uid) { const tok = 'tok-' + uid + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: Date.now() + 86400000 }); return tok; }

const { server } = require('../server');

// ---------- ضرب المسار من غير بورت ----------
function call(method, url, opt) {
  opt = opt || {};
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method; req.url = url;
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': opt.noAppHeader ? '' : 'app' }, opt.headers || {});
    if (opt.cookie) req.headers.cookie = opt.cookie;
    req.socket = { remoteAddress: opt.ip || '9.9.9.9' };
    req.destroy = () => { };
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const res = {
      status: 0, headers: {}, body: '',
      setHeader(k, v) { this.headers[k] = v; },
      getHeader(k) { return this.headers[k]; },
      writeHead(s, h) { this.status = s; if (h) Object.assign(this.headers, h); },
      end(b) { this.body = String(b || ''); let j = null; try { j = JSON.parse(this.body); } catch (e) { } finish({ status: this.status, headers: this.headers, json: j, body: this.body }); },
    };
    server.emit('request', req, res);
    setTimeout(() => {
      if (opt.body !== undefined) req.emit('data', Buffer.from(JSON.stringify(opt.body)));
      req.emit('end');
    }, 25);
    setTimeout(() => finish({ status: 0, headers: {}, json: null, body: '', timeout: true }), 4000);
  });
}
const EXT = ['portal', 'driver', 'agent', 'applicant'];          // أدوار التطبيقات بتدخل بكوكي csid، والستاف بـsid
const login = (tok, role) => (EXT.includes(role) ? 'csid=' : 'sid=') + tok;

// ---------- البيانات ----------
const PW = (n) => 'pw-' + n;
const CLEAN = 'CD-AR-01', BUSY = 'CD-AR-02', DRV = 'DR-AR-01', EMPP = 'CD-AR-03';

ins('parties', { code: CLEAN, name: 'عميل نظيف', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000001', is_test: 0 });
ins('parties', { code: BUSY, name: 'عميل عليه حادثة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000002', is_test: 0 });
ins('incidents', { code: 'IN-AR-01', party: BUSY, details: 'حادثة مفتوحة', status: 'مفتوح' });
ins('parties', { code: EMPP, name: 'عميل الموظف', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000003', is_test: 0 });
ins('drivers', { code: DRV, name: 'سواق', phone: '01770000001', status: 'نشط', approval: 'معتمد', is_test: 0 });
ins('notifications', { user_id: 1, title: 'x', body: 'y', at: new Date().toISOString() });   // صف يُزال مع أي حساب مربوط

const uClean = user('u-clean', 'portal', CLEAN);
const uBusy = user('u-busy', 'portal', BUSY);
const uRate = user('u-rate', 'portal', CLEAN);
const uDrv = user('u-drv', 'driver', DRV, { phone_verified: 1 });
const uEmp = user('u-emp', 'portal', EMPP);
ins('employees', { code: 'EMP-AR-01', name: 'موظف', status: 'نشط' });
D.db.prepare('UPDATE users SET employee=? WHERE id=?').run('EMP-AR-01', uEmp);
const uOff = user('u-off', 'portal', CLEAN, { active: 0 });
const uStaff = user('u-staff', 'admin', null);

const tokClean = sess(uClean), tokBusy = sess(uBusy), tokRate = sess(uRate), tokDrv = sess(uDrv),
  tokEmp = sess(uEmp), tokOff = sess(uOff), tokStaff = sess(uStaff);

const auditRows = (code) => D.db.prepare("SELECT user,action,entity,code,detail FROM audit WHERE action LIKE 'account_delete%' AND code=?").all(code);

(async () => {
  //   ١) الجملة التي تعرضها الواجهة — نص واحد بالحرف
  const g = await call('GET', '/api/account/delete', { cookie: login(tokClean, 'portal') });
  ok('GET بيرجع ٢٠٠', g.status === 200, g.status);
  ok('الجملة موجودة ومطابقة', g.json && g.json.confirm === 'أوافق على حذف حسابي نهائياً ومفيش رجوع', g.json && g.json.confirm);
  ok('الرد بيشرح النهائي والمحفوظ', !!(g.json && g.json.irreversible && g.json.deletes && g.json.keeps));

  // ٢) من غير جلسة
  const anon = await call('POST', '/api/account/delete', { body: { confirm: 'x', account_password: 'y' } });
  ok('من غير جلسة: ٤٠١', anon.status === 401, anon.status);

  // ٢.ب) من غير ترويسة التطبيق (حارس الـCSRF العام)
  const noHdr = await call('POST', '/api/account/delete', { cookie: login(tokClean, 'portal'), noAppHeader: true, body: { confirm: 'أوافق على حذف حسابي نهائياً ومفيش رجوع', account_password: PW('u-clean') } });
  ok('من غير ترويسة التطبيق: ٤٠٣', noHdr.status === 403, noHdr.status);

  // ٣) جملة التأكيد غلط
  const bad1 = await call('POST', '/api/account/delete', { cookie: login(tokClean, 'portal'), body: { confirm: 'احذف', account_password: PW('u-clean') } });
  ok('جملة ناقصة: ٤٠٠', bad1.status === 400, bad1.status);
  ok('الخطأ بيقول الجملة بالحرف', !!(bad1.json && String(bad1.json.error || '').includes('أوافق على حذف حسابي نهائياً ومفيش رجوع')), bad1.json && bad1.json.error);
  const bad2 = await call('POST', '/api/account/delete', { cookie: login(tokClean, 'portal'), body: { confirm: 'أوافق على حذف حسابي نهائياً ومفيش رجوع.', account_password: PW('u-clean') } });
  ok('جملة قريبة (نقطة زيادة): ٤٠٠', bad2.status === 400, bad2.status);

  // ٤) كلمة المرور غلط
  const bad3 = await call('POST', '/api/account/delete', { cookie: login(tokClean, 'portal'), body: { confirm: 'أوافق على حذف حسابي نهائياً ومفيش رجوع', account_password: 'غلط' } });
  ok('كلمة مرور غلط: ٤٠٠', bad3.status === 400, bad3.status);
  ok('الحساب لا يزال يعمل بعد كلمة مرور خطأ', D.db.prepare('SELECT active FROM users WHERE id=?').get(uClean).active === 1);
  ok('اتسجل في audit محاولة بكلمة مرور غلط', auditRows(CLEAN).some(r => r.action === 'account_delete_badpw'));

  // ٥) عدّاد المحاولات: ٨ غلط → ٤٢٩
  let last = null;
  for (let i = 0; i < 9; i++) last = await call('POST', '/api/account/delete', { cookie: login(tokRate, 'portal'), body: { confirm: 'أوافق على حذف حسابي نهائياً ومفيش رجوع', account_password: 'غلط' + i } });
  ok('بعد المحاولات المتكررة: ٤٢٩', last.status === 429, last.status);
  const rateOk = await call('POST', '/api/account/delete', { cookie: login(tokRate, 'portal'), body: { confirm: 'أوافق على حذف حسابي نهائياً ومفيش رجوع', account_password: PW('u-rate') } });
  ok('حتى بكلمة المرور الصح وهو مقفول: ٤٢٩', rateOk.status === 429, rateOk.status);

  // ٦) حساب عليه حادثة مفتوحة: مرفوض والبيانات زي ما هي
  const busy = await call('POST', '/api/account/delete', { cookie: login(tokBusy, 'portal'), body: { confirm: 'أوافق على حذف حسابي نهائياً ومفيش رجوع', account_password: PW('u-busy') } });
  ok('حساب مشغول: ٤٠٩', busy.status === 409, busy.status);
  ok('السبب بيوصل للمستخدم', !!(busy.json && /مش هينفع دلوقتي/.test(String(busy.json.error || ''))), busy.json && busy.json.error);
  ok('البيانات ما اتلمستش', !!D.db.prepare('SELECT 1 FROM parties WHERE code=?').get(BUSY));

  // ٧) موظف / حساب موقوف / ستاف: ممنوع
  const emp = await call('POST', '/api/account/delete', { cookie: login(tokEmp, 'portal'), body: { confirm: 'أوافق على حذف حسابي نهائياً ومفيش رجوع', account_password: PW('u-emp') } });
  ok('حساب موظف: ٤٠٣', emp.status === 403, emp.status);
  const off = await call('POST', '/api/account/delete', { cookie: login(tokOff, 'portal'), body: { confirm: 'أوافق على حذف حسابي نهائياً ومفيش رجوع', account_password: PW('u-off') } });
  ok('حساب موقوف: ٤٠٣/٤٠١', off.status === 403 || off.status === 401, off.status);
  const staff = await call('POST', '/api/account/delete', { cookie: login(tokStaff, 'admin'), body: { confirm: 'أوافق على حذف حسابي نهائياً ومفيش رجوع', account_password: PW('u-staff') } });
  ok('ستاف: ٤٠٣', staff.status === 403, staff.status);

  // ٨) حذف فعلي لسواق
  const drv = await call('POST', '/api/account/delete', { cookie: login(tokDrv, 'driver'), body: { confirm: 'أوافق على حذف حسابي نهائياً ومفيش رجوع', account_password: PW('u-drv') } });
  ok('حذف السواق: ٢٠٠', drv.status === 200 && drv.json && drv.json.ok === true, drv.status + ' ' + (drv.json && drv.json.error));
  ok('السواق اتقفل', D.db.prepare('SELECT active FROM users WHERE id=?').get(uDrv).active === 0);

  //   ٨.ب) متقدم لا يزال تحت المراجعة
  const uApp = user('u-app', 'applicant', null);
  ins('signups', { user_id: uApp, kind: 'driver', name: 'متقدم', phone: '01770000009', status: 'جديد', created_at: new Date().toISOString(), ref: 'SG-AR-01' });
  const tokApp = sess(uApp);
  const app = await call('POST', '/api/account/delete', { cookie: login(tokApp, 'applicant'), body: { confirm: 'أوافق على حذف حسابي نهائياً ومفيش رجوع', account_password: PW('u-app') } });
  ok('حذف المتقدم: ٢٠٠', app.status === 200, app.status + ' ' + (app.json && app.json.error));
  ok('طلب التسجيل الخاص به مُسح', !D.db.prepare('SELECT 1 FROM signups WHERE ref=?').get('SG-AR-01'));
  ok('حساب المتقدم اتقفل', D.db.prepare('SELECT active FROM users WHERE id=?').get(uApp).active === 0);

  // ٩) حذف فعلي لعميل نظيف — الرد بالملخص
  const before = { n: D.db.prepare('SELECT COUNT(*) n FROM notifications').get().n };
  const r = await call('POST', '/api/account/delete', { cookie: login(tokClean, 'portal'), body: { confirm: 'أوافق على حذف حسابي نهائياً ومفيش رجوع', account_password: PW('u-clean') } });
  ok('حذف العميل: ٢٠٠', r.status === 200, r.status + ' ' + (r.json && r.json.error));
  ok('الرد بيقول نهائي ومفيش رجوع', !!(r.json && r.json.irreversible === true && r.json.closed === true));
  ok('الرد فيه عدد الصفوف الممسوحة', !!(r.json && r.json.deleted && r.json.deleted.rows > 0), r.json && JSON.stringify(r.json.deleted));
  ok('الرد يتضمن المتبقي (سجلات مالية)', !!(r.json && r.json.kept && Array.isArray(r.json.kept.financial_tables)));
  ok('الرد بيرجع رسالة واضحة للمستخدم', !!(r.json && typeof r.json.message === 'string' && r.json.message.length > 20));
  ok('الكوكي بتتقفل في الرد', !!(r.headers['Set-Cookie'] && String(r.headers['Set-Cookie']).includes('csid=;') && String(r.headers['Set-Cookie']).includes('Max-Age=0')), r.headers['Set-Cookie']);
  ok('الحساب اتقفل', D.db.prepare('SELECT active FROM users WHERE id=?').get(uClean).active === 0);
  ok('كل جلسات الحساب اتمسحت', D.db.prepare('SELECT COUNT(*) n FROM sessions WHERE user_id=?').get(uClean).n === 0);
  ok('الجلسة القديمة مبقاش لها وصول', (await call('GET', '/api/account/delete', { cookie: login(tokClean, 'portal') })).status === 401);
  ok('صفوف الحساب اتمسحت (notifications ناقص)', D.db.prepare('SELECT COUNT(*) n FROM notifications').get().n < before.n || before.n === 0);

  // ١٠) audit: قبل وبعد، ومن غير أي بيانات شخصية
  const rows = auditRows(CLEAN);
  ok('audit فيه بداية ونتيجة', rows.some(x => x.action === 'account_delete_start') && rows.some(x => x.action === 'account_delete_done'), rows.map(x => x.action).join(','));
  const allDetail = rows.map(x => String(x.detail || '')).join(' ');
  ok('audit لا يتضمن اسمًا ولا تليفونًا ولا إيميلًا', !/عميل نظيف|0100000000|@example\.com/.test(allDetail), allDetail.slice(0, 160));
  ok('audit بيسجل النوع والكود', rows.some(x => x.entity === 'client' && x.code === CLEAN));

  console.log('\nPASS: ' + T.pass + '   FAIL: ' + T.fail.length);
  if (T.fail.length) { T.fail.forEach(f => console.log('  ✗ ' + f)); process.exit(1); }
  console.log('كل الاختبارات نجحت');
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
