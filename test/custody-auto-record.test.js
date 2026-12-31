'use strict';
// ============================================================================
// سجل العهدة التلقائي + إعدادات العهدة ما ترجعش افتراضي بصمت (قرار main ٢٠٢٦-١٢-٢٣)
// «نعم» على النقلة = النقلة فيها عهدة ⇒ سجل عهدة يتخلق تلقائي، بمبلغ ٠ (مفيش
// التزام مالي)، وبمكان التحميل. الإقرار نفسه بيفضل بإيد السواق بالنص والبصمة.
//   node test/custody-auto-record.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

const mem = new DatabaseSync(':memory:');
mem.exec(`CREATE TABLE operations (id INTEGER PRIMARY KEY, code TEXT, status TEXT, has_custody TEXT,
  from_place TEXT, from_place_id TEXT, custody_confirms TEXT, offer TEXT)`);
mem.exec(`CREATE TABLE custody (id INTEGER PRIMARY KEY, code TEXT, date TEXT, operation TEXT, side TEXT,
  amount REAL, notes TEXT, custody_at TEXT, custody_place TEXT, custody_place_source TEXT,
  void TEXT, review TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT)`);
mem.exec(`CREATE TABLE custody_acks (id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT NOT NULL, custody TEXT,
  party TEXT NOT NULL, mode TEXT, signer_kind TEXT, signer_name TEXT, signer_role TEXT, stage TEXT,
  place TEXT, lat REAL, lng REAL, at TEXT NOT NULL, by_user TEXT, ip TEXT, note TEXT, doc_no TEXT,
  attachment_id INTEGER, void INTEGER DEFAULT 0, void_reason TEXT, void_by TEXT, void_at TEXT, created_at TEXT)`);
mem.exec('CREATE TABLE places (code TEXT, name TEXT, lat REAL, lng REAL)');
mem.exec('CREATE TABLE offers (code TEXT, from_place TEXT)');
mem.exec("INSERT INTO places(code,name) VALUES('PL-1','مخزن القاهرة')");
mem.exec("INSERT INTO operations(id,code,status,has_custody,from_place_id) VALUES(1,'OP-AUTO-1','جاري التنفيذ','نعم','PL-1')");
mem.exec("INSERT INTO operations(id,code,status,has_custody) VALUES(2,'OP-AUTO-2','جاري التنفيذ','لا')");
mem.exec("INSERT INTO operations(id,code,status,has_custody) VALUES(3,'OP-AUTO-3','جاري التنفيذ','نعم')");
mem.exec("INSERT INTO custody(code,operation,side,amount,custody_place,void) VALUES('CU-000','OP-AUTO-3','المورد فقط',5000,'مخزن',NULL)");

let seq = 0; const logs = []; const audits = [];
const D = {
  db: { prepare: (q) => mem.prepare(q), exec: (q) => mem.exec(q) },
  now: () => '2026-12-23T05:00:00Z', bump: () => {},
  getSettings: () => ({}),
  noTest: () => '',
  update: () => {}, tx: (fn) => fn(),
  audit: (...a) => audits.push(a),
  insert: (e, obj, by) => {
    const code = 'CU-' + String(++seq).padStart(3, '0');
    mem.prepare(`INSERT INTO custody(code,date,operation,side,amount,notes,custody_place,custody_place_source,created_at,updated_at,created_by,updated_by)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`).run(code, obj.date || null, obj.operation || null, obj.side || null, obj.amount == null ? null : obj.amount,
      obj.notes || null, obj.custody_place || null, obj.custody_place_source || null, '2026-12-23T05:00:00Z', '2026-12-23T05:00:00Z', by, by);
    return code;
  },
};
const dbP = require.resolve('../db'); require.cache[dbP] = { id: dbP, filename: dbP, loaded: true, exports: D };
const alP = require.resolve('../actionlog'); require.cache[alP] = { id: alP, filename: alP, loaded: true, exports: { log: (x) => logs.push(x) } };
const cdP = require.resolve('../cairoday'); require.cache[cdP] = { id: cdP, filename: cdP, loaded: true, exports: { todayISO: () => '2026-12-23' } };

let CF;
try { CF = require('../custodyflow'); } catch (e) { console.log('✗ تحميل custodyflow.js فشل — ' + e.message); process.exit(1); }

// ---- ١) السجل التلقائي ----
const u = { username: 'ops1', role: 'operations' };
const id1 = CF.ensureRecord('OP-AUTO-1', u);
const row1 = mem.prepare("SELECT * FROM custody WHERE operation='OP-AUTO-1'").get();
ok(!!id1 && !!row1, '«نعم» من غير سجل ⇒ سجل عهدة اتخلق تلقائي');
ok(row1 && Number(row1.amount) === 0, 'المبلغ ٠ — مفيش التزام مالي على حد');
ok(row1 && row1.side === 'العميل فقط', 'الطرف «العميل فقط» ⇒ مش صرف على المورد (مش بيتحسب في السقف)');
ok(row1 && row1.custody_place === 'مخزن القاهرة', 'مكان العهدة = مكان التحميل على النقلة (' + (row1 && row1.custody_place) + ')');
ok(row1 && !row1.custody_at, 'وقت العهدة مايتكتبش غلط — بيتسجل من وصول السواق للتحميل');
ok(audits.some((a) => a[1] === 'custody_record_auto'), 'الإنشاء التلقائي متسجل في التدقيق');
ok(CF.ensureRecord('OP-AUTO-1', u) === null && mem.prepare("SELECT COUNT(*) c FROM custody WHERE operation='OP-AUTO-1'").get().c === 1, 'نداء تاني مايعملش سجل مكرر');
ok(CF.ensureRecord('OP-AUTO-2', u) === null && mem.prepare("SELECT COUNT(*) c FROM custody WHERE operation='OP-AUTO-2'").get().c === 0, '«لا» ⇒ مفيش سجل عهدة');
ok(CF.ensureRecord('OP-AUTO-3', u) === null, 'فيه سجل ساري ⇒ مفيش سجل زيادة');
const g = CF.gate('OP-AUTO-1');
const c1 = (g.conditions || []).find((x) => x.key === 'custody_record') || {};
ok(c1.ok === true, 'البوابة بعد السجل التلقائي: شرط «سجل عهدة» عدّى');
ok(g.ok === false && ['driver_ack', 'place_time'].includes(g.code), 'الباقي على إقرار/مكان ووقت — مش على «مفيش سجل عهدة» (' + g.code + ')');

console.log('\n' + (fails ? ('✗ ' + fails + ' فشل من ' + checks) : ('✓ كل الـ' + checks + ' فحص عدّوا')));
process.exit(fails ? 1 : 0);
