/* صفحة مناقصات المورد — EX-115
   المسارات: GET /api/portal/vendor/tenders · GET /api/portal/vendor/tenders/<code> ·
             POST /api/portal/vendor/tenders/<code>/bids · POST …/bids/<id>/withdraw ·
             GET /api/portal/vendor/tenders/<code>/trips · GET /api/portal/vendor/tenders/my-bids
   قاعدة: الردود دي فيها سعر المورد نفسه بس — مفيش سعر عميل ولا تكلفة ولا هامش ولا عمولة ولا سعر منافس. */
(function () {
  'use strict';
  var LANG = (function () {
    try { var q = (location.search.match(/[?&]lang=(ar|en)/) || [])[1]; if (q) return q; } catch (e) { }
    try { return localStorage.getItem('dz_vendor_lang') || 'ar'; } catch (e) { return 'ar'; }
  })();
  function t(ar) {
    if (LANG !== 'en') return ar;
    try { var m = window.I18N_EN || {}; return m[ar] || ar; } catch (e) { return ar; }
  }
  var app = document.getElementById('app'), msg = document.getElementById('msg');
  function say(s, kind) { msg.textContent = s || ''; msg.className = 'vmsg' + (kind ? ' ' + kind : ''); }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function nf(n) { return n == null || n === '' ? '—' : Number(n).toLocaleString('en-US'); }
  // نص بيانات: في الإنجليزي بناخد النسخة الإنجليزية لو موجودة، وإلا بنترجم القيمة من القاموس، وإلا العربي
  function pick(ar, en) { return LANG === 'en' ? (en || t(ar)) : (ar || en || ''); }
  // تاريخ: الحقل نص بصيغة يوم/شهر/سنة (مصر) — مش تقويم المتصفح اللي بيظهر شهر/يوم/سنة
  function toISO(v) {
    var s = String(v || '').trim();
    if (!s) return null;
    var m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/);
    if (m) return m[3] + '-' + String(m[2]).padStart(2, '0') + '-' + String(m[1]).padStart(2, '0');
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    return 'BAD';
  }
  function call(method, url, body) {
    var opt = { method: method, headers: { 'Content-Type': 'application/json', 'x-requested-with': 'app' }, credentials: 'same-origin' };
    if (body) opt.body = JSON.stringify(body);
    return fetch(url, opt).then(function (r) {
      return r.text().then(function (x) {
        var j = {}; try { j = JSON.parse(x || '{}'); } catch (e) { }
        if (!r.ok) throw new Error((j && (j.error || j.message)) || ('HTTP ' + r.status));
        return j;
      });
    });
  }

  function applyLang() {
    document.documentElement.lang = LANG;
    document.documentElement.dir = LANG === 'en' ? 'ltr' : 'rtl';
    document.getElementById('ttl').textContent = t('المناقصات');
    document.getElementById('sub').textContent = t('شوف المتاح، قدّم سعرك، وتابع رحلاتك اللي رسيت عليك.');
    document.getElementById('reload').textContent = t('تحديث');
    document.getElementById('lang').textContent = LANG === 'en' ? 'ع' : 'EN';
  }

  var STATE = { available: null, bids: [], trips: {} };

  function laneTable(tender) {
    var tb = el('table', 'vtable');
    var head = el('tr');
    ['المسار', 'من', 'إلى', 'نوع العربية', 'البضاعة', 'طن', 'نقلات', 'الحالة'].forEach(function (x) { head.appendChild(el('th', null, t(x))); });
    tb.appendChild(el('thead')).appendChild(head);
    var body = el('tbody');
    (tender.lanes || []).forEach(function (l) {
      var tr = el('tr');
      tr.appendChild(el('td', null, '#' + (l.seq == null ? '' : l.seq)));
      tr.appendChild(el('td', null, pick(l.from, l.from_en) || '—'));
      tr.appendChild(el('td', null, pick(l.to, l.to_en) || '—'));
      tr.appendChild(el('td', null, pick(l.truck_type, l.truck_type_en) || '—'));
      tr.appendChild(el('td', null, pick(l.cargo, l.cargo_en) || '—'));
      tr.appendChild(el('td', null, nf(l.tons)));
      tr.appendChild(el('td', null, nf(l.trips)));
      tr.appendChild(el('td', null, t(l.awarded ? 'مرساة' : 'متاحة')));
      body.appendChild(tr);
    });
    tb.appendChild(body);
    return tb;
  }

  function bidForm(tender) {
    var wrap = el('div', 'vrow');
    var sel = document.createElement('select');
    sel.appendChild(new Option(t('المناقصة كلها'), ''));
    (tender.lanes || []).forEach(function (l) {
      sel.appendChild(new Option('#' + (l.seq || '') + ' ' + (l.from || '') + ' ← ' + (l.to || ''), String(l.id)));
    });
    var price = document.createElement('input'); price.type = 'number'; price.placeholder = t('سعرك') + ' *'; price.min = '1';
    var trucks = document.createElement('input'); trucks.type = 'number'; trucks.placeholder = t('عدد العربيات'); trucks.style.minWidth = '150px';
    var from = document.createElement('input'); from.type = 'text'; from.placeholder = 'dd/mm/yyyy'; from.maxLength = 10; from.dir = 'ltr';
    var note = document.createElement('input'); note.type = 'text'; note.placeholder = t('ملاحظة');
    var btn = el('button', 'vbtn primary', t('قدّم السعر'));
    btn.onclick = function () {
      var iso = toISO(from.value);
      if (iso === 'BAD') { say(t('اكتب التاريخ بصيغة يوم/شهر/سنة'), 'bad'); return; }
      var body = { item: sel.value || null, price: price.value, trucks: trucks.value || null, available_from: iso, note: note.value || null };
      if (!(Number(body.price) > 0)) { say(t('اكتب سعر أكبر من صفر'), 'bad'); return; }
      btn.disabled = true;
      call('POST', '/api/portal/vendor/tenders/' + encodeURIComponent(tender.code) + '/bids', body)
        .then(function () { say(t('اتسجل تقديمك'), 'ok'); load(); })
        .catch(function (e) { say(e.message, 'bad'); btn.disabled = false; });
    };
    wrap.appendChild(sel); wrap.appendChild(price); wrap.appendChild(trucks);
    wrap.appendChild(el('span', 'vmeta', t('متاح من'))); wrap.appendChild(from);
    wrap.appendChild(note); wrap.appendChild(btn);
    return wrap;
  }

  function tenderCard(tender) {
    var card = el('section', 'vcard');
    var head = el('div', 'vrow');
    head.appendChild(el('b', null, tender.code + ' · ' + (pick(tender.title, tender.title_en) || '')));
    head.appendChild(el('span', 'vmeta', t('الجهة') + ': ' + (pick(tender.issuer, tender.issuer_en) || '—')));
    head.appendChild(el('span', 'vmeta', t('آخر ميعاد') + ': ' + (tender.deadline || '—') +
      (tender.days_left == null ? '' : ' (' + (tender.days_left >= 0 ? t('فاضل') + ' ' + tender.days_left : t('متأخر') + ' ' + Math.abs(tender.days_left)) + ' ' + t('يوم') + ')')));
    if (tender.my_bids && tender.my_bids.length) head.appendChild(el('span', 'vstate ok', t('عندك') + ' ' + tender.my_bids.length + ' ' + t('تقديم')));
    card.appendChild(head);
    var scope = pick(tender.scope_desc, tender.scope_desc_en);
    if (scope) card.appendChild(el('p', 'vmeta', scope));
    card.appendChild(laneTable(tender));
    if (tender.open_for_bids && tender.bids_open) card.appendChild(bidForm(tender));
    else card.appendChild(el('p', 'vmeta', t('التقديم على المناقصة دي مقفول')));
    return card;
  }

  function bidsSection(rows) {
    var sec = el('section', 'vcard');
    sec.appendChild(el('h2', null, t('تقديماتي')));
    if (!rows.length) { sec.appendChild(el('p', 'vempty', t('مفيش تقديمات لسه.'))); return sec; }
    var tb = el('table', 'vtable'), head = el('tr');
    ['المناقصة', 'المسار', 'سعري', 'الحالة', 'جولة', 'التاريخ', ''].forEach(function (x) { head.appendChild(el('th', null, t(x))); });
    tb.appendChild(el('thead')).appendChild(head);
    var body = el('tbody');
    rows.forEach(function (b) {
      var tr = el('tr');
      tr.appendChild(el('td', null, b.tender + ' · ' + (pick(b.title, b.title_en) || '')));
      tr.appendChild(el('td', null, b.lane ? ('#' + (b.lane.seq || '') + ' ' + (pick(b.lane.from, b.lane.from_en) || '') + ' ← ' + (pick(b.lane.to, b.lane.to_en) || '')) : t('المناقصة كلها')));
      tr.appendChild(el('td', null, nf(b.price)));
      tr.appendChild(el('td', null, t(b.status)));
      tr.appendChild(el('td', null, String(b.round || 1)));
      tr.appendChild(el('td', null, String(b.at || '').slice(0, 10)));
      var td = el('td');
      if (b.status === 'مقدّم') {
        var w = el('button', 'vbtn', t('اسحب'));
        w.onclick = function () {
          if (!confirm(t('تسحب التقديم؟'))) return;
          call('POST', '/api/portal/vendor/tenders/' + encodeURIComponent(b.tender) + '/bids/' + b.id + '/withdraw')
            .then(function () { say(t('اتسحب التقديم'), 'ok'); load(); })
            .catch(function (e) { say(e.message, 'bad'); });
        };
        td.appendChild(w);
      }
      tr.appendChild(td);
      body.appendChild(tr);
    });
    tb.appendChild(body);
    sec.appendChild(tb);
    return sec;
  }

  function tripsSection() {
    var codes = Object.keys(STATE.trips || {});
    if (!codes.length) return null;
    var sec = el('section', 'vcard');
    sec.appendChild(el('h2', null, t('رحلاتي على المناقصات')));
    codes.forEach(function (code) {
      var d = STATE.trips[code] || {};
      if (!(d.trips || []).length) return;
      sec.appendChild(el('h3', null, code + (d.contract ? ' · ' + t('عقد') + ' ' + d.contract : '')));
      var tb = el('table', 'vtable'), head = el('tr');
      ['الطلب', 'التاريخ', 'من', 'إلى', 'حالة الطلب', 'حالة الرحلة', 'سعري'].forEach(function (x) { head.appendChild(el('th', null, t(x))); });
      tb.appendChild(el('thead')).appendChild(head);
      var body = el('tbody');
      d.trips.forEach(function (x) {
        var tr = el('tr');
        tr.appendChild(el('td', null, x.offer || '—'));
        tr.appendChild(el('td', null, x.date || '—'));
        tr.appendChild(el('td', null, pick(x.from, x.from_en) || '—'));
        tr.appendChild(el('td', null, pick(x.to, x.to_en) || '—'));
        tr.appendChild(el('td', null, t(x.status || '—')));
        tr.appendChild(el('td', null, x.operation ? t(x.operation.status || '—') : t('لسه ما اتعينتش')));
        tr.appendChild(el('td', null, nf(x.my_price)));
        body.appendChild(tr);
      });
      tb.appendChild(body);
      sec.appendChild(tb);
    });
    return sec;
  }

  function load() {
    app.textContent = '';
    app.appendChild(el('p', 'vempty', t('بيتحمّل…')));
    call('GET', '/api/portal/vendor/tenders').then(function (d) {
      STATE.available = d;
      return call('GET', '/api/portal/vendor/tenders/my-bids').then(function (m) { STATE.bids = (m && m.bids) || []; });
    }).then(function () {
      var avail = STATE.available || {};
      app.textContent = '';
      if (!avail.bids_open) app.appendChild(el('p', 'vempty', t(avail.note || 'التقديم على المناقصات مقفول حاليًا')));
      var open = (avail.items || []);
      var sec = el('section', 'vcard');
      sec.appendChild(el('h2', null, t('المناقصات المتاحة') + ' (' + open.length + ')'));
      if (!open.length) sec.appendChild(el('p', 'vempty', t('مفيش مناقصات متاحة ليك دلوقتي.')));
      app.appendChild(sec);
      open.forEach(function (x) { app.appendChild(tenderCard(x)); });
      app.appendChild(bidsSection(STATE.bids || []));
      // رحلات المناقصات اللي رسيت على المورد
      var awarded = (STATE.bids || []).filter(function (b) { return b.status === 'مقبول'; }).map(function (b) { return b.tender; });
      var uniq = awarded.filter(function (v, i, a) { return a.indexOf(v) === i; });
      var chain = Promise.resolve();
      uniq.forEach(function (code) {
        chain = chain.then(function () {
          return call('GET', '/api/portal/vendor/tenders/' + encodeURIComponent(code) + '/trips').then(function (d) { STATE.trips[code] = d; }).catch(function () { });
        });
      });
      return chain.then(function () {
        var ts = tripsSection();
        if (ts) app.appendChild(ts);
      });
    }).catch(function (e) { app.textContent = ''; app.appendChild(el('p', 'vempty', e.message)); });
  }

  document.getElementById('lang').onclick = function () { LANG = LANG === 'en' ? 'ar' : 'en'; try { localStorage.setItem('dz_vendor_lang', LANG); } catch (e) { } applyLang(); load(); };
  document.getElementById('reload').onclick = load;
  applyLang();
  load();
})();
