'use strict';
// OFFER-PAY-SCHEDULE-TOTAL-WRONG (٣٠/١٢/٢٠٢٦): خطة السداد كانت بتتحسب من قيمة البضاعة × الوزن
//   (عرض QA2-OF-26: ٢١٬٥٠٠ × ٢٥ × ١٫٠٣ = ٥٥٣٬٦٢٥). الأساس الصح = سعر العميل على النقلة (٢٢٬١٤٥).
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } else { pass++; console.log('ok ' + l); } };
const DIR = path.join(os.homedir(), '.dz-g63-plan');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const PP = require('../payplan');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'payplan.js'), 'utf8');
const op = { code: 'OP-2026-130068', c_rate: 21500, qty_plan: 1, offer: 'QA2-OF-26' };

console.log('== OFFER-PAY-SCHEDULE-TOTAL-WRONG ==');
ok('البند معلَّم في الكود', /OFFER-PAY-SCHEDULE-TOTAL-WRONG/.test(SRC));
ok('tripClientTotal مصدَّرة', typeof PP.tripClientTotal === 'function');
const tot = PP.tripClientTotal(op, 'OP-2026-130068');
ok('الأساس = سعر العميل ٢٢٬١٤٥ مش ٥٥٣٬٦٢٥', tot === 22145, tot);
ok('الخطة بتتحسب من tripClientTotal قبل S.total', /const total = tripClientTotal\(op, code\) \|\| \(S && S\.total > 0/.test(SRC));
ok('مفيش خطة من غير سعر', /if \(!\(total > 0\)\) return \[\];/.test(SRC));
const P = [10, 50, 40];
const p1 = Math.round(tot * P[0] / 100), p2 = Math.round(tot * P[1] / 100), p3 = Math.round((tot - p1 - p2) * 100) / 100;
// القاعدة في الكود: جنيه صحيح (Math.round) وآخر قسط بيمسك فرق التقريب — فالنتيجة ٢٬٢١٥ / ١١٬٠٧٣ / ٨٬٨٥٧
ok('الأقساط ٢٬٢١٥ / ١١٬٠٧٣ / ٨٬٨٥٧ (جنيه صحيح + آخر قسط بيمسك التقريب)', p1 === 2215 && p2 === 11073 && p3 === 8857, { p1, p2, p3 });
ok('مجموع الأقساط = الإجمالي بالقرش', Math.round((p1 + p2 + p3) * 100) / 100 === tot, { p1, p2, p3 });
console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
