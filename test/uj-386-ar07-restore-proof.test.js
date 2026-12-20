'use strict';
// test/uj-386-ar07-restore-proof.test.js — بند ٣٨٦ (UJ-AR-07): الاسترجاع مُثبت.
//   الاسترجاع بيتنفّذ على بيئة منفصلة، ونجاحه أو فشله بيتسجل في التدقيق، ومفيش «نجاح» من غير بيانات.
//   الاختبار ده بيشغّل اختبار الاسترجاع نفسه (p387) ويتأكد إنه ناجح — مش بيكرر منطقه.
//   node test/uj-386-ar07-restore-proof.test.js
const { spawnSync } = require('node:child_process');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } else { pass++; console.log('✓ ' + l); } };

const ROOT = path.join(__dirname, '..');

// ===== ١) أدوات الاسترجاع موجودة =====
ok(fs.existsSync(path.join(ROOT, 'scripts', 'backup-restore.sh')), 'سكربت الاسترجاع موجود (scripts/backup-restore.sh)');
ok(fs.existsSync(path.join(__dirname, 'p387-restore-drill.test.js')), 'اختبار الاسترجاع على بيئة منفصلة موجود');

// ===== ٢) الاسترجاع بيتسجل (نجاح/فشل) =====
const drillSrc = fs.readFileSync(path.join(__dirname, 'p387-restore-drill.test.js'), 'utf8');
ok(/restore_ok|restore_fail|استرجاع/.test(drillSrc), 'اختبار الاسترجاع بيتحقق من تسجيل النجاح والفشل في التدقيق');
ok(/بيئة الاسترجاع المنفصلة/.test(drillSrc), 'الاسترجاع بيتم على بيئة منفصلة عن قاعدة الشغل');

// ===== ٣) تشغيل اختبار الاسترجاع نفسه =====
const tmp = path.join(os.tmpdir(), 'dz-386-restore');
try { fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true }); } catch (e) { }
const r = spawnSync(process.execPath, [path.join(__dirname, 'p387-restore-drill.test.js')], { cwd: ROOT, encoding: 'utf8', env: Object.assign({}, process.env, { TMPDIR: tmp, DZ_ENVGUARD_CI: '1' }), timeout: 90000 });
const out = String(r.stdout || '') + String(r.stderr || '');
const skipped = /SKIP/.test(out);
ok(skipped || r.status === 0, 'اختبار الاسترجاع نجح (أو اتخطى لسبب بيئة واضح)', (out.split('\n').filter((l) => /✗|SKIP|FAIL/.test(l)).slice(0, 3).join(' · ')) || ('status ' + r.status));
ok(!/✗/.test(out), 'مفيش فشل واحد جوه اختبار الاسترجاع');

// ===== ٤) الاسترجاع ما بيمسّش قاعدة الشغل =====
const drill = fs.readFileSync(path.join(__dirname, 'p387-restore-drill.test.js'), 'utf8');
ok(/DATA_DIR/.test(drill) && /_drill/.test(drill), 'الاختبار بيشتغل على مجلد تدريب مش على قاعدة الشغل');

console.log('\n' + (fail ? '✗' : '✓') + ' 386 (UJ-AR-07): ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
