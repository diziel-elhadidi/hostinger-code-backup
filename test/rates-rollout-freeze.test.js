'use strict';
// RATES-ROLLOUT-FREEZE — النقلات المتفق عليها قبل الترحيل تفضل على نسبها.
//   node test/rates-rollout-freeze.test.js
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), cp = require('node:child_process');
const ROOT = path.join(__dirname, '..');
const SCRIPT = path.join(ROOT, 'ops', 'rates-rollout-1225.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } };
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-roll-'));
const DB = path.join(T, 'app.db');
const sh = (cmd) => cp.execFileSync('sqlite3', [DB, cmd], { encoding: 'utf8' });
sh(`CREATE TABLE settings(k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE operations(code TEXT PRIMARY KEY, status TEXT, c_rate REAL, ins_price REAL, approval TEXT, is_test REAL);
CREATE TABLE op_split(id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT UNIQUE NOT NULL, admin_fee_pct REAL, diesel_margin_pct REAL, agent_commission_pct REAL, reason TEXT, set_by TEXT, set_at TEXT);
INSERT INTO settings(k,v) VALUES('env_name','"test"');
INSERT INTO settings(k,v) VALUES('pricing','{"sales_layer":{"cases":{"single":{"admin_pct":0.12,"comm_pct":0.05,"agent_pct":0.03},"consolidated":{"admin_pct":0.12,"comm_pct":0.05,"agent_pct":0.03}}}}');
INSERT INTO operations(code,status,c_rate,ins_price,approval,is_test) VALUES('OP-RL-1','تحت التشغيل',10000,2200,'معتمد',0);`);
const run = (...a) => cp.spawnSync(process.execPath, [SCRIPT, '--db', DB, ...a], { encoding: 'utf8' });
const r1 = run('--apply');
ok(r1.status === 0, 'سكربت الترحيل اشتغل (--apply)', r1.stdout + r1.stderr);
const snap = sh("SELECT operation||'|'||admin_fee_pct||'|'||diesel_margin_pct||'|'||agent_commission_pct||'|'||set_by FROM op_split WHERE operation='OP-RL-1';").trim();
ok(snap.startsWith('OP-RL-1|0.12|0.05|0.03|'), 'النقلة القديمة اتجمّدت على ٠٫١٢ / ٠٫٠٥ / ٠٫٠٣', snap);
const pricing = JSON.parse(sh("SELECT v FROM settings WHERE k='pricing';"));
const c = pricing.sales_layer.cases;
ok(Number(c.single.admin_pct) === 0.03 && Number(c.single.comm_pct) === 0.2 && Number(c.single.agent_pct) === 0.02, 'الإعدادات بقت ٣٪ / ٢٠٪ / ٢٪', JSON.stringify(c.single));
const r2 = run('--apply');
const rows2 = sh('SELECT COUNT(*) FROM op_split;').trim();
ok(r2.status === 0 && rows2 === '1', 'التشغيل التاني مابيزودش صفوف (idempotent)', rows2);
try { fs.rmSync(T, { recursive: true, force: true }); } catch (e) {}
console.log('\nRATES-ROLLOUT-FREEZE: ' + (fail ? 'FAILED ' + fail : 'ALL PASS'));
process.exit(fail ? 1 : 0);
