// ٣٠ ديسمبر ٢٠٢٦: لينك دخول لمرة واحدة لحساب فحص (عشان تطبيق الموظف Flutter مش بياخد تعبئة ڤولت).
//   القيود المختبرة: توكن صالح مرة واحدة · صلاحية ٣٠ دقيقة · حسابات is_test بس · 302 لـ/app/staff/.
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-qaentry-1230');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { } } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db.js'));
const { server } = require(path.join(ROOT, 'server.js'));
server.listen = (p, h, cb) => { setImmediate(cb); return server; };
const _inproc = require('./_inproc')(server);
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };
const call = (m, u, o) => _inproc(m, u, o || {});
const H = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');

function mkUser(name, isTest) {
  const h = D.hashPw('pw-' + name);
  D.db.prepare('INSERT INTO users(username,name,role,salt,hash,active,must_change,is_test) VALUES(?,?,?,?,?,1,0,?)').run(name, name, 'admin', h.salt, h.hash, isTest ? 1 : 0);
  return Number(D.withTest(() => D.db.prepare('SELECT id FROM users WHERE lower(username)=lower(?)').get(name)).id);   // lastInsertRowid بيفلت بسبب تريجرات users
}
function mkTok(userId, tok, mins) {
  D.db.prepare("INSERT INTO auth_tokens(user_id,hash,kind,expires,device,created_at) VALUES(?,?,?,?,?,?)").run(userId, H(tok), 'qa_entry', new Date(Date.now() + mins * 60000).toISOString(), 'qa', new Date().toISOString());
}

(async () => {
  D.db.exec("CREATE TABLE IF NOT EXISTS auth_tokens (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, hash TEXT UNIQUE, kind TEXT, expires TEXT, device TEXT, created_at TEXT, revoked_at TEXT, replaced_by TEXT, last_used TEXT)");
  const testUser = mkUser('qa_entry_test', 1);
  const realUser = mkUser('qa_entry_real', 0);
  mkTok(testUser, 'TOKEN-GOOD', 30);
  mkTok(realUser, 'TOKEN-REAL', 30);
  mkTok(testUser, 'TOKEN-EXPIRED', -5);

  const r1 = await call('GET', '/api/qa-entry/TOKEN-GOOD');
  const ck = String((r1.headers && (r1.headers['Set-Cookie'] || r1.headers['set-cookie'])) || '');
  ok(r1.status === 302, '١) توكن صالح لحساب فحص → 302', r1.status + ' ' + String(r1.body).slice(0, 60));
  ok(/Location.*\/app\/staff\//.test(JSON.stringify(r1.headers || {})), '٢) التحويل على /app/staff/', JSON.stringify(r1.headers || {}).slice(0, 120));
  ok(/sid=/.test(ck), '٣) بيحط كوكي جلسة sid', ck.slice(0, 40));
  const r2 = await call('GET', '/api/qa-entry/TOKEN-GOOD');
  ok(r2.status === 404, '٤) نفس اللينك تاني → 404 (مرة واحدة بس)', r2.status);
  const r3 = await call('GET', '/api/qa-entry/TOKEN-REAL');
  ok(r3.status === 403, '٥) حساب حقيقي (is_test=0) مرفوض', r3.status);
  const r4 = await call('GET', '/api/qa-entry/TOKEN-EXPIRED');
  ok(r4.status === 404, '٦) توكن منتهي مرفوض', r4.status);
  const r5 = await call('GET', '/api/qa-entry/TOKEN-NOPE');
  ok(r5.status === 404, '٧) توكن مش موجود مرفوض', r5.status);
  const row = D.db.prepare("SELECT revoked_at FROM auth_tokens WHERE hash=?").get(H('TOKEN-GOOD'));
  ok(row && row.revoked_at, '٨) التوكن اتحرق في القاعدة (revoked_at)', JSON.stringify(row));
  console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
