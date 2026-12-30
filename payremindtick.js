'use strict';
// payremindtick.js — UJ-NEW-02 (2026-12-22): تذكير السداد المتدرّج (dunning) بيشتغل آليًا من غير ما حد يدوس زرار.
//   - بيولّد التذكيرات المستحقة (٣/٧/١٤/٣٠ يوم متأخر + قبل الميعاد ٧/٣/١) من payremind.generate.
//   - مرة كل ٢٠ ساعة على الأقل، ووقت آخر تشغيل متسجل في settings: إعادة تشغيل السيرفر مش بتكرر الشغل ولا بتفوّت يوم.
//   - أي خطأ في التوليد بيتسجل وبيرجع، ومش بيوقف التايمر.
// قرار محمد (٢٢ ديسمبر، عبر Main): **توليد بس — مفيش إرسال آلي**. النظام مايبعتش مطالبات للعملاء من نفسه؛
//   الإرسال بيفضل قرار الموظف من شاشة التذكيرات (POST /api/pay-reminders/sent). أي حد يضيف إرسال هنا يبقى بيخالف القرار.
const KEY = 'payremind_last_run';
const MIN_GAP_MS = 20 * 3600 * 1000;

function lastRun(D) {
  try {
    const r = D.db.prepare('SELECT v FROM settings WHERE k=?').get(KEY);
    if (!r || r.v == null) return null;
    let v = r.v; try { v = JSON.parse(v); } catch (e) { /* نص خام */ }
    const t = Date.parse(String(v));
    return isFinite(t) ? t : null;
  } catch (e) { return null; }
}

function due(D, nowMs) {
  const last = lastRun(D); const n = nowMs == null ? Date.now() : nowMs;
  return !last || (n - last) >= MIN_GAP_MS;
}

function tick(opts) {
  const o = opts || {}; const D = o.db || require('./db');
  const nowMs = o.now == null ? Date.now() : o.now;
  if (!due(D, nowMs)) return { ran: false, reason: 'اتشغّل من أقل من ٢٠ ساعة' };
  try { D.setSetting(KEY, new Date(nowMs).toISOString()); } catch (e) { /* لو الإعداد مش متاح، الجوب يفضل شغال */ }
  try {
    const PR = o.payremind || require('./payremind');
    const out = PR.generate(null, { username: 'system', name: 'النظام', role: 'admin' });
    return { ran: true, date: out && out.date, created: (out && out.created_count) || 0, stopped: (out && out.stopped && out.stopped.length) || 0 };
  } catch (e) { return { ran: true, error: String((e && e.message) || e) }; }
}

function start(opts) {
  const o = opts || {}; const log = o.log || ((m) => { try { console.log(m); } catch (e) { /* لا */ } });
  const run = () => { try { const r = tick(o); if (r.ran) log('payremind: ' + JSON.stringify(r)); } catch (e) { log('payremind ERR ' + (e && e.message)); } };
  const t1 = setTimeout(run, o.delay_ms == null ? 90000 : o.delay_ms); if (t1 && t1.unref) t1.unref();
  const t2 = setInterval(run, o.interval_ms == null ? 30 * 60 * 1000 : o.interval_ms); if (t2 && t2.unref) t2.unref();
  return { stop: () => { try { clearTimeout(t1); clearInterval(t2); } catch (e) { /* لا */ } } };
}

module.exports = { KEY, MIN_GAP_MS, lastRun, due, tick, start };
