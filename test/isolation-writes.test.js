'use strict';
// 2026-12-22 (أمر محمد 222124503 عبر main): الطبقة التانية لعزل التيست عن برود.
// ١) سجل الحارس ما يتكتبش جوه مجلد النسخ الاحتياطية بتاع برود لما العملية تيست/دريل.
// ٢) db.js ما يفتحش قاعدة جوه شجرة برود من عملية دريل.
// ٣) المقبض اللي بيفتحه db.js لقاعدة الأوبس قراءة بس.
const fs = require('node:fs'); const path = require('node:path'); const { spawnSync } = require('node:child_process');
const ROOT = path.resolve(__dirname, '..');
const DIR = require('./_drill').mk('isow-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const PROD_DATA = '/home/u203575446/ops-data';
const PROD_OPS = '/home/u203575446/ops-data/app.db';
const PROD_LOG = '/home/u203575446/private-backups-diziel/envguard-blocked.log';
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + x : '')); } else console.log('✓ ' + m); };
const mtime = (f) => { try { return fs.statSync(f).mtimeMs; } catch (e) { return 0; } };

const E = require('../envguard');
const before = mtime(PROD_LOG);
let threw = false;
try { E.assertBoot(PROD_DATA, ROOT); } catch (e) { threw = !!e.envGuard; }
ok(threw, '١) الإقلاع على بيانات برود مرفوض');
ok(fs.existsSync(path.join(DIR, 'envguard-blocked.log')), '٢) سطر المنع اتكتب جوه مجلد الدريل');
ok(mtime(PROD_LOG) === before, '٣) ملف سجل برود ما اتلمسش', 'before=' + before + ' after=' + mtime(PROD_LOG));

const run = (code, extra) => { const r = spawnSync(process.execPath, ['-e', code], { cwd: ROOT, encoding: 'utf8', env: Object.assign({}, process.env, { DATA_DIR: DIR }, extra || {}) }); return (r.stdout || '') + (r.stderr || ''); };
const out1 = run("try{require('./db');console.log('OPENED')}catch(e){console.log('REFUSED '+String(e.message).split('\\n')[0])}", { DZ_OPS_EXTERNAL: '1', OPS_DB: PROD_OPS });
ok(/REFUSED/.test(out1) && /ENV GUARD|ممنوع/.test(out1), '٤) db.js بيرفض فتح قاعدة برود من عملية دريل', out1.split('\n').filter((l) => /REFUSED|OPENED/.test(l))[0]);

const probe = path.join(DIR, 'ops-probe.db');
{ const { DatabaseSync } = require('node:sqlite'); const p = new DatabaseSync(probe); p.exec('CREATE TABLE IF NOT EXISTS t(x)'); p.close(); }
const out2 = run("const D=require('./db');if(typeof D.opsConn!=='function'){console.log('NO_EXPORT');process.exit(0)}const c=D.opsConn();if(!c){console.log('NO_CONN');process.exit(0)}console.log('CONN_OK');try{c.prepare('CREATE TABLE w(y)').run();console.log('WROTE')}catch(e){console.log('READONLY '+String(e.message).slice(0,60))}", { DZ_OPS_EXTERNAL: '1', OPS_DB: probe });
ok(/CONN_OK/.test(out2) && /READONLY/.test(out2) && !/WROTE/.test(out2), '٥) مقبض قاعدة الأوبس قراءة بس (الكتابة بترمي)', out2.split('\n').filter((l) => /READONLY|WROTE|NO_CONN|NO_EXPORT|CONN_OK/.test(l)).join(' / '));

console.log((bad ? 'FAIL' : 'OK') + ' isow — ' + (n - bad) + '/' + n);
process.exit(bad ? 1 : 0);
