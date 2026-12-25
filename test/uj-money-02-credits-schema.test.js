'use strict';
// test/uj-money-02-credits-schema.test.js — بند UJ-MONEY-02
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.homedir(), 'dz-test-money02-'));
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
const D = require('../db');
const credits = require('../credits')(D);
const P = 'C-MONEY2';
try { D.insert('parties', { code: P, name: 'عميل رصيد', type: 'عميل مباشر', status: 'نشط', is_test: 0 }, 'test'); } catch (e) {}
credits.ensure();
const cols = D.db.prepare('PRAGMA table_info(client_credits)').all().map((c) => c.name);
ok(cols.includes('currency') && cols.includes('remaining') && cols.includes('refund_state'), 'أعمدة المخطط الجديدة موجودة في client_credits', cols.filter(c => ['currency','remaining','refund_state','at'].includes(c)));
const r = credits.add({ party: P, amount: 300, bolId: 1, bolNo: 'B-1', ref: 'ref-money2-1' });
ok(!!r && r.amount === 300, 'الإضافة رجّعت الرصيد المسجّل', r);
const row = D.db.prepare('SELECT * FROM client_credits WHERE party_code=? ORDER BY id DESC LIMIT 1').get(P);
ok(!!row, 'صف الرصيد اتكتب في client_credits', row && row.id);
ok(row && Number(row.remaining) === 300, 'الرصيد المتاح (remaining) اتكتب بالقيمة — مش صفر', row && row.remaining);
ok(row && String(row.currency || '') !== '', 'العملة (currency) مكتوبة', row && row.currency);
ok(row && String(row.refund_state || '') !== '', 'حالة الاسترداد مكتوبة', row && row.refund_state);
const s = credits.summary(P);
ok(s && Number(s.balance) === 300, 'الرصيد بيبان في summary', s && s.balance);
const dup = credits.add({ party: P, amount: 300, bolId: 1, bolNo: 'B-1', ref: 'ref-money2-1' });
ok(dup === null, 'نفس المرجع (ref) مايتسجلش مرتين', dup);
console.log('\n' + (fails ? 'FAIL ' + fails : 'OK money02'));
process.exit(fails ? 1 : 0);
