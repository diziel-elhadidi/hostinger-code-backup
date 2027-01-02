// ٢ يناير ٢٠٢٧ — بند SSO-STAFF-SINGLE-LOGIN:
// الموظف بيدخل مرة واحدة. الموقع بيطلّع تيكت لمرة واحدة والتطبيق يستبدلها بجلسة (Bearer) بدل ما يسأله الدخول تاني.
// التيكت: ٦٠ ثانية · مربوطة بالمستخدم + الجهاز (IP + User-Agent) + الجلسة اللي طلبتها · تُحرق أول استعمال.
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-sso-staff-0102');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { } } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db.js'));
const S = require(path.join(ROOT, 'server.js'));
const { server } = S;
const SSO_TICKETS = S.SSO_TICKETS || new Map();   // على الكود القديم مش موجودة — الفحص يفشل برسالة مش بكراش
server.listen = (p, h, cb) => { setImmediate(cb); return server; };
const call = require('./_inproc')(server);

let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ok SSO-STAFF-SINGLE-LOGIN: ' + n); } else { fail++; console.log('✗ x SSO-STAFF-SINGLE-LOGIN: ' + n + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 240) : '')); } };

const UA = 'DizielApp/1.0 (iPhone)';
const IP = '10.1.2.3';
const mkUser = (username, role) => D.db.prepare('INSERT INTO users(username,name,role,active,created_at) VALUES(?,?,?,1,?)').run(username, username, role, Date.now()).lastInsertRowid;
const mkSess = (uid) => { const t = require('crypto').randomBytes(32).toString('hex'); D.db.prepare('INSERT INTO sessions(token,user_id,expires) VALUES(?,?,?)').run(D.th(t), uid, Date.now() + 86400000); return t; };
const as = (tok, extra) => Object.assign({ cookie: 'sid=' + tok, headers: { 'user-agent': UA }, ip: IP }, extra || {});
const ticketOf = async (tok, extra) => { const r = await call('POST', '/api/sso/staff-ticket', as(tok, extra)); return { r, t: r.json && r.json.ticket }; };

server.listen(0, '127.0.0.1', async () => {
  try {
    const staffId = mkUser('staffsso0102', 'admin');
    const clientId = mkUser('clientsso0102', 'portal');
    const sid = mkSess(staffId), cid = mkSess(clientId);

    // ١) الموظف بياخد تيكت
    const a = await ticketOf(sid);
    ok(a.r.status === 200 && typeof a.t === 'string' && a.t.length >= 32, '١) الموظف المسجّل بياخد تيكت من جلسته', a.r.status + ' ' + String(a.r.body).slice(0, 120));
    ok(a.r.json && a.r.json.expires_in === 60, '٢) صلاحية التيكت ٦٠ ثانية (معلنة في الرد)', a.r.json && a.r.json.expires_in);

    // ٢) الاستبدال بيدّي جلسة تطبيق شغالة
    const ex = await call('POST', '/api/sso/exchange', { body: { ticket: a.t }, headers: { 'user-agent': UA }, ip: IP });
    ok(ex.status === 200 && ex.json && ex.json.access_token && ex.json.token_type === 'Bearer', '٣) التيكت الصالحة بتستبدل بجلسة تطبيق (Bearer)', ex.status + ' ' + String(ex.body).slice(0, 140));
    const meta = await call('GET', '/api/meta', { headers: { authorization: 'Bearer ' + (ex.json && ex.json.access_token), 'user-agent': UA }, ip: IP });
    const mu = meta.json && meta.json.user;
    ok(meta.status === 200 && mu && String(mu.username) === 'staffsso0102', '٤) التوكن بيفتح شاشة الموظف بنفس الحساب — من غير دخول تاني', meta.status + ' ' + String(meta.body).slice(0, 160));

    // ٣) نفس التيكت تاني = مرفوض
    const again = await call('POST', '/api/sso/exchange', { body: { ticket: a.t }, headers: { 'user-agent': UA }, ip: IP });
    ok(again.status === 401 && again.json && again.json.code === 'SSO_INVALID', '٥) التيكت المستعملة مرة بتترفض (مرة واحدة بس)', again.status + ' ' + String(again.body).slice(0, 100));

    // ٤) منتهية = مرفوضة
    const b = await ticketOf(sid);
    for (const v of SSO_TICKETS.values()) v.exp = Date.now() - 1;
    const exp = await call('POST', '/api/sso/exchange', { body: { ticket: b.t }, headers: { 'user-agent': UA }, ip: IP });
    ok(exp.status === 401 && exp.json && exp.json.code === 'SSO_EXPIRED', '٦) التيكت المنتهية بتترفض برمز واضح', exp.status + ' ' + String(exp.body).slice(0, 120));

    // ٥) من جهاز تاني = مرفوضة
    const c = await ticketOf(sid);
    const otherIp = await call('POST', '/api/sso/exchange', { body: { ticket: c.t }, headers: { 'user-agent': UA }, ip: '10.9.9.9' });
    ok(otherIp.status === 401 && otherIp.json && otherIp.json.code === 'SSO_DEVICE', '٧) تيكت جهاز على IP تاني بتترفض', otherIp.status + ' ' + String(otherIp.body).slice(0, 120));
    const c2 = await ticketOf(sid);
    const otherUa = await call('POST', '/api/sso/exchange', { body: { ticket: c2.t }, headers: { 'user-agent': 'curl/8' }, ip: IP });
    ok(otherUa.status === 401 && otherUa.json && otherUa.json.code === 'SSO_DEVICE', '٨) تيكت جهاز على User-Agent تاني بتترفض', otherUa.status);

    // ٦) الجلسة الأصلية اتقفلت ⇒ التيكت تسقط معاها
    const tmpSid = mkSess(staffId);
    const d = await ticketOf(tmpSid);
    D.db.prepare('DELETE FROM sessions WHERE token=?').run(D.th(tmpSid));
    const gone = await call('POST', '/api/sso/exchange', { body: { ticket: d.t }, headers: { 'user-agent': UA }, ip: IP });
    ok(gone.status === 401 && gone.json && gone.json.code === 'SSO_SESSION_GONE', '٩) التيكت بتسقط لو الجلسة اللي طلبتها اتقفلت', gone.status + ' ' + String(gone.body).slice(0, 120));

    // ٧) حساب بوابة ممنوع ياخد تيكت موظف
    const cl = await ticketOf(cid);
    ok(cl.r.status === 403 && cl.r.json && cl.r.json.code === 'SSO_STAFF_ONLY', '١٠) حساب البوابة (عميل/سواق) مش بياخد تيكت موظف', cl.r.status + ' ' + String(cl.r.body).slice(0, 120));

    // ٨) من غير جلسة = ٤٠١
    const anon = await call('POST', '/api/sso/staff-ticket', { headers: { 'user-agent': UA }, ip: IP });
    ok(anon.status === 401, '١١) من غير جلسة مفيش تيكت', anon.status);

    // ٩) الشاشة: التحويل للتطبيق بيمشي على التيكت
    const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
    ok(/api\('sso\/staff-ticket'/.test(app), '١٢) شاشة الدخول بتطلب التيكت قبل التحويل للتطبيق');
    ok(/\/app\/staff\/\?sso=' \+ encodeURIComponent\(_tk\.ticket\)/.test(app), '١٣) التحويل بيحمل التيكت في اللينك عشان التطبيق يستبدلها');
    ok(/if \(to === 'staff' && SITE\)[\s\S]{0,400}location\.replace\('\/' \+ to/.test(app), '١٤) لو التيكت فشلت، التحويل القديم لسه شغال (مفيش دخول مقفول)');
  } catch (e) { fail++; console.log('✗ x SSO-STAFF-SINGLE-LOGIN: استثناء — ' + (e && e.message)); }
  console.log('COUNTER ok=' + pass + ' bad=' + fail);
  try { server.close(); } catch (e) { }
  process.exit(fail || !pass ? 1 : 0);
});
