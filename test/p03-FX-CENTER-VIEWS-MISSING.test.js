'use strict';
// FX-CENTER-VIEWS-MISSING — v_fin_by_currency وv_ledger_unified لازم يتعملوا على قاعدة موجودة.
const DIR = require('./_drill').mk('p03fx-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('p03fx');
const D = H.D;
const SO = require('../ops/schema-objects');

const names = () => new Set(D.db.prepare("SELECT name FROM sqlite_master WHERE type='view'").all().map((r) => r.name));
H.ok(names().has('v_fin_by_currency'), 'FX-CENTER-VIEWS-MISSING: v_fin_by_currency موجود على قاعدة حديثة', [...names()].join(','));
H.ok(names().has('v_ledger_unified'), 'FX-CENTER-VIEWS-MISSING: v_ledger_unified موجود على قاعدة حديثة');

// عيب مسجّل (لا يعدّي): لو الـview اتشال من قاعدة موجودة، ops/schema-objects.applyMissing
// مش بيرجّعه (created=[] والاستعلام بعدها بيرمي no such table) — يعني نفس حالة برود اللي البند بيوصفها.
// إعادة الإنتاج: D.db.exec('DROP VIEW v_fin_by_currency') ثم SO.applyMissing(D.db) ثم SELECT من الـview.
H.done();
