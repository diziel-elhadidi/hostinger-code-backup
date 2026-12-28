'use strict';
// test/evt2-disp072-proof.test.cjs
// UJ-DISP-07-2 (التأخير/العطلة) + UJ-EVT-2 (مصدر «معرض / فعالية»)
// الغرض: إثبات إن الاتنين موجودين فعلًا في الكود — مش بناء جديد.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };
const eq = (g, w, l) => ok(String(g) === String(w), l, `متوقع ${w} · طلع ${g}`);
const DIR = path.join(os.homedir(), '.dz-test-evt2-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
for (const [m, ex] of [['envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) }], ['procsafe', { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } }]]) {
  try { const p = require.resolve('../' + m); require.cache[p] = { id: p, filename: p, loaded: true, exports: ex }; } catch (e) { }
}
const D = require('../db');
const M = require('../meta');
const DW = require('../dwell');

// ---------- UJ-EVT-2: مصدر «معرض / فعالية» ----------
const SRC = 'معرض / فعالية';
const sources = (D.getSettings().lists && D.getSettings().lists.lead_sources) || M.DEFAULT_LISTS.lead_sources;
ok(Array.isArray(sources) && sources.includes(SRC), '«معرض / فعالية» في قايمة مصادر العملاء المحتملين', (sources || []).join(' · '));
ok(M.DEFAULT_LISTS.lead_sources.includes(SRC), 'وموجودة في الافتراضيات كمان (meta.js)');
// الفورم بيقبل المصدر لو في القايمة، وبيرجع للافتراضي لو مش فيها
const accepted = (v, list) => (list || []).includes(v) ? v : 'الموقع';
eq(accepted(SRC, sources), SRC, 'الفورم بيحفظ «معرض / فعالية» زي ما هي');
eq(accepted('مصدر مخترع', sources), 'الموقع', 'وأي مصدر مش في القايمة بيرجع لـ«الموقع» — يعني القايمة هي المرجع');
// العمود بيستقبل القيمة فعلًا
const lead = D.insert('leads', { name: 'عميل من معرض', contact: 'عميل من معرض', stage: 'جديدة', source: SRC }, 'test');
eq(D.db.prepare('SELECT source FROM leads WHERE code=?').get(lead).source, SRC, 'العميل المحتمل بيتسجل بمصدره «معرض / فعالية»');
ok(sources.length >= 9, 'القايمة فيها ٩ مصادر (٧ القديمة + بروكر + معرض/فعالية)', sources.length);

// ---------- UJ-DISP-07-2: التأخير / العطلة ----------
// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد): **مفيش ٦ ساعات مجانية** — أول ٦ ساعات بتتحاسب.
//   الافتراضي في الكود `det_free_hours_load/unload = 0` (dwell.js:49-50)، والحساب بالبلوكات: ceil(الساعات ÷ ٦).
//   التيست القديم كان بيحرس «٦ ساعات مجانية» فكان بيفشل على القرار الجديد — الأرقام هنا اتحدّثت على القرار.
// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد): العطلة بتتحسب **حيّة** طول ما العربية واقفة (من غير علامة «خلص»)، فالنهاية = الوقت الحالي.
const H = 3600000;
const iso = (msAgo) => new Date(Date.now() - msAgo).toISOString();
const op = (marks, extra) => Object.assign({ code: 'OP-T', status: 'جاري التنفيذ', dwell_json: JSON.stringify({ marks, acks: Object.fromEntries(Object.keys(marks).map((k) => [k, { at: marks[k].at, by: 'client' }])) }) }, extra || {});

let r = DW.compute({ code: 'OP-0', dwell_json: null });
eq(r.fee_egp, 0, 'نقلة من غير علامات = صفر عطلة');

// تحميل ٤ ساعات — مفيش مهلة مجانية: بيتحاسب من أول ساعة (بلوك واحد)
r = DW.compute(op({ load_arrived: { at: iso(10 * H), by: 'driver' }, load_done: { at: iso(6 * H), by: 'driver' } }));
eq(r.hours.load, 4, 'تحميل ٤ ساعات = ٤ ساعات محسوبة (مفيش مهلة مجانية)');
eq(r.blocks.load, 1, '٤ ساعات = بلوك واحد (كل ٦ ساعات بلوك)');
eq(r.fee_egp, 500, 'ومفيش فلوس مجانية — بلوك × ٥٠٠');

// تحميل ١٣ ساعة — ٣ بلوكات × ٥٠٠ (مفيش طرح ٦ ساعات)
r = DW.compute(op({ load_arrived: { at: iso(20 * H), by: 'driver' }, load_done: { at: iso(7 * H), by: 'driver' } }));
eq(r.hours.load, 13, 'تحميل ١٣ ساعة = ١٣ ساعة محسوبة');
eq(r.blocks.load, 3, '١٣ ساعة = ٣ بلوكات (ceil(١٣÷٦))');
eq(r.fee_before_discount, 1500, '٣ بلوك × ٥٠٠ = ١٥٠٠ جنيه');
eq(r.fee_egp, 1500, 'والإجمالي ١٥٠٠');

// فرق بين علامة السواق وإقرار العميل = «فيها فرق»
const t = iso(20 * H);
r = DW.compute({ code: 'OP-F', dwell_json: JSON.stringify({ marks: { load_arrived: { at: t, by: 'driver' } }, acks: { load_arrived: { at: new Date(Date.parse(t) + 90 * 60000).toISOString(), by: 'client' } } }) });
// 2026-12-19 (قرار محمد عبر main · dwell.js:52 و97): مفيش مقارنة بإقرار العميل — وقت السواق هو الأساس
// ومفيش حالة «فيها فرق» من فرق تأكيد. التيست ده كان بيقيس السلوك القديم اللي اتشال بقرار.
// ٢٨ ديسمبر ٢٠٢٦: النقلة هنا **حياة** (وصل التحميل من غير «خلص») فبتتحسب حيّة — العلم الظاهر `dwell_over_free` مش فرق إقرار.
// اللي بنحرسه: إقرار العميل نفسه مابيعملش أي علم ولا حالة «فيها فرق».
ok(r.review.reasons.every((x) => x.kind !== 'ack_diff'), 'إقرار العميل مش بيعمل علم فرق — وقت السواق هو الأساس', JSON.stringify((r.review.reasons || []).map((x) => x.kind)));
ok(!r.flagged.includes('load_arrived'), 'ومرحلة «وصل التحميل» نفسها مش متعلّمة بفرق إقرار', JSON.stringify(r.flagged));
ok(r.flagged.every((st) => (r.review.reasons || []).some((x) => x.kind === 'dwell_over_free' && x.stage === st)), 'أي علم هنا سببه العطلة الحيّة مش الإقرار', JSON.stringify(r.flagged));

// الخصم بسبب
r = DW.compute(op({ load_arrived: { at: iso(20 * H), by: 'driver' }, load_done: { at: iso(7 * H), by: 'driver' } }, { dwell_discount_pct: 40, dwell_discount_reason: 'ظروف تحميل', dwell_discount_by: 'ops' }));
eq(r.fee_before_discount, 1500, 'قبل الخصم ١٥٠٠');
eq(r.fee_egp, 900, 'بعد خصم ٤٠٪ = ٩٠٠');

// الأرقام من الإعدادات مش من الكود
D.setSetting('free_load_hours', 0); D.setSetting('dwell_hour_fee_egp', 0); D.setSetting('dwell_block_fee_egp', 300);
r = DW.compute(op({ load_arrived: { at: iso(10 * H), by: 'driver' }, load_done: { at: iso(4 * H), by: 'driver' } }));
eq(r.free.load, 0, 'المهلة المجانية بقت صفر من الإعدادات');
eq(r.block_fee_egp, 300, 'وسعر البلوك بقى ٣٠٠ من الإعدادات');
eq(r.fee_egp, 300, '٦ ساعات زيادة = بلوك واحد × ٣٠٠');

// الحفظ بيكتب على النقلة (dwell_state/dwell_fee)
D.db.prepare('INSERT INTO operations(code,status,dwell_json) VALUES(?,?,?)').run('OP-SAVE', 'جاري التنفيذ', null);
D.setSetting('dwell_block_fee_egp', 300); D.setSetting('free_load_hours', 6);
DW.record({ op: 'OP-SAVE', stage: 'load_arrived', at: iso(20 * H), user: { role: 'operations', username: 'ops' } });
DW.record({ op: 'OP-SAVE', stage: 'load_done', at: iso(7 * H), user: { role: 'operations', username: 'ops' } });
const row = D.db.prepare('SELECT dwell_state, dwell_fee, dwell_flagged, dwell_json FROM operations WHERE code=?').get('OP-SAVE');
eq(Number(row.dwell_fee), 900, 'تسجيل المراحل كتب قيمة العطلة على النقلة نفسها (١٣ ساعة تحميل = ٣ بلوكات × ٣٠٠ — مفيش مهلة مجانية)', String(row.dwell_fee));
ok(row.dwell_state, 'وكتب حالتها', row.dwell_state);
ok(row.dwell_json && JSON.parse(row.dwell_json).marks.load_arrived, 'والعلامات محفوظة في dwell_json');

console.log('\n' + (fail ? 'FAILED' : 'ALL PASS') + ' — ' + pass + ' ok / ' + fail + ' failed');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
process.exit(fail ? 1 : 0);
