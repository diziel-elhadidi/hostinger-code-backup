'use strict';
// DEF-397 — مدة الاحتفاظ بنقاط التتبع: إعداد واحد (٩٠ افتراضي) ومصدر واحد.
// قبل كده الرقم كان مكتوب في مكانين (track.js و scripts/gpsretention.js) — أي واحد يتغيّر لوحده
// يخلي الاتنين يمسحوا بمدتين مختلفتين على نفس البيانات.
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('ok ' + l); } };
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const GK = require('../gpskeep'); const D = require('../db');
const TRACK = R('track.js'); const JOB = R('scripts/gpsretention.js');

// ١) الافتراضي = قرار محمد (٩٠ يوم)
ok(GK.DEFAULT_DAYS === 90, 'الافتراضي ٩٠ يوم', GK.DEFAULT_DAYS);
try { D.setSetting('gps_keep_days', null); } catch (e) { }
ok(GK.days() === 90, 'من غير إعداد ⇒ ٩٠', GK.days());

// ٢) الإعداد بيحكم
try { D.setSetting('gps_keep_days', 30); } catch (e) { }
ok(GK.days() === 30, 'الإعداد ٣٠ ⇒ ٣٠', GK.days());
try { D.setSetting('gps_keep_days', 120); } catch (e) { }
ok(GK.days() === 120, 'الإعداد ١٢٠ ⇒ ١٢٠', GK.days());

// ٣) قيم تالفة ⇒ الافتراضي مش صفر ولا رقم عشوائي
for (const bad of ['خربان', -5, 0, 99999, null, {}]) {
  try { D.setSetting('gps_keep_days', bad); } catch (e) { }
  ok(GK.days() === 90, 'قيمة تالفة (' + JSON.stringify(bad) + ') ⇒ ٩٠', GK.days());
}

// ٤) مفيش رقم مكتوب في المسارين — الاتنين بيقروا من gpskeep
ok(!/KEEP_DAYS\s*=\s*\d+/.test(TRACK), 'track.js مابقاش فيه رقم احتفاظ مكتوب');
ok(/require\('\.\/gpskeep'\)\.days\(\)/.test(TRACK), 'track.js بيقرا المدة من gpskeep');
ok(/require\('\.\.\/gpskeep'\)\.days\(\)/.test(JOB), 'الجوب بيقرا المدة من gpskeep');
ok(/opts\.days == null \? _cfgDays/.test(JOB), 'الجوب: الإعداد هو الأساس و opts.days تسبق للتجارب');

// ٥) سلوكي: التقليم بيمسح الأقدم من المدة فعلاً
try { D.db.exec('CREATE TABLE IF NOT EXISTS track_points(id INTEGER PRIMARY KEY, operation TEXT, lat REAL, lng REAL, ts INTEGER)'); } catch (e) { }
const DAY = 86400000, now = Date.now();
try { D.db.prepare('DELETE FROM track_points').run(); } catch (e) { }
const ins = (age) => { try { D.db.prepare('INSERT INTO track_points(operation,lat,lng,ts) VALUES(?,?,?,?)').run('OP-GK', 30, 31, now - age * DAY); } catch (e) { } };
ins(10); ins(40); ins(100);
try { D.setSetting('gps_keep_days', 30); } catch (e) { }
let pruned = 0; try { pruned = require('../track').prune(); } catch (e) { pruned = -1; }
let left = -1; try { left = D.db.prepare('SELECT COUNT(*) c FROM track_points').get().c; } catch (e) { left = -1; }
ok(pruned === 2, 'التقليم بمسح اللي أقدم من ٣٠ يوم بس (٤٠ و١٠٠)', { pruned });
ok(left === 1, 'الصف اللي جوه المدة (١٠ أيام) فضل', { left });
// وبإعداد ٩٠: الـ٤٠ يوم مايتشالش — الرقم اللي في الإعداد هو اللي بيحكم
try { D.db.exec('DELETE FROM track_points'); } catch (e) { }
ins(10); ins(40); ins(100);
const _before = D.db.prepare('SELECT COUNT(*) c FROM track_points').get().c;
try { D.setSetting('gps_keep_days', 90); } catch (e) { }
let p2 = 0; try { p2 = require('../track').prune(); } catch (e) { p2 = -1; }
let l2 = -1; try { l2 = D.db.prepare('SELECT COUNT(*) c FROM track_points').get().c; } catch (e) { l2 = -1; }
ok(p2 === 1 && l2 === _before - 1, 'بإعداد ٩٠: بيتشال صف واحد بس (الأقدم من ٩٠)', { p2, l2, before: _before });

console.log('\n' + pass + ' pass · ' + fail + ' fail');
process.exit(fail ? 1 : 0);
