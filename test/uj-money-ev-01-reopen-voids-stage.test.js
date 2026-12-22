'use strict';
// ============================================================================
// test/uj-money-ev-01-reopen-voids-stage.test.js — UJ-MONEY-EV-01
//   إعادة فتح نقلة مقفولة ماليًا كانت بتغيّر الحالة لـ«تم التسليم» من غير أي حدث مرحلة:
//   حدث القفل (١٥) بيفضل شغّال (has=true) والسجل بيقول مقفولة وهي مفتوحة،
//   ولما تتقفل تاني syncMoneyStage مش بيسجل حاجة (فاكر إن الحدث موجود).
//   المطلوب: إعادة الفتح تلغي حدث ١٥ (void=1)، والقفل التاني يتسجل حدث جديد.
//   node test/uj-money-ev-01-reopen-voids-stage.test.js
//   على الكود القديم: STAGES_JS=/path/old/stages.js TRIPREOPEN_JS=/path/old/tripreopen.js node ...
// ============================================================================
const { DatabaseSync } = require('node:sqlite');

let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };

const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE operations(id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, status TEXT, reopen_reason TEXT, reopened_at TEXT, reopened_by TEXT, client TEXT, offer TEXT, truck TEXT, driver TEXT)');
db.exec('CREATE TABLE audit(id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, user TEXT, action TEXT, entity TEXT, code TEXT, detail TEXT, ip TEXT)');

const D = {
  db,
  now: () => new Date().toISOString(),
  audit: (user, action, entity, code, detail) => { try { db.prepare('INSERT INTO audit(at,user,action,entity,code,detail) VALUES(?,?,?,?,?,?)').run(new Date().toISOString(), user || '-', action, entity, code || '', detail ? JSON.stringify(detail) : null); } catch (e) {} },
  tx: (fn) => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { try { db.exec('ROLLBACK'); } catch (e2) {} throw e; } },
  update: () => {}, bump: () => {}, getRow: () => null, getSettings: () => ({}),
};
const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
stub('../db', D);

let ST, TR;
try { ST = require(process.env.STAGES_JS || '../stages'); } catch (e) { console.log('✗ تحميل stages فشل: ' + e.message); process.exit(1); }
try { TR = require(process.env.TRIPREOPEN_JS || '../tripreopen'); } catch (e) { console.log('✗ تحميل tripreopen فشل: ' + e.message); process.exit(1); }

// نقلة مقفولة ماليًا + حدث القفل (١٥) مسجل
db.prepare('INSERT INTO operations(code,status) VALUES(?,?)').run('OP-1', 'مقفلة مالياً');
ST.rec('OP-1', 15, { user: 'acc1', role: 'accountant', reason: 'قفل مالي بعد التحصيل' });
ok(ST.has('OP-1', 15) === true, '١) حدث القفل (١٥) مسجل قبل إعادة الفتح');

// إعادة الفتح
let r = null, err = null;
try { r = TR.reopen({ opCode: 'OP-1', reason: 'فاتورة العميل اتلغت — إعادة تسعير', user: { username: 'acc1', name: 'محاسب' } }); } catch (e) { err = e; }
ok(!err, '٢) إعادة الفتح نجحت', err && err.message);
ok(String((db.prepare('SELECT status FROM operations WHERE code=?').get('OP-1') || {}).status) === 'تم التسليم', '٢) الحالة رجعت «تم التسليم»');

// الحدث لازم يكون ملغي
{ const ev = db.prepare('SELECT void FROM op_stage_events WHERE op=? AND stage=15 ORDER BY id DESC LIMIT 1').get('OP-1');
  ok(!!ev && Number(ev.void) === 1, '٣) حدث القفل (١٥) اتلغى void=1 بعد إعادة الفتح', ev ? String(ev.void) : 'مفيش حدث');
  ok(ST.has('OP-1', 15) === false, '٤) السجل مابقاش يقول «مقفولة» (has=false)'); }

// القفل التاني لازم يتسجل حدث جديد
{ db.prepare("UPDATE operations SET status='مقفلة مالياً' WHERE code='OP-1'").run();
  const st = ST.syncMoneyStage('OP-1', { user: 'acc1' });
  ok(st === 15, '٥) القفل التاني سجل حدث مرحلة جديد (syncMoneyStage=15)', String(st));
  ok(ST.has('OP-1', 15) === true, '٦) السجل بقى فيه حدث قفل جديد ساري');
  const n = db.prepare('SELECT COUNT(*) c FROM op_stage_events WHERE op=? AND stage=15').get('OP-1').c;
  ok(Number(n) === 2, '٧) الحدثين محفوظين (الملغي + الجديد) مش واحد ممسوح', String(n)); }

console.log(fails ? ('\nFAILED: ' + fails) : '\nALL PASS');
process.exit(fails ? 1 : 0);
