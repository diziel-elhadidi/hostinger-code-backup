'use strict';
// FX-CENTER-VIEWS-MISSING: قاعدة قايمة (من غير schema.sql كامل) لازم بعد إقلاع السيرفر يبقى فيها عرضين مركز العملات.
const N = require('./_named')('FX-CENTER-VIEWS-MISSING');
process.env.ADMIN_PASSWORD = 'Fx!pass1234';
const D = N.req('db');
try { D.db.exec('DROP VIEW IF EXISTS v_fin_by_currency; DROP VIEW IF EXISTS v_ledger_unified'); } catch (e) { }
N.req('server');
for (const v of ['v_ledger_unified', 'v_fin_by_currency']) N.ok(!!D.db.prepare("SELECT 1 FROM sqlite_master WHERE type='view' AND name=?").get(v), 'العرض ' + v + ' اتعمل عند الإقلاع', 'no such table: ' + v);
N.done();
