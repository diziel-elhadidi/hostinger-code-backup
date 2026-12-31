'use strict';
// HEALTH-SPLIT-WARNINGS (٣١ ديسمبر ٢٠٢٦، قرار main): تحذيرات الداتا كانت بتقلب حالة النظام لـdegraded،
// فالمراقبة الخارجية بتتبص على حاجة مش عطل. والحالة بقت من الصحة بس، والباقي في warnings.
// وكمان: فحص الأيتام بيقارن بجدول كل دور (agents/drivers/parties)، والنسخة القديمة = تحذير مش عطل.
const H = require('./_evharness').boot('health-split');
const D = H.D;
const HC = require('../health')._checks;
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

// وكيل صفّه في agents مش في parties — مش يتيم
H.ins('agents', { code: 'AG-H1', name: 'وكيل فحص', status: 'نشط' });
H.user('u-agent-h1', 'agent', { party: 'AG-H1' });
// سواق صفّه في drivers
H.ins('drivers', { code: 'DR-H1', name: 'سواق فحص', status: 'نشط' });
H.user('u-drv-h1', 'driver', { party: 'DR-H1' });
// عميل حقيقي في parties
H.ins('parties', { code: 'CD-H1', name: 'عميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
H.user('u-cl-h1', 'portal', { party: 'CD-H1' });
// يتيم حقيقي: مفيش صف في أي جدول
H.user('u-orph-h1', 'staff', { party: 'XX-GHOST' });

const o = HC.orphansCheck(D);
ok(o.status === 'warn', 'فيه يتيم حقيقي ⇒ التحذير شغال', o.status);
ok((o.codes || []).every((r) => r.code === 'XX-GHOST'), 'الوكيل والسواق والعميل مش أيتام — بس XX-GHOST', (o.codes || []).map((r) => r.code));

// النسخة القديمة: تحذير مش عطل
const old = new Date(Date.now() - 30 * 864e5).toISOString();
const _cols = D.db.prepare("PRAGMA table_info('backup_log')").all().map((r) => r.name);
const _row = { ts: old, ok: 1 };
for (const c of _cols) { const info = D.db.prepare("PRAGMA table_info('backup_log')").all().find((r) => r.name === c); if (info && info.notnull && !(c in _row) && info.dflt_value == null) _row[c] = c === 'dest' ? 'test' : (info.type === 'INTEGER' ? 0 : 'x'); }
D.db.prepare('INSERT INTO backup_log(' + Object.keys(_row).join(',') + ') VALUES(' + Object.keys(_row).map(() => '?').join(',') + ')').run(...Object.values(_row));
const b = HC.backupCheck(D);
ok(b.status !== 'down', 'نسخة من ٣٠ يوم = مش down', b.status);
ok(b.status === 'warn', 'النسخة القديمة تحذير', b.status);

console.log('النتيجة: نجح ' + pass + ' · فشل ' + fail);
process.exit(fail ? 1 : 0);
