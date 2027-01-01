'use strict';
// ============================================================================
// test/g4-TRIP-AGREE-GATE.test.js — TRIP-AGREE-GATE
// (قرار محمد ٢٨٤٩٦٩٠٩٧ عبر main: «الاتفاق بيتعرض على العميل، مفيش نقلة تبدأ قبل
//  التأكيد، بيتسجل بالاسم والوقت».)
//
// الحارس على السيرفر: أي مسار بيدخل النقلة في «في الطريق» أو التحميل بيعدّي على
// tripagree.startGate — حتى لو الشاشة عدّت. وشرط main: **مفيش نقلة شغالة تتكسر**
// (الحارس على الانتقالات الجديدة بس).
// التشغيل: node test/g4-TRIP-AGREE-GATE.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-tripagree-gate');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
let TA; try { TA = require('../tripagree'); } catch (e) { console.log('x TRIP-AGREE-GATE: الموديول مش موجود على النسخة دي (' + e.message + ')'); console.log('\nالنتيجة: 0 ✓ / 1 ✗'); process.exit(1); }
const STG = require('../stages');

const CLIENT = { username: 'client1', role: 'portal', name: 'أحمد', party: 'PT-1' };
const OPS = { username: 'ops1', role: 'operations', name: 'تشغيل' };

function seed() {
  const t = D.now();
  D.db.prepare('INSERT INTO parties(code,name,type,status,created_at) VALUES(?,?,?,?,?)').run('PT-1', 'عميل تجريبي', 'عميل مباشر', 'نشط', t);
  try { D.db.prepare('INSERT INTO offers(code,date,client,created_at) VALUES(?,?,?,?)').run('OF-1', D.now().slice(0, 10), 'PT-1', t); } catch (e) { }
  const mk = (code, extra) => {
    const cols = Object.assign({ code, status: 'تم التحميل', offer: 'OF-1', start_date: D.now().slice(0, 10), c_rate: 1000, qty_plan: 10, c_cur: 'جنيه', created_at: t }, extra || {});
    const keys = Object.keys(cols);
    D.db.prepare('INSERT INTO operations(' + keys.join(',') + ') VALUES(' + keys.map(() => '?').join(',') + ')').run(...keys.map((k) => cols[k]));
  };
  mk('OP-NEW', {});                                              // نقلة جديدة عليها عميل — محتاجة تأكيد
  mk('OP-OLD', { status: 'في الطريق' });                          // نقلة بدأت قبل النشر
  mk('OP-INT', { offer: null });                                  // نقلة من غير عميل
}

(async () => {
  seed();

  console.log('== TRIP-AGREE-GATE: نقلة جديدة عليها عميل مابتبدأش قبل التأكيد ==');
  let g = TA.startGate('OP-NEW');
  ok('قبل التأكيد: البوابة مقفولة وسببها مكتوب', g.ok === false && /مابتبدأش/.test(g.reason) && g.code === 'AGREE_NOT_CONFIRMED', g);
  TA.confirm({ code: 'OP-NEW', user: CLIENT, hash: TA.card('OP-NEW').hash, device: 'iPhone' });
  g = TA.startGate('OP-NEW');
  ok('بعد التأكيد: البوابة مفتوحة وبوقته', g.ok === true && !!g.at, g);

  console.log('== TRIP-AGREE-GATE: نقلة شغالة بالفعل ماتتكسرش ==');
  const oldG = TA.startGate('OP-OLD');
  ok('نقلة «في الطريق» قبل النشر: البوابة مابتقفلهاش', oldG.ok === true && oldG.skipped === 'already_started', oldG);
  ok('والحارس مابيكتبش تأكيد وهمي عليها', !D.db.prepare('SELECT agree_at FROM operations WHERE code=?').get('OP-OLD').agree_at);
  const intG = TA.startGate('OP-INT');
  ok('نقلة من غير عميل: مفيش اتفاق يتأكد', intG.ok === true && intG.skipped === 'no_client', intG);

  console.log('== TRIP-AGREE-GATE: الربط في المسارات (ملف:سطر) ==');
  const repo = path.join(__dirname, '..');
  const drv = fs.readFileSync(path.join(repo, 'driver.js'), 'utf8');
  const stg = fs.readFileSync(path.join(repo, 'stages.js'), 'utf8');
  const blockOf = (src, marker) => { const at = src.indexOf(marker); if (at < 0) return null; const open = src.indexOf('{', at); if (open < 0) return null; let d = 0; for (let i = open; i < src.length; i++) { if (src[i] === '{') d++; else if (src[i] === '}') { d--; if (d === 0) return src.slice(open, i + 1); } } return null; };
  const drvAt = drv.indexOf("to === 'في الطريق'"), drvGate = drv.indexOf("tripagree').startGate(cur.code)");
  ok('driver.js: بوابة الاتفاق جوّه مسار «في الطريق» (بعد فحص العهدة وقبل بوابة الدفع)', drvAt >= 0 && drvGate > drvAt && drvGate < drv.indexOf("paygate').guardMove"), { drvAt, drvGate });
  ok('stages.js: مرحلة التحميل (٨) في مسار السواق عليها startGate', /if \(st === 8 \|\| st === NUM\.MOVE_UNLOAD\) \{ const _ag = require\('\.\/tripagree'\)\.startGate\(o\.code\)/.test(stg));
  ok('stages.js: مرحلة التحميل (٨) في مسار المكتب عليها startGate', (stg.match(/TRIP-AGREE-GATE/g) || []).length >= 2);
  ok('الحارس بيمنع مش بيحذّر: بيرمي خطأ من السيرفر في المسارين', /throw _e;/.test(stg.split('TRIP-AGREE-GATE')[0].slice(-400)) && /throw _e;/.test(drv.slice(drvGate - 200, drvGate + 200)));

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
