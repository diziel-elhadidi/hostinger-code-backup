'use strict';
// ============================================================================
// test/claimstore-duplicate-column-boot.test.js — CLAIMSTORE-DUPLICATE-COLUMN-BOOT
//   العيب: claimstore.js:51 كان بيضيف العمود deadline_alert_at بـALTER جوه try/catch
//   بيسكت، والعمود أصلاً في CREATE TABLE — يعني كل بوت على قاعدة جديدة بيرمي
//   «duplicate column name» ويتبلع في procsafe. اللوج مليان «كتابة مبتلعة» مش عيب،
//   والإنذار الحقيقي بيغرق وسطها.
//   الإصلاح: فحص PRAGMA table_info قبل الـALTER (نفس نمط باقي الملف)، فالـALTER بيتشغّل
//   للقواعد القديمة بس، ومفيش duplicate column بيتبلع.
//   node test/claimstore-duplicate-column-boot.test.js
// ============================================================================
const H = require('./_evharness').boot('claimboot');
const D = H.D;

// بنمسك أي بلع كتابة بيحصل
const PS = require('../procsafe');
const origNote = PS.note;
const notes = [];
PS.note = (kind, e, meta) => { notes.push({ kind, msg: String(e && e.message || e), meta: meta || {} }); };

const fresh = () => { delete require.cache[require.resolve('../claimstore')]; return require('../claimstore'); };
const col = (t, c) => { try { return D.db.prepare('PRAGMA table_info(' + t + ')').all().some((x) => x.name === c); } catch (e) { return false; } };
const swallows = () => notes.filter((n) => /deadline_alert_at|duplicate column/i.test(n.msg) || /claimstore/.test(String(n.meta.where || '')));

// ١) بوت على قاعدة جديدة: العمود بيتعمل في CREATE TABLE، ومفيش ALTER بيترمي
fresh().ensure();
H.ok('١) العمود deadline_alert_at موجود', col('claims', 'deadline_alert_at'), 'موجود=' + col('claims', 'deadline_alert_at'));
H.ok('١) بوت على قاعدة جديدة ما بيسيبش duplicate column مبتلع', swallows().length === 0, JSON.stringify(swallows()).slice(0, 200));

// ٢) إعادة الـensure (كاش متمسوح) مابتكررش البلع
fresh().ensure();
H.ok('٢) ensure تاني ما بيسيبش بلع', swallows().length === 0, JSON.stringify(swallows()).slice(0, 200));

// ٣) القاعدة القديمة: العمود مش موجود → الـALTER لسه بيشتغل وبيضيفه
let dropped = false;
try { D.db.exec('ALTER TABLE claims DROP COLUMN deadline_alert_at'); dropped = true; } catch (e) { /* SQLite قديم */ }
if (dropped) {
  H.ok('٣) العمود اتشال للاختبار', !col('claims', 'deadline_alert_at'), 'موجود=' + col('claims', 'deadline_alert_at'));
  fresh().ensure();
  H.ok('٣) ensure بيرجّع العمود على قاعدة قديمة', col('claims', 'deadline_alert_at'), 'موجود=' + col('claims', 'deadline_alert_at'));
  H.ok('٣) والترحيل مابيسيبش بلع', swallows().length === 0, JSON.stringify(swallows()).slice(0, 200));
} else {
  H.ok('٣) DROP COLUMN مش مدعوم في SQLite ده — الفحص اتعمل على المسارين التانيين', true, 'skipped');
}

PS.note = origNote;
H.done();
