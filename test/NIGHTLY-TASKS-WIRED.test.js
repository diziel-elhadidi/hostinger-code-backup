'use strict';
// ============================================================================
// NIGHTLY-TASKS-WIRED (١ يناير ٢٠٢٧، أمر main)
//
// العيب: `purge-drafts.js` مكتوب ومصدَّر (`module.exports = function purgeDrafts(days)`) ومحدش
// بيناديه — `grep "purgeDrafts("` صفر نتائج خارج الملف، وآخر تشغيل ٢٠٢٦-١٢-١٨. النتيجة: ٥٤ مسودة
// تراكمت، والحد ٥ مسودات لكل عميل قفل الحساب على نفسه برسالة «كمّل واحدة» ومفيش حاجة تتكمّل.
// نفس نمط «الكود الميت» اللي وقع النهاردة مرتين.
//
// الفحوص:
//   ١) سلوك: `nightly.tick()` بيشيل مسودة أقدم من ٧ أيام ويسجّل `purge_drafts_run` في audit.
//   ٢) مسودة جديدة (أقل من ٧ أيام) مابتتمسحش — التنظيف مش إفراغ.
//   ٣) توصيل: كل موديول تنظيف معروف بيتطلَّب من برّه نفسه (مفيش ملف مكتوب ومحدش بيناديه).
// ============================================================================
process.env.DIZIEL_CACHE_MIN_MS = '0';
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_evharness').boot('nightlywire');
const D = H.D;
const NL = require('../nightly');
const ins = (t, o) => { try { H.ins(t, o); return true; } catch (e) { console.log('ERR ' + t + ': ' + e.message); return false; } };

const oldDate = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
const newDate = new Date().toISOString().slice(0, 10);
ins('offers', { code: 'ORD-DRAFT-OLD', client: 'P-NW', status: 'مسودة', date: oldDate, created_at: oldDate + 'T00:00:00.000Z' });
ins('offers', { code: 'ORD-DRAFT-NEW', client: 'P-NW', status: 'مسودة', date: newDate, created_at: new Date().toISOString() });
const exists = (c) => !!D.db.prepare('SELECT 1 FROM offers WHERE code=?').get(c);
const audits = () => { try { return D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='purge_drafts_run'").get().c; } catch (e) { return -1; } };

(async () => {
  const a0 = audits();
  H.ok('التهيئة: المسودة القديمة موجودة قبل التشغيل', exists('ORD-DRAFT-OLD') === true);

  // ---------- ١) tick بينادي التنظيف ----------
  try { await Promise.resolve(NL.tick('test')); } catch (e) { console.log('WARN tick: ' + (e && e.message)); }
  H.ok('١) PURGE-DRAFTS-WIRED: المسودة الأقدم من ٧ أيام اتشالت بعد tick', exists('ORD-DRAFT-OLD') === false, 'لسه موجودة');
  H.ok('١ب) والتشغيل اتسجل في audit (purge_drafts_run)', audits() === a0 + 1, { before: a0, after: audits() });

  // ---------- ٢) المسودة الجديدة مابتتمسحش ----------
  H.ok('٢) المسودة الأحدث من ٧ أيام اتسابت', exists('ORD-DRAFT-NEW') === true, 'اتشالت بالغلط');

  // ---------- ٣) كل موديول تنظيف متوصّل ----------
  // قايمة مقصورة ومُصانة: الملفات اللي بتشيل/تحذف/تدوّر بيانات ومكتوبة كـmodule.exports.
  // الفحص: مفيش ملف منهم بيقعد مكتوب ومحدش بيطلبه — نفس عطل النهاردة.
  const CLEANERS = ['purge-drafts', 'retention', 'fullarch', 'restoredrill', 'agentiso', 'logrotate'];
  const ROOT = path.join(__dirname, '..');
  const files = fs.readdirSync(ROOT).filter((f) => f.endsWith('.js'));
  const orphans = [];
  for (const mod of CLEANERS) {
    if (!files.includes(mod + '.js')) continue;                 // الموديول نفسه مش موجود — مش عطل توصيل
    let called = false;
    for (const f of files) {
      if (f === mod + '.js') continue;
      let src = ''; try { src = fs.readFileSync(path.join(ROOT, f), 'utf8'); } catch (e) { continue; }
      if (new RegExp("require\\(\\s*'\\./" + mod.replace(/[-]/g, '\\-') + "'\\s*\\)").test(src)) { called = true; break; }
    }
    if (!called) orphans.push(mod);
  }
  H.ok('٣) NIGHTLY-TASKS-WIRED: مفيش موديول تنظيف مكتوب ومحدش بيناديه', orphans.length === 0, orphans);

  H.done(null, { pass: H.T.pass, fail: H.T.fail.length });
})();
