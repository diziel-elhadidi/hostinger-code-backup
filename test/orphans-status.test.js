'use strict';
// ORPHANS-FALSE-WARN — دليل سلوكي: فحص أرامل سليم لازم حالته 'ok' (مش 'up')، لأن serve بيفلتر reasons بـ status !== 'ok'.
const path = require('node:path');
const { _checks } = require(path.join(__dirname, '..', 'health.js'));
let pass = 0, fail = 0;
function ok(name, cond, extra) { if (cond) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name + (extra ? ' — ' + extra : '')); } }
function stubDb(opts) {
  const o = opts || {};
  return { prepare(sql) {
    if (o.throwAll) throw new Error(o.throwAll);
    if (/pragma_table_info|sqlite_master/i.test(sql)) return { get: () => ({ n: o.hasSchema === false ? 0 : 1 }), all: () => [{ n: o.hasSchema === false ? 0 : 1 }] };
    if (/FROM offers/i.test(sql)) return { get: () => ({ n: o.offers || 0 }), all: () => [{ n: o.offers || 0 }] };
    return { all: () => (o.rows || []), get: () => ({ n: (o.rows || []).length }) };
  } };
}
const clean = _checks.orphansCheck({ db: stubDb({ rows: [] }) });
ok('فحص سليم (صفر أرامل) ⇒ status = ok', clean.status === 'ok', 'جاء: ' + JSON.stringify(clean.status));
ok('صفر أرامل ⇒ مفيش سبب يتحسب في reasons', clean.status === 'ok' && !clean.error, JSON.stringify(clean).slice(0, 160));
const bad = _checks.orphansCheck({ db: stubDb({ rows: [{ code: 'X1', role: 'client', accounts: 3 }] }) });
ok('أرملة حقيقية ⇒ warn', bad.status === 'warn', 'جاء: ' + bad.status);
ok('أرملة حقيقية ⇒ العدد 1', bad.orphan_party_codes === 1, 'جاء: ' + bad.orphan_party_codes);
const off = _checks.orphansCheck({ db: stubDb({ rows: [], offers: 2 }) });
ok('عرض يتيم ⇒ warn', off.status === 'warn', 'جاء: ' + off.status);
const noschema = _checks.orphansCheck({ db: stubDb({ rows: [], hasSchema: false }) });
ok('قاعدة من غير drivers/users.role ⇒ مايرميش، ويرجع ok', noschema.status === 'ok', 'جاء: ' + JSON.stringify(noschema).slice(0, 140));
const boom = _checks.orphansCheck({ db: stubDb({ throwAll: 'no such column' }) });
ok('استعلام بيرمي ⇒ warn + رسالة (مش كراش)', boom.status === 'warn' && /orphans:/.test(String(boom.error || '')), JSON.stringify(boom).slice(0, 140));
console.log('RESULT ' + (fail ? 'FAIL' : 'OK') + ' orphans-status — ' + pass + ' ناجح / ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
