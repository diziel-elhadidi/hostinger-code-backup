// ٣٠ ديسمبر ٢٠٢٦ (قرار محمد): إصلاحان أمنيان في نفس الباتش.
//  ١) GET /api/dup-findings كان بيرجّع كل صفوف التقرير لأي مسجّل — بما فيهم العميل والسواق والوكيل والمورد.
//  ٢) GET /api/audit: المراجع كان بيسحب السجل كله من غير فلتر، والاستعلام كان بيتكوّن بلا WHERE خالص.
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-sec-1230');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { } } }; } catch (e) { }
// بوابة منحة IT («سجل النشاط» محتاج منحة ٣٠ يوم للأدمن) مش موضوع التيست ده — بتتستبدل عشان الفحص يخص إصلاحنا بس.
try { const ip = require.resolve(path.join(ROOT, 'itperms')); require.cache[ip] = { id: ip, filename: ip, loaded: true, exports: { need: () => null, isOwner: () => true, list: () => [], grant: () => ({}), revoke: () => ({}) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db.js'));
const { server } = require(path.join(ROOT, 'server.js'));
server.listen = (p, h, cb) => { setImmediate(cb); return server; };
const _inproc = require('./_inproc')(server);
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };
const call = (m, u, o) => _inproc(m, u, o || {});

function mkUser(name, role, party) {
  const h = D.hashPw('pw-' + name);
  const id = Number(D.db.prepare('INSERT INTO users(username,name,role,party,salt,hash,active,must_change) VALUES(?,?,?,?,?,?,1,0)').run(name, name, role, party || null, h.salt, h.hash).lastInsertRowid);
  const tok = 'tok-' + name + '-' + Math.random().toString(36).slice(2);
  D.db.prepare('INSERT INTO sessions(token,user_id,expires,created) VALUES(?,?,?,?)').run(tok, id, new Date(Date.now() + 3600e3).toISOString(), new Date().toISOString());
  return 'sid=' + tok;
}

const SRC = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');

(async () => {
  const jar = {
    admin: mkUser('sec_admin', 'admin'),
    reviewer: mkUser('sec_reviewer', 'reviewer'),
    portal: mkUser('sec_client', 'portal', 'CD-001'),
    driver: mkUser('sec_driver', 'driver', 'DR-001'),
    ops: mkUser('sec_ops', 'operations'),
  };
  D.db.exec("CREATE TABLE IF NOT EXISTS dup_findings (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT, a TEXT, b TEXT, score REAL, at TEXT)");
  D.db.prepare('INSERT INTO dup_findings(kind,a,b,score,created_at) VALUES(?,?,?,?,?)').run('زر مكرر', 's1/1', 's1/2', 1, D.now());
  D.db.prepare('INSERT INTO audit(at,user,action,entity,code,detail) VALUES(?,?,?,?,?,?)').run('2020-01-01T00:00:00.000Z', 'olduser', 'old_row', 'x', 'X-1', '');
  D.db.prepare('INSERT INTO audit(at,user,action,entity,code,detail) VALUES(?,?,?,?,?,?)').run(D.now(), 'newuser', 'new_row', 'x', 'X-2', '');

  const dPortal = await call('GET', '/api/dup-findings', { cookie: jar.portal });
  ok(dPortal.status === 403, '١) العميل ممنوع من تقرير التكرار (403)', dPortal.status + ' ' + String(dPortal.body).slice(0, 70));
  const dDriver = await call('GET', '/api/dup-findings', { cookie: jar.driver });
  ok(dDriver.status === 403, '٢) السواق ممنوع من تقرير التكرار (403)', dDriver.status);
  const dOps = await call('GET', '/api/dup-findings', { cookie: jar.ops });
  ok(dOps.status === 403, '٣) operations ممنوع — التقرير للمراجعة والإدارة', dOps.status);
  const dAdmin = await call('GET', '/api/dup-findings', { cookie: jar.admin });
  ok(dAdmin.status === 200 && dAdmin.json && dAdmin.json.count >= 1, '٤) admin بياخد التقرير (200 وفيه صفوف)', dAdmin.status);
  const dRev = await call('GET', '/api/dup-findings', { cookie: jar.reviewer });
  ok(dRev.status === 200, '٥) reviewer بياخد التقرير', dRev.status);
  const dAnon = await call('GET', '/api/dup-findings', {});
  ok(dAnon.status === 401 || dAnon.status === 403, '٦) من غير جلسة ممنوع', dAnon.status);

  const aRevWide = await call('GET', '/api/audit', { cookie: jar.reviewer });
  ok(aRevWide.status === 403, '٧) المراجع بلا فلتر ممنوع (403)', aRevWide.status + ' ' + String(aRevWide.body).slice(0, 70));
  const aRevFiltered = await call('GET', '/api/audit?action=new_row', { cookie: jar.reviewer });
  const revRows = Array.isArray(aRevFiltered.json) ? aRevFiltered.json : [];
  ok(aRevFiltered.status === 200 && revRows.length === 1, '٨) المراجع بفلتر إجراء بياخد صفّه بس', aRevFiltered.status + ' n=' + revRows.length);
  const aAdmin = await call('GET', '/api/audit', { cookie: jar.admin });
  const adminRows = Array.isArray(aAdmin.json) ? aAdmin.json : [];
  ok(aAdmin.status === 200, '٩) admin بيسحب (200)', aAdmin.status + ' ' + String(aAdmin.body).slice(0, 120));
  ok(adminRows.every((r) => String(r.action) !== 'old_row'), '١٠) admin بلا فلتر مايرجّعش صف ٢٠٢٠ (فيه WHERE افتراضي)', adminRows.filter((r) => String(r.action) === 'old_row').length);
  const _iGuard = SRC.indexOf("if (!_w.length) { _w.push('at >= ?')"); const _iQuery = SRC.indexOf("'SELECT * FROM audit'");
  ok(_iGuard > 0 && _iQuery > 0 && _iGuard < _iQuery, '١١) الاستعلام بيتكوّن بعد ضمان WHERE دايمًا', _iGuard + '/' + _iQuery);
  ok(/if \(u\.role === 'reviewer' && !_w\.length\) throw forbid/.test(SRC), '١٢) حارس المراجع موجود في الكود');

  console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
