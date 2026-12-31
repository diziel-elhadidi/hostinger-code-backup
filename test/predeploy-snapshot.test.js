'use strict';
// PREDEPLOY-SNAPSHOT — نسخة قبل النشر، وفشلها يمنع النشر.
//   node test/predeploy-snapshot.test.js
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), cp = require('node:child_process');
const ROOT = path.join(__dirname, '..');
const SH = path.join(ROOT, 'ops', 'predeploy-snapshot.sh');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } };
const run = (env) => cp.spawnSync('bash', [SH, 'abc1234'], { env: Object.assign({}, process.env, env), encoding: 'utf8' });

const T = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-pdsnap-'));
const src = path.join(T, 'src.db');
try { cp.execFileSync('sqlite3', [src, 'CREATE TABLE t(a); INSERT INTO t VALUES(1);']); } catch (e) { fs.writeFileSync(src, 'x'.repeat(4096)); }
const out = path.join(T, 'backups');

const r1 = run({ SRC_DB: src, OUT_ROOT: out, MIN_BYTES: '1' });
ok(r1.status === 0 && /PREDEPLOY_BACKUP_OK/.test(r1.stdout), 'نسخة اتعملت وخرجها OK', r1.stdout + r1.stderr);
const dirs = fs.existsSync(out) ? fs.readdirSync(out).filter(d => /^predeploy-abc1234-/.test(d)) : [];
ok(dirs.length === 1, 'المجلد باسم predeploy-<sha>-<timestamp>', dirs.join(','));
const dst = dirs.length ? path.join(out, dirs[0], 'app.db') : '';
ok(!!dst && fs.existsSync(dst) && fs.statSync(dst).size > 0, 'app.db موجود وحجمه > ٠', dst);

const r2 = run({ SRC_DB: path.join(T, 'nope.db'), OUT_ROOT: out, MIN_BYTES: '1' });
ok(r2.status !== 0 && /PREDEPLOY_BACKUP_FAIL source-missing/.test(r2.stdout), 'المصدر مش موجود ⇒ فشل معلن (النشر بيقف)', r2.status + ' ' + r2.stdout);

const r3 = run({ SRC_DB: src, OUT_ROOT: out, MIN_BYTES: '104857600' });
ok(r3.status !== 0 && /PREDEPLOY_BACKUP_FAIL small=/.test(r3.stdout), 'نسخة أصغر من الحد ⇒ فشل معلن', r3.status + ' ' + r3.stdout);

// ٢٦ ديسمبر ٢٠٢٦ (أمر main بعد مراجعة كلود — البند ٥): مفيش cp fallback خالص.
const shSrc = fs.readFileSync(SH, 'utf8');
ok(!/\|\|\s*cp -p/.test(shSrc) && !/^\s*cp -p "\$SRC_DB"/m.test(shSrc), 'مفيش cp fallback في السكربت (نسخة مقطوعة ممنوعة)',
  shSrc.split('\n').filter((l) => /cp -p/.test(l)).join(' | '));
const fake = fs.mkdtempSync(path.join(os.homedir(), '.dz-fakebin-'));   // /tmp على السيرفر noexec — الفيك لازم يكون في الهوم
fs.writeFileSync(path.join(fake, 'sqlite3'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
const out2 = path.join(T, 'backups2');
const r4 = run({ SRC_DB: src, OUT_ROOT: out2, MIN_BYTES: '1', PATH: fake + ':' + process.env.PATH });
const d2 = fs.existsSync(out2) ? fs.readdirSync(out2).filter((d) => /^predeploy-abc1234-/.test(d)) : [];
const copied = d2.length ? fs.existsSync(path.join(out2, d2[0], 'app.db')) : false;
ok(r4.status !== 0 && /PREDEPLOY_BACKUP_FAIL/.test(r4.stdout) && !copied,
  '.backup بيفشل ⇒ فشل معلن ومفيش نسخة بـcp', r4.status + ' ' + r4.stdout + ' copied=' + copied);
try { fs.rmSync(fake, { recursive: true, force: true }); } catch (e) {}

const gate = fs.readFileSync(path.join(ROOT, 'scripts', 'predeploy-gate.sh'), 'utf8');
const iSnap = gate.indexOf('predeploy-snapshot.sh');
const iDeploy = gate.indexOf('bash "$REPO/ops/deploy-guarded.sh"');
ok(iSnap > 0, 'البوابة بتنادي predeploy-snapshot.sh', iSnap);
ok(iSnap > 0 && iDeploy > 0 && iSnap < iDeploy, 'النسخة بتتعمل قبل النشر (ترتيب في السكربت)', JSON.stringify({ iSnap, iDeploy }));
ok(/predeploy-snapshot\.sh[\s\S]{0,240}exit 1/.test(gate), 'فشل النسخة بيوقف النشر (exit 1)', 'مفيش ربط');

try { fs.rmSync(T, { recursive: true, force: true }); } catch (e) {}
console.log('\nPREDEPLOY-SNAPSHOT: ' + (fail ? 'FAILED ' + fail : 'ALL PASS'));
process.exit(fail ? 1 : 0);
