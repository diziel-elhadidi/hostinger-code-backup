'use strict';
// uj-rf-6-sharp.test.js — UJ-RF-6 «سقف ومدة للمكافأة»: المكافأة بتتسقّف على سقف الإعداد، وبتنتهي بعد المدة، والمنتهية ما بتتصرفش.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const DIR = path.join(os.homedir(), '.dz-test-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db'));
const R = require(path.join(ROOT, 'referral'));
R.ensure();
const mkUser = (username, extra) => { const cols = Object.assign({ username, name: username, role: 'client', active: 1 }, extra || {}); const k = Object.keys(cols), v = k.map((x) => cols[x]); return Number(D.db.prepare('INSERT INTO users (' + k.join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...v).lastInsertRowid); };
const done = () => { console.log('\n' + pass + ' ✓ / ' + fail + ' ✗'); fs.rmSync(DIR, { recursive: true, force: true }); process.exit(fail ? 1 : 0); };
const cap = R.capAmount(1000, 500);
ok(cap.amount === 500 && cap.capped === true, 'مكافأة فوق السقف بتتسقّف (١٠٠٠ → ٥٠٠)', cap);
const under = R.capAmount(100, 500);
ok(under.amount === 100 && under.capped === false, 'تحت السقف بتفضل زي ما هي', under);
const noCap = R.capAmount(1000, 0);
ok(noCap.amount === 1000 && noCap.capped === false, 'سقف صفر = مفيش سقف', noCap);
const e30 = R.expiresAt(30);
const want = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
ok(e30 === want, 'المدة ٣٠ يوم = تاريخ الانتهاء بعد ٣٠ يوم', [e30, want]);
ok(R.expiresAt(0) === null, 'مدة صفر = مفيش انتهاء', R.expiresAt(0));
// مكافأة منتهية ما بتتصرفش وبتتحول expired
try { R.ensureRewardCols(); } catch (e) { }
const u = mkUser('rf6-u', { party: 'P1' });
const yday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
const rid = Number(D.db.prepare("INSERT INTO rewards (referrer_user, referred_user, amount, status, expires_at, created_at) VALUES (?,?,?,?,?,?)").run(u, u + 1000, 100, 'eligible', yday, new Date().toISOString()).lastInsertRowid);
let threw = null; try { R.redeem(rid, { id: u }); } catch (e) { threw = e; }
ok(threw && threw.status === 409 && /منتهية/.test(threw.message), 'صرف مكافأة منتهية = مرفوض ٤٠٩', threw && threw.message);
ok(D.db.prepare('SELECT status FROM rewards WHERE id=?').get(rid).status === 'expired', 'وحالتها بقت expired');
done();
