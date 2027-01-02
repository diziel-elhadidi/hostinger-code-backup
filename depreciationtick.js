'use strict';
// ============================================================================
// depreciationtick.js — ترحيل الإهلاك الشهري تلقائيًا (قرار main ٢ يناير ٢٠٢٧)
// ----------------------------------------------------------------------------
// القاعدة:
//   • أول كل شهر يترحّل **الشهر اللي قبله كامل** (الشهر لازم يخلص الأول).
//   • **تعويض** كل الشهور الناقصة من أول شهر لأي أصل (أو آخر شهر اترحّل) لحد الشهر المستهدف،
//     **قيد لكل شهر لوحده** — مش قيد واحد مجمّع، عشان الميزان يفضل صح لكل فترة.
//   • idempotent: dep_posted(asset, period) هو المفتاح — مفيش قيد مكرر أبدًا.
//   • شهر مقفول ماليًا (periodlock) بيتخطّى بسببه — مفيش فتح رجعي.
//   • فشل شهر مايوقفش الباقي: بيتسجل في التقرير، والباقي بيكمّل.
//   • الترحيل اليدوي (assets.js) فاضل شغال زي ما هو — ده مسار تلقائي فوقه مش بديل.
// ============================================================================
const D = require('./db');

const MAX_CATCHUP = 36;   // سقف التعويض — مفيش سحب تاريخي لا نهائي

function prevMonth(now) {
  const d = new Date(Number(now || Date.now()));
  const y = d.getUTCFullYear(), m = d.getUTCMonth();   // 0-based
  const py = m === 0 ? y - 1 : y, pm = m === 0 ? 12 : m;
  return py + '-' + String(pm).padStart(2, '0');
}
function addMonth(ym, n) {
  const [y, m] = String(ym).split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1 + Number(n || 0), 1));
  return t.getUTCFullYear() + '-' + String(t.getUTCMonth() + 1).padStart(2, '0');
}
function cmp(a, b) { return String(a).localeCompare(String(b)); }

// أول شهر محتاج ترحيل: أول شهر في جدول أي أصل (أو آخر شهر اترحّل + ١)
function firstDue(target) {
  const DEP = require('./depreciation');
  let earliest = null;
  for (const a of DEP.listAssets()) {
    const sc = DEP.schedule(a) || [];
    if (!sc.length) continue;
    const p = String(sc[0].period || '').slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(p)) continue;
    if (cmp(p, target) > 0) continue;
    if (!earliest || cmp(p, earliest) < 0) earliest = p;
  }
  if (!earliest) return target;
  // سقف التعويض
  let cap = target;
  for (let i = 0; i < MAX_CATCHUP; i++) cap = addMonth(cap, -1);
  return cmp(earliest, cap) < 0 ? cap : earliest;
}

// يشتغل مرة واحدة. opts.now لتحديد «الشهر الحالي» (الافتراضي: دلوقتي).
function runOnce(opts) {
  const o = opts || {};
  const DEP = require('./depreciation');
  const PL = require('./periodlock');
  const target = String(o.target || prevMonth(o.now)).slice(0, 7);
  const from = String(o.from || firstDue(target)).slice(0, 7);
  const u = o.user || { username: 'system', role: 'system' };
  const out = { target, from, periods: [], posted: 0, skipped: [], failed: [] };
  let p = from;
  for (let guard = 0; guard <= MAX_CATCHUP && cmp(p, target) <= 0; guard++) {
    const rec = { period: p, posted: 0, skipped: null, failed: null };
    try {
      let locked = false;
      try { locked = !!PL.isLocked(p + '-28'); } catch (e) { locked = false; }   // فشل القراءة = مفيش قفل (مش هنقفل شغل بجهل)
      if (locked) { rec.skipped = 'مقفول ماليًا'; out.skipped.push({ period: p, why: rec.skipped }); }
      else {
        const made = DEP.postMonth(p, u) || [];
        rec.posted = made.length;
        out.posted += made.length;
      }
    } catch (e) {
      rec.failed = String((e && e.message) || e).slice(0, 200);
      out.failed.push({ period: p, why: rec.failed });   // مايوقفش الباقي
    }
    out.periods.push(rec);
    p = addMonth(p, 1);
  }
  try { D.audit(u.username || 'system', 'depreciation_tick', 'fixed_assets', out.target, { from: out.from, posted: out.posted, skipped: out.skipped.length, failed: out.failed.length }); } catch (e) { }
  return out;
}

let _timer = null;
function start() {
  if (_timer) return { started: false };
  const tick = () => { try { const r = runOnce({}); if (r.posted || r.failed.length || r.skipped.length) console.log('depreciation tick: ' + JSON.stringify({ target: r.target, posted: r.posted, skipped: r.skipped.length, failed: r.failed.length })); } catch (e) { console.error('depreciation tick ERR ' + (e && e.message)); } };
  setTimeout(tick, 60 * 1000).unref && setTimeout(tick, 60 * 1000).unref();
  _timer = setInterval(tick, 24 * 60 * 60 * 1000);
  if (_timer.unref) _timer.unref();
  return { started: true, every_hours: 24 };
}
function stop() { if (_timer) { clearInterval(_timer); _timer = null; } }

module.exports = { runOnce, start, stop, prevMonth, addMonth, firstDue, MAX_CATCHUP };
