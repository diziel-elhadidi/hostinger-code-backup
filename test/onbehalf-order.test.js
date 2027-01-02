'use strict';
// ============================================================================
// ONBEHALF-ORDER — من مسموح له يعمل طلب باسم عميل، ومين لأ، وإيه اللي بيتسجل.
//   التشغيل: node test/onbehalf-order.test.js
//   البند #٦٤: طلب من المكتب نيابة عن عميل. الموظف مش بياخد صلاحيات العميل —
//   الطلب بيتسجل بمين عمله وباسم مين، والعميل يشوفها.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const DIR = process.env.DATA_DIR || require('./_drill').mk('ob-');
process.env.DATA_DIR = DIR;
process.env.ADMIN_PASSWORD = 'Ob!pass1234';
process.env.NODE_ENV = 'test';
process.on('exit', () => { try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { } });
{ const { tmpRefusedByGuard } = require('../ops/tmpguard');
  if (tmpRefusedByGuard(DIR, __dirname)) { try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {} console.log('SKIP: حارس /tmp رفض مجلد مؤقت — شغّله من الـCI (TMPDIR=$RUNNER_TEMP)'); process.exit(0); } }

const D = require('../db');
const OB = require('../onbehalf');
let pass = 0; const fails = [];
const ok = (c, l, extra) => { if (c) { pass++; console.log('✓ ' + l); } else { fails.push(l); console.log('✗ ' + l + (extra !== undefined ? ' :: ' + extra : '')); } };

function ins(t, o) {
  try { const have = new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map(r => r.name));
    const k = Object.keys(o).filter(x => have.has(x));
    return D.db.prepare(`INSERT INTO "${t}" (${k.map(x => `"${x}"`).join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid;
  } catch (e) { return null; }
}
ins('parties', { code: 'OB-CL-1', name: 'عميل نيابة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000009991' });
ins('parties', { code: 'OB-DR-1', name: 'سواق مش عميل', type: 'سواق', status: 'نشط', phone: '01000009992' });

// ---------- الصلاحية ----------
ok(OB.can({ role: 'sales', username: 's1' }) === true, 'sales يقدر يعمل طلب بالنيابة');
ok(OB.can({ role: 'ops', username: 'o1' }) === true, 'ops يقدر');
ok(OB.can({ role: 'admin', username: 'a1' }) === true, 'admin يقدر');
ok(OB.can({ role: 'portal', username: 'c1' }) === false, 'حساب عميل ما يقدرش');
ok(OB.can({ role: 'driver', username: 'd1' }) === false, 'سواق ما يقدرش');
ok(OB.can({ role: 'agent', username: 'ag1' }) === false, 'وكيل ما يقدرش (قرار مبدئي)');
ok(OB.can({ role: 'accountant' }) === false, 'محاسب مش في الافتراضي');
ok(OB.can(null) === false, 'مفيش مستخدم = لأ');

// ---------- الإعداد الواحد ----------
const before = OB.roles().slice();
ok(before.length === 3 && before.includes('sales'), 'الافتراضي ٣ أدوار (sales/ops/admin)', JSON.stringify(before));
try { D.setSetting('onbehalf_roles', ['sales'], 'test'); } catch (e) { console.log('WARN setSetting: ' + e.message); }
const after = OB.roles();
ok(after.length === 1 && after[0] === 'sales', 'الإعداد onbehalf_roles بيغيّر القايمة بكلمة واحدة', JSON.stringify(after));
ok(OB.can({ role: 'ops' }) === false, 'بعد التغيير: ops ما يقدرش');
ok(OB.can({ role: 'sales' }) === true, 'بعد التغيير: sales لسه يقدر');
try { D.setSetting('onbehalf_roles', null, 'test'); } catch (e) { }
ok(OB.roles().length === 3, 'مسح الإعداد بيرجّع الافتراضي');

// ---------- العميل المستهدف ----------
const t1 = OB.targetParty('OB-CL-1');
ok(t1.ok === true && t1.party.code === 'OB-CL-1', 'عميل موجود ⇒ مقبول');
ok(OB.targetParty('OB-DR-1').ok === false, 'طرف نوعه سواق ⇒ مرفوض');
ok(OB.targetParty('NOPE-1').ok === false, 'كود مش موجود ⇒ مرفوض');
ok(OB.targetParty('').ok === false, 'كود فاضي ⇒ مرفوض');

// ---------- الأثر ----------
const u = { username: 's1', name: 'موظف مبيعات', role: 'sales' };
const out1 = { notes: 'ملاحظة العميل' };
const put1 = OB.stamp(out1, u, 'OB-CL-1', new Set(['created_by', 'on_behalf_of', 'notes']));
ok(out1.created_by === 's1' && out1.on_behalf_of === 'OB-CL-1', 'الأعمدة اتسجلت لما موجودة');
ok(/بالنيابة عن العميل OB-CL-1/.test(out1.notes) && /موظف مبيعات/.test(out1.notes), 'الأثر مكتوب في الملاحظات وظاهر', out1.notes);
ok(/ملاحظة العميل/.test(out1.notes), 'ملاحظة العميل الأصلية ما اتشالتش');
const out2 = { notes: null };
OB.stamp(out2, u, 'OB-CL-1', new Set(['notes']));
ok(out2.created_by === undefined && /بالنيابة/.test(out2.notes), 'لو العمود مش موجود: الأثر في الملاحظات بس');

console.log('\n' + (fails.length ? '✗ فشل ' + fails.length + ' من ' + (pass + fails.length) : '✓ نجح ' + pass + ' فحص'));
process.exit(fails.length ? 1 : 0);
