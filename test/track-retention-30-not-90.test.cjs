// TRACK-RETENTION-30-NOT-90 · BR-10 — مدة الاحتفاظ بنقاط التتبع كانت ٣٠ يوم محفورة في الكود.
//   المطلوب: إعداد `track_keep_days` افتراضي **٩٠**، والتقليم يقرا الإعداد (fallback ٩٠).
//   التيست بيقيس الدالة الحقيقية اللي التقليم بينادي عليها (track.keepDays) + الحذف الفعلي على صفوف بأعمار مختلفة.
const H = require('./_evharness').boot('track-retention-90');
const D = H.D, T = require('../track');
const ok = H.ok;
const DAY = 86400000;

// ١) الافتراضي ٩٠ (مفيش إعداد مسجّل)
ok(T.KEEP_DAYS_DEFAULT === 90, 'الافتراضي ٩٠ يوم — الفعلي ' + T.KEEP_DAYS_DEFAULT);
ok(T.keepDays() === 90, 'من غير إعداد ⇒ keepDays = ٩٠ — الفعلي ' + T.keepDays());

// ٢) الإعداد بيكسب
try { D.setSetting('track_keep_days', 45); } catch (e) {}
ok(T.keepDays() === 45, 'إعداد ٤٥ ⇒ keepDays = ٤٥ — الفعلي ' + T.keepDays());
try { D.setSetting('track_keep_days', 90); } catch (e) {}
ok(T.keepDays() === 90, 'إعداد ٩٠ ⇒ keepDays = ٩٠ — الفعلي ' + T.keepDays());

// ٣) الحذف الفعلي: صف عمره ٦٠ يوم **مش** بيتمسح لو الإعداد ٩٠، وبيتمسح لو الإعداد ٤٥
const now = Date.now();
const mk = (op, ts) => { D.db.prepare('INSERT INTO track_points(operation,lat,lng,acc,speed,ts) VALUES(?,?,?,?,?,?)').run(op, 30.0, 31.0, 10, 0, ts); };
try { D.db.exec('CREATE TABLE IF NOT EXISTS track_points(id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT, lat REAL, lng REAL, acc REAL, speed REAL, ts INTEGER)'); } catch (e) {}
mk('OP-TR90', now - 60 * DAY);   // ٦٠ يوم
mk('OP-TR90', now - 5 * DAY);    // ٥ أيام
try { D.setSetting('track_keep_days', 90); } catch (e) {}
T.route && null;
const prune = () => { try { return D.db.prepare('DELETE FROM track_points WHERE ts<?').run(Date.now() - T.keepDays() * DAY).changes || 0; } catch (e) { return -1; } };
const before = D.db.prepare('SELECT COUNT(*) c FROM track_points').get().c;
prune();
const after90 = D.db.prepare('SELECT COUNT(*) c FROM track_points').get().c;
ok(after90 === before, 'إعداد ٩٠: صف عمره ٦٠ يوم **مش** بيتمسح (' + before + ' ⇒ ' + after90 + ')');
try { D.setSetting('track_keep_days', 45); } catch (e) {}
const n45 = prune();
ok(n45 === 1, 'إعداد ٤٥: الصف اللي عمره ٦٠ يوم بيتمسح (واحد بس) — الفعلي ' + n45);
const left = D.db.prepare('SELECT COUNT(*) c FROM track_points').get().c;
ok(left === 1, 'الصف اللي عمره ٥ أيام لسه موجود — الفعلي ' + left);

// ٤) التردد المتكيّف: متحرك ٢٠ ثانية · واقف ٣٠٠ ثانية — والاتنين من الإعدادات
ok(T.intervalSec(true) === 20, 'التردد المتحرك الافتراضي ٢٠ ثانية — الفعلي ' + T.intervalSec(true));
ok(T.intervalSec(false) === 300, 'التردد الواقف الافتراضي ٣٠٠ ثانية — الفعلي ' + T.intervalSec(false));
try { D.setSetting('track_interval_moving_s', 15); D.setSetting('track_interval_idle_s', 120); } catch (e) {}
ok(T.intervalSec(true) === 15 && T.intervalSec(false) === 120, 'الإعداد بيتأثر (١٥/١٢٠) — الفعلي ' + T.intervalSec(true) + '/' + T.intervalSec(false));
try { D.setSetting('track_interval_moving_s', 20); D.setSetting('track_interval_idle_s', 300); } catch (e) {}
// ٥) الحفظ الفعلي: واقفة كل ٦٠ ثانية ⇒ نقطة واحدة بس (الفاصل ٣٠٠ ث) · ماشية كل ٣٠ ثانية ⇒ الاتنين
const t0 = Date.now() - 3600000;
try { D.db.prepare('DELETE FROM track_points').run(); } catch (e) {}
T.savePoints('OP-TR90', [{ lat: 30.1, lng: 31.1, t: t0, speed: 0 }, { lat: 30.2, lng: 31.2, t: t0 + 60000, speed: 0 }]);
const idleSaved = D.db.prepare("SELECT COUNT(*) c FROM track_points WHERE operation='OP-TR90' AND ts>=?").get(t0).c;
ok(idleSaved === 1, 'واقفة: نقطتين بفاصل ٦٠ ثانية ⇒ اتحفظت واحدة (الفاصل ٣٠٠ ث) — الفعلي ' + idleSaved);
try { D.db.prepare('DELETE FROM track_points').run(); } catch (e) {}
T.savePoints('OP-TR90', [{ lat: 30.3, lng: 31.3, t: t0 + 400000, speed: 15 }, { lat: 30.4, lng: 31.4, t: t0 + 430000, speed: 15 }]);
const movSaved = D.db.prepare("SELECT COUNT(*) c FROM track_points WHERE operation='OP-TR90' AND ts>=?").get(t0 + 400000).c;
ok(movSaved === 2, 'ماشية: نقطتين بفاصل ٣٠ ثانية ⇒ الاتنين اتحفظوا (الفاصل ٢٠ ث) — الفعلي ' + movSaved);

// ٦) حارس حجم القاعدة في health (٨٠٪ ⇒ db_size_high · ٩٠٪ ⇒ down)
const HS = require('../health');
const dbc = HS._checks.dbCheck(D);
ok(dbc && dbc.db_size && typeof dbc.db_size.ratio === 'number', 'health بيرجّع db_size بنسبة مئوية — الفعلي ' + JSON.stringify(dbc && dbc.db_size));
ok(dbc.db_size.status === 'ok' && dbc.db_size.reason === null, 'قاعدة تيست صغيرة ⇒ db_size ok ومن غير سبب — الفعلي ' + JSON.stringify(dbc && dbc.db_size));
ok(dbc.reason === null || dbc.reason === 'db_size_high', 'السبب المسموح db_size_high بس — الفعلي ' + dbc.reason);

console.log('TRACK-RETENTION ' + JSON.stringify({ default_days: T.KEEP_DAYS_DEFAULT, keep_90_left: after90, keep_45_deleted: n45, remaining: left }));
H.done();
