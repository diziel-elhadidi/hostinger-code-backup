'use strict';
// ============================================================================
// بوابة العهدة: مفيش إقرار قديم يعدّي مكان السواق (قرار محمد ٢٠٢٦-١٢-٢٣)
// الباب الخلفي legacyOk كان بيخلّي أي صف قديم في custody_confirms (مرحلته
// «قبل التحرك» أو «بعد التحميل») يعدّي شرط إقرار السواق كأنه أقر.
// الرقم اللي أكّد القرار على برود: ١٢٨ صف في operations كلهم custody_confirms
// = NULL، و custody_acks = ٠ صف ⇒ مفيش إقرار قديم محتاج المسامحة.
//   node test/custody-gate-legacy.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

const mem = new DatabaseSync(':memory:');
mem.exec(`CREATE TABLE operations (id INTEGER PRIMARY KEY, code TEXT, status TEXT, has_custody TEXT,
  custody_confirms TEXT, from_place_id TEXT, offer TEXT)`);
mem.exec(`CREATE TABLE custody (id INTEGER PRIMARY KEY, code TEXT, operation TEXT, void TEXT, review TEXT,
  custody_at TEXT, custody_place TEXT, custody_place_source TEXT, updated_at TEXT)`);
mem.exec(`CREATE TABLE custody_acks (id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT NOT NULL, custody TEXT,
  party TEXT NOT NULL, mode TEXT, signer_kind TEXT, signer_name TEXT, signer_role TEXT, stage TEXT,
  place TEXT, lat REAL, lng REAL, at TEXT NOT NULL, by_user TEXT, ip TEXT, note TEXT, doc_no TEXT,
  attachment_id INTEGER, void INTEGER DEFAULT 0, void_reason TEXT, void_by TEXT, void_at TEXT, created_at TEXT)`);
mem.exec('CREATE TABLE places (code TEXT, name TEXT, lat REAL, lng REAL)');
mem.exec('CREATE TABLE offers (code TEXT, from_place TEXT)');

// نقلة فيها عهدة، عندها سجل عهدة ساري، والعميل أقر — والناقص بس إقرار السواق
mem.exec(`INSERT INTO operations(id,code,status,has_custody,custody_confirms)
  VALUES(1,'OP-LEG-1','تم التحميل','نعم','[{"stage":"قبل التحرك","at":"2026-12-20T10:00:00Z","by":"drv1"}]')`);
mem.exec(`INSERT INTO custody(id,code,operation,custody_at,custody_place) VALUES(1,'CU-001','OP-LEG-1','2026-12-20T09:00:00Z','مخزن القاهرة')`);
mem.exec(`INSERT INTO custody_acks(operation,party,mode,signer_kind,signer_name,at,void,created_at)
  VALUES('OP-LEG-1','client','electronic','client','العميل','2026-12-20T10:10:00Z',0,'2026-12-20T10:10:00Z')`);

// نقلة تانية: نفس الحاجة بس فيها إقرار سواق حقيقي في custody_acks
mem.exec(`INSERT INTO operations(id,code,status,has_custody,custody_confirms)
  VALUES(2,'OP-LEG-2','تم التحميل','نعم','[{"stage":"قبل التحرك","at":"2026-12-20T10:00:00Z","by":"drv1"}]')`);
mem.exec(`INSERT INTO custody(id,code,operation,custody_at,custody_place) VALUES(2,'CU-002','OP-LEG-2','2026-12-20T09:00:00Z','مخزن القاهرة')`);
mem.exec(`INSERT INTO custody_acks(operation,party,mode,signer_kind,signer_name,at,void,created_at)
  VALUES('OP-LEG-2','client','electronic','client','العميل','2026-12-20T10:10:00Z',0,'2026-12-20T10:10:00Z')`);
mem.exec(`INSERT INTO custody_acks(operation,party,mode,signer_kind,signer_name,stage,at,void,created_at)
  VALUES('OP-LEG-2','driver','electronic','driver','سواق تجريبي','بعد التحميل','2026-12-20T10:20:00Z',0,'2026-12-20T10:20:00Z')`);

const D = {
  db: { prepare: (q) => mem.prepare(q), exec: (q) => mem.exec(q) },
  now: () => '2026-12-23T05:00:00Z', audit: () => {}, bump: () => {},
  getSettings: () => ({}), noTest: () => '',
  update: (t, code, patch) => { const ks = Object.keys(patch); mem.prepare('UPDATE ' + t + ' SET ' + ks.map((k) => k + '=?').join(',') + ' WHERE code=?').run(...ks.map((k) => patch[k]), code); },
  tx: (fn) => fn(),
};
const dbP = require.resolve('../db'); require.cache[dbP] = { id: dbP, filename: dbP, loaded: true, exports: D };

let CF;
try { CF = require('../custodyflow'); } catch (e) { console.log('✗ تحميل custodyflow.js فشل — ' + e.message); process.exit(1); }

// ---- ١) صف قديم في custody_confirms مابقاش إقرار ----
const g1 = CF.gate('OP-LEG-1');
const c1 = (g1.conditions || []).find((x) => x.key === 'driver_ack') || {};
ok(g1.required === true, 'النقلة فيها عهدة ⇒ البوابة شغالة');
ok(c1.ok === false, 'صف custody_confirms قديم لوحده مش إقرار سواق (الشرط فاشل)');
ok(g1.ok === false, 'البوابة مقفولة على النقلة دي');
ok(g1.code === 'driver_ack', 'سبب القفل = إقرار السواق (' + g1.code + ')');
ok((g1.blocked || []).some((b) => /إقرار السواق/.test(b)), 'رسالة القفل بتقول «إقرار السواق»');

// ---- ٢) الإقرار الحقيقي بيفتح ----
const g2 = CF.gate('OP-LEG-2');
ok(g2.ok === true, 'نفس النقلة مع إقرار سواق حقيقي في custody_acks ⇒ البوابة مفتوحة');
ok((g2.conditions || []).every((x) => x.ok || x.disabled), 'كل الشروط عدّت (أو متوقفة من الإعدادات)');

// ---- ٣) الكود نفسه: الباب الخلفي مش موجود ----
const SRC = R('custodyflow.js');
ok(!/legacyOk/.test(SRC.replace(/\/\/[^\n]*/g, '')), 'مفيش legacyOk في منطق custodyflow.js (تعليقات بس)');
ok(!/custody_confirms/.test(SRC.replace(/\/\/[^\n]*/g, '')), 'مفيش قراءة لـcustody_confirms في منطق البوابة (تعليقات بس)');

console.log('\n' + (fails ? ('✗ ' + fails + ' فشل من ' + checks) : ('✓ كل الـ' + checks + ' فحص عدّوا')));
process.exit(fails ? 1 : 0);
