'use strict';
// ============================================================================
// SETTINGS-INVALID-MODE-SILENT-FALLBACK — وضع غلط في الإعدادات مايعديش بصمت
//   العيب: collect.cfg() كان بيحوّل أي قيمة مش في MODES للافتراضي (block) في السكوت،
//   فإعداد مكتوب غلط بيغيّر سلوك التحصيل ومحدش بيعرف.
//   القياس: (١) القيمة الغلط بترجع الافتراضي (البوابة متبقاش مفتوحة)
//           (٢) سطر تدقيق setting_invalid بيتكتب بالقيمة المخزّنة والمسموح
//           (٣) التسجيل مرة واحدة لكل قيمة غلط (مش سطر كل قراءة)
//           (٤) القيمة السليمة مابتتسجلش كغلط
//   الإصلاح: 04bcc7e5 (collect.js) · الأب: 04bcc7e5^
//   node test/settings-invalid-mode-silent-fallback.named.test.cjs
// ============================================================================
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('setting-mode-');
const D = require('../db');
let pass = 0, fail = 0;
const CODE = 'SETTINGS-INVALID-MODE-SILENT-FALLBACK';
const ok = (l, c, x) => {
  if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); }
  else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 220) : '')); }
};
const C = require('../collect');
const badRows = () => { try { return D.db.prepare("SELECT * FROM audit WHERE action='setting_invalid'").all(); } catch (e) { return []; } };

// (١) قيمة غلط مخزّنة ⇒ الافتراضي (block) — البوابة مايفتحش
D.setSetting('collect', { service_stop_mode: 'xyz', service_stop_days: 30, service_stop_min_amount: 0, rate_window_months: 6 });
const c1 = C.cfg();
ok('القيمة الغلط بترجع الافتراضي block', String(c1.service_stop_mode) === 'block', c1 && c1.service_stop_mode);

// (٢) التسجيل
const rows = badRows();
ok('سطر تدقيق setting_invalid اتكتب', rows.length === 1, 'rows=' + rows.length);
const blob = JSON.stringify(rows[0] || {});
ok('السطر فيه القيمة المخزّنة xyz', blob.indexOf('xyz') >= 0, blob.slice(0, 200));
ok('السطر فيه الوضع المستخدم block', blob.indexOf('block') >= 0, blob.slice(0, 200));

// (٣) مرة واحدة لكل قيمة غلط
C.cfg(); C.cfg();
ok('قراءتين كمان مش بيضيفوا سطور', badRows().length === 1, 'rows=' + badRows().length);

// (٤) القيمة السليمة مش غلط
D.setSetting('collect', { service_stop_mode: 'warn', service_stop_days: 30, service_stop_min_amount: 0, rate_window_months: 6 });
const c2 = C.cfg();
ok('القيمة السليمة warn بتتقرا زي ما هي', String(c2.service_stop_mode) === 'warn', c2 && c2.service_stop_mode);
ok('القيمة السليمة مش بتتسجل setting_invalid', badRows().length === 1, 'rows=' + badRows().length);

console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
