'use strict';
// test/uj-exp-01-custodyflow.test.js — بند UJ-EXP-01
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.homedir(), 'dz-test-exp01-'));
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try {
  const ep = require.resolve('../envguard');
  require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: {
    ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {},
    drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test',
    envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }),
  } };
} catch (e) {}
let fails = 0;
const ok = (c, l, x) => { if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x === undefined ? '' : ' — ' + JSON.stringify(x))); } };
let C = null;
try { C = require('../custodyflow'); } catch (e) { console.log('✗ custodyflow.js مش موجود: ' + e.message); process.exit(1); }
ok(typeof C.gate === 'function' && typeof C.recordDriverAck === 'function' && typeof C.recordClientAck === 'function', 'وحدات العهدة موجودة (gate + إقرار السواق + إقرار العميل)', [typeof C.gate, typeof C.recordDriverAck, typeof C.recordClientAck]);
const D = require('../db');
try { C.ensure(); } catch (e) {}
const g0 = C.gate('OP-DOES-NOT-EXIST');
ok(g0 && g0.ok === false && g0.code === 'no_operation', 'نقلة مش موجودة = البوابة مقفولة بسبب واضح', g0 && g0.code);
const ins = (code, has) => { try { D.insert('operations', { code, status: 'جاري التنفيذ', has_custody: has, c_cur: 'جنيه', is_test: 0 }, 'test'); } catch (e) { } };
ok(Array.isArray(C.CUST_STAGES) && C.CUST_STAGES.length > 0, 'مراحل العهدة معرّفة', C.CUST_STAGES);
ok(Array.isArray(C.MODES) && C.MODES.length > 0, 'أوضاع الإقرار (إلكتروني/ورقي) معرّفة', C.MODES);
const ack = C.recordDriverAck('OP-EXP-B', { name: 'سواق تجربة' });
ok(!!ack, 'إقرار السواق بيتسجل', ack && (ack.id || ack.party));
const readBack = C.ackOf('OP-EXP-B', 'driver');
ok(!!readBack, 'الإقرار بيترجع بالقراءة (ackOf)', readBack && (readBack.party || readBack.id));
const gB = C.gate('OP-EXP-B');
ok(gB && gB.ok === false, 'البوابة مقفولة — إقرار السواق لوحده مش كفاية', gB && gB.ok);
const s2 = C.summary('OP-EXP-B');
ok(!!s2, 'ملخص العهدة بيتحسب', typeof s2);
console.log('\n' + (fails ? 'FAIL ' + fails : 'OK exp01'));
process.exit(fails ? 1 : 0);
