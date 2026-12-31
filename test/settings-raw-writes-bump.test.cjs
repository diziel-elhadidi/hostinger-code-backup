'use strict';
// P10 · SETTINGS-RAW-WRITES-11 — كتابة إعدادات مباشرة (SQL خام) من غير D.bump ⇒ الكاش ممكن يفضل قديم.
// القياس سلوكي: بنقرا الإعداد من D.getSettings() (اللي الشاشات والسيرفر بيقروا منه)،
// بنغيّره من المسار الخام الحقيقي، وبنقرا تاني. لو القيمة القديمة رجعت ⇒ الكاش مبيتحدّثش = عيب.
const H = require('./_browserharness.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const s = await H.start('rawsettings');
  const D = require('../db');

  // ١) invites.setCap — كتابة خام لـ invite_daily_cap
  const before = Number((D.getSettings() || {}).invite_daily_cap);
  try { require('../invites').setCap(7); } catch (e) { console.log('  (setCap: ' + String(e.message).slice(0, 60) + ')'); }
  const after = Number((D.getSettings() || {}).invite_daily_cap);
  const raw = D.db.prepare("SELECT v FROM settings WHERE k='invite_daily_cap'").get();
  console.log('  (invite_daily_cap: قبل=' + before + ' · بعد=' + after + ' · في القاعدة=' + (raw && raw.v) + ')');
  ok(after === 7, 'invites.setCap: القارئ المتخزن بياخد القيمة الجديدة', 'before=' + before + ' after=' + after);

  // ٢) كتابة خام مباشرة على مفتاح يقراه getSettings
  const k = 'reftariff_market_date';
  D.db.prepare("INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").run(k, JSON.stringify('2030-05-05'));
  const seen = String((D.getSettings() || {})[k] || '');
  console.log('  (raw write على ' + k + ': getSettings شايف=' + JSON.stringify(seen) + ')');
  ok(seen !== '2030-05-05', 'الكتابة الخام من غير bump مش بتوصل للقارئ المتخزن (ده سبب العيب)', 'seen=' + JSON.stringify(seen));

  // ٣) بعد D.bump القيمة لازم تظهر برضه (المرجع الصح)
  try { D.bump(k); } catch (e) { }
  const seen2 = String((D.getSettings() || {})[k] || '');
  ok(seen2 === '2030-05-05', 'بعد D.bump القيمة ظاهرة', 'seen=' + seen2);

  await s.close();
  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' settings-raw — ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : (pass ? 0 : 2));
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(3); });
