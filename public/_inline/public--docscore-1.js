(function () {
  var el = function (t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = String(x); return e; };
  function api(path, opt) {
    return fetch('/api/' + path, Object.assign({ credentials: 'same-origin', headers: { 'Content-Type': 'application/json' } }, opt || {}))
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j && j.error || ('HTTP ' + r.status)); return j; }); });
  }
  function dmy(iso) { if (!iso) return '—'; var m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/); if (!m) return String(iso); return m[3] + '/' + m[2] + '/' + m[1]; }
  function dmyh(iso) { if (!iso) return '—'; var d = new Date(iso); if (isNaN(d.getTime())) return '—'; var p = function (n) { return String(n).length < 2 ? '0' + n : String(n); }; return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()); }
  var FIELD_AR = { insurance_exp: 'تاريخ انتهاء التأمين', head_exp: 'انتهاء ترخيص الرأس', gps_no: 'رقم جهاز التتبع', national_id: 'الرقم القومي', license_no: 'رقم رخصة القيادة', license_exp: 'انتهاء رخصة القيادة', face_ref_approved: 'اعتماد صورة الوجه', commercial_reg: 'السجل التجاري', tax_no: 'الرقم الضريبي' };
  function pill(score, min) {
    var p = el('span', 'pill ' + (score >= (min == null ? 100 : min) ? 'ok' : score > 0 ? 'warn' : 'bad'));
    p.textContent = score + '٪';
    return p;
  }
  function bar(score) { var b = el('div', 'bar'); var i = el('i'); i.style.width = Math.max(0, Math.min(100, score)) + '%'; b.append(i); return b; }
  // الشارة (UJ-SCORE-02): الحدود جاية من السيرفر — الشاشة مبتعرفش أرقام
  function badgeChip(b) {
    if (!b || !b.ar) return el('span', 'muted', '—');
    var p = el('span', 'pill ' + (b.tone || 'warn'));
    p.textContent = b.ar;
    return p;
  }

  document.querySelectorAll('nav button').forEach(function (b) {
    b.addEventListener('click', function () {
      document.querySelectorAll('nav button').forEach(function (x) { x.classList.remove('on'); });
      b.classList.add('on');
      ['overview', 'missing', 'gate', 'project'].forEach(function (t) { document.getElementById('tab-' + t).classList.toggle('hide', t !== b.dataset.tab); });
    });
  });

  function overview() {
    api('docscore/summary').then(function (j) {
      var c = document.getElementById('cards'); c.innerHTML = '';
      Object.keys(j.kinds || {}).forEach(function (k) {
        var s = j.kinds[k], card = el('div', 'card');
        card.append(el('h3', null, s.label));
        card.append(el('div', 'big', s.avg + '٪'));
        card.append(bar(s.avg));
        card.append(el('div', 'muted', 'عدد السجلات: ' + s.total + (s.min != null ? ' · أقل من الحد: ' + s.below_min : '') + ' · مكتمل: ' + s.full));
        c.append(card);
      });
      document.getElementById('overview-note').textContent = 'آخر حساب: ' + dmyh(j.at);
    }).catch(function (e) { document.getElementById('cards').innerHTML = ''; document.getElementById('cards').append(el('div', 'err', e.message)); });
  }

  function missing() {
    var k = document.getElementById('f-kind').value, below = document.getElementById('f-below').value;
    api('docscore/report?limit=200' + (k ? '&kind=' + k : '') + (below ? '&below=' + below : '')).then(function (j) {
      var tb = document.getElementById('m-rows'); tb.innerHTML = '';
      (j.rows || []).forEach(function (r) {
        var tr = el('tr', 'click');
        tr.append(el('td', null, r.entity_ar));
        var td = el('td'); td.append(el('b', null, r.name)); td.append(el('div', 'muted', r.code)); tr.append(td);
        var s = el('td'); s.append(pill(r.score, r.gate_min)); s.append(bar(r.score));
        if (r.badge) { s.append(document.createTextNode(' ')); s.append(badgeChip(r.badge)); }
        tr.append(s);
        tr.append(el('td', null, (r.missing || []).join(' · ') || '—'));
        var g = el('td'); g.append(el('span', 'pill ' + (r.gate_ok ? 'ok' : 'bad'), r.gate_ok ? 'مفتوحة' : 'مقفولة')); tr.append(g);
        tr.addEventListener('click', function () { detail(r.entity, r.code); });
        tb.append(tr);
      });
      document.getElementById('m-count').textContent = j.total + ' سجل ناقص' + (j.by_doc && j.by_doc[0] ? ' · أكتر مستند ناقص: ' + j.by_doc[0].doc + ' (' + j.by_doc[0].count + ')' : '');
    }).catch(function (e) { document.getElementById('m-rows').innerHTML = '<tr><td colspan="5" class="err">' + e.message + '</td></tr>'; });
  }

  function detail(kind, code) {
    var box = document.getElementById('detail'); box.classList.remove('hide'); box.innerHTML = '';
    api('docscore/' + kind + '/' + encodeURIComponent(code)).then(function (c) {
      var h3 = el('h3', null, c.name + ' — '); var pc = el('span', null, c.score + '%'); pc.dir = 'ltr'; h3.append(pc); if (c.badge) { h3.append(document.createTextNode(' ')); h3.append(badgeChip(c.badge)); } box.append(h3);
      var t = el('table'); var h = el('tr'); ['البند', 'الوزن', 'الحالة', 'المصدر', 'ينتهي', ''].forEach(function (x) { h.append(el('th', null, x)); }); t.append(h);
      (c.items || []).forEach(function (i) {
        var tr = el('tr'); tr.append(el('td', null, i.ar + (i.req ? '' : ' (اختياري)')));
        tr.append(el('td', null, i.w));
        var st = el('td');
        if (i.state === 'ok') st.append(el('span', 'pill ok', 'متحقق'));
        else if (i.state === 'pending') st.append(el('span', 'pill warn', 'مستني اعتماد'));
        else if (i.state === 'expired') st.append(el('span', 'pill bad', 'منتهي'));
        // اختياري مش متحقق = مش نقص: رمادي، ومش بيدخل قايمة النواقص
        else if (!i.req) st.append(el('span', 'pill', 'اختياري — مش متحقق'));
        else st.append(el('span', 'pill bad', 'ناقص'));
        tr.append(st);
        tr.append(el('td', 'muted', i.how === 'field' ? 'مسجَّل في بيانات ' + (FIELD_AR[i.field] || i.field) : i.attachment_id ? 'مستند مرفوع' : '—'));
        tr.append(el('td', null, i.expires_at ? dmy(i.expires_at) : '—'));
        var act = el('td');
        if (i.state === 'pending' && i.attachment_id) {
          var b = el('button', 'btn', 'اعتمد'); b.type = 'button';
          b.addEventListener('click', function () {
            var exp = prompt('تاريخ انتهاء المستند (سنة-شهر-يوم) — سيبه فاضي لو مفيش', '');
            api('docscore/approve', { method: 'POST', body: JSON.stringify({ entity: kind, code: code, kind: i.ar, attachment_id: i.attachment_id, expires_at: exp || null }) })
              .then(function () { detail(kind, code); missing(); overview(); }).catch(function (e) { alert(e.message); });
          });
          act.append(b);
        }
        tr.append(act); t.append(tr);
      });
      box.append(t);
    }).catch(function (e) { box.append(el('div', 'err', e.message)); });
  }

  document.getElementById('f-go').addEventListener('click', missing);
  document.getElementById('g-go').addEventListener('click', function () {
    var kind = document.getElementById('g-kind').value, code = document.getElementById('g-code').value.trim();
    var out = document.getElementById('g-out'); if (!code) return;
    api('docscore/gate/' + kind + '/' + encodeURIComponent(code)).then(function (g) {
      out.innerHTML = '';
      out.append(el('div', 'big', g.ok ? 'البوابة مفتوحة' : 'البوابة مقفولة'));
      out.append(el('div', 'muted', 'النسبة ' + (g.score == null ? '—' : g.score + '٪') + ' · الحد ' + (g.min == null ? '—' : g.min + '٪')));
      if (g.why) out.append(el('div', 'err', g.why));
      if (!g.why && g.missing && g.missing.length) out.append(el('div', 'muted', 'الناقص: ' + g.missing.join(' · ')));
    }).catch(function (e) { out.innerHTML = ''; out.append(el('div', 'err', e.message)); });
  });
  document.getElementById('p-go').addEventListener('click', function () {
    var code = document.getElementById('p-code').value.trim(), out = document.getElementById('p-out');
    if (!code) return;
    api('docscore/project/' + encodeURIComponent(code)).then(function (p) {
      out.innerHTML = '';
      out.append(el('div', 'big', p.score + '٪'));
      out.append(el('div', 'muted', 'الحد ' + p.min + '٪ · ' + p.trips + ' نقلة · ' + (p.ok ? 'المشروع مطابق' : 'المشروع أقل من الحد')));
      var t = el('table'); var h = el('tr'); ['النوع', 'السجل', 'النسبة', 'الناقص'].forEach(function (x) { h.append(el('th', null, x)); }); t.append(h);
      (p.trucks || []).forEach(function (x) { var tr = el('tr'); tr.append(el('td', null, 'عربية')); tr.append(el('td', null, x.name)); tr.append(el('td', null, x.score + '٪')); tr.append(el('td', 'muted', (x.missing || []).join(' · ') || '—')); t.append(tr); });
      (p.drivers || []).forEach(function (x) { var tr = el('tr'); tr.append(el('td', null, 'سواق')); tr.append(el('td', null, x.name)); tr.append(el('td', null, x.score + '٪')); tr.append(el('td', 'muted', (x.missing || []).join(' · ') || '—')); t.append(tr); });
      out.append(t);
    }).catch(function (e) { out.innerHTML = ''; out.append(el('div', 'err', e.message)); });
  });

  // رابط مباشر: ?tab=missing&kind=trucks&code=TR-0001
  var Q = new URLSearchParams(location.search);
  if (Q.get('kind')) document.getElementById('f-kind').value = Q.get('kind');
  if (Q.get('tab')) { var nb = document.querySelector('nav button[data-tab="' + Q.get('tab') + '"]'); if (nb) nb.click(); }
  overview();
  if (Q.get('tab') === 'missing') { missing(); if (Q.get('code')) detail(Q.get('kind') || 'trucks', Q.get('code')); }
  if (Q.get('code') && Q.get('tab') === 'gate') { document.getElementById('g-code').value = Q.get('code'); document.getElementById('g-go').click(); }
  if (Q.get('code') && Q.get('tab') === 'project') { document.getElementById('p-code').value = Q.get('code'); document.getElementById('p-go').click(); }
})();
