'use strict';
// ============================================================================
// test/fx-center-views-missing.test.cjs — FX-CENTER-VIEWS-MISSING (مسار الفلوس)
//   العيب: v_ledger_unified وv_fin_by_currency معرّفين في schema.sql بس، والإقلاع بينفّذ
//   schemaboot بـ{schema:false} — فقاعدة موجودة عمرها ما خدت الـviews، وكل مسارات
//   /api/fin/currency بترمي no such table.
//   الإصلاح: d476191 (fxcenter.ensure بينشئ العرضين IF NOT EXISTS عند الإقلاع).
//   الدليل: على 4edb450 بيفشل، على d476191 بيعدي.
// ============================================================================
const { DatabaseSync } = require('node:sqlite');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } else { pass++; console.log('✓ ' + l); } };

const db = new DatabaseSync(':memory:');
db.exec("CREATE TABLE ledger (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, date TEXT, type TEXT, party TEXT, net REAL, currency TEXT, void TEXT, review TEXT, is_test INTEGER DEFAULT 0)");
db.exec("CREATE TABLE fx_rates (id INTEGER PRIMARY KEY AUTOINCREMENT, currency TEXT, rate_date TEXT, rate_to_egp REAL, is_test INTEGER DEFAULT 0)");
db.exec("INSERT INTO ledger (code,date,type,party,net,currency,void,review,is_test) VALUES ('L1','2026-11-03','فاتورة','C-1',1000,'جنيه','لا','معتمد',0)");
const p = require.resolve('../db');
require.cache[p] = { id: p, filename: p, loaded: true, exports: { db, noTest: () => '', audit: () => {}, now: () => '2026-12-25T00:00:00Z', getSettings: () => ({}), setSetting: () => {} } };

let F = null, loadErr = null;
try { F = require('../fxcenter'); } catch (e) { loadErr = e; }
ok(!!F, 'FX-CENTER-VIEWS-MISSING: موديول مركز العملات بيتحمّل', loadErr && loadErr.message);

const hasView = (n) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='view' AND name=?").get(n);
ok(!hasView('v_fin_by_currency'), 'FX-CENTER-VIEWS-MISSING: قبل الإنشاء العرض مش موجود (زي قاعدة برود)', null);

let out = null, err = null;
try { out = F && F.ensure(); } catch (e) { err = e; }
ok(!err, 'FX-CENTER-VIEWS-MISSING: ensure() بيشتغل على قاعدة موجودة', err && String(err.message).slice(0, 140));
ok(hasView('v_ledger_unified'), 'FX-CENTER-VIEWS-MISSING: العرض v_ledger_unified اتعمل', out && out.created);
ok(hasView('v_fin_by_currency'), 'FX-CENTER-VIEWS-MISSING: العرض v_fin_by_currency اتعمل', out && out.created);

let rows = null, qerr = null;
try { rows = db.prepare('SELECT * FROM v_fin_by_currency').all(); } catch (e) { qerr = e; }
ok(!qerr && rows && rows.length >= 1, 'FX-CENTER-VIEWS-MISSING: العرض بيرجّع أرقام من الدفتر (مش no such table)', qerr && String(qerr.message).slice(0, 120));
ok(rows && rows[0] && rows[0].currency_code === 'جنيه' && Number(rows[0].n_counted) === 1, 'FX-CENTER-VIEWS-MISSING: صف الجنيه المكتمل محسوب', rows && rows[0]);

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
