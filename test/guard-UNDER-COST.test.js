'use strict';
// ============================================================================
// guard-UNDER-COST — نقلة تحت التكلفة بتترفض، ومفيش تعدية صامتة.
//   أمر main ٢ يناير ٢٠٢٧: رجّع الحارس اللي اتشال ٧:٢٨م، على أساس جديد —
//   **صافي ديزل بعد الوكيل والتأمين < ٠ ⇒ رفض**. الرفض القديم OWNER_NEGATIVE بقى أعمى
//   لأن المالك ثابت على ٨٠٪ × B ومش بينزل تحت الصفر، فنقلة بـ١٥٬٠٠٠ كانت بتعدّي ok:true بصافي ديزل −٨٠٬٠٠٠.
//   التعدية لـ admin/executive بسبب مكتوب، والسبب بيتسجل في التدقيق.
// node test/guard-UNDER-COST.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const r2 = (v) => Math.round((+v + Number.EPSILON) * 100) / 100;
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-undercost-'));
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';

const MR = require(path.join(ROOT, 'moneyrule'));
const D = require(path.join(ROOT, 'db'));
const cfg = { owner: 0.80, admin: 0.03, diesel: 0.08, agent: 0.02, ins_reserve: 0.13, ins_mode: 'percent', vat: 0.14 };
const opts = (x) => Object.assign({ cfg, settings: {}, hasAgent: true, adminBase: 100000 }, x || {});

// ١) تحت التكلفة ⇒ رفض مكتوب بالأرقام
const low = MR.split(15000, 100000, opts());
ok(low.ok === false && low.code === 'DIESEL_NET_NEGATIVE', '١) ١٥٬٠٠٠ على ناولون ١٠٠٬٠٠٠ ⇒ رفض DIESEL_NET_NEGATIVE', { ok: low.ok, code: low.code });
ok(r2(low.diesel_net_after_agent_and_insurance) === -80000, '١) صافي ديزل −٨٠٬٠٠٠ هو سبب الرفض', low.diesel_net_after_agent_and_insurance);
ok(r2(low.min_price) === 95000, '١) أقل سعر مقبول = مالك ٨٠٬٠٠٠ + تأمين ١٣٬٠٠٠ + وكيل ٢٬٠٠٠ = ٩٥٬٠٠٠', low.min_price);
ok(!!(low.message && low.message.indexOf('تحت التكلفة') >= 0 && low.message.indexOf('-80000') >= 0), '١) الرسالة فيها «تحت التكلفة» والرقم', low.message);

// ٢) الضابط السالب: فوق التكلفة بتعدّي — الحارس مش بيرفض كل حاجة
const mid = MR.split(98000, 100000, opts());
ok(mid.ok === true && r2(mid.diesel_net_after_agent_and_insurance) === 3000, '٢) ٩٨٬٠٠٠ بتعدّي (صافي ديزل ٣٬٠٠٠)', { ok: mid.ok, net: mid.diesel_net_after_agent_and_insurance });
const edge = MR.split(94999, 100000, opts());
ok(edge.ok === false, '٢) ٩٤٬٩٩٩ (جنيه تحت الحد) بترفض — الحارس على القرش', { ok: edge.ok, net: edge.diesel_net_after_agent_and_insurance });

// ٣) تعدية بسبب: لازم سبب مكتوب + مين عدّى + صف تدقيق
const why = 'اتفاق إداري معتمد على نقلة خاسرة لعميل استراتيجي';
const over = MR.split(15000, 100000, opts({ allowUnderCost: true, allowBy: 'admin', allowReason: why, operation: 'OP-GUARD-1' }));
ok(over.ok === true, '٣) admin بسبب مكتوب ⇒ بتعدّي', { ok: over.ok, code: over.code });
let rows = [];
try { rows = D.db.prepare("SELECT user, action, code, detail FROM audit WHERE action='under_cost_override'").all(); } catch (e) { rows = []; }
ok(rows.length === 1, '٣) التعدية اتسجلت في التدقيق — صف واحد', rows.length);
ok(rows.length === 1 && rows[0].user === 'admin' && String(rows[0].detail || '').indexOf('خاسرة') > 0, '٣) والصف فيه مين عدّى والسبب', rows[0] && { user: rows[0].user, detail: String(rows[0].detail).slice(0, 80) });
ok(rows.length === 1 && String(rows[0].detail || '').indexOf('"min_price":95000') > 0, '٣) والصف فيه الأرقام (أقل سعر مقبول ٩٥٬٠٠٠)', rows[0] && String(rows[0].detail).slice(0, 140));

// ٤) محاولة تعدية بلا سبب ⇒ ترفض (مفيش تعدية صامتة)
const noReason = MR.split(15000, 100000, opts({ allowUnderCost: true, allowBy: 'admin' }));
ok(noReason.ok === false && noReason.code === 'DIESEL_NET_NEGATIVE', '٤) allowUnderCost بلا سبب ⇒ لسه مرفوضة', { ok: noReason.ok, code: noReason.code });
const shortReason = MR.split(15000, 100000, opts({ allowUnderCost: true, allowBy: 'admin', allowReason: 'ok' }));
ok(shortReason.ok === false, '٤) سبب قصير (حرفين) مش كفاية', { ok: shortReason.ok });
const noWho = MR.split(15000, 100000, opts({ allowUnderCost: true, allowReason: why }));
ok(noWho.ok === false, '٤) بلا allowBy (مين عدّى) ⇒ مرفوضة', { ok: noWho.ok });

// ٥) فوق التكلفة مش بيتسجل في التدقيق
let all = 0;
try { all = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='under_cost_override'").get().c; } catch (e) { all = -1; }
ok(all === 1, '٥) صف تدقيق واحد بس — التعديات المرفوضة ما بتسجلش تعدية', all);

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
process.exit(fail ? 1 : 0);
