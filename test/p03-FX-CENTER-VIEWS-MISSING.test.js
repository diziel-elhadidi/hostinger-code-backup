'use strict';
// FX-CENTER-VIEWS-MISSING — v_fin_by_currency وv_ledger_unified: موجودين على قاعدة جديدة،
// وapplyMissing بيرجّعهم لو اتشالوا من قاعدة موجودة (سيناريو برود: ٢ views ناقصين ⇒ مركز العملات ميت).
const DIR = require('./_drill').mk('p03fx-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('p03fx');
const D = H.D;
const SO = require('../ops/schema-objects');

const views = () => new Set(D.db.prepare("SELECT name FROM sqlite_master WHERE type='view'").all().map((r) => String(r.name)));

// (١) قاعدة جديدة
H.ok(views().has('v_fin_by_currency'), 'FX-CENTER-VIEWS-MISSING: v_fin_by_currency موجود على قاعدة جديدة', [...views()].join(','));
H.ok(views().has('v_ledger_unified'), 'FX-CENTER-VIEWS-MISSING: v_ledger_unified موجود على قاعدة جديدة');

// (٢) قاعدة الـview اتشال منها — نفس حالة برود
D.db.exec('DROP VIEW IF EXISTS v_fin_by_currency');
D.db.exec('DROP VIEW IF EXISTS v_ledger_unified');
H.ok(!views().has('v_fin_by_currency') && !views().has('v_ledger_unified'), 'FX-CENTER-VIEWS-MISSING: الـviews اتشالوا فعليًا قبل الإصلاح');

const res = SO.applyMissing(D.db);
const created = (res && res.created) || [];
H.ok(created.includes('view:v_fin_by_currency'), 'FX-CENTER-VIEWS-MISSING: applyMissing رجّع v_fin_by_currency', JSON.stringify(created.filter((x) => x.startsWith('view:'))));
H.ok(created.includes('view:v_ledger_unified'), 'FX-CENTER-VIEWS-MISSING: applyMissing رجّع v_ledger_unified', JSON.stringify(created.filter((x) => x.startsWith('view:'))));
H.ok(views().has('v_fin_by_currency') && views().has('v_ledger_unified'), 'FX-CENTER-VIEWS-MISSING: الـviews موجودين تاني في sqlite_master');

let q1 = null; try { D.db.prepare('SELECT * FROM v_fin_by_currency LIMIT 1').all(); } catch (e) { q1 = e.message; }
H.ok(!q1, 'FX-CENTER-VIEWS-MISSING: مركز العملات بيقرا من v_fin_by_currency من غير no such table', q1);
let q2 = null; try { D.db.prepare('SELECT * FROM v_ledger_unified LIMIT 1').all(); } catch (e) { q2 = e.message; }
H.ok(!q2, 'FX-CENTER-VIEWS-MISSING: v_ledger_unified بتتقرا من غير خطأ', q2);

// (٣) التشغيل التاني مش بيعمل حاجة (idempotent)
const res2 = SO.applyMissing(D.db);
H.ok(((res2 && res2.created) || []).filter((x) => x.startsWith('view:')).length === 0, 'FX-CENTER-VIEWS-MISSING: تشغيل تاني مابيعيدش إنشاء حاجة', JSON.stringify(res2 && res2.created));

H.done();
