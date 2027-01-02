// CLIENT-OWN-STATEMENT-403-0102 — ٢ يناير ٢٠٢٧
//   صاحب الحساب كان بياخد ٤٠٣ «كشف الحساب تحتاج صلاحية الحسابات والأسعار» على كشفه هو،
//   بينما /dues و/home بيرجعوا ٢٠٠ بنفس الجلسة.
//   القاعدة: الكشف بيقرا طرف الحساب نفسه بس ⇒ صاحب الحساب (مش عضو فريق) بيشوفه بالملكية،
//   والصلاحية «الحسابات والأسعار» لموظفيه المفوَّضين. حساب من غير طرف ⇒ رفض برسالة مفهومة.
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-ownstmt-0102');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { } } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db.js'));
const { server } = require(path.join(ROOT, 'server.js'));
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };
const get = (port, p, cookie) => new Promise((resolve, reject) => {
  const headers = { 'x-requested-with': 'app' }; if (cookie) headers.Cookie = cookie;
  const req = http.request({ host: '127.0.0.1', port, path: p, method: 'GET', headers }, (res) => {
    let b = ''; res.setEncoding('utf8'); res.on('data', (c) => { b += c; }); res.on('end', () => resolve({ status: res.statusCode, body: b }));
  }); req.on('error', reject); req.end();
});
const mk = (uname, perms, party) => {
  const u = D.db.prepare('INSERT INTO users(username,name,role,perms,active,party,created_at) VALUES(?,?,?,?,1,?,?)').run(uname, uname, 'portal', JSON.stringify(perms), party, D.now());
  const uid = Number(u.lastInsertRowid), tok = 'tok-' + uname;
  D.db.prepare('INSERT INTO sessions(token,user_id,expires,created) VALUES(?,?,?,?)').run(tok, uid, new Date(Date.now() + 3600e3).toISOString(), new Date().toISOString());
  return tok;
};
try { D.db.prepare("INSERT INTO parties(code,type,name,status) VALUES('OS-1','عميل','عميل كشف','نشط')").run(); } catch (e) { console.log('SEED-ERR ' + e.message); }
const HOLDER = mk('os.holder', {}, 'OS-1');                       // صاحب الحساب: من غير أي perms مكتوبة
const MEMBER = mk('os.member', { member: true }, 'OS-1');          // موظف فريق من غير صلاحية الحسابات
const NOPARTY = mk('os.noparty', {}, null);                        // حساب مش مربوط بطرف
server.listen(0, '127.0.0.1', async () => {
  const port = server.address().port;
  try {
    const a = await get(port, '/api/portal/statement', 'csid=' + HOLDER);
    ok(a.status === 200, '١) صاحب الحساب ⇒ ٢٠٠ على كشفه (كان ٤٠٣)', a.status + ' ' + a.body.slice(0, 120));
    let j = null; try { j = JSON.parse(a.body); } catch (e) { }
    ok(!!j && (j.currency !== undefined || j.lines !== undefined || j.party !== undefined), '١ب) بيرجّع كشف فعلًا مش رسالة', a.body.slice(0, 120));
    const c = await get(port, '/api/portal/statement', 'csid=' + MEMBER);
    ok(c.status === 403, '٢) عضو فريق من غير صلاحية الحسابات ⇒ ٤٠٣', c.status);
    ok(/صلاحية/.test(c.body), '٢ب) الرسالة بتشرح الصلاحية', c.body.slice(0, 120));
    const n = await get(port, '/api/portal/statement', 'csid=' + NOPARTY);
    ok(n.status === 403 || n.status === 409, '٣) حساب من غير طرف ⇒ رفض', n.status);
    ok(/مش مربوط|الدعم|طرف/.test(n.body), '٣ب) الرسالة مفهومة (الحساب مش مربوط بطرف)', n.body.slice(0, 140));
    const d1 = await get(port, '/api/portal/dues', 'csid=' + HOLDER);
    ok(d1.status === 200, '٤) /dues لسه ٢٠٠ (مفيش انحدار)', d1.status);
    const p1 = await get(port, '/api/portal/statement/print', 'csid=' + HOLDER);
    ok(p1.status === 200, '٥) صفحة طباعة الكشف ⇒ ٢٠٠ لصاحب الحساب', p1.status);
  } catch (e) { fail++; console.log('✗ استثناء — ' + (e && e.message)); }
  console.log('\nCLIENT-OWN-STATEMENT-403-0102: ' + pass + ' ✓ / ' + fail + ' ✗');
  try { server.close(); } catch (e) { }
  process.exit(fail ? 1 : 0);
});
