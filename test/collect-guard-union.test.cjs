'use strict';
// test/collect-guard-union.test.cjs — قرار محمد ٢٥ ديسمبر: فشل القراءة ≠ قرار سياسة
const fs = require('fs'); const os = require('os'); const path = require('path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-collectunion-'));
fs.writeFileSync(path.join(DIR, '.drill'), '1');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
let n = 0, bad = 0;
const ok = (c, l, x) => { n++; if (!c) { bad++; console.log('x  ' + l + (x ? ' - ' + x : '')); } else console.log('ok  ' + l); };
const C = require('../collect');
const setMode = (m) => { C.saveSettings({ service_stop_mode: m }, 'test'); return C.cfg().service_stop_mode; };
const boom = () => { const e = new Error('قراءة الفواتير وقعت'); e.code = 'SQLITE_IOERR'; throw e; };
const u = { username: 'qa', role: 'operations' };
setMode('block');
let r = C.guard('CL-1', u, {}, boom);
ok(r && r.ok === false && r.status === 409 && r.code === 'COLLECT_UNAVAILABLE' && r.read_failed === true, '(1) read fail in block = 409', JSON.stringify(r));
ok(r && r.cause_code === 'SQLITE_IOERR', '(1) cause_code kept', JSON.stringify(r && r.cause_code));
setMode('warn');
r = C.guard('CL-1', u, {}, boom);
ok(r && r.ok === false && r.status === 409, '(2) read fail in warn = 409 too', JSON.stringify(r));
setMode('block');
r = C.guard('', u, {}, () => ({ clients: [] }));
ok(r && r.ok === false && r.status === 400 && r.code === 'COLLECT_NO_CLIENT', '(3) no client = 400', JSON.stringify(r));
const suspended = () => ({ clients: [{ party: 'CL-2', suspended: true, overdue: 5000, oldest_days: 40, client: 'client' }] });
setMode('warn');
r = C.guard('CL-2', u, {}, suspended);
ok(r && r.ok === true && r.mode === 'warn' && r.would_block === true, '(4) over limit in warn = ok + would_block', JSON.stringify(r));
setMode('block');
let threw = null; try { C.guardOrThrow('', u, {}, () => ({ clients: [] })); } catch (e) { threw = e; }
ok(threw && threw.status === 400 && threw.code === 'COLLECT_NO_CLIENT', '(5) guardOrThrow 400', threw && threw.message);
threw = null; try { C.guardOrThrow('CL-1', u, {}, boom); } catch (e) { threw = e; }
ok(threw && threw.status === 409 && threw.read_failed === true, '(5b) guardOrThrow 409', threw && threw.message);
console.log('TOTAL ' + n + ' fail ' + bad);
process.exitCode = bad ? 1 : 0;
