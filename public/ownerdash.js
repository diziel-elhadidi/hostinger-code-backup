'use strict';
/* ============================================================================
   ownerdash.js (واجهة) — غرفة المالك
   ----------------------------------------------------------------------------
   شاشة واحدة للمالك: الأرقام · الخطط · صحة النظام · طابور القرارات · التنبيهات ·
   الفريق · نبض التشغيل.
   • كل رقم جنبه مصدره مكتوب على الشاشة.
   • مفيش حساب هنا: كل الأرقام جايه من /api/owner-room (السيرفر) أو من الشيت.
   • القرارات كروت بزرار — مفيش جداول موافقات. الجداول للقراءة بس.
   • زرار ممتلئ واحد بس في الشاشة: أعلى قرار أولوية مفتوح.
   ========================================================================== */
(function () {
  if (window.pageOwnerRoom) return;

  var CSS = ''
    + '.od-wrap{display:flex;flex-direction:column;gap:14px}'
    + '.od-kpis{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:10px}'
    + '@media(max-width:1100px){.od-kpis{grid-template-columns:repeat(3,minmax(0,1fr))}}'
    + '@media(max-width:640px){.od-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}}'
    + '.od-kpi{background:var(--id-card);border:1px solid var(--id-line);border-radius:12px;padding:11px 12px}'
    + '.od-kpi .k{font-size:12px;color:var(--id-text-2)}'
    + '.od-kpi .v{font-size:22px;font-weight:700;color:var(--id-text);margin-top:4px}'
    + '.od-kpi .s{font-size:10.5px;color:var(--id-text-2);margin-top:6px;line-height:1.4}'
    + '.od-card{background:var(--id-card);border:1px solid var(--id-line);border-radius:14px;padding:12px 14px}'
    + '.od-h{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px}'
    + '.od-h b{font-size:15px;color:var(--id-text)}'
    + '.od-h .s{font-size:11px;color:var(--id-text-2)}'
    + '.od-grid2{display:grid;grid-template-columns:1fr 340px;gap:14px;align-items:start}'
    + '@media(max-width:1100px){.od-grid2{grid-template-columns:1fr}}'
    + '.od-dec{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}'
    + '@media(max-width:1100px){.od-dec{grid-template-columns:repeat(2,minmax(0,1fr))}}'
    + '@media(max-width:700px){.od-dec{grid-template-columns:1fr}}'
    + '.od-dcard{border:1px solid var(--id-line);border-radius:12px;padding:11px 12px;background:var(--id-card);display:flex;flex-direction:column;gap:7px;border-inline-start-width:4px;border-inline-start-style:solid}'
    + '.od-dcard .p{font-size:10.5px;font-weight:700;letter-spacing:.04em;color:var(--id-text-2)}'
    + '.od-dcard .t{font-size:13.5px;font-weight:700;color:var(--id-text);line-height:1.45}'
    + '.od-dcard .r{font-size:11.5px;color:var(--id-text-2);line-height:1.5}'
    + '.od-dcard .r em{font-style:normal;color:var(--id-text)}'
    + '.od-dcard .src{font-size:10.5px;color:var(--id-brand-ink)}'
    + '.od-acts{display:flex;gap:6px;flex-wrap:wrap;margin-top:2px}'
    + '.od-acts .btn{padding:5px 12px;font-size:11.5px}'
    + '.od-acts .btn.p{background:var(--id-brand);border-color:var(--id-brand);color:var(--id-on-brand)}'
    + '.od-acts .btn.po{background:transparent;border-color:var(--id-brand);color:var(--id-brand-ink)}'
    + '.od-acts .btn.dn{background:transparent;border-color:var(--id-line);color:var(--id-text-2)}'
    + '.od-row{display:flex;align-items:center;gap:8px;padding:7px 0;border-bottom:1px solid var(--id-line-2);font-size:12.5px}'
    + '.od-row:last-child{border-bottom:0}'
    + '.od-row .nm{font-weight:600;color:var(--id-text);min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
    + '.od-row .sub{color:var(--id-text-2);font-size:11px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
    + '.od-dot{width:8px;height:8px;border-radius:50%;flex:0 0 auto}'
    + '.od-ph{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px;margin-bottom:10px}'
    + '@media(max-width:820px){.od-ph{grid-template-columns:repeat(2,minmax(0,1fr))}}'
    + '.od-ph .c{border:1px solid var(--id-line);border-radius:10px;padding:8px 10px}'
    + '.od-ph .c b{display:block;font-size:16px;color:var(--id-text)}'
    + '.od-ph .c span{font-size:11px;color:var(--id-text-2)}'
    + '.od-bar{height:5px;border-radius:4px;background:var(--id-line-2);margin-top:6px;overflow:hidden}'
    + '.od-bar i{display:block;height:100%;background:var(--id-brand-2)}'
    + '.od-dh,.od-dr{display:flex;flex-wrap:wrap;gap:4px 10px;align-items:baseline;padding:6px 4px;font-size:12px}'+ '.od-dr .nm{flex:1 1 100%;min-width:0;white-space:normal;overflow-wrap:anywhere;line-height:1.6}'+ '.od-dh .nm{flex:1 1 100%}'+ '.od-dr .n{flex:0 0 auto;min-width:46px}'+ '.od-dh .n{flex:0 0 auto;min-width:46px}'+ '.od-dh{color:var(--id-text-2);font-size:11px;font-weight:600;border-bottom:1px solid var(--id-line)}'+ '.od-dr{border-bottom:1px solid var(--id-line-2);color:var(--id-text)}'+ '.od-dr:last-child{border-bottom:0}'+ '.od-dr .nm{white-space:normal;overflow-wrap:anywhere;line-height:1.55}'+ '.od-dr .n{text-align:start;font-variant-numeric:tabular-nums;white-space:nowrap}'+ '.od-dbody{max-height:340px;overflow-y:auto;overflow-x:hidden}'
    + '.od-tbl th{text-align:start;font-weight:600;color:var(--id-text-2);font-size:11px;padding:6px 8px;border-bottom:1px solid var(--id-line)}'
    + '.od-tbl td{padding:6px 8px;border-bottom:1px solid var(--id-line-2);color:var(--id-text);overflow-wrap:anywhere;word-break:normal;line-height:1.5}'+ '.od-tbl th:nth-child(n+2),.od-tbl td:nth-child(n+2){width:76px}'
    + '.od-tbl td.n{font-variant-numeric:tabular-nums;white-space:nowrap;text-align:start}'
    + '.od-tbl tr:last-child td{border-bottom:0}'
    + '.od-empty{padding:10px 0;font-size:12px;color:var(--id-text-2)}';

  function injectCss() {
    if (document.getElementById('od-css')) return;
    var st = document.createElement('style'); st.id = 'od-css'; st.textContent = CSS;
    document.head.appendChild(st);
  }

  var TONE = {
    ok: 'var(--id-good)', warn: 'var(--id-warn)', bad: 'var(--id-bad)', unknown: 'var(--id-line-strong)', info: 'var(--id-brand-2)'
  };
  var PRIO = { P0: 'var(--id-bad)', P1: 'var(--id-warn)', P2: 'var(--id-brand-2)' };

  function nf(v) { return v == null ? '—' : (typeof fmtNum === 'function' ? fmtNum(v) : String(v)); }
  // كل وقت على الشاشة بتوقيت القاهرة ومكتوب جنبه EET
  function stamp(iso) {
    if (!iso) return '';
    try {
      var d = new Date(iso);
      if (isNaN(d.getTime())) return String(iso).slice(0, 16);
      var parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(d);
      var g = {}; parts.forEach(function (x) { g[x.type] = x.value; });
      return g.year + '-' + g.month + '-' + g.day + ' ' + g.hour + ':' + g.minute + ' EET';
    } catch (e) { return String(iso).slice(0, 16); }
  }
  function when(v) { try { return v ? (typeof fmtDate === 'function' ? fmtDate(String(v).slice(0, 10)) : String(v).slice(0, 10)) : '—'; } catch (e) { return String(v || '—'); } }
  function src(s) { return h('div', { class: 's' }, tr('المصدر') + ': ' + s); }
  // كل نص جاي من السيرفر بيوصل بكود (source_code / label_code / detail_code) — بيترجم هنا
  function tt(code, vars) {
    if (!code) return '';
    var out = tr(code);
    if (vars) out = out.replace(/\{(\w+)\}/g, function (m, k) { return vars[k] == null ? '' : String(vars[k]); });
    return out;
  }
  var ALERT_TXT = {
    shortages: '{n} بلاغ عجز مستني القرار',
    incidents: '{n} نزاع/حادث مفتوح',
    invoices: '{n} فاتورة مستحقة أو متأخرة',
    late_ops: '{n} نقلة شغالة من أكتر من ٣ أيام'
  };

  function kpiCard(label, val, unit, source, sub, dir) {
    var shown = typeof val === 'number' ? nf(val) : String(val == null ? '—' : val);
    return h('div', { class: 'od-kpi' },
      h('div', { class: 'k' }, label),
      h('div', { class: 'v' }, dir === 'ltr' ? h('span', { dir: 'ltr' }, shown) : shown, unit ? ' ' + unit : ''),
      sub ? h('div', { class: 'k' }, sub) : null,
      h('div', { class: 's' }, tr('المصدر') + ': ' + tt(source)));
  }

  function kpisBlock(d) {
    if (!d || !d.available || !d.rows) return h('div', { class: 'od-card' }, h('div', { class: 'od-empty' }, (d && d.note_code) ? tt(d.note_code) : tr('الأرقام مش متاحة')));
    var r = d.rows;
    var missing = tr('غير مسجّل');
    return h('div', { class: 'od-kpis' },
      kpiCard(tr('نقلات اليوم'), r.trips_today.value, tr('نقلة'), r.trips_today.source_code,
        nf(r.trips_today.valid) + ' ' + tr('سارية') + ' · ' + nf(r.trips_today.cancelled) + ' ' + tr('ملغاة')),
      kpiCard(tr('إيراد اليوم'), r.revenue_today.value == null ? missing : r.revenue_today.value, r.revenue_today.value == null ? '' : tr('ج.م'), r.revenue_today.source_code),
      kpiCard(tr('هامش الشهر'), r.margin_month.value == null ? missing : r.margin_month.value, r.margin_month.value == null ? '' : tr('ج.م'), r.margin_month.source_code),
      // RECEIVABLES-LABELLED-OVERDUE (٣١ ديسمبر ٢٠٢٦): البطاقة كانت مسمّاة «متأخرات العملاء» والقيمة أرصدة موجبة
      // (مصدرها نفسه بيقول «مش متأخرات الفواتير»). التسمية بقت مطابقة للمحتوى — صفر تغيير في الرقم.
      kpiCard(tr('إجمالي المستحقات على العملاء'), r.dues_total.value, tr('ج.م'), r.dues_total.source_code,
        nf(r.dues_total.customers) + ' ' + tr('عملاء') + (r.dues_total.invoiced != null ? ' · ' + tr('منها مفوتر') + ' ' + nf(r.dues_total.invoiced) : '')),
      kpiCard(tr('عربيات نشطة'), nf(r.trucks.active) + ' / ' + nf(r.trucks.total), '', r.trucks.source_code,
        r.trucks.buckets_ok ? tr('كل عربية في دلو واحد') : tr('فيه عربية برّه الدلاء'), 'ltr'),
      kpiCard(tr('طلبات مفتوحة'), r.orders.open, '', r.orders.source_code,
        tr('من') + ' ' + nf(r.orders.total) + ' ' + tr('عرض')));
  }

  function plansBlock(p) {
    if (!p || !p.available) return h('div', { class: 'od-card' },
      h('div', { class: 'od-h' }, h('b', {}, tr('الخطط')), h('span', { class: 's' }, tt(p && p.source_code))),
      h('div', { class: 'od-empty' }, (p && p.note_code) ? tt(p.note_code) : tr('مفيش بيانات خطط')));
    var t = p.totals || {};
    var phaseCols = h('div', { class: 'od-ph' }, (p.phases || []).map(function (x) {
      return h('div', { class: 'c' },
        h('b', {}, nf(x.total)),
        h('span', {}, tr(x.en)),
        h('div', { class: 'od-bar' }, h('i', { style: 'width:' + Math.max(0, Math.min(100, x.pct || 0)) + '%' })),
        h('span', {}, (x.pct || 0) + '% ' + tr('مقفول') + (x.built ? ' · ' + x.built + ' ' + tr('مبني مستني إثبات') : '')));
    }));
    var rows = (p.doors || []).map(function (d) {
      return h('div', { class: 'od-dr' },
        h('div', { class: 'nm' }, d.ar),
        h('div', { class: 'n' }, nf(d.total)),
        h('div', { class: 'n' }, nf(d.closed)),
        h('div', { class: 'n' }, nf(d.built || 0)),
        h('div', { class: 'n' }, (d.pct || 0) + '%'));
    });
    return h('div', { class: 'od-card' },
      h('div', { class: 'od-h' },
        h('b', {}, tr('الخطط') + ' · ' + nf(t.items) + ' ' + tr('بند') + ' · ' + (p.doors || []).length + ' ' + tr('باب')),
        h('span', { class: 's' }, tr('مقفول') + ' ' + nf(t.closed) + ' · ' + tr('مبني مستني إثبات') + ' ' + nf(t.built) + ' · ' + tr('موانع') + ' ' + (t.blocker_unknown === t.items ? tr('غير محدد') : nf(t.blockers)))),
      phaseCols,
      h('div', { class: 'od-empty' }, tt(p.note_code)),
      h('div', { class: 'od-dh' }, h('div', { class: 'nm' }, tr('الباب')), h('div', { class: 'n' }, tr('بنود')), h('div', { class: 'n' }, tr('مقفول')), h('div', { class: 'n' }, tr('مبني مستني إثبات')), h('div', { class: 'n' }, tr('النسبة'))),
      h('div', { class: 'od-dbody' }, rows),
      src(tt(p.source_code)));
  }

  function healthBlock(hh) {
    var rows = (hh && hh.rows) || [];
    return h('div', { class: 'od-card' },
      h('div', { class: 'od-h' }, h('b', {}, tr('صحة النظام')), h('span', { class: 's' }, (hh && hh.source) || '')),
      h('div', {}, rows.map(function (r) {
        return h('div', { class: 'od-row' },
          h('span', { class: 'od-dot', style: 'background:' + (TONE[r.state] || TONE.unknown) }),
          h('div', { style: 'flex:1;min-width:0' },
            h('div', { class: 'nm' }, r.label || (r.label_at ? h('span', { dir: 'ltr' }, stamp(r.label_at)) : tt(r.label_code))),
            h('div', { class: 'sub' }, [r.detail || (r.detail_at ? stamp(r.detail_at) : tt(r.detail_code, r.vars)), tr('المصدر') + ': ' + tt(r.source_code)].filter(Boolean).join(' · '))));
      })));
  }

  function decisionsBlock(d, topId, busy) {
    if (!d || !d.available) return h('div', { class: 'od-card' },
      h('div', { class: 'od-h' }, h('b', {}, tr('طابور القرارات')), h('span', { class: 's' }, tt(d && d.source_code))),
      h('div', { class: 'od-empty' }, (d && d.note_code) ? tt(d.note_code) : tr('مفيش قرارات')));
    var rows = (d.rows || []).filter(function (r) { return r.state === 'open'; });
    if (!rows.length) return h('div', { class: 'od-card' },
      h('div', { class: 'od-h' }, h('b', {}, tr('طابور القرارات')), h('span', { class: 's' }, tt(d.source_code))),
      h('div', { class: 'od-empty' }, tr('مفيش قرارات مفتوحة')));
    return h('div', { class: 'od-card' },
      h('div', { class: 'od-h' }, h('b', {}, tr('طابور القرارات') + ' · ' + rows.length), h('span', { class: 's' }, tt(d.source_code))),
      h('div', { class: 'od-dec' }, rows.map(function (r, idx) {
        var filled = r.id === topId;
        return h('div', { class: 'od-dcard', style: 'border-inline-start-color:' + (PRIO[r.prio] || PRIO.P2) },
          h('div', { class: 'p' }, String(idx + 1) + ' · ' + r.prio + ' · ' + (r.state === 'open' ? tr('مستني') : tr('اتصرف'))),
          h('div', { class: 't' }, tr(r.ar)),
          r.blocked_ar ? h('div', { class: 'r' }, h('em', {}, tr('اللي بيوقفه') + ': '), r.blocked_ar) : null,
          r.impact_ar ? h('div', { class: 'r' }, h('em', {}, tr('أثره') + ': '), r.impact_ar) : null,
          h('div', { class: 'src' }, tr('المصدر') + ': ' + (r.src_ar || tt(d.source_code))),
          h('div', { class: 'od-acts' },
            h('button', { class: 'btn ' + (filled ? 'p' : 'po'), type: 'button', disabled: busy ? true : null, onclick: function () { act('decision', r.id, 'approve'); } }, tr('موافق')),
            h('button', { class: 'btn dn', type: 'button', disabled: busy ? true : null, onclick: function () { act('decision', r.id, 'skip'); } }, tr('اتخطّاه')),
            h('button', { class: 'btn dn', type: 'button', disabled: busy ? true : null, onclick: function () { act('decision', r.id, 'stop'); } }, tr('وقّفه'))));
      })));
  }

  function alertsBlock(a) {
    var rows = (a && a.rows) || [];
    return h('div', { class: 'od-card' },
      h('div', { class: 'od-h' }, h('b', {}, tr('تنبيهات')), h('span', { class: 's' }, (a && a.source) || '')),
      rows.length ? h('div', {}, rows.map(function (r) {
        return h('div', { class: 'od-row' },
          h('span', { class: 'od-dot', style: 'background:' + (TONE[r.tone] || TONE.warn) }),
          h('div', { style: 'flex:1;min-width:0' }, h('div', { class: 'nm' }, tt(ALERT_TXT[r.kind] || r.ar, { n: nf(r.n) })), h('div', { class: 'sub' }, tr('المصدر') + ': ' + tt(r.source_code))));
      })) : h('div', { class: 'od-empty' }, tr('مفيش تنبيهات')));
  }

  function teamBlock(t, busy) {
    if (!t || !t.available) return h('div', { class: 'od-card' }, h('div', { class: 'od-empty' }, tr('الفريق مش متاح')));
    return h('div', { class: 'od-card' },
      h('div', { class: 'od-h' },
        h('b', {}, tr('الفريق') + ' · ' + t.agents + ' ' + tr('وكيل') + ' · ' + t.humans + ' ' + tr('بشري')),
        h('span', { class: 's' }, tt(t.source_code))),
      h('div', { style: 'max-height:360px;overflow:auto' }, (t.rows || []).map(function (r) {
        return h('div', { class: 'od-row' },
          h('span', { class: 'od-dot', style: 'background:' + (/موقوف/.test(r.state) ? TONE.bad : /واقف/.test(r.state) ? TONE.warn : TONE.ok) }),
          h('div', { style: 'flex:1;min-width:0' },
            h('div', { class: 'nm' }, r.name + (r.kind === 'human' ? ' · ' + tr('بشري') : '')),
            h('div', { class: 'sub' }, [r.state, r.role, r.current, r.waiting ? tr('مستني') + ': ' + r.waiting : ''].filter(Boolean).join(' · '))),
          h('div', { class: 'od-acts' },
            h('button', { class: 'btn po', type: 'button', disabled: busy ? true : null, onclick: function () { act('team', r.key, 'approve'); } }, tr('موافق')),
            h('button', { class: 'btn dn', type: 'button', disabled: busy ? true : null, onclick: function () { act('team', r.key, 'skip'); } }, tr('اتخطّاه')),
            h('button', { class: 'btn dn', type: 'button', disabled: busy ? true : null, onclick: function () { act('team', r.key, 'stop'); } }, tr('وقّفه')),
            h('button', { class: 'btn dn', type: 'button', disabled: busy ? true : null, onclick: function () { act('team', r.key, /موقوف/.test(r.state) ? 'on' : 'off'); } }, /موقوف/.test(r.state) ? tr('شغّله') : tr('اقفله'))));
      })));
  }

  function pulseBlock(p) {
    var rows = (p && p.rows) || [];
    return h('div', { class: 'od-card' },
      h('div', { class: 'od-h' }, h('b', {}, tr('نبض التشغيل')), h('span', { class: 's' }, tt(p && p.source_code))),
      rows.length ? h('div', {}, rows.map(function (r) {
        return h('div', { class: 'od-row' },
          h('div', { style: 'flex:1;min-width:0' },
            h('div', { class: 'nm', dir: 'ltr' }, r.code + ' · ' + r.state),
            h('div', { class: 'sub' }, [r.truck, r.driver].filter(Boolean).join(' · '))),
          h('div', { class: 'sub' }, when(r.at)));
      })) : h('div', { class: 'od-empty' }, tr('مفيش نقلات')));
  }

  var BUSY = false;
  var RERENDER = null;

  async function act(kind, target, action) {
    if (BUSY) return;
    BUSY = true;
    try {
      await api('owner-room/' + kind + '/' + encodeURIComponent(target) + '/action', { method: 'POST', body: { action: action } });
      if (typeof toast === 'function') toast(tr('تم') + ': ' + tr(action === 'approve' ? 'موافق' : action === 'skip' ? 'اتخطّاه' : action === 'stop' ? 'وقّفه' : action === 'on' ? 'شغّله' : 'اقفله'));
    } catch (e) {
      if (typeof fail === 'function') fail(e);
    } finally {
      BUSY = false;
      if (RERENDER) RERENDER();
    }
  }

  async function pageOwnerRoom(main) {
    injectCss();
    main.replaceChildren(h('div', { class: 'od-wrap' }, h('p', { class: 'muted' }, tr('جاري التحميل…'))));
    async function draw() {
      var d = await api('owner-room');
      var openDec = ((d.decisions && d.decisions.rows) || []).filter(function (r) { return r.state === 'open'; });
      var topId = openDec.length ? openDec[0].id : null;
      main.replaceChildren(h('div', { class: 'od-wrap' },
        h('div', { class: 'od-h' }, h('b', { style: 'font-size:17px' }, tr('غرفة المالك')), h('span', { class: 's' }, tr('كل رقم جنبه مصدره') + ' · ', h('span', { dir: 'ltr' }, stamp(d.at)))),
        kpisBlock(d.kpis),
        h('div', { class: 'od-grid2' }, h('div', {}, plansBlock(d.plans)), h('div', {}, healthBlock(d.health), alertsBlock(d.alerts))),
        decisionsBlock(d.decisions, topId, BUSY),
        h('div', { class: 'od-grid2' }, teamBlock(d.team, BUSY), pulseBlock(d.pulse))));
    }
    RERENDER = draw;
    await draw();
  }

  window.pageOwnerRoom = pageOwnerRoom;
})();
