/* تذكرة الميزان — مطابقة كمية التحميل مع التفريغ (قرار محمد ٩ ديسمبر ٢٠٢٦) */
(() => {
  'use strict';
  const main = document.getElementById('main');
  const whoEl = document.getElementById('who');
  const S = { me: null, rows: [], filter: 'all' };

  const h = (tag, attrs, ...kids) => {
    const el = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      if (k === 'class') el.className = attrs[k];
      else if (k === 'html') el.innerHTML = attrs[k];
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] != null) el.setAttribute(k, attrs[k]);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    return el;
  };
  const n2 = (v) => (v == null || v === '' ? '—' : (Math.round(Number(v) * 100) / 100).toLocaleString('ar-EG'));
  const arDate = (iso) => { if (!iso) return '—'; const d = new Date(iso); if (isNaN(d)) return String(iso); return d.toLocaleString('ar-EG', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); };

  async function api(path, opts) {
    const o = Object.assign({ headers: {}, credentials: 'same-origin' }, opts || {});
    if (o.body && typeof o.body !== 'object') { /* already string */ }
    else if (o.body) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(o.body); }
    const r = await fetch('/api/weigh/' + path, o);
    let j = null; try { j = await r.json(); } catch (e) { j = null; }
    if (!r.ok) { const e = new Error((j && j.error) || ('خطأ ' + r.status)); e.status = r.status; e.data = j; throw e; }
    return j || {};
  }
  const toast = (msg, isErr) => {
    let t = document.getElementById('toast');
    if (!t) { t = h('div', { id: 'toast', class: 'toast' }); document.body.append(t); }
    t.textContent = msg; t.className = 'toast show' + (isErr ? ' err' : '');
    clearTimeout(t._tm); t._tm = setTimeout(() => { t.className = 'toast'; }, 4200);
  };
  const fail = (e) => toast((e && e.message) || 'حصل خطأ', true);

  /* ---------------- boot ---------------- */
  async function boot() {
    try { S.me = await api('whoami'); }
    catch (e) { main.replaceChildren(h('div', { class: 'card err' }, 'محتاج تسجيل دخول. ' + ((e && e.message) || ''))); return; }
    whoEl.replaceChildren(h('span', { class: 'chip' }, S.me.name || S.me.username || ''), h('span', { class: 'chip soft' }, S.me.role_name || S.me.role || ''));
    const qop = new URLSearchParams(location.search).get('op');   // مدخل مدمج: /weigh/?op=OP-XXXX من شاشة السواق أو المكتب
    const code = qop || (location.hash.match(/^#\/t\/(.+)$/) || [])[1];
    if (code) return renderTicket(decodeURIComponent(code));
    return renderList();
  }

  /* ---------------- list ---------------- */
  const STATE_CLASS = {
    'مؤكدة': 'ok', 'معتمدة من التشغيل': 'ok',
    'بانتظار تأكيد العميل': 'wait', 'بانتظار موافقة التشغيل': 'wait',
    'مرفوضة من العميل': 'bad', 'مرفوضة من التشغيل': 'bad',
    'قفل تلقائي — بدون تأكيد العميل': 'auto'
  };
  async function renderList() {
    main.replaceChildren(h('div', { class: 'loading' }, 'جارٍ التحميل…'));
    let data;
    try { data = await api('list' + (S.filter === 'all' ? '' : '?only=' + S.filter)); }
    catch (e) { main.replaceChildren(h('div', { class: 'card err' }, 'مش قادرين نجيب النقلات: ' + ((e && e.message) || ''))); return; }
    S.rows = data.rows || [];
    const isDriver = S.me.driver, isClient = S.me.client;
    const tabs = h('div', { class: 'tabs' },
      ...[['all', 'الكل'], ['open', 'معلّقة'], ['diff', 'فيها فرق']].map(([k, t]) =>
        h('button', { class: 'tab' + (S.filter === k ? ' on' : ''), onclick: () => { S.filter = k; renderList(); } }, t)));
    const sum = data.summary || {};
    const sumBar = h('div', { class: 'sum' },
      h('span', {}, 'الإجمالي ' + (sum.total || 0)),
      h('span', { class: 'w' }, 'معلّقة ' + (sum.open || 0)),
      h('span', { class: 'b' }, 'خارج السماح ' + (sum.out_of_tolerance || 0)),
      h('span', { class: 'a' }, 'قفل تلقائي ' + (sum.auto || 0)));
    const title = isDriver ? 'رحلاتي' : isClient ? 'رحلات مؤسستي' : 'النقلات — مطابقة الكميات';
    const hint = isDriver ? 'سجّل وزن التحميل ووزن التفريغ بصورة الميزان، وبعدها اطلب تأكيد العميل.'
      : isClient ? 'راجع الصورتين والكميتين، وأكّد أو اعترض.'
        : 'الفروقات خارج نسبة السماح بتمنع القفل والفاتورة لحد ما التشغيل يوافق بسبب.';
    const body = S.rows.length ? h('div', { class: 'rows' }, ...S.rows.map(rowCard)) : h('div', { class: 'empty' }, isDriver ? 'مفيش رحلات جارية عليك دلوقتي.' : 'مفيش نقلات مطابقة للفلتر.');
    const hero = (isDriver && S.rows.length === 1) ? h('button', { class: 'hero', onclick: () => { location.hash = '#/t/' + encodeURIComponent(S.rows[0].code); } },
      h('div', { class: 'hero-t' }, 'رحلتك الحالية · ' + S.rows[0].code),
      h('div', { class: 'hero-s' }, 'سجّل وزن التحميل ووزن التفريغ بصورة الميزان — حتة أو أكتر لكل جهة'),
      h('div', { class: 'hero-b' }, 'سجّل الوزن دلوقتي')) : null;
    main.replaceChildren(h('div', { class: 'card' }, hero, h('div', { class: 'sect' }, title), h('div', { class: 'hint' }, hint), tabs, sumBar, body));
    if (S.me && S.me.gate) main.append(await gateCard());
  }
  /* ---------------- مفتاح البوابة (للمخوّلين بس) ---------------- */
  async function gateCard() {
    let g = null; try { g = await api('gate'); } catch (e) { return h('div'); }
    const toggle = async () => {
      const on = !g.on;
      try { await api('gate', { method: 'POST', body: { on, note: on ? 'فتح من شاشة مطابقة الميزان' : 'قفل من شاشة مطابقة الميزان' } }); toast(on ? 'اتفتح مفتاح مطابقة الميزان' : 'اتقفل مفتاح مطابقة الميزان'); renderList(); }
      catch (e) { fail(e); }
    };
    const hist = (g.history || []).map(x => h('div', { class: 'soft' }, (x.on ? 'فتح' : 'قفل') + ' · ' + (x.user || '—') + ' · ' + arDate(x.at) + (x.note ? ' · ' + x.note : '')));
    return h('div', { class: 'card gate' },
      h('div', { class: 'sect' }, 'مفتاح مطابقة الميزان',
        h('span', { class: 'badge ' + (g.on ? 'bad' : 'ok') }, g.on ? 'مفتوح — بيمنع القفل والفاتورة' : 'مقفول — مفيش منع')),
      h('div', { class: 'hint' }, g.on
        ? 'المفتاح مفتوح: أي نقلة فيها فرق خارج السماح أو مستنية تأكيد العميل بتتمنع من القفل وإصدار الفاتورة لحد ما تتحسم.'
        : 'المفتاح مقفول: المطابقة بتتسجل وبتتعرض، بس مفيش نقلة بتتمنع من القفل أو الفاتورة.'),
      h('div', { class: 'btnrow' }, h('button', { class: 'btn ' + (g.on ? 'danger' : 'ok'), onclick: toggle }, g.on ? 'اقفل المفتاح' : 'افتح المفتاح')),
      hist.length ? h('div', { class: 'gatehist' }, h('div', { class: 'soft' }, 'آخر التغييرات:'), ...hist) : null,
      h('div', { class: 'soft' }, 'الفتح والقفل لمدير التشغيل أو الحسابات أو الإدارة، وكل تغيير بيتسجل في سجل التدقيق باسم مين وامتى.'));
  }

  function rowCard(r) {
    const st = r.state || '';
    return h('button', { class: 'row', onclick: () => { location.hash = '#/t/' + encodeURIComponent(r.code); } },
      h('div', { class: 'rowtop' },
        h('b', { class: 'code' }, r.code),
        h('span', { class: 'badge ' + (STATE_CLASS[st] || 'none') }, r.state_label || 'لم تبدأ')),
      h('div', { class: 'route' }, r.route || '—'),
      h('div', { class: 'meta' },
        h('span', {}, 'تحميل ' + n2(r.load_weight)), h('span', {}, 'تفريغ ' + n2(r.unload_weight)),
        h('span', { class: r.out_of_tolerance ? 'b' : '' }, 'فرق ' + n2(r.diff)), h('span', {}, 'سماح ' + (r.tol_pct != null ? r.tol_pct + '٪' : '—')),
        r.units_diff != null ? h('span', { class: r.units_diff ? 'b' : '' }, 'وحدات ' + (r.load_units != null ? r.load_units : '—') + '/' + (r.unload_units != null ? r.unload_units : '—')) : ''),
      h('div', { class: 'meta soft' }, h('span', {}, r.plate || ''), h('span', {}, r.client_name || ''), h('span', {}, r.status || '')));
  }

  /* ---------------- ticket ---------------- */
  async function renderTicket(code) {
    main.replaceChildren(h('div', { class: 'loading' }, 'جارٍ التحميل…'));
    let t;
    try { t = (await api('trip?code=' + encodeURIComponent(code))).ticket; }
    catch (e) { main.replaceChildren(h('div', { class: 'card err' }, (e && e.message) || 'مش قادرين نفتح التذكرة')); return; }
    const back = h('button', { class: 'linkbtn', onclick: () => { location.hash = ''; renderList(); } }, '→ رجوع للقايمة');
    const head = h('div', { class: 'card' },
      h('div', { class: 'sect' }, t.code + ' — ' + (t.route || (t.from_place + ' ← ' + t.to_place))),
      h('div', { class: 'meta' }, h('span', {}, t.plate || ''), h('span', {}, t.client_name || ''), h('span', {}, t.driver_name || ''), h('span', {}, t.status || '')),
      h('div', { class: 'badge ' + (STATE_CLASS[t.state] || 'none') + ' big' }, t.state_label));
    const canDel = t.role === 'driver' && !['مقفلة مالياً', 'ملغاة'].includes(t.status) && ['', 'بانتظار تأكيد العميل', 'مرفوضة من العميل', 'بانتظار موافقة التشغيل', 'مرفوضة من التشغيل'].includes(t.state || '');
    const partRow = (p) => h('div', { class: 'part' },
      p.photo ? h('a', { href: '/api/weigh/photo/' + p.photo.id, target: '_blank', rel: 'noopener' }, h('img', { class: 'shot', src: '/api/weigh/photo/' + p.photo.id, alt: 'صورة الميزان' }))
        : h('div', { class: 'nophoto' }, 'مفيش صورة'),
      (p.mode === 'net')
        ? h('div', { class: 'wline' }, 'صافي متسجل من الإيصال: ', h('b', {}, n2(p.net) + ' طن'))
        : h('div', { class: 'wline' }, 'قائم ' + n2(p.gross) + ' · فارغ ' + n2(p.tare) + ' · صافي محسوب ', h('b', {}, n2(p.net) + ' طن')),
      p.units != null ? h('div', { class: 'wline' }, 'الوحدات: ', h('b', {}, String(p.units))) : '',
      h('div', { class: 'soft' }, (p.at ? arDate(p.at) : '') + (p.by ? ' · ' + p.by : '')),
      canDel ? h('button', { class: 'linkbtn del', 'data-part': String(p.id) }, 'حذف الوزن') : '');
    const sideCard = (side, title, parts, total, unitsTotal) => h('div', { class: 'side' },
      h('div', { class: 'sidetitle' }, title),
      (parts && parts.length) ? h('div', { class: 'parts' }, ...parts.map(partRow)) : h('div', { class: 'nophoto' }, 'لسه مفيش وزن مسجل'),
      h('div', { class: 'wline' }, 'إجمالي الصافي: ', h('b', {}, (total != null ? n2(total) : '—') + ' طن')),
      unitsTotal != null ? h('div', { class: 'wline' }, 'إجمالي الوحدات: ', h('b', {}, String(unitsTotal))) : '');
    const sides = h('div', { class: 'sides' },
      sideCard('load', 'وزن التحميل', t.load_parts, t.load_weight, t.load_units),
      sideCard('unload', 'وزن التفريغ', t.unload_parts, t.unload_weight, t.unload_units));
    const tolLine = h('div', { class: 'tol' },
      h('div', {}, 'نسبة السماح: ', h('b', {}, (t.tol_pct != null ? t.tol_pct + '٪' : '—')), h('span', { class: 'soft' }, ' (مسموح ' + n2(t.allowed) + ' طن على الوزن ده)')),
      h('div', {}, 'الفرق: ', h('b', { class: t.weight_out ? 'b' : 'g' }, n2(t.diff) + ' طن'),
        t.weight_out === true ? h('span', { class: 'b' }, ' — خارج السماح') : t.weight_out === false ? h('span', { class: 'g' }, ' — جوّه السماح') : ''),
      t.units_diff != null ? h('div', {}, 'فرق الوحدات: ', h('b', { class: t.units_out ? 'b' : 'g' }, n2(t.units_diff) + ' وحدة'),
        h('span', { class: 'soft' }, ' (مسموح ' + n2(t.units_allowed) + ' وحدة)'),
        t.units_out === true ? h('span', { class: 'b' }, ' — خارج السماح') : t.units_out === false ? h('span', { class: 'g' }, ' — جوّه السماح') : '') : '',
      h('div', { class: 'soft' }, 'أساس المطابقة: ' + (t.basis || 'الاتنين') + ' — بيتغير من كارت الأساس تحت.'),
      h('div', { class: t.out_of_tolerance ? 'b' : 'g' }, 'الحكم على النقلة: ' + (t.out_of_tolerance === true ? 'خارج السماح — لازم موافقة التشغيل بسبب' : t.out_of_tolerance === false ? 'جوّه السماح' : 'محتاج تسجيل الكميتين الأول')));
    main.replaceChildren(...[back, head, sides, h('div', { class: 'card' }, tolLine), actions(t), t.can && t.can.basis ? basisCard(t) : null, t.can && t.can.gate ? gateTripCard(t) : null, history(t)].filter(Boolean));
    wireActions(t);
  }

  /* ---------------- أساس المطابقة: وزن / وحدات / الاتنين ---------------- */
  function basisCard(t) {
    const cur = t.basis || 'الاتنين';
    const sel = h('select', { class: 'num', id: 'basis-sel', style: 'width:100%;margin:8px 0' },
      ...['وزن', 'وحدات', 'الاتنين'].map(v => h('option', { value: v, selected: v === cur ? 'selected' : null }, v === 'الاتنين' ? 'الاتنين مع بعض (وزن + وحدات)' : (v === 'وزن' ? 'الوزن بس' : 'الوحدات بس'))));
    const btn = h('button', { class: 'btn sm', id: 'basis-save' }, 'حفظ أساس المطابقة');
    btn.onclick = async () => {
      btn.disabled = true;
      try { await api('basis', { method: 'POST', body: { code: t.code, basis: sel.value } }); toast('أساس المطابقة: ' + sel.value); renderTicket(t.code); }
      catch (e) { fail(e); btn.disabled = false; }
    };
    return h('div', { class: 'card' },
      h('div', { class: 'sect' }, 'أساس مطابقة الكمية'),
      h('div', { class: 'soft' }, 'لكل نقلة: الوزن، أو الوحدات، أو الاتنين. لو الاتنين مسجلين بيبان فرق كل واحد، وأي فرق خارج السماح بيوقف التذكرة. كل تغيير بيتسجل في سجل التدقيق.'),
      sel, btn);
  }

  /* ---------------- تفعيل المطابقة على النقلة (للمخوّلين) ---------------- */
  function gateTripCard(t) {
    const on = t.on || {};
    const cur = on.value == null ? (on.default_on ? 'شغالة بالافتراضي' : 'مقفولة') : (on.value ? 'مفعّلة على النقلة دي' : 'ملغية على النقلة دي');
    const note = h('input', { type: 'text', placeholder: 'سبب التفعيل (إجباري) — بيتسجل في سجل التدقيق', style: 'width:100%;margin:8px 0' });
    const eff = on.value != null ? on.value : !!on.default_on;   // الحالة الفعلية: تفعيل النقلة، وإلا الافتراضي العام
    const btn = h('button', { class: 'btn ' + (eff ? 'danger' : 'ok') }, eff ? 'ألغِ المطابقة على النقلة دي' : 'فعّل المطابقة على النقلة دي');
    btn.onclick = async () => {
      const turnOn = !eff;
      const why = turnOn ? note.value.trim() : (note.value.trim() || 'إلغاء المطابقة من شاشة التذكرة');
      if (turnOn && !why) { toast('اكتب سبب التفعيل الأول', true); return; }
      try { await api('trip-on', { method: 'POST', body: { code: t.code, on: turnOn, note: why } }); toast(turnOn ? 'اتفعّلت المطابقة على النقلة' : 'اتلغت المطابقة على النقلة'); location.reload(); }
      catch (e) { fail(e); }
    };
    return h('div', { class: 'card gate' },
      h('div', { class: 'sect' }, 'مطابقة الميزان على النقلة دي', h('span', { class: 'badge ' + (on.value ? 'bad' : 'ok') }, cur)),
      h('div', { class: 'hint' }, (on.value != null ? on.value : on.default_on)
        ? 'المطابقة مفعّلة على النقلة دي: فرق خارج السماح أو تأكيد عميل ناقص بيمنع قفل النقلة وإصدار الفاتورة لحد ما يتحسم.'
        : 'المطابقة غير مفعّلة على هذه النقلة — تُسجَّل الأوزان وتُعرض، لكن لا يوجد منع للإقفال أو الفاتورة.'),
      note, h('div', { class: 'btnrow' }, btn),
      on.at ? h('div', { class: 'soft' }, 'آخر تغيير: ' + (on.by || '—') + ' · ' + arDate(on.at) + (on.note ? ' · ' + on.note : '')) : null);
  }

  function actions(t) {
    const box = h('div', { class: 'card acts' });
    if (t.role === 'driver') {
      box.append(h('div', { class: 'sect' }, 'تسجيل الكميات'));
      if (t.can.save) box.append(sideForm('load', 'وزن التحميل', t), sideForm('unload', 'وزن التفريغ', t));
      const btn = h('button', { class: 'btn', id: 'btn-request' }, 'اطلب تأكيد العميل');
      btn.disabled = !(t.load_photo && t.unload_photo && t.load_weight != null && t.unload_weight != null) || !t.can.request;
      box.append(btn, h('div', { class: 'hint' }, 'لكل حتة وزن: قائم وفارغ وصورة ميزان، والصافي بيتحسب تلقائي. الجرار ممكن يتوزن على أكتر من حتة وبيتجمعوا. لو عدّلت أي وزن بعد قرار، التذكرة ترجع للبداية وتحتاج تأكيد وموافقة من جديد.'));
    } else if (t.role === 'client') {
      box.append(h('div', { class: 'sect' }, 'تأكيد الكميتين'));
      const note = h('textarea', { id: 'cli-note', rows: 2, placeholder: 'ملاحظة (اختياري — إجبارية لو بتعترض)' });
      const ok = h('button', { class: 'btn ok', id: 'btn-cli-ok' }, 'أوافق على الكميتين');
      const no = h('button', { class: 'btn danger', id: 'btn-cli-no' }, 'عندي اعتراض');
      if (!t.can.client_decide) { ok.disabled = true; no.disabled = true; }
      box.append(note, h('div', { class: 'btnrow' }, ok, no),
        h('div', { class: 'hint' }, t.can.client_decide ? 'لو ما ردّتش، النقلة بتتقفل تلقائي بعد ٢٤ ساعة بتعليم «بدون تأكيد العميل» — بشرط الفرق يكون جوّه السماح.' : 'لا يوجد تأكيد مطلوب منك على هذه النقلة الآن.'));
      const vNote = h('textarea', { id: 'ver-note', rows: 2, placeholder: 'سبب طلب التحقق (اختياري)' });
      const vBtn = h('button', { class: 'btn sm', id: 'btn-verify' }, 'اطلب تحقق من الوزن');
      vBtn.disabled = !t.can.verify;
      box.append(h('div', { class: 'sect' }, 'تحقق من الوزن'), vNote, h('div', { class: 'btnrow' }, vBtn),
        h('div', { class: 'hint' }, t.can.verify ? 'الطلب بيروح للتشغيل، والطلب المفتوح بيمنع قفل النقلة وإصدار الفاتورة لحد ما يرد.' : 'فيه طلب تحقق مفتوح بالفعل — مستني رد التشغيل.'));
    } else {
      // المكتب (التشغيل/الحسابات/الإدارة) يقدر يسجل الوزن والوحدات بنفسه — كل إدخال بيتسجل باسمه ووقته
      if (t.can.save) box.append(h('div', { class: 'sect' }, 'تسجيل الكميات من المكتب'),
        sideForm('load', 'وزن التحميل', t), sideForm('unload', 'وزن التفريغ', t),
        h('div', { class: 'hint' }, 'نفس الحقول اللي عند السواق: قائم وفارغ أو صافي الإيصال، وعدد الوحدات اختياري. كل إدخال بيتسجل في سجل التدقيق باسم المستخدم ووقته.'));
      box.append(h('div', { class: 'sect' }, 'قرار التشغيل'));
      const reason = h('textarea', { id: 'ops-reason', rows: 2, placeholder: 'سبب القرار (إجباري — ٥ أحرف على الأقل)' });
      const ok = h('button', { class: 'btn ok', id: 'btn-ops-ok' }, 'أوافق على الفرق بسبب');
      const no = h('button', { class: 'btn danger', id: 'btn-ops-no' }, 'أرفض الفرق');
      if (!t.can.ops_decide) { ok.disabled = true; no.disabled = true; }
      box.append(reason, h('div', { class: 'btnrow' }, ok, no));
      if (t.can.verify_decide) {
        const vn = h('textarea', { id: 'ver-decide-note', rows: 2, placeholder: 'ملاحظة القرار (إجبارية لو بتأكد الوزن المسجل)' });
        box.append(h('div', { class: 'sect' }, 'طلب تحقق من الوزن (مفتوح)'),
          h('div', { class: 'hint' }, (t.verify && t.verify.note) ? 'ملاحظة العميل: ' + t.verify.note : 'العميل طلب تحقق من الوزن.'),
          vn, h('div', { class: 'btnrow' },
            h('button', { class: 'btn ok', id: 'btn-ver-confirm' }, 'أأكد الوزن المسجل'),
            h('button', { class: 'btn sm', id: 'btn-ver-reweigh' }, 'مطلوب إعادة وزن')));
      }
      if (t.can.skip) {
        const sk = h('textarea', { id: 'skip-reason', rows: 2, placeholder: 'سبب الاستثناء (إجباري)' });
        box.append(h('div', { class: 'sect' }, 'استثناء الميزان'),
          h('div', { class: 'hint' }, t.skip.reason ? ('معلّمة «مش محتاجة ميزان» — السبب: ' + t.skip.reason) : 'النقلات بتتقارن بالميزان افتراضيًا. علّمها هنا لو مش محتاجة، والسبب إجباري وبيتسجل في سجل التدقيق.'),
          sk, h('div', { class: 'btnrow' },
            h('button', { class: 'btn sm', id: 'btn-skip' }, 'علّم: مش محتاجة ميزان'),
            t.skip.reason ? h('button', { class: 'btn sm', id: 'btn-unskip' }, 'إلغاء الاستثناء') : ''));
      }
    }
    return box;
  }

  function sideForm(side, title, t) {
    const file = h('input', { type: 'file', accept: 'image/*', capture: 'environment', class: 'file', id: 'f-' + side });
    const g = h('input', { type: 'number', step: '0.01', min: '0', max: '500', class: 'num', id: 'g-' + side, placeholder: 'قائم (طن)' });
    const tr = h('input', { type: 'number', step: '0.01', min: '0', max: '500', class: 'num', id: 't-' + side, placeholder: 'فارغ (طن)' });
    const netOnly = h('input', { type: 'number', step: '0.01', min: '0', max: '500', class: 'num', id: 'x-' + side, placeholder: 'صافي فقط (طن) — لو مفيش قائم وفارغ' });
    const unitsEl = h('input', { type: 'number', step: '1', min: '0', class: 'num', id: 'u-' + side, placeholder: 'عدد الوحدات (اختياري) — لو التسليم بالوحدة' });
    const net = h('b', { id: 'n-' + side }, '—');
    const calc = () => { const a = Number(g.value), b2 = Number(tr.value); net.textContent = (g.value !== '' && tr.value !== '' && a > b2) ? n2(a - b2) + ' طن' : (netOnly.value !== '' ? n2(Number(netOnly.value)) + ' طن (متسجل)' : '—'); };
    g.addEventListener('input', calc); tr.addEventListener('input', calc); netOnly.addEventListener('input', calc);
    const send = h('button', { class: 'btn sm', id: 'b-' + side }, 'أضف ' + title);
    // زرار اختيار الصورة بالعربي: زرار المتصفح نفسه بيطلع بلغة الجهاز
    const picked = h('span', {}, 'مفيش صورة مختارة');
    file.style.display = 'none'; file.addEventListener('change', () => { picked.textContent = file.files[0] ? file.files[0].name : 'مفيش صورة مختارة'; });
    const pick = h('div', { class: 'file' }, h('button', { class: 'btn sm', type: 'button', onclick: () => file.click() }, 'صوّر أو اختار صورة'), ' ', picked, file);
    return h('div', { class: 'sideform' }, h('div', { class: 'sidetitle' }, title), g, tr, netOnly, unitsEl, h('div', { class: 'wline' }, 'الصافي: ', net), pick, send);
  }

  function history(t) {
    const rows = [];
    if (t.requested_at) rows.push(['طلب التأكيد', arDate(t.requested_at)]);
    if (t.client.decision) rows.push(['العميل: ' + t.client.decision, arDate(t.client.at) + (t.client.by ? ' · ' + t.client.by : '') + (t.client.note ? ' · ' + t.client.note : '')]);
    if (t.ops.decision) rows.push(['التشغيل: ' + t.ops.decision, arDate(t.ops.at) + (t.ops.by ? ' · ' + t.ops.by : '') + (t.ops.note ? ' · ' + t.ops.note : '')]);
    if (t.auto_at) rows.push(['قفل تلقائي — بدون تأكيد العميل', arDate(t.auto_at)]);
    if (t.out_of_tolerance && t.state === 'معتمدة من التشغيل') rows.push(['تنبيه الفاتورة', 'الفرق اتمنع من إصدار الفاتورة — لو مطلوب خصم، سجّله في العجز']);
    if (t.skip && t.skip.reason) rows.push(['مش محتاجة ميزان', t.skip.reason + (t.skip.by ? ' · ' + t.skip.by : '')]);
    if (t.verify && t.verify.at) rows.push(['طلب تحقق من الوزن', arDate(t.verify.at) + (t.verify.by ? ' · ' + t.verify.by : '') + (t.verify.note ? ' · ' + t.verify.note : '')]);
    if (t.verify && t.verify.decision) rows.push(['قرار التحقق: ' + t.verify.decision, arDate(t.verify.decided_at) + (t.verify.decided_by ? ' · ' + t.verify.decided_by : '') + (t.verify.decision_note ? ' · ' + t.verify.decision_note : '')]);
    if (!rows.length) return h('div', {});
    return h('div', { class: 'card' }, h('div', { class: 'sect' }, 'السجل'), ...rows.map(([a, b]) => h('div', { class: 'hrow' }, h('span', {}, a), h('span', { class: 'soft' }, b))));
  }

  function readFile(f) {
    return new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok({ name: f.name || 'weigh.jpg', data: String(r.result) }); r.onerror = () => no(new Error('مش قادرين نقرا الصورة')); r.readAsDataURL(f); });
  }

  function wireActions(t) {
    const code = t.code;
    const on = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener('click', fn); };
    const busy = (el, b) => { if (el) { el.disabled = b; el.dataset.old = el.textContent; if (b) el.textContent = '…'; else if (el.dataset.old) el.textContent = el.dataset.old; } };

    ['load', 'unload'].forEach((side) => on('b-' + side, async (ev) => {
      const btn = ev.currentTarget; const gEl = document.getElementById('g-' + side); const tEl = document.getElementById('t-' + side); const xEl = document.getElementById('x-' + side); const f = document.getElementById('f-' + side).files[0];
      const gross = gEl ? gEl.value : '', tare = tEl ? tEl.value : '', only = xEl ? xEl.value : '';
      if (!f) return toast('صورة الميزان إجباري�� مع كل وزن', true);
      const body = { code, side };
      if (gross !== '' || tare !== '') { if (gross === '' || tare === '') return toast('اكتب القائم والفارغ مع بعض', true); body.gross = Number(gross); body.tare = Number(tare); }
      else if (only !== '') { body.net = Number(only); }
      else return toast('سجّل قائم وفارغ، أو الصافي لوحده', true);
      const uEl = document.getElementById('u-' + side);
      if (uEl && String(uEl.value).trim() !== '') body.units = Number(uEl.value);
      busy(btn, true);
      try { const up = await readFile(f); body.name = up.name; body.data = up.data; await api('save', { method: 'POST', body }); toast('اتحفظ الوزن'); renderTicket(code); }
      catch (e) { fail(e); busy(btn, false); }
    }));

    document.querySelectorAll('button.del[data-part]').forEach((b) => b.addEventListener('click', async (ev) => {
      const btn = ev.currentTarget; if (!confirm('تحذف الوزن ده؟')) return;
      busy(btn, true);
      try { await api('part/' + btn.dataset.part, { method: 'DELETE' }); toast('اتحذف الوزن'); renderTicket(code); }
      catch (e) { fail(e); busy(btn, false); }
    }));

    on('btn-verify', async (ev) => {
      const btn = ev.currentTarget; busy(btn, true);
      try { await api('verify', { method: 'POST', body: { code, note: (document.getElementById('ver-note') || {}).value || '' } }); toast('طلب التحقق اتبعت للتشغيل'); renderTicket(code); }
      catch (e) { fail(e); busy(btn, false); }
    });
    on('btn-ver-confirm', async (ev) => {
      const btn = ev.currentTarget; const note = (document.getElementById('ver-decide-note') || {}).value || '';
      if (note.trim().length < 5) return toast('اكتب سبب تأكيد الوزن المسجل', true);
      busy(btn, true);
      try { await api('verify-decide', { method: 'POST', body: { code, decision: 'confirm', note } }); toast('اتأكد الوزن المسجل'); renderTicket(code); }
      catch (e) { fail(e); busy(btn, false); }
    });
    on('btn-ver-reweigh', async (ev) => {
      const btn = ev.currentTarget; const note = (document.getElementById('ver-decide-note') || {}).value || '';
      busy(btn, true);
      try { await api('verify-decide', { method: 'POST', body: { code, decision: 'reweigh', note } }); toast('اتطلب إعادة وزن'); renderTicket(code); }
      catch (e) { fail(e); busy(btn, false); }
    });
    on('btn-skip', async (ev) => {
      const btn = ev.currentTarget; const reason = (document.getElementById('skip-reason') || {}).value || '';
      if (reason.trim().length < 5) return toast('سبب الاستثناء إجباري', true);
      busy(btn, true);
      try { await api('skip', { method: 'POST', body: { code, reason } }); toast('اتعلمت: مش محتاجة ميزان'); renderTicket(code); }
      catch (e) { fail(e); busy(btn, false); }
    });
    on('btn-unskip', async (ev) => {
      const btn = ev.currentTarget; busy(btn, true);
      try { await api('skip', { method: 'POST', body: { code, clear: true } }); toast('اتلغى الاستثناء'); renderTicket(code); }
      catch (e) { fail(e); busy(btn, false); }
    });

    on('btn-request', async (ev) => {
      const btn = ev.currentTarget; busy(btn, true);
      try { await api('request', { method: 'POST', body: { code } }); toast('طلب التأكيد اتبعت للعميل'); renderTicket(code); }
      catch (e) { fail(e); busy(btn, false); }
    });

    on('btn-cli-ok', async (ev) => {
      const btn = ev.currentTarget; busy(btn, true);
      try { await api('client', { method: 'POST', body: { code, decision: 'موافق', note: (document.getElementById('cli-note') || {}).value || '' } }); toast('تم تأكيد الكميتين'); renderTicket(code); }
      catch (e) { fail(e); busy(btn, false); }
    });
    on('btn-cli-no', async (ev) => {
      const btn = ev.currentTarget; const note = (document.getElementById('cli-note') || {}).value || '';
      if (!note.trim()) return toast('اكتب سبب الاعتراض', true);
      busy(btn, true);
      try { await api('client', { method: 'POST', body: { code, decision: 'مرفوض', note } }); toast('اتسجل اعتراضك'); renderTicket(code); }
      catch (e) { fail(e); busy(btn, false); }
    });

    on('btn-ops-ok', async (ev) => {
      const btn = ev.currentTarget; const reason = (document.getElementById('ops-reason') || {}).value || '';
      if (reason.trim().length < 5) return toast('اكتب سبب القرار (٥ أحرف على الأقل)', true);
      busy(btn, true);
      try { await api('ops', { method: 'POST', body: { code, decision: 'موافق', reason } }); toast('اتسجل قرار التشغيل'); renderTicket(code); }
      catch (e) { fail(e); busy(btn, false); }
    });
    on('btn-ops-no', async (ev) => {
      const btn = ev.currentTarget; const reason = (document.getElementById('ops-reason') || {}).value || '';
      if (reason.trim().length < 5) return toast('اكتب سبب القرار (٥ أحرف على الأقل)', true);
      busy(btn, true);
      try { await api('ops', { method: 'POST', body: { code, decision: 'مرفوض', reason } }); toast('اتسجل رفض التشغيل'); renderTicket(code); }
      catch (e) { fail(e); busy(btn, false); }
    });
  }

  window.addEventListener('hashchange', boot);
  boot();
})();
