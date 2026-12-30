'use strict';
// agent-daily-cap-not-enforced.test.js — AGENT-DAILY-CAP-NOT-ENFORCED
// created_at مخزّن UTC والسقف اليومي بيتحسب بيوم القاهرة. substr على النص كان بياخد يوم UTC،
// فبين ١٢ و٢ الفجر القاهرة الاقتراحات بتتحسب على إمبارح والسقف مايتطبقش. الحل: يوم القاهرة لكل صف.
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
const DZ = require(path.join(ROOT, 'dzday'));
const A = require(path.join(ROOT, 'opsagents'));
const day = DZ.today();
const prev = (() => { const t = new Date(Date.parse(day + 'T00:00:00Z')); t.setUTCDate(t.getUTCDate() - 1); return t.toISOString().slice(0, 10); })();
// 00:30 القاهرة = 22:30 UTC اليوم اللي قبله — الحالة اللي العيب بيظهر فيها
const tsCairoEarly = new Date(Date.parse(day + 'T00:30:00+02:00')).toISOString();
const tsCairoLatePrev = new Date(Date.parse(prev + 'T23:30:00+02:00')).toISOString();
ok(tsCairoEarly.slice(0, 10) !== day, 'الصف متخزّن بيوم UTC مختلف عن يوم القاهرة (الحالة نفسها)', { utc: tsCairoEarly.slice(0, 10), cairo: day });

D.db.prepare("INSERT INTO agent_suggestions(agent,kind,title,status,created_at,updated_at,dedupe) VALUES('pricing','price','أ','pending',?,?,?)").run(tsCairoEarly, tsCairoEarly, 'cap-t1');
D.db.prepare("INSERT INTO agent_suggestions(agent,kind,title,status,created_at,updated_at,dedupe) VALUES('pricing','price','ب','pending',?,?,?)").run(tsCairoEarly, tsCairoEarly, 'cap-t2');
D.db.prepare("INSERT INTO agent_suggestions(agent,kind,title,status,created_at,updated_at,dedupe) VALUES('pricing','price','ج','pending',?,?,?)").run(tsCairoLatePrev, tsCairoLatePrev, 'cap-t3');

try { D.setSetting('agent_pricing_cap_day', 2, 'test'); } catch (e) { }
const hit = A.capHit('pricing');
ok(!!hit && hit.cap === 'day', 'السقف اليومي اتمسك على الاقتراحين اللي بعد نص الليل بتوقيت القاهرة', hit);
ok(hit && hit.used === 2, 'وعدّهم ٢ (مش صفر) — الاتنين في نفس يوم القاهرة', hit && hit.used);
ok(hit && hit.limit === 2, 'والحد ٢', hit && hit.limit);
ok(!A.capHit('collect'), 'وكيل تاني مالهوش اقتراحات — مش متأثر', A.capHit('collect'));
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
