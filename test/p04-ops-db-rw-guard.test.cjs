'use strict';
// P04 · OPS-DB-RW-UNGUARDED — db.js كان بيفتح قاعدة جوه شجرة برود قراءة وكتابة بمتغير بيئة واحد (DZ_OPS_EXTERNAL=1).
// المطلوب إثباته بالكود الحقيقي (مش بقراءة نص):
//   (١) الاتصال بقاعدة الأوبس بيتفتح readOnly دايمًا ⇒ أي كتابة عليه بترمي.
//   (٢) لو التشغيل دريل والمسار جوه شجرة برود، الحارس envguard بيمنع العملية كلها قبل الفتح (مش _ops=null في صمت).
const { spawnSync } = require('node:child_process');
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.resolve(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

const run = (code, env) => spawnSync(process.execPath, ['-e', code], { cwd: ROOT, env: Object.assign({}, process.env, env || {}), encoding: 'utf8', timeout: 90000 });

// (١) الاتصال مقروء بس: نفتح قاعدة مؤقتة فيها جدول، وبعد الفتح نحاول نكتب
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'opsdb-'));
const opsFile = path.join(tmp, 'ops.db');
const seed = run("const {DatabaseSync}=require('node:sqlite'); const d=new DatabaseSync(process.env.OPS_DB); d.exec('CREATE TABLE IF NOT EXISTS t(x TEXT)'); d.exec(\"INSERT INTO t VALUES('a')\"); d.close(); console.log('SEEDED');", { OPS_DB: opsFile });
ok(/SEEDED/.test(seed.stdout || ''), 'قاعدة الأوبس التجريبية اتجهزت', (seed.stdout || seed.stderr || '').slice(0, 120));

const r1 = run("const D=require('./db'); const c=D.opsConn(); if(!c) { console.log('NO_CONN'); process.exit(0);} let w='none'; try { c.exec(\"INSERT INTO t VALUES('b')\"); w='wrote'; } catch(e) { w='blocked:'+String(e.message||e).slice(0,60); } let n=0; try { n=c.prepare('SELECT COUNT(*) AS n FROM t').get().n; } catch(e) {} console.log('RESULT '+w+' rows='+n);", { DZ_OPS_EXTERNAL: '1', OPS_DB: opsFile });
const line1 = (r1.stdout || '').split('\n').find(l => /RESULT|NO_CONN/.test(l)) || '';
console.log('  (' + line1.trim().slice(0, 160) + ')');
ok(/RESULT blocked:/.test(line1), 'الكتابة على اتصال الأوبس مرفوضة (readOnly)', line1.trim().slice(0, 140));
ok(/rows=1/.test(line1), 'القراءة شغالة على نفس الاتصال', line1.trim().slice(0, 140));

// (٢) الحارس: دريل + مسار جوه شجرة برود ⇒ العملية بتوقف قبل الفتح
const r2 = run("try { const D=require('./db'); const c=D.opsConn(); console.log('OPENED '+(c?'conn':'null')); } catch(e) { console.log('GUARD '+String(e.message||e).slice(0,120)); process.exit(7); }", { DZ_OPS_EXTERNAL: '1', OPS_DB: '/home/u203575446/ops-data/app.db' });
const out2 = (r2.stdout || '') + (r2.stderr || '');
console.log('  (' + out2.trim().split('\n').filter(Boolean).slice(-1)[0] + ')');
ok(r2.status !== 0 && /ENV GUARD|ممنوع/.test(out2), 'دريل + قاعدة جوه شجرة برود ⇒ العملية بتوقف بالحارس', 'exit=' + r2.status + ' ' + out2.trim().slice(0, 120));
ok(!/OPENED conn/.test(out2), 'مفيش فتح صامت لقاعدة برود (مش _ops=null في سر)', out2.trim().slice(0, 100));

fs.rmSync(tmp, { recursive: true, force: true });
console.log('\n' + (fail ? 'FAIL' : 'OK') + ' p04-opsdb — ' + pass + ' ناجح، ' + fail + ' فاشل');
if (!pass) { console.log('صفر فحوص = دليل باطل'); process.exit(2); }
process.exit(fail ? 1 : 0);
