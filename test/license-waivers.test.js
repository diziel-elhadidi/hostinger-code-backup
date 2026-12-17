'use strict';
// قرار ١٧-١٢: استثناءات الترخيص التلاتة تفضل، وكل استخدام ليها يتكتب في action_log باسم السواق والسبب · مهلة الجديد ٧ أيام من غير ما تقفل على مين سجّل قبل القرار
require('./_harness').prepare('licwaive');
const D = require('../db'), LG = require('../licgate');
require('../actionlog').ensure();
let fails = 0; const ok = (c, m, got) => { console.log((c ? '✓ ' : '✗ ') + m + (c ? '' : ' — ' + JSON.stringify(got))); if (!c) fails++; };
const ins = (t, o) => { const have = new Set(D.db.prepare('PRAGMA table_info("' + t + '")').all().map((r) => r.name)); const k = Object.keys(o).filter((x) => have.has(x)); D.db.prepare('INSERT INTO "' + t + '" (' + k.map((x) => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map((x) => o[x])); };
const today = LG.cairoToday(), shift = (n) => new Date(Date.parse(today + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const drv = (code, name, created) => ins('drivers', { code, name, created_at: created, status: 'متاح' });
// مهلة
drv('DR-NEW', 'سواق جديد', '2026-12-20'); drv('DR-OLD', 'سواق قبل القرار', '2026-12-10');
const g = (c, day) => LG.graceOf(c, day);
ok(g('DR-NEW', '2026-12-27').active && !g('DR-NEW', '2026-12-28').active && g('DR-NEW', '2026-12-20').end === '2026-12-27', 'المسجّل بعد القرار: ٧ أيام', g('DR-NEW', '2026-12-28'));
ok(g('DR-OLD', '2026-12-24').active && g('DR-OLD', '2026-12-24').end === '2026-12-24', 'المسجّل قبل القرار: مهلته ١٤ زي ما كانت', g('DR-OLD', '2026-12-24'));
// الاستثناءات التلاتة
drv('DR-G', 'أحمد المهلة', shift(0)); drv('DR-T', 'بكر النقلة', shift(-200)); drv('DR-M', 'تامر القايمة', shift(-200));
ins('operations', { code: 'OP-LW-1', driver: 'DR-T', delivery_date: shift(-3), created_at: shift(-3) });
ins('trucks', { code: 'TR-OK', head_plate: 'ص ح ح 1', head_exp: shift(100), insurance_exp: shift(100) });
ins('trucks', { code: 'TR-EXP', head_plate: 'م ن ت 2', head_exp: shift(-1), insurance_exp: shift(100) });
D.setSetting('licgate_allow', ['DR-M', 'TR-OK']);
const rows = () => D.db.prepare("SELECT detail, entity_id, action FROM action_log WHERE detail LIKE 'استثناء ترخيص%' ORDER BY id").all();
for (const [code, name, why] of [['DR-G', 'أحمد المهلة', 'مهلة'], ['DR-T', 'بكر النقلة', 'آخر ٣٠|آخر 30'], ['DR-M', 'تامر القايمة', 'اليدوية']]) {
  const before = rows().length; const r = LG.check({ driver: code });
  ok(rows().length === before, 'الفحص لوحده مابيكتبش (' + name + ')', rows().length);
  LG.logWaivers && LG.logWaivers(r, 'OP-X-' + code, 'qa');
  const last = rows()[rows().length - 1];
  ok(r.ok && rows().length === before + 1 && last.detail.includes(name) && new RegExp(why).test(last.detail) && last.entity_id === 'OP-X-' + code, 'استثناء بسطر فيه الاسم والسبب (' + name + ')', [r.ok, last]);
}
// العربية: صفر سماح
drv('DR-V', 'سليم', shift(-200)); D.db.prepare("UPDATE drivers SET license_exp=? WHERE code='DR-V'").run(shift(300));
const bad = LG.check({ truck: 'TR-EXP', driver: 'DR-V' });
ok(!bad.ok && bad.issues.some((i) => i.field === 'head_exp'), 'عربية منتهية من يوم = مرفوضة', bad.issues);
const n0 = rows().length; const fine = LG.check({ truck: 'TR-OK', driver: 'DR-V' }); LG.logWaivers && LG.logWaivers(fine, 'OP-X-9', 'qa');
ok(fine.ok && rows().length === n0 && !fine.waived.length, 'عربية سليمة في القايمة اليدوية مش «استثناء»', fine.waived);
console.log(fails ? 'FAILED ' + fails : 'OK'); process.exit(fails ? 1 : 0);
