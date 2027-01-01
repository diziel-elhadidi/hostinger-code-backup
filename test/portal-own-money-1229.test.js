// ٢٩ ديسمبر ٢٠٢٦: عميل على حسابه كان بياخد ٤٠٣ «المستحقات محتاجة صلاحية «الحسابات والأسعار»»
//   على بياناته هو. القاعدة: صاحب الحساب بيشوف بياناته بالملكية (own-scope)، والصلاحية لموظفيه المفوَّضين.
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-ownmoney-1229');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { } } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db.js'));
const PR = require(path.join(ROOT, 'partyroles.js'));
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
try {
  D.db.prepare("INSERT INTO parties(code,type,name,active,status) VALUES('CD-018','عميل','عميل تجريبي',1,'نشط')").run();
} catch (e) { try { D.db.prepare("INSERT INTO parties(code,type,name,status) VALUES('CD-018','عميل','عميل تجريبي','نشط')").run(); } catch (e2) { console.log('SEED-ERR ' + e2.message); } }
// صاحب الحساب: من غير أي perms مكتوبة (زي اللي على برود)
const tokOwner = mk('ux03@example.com', {}, 'CD-018');
// موظف مفوَّض في نفس المؤسسة من غير صلاحية الحسابات
const tokMember = mk('member@example.com', { member: true, owner: false }, 'CD-018');
server.listen(0, '127.0.0.1', async () => {
  const port = server.address().port;
  try {
    // وحدة: permsFor
    const pOwner = PR.permsFor('client', {});
    const pMember = PR.permsFor('client', { member: true });
    ok(pOwner.accounts === false && pOwner.owner === true, '١) صاحب حساب العميل: مفيش accounts (منح صريح) وowner=true (بيشوف مستحقاته بالملكية)', JSON.stringify({accounts:pOwner.accounts,owner:pOwner.owner}));
    ok(pMember.accounts === false, '٢) موظف مفوَّض من غير منح: لسه ممنوع (مفيش توسيع)', JSON.stringify(pMember.accounts));
    ok(PR.permsFor('client', { accounts: false }).accounts === false, '٣) المنع الصريح لصاحب الحساب بيتحترم', '');
    ok(PR.permsFor('client', { member: true, accounts: true }).accounts === true, '٤) المفوَّض اللي اتمنح صراحة بيشوف', '');
    ok(PR.permsFor('driver', { accounts: true }).accounts === false, '٥) السواق ممنوع دايمًا', '');
    // HTTP: صاحب الحساب
    for (const [p, label] of [['/api/portal/statement', 'كشف الحساب'], ['/api/portal/dues', 'المستحقات'], ['/api/portal/home', 'الرحلات (الرئيسية)'], ['/api/portal/bols', 'البوالص']]) {
      const r = await get(port, p, 'csid=' + tokOwner);
      if (r.status !== 200) console.log('  [dbg] ' + r.body.slice(0,300));
      ok(r.status === 200, '٦) صاحب الحساب: ' + label + ' (' + p + ') ٢٠٠', r.status + ' ' + r.body.slice(0, 90));
    }
    // HTTP: الموظف المفوَّض من غير الصلاحية
    const rm = await get(port, '/api/portal/statement', 'csid=' + tokMember);
    ok(rm.status === 403, '٧) الموظف من غير صلاحية الحسابات: كشف الحساب لسه ٤٠٣', rm.status + ' ' + rm.body.slice(0, 90));
    const rd = await get(port, '/api/portal/dues', 'csid=' + tokMember);
    ok(rd.status === 403, '٨) الموظف من غير صلاحية الحسابات: المستحقات لسه ٤٠٣', rd.status + ' ' + rd.body.slice(0, 90));
  } catch (e) { fail++; console.log('✗ استثناء: ' + e.message); }
  console.log('\n' + pass + ' ناجح · ' + fail + ' فاشل');
  server.close(); process.exit(fail ? 1 : 0);
});
