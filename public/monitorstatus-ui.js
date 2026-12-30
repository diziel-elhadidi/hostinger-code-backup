/* monitorstatus-ui.js — UJ-MON-STATUS: منطق شاشة «حالة الخدمة».
   بناها من رد /api/monitor/status الحقيقي (نموذج في test/fixtures/monitor-status-sample.json).

   قواعد إلزامية (قرار محمد):
   ١) uptime_pct ممكن يكون null لما التغطية أقل من ٥٠٪ (status: insufficient) → «مش متاح».
      مش صفر ومش ١٠٠ — الاتنين كدب.
   ٢) degraded_minutes و degraded_pct أرقام مستقلة عن uptime — تتعرض جنب بعض، مفيش دمج.
   ٣) status فيه ٤ قيم (ok · at_risk · breach · insufficient) و why نص جاهز → يتعرض زي ما هو. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.dzMonitorStatus = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  var NA = 'مش متاح';
  var STATUS = {
    ok: { label: 'سليم', color: '#1E7B34', bg: '#E6F4EA' },
    at_risk: { label: 'في خطر', color: '#8A5A00', bg: '#FFF4CE' },
    breach: { label: 'تجاوز', color: '#B00020', bg: '#FDE7E9' },
    insufficient: { label: 'بيانات غير كافية', color: '#4A5568', bg: '#EDF1F6' }
  };

  function num(v) { return (v == null || v === '' || isNaN(+v)) ? null : +v; }

  // النسبة المئوية: null = «مش متاح» (مش صفر ومش ١٠٠)
  function uptimeText(v) {
    var n = num(v);
    if (n == null) return NA;
    return (Math.round(n * 100) / 100).toFixed(2) + '٪';
  }
  function pctText(v) {
    var n = num(v);
    if (n == null) return NA;
    return (Math.round(n * 100) / 100).toFixed(2) + '٪';
  }
  function minutesText(v) {
    var n = num(v);
    if (n == null) return NA;
    var r = Math.round(n * 10) / 10;
    return r + ' دقيقة';
  }

  function statusMeta(status) {
    var s = String(status || '').trim();
    var m = STATUS[s];
    return m ? { key: s, label: m.label, color: m.color, bg: m.bg, known: true }
             : { key: s, label: s || NA, color: '#4A5568', bg: '#EDF1F6', known: false };
  }

  // صف لكل نافذة: h24 · d7 · d30 — الأرقام مستقلة ومفيش دمج
  var WINDOWS = [['h24', '٢٤ ساعة'], ['d7', '٧ أيام'], ['d30', '٣٠ يوم']];
  function windows(av) {
    av = av || {};
    return WINDOWS.filter(function (w) { return av[w[0]]; }).map(function (w) {
      var x = av[w[0]] || {};
      return {
        key: w[0],
        label: w[1],
        uptime_text: uptimeText(x.uptime_pct),
        uptime_missing: num(x.uptime_pct) == null,
        target_text: pctText(x.target_pct),
        down_minutes: num(x.down_minutes),
        down_text: minutesText(x.down_minutes),
        degraded_minutes: num(x.degraded_minutes),
        degraded_text: minutesText(x.degraded_minutes),
        degraded_pct_text: pctText(x.degraded_pct),
        budget_text: minutesText(x.budget_minutes),
        remaining_text: minutesText(x.remaining_minutes),
        coverage_text: pctText(x.covered_ratio_pct),
        samples: num(x.samples),
        status: statusMeta(x.status),
        why: x.why == null ? null : String(x.why)   // زي ما هو
      };
    });
  }

  function incidents(inc) {
    inc = inc || {};
    return {
      total: num(inc.total) || 0,
      resolved: num(inc.resolved) || 0,
      open: num(inc.open) || 0,
      open_over_target: num(inc.open_over_target) || 0,
      oldest_open_at: inc.oldest_open_at || null,
      mttr_text: minutesText(inc.avg_mttr_minutes),
      p90_text: minutesText(inc.p90_mttr_minutes),
      worst_text: minutesText(inc.worst_mttr_minutes),
      within_target_text: pctText(inc.within_target_pct),
      target_text: minutesText(inc.target_minutes),
      days: num(inc.days) || 0
    };
  }

  function alerts(list, withSent) {
    return (list || []).map(function (a) {
      a = a || {};
      return {
        id: a.id,
        at: a.at || '',
        level: String(a.level || ''),
        title: String(a.title || ''),
        repeats: num(a.repeats) || 0,
        last_at: a.last_at || null,
        closed_at: a.closed_at || null,
        via: a.via || '',
        sent: withSent ? (num(a.sent) || 0) : null,
        open: !a.closed_at
      };
    });
  }

  // UJ-MON-STALE: القراءة نفسها ممكن تكون قديمة (المراقب بيبعت كل شوية). شاشة حالة خدمة
  // بتعرض أرقام عمرها ساعات من غير ما تقول = تضليل. بنحسب عمر القراءة، ولو فوق ساعة
  // بنقول السبب مع الرقم — مفيش لون تحذير من غير سبب.
  var STALE_MIN = 60;
  function ageMinutes(at, now) {
    if (!at) return null;
    var t = Date.parse(at); if (isNaN(t)) return null;
    var n = (now == null) ? Date.now() : +now;
    if (isNaN(n)) return null;
    return Math.max(0, Math.round((n - t) / 60000));
  }
  function ageText(m) {
    if (m == null) return null;
    var h = Math.floor(m / 60), mm = m % 60;
    // العربي: ٣-١٠ جمع (ساعات/دقايق)، وغير كده مفرد (ساعة/دقيقة)
    var w = function (n, one, few) { return n + ' ' + (n >= 3 && n <= 10 ? few : one); };
    if (!h) return w(mm, 'دقيقة', 'دقايق');
    return w(h, 'ساعة', 'ساعات') + (mm ? ' و' + w(mm, 'دقيقة', 'دقايق') : '');
  }
  function readingNote(at, now) {
    var m = ageMinutes(at, now);
    if (m == null || m < STALE_MIN) return null;
    return 'القراءة أقدم من ساعة (قبل ' + ageText(m) + ') — هذه الأرقام ليست لحظية، وربما تغيّرت الخدمة بعدها.';
  }

  function summary(data, now) {
    data = data || {};
    var ws = windows(data.availability);
    var worst = null;
    var order = { breach: 3, at_risk: 2, insufficient: 1, ok: 0 };
    ws.forEach(function (w) { if (!worst || (order[w.status.key] || 0) > (order[worst.status.key] || 0)) worst = w; });
    return {
      at: data.at || null,
      reading_age_min: ageMinutes(data.at, now),
      reading_note: readingNote(data.at, now),
      target_text: pctText(data.target_pct),
      windows: ws,
      worst: worst,
      incidents: incidents(data.incidents),
      open_alerts: alerts(data.open_alerts, false),
      recent_alerts: alerts(data.recent_alerts, true),
      runbook: data.runbook || null
    };
  }

  return { NA: NA, uptimeText: uptimeText, ageMinutes: ageMinutes, ageText: ageText, readingNote: readingNote, STALE_MIN: STALE_MIN, pctText: pctText, minutesText: minutesText, statusMeta: statusMeta,
    windows: windows, incidents: incidents, alerts: alerts, summary: summary, STATUS: STATUS };
});
