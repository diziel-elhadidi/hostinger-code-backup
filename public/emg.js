(function () {
  var $ = function (s) { return document.querySelector(s); };
  var state = { partners: [], truck: '', user: null };
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function api(path, opts) {
    opts = opts || {};
    var h = { 'x-requested-with': 'app' };
    if (opts.body) h['content-type'] = 'application/json';
    return fetch('/api/' + path, { method: opts.method || 'GET', headers: h, credentials: 'same-origin', body: opts.body ? JSON.stringify(opts.body) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || ('خطأ ' + r.status)); return j; }); });
  }
  function msg(el, text, ok) { var n = $(el); n.textContent = text || ''; n.className = 'msg ' + (text ? (ok ? 'ok' : 'bad') : ''); }
  function table(cols, rows, empty) {
    if (!rows || !rows.length) return '<table><tr class="empty"><td>' + esc(empty || 'مفيش بيانات') + '</td></tr></table>';
    return '<table><thead><tr>' + cols.map(function (c) { return '<th>' + esc(c) + '</th>'; }).join('') + '</tr></thead><tbody>'
      + rows.map(function (r) { return '<tr>' + cols.map(function (c) { return '<td>' + (r[c] == null ? '' : r[c]) + '</td>'; }).join('') + '</tr>'; }).join('')
      + '</tbody></table>';
  }
  function tabs() {
    document.querySelectorAll('nav.tabs button').forEach(function (b) {
      b.addEventListener('click', function () {
        document.querySelectorAll('nav.tabs button').forEach(function (x) { x.classList.remove('on'); });
        document.querySelectorAll('main section').forEach(function (x) { x.classList.remove('on'); });
        b.classList.add('on'); $('#tab-' + b.getAttribute('data-tab')).classList.add('on');
      });
    });
  }

  // ---------- تجهيزات ----------
  function loadPartners() {
    return api('emg/partners').then(function (j) {
      state.partners = j.partners || [];
      var kinds = ['ورشة', 'ونش', 'مندوب معاينة تأمين'];
      $('#prep-tables').innerHTML = kinds.map(function (k) {
        var rows = state.partners.filter(function (p) { return p.kind === k; }).map(function (p) {
          return {
            'الاسم': '<b>' + esc(p.name) + '</b>' + (p.status !== 'نشط' ? ' <span class="pill bad">موقوف</span>' : ''),
            'التليفون': esc(p.phone) + (p.phone2 ? ' / ' + esc(p.phone2) : ''),
            'المنطقة': esc(p.area || p.coverage || '—'),
            'الأسعار': [p.rate_call != null ? 'استدعاء ' + p.rate_call : '', p.rate_km != null ? 'كم ' + p.rate_km : '', p.rate_hour != null ? 'ساعة ' + p.rate_hour : ''].filter(Boolean).join(' · ') || '—',
            'العقد': p.contract_no ? esc(p.contract_no) + (p.contract_date ? ' — ' + esc(p.contract_date) : '') : '<span class="pill warn">من غير عقد</span>',
            'إجراء': (p.kind !== 'مندوب معاينة تأمين' ? '<a class="btn ghost sm" style="text-decoration:none;padding:4px 8px" href="/api/emg/contract/' + encodeURIComponent(p.code) + '/print.html" target="_blank">عقد للطباعة</a> ' : '')
              + '<button class="btn ghost sm" data-edit="' + esc(p.code) + '">تعديل</button> '
              + '<button class="btn danger sm" data-toggle="' + esc(p.code) + '">' + (p.status === 'نشط' ? 'إيقاف' : 'تفعيل') + '</button>'
          };
        });
        return '<h3>' + k + ' (' + rows.length + ')</h3>' + table(['الاسم', 'التليفون', 'المنطقة', 'الأسعار', 'العقد', 'إجراء'], rows, 'مفيش ' + k + ' مسجل — ده تجهيز ناقص قبل أي حادث');
      }).join('');
      document.querySelectorAll('[data-edit]').forEach(function (b) {
        b.addEventListener('click', function () { fillForm(b.getAttribute('data-edit')); });
      });
      document.querySelectorAll('[data-toggle]').forEach(function (b) {
        b.addEventListener('click', function () {
          var code = b.getAttribute('data-toggle');
          var p = state.partners.filter(function (x) { return x.code === code; })[0];
          api('emg/partners/' + encodeURIComponent(code) + '/status', { method: 'POST', body: { status: p && p.status === 'نشط' ? 'موقوف' : 'نشط' } })
            .then(function () { loadPartners(); }).catch(function (e) { msg('#p-msg', e.message); });
        });
      });
    }).catch(function (e) { msg('#p-msg', e.message); });
  }
  function fillForm(code) {
    var p = state.partners.filter(function (x) { return x.code === code; })[0]; if (!p) return;
    $('#p-kind').value = p.kind; $('#p-name').value = p.name; $('#p-phone').value = p.phone || ''; $('#p-phone2').value = p.phone2 || '';
    $('#p-area').value = p.area || ''; $('#p-coverage').value = p.coverage || ''; $('#p-contact').value = p.contact_name || '';
    $('#p-contract-no').value = p.contract_no || ''; $('#p-contract-date').value = p.contract_date || '';
    $('#p-rate-call').value = p.rate_call == null ? '' : p.rate_call; $('#p-rate-km').value = p.rate_km == null ? '' : p.rate_km;
    $('#p-rate-hour').value = p.rate_hour == null ? '' : p.rate_hour; $('#p-payment').value = p.payment_terms || ''; $('#p-terms').value = p.contract_terms || '';
    $('#p-save').setAttribute('data-code', code);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function savePartner() {
    var body = {
      code: $('#p-save').getAttribute('data-code') || undefined,
      kind: $('#p-kind').value, name: $('#p-name').value, phone: $('#p-phone').value, phone2: $('#p-phone2').value,
      area: $('#p-area').value, coverage: $('#p-coverage').value, contact_name: $('#p-contact').value,
      contract_no: $('#p-contract-no').value, contract_date: $('#p-contract-date').value,
      rate_call: $('#p-rate-call').value === '' ? null : +$('#p-rate-call').value,
      rate_km: $('#p-rate-km').value === '' ? null : +$('#p-rate-km').value,
      rate_hour: $('#p-rate-hour').value === '' ? null : +$('#p-rate-hour').value,
      payment_terms: $('#p-payment').value, contract_terms: $('#p-terms').value
    };
    api('emg/partners', { method: 'POST', body: body }).then(function () {
      msg('#p-msg', 'اتحفظ', true); $('#p-save').removeAttribute('data-code'); loadPartners(); refreshChips();
    }).catch(function (e) { msg('#p-msg', e.message); });
  }

  // ---------- بدائل ----------
  function loadAlternatives() {
    var q = 'emg/alternatives?truck=' + encodeURIComponent($('#a-truck').value.trim()) + '&op=' + encodeURIComponent($('#a-op').value.trim()) + '&area=' + encodeURIComponent($('#a-area').value.trim());
    api(q).then(function (j) {
      msg('#a-msg', 'البدائل: ' + (j.trucks || []).length + ' شاحنة، ' + (j.drivers || []).length + ' سواق', true);
      $('#a-trucks').innerHTML = table(['الكود', 'اللوحة', 'النوع', 'طن', 'المنطقة'], (j.trucks || []).map(function (t) {
        return { 'الكود': esc(t.code), 'اللوحة': esc(t.plate), 'النوع': esc(t.type + (t.body_type ? ' — ' + t.body_type : '')), 'طن': t.tons == null ? '' : t.tons, 'المنطقة': esc(t.area || '—') };
      }), 'مفيش شاحنة متاحة بنفس المواصفات');
      $('#a-drivers').innerHTML = table(['الكود', 'الاسم', 'التليفون', 'رخصة'], (j.drivers || []).map(function (d) {
        return { 'الكود': esc(d.code), 'الاسم': esc(d.name), 'التليفون': esc(d.phone || '—'), 'رخصة': esc(d.license_exp || '—') };
      }), 'مفيش سواق بديل متاح');
      var pr = function (list) {
        return table(['الاسم', 'التليفون', 'المنطقة'], (list || []).map(function (p) { return { 'الاسم': esc(p.name), 'التليفون': '<a href="tel:' + esc(p.phone) + '">' + esc(p.phone) + '</a>', 'المنطقة': esc(p.area || p.coverage || '—') }; }), 'مفيش مسجل');
      };
      $('#a-partners').innerHTML = pr([].concat(j.tows || [], j.workshops || []));
      $('#a-surv').innerHTML = pr(j.surveyors || []);
    }).catch(function (e) { msg('#a-msg', e.message); });
  }
  function loadReservations() {
    api('emg/reservations?status=held').then(function (j) {
      $('#r-list').innerHTML = table(['الحجز', 'العربية', 'النقلة', 'من', 'بواسطة', 'إجراء'], (j.reservations || []).map(function (r) {
        return { 'الحجز': esc(r.code), 'العربية': esc(r.truck), 'النقلة': esc(r.operation || '—'), 'من': esc(String(r.created_at || '').slice(0, 16).replace('T', ' ')), 'بواسطة': esc(r.created_by || ''),
          'إجراء': '<button class="btn danger sm" data-release="' + esc(r.code) + '">فك الحجز</button>' };
      }), 'مفيش حجوزات قائمة');
      document.querySelectorAll('[data-release]').forEach(function (b) {
        b.addEventListener('click', function () {
          api('emg/reservations/' + encodeURIComponent(b.getAttribute('data-release')) + '/release', { method: 'POST', body: {} })
            .then(function () { loadReservations(); }).catch(function (e) { msg('#r-msg', e.message); });
        });
      });
    }).catch(function (e) { msg('#r-msg', e.message); });
  }
  function saveReservation() {
    api('emg/reserve', { method: 'POST', body: { truck: $('#r-truck').value.trim(), operation: $('#r-op').value.trim(), from_at: $('#r-from').value, to_at: $('#r-to').value, note: $('#r-note').value } })
      .then(function (j) { msg('#r-msg', j.already ? 'العربية محجوزة بالفعل على نفس النقلة' : 'اتحجزت — حالة العربية بقت «محجوز»', true); loadReservations(); })
      .catch(function (e) { msg('#r-msg', e.message); });
  }

  // ---------- أرقام وشنطة ----------
  function loadNumbers() {
    api('emg/numbers').then(function (j) {
      $('#n-list').innerHTML = table(['الاسم', 'الرقم', 'النوع'], (j.numbers || []).map(function (n) {
        return { 'الاسم': esc(n.label), 'الرقم': '<a href="tel:' + esc(n.number) + '">' + esc(n.number) + '</a>', 'النوع': esc(n.kind || '—') };
      }), 'مفيش أرقام');
      if ((j.missing || []).length) $('#n-list').innerHTML += '<p class="help">ناقص: ' + j.missing.map(function (m) { return esc(m.label); }).join('، ') + '</p>';
    }).catch(function (e) { msg('#n-msg', e.message); });
  }
  function saveNumber() {
    api('emg/numbers', { method: 'POST', body: { label: $('#n-label').value, number: $('#n-number').value, kind: $('#n-kind').value } })
      .then(function () { msg('#n-msg', 'اتحفظ', true); loadNumbers(); refreshChips(); }).catch(function (e) { msg('#n-msg', e.message); });
  }
  function loadKit() {
    var t = $('#k-truck').value.trim(); state.truck = t;
    api('emg/kit?truck=' + encodeURIComponent(t)).then(function (j) {
      $('#k-list').innerHTML = table(['البند', 'المطلوب', 'الحالة', 'آخر فحص'], (j.items || []).map(function (it) {
        var st = it.ok === null ? '<span class="pill">مش متفحص</span>' : it.ok ? '<span class="pill ok">موجود</span>' : '<span class="pill bad">ناقص</span>';
        return { 'البند': esc(it.name), 'المطلوب': it.qty, 'الحالة': '<label style="margin:0"><input type="checkbox" data-kit="' + esc(it.code) + '" ' + (it.ok === false ? '' : 'checked') + ' style="width:auto"> ' + st + '</label>', 'آخر فحص': esc(it.checked_at ? String(it.checked_at).slice(0, 16).replace('T', ' ') : '—') };
      }), 'مفيش بنود');
    }).catch(function (e) { msg('#k-msg', e.message); });
  }
  function saveKit() {
    if (!state.truck) { msg('#k-msg', 'اكتب كود العربية الأول'); return; }
    var items = [];
    document.querySelectorAll('[data-kit]').forEach(function (c) { items.push({ code: c.getAttribute('data-kit'), ok: c.checked }); });
    api('emg/kit/check', { method: 'POST', body: { truck: state.truck, items: items } })
      .then(function (j) { msg('#k-msg', j.ok ? 'الشنطة كاملة' : ('ناقص: ' + (j.missing || []).join('، ')), j.ok); loadKit(); })
      .catch(function (e) { msg('#k-msg', e.message); });
  }

  // ---------- محاضر ----------
  function loadSheets() {
    api('emg/incidents').then(function (j) {
      $('#s-list').innerHTML = table(['السجل', 'النوع', 'العنوان', 'النقلة', 'المطالبة', 'محضر'], (j.incidents || []).map(function (i) {
        return { 'السجل': esc(i.code), 'النوع': esc(i.type), 'العنوان': esc(i.title), 'النقلة': esc(i.operation || '—'), 'المطالبة': i.claim || '',
          'محضر': '<a class="btn ghost sm" style="text-decoration:none;padding:4px 8px" href="/api/emg/sheet/' + encodeURIComponent(i.code) + '" target="_blank">اطبع</a>' };
      }), 'مفيش سجلات مفتوحة');
    }).catch(function () { });
  }
  function openSheet() {
    var c = $('#s-code').value.trim(); if (!c) { msg('#s-msg', 'اكتب رقم السجل'); return; }
    window.open('/api/emg/sheet/' + encodeURIComponent(c), '_blank');
  }

  function refreshChips() {
    api('emg').then(function (j) {
      var chips = [];
      var missN = (j.missing_numbers || []).length;
      chips.push('<span class="chip ' + (missN ? 'bad' : 'ok') + '">أرقام ناقصة: ' + missN + '</span>');
      var kit = j.kit || {};
      chips.push('<span class="chip ' + (kit.ok ? 'ok' : 'bad') + '">شنطة السلامة: ' + (kit.ok ? 'كاملة' : ((kit.missing || []).length + ' ناقص / ' + (kit.unchecked || []).length + ' مش متفحص')) + '</span>');
      $('#chips').innerHTML = chips.join('');
    }).catch(function () { });
  }
  function whoami() {
    fetch('/api/me', { credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (j) {
      var n = (j && (j.name || j.username)) || '';
      $('#who').textContent = n ? ('الحساب: ' + n + (j.role ? ' — ' + j.role : '')) : '';
    }).catch(function () { });
  }

  tabs();
  $('#p-save').addEventListener('click', savePartner);
  $('#p-reset').addEventListener('click', function () { location.reload(); });
  $('#a-load').addEventListener('click', loadAlternatives);
  $('#r-save').addEventListener('click', saveReservation);
  $('#n-save').addEventListener('click', saveNumber);
  $('#k-load').addEventListener('click', loadKit);
  $('#k-save').addEventListener('click', saveKit);
  $('#s-open').addEventListener('click', openSheet);
  $('#s-blank').addEventListener('click', function () { window.open('/api/emg/sheet/blank.html', '_blank'); });

  whoami(); loadPartners(); loadNumbers(); loadReservations(); loadSheets(); refreshChips();
  $('#s-list').innerHTML = '<p class="help">افتح محضر برقم السجل من النزاعات والحوادث (IC-…).</p>';
})();
