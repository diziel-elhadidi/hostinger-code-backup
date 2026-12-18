'use strict';
// test/463-det-review.test.js — بند ٤٦٣: زيادة التحفيل (العطلة بالساعات) فوق ١٠٪ تروح مراجعة.
//   القاعدة في compute.js: detHoursCalc بترجع review_required لما الزيادة عن ساعات السماح تتعدى ١٠٪،
//   وcomputeAll بتحوّل حالة العطلة لـDET_WAIT (مفيش اعتماد تلقائي) وبتنبّه الأوبريشن.
// التشغيل: node test/463-det-review.test.js
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-463');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const K = require('../compute');
const M = require('../meta');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'compute.js'), 'utf8');

const FREE = M.detHourly({}).free_hours;   // ساعات السماح الافتراضية من الإعدادات
const base = { det_on: ['التحميل', 'التعتيق'], det_kind: M.DET_KINDS[0], det_unload_hours: 0, from_place_id: null, to_place_id: null, truck: null, client: null };
const calc = (load) => K.detHoursCalc(Object.assign({}, base, { det_load_hours: load }), { S: {}, places: new Map() });

// ===== ١) تحت ١٠٪: مفيش مراجعة =====
let r = calc(FREE * 1.05);
ok(r && r.review_required === false, 'زيادة ٥٪ → مفيش مراجعة', r && r.review_required);
ok(Array.isArray(r.review_sites) && r.review_sites.length === 0, 'مفيش مواقع مراجعة', r && r.review_sites);

// ===== ٢) بالظبط ١٠٪: لسه مفيش مراجعة (القاعدة أكبر من ١٠٪) =====
r = calc(FREE * 1.10);
ok(r && r.review_required === false, 'زيادة ١٠٪ بالظبط → لسه مفيش مراجعة (الشرط أكبر من، مش يساوي)', r && r.review_required);

// ===== ٣) فوق ١٠٪: مراجعة إجبارية =====
r = calc(FREE * 1.25);
ok(r && r.review_required === true, 'زيادة ٢٥٪ → مراجعة', r && r.review_required);
ok(r.review_sites.length === 1 && Math.round(r.review_sites[0].over_pct) === 25, 'الموقع المتأخر والنسبة ٢٥٪ بيتبلّغوا', r && r.review_sites);
r = calc(FREE * 3);
ok(r && r.review_required === true && Math.round(r.review_sites[0].over_pct) === 200, 'زيادة ٢٠٠٪ → مراجعة كمان', r && r.review_sites[0]);

// ===== ٤) جوه السماح: مفيش زيادة أصلاً =====
r = calc(FREE);
ok(r && r.review_required === false && r.sites[0].over_pct === 0, 'عند حد السماح بالظبط → مفيش زيادة', r && r.sites[0]);

// ===== ٥) القاعدة متطبقة في مسار الحساب الكامل: مفيش اعتماد تلقائي + تنبيه أوبريشن =====
ok(/_det_over_review = !!\(hRec && !hSnap && hc && hc\.review_required\)/.test(SRC), 'computeAll بيقرا review_required على النقلة');
ok(/if \(o\._det_over_review && o\.det_status === M\.DET_OK\) \{ o\.det_status = M\.DET_WAIT/.test(SRC), 'زيادة فوق ١٠٪ بتحوّل الحالة لـDET_WAIT (مفيش اعتماد تلقائي)');
ok(/o\._det_over_review[\s\S]{0,400}محتاجة مراجعة أوبريشن/.test(SRC), 'وفي تنبيه للأوبريشن بالنسبة');

console.log('\n463: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
