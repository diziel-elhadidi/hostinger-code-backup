/* شاشة «تحويلات العملاء» — قناة التحصيل (تحويل بنكي / إنستاباي / فودافون كاش)
   تُعرض داخل داشبورد الموظفين على #/transfers. لا تأكيد تلقائي: كل قرار من الحسابات
   باسم صاحب القرار ووقته، والمبلغ لازم يطابق المستحق قبل التأكيد. */
(function () {
  'use strict';
/* dzLoc (بند تدقيق النصوص ٤ — ١٨ ديسمبر ٢٠٢٦): لغة التنسيق تتبع لغة الواجهة — ar-EG للعربي وen-GB للإنجليزي، والأرقام لاتينية */
if (typeof window !== 'undefined' && !window.dzLoc) window.dzLoc = function () {
  var en = false; try { var p = JSON.parse(localStorage.getItem('dz-prefs') || '{}') || {}; if (p.lang === 'en' || p.lang === 'ar') en = (p.lang === 'en'); else en = (document.documentElement.getAttribute('lang') || '') === 'en'; } catch (e) {}
  return en ? 'en-GB' : 'ar-EG-u-nu-latn';
};

  const H = (t, a, ...k) => window.h(t, a, ...k);
  const api = (p, o) => window.api(p, o);
  const toast = (m, e) => window.toast ? window.toast(m, e) : alert(m);
  const money = (n) => (n == null ? '—' : Number(n).toLocaleString(dzLoc(), { maximumFractionDigits: 2 }) + ' ج.م');
  const tm = (s) => String(s || '').slice(0, 16).replace('T', ' ');
  const badge = (txt, color) => H('span', { style: 'display:inline-block;padding:2px 8px;border-radius:999px;font-size:12px;font-weight:700;background:' + color + '22;color:' + color + ';border:1px solid ' + color + '55' }, txt);
  const CH = ['تحويل بنكي', 'إنستاباي', 'فودافون كاش'];
  const tail = (s) => (s ? '…' + String(s).slice(-4) : '—');   // الرقم الكامل مبيتعرضش في شاشات الموظفين

  // TRANSFERS-SCREEN-ORPHAN: البند بيتضاف من هنا مش من app.js — نفس نمط orderflow.js
  const _addNav = () => { try { if (typeof NAV !== 'undefined' && !NAV.some((x) => x[0] === 'transfers')) NAV.push(['transfers', 'تحويلات العملاء']); } catch (e) { } };
  if (typeof NAV !== 'undefined') _addNav(); else document.addEventListener('DOMContentLoaded', _addNav);
  window.DZ_TRANSFERS = async function (main) {
    main.textContent = '';
    const ui = { tab: 'مستني تأكيد التحويل', showNums: false };
    const box = H('div', {});
    main.append(H('h2', {}, 'تحويلات العملاء'), box);

    const draw = async () => {
      box.textContent = 'جاري التحميل...';
      let d, acc;
      try { d = await api('pay/transfers?status=' + encodeURIComponent(ui.tab)); } catch (e) { box.textContent = ''; box.append(H('div', { class: 'err' }, e.message)); return; }
      try { acc = await api('pay/transfer-accounts'); } catch (e) { acc = { accounts: [], enabled: d.enabled }; }
      box.textContent = '';
      const role = (window.S && S.meta && S.meta.user && S.meta.user.role) || '';
      const canDecide = ['admin', 'executive', 'accountant', 'acc_mgr'].includes(role);

      // شريط الحالة
      box.append(H('div', { class: 'card', style: 'padding:10px;margin:0 0 10px;display:flex;gap:10px;align-items:center;flex-wrap:wrap' },
        H('b', {}, 'حالة القناة: '), d.enabled ? badge('مفتوحة', '#2a9d8f') : badge('مقفولة عن العملاء', '#b3261e'),
        H('span', { class: 'muted' }, d.enabled ? 'العملاء بيشوفوا خيار التحويل في بوابة العميل.' : 'الفلاج مقفول: العملاء لا يرون الخيار. الإدارة فقط تستطيع اختبارها.'),
        role === 'admin' ? H('button', { class: 'btn sm', onclick: async () => { try { await api('pay/transfer-flag', { method: 'POST', body: { enabled: !d.enabled } }); toast(d.enabled ? 'اتقفلت' : 'اتفتحت'); draw(); } catch (e) { toast(e.message, true); } } }, d.enabled ? 'اقفل القناة' : 'افتح القناة') : null,
        H('button', { class: 'btn ghost sm', onclick: () => { ui.showNums = !ui.showNums; draw(); } }, ui.showNums ? 'إخفاء أرقام التحصيل' : 'أرقام التحصيل والحدود (' + (acc.accounts || []).length + ')')));

      // التبويبات
      box.append(H('div', { class: 'bar', style: 'margin:0 0 8px;display:flex;gap:8px;flex-wrap:wrap' },
        ['مستني تأكيد التحويل', 'مدفوع', 'مرفوض', 'all'].map((t) => H('button', { class: 'btn sm' + (ui.tab === t ? '' : ' ghost'), onclick: () => { ui.tab = t; draw(); } }, t === 'all' ? 'الكل' : t))));

      const rows = d.rows || [];
      if (!rows.length) box.append(H('p', { class: 'muted' }, 'لا تحويلات في هذه الحالة.'));
      else box.append(H('table', { class: 'tbl' }, H('thead', {}, H('tr', {}, ['الطلب', 'العميل', 'المبلغ', 'الطريقة', 'رقم التحصيل', 'رقم العملية', 'مرجع التحويل', 'المستحق', 'الفرق', 'الإيصال', 'الحالة', 'الوقت', ''].map((x) => H('th', {}, x)))),
        H('tbody', {}, rows.map((r) => H('tr', {},
          H('td', { dir: 'ltr' }, r.operation),
          H('td', {}, r.party_name || r.party),
          H('td', {}, money(r.amount)),
          H('td', {}, r.channel),
          H('td', { dir: 'ltr' }, tail(r.pay_number)),
          H('td', { dir: 'ltr' }, r.ref_no),
          H('td', { dir: 'ltr' }, r.transfer_ref),
          H('td', {}, money(r.due)),
          H('td', {}, r.diff == null ? '—' : (r.match ? badge('مطابق', '#2a9d8f') : badge(String(r.diff), '#b3261e'))),
          H('td', {}, r.receipt ? H('a', { href: '/api/pay/transfers/' + r.id + '/receipt', target: '_blank', rel: 'noopener' }, 'عرض') : '—'),
          H('td', {}, badge(r.status, r.status === 'مدفوع' ? '#2a9d8f' : r.status === 'مرفوض' ? '#b3261e' : '#a15c00')),
          H('td', { class: 'muted', style: 'font-size:12px' }, tm(r.created_at)),
          H('td', {}, r.status !== 'مستني تأكيد التحويل' ? H('div', { class: 'muted', style: 'font-size:12px' }, (r.decided_by || '') + ' • ' + tm(r.decided_at) + (r.ledger_code ? ' • ' + r.ledger_code : '') + (r.decision_note ? H('div', {}, r.decision_note) : '')) : (canDecide ? [
            H('button', { class: 'btn sm', onclick: () => decide(r, 'confirm') }, 'تأكيد'),
            H('button', { class: 'btn ghost sm', onclick: () => decide(r, 'reject') }, 'رفض')] : H('span', { class: 'muted' }, 'للحسابات بس')))
        )))));

      if (ui.showNums) box.append(numsCard(acc, draw));
    };

    const decide = (r, kind) => {
      const note = H('input', { placeholder: kind === 'confirm' ? 'ملاحظة (اختياري) — مثال: المبلغ مطابق للإيصال' : 'سبب الرفض (إجباري، ٥ حروف على الأقل) — بيتبعت للعميل' });
      const info = H('div', { class: 'muted', style: 'margin:0 0 8px' }, 'الطلب ' + r.operation + ' • ' + (r.party_name || r.party) + ' • المبلغ ' + money(r.amount) + ' • المستحق ' + money(r.due) + (r.match ? ' • المبلغ مطابق' : ' • المبلغ غير مطابق (الفرق ' + (r.diff == null ? '—' : r.diff) + ')'));
      const warn = kind === 'confirm' && !r.match ? H('div', { class: 'err', style: 'padding:8px;margin:0 0 8px;border-radius:8px' }, 'المبلغ غير مطابق للمستحق: سيرفض النظام التأكيد. راجع الإيصال أو ارفض التحويل بسبب مكتوب.') : null;
      const go = async () => {
        try {
          const body = kind === 'confirm' ? { note: note.value } : { reason: note.value };
          await api('pay/transfers/' + r.id + '/' + kind, { method: 'POST', body });
          window.closeModal && window.closeModal();
          toast(kind === 'confirm' ? 'اتأكد التحويل واتسجل في القيود' : 'اترفض التحويل');
          draw();
        } catch (e) { toast(e.message, true); }
      };
      const body = H('div', { class: 'form' }, info, warn, note);
      if (window.modal) window.modal(kind === 'confirm' ? 'تأكيد تحويل ' + r.transfer_ref : 'رفض تحويل ' + r.transfer_ref, body, [H('button', { class: 'btn', onclick: go }, kind === 'confirm' ? 'تأكيد التحويل' : 'رفض التحويل')], 560);
      else if (confirm('تنفيذ؟')) go();
    };

    const numsCard = (acc, refresh) => {
      const list = acc.accounts || [];
      const f = { channel: H('select', {}, CH.map((c) => H('option', { value: c }, c))), holder: H('input', { placeholder: 'اسم صاحب الحساب' }), bank: H('input', { placeholder: 'البنك (للتحويل البنكي)' }), account_no: H('input', { placeholder: 'رقم الحساب / IBAN', dir: 'ltr' }), address: H('input', { placeholder: 'رقم المحفظة أو عنوان إنستاباي', dir: 'ltr' }), daily_limit: H('input', { placeholder: 'حد يومي', type: 'number', dir: 'ltr' }), monthly_limit: H('input', { placeholder: 'حد شهري', type: 'number', dir: 'ltr' }), note: H('input', { placeholder: 'ملاحظة' }) };
      const save = async (id) => {
        try {
          const b = { id, channel: f.channel.value, holder: f.holder.value, bank: f.bank.value, account_no: f.account_no.value, address: f.address.value, daily_limit: f.daily_limit.value, monthly_limit: f.monthly_limit.value, note: f.note.value, active: true };
          await api('pay/transfer-accounts', { method: 'POST', body: b });
          toast('اتحفظ'); refresh();
        } catch (e) { toast(e.message, true); }
      };
      return H('div', { class: 'card', style: 'padding:10px;margin:10px 0 0' },
        H('h3', { style: 'margin:0 0 6px' }, 'أرقام التحصيل والحدود'),
        H('p', { class: 'muted' }, 'كل رقم/حساب له حد يومي وشهري. عند إنشاء التحويل النظام بياخد أول رقم عنده مساحة للمبلغ ويسجله على التحويل، والعدادات بتتحدث في نفس المعاملة. لو مفيش رقم عنده مساحة العميل بيشوف رسالة واضحة بدل ما يتحول لرقم عشوائي.'),
        list.length ? H('table', { class: 'tbl' }, H('thead', {}, H('tr', {}, ['النوع', 'الصاحب', 'البنك', 'الرقم/العنوان', 'حد يومي', 'مستخدم اليوم', 'حد شهري', 'مستخدم الشهر', 'الحالة', ''].map((x) => H('th', {}, x)))),
          H('tbody', {}, list.map((a) => H('tr', {},
            H('td', {}, a.channel), H('td', {}, a.holder || '—'), H('td', {}, a.bank || '—'), H('td', { dir: 'ltr' }, tail(a.address || a.account_no)),
            H('td', {}, a.daily_limit == null ? '—' : money(a.daily_limit)), H('td', {}, money(a.used_today_now || 0)),
            H('td', {}, a.monthly_limit == null ? '—' : money(a.monthly_limit)), H('td', {}, money(a.used_month_now || 0)),
            H('td', {}, a.active ? badge('مفعّل', '#2a9d8f') : badge('موقوف', '#b3261e')),
            H('td', {}, H('button', { class: 'btn ghost sm', onclick: () => { f.channel.value = a.channel; f.holder.value = a.holder || ''; f.bank.value = a.bank || ''; f.account_no.value = a.account_no || ''; f.address.value = a.address || ''; f.daily_limit.value = a.daily_limit == null ? '' : a.daily_limit; f.monthly_limit.value = a.monthly_limit == null ? '' : a.monthly_limit; f.note.value = a.note || ''; } }, 'تحميل في النموذج'),
              H('button', { class: 'btn ghost sm', onclick: async () => { try { await api('pay/transfer-accounts', { method: 'POST', body: { id: a.id, channel: a.channel, holder: a.holder, bank: a.bank, account_no: a.account_no, address: a.address, daily_limit: a.daily_limit, monthly_limit: a.monthly_limit, note: a.note, active: !a.active } }); toast(a.active ? 'اتوقف' : 'اتفعّل'); refresh(); } catch (e) { toast(e.message, true); } } }, a.active ? 'إيقاف' : 'تفعيل')))))) : H('p', { class: 'muted' }, 'لا أرقام مضافة.'),
        H('div', { class: 'form', style: 'margin-top:10px' }, f.channel, f.holder, f.bank, f.account_no, f.address, f.daily_limit, f.monthly_limit, f.note,
          H('button', { class: 'btn', onclick: () => save(null) }, 'إضافة رقم/حساب')));
    };

    await draw();
  };
})();
