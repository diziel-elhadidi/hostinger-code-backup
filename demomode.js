'use strict';
// =======================================================================================
// demomode.js — وضع العرض: داتا التيست تظهر لجلسة الأدمن بس، ومحدش تاني يشوفها.
// ---------------------------------------------------------------------------------------
// لماذا على الجلسة لا إعداد عام؟ لأن الإعداد العام لو نُسي مفتوحًا، أول عميل حقيقي يرى بيانات عرض.
// الجلسة تموت وحدها (خروج / انتهاء / إلغاء من الأجهزة)، والوضع يرجع عاديًا معها.
//
// التركيب: في آخر db.js:  require('./demomode')(module.exports);
// الخطّاف: showTest() بترجّع true في وضع العرض، وmarksfilter بيقراها أصلًا من غير أي تعديل.
// =======================================================================================
function install(D) {
  if (!D || !D.db) throw new Error('demomode: لازم ياخد موديول db');
  if (D.db.__demoMode) return D.db.__demoMode;

  // ١) عمود demo على الجلسات — إضافة فقط، لا مساس بأي عمود شغال
  try {
    const cols = D.db.prepare('PRAGMA table_info(sessions)').all().map((c) => c.name);
    if (cols.length && !cols.includes('demo')) D.db.exec('ALTER TABLE sessions ADD COLUMN demo INTEGER DEFAULT 0');
  } catch (e) { /* مفيش جدول جلسات؟ نكمل */ }

  const demoOn = () => { try { return (D.reqCtx.getStore() || {}).demo === true; } catch (e) { return false; } };
  const demoAllow = () => { try { return String((D.getSettings() || {}).demo_allow || '0') === '1'; } catch (e) { return false; } };

  // ٢) الخطّاف الذي يقرأه الفلتر
  const prevShow = D.showTest;
  D.showTest = function () {
    try { if (typeof prevShow === 'function' && prevShow()) return true; } catch (e) { /* نكمل */ }
    return demoOn();
  };
  D.demoOn = demoOn;
  D.demoAllow = demoAllow;

  // ٣) التحذيرات: (أ) المفتاح العام سايبه مفتوح (ب) عميل غير متعلّم عنده عمليات حقيقية
  let warnCache = { at: 0, list: [] };
  function demoWarn(force) {
    const now = Date.now();
    if (!force && now - warnCache.at < 60000) return warnCache.list;
    const out = [];
    if (demoAllow()) {
      out.push({ code: 'allow_open', text: 'وضع العرض مسموح (demo_allow=1). اقفله بعد أول عميل حقيقي: setSetting("demo_allow","0")' });
    }
    try {
      const n = D.db.prepare(
        "SELECT count(*) c FROM parties p " +
        "WHERE NOT EXISTS (SELECT 1 FROM test_row_marks k WHERE k.tbl='parties' AND k.row_id=p.id) " +
        "AND EXISTS (SELECT 1 FROM operations o JOIN offers f ON f.code=o.offer " +
        "  WHERE f.client=p.code AND NOT EXISTS (SELECT 1 FROM test_row_marks k2 WHERE k2.tbl='operations' AND k2.row_id=o.id))"
      ).get().c;
      if (n > 0) out.push({ code: 'real_client', count: n, text: 'يوجد ' + n + ' عميل غير متعلّم لديه عمليات حقيقية — وهؤلاء ظاهرون في الوضع العادي.' });
    } catch (e) { /* الجداول مش موجودة */ }
    warnCache = { at: now, list: out };
    return out;
  }

  const api = {
    on: demoOn,
    allow: demoAllow,
    warn: demoWarn,
    // تشغيل/إيقاف على الجلسة الحالية
    set(token, v) {
      if (!token) return false;
      D.db.prepare('UPDATE sessions SET demo=? WHERE token=?').run(v ? 1 : 0, token);
      return true;
    },
    // لو المفتاح العام اتقفل، أي جلسة كانت في وضع العرض تتقفل لوحدها
    enforce() {
      if (demoAllow()) return 0;
      const r = D.db.prepare('UPDATE sessions SET demo=0 WHERE demo=1').run();
      return r.changes || 0;
    },
  };
  D.db.__demoMode = api;
  return api;
}
module.exports = install;
module.exports.state = (D) => (D.db && D.db.__demoMode) || install(D);
