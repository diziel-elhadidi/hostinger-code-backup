
/* بند «النهاردة» (١٨ ديسمبر ٢٠٢٦): يوم القاهرة في الواجهة بدل UTC */
if (typeof window !== 'undefined' && !window.dzToday) window.dzToday = function (when) { var d = when ? new Date(when) : new Date(); try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d); } catch (e) { return new Date(d.getTime() + 2 * 3600e3).toISOString().slice(0, 10); } };
// شاشات الإدارة المتقدمة (28 نوفمبر): رحلات خارجية، تغيير الوكلاء، مصفوفة الصلاحيات، النصوص القانونية، والتقارير.
// بتتحمّل قبل app.js وبتستخدم دواله (h, api, S, modal, toast, fail...) وقت التشغيل بس.
var ADV = {};
(function () {
  const BG = { pending: '#FFE699', approved: '#C6EFCE', rejected: '#F8CBAD', done: '#BDD7EE', cancelled: '#D9D9D9', agent_approved: '#C6EFCE', agent_rejected: '#F8CBAD', pending_agent: '#FFE699', published: '#C6EFCE', draft: '#FFE699', superseded: '#D9D9D9' };
  const badge = (key, label) => h('span', { class: 'badge', style: 'background:' + (BG[key] || '#eee') }, label);
  const tbl = (heads, rows, empty) => h('div', { class: 'tblin' }, h('table', {}, h('thead', {}, h('tr', {}, heads.map(x => h('th', {}, x)))), h('tbody', {}, rows.length ? rows : [h('tr', {}, h('td', { colspan: heads.length, class: 'muted' }, empty || 'لا توجد بيانات'))])));
  const money = (v) => v == null ? '—' : Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 });
  const reasonDlg = (title, onOk, required = true) => { const ta = h('textarea', { rows: 3, placeholder: required ? 'السبب (إجباري)' : 'ملاحظة' }); const err = h('div', { class: 'err' });
    modal(title, h('div', {}, ta, err), [h('button', { class: 'btn', onclick: async () => { err.textContent = ''; if (required && ta.value.trim().length < 3) { err.textContent = 'اكتب السبب'; return; } try { await onOk(ta.value.trim()); closeModal(); } catch (e) { err.textContent = e.message || String(e); } } }, 'تأكيد'), h('button', { class: 'btn ghost', onclick: closeModal }, 'إلغاء')]); };
  const canDecide = () => S.meta.user.manager || S.meta.user.role === 'operations';

  // ---------- رحلات خارجية ----------
  ADV.external = async (main) => {
    const [d, mk] = await Promise.all([api('external-trips'), api('external-trips/market')]);
    const act = async (id, what, reason) => { await api(`external-trips/${id}/${what}`, { method: 'POST', body: { reason } }); toast('تم'); ADV.external(main); };
    main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'رحلات خارجية'), h('span', { class: 'sp' }), d.pending ? h('span', { class: 'badge', style: 'background:#FFE699' }, d.pending + ' بتستنى موافقة') : null),
      h('p', { class: 'muted', style: 'margin-top:-6px' }, 'رحلات بيشغّلها مالك أو وكيل خارج ديزل بعد إقرار. الحسابات بينه وبين جهته ومش بتدخل دفاتر ديزل. السعر بيظهر هنا لمراقبة السوق فقط.'),
      tbl(['الكود', 'مقدّم الطلب', 'العربية والسائق', 'الخط', 'الحمولة', 'السعر', 'الحالة', ''], d.trips.map(t => h('tr', {},
        h('td', { dir: 'ltr' }, t.code), h('td', {}, (t.by_name || t.by_party) + (t.kind === 'agent' ? ' (وكيل)' : ' (مالك)')), h('td', {}, t.plate + ' • ' + t.driver_name), h('td', {}, t.from_place + ' ← ' + t.to_place + (t.trip_scope !== 'داخلي' ? ' • ' + t.trip_scope : '')), h('td', {}, t.tons ?? '—'), h('td', {}, money(t.price)), h('td', {}, badge(t.status, t.status_label), t.reject_reason ? h('div', { class: 'muted' }, t.reject_reason) : null),
        h('td', {}, t.status === 'pending' && canDecide() ? [h('button', { class: 'btn sm', onclick: () => act(t.id, 'approve') }, 'اعتماد'), ' ', h('button', { class: 'btn danger sm', onclick: () => reasonDlg('رفض الرحلة الخارجية', (r) => act(t.id, 'reject', r)) }, 'رفض')] : null))), 'لا توجد رحلات خارجية'),
      h('h4', { class: 'set-h' }, 'مراقبة السوق (من الرحلات الخارجية المعتمدة)'),
      tbl(['الخط', 'النوع', 'عدد الرحلات', 'متوسط السعر', 'متوسط السعر للطن (استرشادي)'], mk.routes.map(r => h('tr', {}, h('td', {}, r.from_place + ' ← ' + r.to_place), h('td', {}, r.trip_scope), h('td', {}, r.trips), h('td', {}, money(r.avg_price)), h('td', {}, money(r.avg_per_ton)))), 'لا توجد رحلات معتمدة بسعر بعد'));
  };

  // ---------- تغيير الوكلاء ----------
  ADV.agentchanges = async (main) => {
    const d = await api('agents/changes'); const act = async (id, what, reason) => { await api(`agents/changes/${id}/${what}`, { method: 'POST', body: { reason } }); toast('تم'); ADV.agentchanges(main); };
    main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'طلبات تغيير الوكيل')),
      h('p', { class: 'muted', style: 'margin-top:-6px' }, 'المالك بيطلب بسبب، والوكيل الحالي بيرد بسبب، وقرارك هو النهائي. العربية بتفضل مع وكيلها لحد ما تعتمد.'),
      tbl(['العربية', 'المالك', 'من ← إلى', 'سبب المالك', 'رد الوكيل', 'الحالة', ''], d.changes.map(c => h('tr', {}, h('td', {}, c.plate || c.truck), h('td', {}, c.owner_name), h('td', {}, (c.from_name || c.from_agent) + ' ← ' + (c.to_name || 'من غير وكيل')), h('td', {}, c.reason), h('td', {}, c.agent_reason || (c.expired ? 'المهلة خلصت من غير رد' : '—')), h('td', {}, badge(c.status, c.status_label)),
        h('td', {}, c.can_admin_decide && S.meta.user.manager ? [h('button', { class: 'btn sm', onclick: () => reasonDlg('اعتماد تغيير الوكيل', (r) => act(c.id, 'approve', r)) }, 'اعتماد'), ' ', h('button', { class: 'btn danger sm', onclick: () => reasonDlg('رفض تغيير الوكيل', (r) => act(c.id, 'reject', r)) }, 'رفض')] : null))), 'لا توجد طلبات تغيير'));
  };

  // ---------- مصفوفة الصلاحيات ----------
  ADV.perms = async (main) => {
    const d = await api('permissions'); const roleName = Object.fromEntries(d.roles.map(r => [r.key, r.label]));
    const edit = (e, a) => { const cur = new Set(e.actions[a.key].roles); const cks = d.roles.map(r => { const c = h('input', { type: 'checkbox', checked: cur.has(r.key), disabled: r.key === 'admin' || (a.key === 'del' && !e.actions.del.default.includes(r.key)) }); c.dataset.k = r.key; return h('label', { class: 'chk', style: 'display:block;margin:4px 0' }, c, ' ' + r.label); }); const err = h('div', { class: 'err' });
      modal(`${e.title}: ${a.label}`, h('div', {}, h('p', { class: 'muted' }, 'مدير النظام ما يتشالش من أي صلاحية. الحذف ما بيتوسّعش. الإضافة والتعديل محتاجين العرض.'), cks, err),
        [h('button', { class: 'btn', onclick: async () => { try { const roles = cks.map(l => l.querySelector('input')).filter(c => c.checked).map(c => c.dataset.k); await api('permissions', { method: 'PUT', body: { entity: e.key, action: a.key, roles } }); closeModal(); toast('اتحفظ'); ADV.perms(main); } catch (x) { err.textContent = x.message || String(x); } } }, 'حفظ'), h('button', { class: 'btn ghost', onclick: closeModal }, 'إلغاء')]); };
    const reset = async (e) => { if (!await askConfirm(`رجوع «${e.title}» للافتراضي؟`, 'رجوع')) return; try { await api('permissions/reset', { method: 'POST', body: { entity: e.key } }); toast('رجع للافتراضي'); ADV.perms(main); } catch (x) { fail(x); } };
    main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'مصفوفة الصلاحيات')),
      h('div', { class: 'asst-chk ' + (d.can_edit ? 'ok' : 'warn') }, d.can_edit ? 'انت السوبر أدمن: تقدر تعدّل. أي تعديل بيحتاج تأكيد هوية وبيوصل تنبيه لمديري النظام.' : 'للعرض بس. التعديل لحساب السوبر أدمن (' + d.supers.map(s => s.name || s.username).join('، ') + ').'),
      tbl(['الشاشة', ...d.actions.map(a => a.label), ''], d.entities.map(e => h('tr', {}, h('td', {}, e.title, e.changed ? h('span', { class: 'badge', style: 'background:#FFE699;margin-inline-start:6px' }, 'معدّل') : null, e.locked ? h('span', { class: 'badge', style: 'background:#D9D9D9;margin-inline-start:6px' }, 'ثابت') : null),
        ...d.actions.map(a => h('td', {}, e.actions[a.key] ? [h('div', { class: 'muted', style: 'font-size:12px' }, e.actions[a.key].roles.map(r => roleName[r] || r).join('، ') || '—'), d.can_edit && !e.locked ? h('button', { class: 'btn ghost sm', onclick: () => edit(e, a) }, 'تعديل') : null] : '—')),
        h('td', {}, e.changed && d.can_edit ? h('button', { class: 'btn ghost sm', onclick: () => reset(e) }, 'افتراضي') : null)))));
  };

  // ---------- النصوص القانونية ----------
  ADV.legal = async (main) => {
    const d = await api('legal'); const acc = (await api('legal/accepts')).accepts;
    const form = (doc) => { const kind = h('select', { disabled: !!doc }, Object.entries(d.kinds).map(([k, l]) => h('option', { value: k, selected: doc && doc.kind === k }, l))); const aud = h('select', { disabled: !!doc }, Object.entries(d.audiences).map(([k, l]) => h('option', { value: k, selected: doc && doc.audience === k }, l)));
      const title = h('input', { value: doc ? doc.title : '' }), body = h('textarea', { rows: 12 }, doc ? doc.body : ''), req = h('input', { type: 'checkbox', checked: doc ? doc.required : true }), note = h('input', { value: doc ? doc.note : '', placeholder: 'ملاحظة للمحامي' }); const err = h('div', { class: 'err' });
      modal(doc ? `تعديل مسودة ${doc.kind_label} v${doc.version}` : 'نص جديد (مسودة)', h('div', {}, h('div', { class: 'grid' }, h('div', { class: 'field' }, h('label', {}, 'النوع'), kind), h('div', { class: 'field' }, h('label', {}, 'الجمهور'), aud)), h('div', { class: 'field' }, h('label', {}, 'العنوان'), title), h('div', { class: 'field' }, h('label', {}, 'النص'), body), h('div', { class: 'field' }, h('label', {}, 'ملاحظة'), note), h('label', { class: 'chk' }, req, ' مطلوب الموافقة عليه'), err),
        [h('button', { class: 'btn', onclick: async () => { try { if (doc) await api('legal/' + doc.id, { method: 'PUT', body: { title: title.value, body: body.value, required: req.checked, note: note.value } }); else await api('legal', { method: 'POST', body: { kind: kind.value, audience: aud.value, title: title.value, body: body.value, required: req.checked, note: note.value } }); closeModal(); toast('اتحفظ'); ADV.legal(main); } catch (x) { err.textContent = x.message || String(x); } } }, 'حفظ المسودة'), h('button', { class: 'btn ghost', onclick: closeModal }, 'إلغاء')], 760); };
    const publish = async (doc) => { if (!await askConfirm(`نشر ${doc.kind_label} (${doc.audience_label}) نسخة ${doc.version}؟ هتحل محل النسخة المنشورة، ولو الموافقة مطلوبة هيتطلب من الناس يوافقوا من جديد.`, 'نشر')) return; try { await api(`legal/${doc.id}/publish`, { method: 'POST' }); toast('اتنشر'); ADV.legal(main); } catch (x) { fail(x); } };
    const view = (doc) => modal(`${doc.kind_label} • ${doc.audience_label} • v${doc.version}`, h('div', {}, h('pre', { style: 'white-space:pre-wrap;font-family:inherit' }, doc.body)), [h('button', { class: 'btn ghost', onclick: closeModal }, 'إغلاق')], 760);
    main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'النصوص القانونية'), h('span', { class: 'sp' }), h('button', { class: 'btn gold', onclick: () => form(null) }, '+ نص جديد')),
      h('p', { class: 'muted', style: 'margin-top:-6px' }, 'مفيش نص مكتوب افتراضياً. اكتب كل نص كمسودة، يراجعه المحامي، وبعدين انشره. النسخة المنشورة ما بتتعدّلش (بتعمل نسخة جديدة والقديمة بتفضل محفوظة). ' + (d.enforce ? 'إجبار القبول بعد الدخول: شغّال.' : 'إجبار القبول بعد الدخول: مقفول (تفتحه من الإعدادات بعد ما التطبيقات تتحدّث).')),
      tbl(['النوع', 'الجمهور', 'النسخة', 'الحالة', 'العنوان', ''], d.docs.map(x => h('tr', {}, h('td', {}, x.kind_label), h('td', {}, x.audience_label), h('td', {}, 'v' + x.version), h('td', {}, badge(x.status, x.status_label)), h('td', {}, x.title, x.note ? h('div', { class: 'muted' }, x.note) : null),
        h('td', {}, h('button', { class: 'btn ghost sm', onclick: () => view(x) }, 'عرض'), ' ', x.status === 'draft' ? [h('button', { class: 'btn ghost sm', onclick: () => form(x) }, 'تعديل'), ' ', h('button', { class: 'btn sm', onclick: () => publish(x) }, 'نشر')] : null))), 'لا توجد نصوص'),
      h('h4', { class: 'set-h' }, 'سجل القبول (آخر 500)'),
      tbl(['المستخدم', 'النص', 'النسخة', 'الوقت', 'الطريقة'], acc.map(a => h('tr', {}, h('td', { dir: 'ltr' }, a.username), h('td', {}, d.kinds[a.kind] || a.kind), h('td', {}, 'v' + a.version), h('td', { dir: 'ltr' }, String(a.at || '').slice(0, 16).replace('T', ' ')), h('td', {}, a.via === 'signup' ? 'عند التسجيل' : 'داخل التطبيق'))), 'لسه محدش وافق'));
  };

  // ---------- التقارير: المتوقع والمستحق، التصنيف، تاريخ البارامترات المالية، جدول الحالات ----------
  ADV.reports2 = async (main) => {
    const fin = S.meta.user.finance || S.meta.user.manager;
    const [rp, cl, hs, st] = await Promise.all([fin ? api('reports/expected-vs-due').catch(() => null) : null, null   /* 2026-12-19: /api/classes مالوش route ولا مصدر بيانات في meta — النداء اتشال بدل 404 */, fin ? api('finance-params/history').catch(() => null) : null, ['admin', 'executive'].includes(S.meta.user.role) ? api('states').catch(() => null) : null]);
    const secs = [];
    if (rp) secs.push(h('div', { class: 'panel' }, h('h4', { class: 'set-h' }, 'المتوقع مقابل المستحق (قراءة فقط)'), h('p', { class: 'muted' }, `${rp.trips} رحلة بالجنيه. التقرير ما بيعدّلش أي بيانات.`),
      ...(rp.by_currency && Object.keys(rp.by_currency).length ? [h('p', { class: 'muted' }, 'رحلات بعملات تانية (كل عملة لوحدها، مش مجموعة مع الجنيه):'), tbl(['العملة', 'الطرف', 'المتوقع', 'المستحق', 'المدفوع', 'المتبقي'], Object.entries(rp.by_currency).flatMap(([c, g]) => [['العميل', g.client], ['المالك', g.supplier]].map(([l, s]) => h('tr', {}, h('td', {}, c), h('td', {}, l), h('td', {}, money(s.expected)), h('td', {}, money(s.due)), h('td', {}, money(s.paid)), h('td', {}, money(s.remaining))))))] : []),
      tbl(['', 'المتوقع', 'المستحق', 'المدفوع', 'المتبقي', 'الفجوة (متوقع − مستحق)'], [['العميل', rp.sum.client, rp.gap.client], ['المورد', rp.sum.supplier, rp.gap.supplier]].map(([l, s, g]) => h('tr', {}, h('td', {}, l), h('td', {}, money(s.expected)), h('td', {}, money(s.due)), h('td', {}, money(s.paid)), h('td', {}, money(s.remaining)), h('td', {}, money(g))))),
      h('h4', { class: 'set-h' }, `تنبيهات للمراجعة (${rp.flag_count})`), tbl(['الرحلة', 'النوع', 'السبب', 'الحالة'], rp.flags.map(f => h('tr', {}, h('td', { dir: 'ltr' }, f.operation), h('td', {}, f.kind), h('td', {}, f.why), h('td', {}, f.status))), 'لا توجد تنبيهات')));
    if (cl) { const lv = cl.levels; secs.push(h('div', { class: 'panel' }, h('h4', { class: 'set-h' }, 'التصنيف: نوع الشغل × المستوى'), h('p', { class: 'muted' }, 'للعميل المستوى = ائتمان، ولغيره = تنفيذ. تصنيف داخلي فقط، وما بيغيّرش معاملة حد.'),
      tbl(['نوع الشغل', 'الإجمالي', ...lv], cl.work_classes.map(w => h('tr', {}, h('td', {}, w), h('td', {}, cl.matrix[w].total), ...lv.map(l => h('td', {}, cl.matrix[w][l] || 0))))))); }
    if (hs) secs.push(h('div', { class: 'panel' }, h('h4', { class: 'set-h' }, 'تاريخ تغيير البارامترات المالية'), tbl(['البارامتر', 'القديم', 'الجديد', 'الوقت'], hs.history.map(x => h('tr', {}, h('td', { dir: 'ltr' }, x.key), h('td', { dir: 'ltr' }, x.old === null ? '—' : JSON.stringify(x.old).slice(0, 60)), h('td', { dir: 'ltr' }, JSON.stringify(x.new).slice(0, 60)), h('td', { dir: 'ltr' }, String(x.at).slice(0, 16).replace('T', ' ')))), 'لم يتغيّر شيء بعد')));
    if (st) secs.push(h('div', { class: 'panel' }, h('h4', { class: 'set-h' }, 'جدول الانتقالات الموحّد'), ...Object.entries(st).map(([e, d]) => h('details', {}, h('summary', {}, e + ' (' + d.states.length + ' حالة)'), tbl(['من', 'إلى', 'مين يقدر'], d.moves.map(m => h('tr', {}, h('td', {}, m.from), h('td', {}, m.to), h('td', {}, m.roles.join('، ')))))))));
    main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'التقارير والتصنيف')), ...(secs.length ? secs : [h('p', { class: 'muted' }, 'مفيش تقارير متاحة لدورك.')]));
  };
})();

// ---------- مركز النمو: المحتوى، الحملات، المكافآت، التقرير الأسبوعي، والإعدادات (سوشيال ومكافآت وتأمين وAI) ----------
(function () {
  const MOVES = { idea: ['draft', 'scheduled', 'published', 'cancelled'], draft: ['idea', 'scheduled', 'published', 'cancelled'], scheduled: ['draft', 'published', 'cancelled'], published: [], cancelled: ['idea'] };
  const BGS = { idea: '#E4DFEC', draft: '#FFE699', scheduled: '#BDD7EE', published: '#C6EFCE', cancelled: '#D9D9D9', eligible: '#FFE699', paid: '#C6EFCE', void: '#D9D9D9' };
  const bd = (k, l) => h('span', { class: 'badge', style: 'background:' + (BGS[k] || '#eee') }, l);
  const tb = (heads, rows, empty) => h('div', { class: 'tblin' }, h('table', {}, h('thead', {}, h('tr', {}, heads.map(x => h('th', {}, x)))), h('tbody', {}, rows.length ? rows : [h('tr', {}, h('td', { colspan: heads.length, class: 'muted' }, empty || 'لا توجد بيانات'))])));
  // 2026-12-21 (UJ-GRW-01): الشاشة دي بقت في IIFE تاني مالوش access لـmoney اللي فوق،
  // فكانت بترمي «money is not defined» على تبويب الإحالات. التعريف هنا محلي للبلوك ده.
  const money = (v) => v == null ? '—' : Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 });
  const fld = (l, el) => h('div', { class: 'field' }, h('label', {}, l), el);
  const sel = (opts, val, extra) => h('select', extra || {}, opts.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return h('option', { value: v, selected: String(val ?? '') === String(v) }, l); }));
  const noteDlg = (title, ph, onOk, withLink, extra) => { const ta = h('textarea', { rows: 2, placeholder: ph }); const lk = withLink ? h('input', { dir: 'ltr', placeholder: 'https://...' }) : null; const err = h('div', { class: 'err' });
    modal(title, h('div', {}, extra || null, lk ? fld('رابط المنشور (https)', lk) : null, ta, err), [h('button', { class: 'btn', onclick: async () => { err.textContent = ''; try { await onOk(ta.value.trim(), lk ? lk.value.trim() : ''); closeModal(); } catch (e) { err.textContent = e.message || String(e); } } }, 'تأكيد'), h('button', { class: 'btn ghost', onclick: closeModal }, 'إلغاء')]); };
  const user = () => S.meta.user; const isMgr = () => user().manager; const canRew = () => user().manager || user().finance;
  const canCodes = () => ['admin', 'executive'].includes(user().role);   // UJ-RF-2: إصدار أكواد التسجيل للإدارة

  // ---------- بند ١٥٥: قالب التقرير الأسبوعي ومؤشرات الأداء (S25) ----------
  // القالب المكتوب المعتمد: كل مؤشر بتعريفه ومصدره ومين مسؤول عنه، وبيتعرض في تبويب «التقرير الأسبوعي» نفسه.
  ADV.WEEKLY_TEMPLATE = {
    code: 'S25', version: 'v1', cadence: 'كل يوم أحد قبل ١٢:٠٠', owner: 'مسؤول النمو (أ. سارة)',
    intro: 'صفحة واحدة كل أسبوع: أرقام الأسبوع مقابل اللي قبله، والفرق عن الخطة، وسببه، والقرار المطلوب. الأرقام من الشاشات نفسها، مش تقديرات.',
    sections: [
      { key: 'demand', title: 'الطلب والنمو', rows: [
        { k: 'signups', label: 'تسجيلات جديدة', def: 'حسابات اتعملت خلال الأسبوع (كل الأنواع)', src: 'مركز النمو ← التقرير الأسبوعي · تسجيلات جديدة', owner: 'النمو' },
        { k: 'approved', label: 'تسجيلات معتمدة', def: 'من التسجيلات الجديدة، التي فُعّلت بعد مراجعة المستندات', src: 'مركز النمو ← التقرير الأسبوعي · معتمدة', owner: 'العمليات' },
        { k: 'quoted', label: 'طلبات اتعرض لها سعر', def: 'طلبات وصلت لعرض سعر خلال الأسبوع', src: 'شاشة عروض الأسعار', owner: 'المبيعات' },
        { k: 'agreed', label: 'عروض اتحوّلت لاتفاق', def: 'عروض حالتها «تم الاتفاق» خلال الأسبوع', src: 'شاشة عروض الأسعار', owner: 'المبيعات' }
      ] },
      { key: 'ops', title: 'التشغيل', rows: [
        { k: 'trips', label: 'رحلات اتسلّمت', def: 'رحلات وصلت مرحلة التسليم خلال الأسبوع', src: 'شاشة العمليات', owner: 'التشغيل' },
        { k: 'late', label: 'رحلات متأخرة', def: 'رحلات عدّت ميعاد التسليم المتفق عليه ولسه مفتوحة', src: 'شاشة العمليات · تأخير', owner: 'التشغيل' },
        { k: 'issues', label: 'مشاكل رحلات مفتوحة', def: 'رحلات عليها مشكلة مسجلة لم تُغلق بعد', src: 'لوحة التحكم · مشاكل الرحلات', owner: 'التشغيل' },
        { k: 'cycle', label: 'متوسط زمن الرحلة', def: 'من التحميل للتسليم، بالمتوسط على رحلات الأسبوع', src: 'شاشة العمليات · التواريخ', owner: 'التشغيل' }
      ] },
      { key: 'money', title: 'الفلوس', rows: [
        { k: 'revenue', label: 'إيراد معترف به', def: 'إيراد الأسبوع المعترف به بعد التسليم (غير المتوقع)', src: 'قائمة الدخل', owner: 'المالية' },
        { k: 'margin', label: 'هامش الربح', def: 'الإيراد المعترف به ناقص تكلفة المالك لنفس الرحلات', src: 'قائمة الدخل · تسوية', owner: 'المالية' },
        { k: 'collected', label: 'محصّل من العملاء', def: 'مبالغ دخلت خلال الأسبوع من كشوف العملاء', src: 'كشوف الحسابات · التحصيل', owner: 'المالية' },
        { k: 'overdue', label: 'متأخرات العملاء', def: 'أرصدة عدّت تاريخ الاستحقاق، بتقادم (٣٠ / ٦٠ / ٩٠+)', src: 'تقرير أعمار الديون', owner: 'المالية' }
      ] },
      { key: 'growth', title: 'المحتوى والتسويق', rows: [
        { k: 'published', label: 'منشورات اتنشرت', def: 'محتوى اتسجّل «منشور» خلال الأسبوع على أي قناة', src: 'مركز النمو ← المحتوى', owner: 'النمو' },
        { k: 'views', label: 'مشاهدات', def: 'مجموع المشاهدات المسجّلة على منشورات الأسبوع', src: 'مركز النمو ← المحتوى · الأرقام', owner: 'النمو' },
        { k: 'clicks', label: 'نقرات', def: 'مجموع النقرات المسجّلة على منشورات الأسبوع', src: 'مركز النمو ← المحتوى · الأرقام', owner: 'النمو' },
        { k: 'leads', label: 'عملاء محتملين', def: 'استفسارات/تسجيلات جاية من المحتوى والحملات', src: 'مركز النمو ← الحملات', owner: 'النمو' }
      ] },
      { key: 'quality', title: 'الجودة والشكاوى', rows: [
        { k: 'complaints_new', label: 'شكاوى جديدة', def: 'شكاوى اتفتحت خلال الأسبوع', src: 'شاشة الشكاوى', owner: 'خدمة العملاء' },
        { k: 'complaints_closed', label: 'شكاوى اتقفلت', def: 'شكاوى اتقفلت خلال الأسبوع ومتوسط زمن الإقفال', src: 'شاشة الشكاوى', owner: 'خدمة العملاء' },
        { k: 'incidents', label: 'حوادث', def: 'حوادث أو SOS مسجّلة خلال الأسبوع بالنوع', src: 'سجل السلامة والحوادث', owner: 'السلامة' }
      ] },
      { key: 'next', title: 'الأسبوع الجاي', rows: [
        { k: 'decisions', label: 'قرارات مطلوبة من المالك', def: 'قرار واحد على الأقل لكل رقم بعيد عن الخطة، بالسبب والخيارات', src: 'هذا التقرير', owner: 'النمو' },
        { k: 'risks', label: 'أعلى ٣ مخاطر', def: 'أهم ٣ حاجات ممكن تكسر الأسبوع الجاي، ومعاها الإجراء', src: 'هذا التقرير', owner: 'النمو' }
      ] }
    ]
  };
  // عرض القالب في الشاشة: جدول لكل قسم (المؤشر · التعريف · المصدر · المسؤول) + نسخ نص التقرير
  ADV.weeklyTemplateText = () => {
    const t = ADV.WEEKLY_TEMPLATE, out = [t.code + ' ' + t.version + ' — التقرير الأسبوعي (' + t.cadence + ')', t.intro, ''];
    for (const s of t.sections) { out.push('## ' + s.title); for (const r of s.rows) out.push('- ' + r.label + ': ' + r.def + ' [المصدر: ' + r.src + ' · المسؤول: ' + r.owner + ']'); out.push(''); }
    return out.join('\n');
  };
  ADV.weeklyTemplateNode = () => {
    const t = ADV.WEEKLY_TEMPLATE;
    return h('div', { class: 'panel', id: 'weekly-template' },
      h('h4', { class: 'set-h' }, 'قالب التقرير الأسبوعي (' + t.code + ' ' + t.version + ')'),
      h('p', { class: 'muted' }, t.intro),
      h('p', { class: 'muted' }, 'الوتيرة: ' + t.cadence + ' · المسؤول: ' + t.owner),
      ...t.sections.map(s => h('div', { style: 'margin-top:10px' }, h('b', {}, s.title),
        tb(['المؤشر', 'التعريف', 'المصدر', 'المسؤول'], s.rows.map(r => h('tr', {}, h('td', {}, r.label), h('td', { class: 'muted' }, r.def), h('td', { class: 'muted', style: 'font-size:12px' }, r.src), h('td', {}, r.owner)))))),
      h('div', { class: 'actions', style: 'justify-content:flex-start;gap:8px;margin-top:10px' },
        h('button', { class: 'btn ghost sm', onclick: () => ADV.copy(ADV.weeklyTemplateText()) }, 'انسخ نص القالب')));
  };

  ADV.growth = async (main, tabArg) => {
    const meta = await api('growth/meta'); let tab = tabArg || ADV._gtab || 'content'; ADV._gtab = tab;
    const tabs = [['content', 'المحتوى'], ['campaigns', 'الحملات'], ...(canCodes() ? [['codes', 'أكواد التسجيل']] : []), ...(canRew() ? [['rewards', 'المكافآت']] : []), ...(['admin', 'executive', 'data', 'sales'].includes(user().role) ? [['referrers', 'الإحالات والمستقطبين']] : []), ['channels', 'قنوات الوصول'], ['report', 'التقرير الأسبوعي'], ...(['admin', 'executive'].includes(user().role) ? [['settings', 'إعدادات النمو']] : [])];
    const body = h('div', {}); const bar = h('div', { class: 'optabs', role: 'tablist' }, tabs.map(([k, l]) => h('button', { class: 'optab' + (k === tab ? ' on' : ''), onclick: () => { ADV.growth(main, k); } }, l)));
    main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'مركز النمو')), bar, body);
    const again = () => ADV.growth(main, tab);

    if (tab === 'content') {
      const q = ADV._gq || { status: '', channel: '' }; const d = await api('growth/content' + (q.status || q.channel ? `?status=${q.status}&channel=${encodeURIComponent(q.channel)}` : ''));
      const form = (it) => { const title = h('input', { value: it ? it.title : '' }), ch = sel(meta.channels, it ? it.channel : meta.channels[0], { disabled: !!it }), au = sel(meta.audiences, it ? it.audience : 'الكل'), kd = sel(meta.kinds, it ? it.kind : 'منشور'), sc = h('input', { type: 'datetime-local', value: it && it.scheduled_at ? it.scheduled_at.slice(0, 16) : '' }), cp = h('input', { dir: 'ltr', placeholder: 'CMP-001', value: it ? it.campaign : '' }), bodyEl = h('textarea', { rows: 5 }, it ? it.body : ''), nt = h('input', { value: it ? it.notes : '' });
        const tools = h('div', {}); const nums = ['views', 'clicks', 'leads'].map(k => [k, h('input', { type: 'number', min: 0, value: it ? it.metrics[k] : 0 })]); const err = h('div', { class: 'err' });
        modal(it ? 'تعديل المحتوى' : 'محتوى جديد', h('div', {}, fld('العنوان', title), h('div', { class: 'grid' }, fld('القناة', ch), fld('الجمهور', au), fld('النوع', kd), fld('ميعاد النشر', sc)), fld('الحملة (اختياري)', cp), fld('الكابشن / النص', bodyEl), h('div', { class: 'actions', style: 'justify-content:flex-start;gap:8px;flex-wrap:wrap' }, h('button', { class: 'btn ghost sm', onclick: () => { tools.replaceChildren(ADV.captionsNode(it ? it.channel : ch.value, au.value, (d) => { bodyEl.value = d; }, () => tools.replaceChildren())); } }, 'اقترح كابشن'), h('button', { class: 'btn ghost sm', onclick: () => ADV.copy(bodyEl.value) }, 'انسخ الكابشن'), h('button', { class: 'btn ghost sm', onclick: () => tools.replaceChildren(ADV.designNode({ head: title.value })) }, 'اعمل تصميم')), tools, fld('ملاحظات', nt), h('div', { class: 'grid' }, fld('مشاهدات', nums[0][1]), fld('نقرات', nums[1][1]), fld('عملاء محتملين', nums[2][1])), err),
          [h('button', { class: 'btn', onclick: async () => { try { const b = { title: title.value, audience: au.value, kind: kd.value, scheduled_at: sc.value || null, campaign: cp.value || null, body: bodyEl.value, notes: nt.value }; for (const [k, el] of nums) b[k] = el.value || 0; if (it) { if (it.status === 'published' || it.status === 'cancelled') { for (const k of ['title', 'audience', 'kind', 'scheduled_at', 'campaign', 'body']) delete b[k]; } await api('growth/content/' + it.id, { method: 'PUT', body: b }); } else { b.channel = ch.value; await api('growth/content', { method: 'POST', body: b }); } closeModal(); toast('اتحفظ'); again(); } catch (e) { err.textContent = e.message || String(e); } } }, 'حفظ'), h('button', { class: 'btn ghost', onclick: closeModal }, 'إلغاء')], 760); };
      const move = (it, to) => { const done = async (_n, link) => { await api(`growth/content/${it.id}/status`, { method: 'POST', body: { to, link: link || undefined } }); toast('تم'); again(); }; if (to === 'published') noteDlg('تسجيل النشر', 'ملاحظة (اختياري)', done, true, ADV.publishHelper ? ADV.publishHelper(it, meta.social) : null); else done(); };
      const stLbl = (k) => meta.states[k];
      body.replaceChildren(h('div', { class: 'actions', style: 'justify-content:flex-start;gap:8px;flex-wrap:wrap' }, h('button', { class: 'btn gold', onclick: () => form(null) }, '+ محتوى جديد'),
        sel([['', 'كل الحالات'], ...Object.entries(meta.states)], q.status, { onchange: (e) => { ADV._gq = Object.assign(q, { status: e.target.value }); again(); } }), sel([['', 'كل القنوات'], ...meta.channels.map(c => [c, c])], q.channel, { onchange: (e) => { ADV._gq = Object.assign(q, { channel: e.target.value }); again(); } })),
        h('p', { class: 'muted' }, 'النشر يدوي: بتنشر على القناة بنفسك وبعدين بتسجّل الرابط هنا. الأرقام بتتدخل يدوي.'),
        tb(['العنوان', 'القناة', 'الجمهور', 'الحالة', 'الميعاد', 'الحملة', 'الأرقام', ''], d.items.map(it => h('tr', {}, h('td', {}, it.title, it.link ? h('div', {}, h('a', { href: it.link, target: '_blank', rel: 'noopener', dir: 'ltr' }, 'الرابط')) : null), h('td', {}, it.channel), h('td', {}, it.audience), h('td', {}, bd(it.status, it.status_label)), h('td', { dir: 'ltr' }, (it.scheduled_at || it.published_at || '').slice(0, 16).replace('T', ' ')), h('td', { dir: 'ltr' }, it.campaign || '—'), h('td', {}, `${it.metrics.views} / ${it.metrics.clicks} / ${it.metrics.leads}`),
          h('td', {}, h('button', { class: 'btn ghost sm', onclick: () => form(it) }, 'تعديل'), ' ', MOVES[it.status].map(to => [h('button', { class: 'btn sm' + (to === 'cancelled' ? ' danger' : ' ghost'), onclick: () => move(it, to) }, stLbl(to)), ' '])))), 'لا يوجد محتوى بعد'));
    } else if (tab === 'campaigns') {
      const d = await api('growth/campaigns');
      const form = () => { const nm = h('input'), au = sel(meta.audiences, 'الكل'), ch = sel([['', '—'], ...meta.channels.map(c => [c, c])], ''), sd = h('input', { type: 'date' }), ed = h('input', { type: 'date' }), nt = h('input'); const err = h('div', { class: 'err' });
        modal('حملة جديدة', h('div', {}, fld('اسم الحملة', nm), h('div', { class: 'grid' }, fld('الجمهور', au), fld('القناة', ch), fld('من', sd), fld('إلى', ed)), fld('ملاحظات', nt), err), [h('button', { class: 'btn', onclick: async () => { try { const r = await api('growth/campaigns', { method: 'POST', body: { name: nm.value, audience: au.value, channel: ch.value, start_date: sd.value || null, end_date: ed.value || null, notes: nt.value } }); closeModal(); toast('كود الحملة: ' + r.code); again(); } catch (e) { err.textContent = e.message || String(e); } } }, 'حفظ'), h('button', { class: 'btn ghost', onclick: closeModal }, 'إلغاء')]); };
      body.replaceChildren(h('div', { class: 'actions', style: 'justify-content:flex-start' }, h('button', { class: 'btn gold', onclick: form }, '+ حملة جديدة')), h('p', { class: 'muted' }, 'كود الحملة بيتحط في رابط التسجيل (campaign) فتتحسب التسجيلات لكل حملة.'),
        tb(['الكود', 'الاسم', 'الجمهور', 'القناة', 'الرابط المُتتبَّع', 'مشاهدة الصفحة', 'تسجيلات', 'معتمد', 'تحويل %', 'محتوى', 'مشاهدات', 'عملاء محتملين', ''], d.campaigns.map(c => h('tr', {}, h('td', { dir: 'ltr' }, c.code), h('td', {}, c.name), h('td', {}, c.audience), h('td', {}, c.channel || '—'),
          h('td', {}, h('a', { href: c.link, target: '_blank', rel: 'noopener', dir: 'ltr' }, c.link), ' ', h('button', { class: 'btn ghost sm', onclick: () => { ADV.copy(location.origin + c.link); toast('اتنسخ رابط الحملة'); } }, 'انسخ')),
          h('td', {}, c.stats.landing), h('td', {}, c.stats.signups), h('td', {}, c.stats.approved), h('td', {}, c.stats.landing ? Math.round((c.stats.signups / c.stats.landing) * 1000) / 10 + '%' : '—'),
          h('td', {}, c.stats.content), h('td', {}, c.stats.views), h('td', {}, c.stats.leads), h('td', {}, c.active ? h('button', { class: 'btn ghost sm', onclick: async () => { await api(`growth/campaigns/${c.code}/stop`, { method: 'POST' }); again(); } }, 'إيقاف') : bd('cancelled', 'موقوفة')))), 'لا توجد حملات بعد'));
    } else if (tab === 'channels') {
      // UJ-AQC-1 · UJ-MK-09: القنوات اللي بيوصلوا منها، والتحويل من قناة لعميل — من /api/source-report
      let d = null, err = '';
      try { d = await api('source-report'); } catch (e) { err = e.message || String(e); }
      if (!d) { body.replaceChildren(h('div', { class: 'err' }, err || 'مش قادر أقرا تقرير القنوات')); return; }
      body.replaceChildren(
        h('div', { class: 'asst-chk info' }, 'التحويل = التسجيلات اللي بقى ليها عميل ÷ تسجيلات القناة. القنوات من قايمة واحدة، وأي قيمة برّاها بتتحسب «أخرى» — مش بتختفي.'),
        tb(['القناة', 'طلبات', 'عروض', 'اتفقنا', 'نقلات', 'مبيعات', 'تسجيلات', 'معتمد', 'عملاء', 'تحويل %'],
          d.rows.map(r => h('tr', {}, h('td', {}, r.channel), h('td', {}, r.requests), h('td', {}, r.offers), h('td', {}, r.agreed), h('td', {}, r.ops), h('td', {}, r.money), h('td', {}, r.signups), h('td', {}, r.approved), h('td', {}, r.clients), h('td', {}, r.conv_pct == null ? '—' : r.conv_pct + '%'))).concat([
            h('tr', { style: 'font-weight:800' }, h('td', {}, 'الإجمالي'), h('td', {}, d.total.requests), h('td', {}, d.total.offers), h('td', {}, d.total.agreed), h('td', {}, d.total.ops), h('td', {}, d.total.money), h('td', {}, d.total.signups), h('td', {}, d.total.approved), h('td', {}, d.total.clients), h('td', {}, d.total.conv_pct == null ? '—' : d.total.conv_pct + '%'))]),
          'مفيش بيانات قنوات بعد'));
    } else if (tab === 'codes') {
      // UJ-RF-2: كود مُصدر من الشركة — بيتولّد هنا وبيتبعت بإيد الموظف على واتساب
      const d = await api('growth/codes');
      const show = (c) => modal('كود التسجيل ' + c.code, h('div', {},
        h('p', {}, 'الرقم: ', h('b', { dir: 'ltr' }, c.phone || '—'), ' · النوع: ', c.kind_name || c.kind, ' · ينتهي: ', String(c.expires_at || '').slice(0, 16).replace('T', ' ')),
        h('textarea', { rows: 5, readonly: true, style: 'width:100%', dir: 'rtl' }, c.whatsapp || ''),
        h('p', { class: 'muted' }, 'الكود مربوط بالرقم ده بس، ويتستخدم مرة واحدة. ابعته على واتساب بإيدك.')),
        [h('button', { class: 'btn', onclick: () => { ADV.copy(c.whatsapp || ''); toast('اتنسخ'); } }, 'انسخ نص واتساب'), h('button', { class: 'btn ghost', onclick: closeModal }, 'إغلاق')], 620);
      const form = () => { const kd = sel(Object.entries(d.kind_names).map(([k, l]) => [k, l]), 'driver'), ph = h('input', { type: 'tel', dir: 'ltr', placeholder: '01XXXXXXXXX' }), ag = h('input', { dir: 'ltr', placeholder: 'AG-001 (اختياري)' }), nt = h('input'), err = h('div', { class: 'err' });
        modal('كود تسجيل جديد', h('div', {}, fld('نوع الحساب', kd), fld('رقم الموبايل', ph), fld('الوكيل (اختياري)', ag), fld('ملاحظات', nt), h('p', { class: 'muted' }, 'صلاحية الكود ' + d.ttl_min + ' دقيقة من الإصدار.'), err),
          [h('button', { class: 'btn', onclick: async () => { try { const r = await api('growth/codes', { method: 'POST', body: { kind: kd.value, phone: ph.value, agent: ag.value || null, note: nt.value } }); closeModal(); again(); show(r.code.code ? Object.assign(r.code, { whatsapp: r.whatsapp }) : r); } catch (e) { err.textContent = e.message || String(e); } } }, 'إصدار'), h('button', { class: 'btn ghost', onclick: closeModal }, 'إلغاء')], 560); };
      body.replaceChildren(h('div', { class: 'actions', style: 'justify-content:flex-start' }, h('button', { class: 'btn gold', onclick: form }, '+ كود جديد')), h('p', { class: 'muted' }, d.note),
        tb(['الكود', 'النوع', 'الموبايل', 'الحالة', 'صدر', 'ينتهي', 'بواسطة', ''], d.codes.map(c => h('tr', {}, h('td', { dir: 'ltr' }, c.code), h('td', {}, c.kind_name), h('td', { dir: 'ltr' }, c.phone || '—'), h('td', {}, c.status), h('td', { dir: 'ltr' }, String(c.issued_at || '').slice(0, 16).replace('T', ' ')), h('td', { dir: 'ltr' }, String(c.expires_at || '').slice(0, 16).replace('T', ' ')), h('td', {}, c.issued_by), h('td', {}, c.status_key === 'issued' ? [h('button', { class: 'btn ghost sm', onclick: () => show(c) }, 'نص واتساب'), ' ', h('button', { class: 'btn ghost sm', onclick: async () => { await api('growth/codes/' + c.id + '/renew', { method: 'POST' }); toast('اتجدد'); again(); } }, 'تجديد'), ' ', h('button', { class: 'btn danger sm', onclick: async () => { await api('growth/codes/' + c.id + '/revoke', { method: 'POST' }); toast('اتلغى'); again(); } }, 'إلغاء')] : null))), 'لا توجد أكواد بعد'));
    } else if (tab === 'rewards') {
      const d = await api('growth/rewards'); const act = (r, what) => noteDlg(what === 'pay' ? 'صرف المكافأة رصيد على حساب الطرف' : 'إلغاء المكافأة', 'ملاحظة القرار (إجباري)', async (n) => { await api(`growth/rewards/${r.id}/${what}`, { method: 'POST', body: { note: n } }); toast('تم'); again(); });   // UJ-RF-5: pay = رصيد دائن مش كاش
      body.replaceChildren(h('div', { class: 'asst-chk warn' }, d.rule), h('p', {}, `مستحق: ${d.totals.eligible} • اتصرف: ${d.totals.paid} • العدد: ${d.totals.count}`),
        tb(['المُحيل', 'المُحال', 'النوع', 'النقلة المقفولة', 'القيمة', 'الحالة', 'ملاحظة', ''], d.rewards.map(r => h('tr', {}, h('td', {}, r.referrer), h('td', { dir: 'ltr' }, r.referred), h('td', {}, r.referred_kind), h('td', { dir: 'ltr' }, r.trip), h('td', {}, r.amount), h('td', {}, bd(r.status, r.status_label)), h('td', {}, r.note), h('td', {}, r.status === 'eligible' && isMgr() ? [h('button', { class: 'btn sm', onclick: () => act(r, 'redeem') }, 'صرف رصيد'), ' ', h('button', { class: 'btn danger sm', onclick: () => act(r, 'void') }, 'إلغاء')] : null))), 'لا توجد مكافآت مستحقة بعد'));
    } else if (tab === 'referrers') {
      const d = await api('growth/referrers');
      const rows = (d.referrers || []).map(r => h('tr', {}, h('td', {}, r.referrer), h('td', { dir: 'ltr' }, r.code), h('td', {}, r.brought), h('td', {}, r.brought_test), h('td', {}, r.active), h('td', {}, r.trips), h('td', {}, money(r.eligible_value)), h('td', {}, money(r.paid_value))));
      const kids = [];
      (d.referrers || []).forEach(r => (r.accounts || []).forEach(a => kids.push(h('tr', {}, h('td', {}, r.referrer), h('td', { dir: 'ltr' }, a.account), h('td', {}, a.kind), h('td', { dir: 'ltr' }, String(a.joined || '').slice(0, 10)), h('td', {}, a.active ? 'نشط' : 'لم يتم بعد'), h('td', {}, a.closed_trips), h('td', {}, a.rewards.count), h('td', {}, money(a.rewards.amount))))));
      body.replaceChildren(
        h('p', { class: 'muted' }, d.rule),
        h('p', {}, `المستقطبين: ${d.totals.referrers} • جابوا: ${d.totals.brought} (تجربة: ${d.totals.brought_test}) • نشطين: ${d.totals.active} • رحلات مقفولة: ${d.totals.trips} • مستحق: ${money(d.totals.eligible_value)} • اتصرف: ${money(d.totals.paid_value)}`),
        tb(['المستقطب', 'الكود', 'جاب', 'منهم تجربة', 'نشطين', 'رحلات مقفولة', 'مستحق', 'اتصرف'], rows, 'لا يوجد مستقطبون بعد'),
        h('h4', { class: 'set-h' }, 'كل مستقطب جاب مين ونشاطه'),
        tb(['المستقطب', 'الحساب', 'النوع', 'انضم', 'نشط', 'رحلات مقفولة', 'مكافآت', 'قيمة'], kids, 'لا توجد حسابات'),
        // UJ-RF-9: تقرير الإحالات لكل قناة — التجميع جاي من referral.byChannel في /api/growth/referrers
        h('h4', { class: 'set-h' }, 'قنوات الوصول'),
        tb(['القناة', 'المصدر', 'العدد', 'الرحلات', 'مكافآت', 'المبلغ'], (d.channels || []).map(c => h('tr', {}, h('td', {}, c.channel || '—'), h('td', {}, c.via || '—'), h('td', {}, c.accounts), h('td', {}, c.trips), h('td', {}, c.reward_count), h('td', {}, money(c.reward_value)))), 'لا توجد إحالات مسجّلة بعد'),
        d.removal ? h('div', { class: 'asst-chk warn' }, `بند الإزالة (${d.removal.code} · ${d.removal.decided_on}): ${d.removal.title} — ${d.removal.removed_after}`) : null);
    } else if (tab === 'report') {
      const to = h('input', { type: 'date', value: ADV._gto || new Date().toISOString().slice(0, 10) }); const box = h('div', {});
      const load = async () => { ADV._gto = to.value; const r = await api('growth/report?to=' + to.value); box.replaceChildren(h('p', { class: 'muted' }, `من ${r.from} إلى ${r.to}. ${r.note}`), h('p', {}, `تسجيلات جديدة: ${r.signups.new} • معتمدة: ${r.signups.approved}`),
        tb(['القناة', 'محتوى', 'منشور', 'مشاهدات', 'نقرات', 'عملاء محتملين'], Object.entries(r.by_channel).map(([c, x]) => h('tr', {}, h('td', {}, c), h('td', {}, x.items), h('td', {}, x.published), h('td', {}, x.views), h('td', {}, x.clicks), h('td', {}, x.leads))), 'لا يوجد محتوى في هذا الأسبوع'),
        h('h4', { class: 'set-h' }, 'الحملات النشطة'), tb(['الكود', 'الاسم', 'تسجيلات', 'معتمد', 'مشاهدات', 'عملاء محتملين'], r.campaigns.map(c => h('tr', {}, h('td', { dir: 'ltr' }, c.code), h('td', {}, c.name), h('td', {}, c.signups), h('td', {}, c.approved), h('td', {}, c.views), h('td', {}, c.leads))), 'لا توجد حملات نشطة')); };
      body.replaceChildren(ADV.weeklyTemplateNode(), h('div', { class: 'actions', style: 'justify-content:flex-start;gap:8px' }, h('label', {}, 'آخر 7 أيام لحد: '), to, h('button', { class: 'btn', onclick: load }, 'اعرض')), box); await load();
    } else if (tab === 'settings') {
      const st = S.meta.settings; const so = meta.social; const err = h('div', { class: 'err' });
      const soc = Object.fromEntries(['facebook', 'instagram', 'tiktok', 'youtube', 'linkedin', 'whatsapp'].map(k => [k, h('input', { dir: 'ltr', placeholder: 'https://...', value: so[k] || '' })]));
      const rv = h('input', { type: 'number', min: 0, value: meta.rewards.value }), re = h('input', { type: 'checkbox', checked: meta.rewards.enabled });
      const im = sel([['off', 'مقفول'], ['optional', 'اختياري على الرحلة'], ['all_from_profit', 'كل الرحلات من الأرباح']], st.cargo_insurance_mode || 'off'), ir = h('input', { type: 'number', step: '0.01', min: 0, value: st.cargo_insurance_rate_pct || 0 }), ic = h('input', { value: st.cargo_insurance_company || '' });
      const ae = h('input', { type: 'checkbox', checked: meta.ai.enabled, disabled: user().role !== 'admin' }), ab = h('input', { type: 'number', min: 0, value: meta.ai.monthly_budget_egp });
      const rp = h('input', { type: 'number', min: 0, max: 100, step: '0.1', value: st.referral_pct == null ? 5 : st.referral_pct });   // REFERRAL-RETURN: نسبة عائد الإحالة من صافي ديزل
      const save = async () => { err.textContent = ''; try { const b = { social_links: Object.fromEntries(Object.entries(soc).map(([k, el]) => [k, el.value])), rewards_enabled: re.checked, reward_referral_value: rv.value || 0, referral_pct: rp.value === '' ? 5 : rp.value, cargo_insurance_mode: im.value, cargo_insurance_rate_pct: ir.value || 0, cargo_insurance_company: ic.value }; if (user().role === 'admin') { b.ai_agents_enabled = ae.checked; b.ai_monthly_budget_egp = ab.value || 0; } await api('settings', { method: 'PUT', body: b }); S.meta.settings.cargo_insurance_mode = im.value; S.meta.settings.cargo_insurance_rate_pct = +ir.value; S.meta.settings.cargo_insurance_company = ic.value; toast('اتحفظ'); } catch (e) { err.textContent = e.message || String(e); } };
      body.replaceChildren(h('div', { class: 'panel' }, h('h4', { class: 'set-h' }, 'حسابات السوشيال (روابط https)'), h('div', { class: 'grid' }, Object.entries(soc).map(([k, el]) => fld(k, el)))),
        h('div', { class: 'panel' }, h('h4', { class: 'set-h' }, 'المكافآت والإحالات'), h('p', { class: 'muted' }, 'المكافأة بتتسجل على كل رحلة مقفولة للمُحال، ومكافأة واحدة على النقلة. القيمة صفر لحد بعد الدخل.'), h('div', { class: 'grid' }, fld('قيمة مكافأة الإحالة (ج)', rv), fld('نسبة عائد الإحالة % (من صافي ديزل)', rp), h('label', { class: 'chk' }, re, ' تسجيل المكافآت شغّال'))),
        h('div', { class: 'panel' }, h('h4', { class: 'set-h' }, 'تأمين البضاعة'), h('p', { class: 'muted' }, 'ديزل بتتفق مع شركة التأمين. على العميل: القسط بيتحصّل كما هو. من الأرباح: بيخصم من هامش الرحلة. النسبة بتقترح القسط (قيمة البضاعة × النسبة).'), h('div', { class: 'grid' }, fld('الوضع', im), fld('النسبة %', ir), fld('شركة التأمين', ic))),
        user().role === 'admin' ? h('div', { class: 'panel' }, h('h4', { class: 'set-h' }, 'وكلاء الذكاء الاصطناعي'), h('p', { class: 'muted' }, 'مقفول حتى ما بعد الدخل. تفعيله لمدير النظام مع تنبيه. لا يوجد وكيل ذكي مبني بعد.'), h('div', { class: 'grid' }, h('label', { class: 'chk' }, ae, ' مفعّل'), fld('ميزانية شهرية (ج)', ab))) : null,
        err, h('button', { class: 'btn', onclick: save }, 'حفظ الإعدادات'));
    }
  };
})();

// ---------- الإيميلات (إرسال بإيميل الموظف) + أدوات المحتوى (كابشن وتصميم ونشر) ----------
(function () {
  const fld = (l, el) => h('div', { class: 'field' }, h('label', {}, l), el);
  const tb = (heads, rows, empty) => h('div', { class: 'tblin' }, h('table', {}, h('thead', {}, h('tr', {}, heads.map(x => h('th', {}, x)))), h('tbody', {}, rows.length ? rows : [h('tr', {}, h('td', { colspan: heads.length, class: 'muted' }, empty || 'لا توجد بيانات'))])));
  const copy = async (text) => { try { await navigator.clipboard.writeText(text); toast('اتنسخ'); } catch { const ta = h('textarea', {}, text); document.body.append(ta); ta.select(); try { document.execCommand('copy'); toast('اتنسخ'); } catch { toast('انسخ يدوي', true); } ta.remove(); } };

  // ----- نافذة إرسال إيميل: بتستخدم من أي شاشة -----
  ADV.compose = async (o = {}) => {
    const t = await api('email/templates'); const err = h('div', { class: 'err' });
    const to = h('input', { dir: 'ltr', type: 'email', placeholder: 'client@example.com', value: o.to || '' }), sj = h('input', { value: o.subject || '' }), bd = h('textarea', { rows: 9 }, o.body || '');
    const tpl = h('select', { onchange: async (e) => { if (!e.target.value) return; try { const r = await api('email/render', { method: 'POST', body: { template: e.target.value, name: o.name || '' } }); sj.value = r.subject; bd.value = r.body; } catch (x) { err.textContent = x.message; } } }, [h('option', { value: '' }, '— اختر قالب —')].concat(t.templates.map(x => h('option', { value: x.key }, x.title))));
    const mk = h('input', { type: 'checkbox' }), fu = h('select', {}, [['', 'من غير متابعة'], ['1', 'متابعة بعد يوم'], ['3', 'متابعة بعد 3 أيام'], ['7', 'متابعة بعد أسبوع']].map(([v, l]) => h('option', { value: v }, l)));
    modal('إرسال إيميل', h('div', {}, t.has_email ? null : h('div', { class: 'asst-chk warn' }, 'يجب تسجيل إيميلك الشخصي في ملفك (إدارة المستخدمين) ليصلك الرد.'),
      h('p', { class: 'muted' }, `بيتبعت بإيميل الشركة، والرد بيوصل لإيميلك. استخدمت ${t.used_today} من ${t.limit} النهارده.`), fld('المستلم', to), fld('قالب', tpl), fld('العنوان', sj), fld('النص', bd),
      h('label', { class: 'chk' }, mk, ' رسالة تسويقية (تُضاف روابط إلغاء الاشتراك، ويُمنع أي ادعاء غير مثبت)'), fld('متابعة', fu), err),
      [h('button', { class: 'btn', onclick: async () => { err.textContent = ''; try { const r = await api('email/send', { method: 'POST', body: { to: to.value, subject: sj.value, body: bd.value, entity: o.entity, ref: o.ref, marketing: mk.checked, follow_up_days: fu.value || undefined } }); closeModal(); toast('اتبعت' + (r.task ? ' ومهمة المتابعة اتعملت' : '')); if (o.after) o.after(); } catch (e) { err.textContent = e.message || String(e); } } }, 'إرسال'), h('button', { class: 'btn ghost', onclick: closeModal }, 'إلغاء')], 720);
  };

  // ----- صفحة الإيميلات: سجل + إعدادات للإدارة -----
  ADV.mail = async (main) => {
    const [t, lg] = await Promise.all([api('email/templates'), api('email/log')]); const isMgr = S.meta.user.manager;
    const secs = [h('div', { class: 'head' }, h('h2', {}, 'الإيميلات'), h('span', { class: 'sp' }), h('button', { class: 'btn gold', onclick: () => ADV.compose({ after: () => ADV.mail(main) }) }, '+ إيميل جديد')),
      h('p', { class: 'muted', style: 'margin-top:-6px' }, 'كل موظف بيبعت بإيميل الشركة والرد بيوصل لإيميله الشخصي. النظام مابيقراش صناديق الموظفين. كل رسالة بتتسجّل هنا.'),
      t.has_email ? null : h('div', { class: 'asst-chk warn' }, 'بريدك الشخصي غير مسجّل. اطلب من مدير النظام إضافته في إدارة المستخدمين.'),
      tb(['الوقت', 'من', 'إلى', 'العنوان', 'النوع', 'الحالة'], lg.log.map(r => h('tr', {}, h('td', { dir: 'ltr' }, String(r.at).slice(0, 16).replace('T', ' ')), h('td', {}, r.by_user), h('td', { dir: 'ltr' }, r.to_addr), h('td', {}, r.subject), h('td', {}, r.marketing ? 'تسويقي' : 'عادي'), h('td', {}, r.status === 'sent' ? 'اتبعت' : 'فشل' + (r.error ? ': ' + r.error : '')))), 'لم يُرسل أي إيميل بعد')];
    if (['admin', 'executive'].includes(S.meta.user.role)) {
      const lim = h('input', { type: 'number', min: 1, max: 500, value: t.limit }), esc = h('input', { type: 'number', min: 1, max: 60, value: (S.meta.settings && S.meta.settings.task_escalate_days) || 3 }), ft = h('input', { value: (S.meta.settings && S.meta.settings.email_footer) || '', placeholder: 'إذا لم تكن تريد أن تصلك رسائل منّا مرة أخرى: {unsub}' }); const err = h('div', { class: 'err' });
      let tpls = JSON.parse(JSON.stringify(t.templates)); const list = h('div', {});
      const draw = () => list.replaceChildren(...tpls.map((x, i) => h('div', { class: 'panel', style: 'padding:10px;margin:8px 0' }, h('div', { class: 'grid' }, fld('المفتاح', h('input', { value: x.key, dir: 'ltr', oninput: (e) => { x.key = e.target.value.trim().toLowerCase(); } })), fld('الاسم', h('input', { value: x.title, oninput: (e) => { x.title = e.target.value; } })), fld('العنوان', h('input', { value: x.subject, oninput: (e) => { x.subject = e.target.value; } }))), fld('النص (المتغيرات: {name} {company} {me} {phone})', h('textarea', { rows: 5, oninput: (e) => { x.body = e.target.value; } }, x.body)), h('button', { class: 'btn danger sm', onclick: () => { tpls.splice(i, 1); draw(); } }, 'حذف القالب'))));
      draw();
      secs.push(h('div', { class: 'panel' }, h('h4', { class: 'set-h' }, 'إعدادات الإيميل والمتابعة'), h('div', { class: 'grid' }, fld('الحد اليومي لكل موظف', lim), fld('أيام تصعيد المهام المتأخرة للمدير', esc)), fld('ذيل الرسائل التسويقية (يجب أن يحتوي على {unsub})', ft),
        h('h4', { class: 'set-h' }, 'قوالب الإيميل'), list, h('div', { class: 'actions', style: 'justify-content:flex-start' }, h('button', { class: 'btn ghost', onclick: () => { tpls.push({ key: 'new_' + (tpls.length + 1), title: 'قالب جديد', subject: 'عنوان الرسالة', body: 'السلام عليكم {name}،\n\n...\n\n{me}' }); draw(); } }, 'إضافة قالب'), h('button', { class: 'btn', onclick: async () => { err.textContent = ''; try { await api('settings', { method: 'PUT', body: { email_daily_limit: lim.value, task_escalate_days: esc.value, email_footer: ft.value, email_templates: tpls } }); toast('اتحفظ'); ADV.mail(main); } catch (e) { err.textContent = e.message || String(e); } } }, 'حفظ')), err,
        h('p', { class: 'muted' }, 'ملخص المهام اليومي وتصعيد المهام المتأخرة بيتفعّلوا من صفحة الأتمتة.')));
      if (isMgr) api('email/optout').then(o => { if (o.list.length) secs.push(h('div', { class: 'panel' }, h('h4', { class: 'set-h' }, 'ألغوا الاشتراك (' + o.list.length + ')'), tb(['الإيميل', 'التاريخ'], o.list.map(x => h('tr', {}, h('td', { dir: 'ltr' }, x.email), h('td', { dir: 'ltr' }, String(x.at).slice(0, 10))))))), main.replaceChildren(...secs); }).catch(() => {});
    }
    main.replaceChildren(...secs.filter(Boolean));
  };

  // ----- اقتراح كابشن من قوالب -----
  ADV.captionsNode = (channel, audience, onPick, onClose) => {
    const au = h('select', {}, ['عميل', 'سائق', 'مالك', 'وكيل', 'الكل'].map(x => h('option', { value: x, selected: x === (audience || 'الكل') }, x))), tp = h('select', {}, ['تعريف بالخدمة', 'طلب نقل', 'تسجيل', 'نصيحة'].map(x => h('option', { value: x }, x))); const box = h('div', {});
    const load = async () => { try { const r = await api('growth/draft', { method: 'POST', body: { channel, audience: au.value, topic: tp.value } }); box.replaceChildren(h('p', { class: 'muted' }, r.note), ...r.drafts.map(d => h('div', { class: 'panel', style: 'padding:10px;margin:8px 0;white-space:pre-wrap' }, d, h('div', { class: 'actions', style: 'justify-content:flex-start;margin-top:8px' }, h('button', { class: 'btn sm', onclick: () => { onPick(d); if (onClose) onClose(); } }, 'استخدمه'), h('button', { class: 'btn ghost sm', onclick: () => copy(d) }, 'انسخ'))))); } catch (e) { box.replaceChildren(h('div', { class: 'err' }, e.message || String(e))); } };
    au.onchange = tp.onchange = load; const node = h('div', { class: 'panel', style: 'padding:10px;margin:8px 0' }, h('h4', { class: 'set-h' }, 'اقتراح كابشن (' + channel + ')'), h('div', { class: 'grid' }, fld('الجمهور', au), fld('الموضوع', tp)), box, onClose ? h('button', { class: 'btn ghost sm', onclick: onClose }, 'إخفاء') : null); load(); return node;
  };

  // ----- مولّد التصميمات: كانفاس في المتصفح، بالهوية، وتنزيل PNG -----
  ADV.designNode = (o = {}) => {
    const SIZES = { 'منشور مربع': [1080, 1080], 'منشور طولي': [1080, 1350], 'قصة / ريلز': [1080, 1920], 'غلاف يوتيوب': [2560, 1440], 'غلاف فيسبوك': [1640, 624] };
    const THEMES = { 'كحلي': ['#0B2240', '#16406e', '#ffffff', '#f2c230'], 'ذهبي': ['#f2c230', '#e0a100', '#0B2240', '#0B2240'], 'فاتح': ['#F3F8FA', '#dcebf2', '#0B2240', '#1fa855'] };
    const head = h('input', { value: o.head || 'هل تحتاج نقل شحنة؟' }), sub = h('input', { value: o.sub || 'أرسل من أين إلى أين ونوع البضاعة، وسنرد عليك بالسعر' }), cta = h('input', { value: o.cta || 'كلمنا على واتساب' });
    const size = h('select', {}, Object.keys(SIZES).map(k => h('option', { value: k }, k))), theme = h('select', {}, Object.keys(THEMES).map(k => h('option', { value: k }, k))); const cv = h('canvas', { style: 'max-width:100%;border:1px solid #ccc;border-radius:8px' });
    const logo = new Image(); logo.src = '/img/logo-light-v2.png'; let logoOk = false; logo.onload = () => { logoOk = true; draw(); };
    const wrap = (ctx, text, maxW) => { const words = String(text).split(/\s+/); const lines = []; let cur = ''; for (const w of words) { const t = cur ? cur + ' ' + w : w; if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; } if (cur) lines.push(cur); return lines; };
    const draw = () => { const [W, H] = SIZES[size.value]; const [c1, c2, fg, ac] = THEMES[theme.value]; cv.width = W; cv.height = H; const ctx = cv.getContext('2d'); const g = ctx.createLinearGradient(0, 0, W, H); g.addColorStop(0, c1); g.addColorStop(1, c2); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      const u = Math.min(W, H) / 1080; ctx.direction = 'rtl'; ctx.textAlign = 'right'; const px = W - 90 * u, maxW = W - 180 * u; ctx.fillStyle = ac; ctx.fillRect(W - 90 * u - 120 * u, 110 * u, 120 * u, 10 * u);
      ctx.fillStyle = fg; ctx.font = `700 ${96 * u}px Tahoma, Arial, sans-serif`; let y = 240 * u; for (const l of wrap(ctx, head.value, maxW)) { ctx.fillText(l, px, y); y += 120 * u; }
      ctx.font = `400 ${52 * u}px Tahoma, Arial, sans-serif`; ctx.globalAlpha = .92; y += 20 * u; for (const l of wrap(ctx, sub.value, maxW)) { ctx.fillText(l, px, y); y += 74 * u; } ctx.globalAlpha = 1;
      const bh = 140 * u; ctx.fillStyle = ac; ctx.fillRect(0, H - bh, W, bh); ctx.fillStyle = theme.value === 'ذهبي' ? '#fff' : '#0B2240'; ctx.fillStyle = THEMES[theme.value][0] === '#f2c230' ? '#0B2240' : '#0B2240'; ctx.font = `700 ${54 * u}px Tahoma, Arial, sans-serif`; ctx.textAlign = 'right'; ctx.fillText(cta.value, W - 90 * u, H - bh / 2 + 18 * u);
      if (logoOk) { const lh = 90 * u, lw = lh * (logo.width / logo.height); ctx.drawImage(logo, 90 * u, H - bh / 2 - lh / 2, lw, lh); } else { ctx.textAlign = 'left'; ctx.fillText('ديزل', 90 * u, H - bh / 2 + 18 * u); } };
    for (const el of [head, sub, cta, size, theme]) { el.oninput = el.onchange = draw; }
    const dl = () => { draw(); const a = h('a', { download: `diziel-${size.value.replace(/\s|\//g, '-')}.png`, href: cv.toDataURL('image/png') }); document.body.append(a); a.click(); a.remove(); };
    const node = h('div', { class: 'panel', style: 'padding:10px;margin:8px 0' }, h('h4', { class: 'set-h' }, 'مولّد التصميمات'), h('p', { class: 'muted' }, 'تصميم بالهوية بيتولّد في المتصفح. اكتب النص وانزّل الصورة. الصور الحقيقية من شغلك بترفعها إنت على القناة. راجع النص قبل النشر.'), h('div', { class: 'grid' }, fld('العنوان', head), fld('السطر التاني', sub), fld('زر الدعوة', cta), fld('المقاس', size), fld('اللون', theme)), h('div', { style: 'text-align:center;margin-top:8px' }, cv), h('div', { class: 'actions', style: 'justify-content:flex-start;margin-top:8px' }, h('button', { class: 'btn sm', onclick: dl }, 'نزّل PNG'))); draw(); return node;
  };
  ADV.design = (o = {}) => modal('مولّد التصميمات', ADV.designNode(o), [h('button', { class: 'btn ghost', onclick: closeModal }, 'إغلاق')], 760);
  ADV.copy = copy;

  // ----- مساعد النشر: قايمة تحقق ورابط فتح القناة -----
  const OPEN = { 'فيسبوك': 'https://www.facebook.com/', 'إنستجرام': 'https://www.instagram.com/', 'تيك توك': 'https://www.tiktok.com/upload', 'يوتيوب': 'https://studio.youtube.com/', 'لينكدإن': 'https://www.linkedin.com/feed/', 'واتساب': 'https://web.whatsapp.com/', 'الموقع': '/staff/' };
  const SOC_KEY = { 'فيسبوك': 'facebook', 'إنستجرام': 'instagram', 'تيك توك': 'tiktok', 'يوتيوب': 'youtube', 'لينكدإن': 'linkedin', 'واتساب': 'whatsapp' };
  ADV.publishHelper = (it, social) => { const url = (social && social[SOC_KEY[it.channel]]) || OPEN[it.channel] || '#';
    const checks = ['النص اتراجع (مفيش أرقام أو ادعاءات مش مثبتة)', 'الصورة أو الفيديو من شغل حقيقي أو من التصميم', 'الرابط أو رقم التواصل صح', 'المحتوى مناسب للجمهور: ' + it.audience];
    return h('div', {}, h('div', { class: 'actions', style: 'justify-content:flex-start;gap:8px;flex-wrap:wrap' }, h('button', { class: 'btn ghost sm', onclick: () => copy(it.body || it.title) }, 'انسخ الكابشن'), h('a', { class: 'btn ghost sm', href: url, target: '_blank', rel: 'noopener' }, 'افتح ' + it.channel), h('button', { class: 'btn ghost sm', onclick: () => ADV.design({ head: it.title }) }, 'اعمل تصميم')),
      h('div', { class: 'panel', style: 'padding:8px;margin:8px 0' }, checks.map(c => h('label', { class: 'chk', style: 'display:block' }, h('input', { type: 'checkbox' }), ' ' + c))), h('p', { class: 'muted' }, 'انشر على القناة بنفسك وبعدين سجّل رابط المنشور هنا.')); };
})();

// ---------- الـ IT: لوحة صحة النظام + البلاغات التقنية + مهام الـ IT ----------
(function () {
  const BGI = { new: '#FFE699', in_progress: '#BDD7EE', waiting: '#E4DFEC', resolved: '#C6EFCE', closed: '#D9D9D9' };
  const PR = { 'عاجل': '#F8CBAD', 'عالي': '#FFE699', 'متوسط': '#DDEBF7', 'منخفض': '#EDEDED' };
  const fld = (l, el) => h('div', { class: 'field' }, h('label', {}, l), el);
  const tb = (heads, rows, empty) => h('div', { class: 'tblin' }, h('table', {}, h('thead', {}, h('tr', {}, heads.map(x => h('th', {}, x)))), h('tbody', {}, rows.length ? rows : [h('tr', {}, h('td', { colspan: heads.length, class: 'muted' }, empty || 'لا توجد بيانات'))])));
  const stat = (n, l, bad) => h('div', { class: 'panel', style: 'padding:10px 14px;min-width:120px;text-align:center' + (bad ? ';border-color:#c0392b' : '') }, h('div', { style: 'font-size:26px;font-weight:700' + (bad ? ';color:#c0392b' : '') }, n), h('div', { class: 'muted' }, l));
  const flag = (ok, good, bad) => h('div', { class: 'asst-chk ' + (ok ? 'ok' : 'warn') }, ok ? good : bad);
  const nextStates = { new: ['in_progress', 'waiting', 'resolved'], in_progress: ['waiting', 'resolved'], waiting: ['in_progress', 'resolved'], resolved: ['in_progress', 'closed'], closed: [] };

  ADV.it = async (main, tabArg) => {
    const meta = await api('it/meta'); let tab = tabArg || ADV._ittab || (meta.is_it ? 'board' : 'tickets'); if (!meta.is_it && tab === 'board') tab = 'tickets'; ADV._ittab = tab;
    const tabs = [...(meta.is_it ? [['board', 'لوحة الـ IT']] : []), ['tickets', meta.is_it ? 'كل البلاغات' : 'بلاغاتي'], ...(meta.is_it ? [['mine', 'بلاغات مسندة لي']] : [])];
    const body = h('div', {}); const bar = h('div', { class: 'optabs', role: 'tablist' }, tabs.map(([k, l]) => h('button', { class: 'optab' + (k === tab ? ' on' : ''), onclick: () => ADV.it(main, k) }, l)));
    main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'الـ IT والبلاغات التقنية'), h('span', { class: 'sp' }), h('button', { class: 'btn gold', onclick: () => newTicket() }, '+ بلاغ تقني')), bar, body);
    const again = () => ADV.it(main, tab);
    const newTicket = () => { const ti = h('input'), bd = h('textarea', { rows: 5, placeholder: 'اوصف المشكلة: بتحصل فين؟ إمتى؟ إيه اللي بيظهر؟' }), ct = h('select', {}, meta.categories.map(c => h('option', { value: c }, c))), pr = h('select', {}, meta.priorities.map(c => h('option', { value: c, selected: c === 'متوسط' }, c))); const err = h('div', { class: 'err' });
      modal('بلاغ تقني جديد', h('div', {}, fld('عنوان المشكلة', ti), h('div', { class: 'grid' }, fld('التصنيف', ct), fld('الأولوية', pr)), fld('الوصف', bd), err), [h('button', { class: 'btn', onclick: async () => { try { const r = await api('it/tickets', { method: 'POST', body: { title: ti.value, body: bd.value, category: ct.value, priority: pr.value } }); closeModal(); toast('اتفتح بلاغ ' + r.code); ADV._ittab = 'tickets'; ADV.it(main, 'tickets'); } catch (e) { err.textContent = e.message || String(e); } } }, 'إرسال'), h('button', { class: 'btn ghost', onclick: closeModal }, 'إلغاء')], 640); };
    const open = async (code) => { const t = await api('it/tickets/' + code); const cm = h('textarea', { rows: 2, placeholder: 'تعليق' }); const err = h('div', { class: 'err' }); const act = async (fn) => { err.textContent = ''; try { await fn(); closeModal(); again(); } catch (e) { err.textContent = e.message || String(e); } };
      const stBtns = meta.is_it ? nextStates[t.status].map(to => h('button', { class: 'btn ghost sm', onclick: async () => { let resolution; if (to === 'resolved') { resolution = prompt('اكتب ما تم لحل المشكلة:'); if (!resolution) return; } act(() => api(`it/tickets/${code}/status`, { method: 'POST', body: { to, resolution } })); } }, meta.states[to])) : [];
      modal(`${t.code} • ${t.title}`, h('div', {}, h('p', {}, h('span', { class: 'badge', style: 'background:' + BGI[t.status] }, t.status_label), ' ', h('span', { class: 'badge', style: 'background:' + PR[t.priority] }, t.priority), ' ', t.category, ' • ', t.reporter_name, t.assignee ? ' • مسؤول: ' + t.assignee_name : ''), h('p', { style: 'white-space:pre-wrap' }, t.body), t.resolution ? h('div', { class: 'asst-chk ok' }, 'الحل: ' + t.resolution) : null,
        h('h4', { class: 'set-h' }, 'التعليقات'), ...(t.comments.length ? t.comments.map(c => h('div', { class: 'muted', style: 'margin:4px 0' }, h('b', {}, c.by_user), ' • ', String(c.at).slice(0, 16).replace('T', ' '), h('div', { style: 'white-space:pre-wrap' }, c.text))) : [h('p', { class: 'muted' }, 'مفيش تعليقات')]), cm, err),
        [h('button', { class: 'btn', onclick: () => act(() => api(`it/tickets/${code}/comment`, { method: 'POST', body: { text: cm.value } })) }, 'أضف تعليق'), ...(meta.is_it ? [h('button', { class: 'btn ghost', onclick: () => act(() => api(`it/tickets/${code}/assign`, { method: 'POST', body: { to: 'me' } })) }, 'أنا مسؤول عنه'), ...stBtns] : []), h('button', { class: 'btn ghost', onclick: closeModal }, 'إغلاق')], 720); };
    if (tab === 'board') {
      const d = await api('it/dashboard'); const sec = d.security, bk = d.backup, sy = d.system;
      body.replaceChildren(
        h('div', { class: 'actions', style: 'justify-content:flex-start;gap:10px;flex-wrap:wrap' }, stat(d.tickets.open, 'بلاغات مفتوحة'), stat(d.tickets.urgent, 'عاجلة', d.tickets.urgent > 0), stat(d.tickets.unassigned, 'من غير مسؤول', d.tickets.unassigned > 0), stat(d.tasks.open, 'مهام IT مفتوحة'), stat(d.tasks.overdue, 'مهام IT متأخرة', d.tasks.overdue > 0), stat(sec.failed_logins_24h, 'دخول فاشل (24 ساعة)', sec.failed_logins_24h >= 10)),
        h('div', { class: 'grid' },
          h('div', { class: 'panel' }, h('h4', { class: 'set-h' }, 'النسخ الاحتياطي'), bk.configured ? flag(!bk.late, `آخر نسخة على درايف من ${bk.hours_since ?? '؟'} ساعة`, `النسخ واقف: آخر نسخة من ${bk.hours_since ?? '؟'} ساعة`) : flag(false, '', 'نسخ جوجل درايف مش متظبط'), h('p', { class: 'muted' }, 'نسخ محلية على السيرفر: ' + (bk.local_files ?? 0))),
          h('div', { class: 'panel' }, h('h4', { class: 'set-h' }, 'الأمان'), flag(sec.without_2fa.length === 0, 'كل الموظفين النشطين عليهم تحقق بخطوتين', `${sec.without_2fa.length} موظف من غير تحقق بخطوتين: ${sec.without_2fa.slice(0, 5).map(x => x.name || x.username).join('، ')}`), h('p', {}, `موظفين نشطين: ${sec.staff_active} • مطلوب تغيير كلمة المرور: ${sec.must_change_password} • سوبر أدمن: ${sec.supers}`)),
          h('div', { class: 'panel' }, h('h4', { class: 'set-h' }, 'الإيميل'), flag(sy.smtp_configured, 'إيميل الشركة متظبط', 'إيميل الشركة مش متظبط'), h('p', {}, `آخر 24 ساعة: اتبعت ${d.email.sent_24h} • فشل ${d.email.failed_24h}`)),
          h('div', { class: 'panel' }, h('h4', { class: 'set-h' }, 'السيرفر'), h('p', {}, `Node ${sy.node} • شغال من ${sy.uptime_hours} ساعة`), h('p', {}, `قاعدة البيانات ${sy.db_mb ?? '؟'} ميجا • جلسات نشطة ${sy.sessions}`), h('p', { class: 'muted', dir: 'ltr' }, 'schema ' + (sy.schema_ver || '—')))),
        h('h4', { class: 'set-h' }, 'اشتراكات وتراخيص تقنية'), tb(['الاسم', 'النوع', 'الأهمية', 'ميعاد التجديد', 'متبقي', 'الحالة'], d.subscriptions.map(s => h('tr', {}, h('td', {}, s.name, s.blocks_ops ? h('span', { class: 'badge', style: 'background:#F8CBAD;margin-inline-start:6px' }, 'بيوقف التشغيل') : null), h('td', {}, s.kind), h('td', {}, s.importance), h('td', { dir: 'ltr' }, s.next_renewal || '—'), h('td', {}, s.days_left ?? '—'), h('td', {}, s.status))), 'مفيش اشتراكات محتاجة متابعة'),
        h('h4', { class: 'set-h' }, 'مهام الـ IT'), tb(['المهمة', 'المكلّف', 'الموعد', 'الحالة'], d.tasks.items.map(t => h('tr', {}, h('td', {}, t.title), h('td', {}, t.assignee), h('td', { dir: 'ltr' }, t.due || '—'), h('td', {}, t.status))), 'مفيش مهام IT مفتوحة (سجّل مهمة بتصنيف IT من صفحة المهام)'), h('div', { class: 'actions', style: 'justify-content:flex-start' }, h('a', { class: 'btn ghost sm', href: '#/tasks' }, 'افتح المهام')),
        h('h4', { class: 'set-h' }, 'أقدم البلاغات المفتوحة'), tb(['الكود', 'العنوان', 'الأولوية', 'صاحب البلاغ', 'المسؤول', ''], d.tickets.oldest.map(t => h('tr', {}, h('td', { dir: 'ltr' }, t.code), h('td', {}, t.title), h('td', {}, h('span', { class: 'badge', style: 'background:' + PR[t.priority] }, t.priority)), h('td', {}, t.reporter_name), h('td', {}, t.assignee_name || '—'), h('td', {}, h('button', { class: 'btn ghost sm', onclick: () => open(t.code) }, 'فتح')))), 'مفيش بلاغات مفتوحة'),
        h('h4', { class: 'set-h' }, 'آخر تنبيهات الأمان'), tb(['الوقت', 'بواسطة', 'الحدث'], sec.recent_alerts.map(a => h('tr', {}, h('td', { dir: 'ltr' }, String(a.at).slice(0, 16).replace('T', ' ')), h('td', {}, a.by), h('td', {}, a.title || a.action))), 'لا توجد تنبيهات'));
    } else {
      const q = tab === 'mine' ? '?assignee=me' : ''; const d = await api('it/tickets' + q);
      body.replaceChildren(tb(['الكود', 'العنوان', 'التصنيف', 'الأولوية', 'الحالة', 'صاحب البلاغ', 'المسؤول', ''], d.tickets.map(t => h('tr', {}, h('td', { dir: 'ltr' }, t.code), h('td', {}, t.title), h('td', {}, t.category), h('td', {}, h('span', { class: 'badge', style: 'background:' + PR[t.priority] }, t.priority)), h('td', {}, h('span', { class: 'badge', style: 'background:' + BGI[t.status] }, t.status_label)), h('td', {}, t.reporter_name), h('td', {}, t.assignee_name || '—'), h('td', {}, h('button', { class: 'btn ghost sm', onclick: () => open(t.code) }, 'فتح')))), 'مفيش بلاغات'));
    }
  };
})();

// ---------- الخزائن ومراجعة تتبّع الفلوس ----------
(function () {
  const tb = (heads, rows, empty) => h('div', { class: 'tblin' }, h('table', {}, h('thead', {}, h('tr', {}, heads.map(x => h('th', {}, x)))), h('tbody', {}, rows.length ? rows : [h('tr', {}, h('td', { colspan: heads.length, class: 'muted' }, empty || 'لا توجد بيانات'))])));
  const m = (v) => v == null ? '—' : Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 });
  const KIND = { ledger: 'الحسابات', custody: 'عهدة', tax: 'ضريبة', expense: 'مصروف', payout: 'مدفوع لوكيل' };
  ADV.treasury = async (main) => {
    const d = await api('money-trace/summary'); const canSet = ['admin', 'executive'].includes(S.meta.user.role);
    const toggle = async () => { const on = !d.enforced; if (!await askConfirm(on ? 'تفعيل إلزام الخزنة والمرجع على كل فلوس جديدة؟' : 'قفل الإلزام؟ هتقدر تسجّل فلوس من غير خزنة ومرجع.', on ? 'تفعيل' : 'قفل', !on)) return; try { await api('settings', { method: 'PUT', body: { require_money_trace: on } }); toast('تم'); ADV.treasury(main); } catch (e) { fail(e); } };
    main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'الخزائن ومراجعة الفلوس'), h('span', { class: 'sp' }), h('a', { class: 'btn gold', href: '#/treasuries' }, 'إدارة الخزائن')),
      h('div', { class: 'asst-chk ' + (d.enforced ? 'ok' : 'warn') }, d.setting_on && !d.has_treasury ? 'الإلزام مفعّل في الإعدادات لكنه هيبدأ أول ما تضيف خزنة شغّالة (عشان ما نقفلش شغل الحسابات قبل ما الخزائن تتعرّف).' : d.enforced ? 'الإلزام شغّال: أي تحصيل أو سداد أو عهدة شركة أو ضريبة أو مدفوع لوكيل أو مصروف معتمد لازم يتسجّل بخزنة ورقم مرجعي أو أمارة.' : 'الإلزام مقفول: الفلوس بتتسجّل من غير خزنة أو مرجع.'),
      canSet ? h('div', { class: 'actions', style: 'justify-content:flex-start' }, h('button', { class: 'btn ghost sm', onclick: toggle }, d.enforced ? 'قفل الإلزام' : 'تفعيل الإلزام')) : null,
      h('h4', { class: 'set-h' }, 'الخزائن: كل عملة ليها خزنة وقيد لوحده'), h('p', {}, Object.keys(d.totals_by_currency).length ? Object.entries(d.totals_by_currency).map(([c, v]) => `${m(v)} ${c}`).join(' • ') : '—'),
      tb(['الخزنة', 'النوع', 'العملة', 'الافتتاحي', 'داخل', 'خارج', 'الرصيد', 'حركات', 'آخر حركة', 'الحالة'], d.treasuries.map(t => h('tr', {}, h('td', {}, h('a', { href: '#/treasuries/' + t.code }, t.name)), h('td', {}, t.kind), h('td', {}, t.currency), h('td', {}, m(t.opening_balance)), h('td', {}, m(t.in_total)), h('td', {}, m(t.out_total)), h('td', {}, h('b', {}, m(t.balance))), h('td', {}, t.move_count), h('td', { dir: 'ltr' }, t.last_move || '—'), h('td', {}, t.active ? 'شغّالة' : 'متوقفة'))), 'لسه مفيش خزائن. اضغط "إدارة الخزائن" وأضف خزنة المكتب والبنك.'),
      h('h4', { class: 'set-h' }, `مراجعة غير المتتبَّع: ${d.untraced.count} حركة (${Object.entries(d.untraced.amounts).map(([c, v]) => m(v) + ' ' + c).join(' • ') || '0'})`),
      h('p', { class: 'muted' }, 'حركات اتسجّلت من غير خزنة أو من غير مرجع/أمارة. ما اتعدّلتش. كمّلها من شاشة كل حركة (الحسابات، المصروفات، العهد، سداد الضرايب).'),
      tb(['النوع', 'العدد', 'المبلغ', 'من غير خزنة', 'من غير مرجع', 'عملة غير مطابقة'], Object.entries(d.untraced.by_kind).map(([k, x]) => h('tr', {}, h('td', {}, KIND[k] || k), h('td', {}, x.count), h('td', {}, Object.entries(x.amounts).map(([c, v]) => m(v) + ' ' + c).join(' • ')), h('td', {}, x.no_treasury), h('td', {}, x.no_ref), h('td', {}, x.wrong_currency))), 'كل الحركات متتبَّعة'),
      tb(['التاريخ', 'الكود', 'النوع', 'البيان', 'اتجاه', 'المبلغ', 'الناقص'], d.untraced.latest.map(x => h('tr', {}, h('td', { dir: 'ltr' }, x.date || ''), h('td', { dir: 'ltr' }, x.code), h('td', {}, KIND[x.kind] || x.kind), h('td', {}, x.label), h('td', {}, x.dir === 'in' ? 'داخل' : 'خارج'), h('td', {}, m(x.amount) + ' ' + (x.cur || d.base_currency)), h('td', {}, !x.treasury ? 'خزنة' : x.wrong_currency ? 'خزنة بعملة تانية' : 'مرجع / أمارة'))), 'لا يوجد'));
  };
})();
