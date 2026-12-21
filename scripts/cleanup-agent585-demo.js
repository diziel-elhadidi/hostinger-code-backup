'use strict';
// scripts/cleanup-agent585-demo.js — شيل النقلة التجريبية بتاعة اثبات وكيل الحركة (بند 585).
// بتشيل: نقاط التتبع + النقلة + العرض + اقتراحاتها.
// التشغيل: DATA_DIR=<ops-data> node scripts/cleanup-agent585-demo.js
process.env.DATA_DIR = process.env.DATA_DIR || (process.env.HOME + '/domains/test.diziel.app/ops-data');
const D = require('../db');
const OF = 'TEST-AGENT-585-OF', OP = 'TEST-AGENT-585';
const out = {};
const run = (k, sql, a1, a2) => { try { const r = a2 === undefined ? D.db.prepare(sql).run(a1) : D.db.prepare(sql).run(a1, a2); out[k] = r.changes; } catch (e) { out[k] = 'ERR ' + String(e.message).slice(0, 60); } };
run('points', 'DELETE FROM track_points WHERE operation=?', OP);
run('suggestions', 'DELETE FROM agent_suggestions WHERE ref_code IN (?,?)', OP, OF);
run('operations', 'DELETE FROM operations WHERE code=?', OP);
run('offers', 'DELETE FROM offers WHERE code=?', OF);
console.log('CLEANED', JSON.stringify(out));
