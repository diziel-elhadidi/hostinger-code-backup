'use strict';
// COLLECT-SWEEP-NEVER-RAN — نداء الإقلاع (hostinger.js: require('./collect').start()) لازم يشغّل المسح ويسيب أثر. إصلاح ad6027b0.
const N = require('./_named')('COLLECT-SWEEP-NEVER-RAN');
const D = N.boot();
const C = N.req('collect');
try { if (typeof C.start === 'function') C.start(); } catch (e) { N.ok(false, 'المسح رمى خطأ', e.message); }
let rows = [];
try { rows = D.db.prepare("SELECT * FROM audit WHERE action='collect_sweep_run'").all(); } catch (e) { N.ok(false, 'قراءة التدقيق فشلت', e.message); }
N.ok(rows.length === 1, 'بعد نداء الإقلاع فيه سجل تشغيل واحد للمسح في التدقيق', 'صفوف=' + rows.length + ' · start=' + typeof C.start);
N.done();
