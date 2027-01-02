'use strict';
// ============================================================================
// opsdaily.js — UJ-SOP-8 «لوحة التشغيل اليومية»
//   لوحة قراءة بس: صورة اليوم من نفس بيانات التشغيل (computeAll) — مفيش رقم محسوب هنا بإيد،
//   ومفيش كتابة. كل رقم جاي من النقلات نفسها (status/start_date) ومن جداول العجز/الاستغاثة/البوالص.
//
//   GET /api/opsdaily[?date=YYYY-MM-DD]   ← { date, counts, today, exceptions, by_stage }
// ============================================================================
const M = require('./meta'); const D = require('./db'); const K = require('./compute');

const MOVING = ['جاري التنفيذ', 'تم التحميل', 'في الطريق'];
const DONE = ['تم التسليم', 'مقفلة مالياً'];
const CANCEL = ['ملغاة', 'ملغي'];

function build(dateArg) {
  const c = K.computeAll();
  const date = String(dateArg || c.today || K.todayISO()).slice(0, 10);
  const ops = (c.R && c.R.operations) || [];
  const isTest = (o) => o.is_test === 1 || o.is_test === '1' || o.is_test === true;
  const live = (o) => !isTest(o);   // نفس فلتر is_test في باقي الشاشات — التيست مش تشغيل
  const todayOps = ops.filter((o) => live(o) && String(o.start_date || '').slice(0, 10) === date);
  const counts = {};
  for (const o of todayOps) counts[o.status || 'بدون حالة'] = (counts[o.status || 'بدون حالة'] || 0) + 1;
  // UJ-OPS-02 (٢ يناير ٢٠٢٧): «جارية» = كل اللي شغال دلوقتي، مش اللي بدأ النهاردة بس.
  //   قبل كده كانت بتتفلتر بـstart_date=النهاردة، فنقلة بدأت إمبارح ولسه في الطريق كانت تختفي
  //   من اللوحة ومن الاستثناءات («جارية بدون شاحنة أو سائق» · «نواقص مستندات»). «شحنات اليوم» فضلت
  //   زي ما هي (start_date=النهاردة) — دي تعريفها.
  const moving = ops.filter((o) => live(o) && MOVING.includes(String(o.status || '')));
  const done = todayOps.filter((o) => DONE.includes(String(o.status || '')));
  const cancelled = todayOps.filter((o) => CANCEL.includes(String(o.status || '')));
  const unassigned = moving.filter((o) => !o.truck || !o.driver);
  const noDocs = moving.filter((o) => { try { const s = require('./docscore').compute('operations', o.code); return !!(s && s.missing_codes && s.missing_codes.length); } catch (e) { return false; } });
  let sosOpen = 0; try { sosOpen = Number(D.db.prepare("SELECT COUNT(*) n FROM driver_sos WHERE status NOT IN ('مغلق','مقفول','تم') ").get().n) || 0; } catch (e) { sosOpen = 0; }
  let shortages = 0; try { shortages = Number(D.db.prepare("SELECT COUNT(*) n FROM shortages WHERE status NOT IN ('مغلق','مقفول','تم')").get().n) || 0; } catch (e) { shortages = 0; }
  const byStage = MOVING.concat(DONE, CANCEL).map((st) => ({ status: st, n: todayOps.filter((o) => String(o.status || '') === st).length }));
  return {
    date,
    counts,
    today: { total: todayOps.length, moving: moving.length, delivered: done.length, cancelled: cancelled.length },
    exceptions: { unassigned: unassigned.length, docs_missing: noDocs.length, sos_open: sosOpen, shortages_open: shortages },
    by_stage: byStage,
    // أسماء قليلة للعرض السريع — مش قايمة كاملة
    attention: unassigned.slice(0, 10).map((o) => ({ code: o.code, status: o.status, client: o.client_name || o.client || '', from: o.from_place || '', to: o.to_place || '' })),
  };
}

module.exports = { build, MOVING, DONE };
