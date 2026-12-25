'use strict';
// GATE-OVERRIDE-SCREEN — أمر-٢٧٧ (قرار محمد ٢٥ ديسمبر): «كل استخدام للاستثناء: سبب مكتوب + مسجّل
// (مين · إمتى · النقلة · المبلغ الناقص)» — و**العرض جزء من الحكم**، مش التسجيل بس.
//   قبل: الاستثناء بيتسجّل في `audit` (action='move_pay_gate_override') بس مفيش أي شاشة أو تقرير بيقراه،
//   فمحمد ما كانش شايفه إلا لو فتح جدول `audit` بإيده.
//   بعد: قسم «استثناءات البوابة» في شاشة البوابات (`/api/gates` → `warngate.overrides()`):
//   آخر ٣٠ يوم، الأحدث فوق، قراءة بس. والقسم بيظهر دايمًا — «مفيش استثناءات» معلومة مش فراغ.
//   node test/gate-override-screen.test.js
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('gateovrscr-');
const D = require('../db');
const fs = require('node:fs'), path = require('node:path');
let pass = 0, fail = 0;
const ok = (n, c, e) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (e ? ' :: ' + e : '')); } };
const WG = require('../warngate');

// ١) فاضي: القسم موجود بقايمة فاضية (مش مخفي)
let o = WG.overrides();
ok('فاضي: بيرجّع { days, count: 0, rows: [] }', o && o.days === 30 && o.count === 0 && Array.isArray(o.rows) && o.rows.length === 0, JSON.stringify(o));
ok('فاضي: القسم موجود في screen()', !!WG.screen() && !!WG.screen().overrides && WG.screen().overrides.count === 0);

// ٢) صفين: واحد جديد وواحد قديم (٤٠ يوم) — القديم لازم يطلع بره النافذة
const now = new Date().toISOString(), old = new Date(Date.now() - 40 * 864e5).toISOString();
// جدول audit append-only (UPDATE مرفوض) — فبنكتب الصف بتاريخه من الأول
const putAudit = (at, who, action, code, detail) => D.db.prepare('INSERT INTO audit(at,"user",action,entity,code,detail) VALUES(?,?,?,?,?,?)')
  .run(at, who, action, 'operations', code, JSON.stringify(detail));
putAudit(now, 'ops9', 'move_pay_gate_override', 'OP-77', { reason: 'الشكوى اتحلت والتحصيل جاي بكرة', missing: 1250 });
putAudit(old, 'ops8', 'move_pay_gate_override', 'OP-OLD', { reason: 'قديم', missing: 999 });
putAudit(new Date(Date.now() - 3600e3).toISOString(), 'ops7', 'load_pay_gate_override', 'OP-55', { reason: 'تحميل قبل التحصيل', missing: 300 });

o = WG.overrides();
ok('الاستثناءات الجديدة بس (القديم بره ٣٠ يوم)', o.count === 2 && !o.rows.some((r) => r.op === 'OP-OLD'), JSON.stringify(o.rows.map((r) => r.op)));
ok('الأحدث فوق', o.rows[0].op === 'OP-55' && o.rows[1].op === 'OP-77', JSON.stringify(o.rows.map((r) => r.op)));
const r0 = o.rows[1];
ok('الصف فيه: مين', r0.username === 'ops9', r0.username);
ok('الصف فيه: إمتى', !!r0.at && !isNaN(Date.parse(r0.at)), String(r0.at));
ok('الصف فيه: النقلة', r0.op === 'OP-77', r0.op);
ok('الصف فيه: المبلغ الناقص', r0.missing === 1250, String(r0.missing));
ok('الصف فيه: السبب', /الشكوى اتحلت/.test(r0.reason), r0.reason);
ok('الصف فيه: البوابة (تحميل/تحرك)', r0.gate === 'move' && o.rows[0].gate === 'load', r0.gate + '/' + o.rows[0].gate);

// ٣) التوصيل: الراوت بيرجّعها، والشاشة بتعرضها بالقسم الفاضي
const wsrc = fs.readFileSync(path.join(__dirname, '..', 'warngate.js'), 'utf8');
ok('screen() بيضيف overrides', /overrides: overrides\(\)/.test(wsrc));
ok('قراية بس من audit (مفيش كتابة)', !/INSERT INTO audit|UPDATE audit SET .*override|DELETE FROM audit/.test(wsrc));
const hsrc = fs.readFileSync(path.join(__dirname, '..', 'public', 'gates.html'), 'utf8');
ok('شاشة البوابات فيها قسم الاستثناءات', /استثناءات البوابة/.test(hsrc));
ok('القسم بيعرض «مفيش استثناءات» بدل ما يختفي', /مفيش استثناءات/.test(hsrc));
ok('العمود الأربعة + السبب موجودين', /مين/.test(hsrc) && /إمتى/.test(hsrc) && /النقلة/.test(hsrc) && /المبلغ الناقص/.test(hsrc) && /السبب/.test(hsrc));

// ٤) حالة الصلاحية دلوقتي (تحديث main ٢٥ ديسمبر): الصف لازم يقول إن الاستثناء **لسه مفتوح**
// ولا **اتشال** — استثناء اتمنح واتسحب يبان «اتسحبت»، مش يبان كأنه مفتوح.
const GO = require('../gateoverride');
const caps = require('../caps');
ok('من غير منحة: الحالة none', GO.stateOf('ops9').status === 'none', JSON.stringify(GO.stateOf('ops9')));
ok('الصف في الشاشة شايل الحالة', !!r0.state && r0.state.status === 'none', JSON.stringify(r0.state));
caps.grant({ subject: 'ops9', cap: GO.CAP, by: 'owner', until: null, note: 'test' });
ok('بعد المنح: active', GO.stateOf('ops9').status === 'active' && GO.stateOf('ops9').active === true, JSON.stringify(GO.stateOf('ops9')));
ok('الشاشة بتوري الصف مفتوح', WG.overrides().rows.find((r) => r.username === 'ops9').state.active === true);
D.db.prepare('UPDATE caps SET revoked_at=? WHERE subject=? AND cap=?').run(new Date().toISOString(), 'ops9', GO.CAP);
const stR = GO.stateOf('ops9');
ok('بعد السحب: revoked مش active', stR.status === 'revoked' && stR.active === false, JSON.stringify(stR));
ok('الشاشة بتوري الصف اتسحب', WG.overrides().rows.find((r) => r.username === 'ops9').state.status === 'revoked');
caps.grant({ subject: 'ops7', cap: GO.CAP, by: 'owner', until: new Date(Date.now() - 864e5).toISOString(), note: 'test' });
ok('منحة منتهية: expired', GO.stateOf('ops7').status === 'expired', JSON.stringify(GO.stateOf('ops7')));
const hsrc2 = fs.readFileSync(path.join(__dirname, '..', 'public', 'gates.html'), 'utf8');
ok('الشاشة فيها عمود الصلاحية بالحالات', /الصلاحية دلوقتي/.test(hsrc2) && /اتسحبت/.test(hsrc2) && /انتهت/.test(hsrc2) && /مفتوحة/.test(hsrc2));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
