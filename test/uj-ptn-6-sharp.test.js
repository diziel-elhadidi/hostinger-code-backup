'use strict';
// test/uj-ptn-6-sharp.test.js — UJ-PTN-6: أداء الشريك
// performance(partner, month) بيجمع نقلات الشريك (عميل أو مورد) من computeAll: عدد، إيراد، هامش،
// ومجموع شهري لآخر ١٢ شهر — والملغاة مستبعدة والفلترة على الشهر المطلوب.
const fs = require('node:fs'), path = require('node:path'), Module = require('node:module');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + x : '')); } };

const DIR = '/home/sandbox/dz-test-ptn6-' + process.pid;
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
function stub(f, ex) { try { const p = require.resolve(path.join(ROOT, f)); const m = new Module(p); m.filename = p; m.loaded = true; m.exports = ex; require.cache[p] = m; } catch (e) { } }
stub('envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => true, testAllowOn: () => true, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) });
stub('procsafe', { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } });

const D = require(path.join(ROOT, 'db'));
const K = require(path.join(ROOT, 'compute'));
stub('compute', { computeAll: () => ({ R: { operations: [
  { code: 'PT6-1', client: 'PTY-P6', supplier: 'S1', status: 'تم التسليم', cinv: 5000, margin: 1000, start_date: '2026-11-03' },
  { code: 'PT6-2', client: 'PTY-P6', supplier: 'S1', status: 'تم التسليم', cinv: 3000, margin: 800, start_date: '2026-11-20' },
  { code: 'PT6-3', client: 'PTY-OTHER', supplier: 'PTY-P6', status: 'تم التسليم', cinv: 2000, margin: 500, start_date: '2026-10-05' },
  { code: 'PT6-4', client: 'PTY-P6', supplier: 'S1', status: 'ملغاة', cinv: 9000, margin: 4000, start_date: '2026-11-07' }
] } }), BASE: 'EGP', TEST_FLAG: () => false });

const P = (() => { try { return require(path.join(ROOT, 'partners')); } catch (e) { return null; } })();
ok('موديول الشركاء فيه أداء الشريك', !!P && typeof P.performance === 'function');

// سجل شريك مرتبط بطرف
try { D.db.prepare("INSERT INTO parties(code,name,type,status,created_at,is_test) VALUES('PTY-P6','شريك اختبار','شريك','نشط',?,0)").run(D.now()); } catch (e) { }
try { D.db.prepare("INSERT INTO partners(code,party,name,share_pct,kind,status,created_at) VALUES('PN-P6','PTY-P6','شريك اختبار',25,'شريك مؤسس','نشط',?)").run(D.now()); } catch (e) { }

const perf = P && P.performance ? P.performance('PN-P6', '2026-11', 'EGP') : null;
ok('بيرجّع كائن أداء', !!perf && typeof perf === 'object');
ok('الطرف المرتبط اتقرا', !!perf && perf.party === 'PTY-P6', perf && perf.party);
ok('عدد نقلات الشهر (الملغاة مستبعدة)', !!perf && perf.trips === 2, perf && perf.trips);
ok('إيراد الشهر = ٨٠٠٠', !!perf && perf.revenue === 8000, perf && perf.revenue);
ok('هامش الشهر = ١٨٠٠', !!perf && perf.margin === 1800, perf && perf.margin);
ok('الإجمالي التاريخي = ٣ نقلات', !!perf && perf.all_time && perf.all_time.trips === 3, perf && JSON.stringify(perf.all_time));
ok('مجموع شهري بترتيب الشهور', !!perf && Array.isArray(perf.by_month) && perf.by_month.length === 2 && perf.by_month[0].month === '2026-10' && perf.by_month[1].month === '2026-11', perf && JSON.stringify(perf.by_month));
ok('حدود الشهر (from/to)', !!P && P.monthBounds('2026-11').from === '2026-11-01' && P.monthBounds('2026-11').to === '2026-11-30', P && JSON.stringify(P.monthBounds('2026-11')));
const none = P && P.performance ? P.performance('PN-NO', '2026-11', 'EGP') : null;
ok('شريك بلا طرف بيرجّع ملاحظة مش انفجار', !!none && none.party === null && typeof none.note === 'string', none && JSON.stringify(none));

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
process.exit(fail ? 1 : 0);
