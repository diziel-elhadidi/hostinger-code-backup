// حاسبة وحجز النقل الدولي في صفحات /international: الأسعار من شيت الإدارة (/api/intl-prices). الحجز من الفورم بس (من غير واتساب).
// الزائر يختار الدولة (إن لم يكن في صفحة دولة) ثم مدينة التحميل ثم التسليم ثم نوع الشاحنة، يرى السعر، ويحجز بدون تسجيل.
(function () {
  'use strict';
/* error_en (١٨ ديسمبر ٢٠٢٦): رسالة الخطأ بلغة الواجهة — إنجليزي لو الواجهة إنجليزية، وإلا العربي، ولو مفيش error_en يرجع للعربي */
if (typeof window !== 'undefined' && !window.dzErrOf) window.dzErrOf = function (j) {
  var pref = null; try { var p = JSON.parse(localStorage.getItem('dz-prefs') || '{}') || {}; if (p.lang === 'en' || p.lang === 'ar') pref = p.lang; } catch (e) {}
  var en = false; if (pref) en = (pref === 'en'); else { try { en = (document.documentElement.getAttribute('lang') || '') === 'en'; } catch (e) {} }
  if (en && j && j.error_en) return String(j.error_en);
  return (j && j.error) ? String(j.error) : '';
};

  const root = document.getElementById('intl-book'); if (!root) return;
  const lock = root.dataset.country || '';
  const el = (tag, attrs, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs || {})) { if (v == null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v); } for (const c of kids.flat()) if (c != null) e.append(c); return e; };
  const money = (v) => Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 });
  const uniq = (a) => [...new Set(a.filter(Boolean))];
  fetch('/api/intl-prices', { cache: 'no-store' }).then(r => r.json()).then(d => {
    const all = (d.rows || []).map((r, i) => Object.assign({ i }, r)).filter(r => !lock || r.country === lock);
    if (!all.length) { root.replaceChildren(el('p', { class: 'sx-note' }, 'أسعار هذا الخط غير متاحة أونلاين بعد، وسننزلها قريبًا.')); return; }
    const sel = (id, label) => { const s = el('select', { id }); return [s, el('label', { for: id }, el('span', {}, label), s)]; };
    const [country, lc] = sel('ib-country', 'الدولة'), [from, lf] = sel('ib-from', 'التحميل من (مصر)'), [to, lt] = sel('ib-to', 'التسليم في'), [truck, lk] = sel('ib-truck', 'نوع الشاحنة');
    const out = el('div', { class: 'ib-out', 'aria-live': 'polite' });
    const fill = (s, vals, ph) => { const keep = s.value; s.replaceChildren(el('option', { value: '' }, ph), ...vals.map(v => el('option', { value: v }, v))); if (vals.includes(keep)) s.value = keep; else if (vals.length === 1) s.value = vals[0]; s.disabled = !vals.length; };
    const pick = () => all.filter(r => (!country.value || r.country === country.value));
    const refresh = () => {
      const a = pick(); fill(from, uniq(a.map(r => r.from)), 'اختار المدينة');
      const b = a.filter(r => r.from === from.value); fill(to, uniq(b.map(r => r.to)), from.value ? 'اختار المدينة' : 'اختار التحميل الأول');
      const c = b.filter(r => r.to === to.value); const trucks = uniq(c.map(r => r.truck)); fill(truck, trucks, to.value ? (trucks.length ? 'اختار نوع الشاحنة' : 'أي نوع') : 'اختار التسليم الأول');
      const row = c.find(r => (r.truck || '') === (truck.value || '')) || (!trucks.length ? c[0] : null);
      out.replaceChildren(row ? priceCard(row) : el('p', { class: 'sx-note' }, 'اختار مدينة التحميل والتسليم ونوع الشاحنة والسعر هيظهر هنا.'));
    };
    const priceCard = (r) => {
      const form = el('form', { class: 'ib-form', hidden: true, novalidate: true });
      const fld = (name, label, attrs) => el('label', {}, el('span', {}, label), el(attrs && attrs.tag || 'input', Object.assign({ name }, attrs || {})));
      const err = el('p', { class: 'ib-err', role: 'alert' });
      form.append(fld('name', 'الاسم أو اسم الشركة *', { autocomplete: 'name', required: true }), fld('phone', 'رقم الموبايل *', { type: 'tel', inputmode: 'tel', autocomplete: 'tel', dir: 'ltr', required: true }),
        fld('cargo', 'نوع البضاعة', { placeholder: 'مثال: مواد بناء' }), fld('tons', 'الوزن بالطن', { inputmode: 'decimal' }), fld('date', 'الميعاد المطلوب', { type: 'date' }), fld('note', 'ملاحظات', { tag: 'textarea', rows: 2 }),
        el('input', { name: 'website', class: 'hp', tabindex: '-1', autocomplete: 'off', 'aria-hidden': 'true' }), err, el('button', { class: 'sx-btn', type: 'submit' }, 'ابعت طلب الحجز'));
      form.addEventListener('submit', async (e) => { e.preventDefault(); err.textContent = ''; const f = new FormData(form); const body = Object.fromEntries(f.entries()); body.i = r.i;
        if (!String(body.name || '').trim()) { err.textContent = 'اكتب الاسم'; return; } if (String(body.phone || '').replace(/\D/g, '').length < 8) { err.textContent = 'اكتب رقم موبايل صحيح'; return; }
        const btn = form.querySelector('button[type=submit]'); btn.disabled = true; btn.textContent = 'جارٍ إرسال الطلب…';
        try { const res = await fetch('/api/intl-request', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'app' }, body: JSON.stringify(body) }); const j = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(dzErrOf(j) || 'حصلت مشكلة، جرّب تاني');
          card.replaceChildren(el('div', { class: 'ib-done' }, el('b', {}, 'وصلنا طلبك ✓'), el('p', {}, `رقم الطلب ${j.code}. فريقنا هيكلمك قريب على ${body.phone} لتأكيد الحجز والمستندات.`)));
        } catch (x) { err.textContent = x.message; btn.disabled = false; btn.textContent = 'ابعت طلب الحجز'; } });
      const card = el('div', { class: 'ib-card' }, el('div', { class: 'ib-price' }, el('small', {}, `${r.from} ← ${r.to} · ${r.country}${r.truck ? ' · ' + r.truck : ''}`), el('b', {}, money(r.price), ' ', el('span', {}, r.currency)), r.note ? el('small', {}, r.note) : null),
        el('div', { class: 'sx-note', style: 'margin-top:6px;font-size:12px' }, 'السعر استرشادي — السعر النهائي بعد تأكيد كتابي.'), el('div', { class: 'ib-acts' }, el('button', { class: 'sx-btn', type: 'button', onclick: () => { form.hidden = false; form.querySelector('input').focus(); } }, 'احجز هذه النقلة')), form);
      return card;
    };
    for (const s of [country, from, to, truck]) s.addEventListener('change', refresh);
    const countries = uniq(all.map(r => r.country)); fill(country, countries, 'اختار الدولة'); if (lock) country.value = lock;
    root.replaceChildren(el('div', { class: 'ib-grid' }, lock ? null : lc, lf, lt, lk), out); refresh();
  }).catch(() => { root.replaceChildren(el('p', { class: 'sx-note' }, 'تعذّر تحميل الأسعار دلوقتي، جرّب تاني بعد شوية.')); });
})();
