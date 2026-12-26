'use strict';
// ============================================================================
// FX-CENTER-VIEWS-MISSING — مركز العملات بيشتغل على قاعدة عمرها ما خدت الـviews
//   العيب: الإقلاع بينفّذ schemaboot بـ{schema:false} (أعمدة بس)، فقاعدة موجودة زي برود
//   عمرها ما خدت v_fin_by_currency وv_ledger_unified ⇒ كل مسارات المركز بترمي no such table.
//   الإصلاح: fxcenter.ensure() بينشئهم بـIF NOT EXISTS عند الإقلاع.
//   القياس سلوكي: بنشيل الـviews (زي قاعدة قديمة)، بنشغّل الإقلاع، وبنقرا منهم بالعدد.
//   الإصلاح: d476191e · الأب: d476191e^
//   node test/fx-center-views-missing.behavior.test.cjs
// ============================================================================
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('fxviews-');
const D = require('../db');
let pass = 0, fail = 0;
const CODE = 'FX-CENTER-VIEWS-MISSING';
const ok = (l, c, x) => {
  if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); }
  else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 220) : '')); }
};
for (const v of ['v_fin_by_currency', 'v_ledger_unified']) { try { D.db.exec('DROP VIEW IF EXISTS ' + v); } catch (e) { } }
let FX = null, reqErr = null;
try { FX = require('../fxcenter'); } catch (e) { reqErr = e; }
ok('موديول مركز العملات بيتحمّل', !!FX, reqErr && (reqErr.message || String(reqErr)));
try { FX && FX.ensure && FX.ensure(); } catch (e) { }
let rows = null, qerr = null;
try { rows = D.db.prepare('SELECT COUNT(*) c FROM v_ledger_unified').get(); } catch (e) { qerr = e; }
ok('قراءة v_ledger_unified بتشتغل بعد الإقلاع', !!rows, qerr ? ('THROW: ' + qerr.message).slice(0, 160) : rows);
let rows2 = null, qerr2 = null;
try { rows2 = D.db.prepare('SELECT COUNT(*) c FROM v_fin_by_currency').get(); } catch (e) { qerr2 = e; }
ok('قراءة v_fin_by_currency بتشتغل بعد الإقلاع', !!rows2, qerr2 ? ('THROW: ' + qerr2.message).slice(0, 160) : rows2);
// سلوك حقيقي: حركة في الدفتر بتظهر في العرض الموحّد
let seen = null, serr = null;
try {
  D.db.prepare("INSERT INTO ledger(code,date,type,party,net,currency,void,review,is_test) VALUES(?,?,?,?,?,?,?,?,?)").run('LG-FX-1', '2026-12-27', 'تحصيل من عميل', 'CL-FX', 5000, 'USD', 'لا', 'معتمد', 0);
  seen = D.db.prepare("SELECT COUNT(*) c FROM v_ledger_unified WHERE code='LG-FX-1'").get().c;
} catch (e) { serr = e; }
ok('حركة جديدة بتظهر في العرض الموحّد', seen === 1, serr ? ('THROW: ' + serr.message).slice(0, 160) : seen);
console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
