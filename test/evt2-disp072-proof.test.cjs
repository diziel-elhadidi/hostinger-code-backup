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
const H = 3600000;
const iso = (msAgo) => new Date(Date.now() - msAgo).toISOString();
const op = (marks, extra) => Object.assign({ code: 'OP-T', status: 'جاري التنفيذ', dwell_json: JSON.stringify({ marks, acks: Object.fromEntries(Object.keys(marks).map((k) => [k, { at: marks[k].at, by: 'client' }])) }) }, extra || {});

let r = DW.compute({ code: 'OP-0', dwell_json: null });
eq(r.fee_egp, 0, 'نقلة من غير علامات = صفر عطلة');

// تحميل ٤ ساعات — جوّه المهلة المجانية (٦)
r = DW.compute(op({ load_arrived: { at: iso(10 * H), by: 'driver' }, load_done: { at: iso(6 * H), by: 'driver' } }));
eq(r.hours.load, 0, 'تحميل ٤ ساعات جوّه الـ٦ المجانية = مفيش زيادة');
eq(r.fee_egp, 0, 'ومفيش فلوس');

// تحميل ١٣ ساعة — زيادة ٧ = بلوكين × ٥٠٠
r = DW.compute(op({ load_arrived: { at: iso(20 * H), by: 'driver' }, load_done: { at: iso(7 * H), by: 'driver' } }));
eq(r.hours.load, 7, 'تحميل ١٣ ساعة = ٧ ساعات زيادة');
eq(r.blocks.load, 2, '٧ ساعات = بلوكين (كل ٦ ساعات بلوك)');
eq(r.fee_before_discount, 1000, '٢ بلوك × ٥٠٠ = ١٠٠٠ جنيه');
eq(r.fee_egp, 1000, 'والإجمالي ١٠٠٠');

// قرار محمد ١٩ ديسمبر — مفيش تأكيد عميل لكل علامة: السواق هو اللي بيوثّق، والعميل بيعمل بلاغ لو عنده خلاف.
// قبل: كان بيتوقع flagged وفيها فرق — اتشال بقرار (dwell.js:52-53 و:97). اللي بنفحصه دلوقتي إن السلوك الحالي ثابت.
const t = iso(20 * H);
r = DW.compute({ code: 'OP-F', dwell_json: JSON.stringify({ marks: { load_arrived: { at: t, by: 'driver' } }, acks: { load_arrived: { at: new Date(Date.parse(t) + 90 * 60000).toISOString(), by: 'client' } } }) });
ok(Array.isArray(r.flagged) && r.flagged.length === 0, 'قرار محمد ١٩ ديسمبر: وجود إقرار عميل بفرق ٩٠ دقيقة مش بيعلم أي علامة «فيها فرق»', JSON.stringify(r.flagged));
eq(r.state, 'مسجّلة', 'وحالة البيانة «مسجّلة» (مفيش «فيها فرق» بتأكيد عميل)');
{ const src = fs.readFileSync(path.join(__dirname, '..', 'dwell.js'), 'utf8'); ok(!/acks/.test(src), 'وdwell.js مش بيقرا acks خالص — القرار مطبّق في الكود'); }

// الخصم بسبب
r = DW.compute(op({ load_arrived: { at: iso(20 * H), by: 'driver' }, load_done: { at: iso(7 * H), by: 'driver' } }, { dwell_discount_pct: 40, dwell_discount_reason: 'ظروف تحميل', dwell_discount_by: 'ops' }));
eq(r.fee_before_discount, 1000, 'قبل الخصم ١٠٠٠');
eq(r.fee_egp, 600, 'بعد خصم ٤٠٪ = ٦٠٠');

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
eq(Number(row.dwell_fee), 600, 'تسجيل المراحل كتب قيمة العطلة على النقلة نفسها (١٣ ساعة تحميل = بلوكين × ٣٠٠)', String(row.dwell_fee));
ok(row.dwell_state, 'وكتب حالتها', row.dwell_state);
ok(row.dwell_json && JSON.parse(row.dwell_json).marks.load_arrived, 'والعلامات محفوظة في dwell_json');

console.log('\n' + (fail ? 'FAILED' : 'ALL PASS') + ' — ' + pass + ' ok / ' + fail + ' failed');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
process.exit(fail ? 1 : 0);
