'use strict';
// صفحة عرض السعر بتصميم SNT: بتجيب العرض من النظام وترسمه 4 صفحات A4 (الغلاف، التعريف والخطاب، جدول الأسعار، الشروط والتوقيع)، وزرار الطباعة بيحفظه PDF.
// جدول الأسعار بنفس شكل عرض Fresh Energy لكل العروض: صف لكل خط (من ← إلى) وعمود لكل نوع سيارة.
(function () {
  const $ = (s) => document.querySelector(s);
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const bold = (v) => esc(v).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  const num = (v) => Number(v).toLocaleString('en-US');
  const pad = (n) => String(n).padStart(2, '0');
  const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  const dateAr = (d) => { const [y, m, dd] = String(d || '').slice(0, 10).split('-'); return y ? `${+dd} ${MONTHS[+m - 1]} ${y}` : ''; };
  const LAT = '<svg viewBox="0 0 200 200" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M100 8 L192 170 L100 192 L8 170 Z"/><path d="M100 8 L100 192"/><path d="M54 89 L146 89 M31 130 L169 130 M54 89 L100 192 L146 89 M31 130 L100 8 L169 130 M8 170 L54 89 M192 170 L146 89 M8 170 L100 130 L192 170 M54 89 L100 130 L146 89"/></svg>';
  const IC = (p) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
  const I = { shield: IC('<path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6l7-3z"/><path d="M9 12l2 2 4-4"/>'), clock: IC('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'), hand: IC('<path d="M3 12l4-4 4 2 3-2 7 5-3 3"/><path d="M7 8l-4 4 5 5 3-1 3 2 4-3"/>'),
    up: IC('<path d="M4 18l6-6 4 4 6-8"/><path d="M14 8h6v6"/>'), truck: IC('<path d="M2 6h11v10H2zM13 9h4l4 4v3h-8z"/><circle cx="6" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>'), snow: IC('<path d="M12 2v20M4 7l16 10M20 7L4 17"/><path d="M9 4l3 2 3-2M9 20l3-2 3 2"/>'),
    pin: IC('<path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>'), phone: IC('<path d="M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2"/>') };
  const TRUCKS = {
    'دبابة': ['Pickup', 'للشحنات الصغيرة والمتوسطة والتوصيل السريع.'], 'جامبو 4 م': ['Jumbo 4m', 'مرونة في الحركة داخل المدن والمناطق الصناعية مع حمولة مناسبة.'], 'جامبو 6 م': ['Jumbo 6m', 'مساحة تحميل أكبر للبضائع المعبأة والشحنات متوسطة الحجم.'],
    'جامبو': ['Jumbo', 'مرونة في الحركة داخل المدن والمناطق الصناعية مع حمولة مناسبة.'], 'تريلا فرش (سطحة)': ['Flatbed Trailer', 'للحمولات الكبيرة والمسافات الطويلة بين المحافظات.'], 'تريلا مبردة': ['Reefer Trailer', 'نقل مبرد بدرجات حرارة مضبوطة للشحنات الحساسة للحرارة.'],
    'تريلا ستارة': ['Curtain-side Trailer', 'حماية البضاعة من الأتربة والمطر مع سهولة التحميل من الجنب.'], 'تريلا جوانب (صندوق)': ['Box Trailer', 'للبضائع المعبأة والمواد اللي محتاجة حماية أثناء النقل.'], 'تريلا قلاب': ['Tipper Trailer', 'لنقل مواد البناء والرمل والزلط وخامات المحاجر.'],
    'تريلا حاويات': ['Container Trailer', 'لنقل الحاويات من وإلى الموانئ والمناطق الصناعية.'], 'تريلا لوبد (معدات ثقيلة)': ['Lowbed Trailer', 'لنقل المعدات الثقيلة والحمولات الخاصة.'], 'تريلا صهريج': ['Tanker', 'لنقل السوائل بأمان.'],
    'تريلا سيارات (ناقلة)': ['Car Carrier', 'لنقل السيارات بين المحافظات والموانئ.'], 'دينا': ['Dyna Truck', 'للحمولات المتوسطة داخل المدن وبين المحافظات.'], 'نقل ربع': ['Light Truck', 'للشحنات الخفيفة والتوصيل السريع.'], 'ونش / رافعة': ['Crane', 'للتحميل والتنزيل والرفع في المواقع.'],
  };
  const STD_FLEET = ['دبابة', 'جامبو 4 م', 'جامبو 6 م', 'تريلا فرش (سطحة)', 'تريلا مبردة'];
  const PLACE_EN = { 'العاشر من رمضان': '10TH OF RAMADAN', 'العبور': 'OBOUR', 'القاهرة': 'CAIRO', 'الإسكندرية': 'ALEXANDRIA', 'الجيزة': 'GIZA', 'السادس من أكتوبر': '6TH OF OCTOBER', 'مدينة 6 أكتوبر': '6TH OF OCTOBER', 'السويس': 'SUEZ', 'بورسعيد': 'PORT SAID', 'العين السخنة': 'AIN SOKHNA', 'الإسماعيلية': 'ISMAILIA', 'دمياط': 'DAMIETTA', 'مدينة السادات': 'SADAT CITY', 'بدر': 'BADR', 'برج العرب': 'BORG EL ARAB', 'العاصمة الإدارية': 'NEW CAPITAL' };
  const truckEn = (t) => (TRUCKS[t] || [])[0] || '';
  const CUR = { 'جنيه': 'جنيه مصري', 'دولار': 'دولار أمريكي', 'يورو': 'يورو', 'ريال سعودي': 'ريال سعودي', 'درهم إماراتي': 'درهم إماراتي' };
  const curOf = (c) => c || 'جنيه';

  // ---- شكل الجدول من الخطوط ----
  function pivot(q) {
    const L = q.lines.filter(l => l.from && l.to && l.price > 0); const uniq = (a) => [...new Set(a)];
    const trucks = uniq(L.map(l => l.truck || '')), origins = uniq(L.map(l => l.from)), dests = uniq(L.map(l => l.to));
    const notes = uniq(L.map(l => l.note).filter(Boolean)); const mark = (l) => l.note ? '*'.repeat(notes.indexOf(l.note) + 1) : '';
    // شكل واحد لكل العروض (زي Fresh Energy): صف لكل خط (من ← إلى) وعمود لكل نوع سيارة، فيستوعب أماكن تحميل مختلفة وسيارات مختلفة
    const keys = uniq(L.map(l => l.from + '\u0000' + l.to));
    return { group: 'نوع السيارة', key: 'الخط', sub: q.subtitle || (origins.length === 1 && origins[0] ? 'التحميل من ' + origins[0] : 'سعر النقلة الواحدة لكل نوع سيارة'), cols: trucks.map(t => ({ ar: t || 'سعر النقلة', en: truckEn(t).toUpperCase() })), notes,
      rows: keys.map(k => { const [f, t] = k.split('\u0000'); const ls = L.filter(l => l.from === f && l.to === t); return { from: f, to: t, mark: ls.map(mark).find(Boolean) || '', p: trucks.map(tk => ls.find(x => (x.truck || '') === tk) || null) }; }),
      stats: [[keys.length, 'خطوط نقل', 'pin'], [origins.length, origins.length === 1 ? 'مكان تحميل' : 'أماكن تحميل', 'truck'], ['24/7', 'متابعة الشحنة', 'clock']] };
  }

  function render(q, PER) {
    const B = q.brand_info; const no = q.no || q.code; const draft = q.status === 'مسودة' ? ' draft' : '';
    const DZ = B.key === 'DZ'; document.body.classList.toggle('b-dz', DZ);   // براند ديزل: لوجو ديزل وألوانه وخطوطه، بنفس ترتيب الصفحات
    const QI = q.info || {}; const per = QI.basis === 'للطن' ? 'للطن' : 'للنقلة';
    const ship = [QI.cargo ? 'البضاعة: ' + QI.cargo : '', QI.tons ? 'الحمولة: ' + QI.tons + ' طن' : ''].filter(Boolean).join(' • ');
    // شرط العطلة بيتولد من خانات العطلة في العرض
    const det = QI.det_rate != null && QI.det_rate !== '' ? `أيام السماح **${QI.det_load || 0} يوم في التحميل** و**${QI.det_unload || 0} يوم في التعتيق**، وبعدها يُحتسب يوم العطلة بمبلغ **${num(QI.det_rate)} جنيه** عن كل سيارة.` : null;
    const pv = pivot(q); const curs = [...new Set(q.lines.filter(l => l.price > 0).map(l => curOf(l.currency)))]; const oneCur = curs.length <= 1; const chunks = []; for (let i = 0; i < pv.rows.length; i += PER) chunks.push(pv.rows.slice(i, i + PER)); if (!chunks.length) chunks.push([]);
    const total = 3 + chunks.length;
    const head = (n) => `<header class="phead"><div class="ph-brand">${DZ ? `<img class="wm" src="/img/logo-v2.png" alt="Diziel">` : `<img src="/snt/logo.png" alt=""><div><b>${esc(B.short)}</b><span>${esc(B.name)}</span></div>`}</div><div class="ph-meta">عرض سعر رقم <b class="ltr">${esc(no)}</b><span class="dot">•</span>صفحة ${n} من ${total}</div></header>`;
    const foot = `<footer class="pfoot"><span>${esc(B.slogan)}</span><span class="ltr">${esc(B.phone)}</span></footer>`;
    const fleetNames = (() => { const used = [...new Set(q.lines.map(l => l.truck).filter(Boolean))]; return used.length ? used : STD_FLEET; })();
    const fleet = fleetNames.map((t, i) => { const [en, d] = TRUCKS[t] || ['', 'حسب نوع وحجم شحنتك.']; const wide = fleetNames.length % 2 === 1 && i === fleetNames.length - 1;
      return `<div class="fleet-item${wide ? ' wide' : ''}"><div class="fi-num">${pad(i + 1)}</div><div class="fi-ico">${/مبرد/.test(t) ? I.snow : I.truck}</div><div><h4>${esc(t)} ${en ? `<span>${esc(en)}</span>` : ''}</h4><p>${esc(d)}</p></div></div>`; }).join('');
    let html = '';
    // 1. الغلاف
    html += `<section class="page cover${draft}"><div class="hero"></div><div class="lat a">${LAT}</div><div class="lat b">${LAT}</div>
      <div class="cv-top">${DZ ? `<div class="cv-brand dz"><img class="wm" src="/img/logo-light-v2.png" alt="Diziel"><div class="en">LAND &amp; HEAVY TRANSPORT</div></div>` : `<div class="cv-brand"><img src="/snt/logo.png" alt="${esc(B.short)}"><div class="snt gold-text">${esc(B.short)}</div><div class="ar">الشبكة العنكبوتية<br>للنقل الثقيل</div><div class="en">HEAVY TRANSPORT NETWORK</div></div>`}
        <div class="cv-tag"><div class="k">QUOTATION</div><div class="v ltr">${esc(no)}</div></div></div>
      <div class="cv-title"><span class="eyebrow">عرض سعر رسمي</span><h1>${esc(q.cover1)}<br><span class="gold-text">${esc(q.cover2)}</span></h1>${q.lead_text ? `<p>${esc(q.lead_text)}</p>` : ''}</div>
      <div class="cv-card"><div><div class="l">مقدَّم إلى السادة</div><div class="v client">${esc(q.client_name)}</div></div><div><div class="l">تاريخ العرض</div><div class="v">${dateAr(q.date)}</div></div><div><div class="l">صلاحية العرض</div><div class="v">${q.validity} يومًا</div></div></div></section>`;
    // 2. التعريف والخطاب
    html += `<section class="page${draft}">${head(2)}<div class="pbody"><div class="sec-k">ABOUT US</div><h2>${DZ ? 'شريك النقل <em>الذي تعتمدون عليه</em>' : 'مش مجرد شركة نقل <em>دي رحلة بدأت من 2010</em>'}</h2><div class="bar"></div>
      <div class="letter"><p class="to">السادة / ${esc(q.client_name)} المحترمين،</p>${q.attn ? `<p class="attn">عناية ${esc(q.attn)}</p>` : ''}<p>تحية طيبة وبعد،</p><p>يسعدنا في <b>${esc(B.name)} (<bdi>${esc(B.short)}</bdi>)</b>${esc(q.letter)}</p></div>
      <div class="story">${DZ ? `<div class="yr"><div class="ico">${I.truck}</div><small>نقل بري ونقل ثقيل</small></div><div class="txt"><strong>أسطول موثّق ومتابعة لكل نقلة</strong>تربطكم ديزل بشاحنات وسائقين موثّقين في جميع محافظات الجمهورية، ويتابع فريقنا كل نقلة من التحميل حتى التسليم لضمان وصول بضاعتكم في موعدها دون مفاجآت.</div>` : `<div class="yr"><small>منذ عام</small><b class="gold-text">2010</b><small>في النقل الثقيل</small></div><div class="txt"><strong>${esc(B.slogan)}</strong>من سنين وإحنا بنبني اسمنا خطوة بثقة، وشاحنة وراء شاحنة.. لأننا دايمًا مؤمنين إن النقل الثقيل مش بس شغل، ده مسؤولية وشراكة طويلة المدى مع كل عميل.</div>`}<div class="lat">${LAT}</div></div>
      <div class="values">${[['shield', 'أمان في كل رحلة', 'سائقون محترفون ومتابعة للشحنة حتى التسليم.'], ['clock', 'التزام بالمواعيد', 'تخطيط دقيق للرحلات يضمن وصول بضاعتكم في وقتها.'], ['hand', 'شراكة حقيقية', 'أسعار واضحة وتعامل مباشر بلا مفاجآت.'], ['up', 'نحو مستقبل أكبر', 'أسطول متنامٍ وشبكة تغطي محافظات الجمهورية.']].map(([ic, t, d]) => `<div class="val"><div class="ico">${I[ic]}</div><h4>${t}</h4><p>${d}</p></div>`).join('')}</div>
      <div style="margin-top:7mm"><div class="sec-k">OUR FLEET</div><h2 style="font-size:16pt">أسطول يناسب <em>كل حمولة</em></h2><div class="bar" style="margin-bottom:4mm"></div><div class="fleet">${fleet}</div></div></div>${foot}</section>`;
    // 3. جدول الأسعار (صفحة أو أكتر)
    let idx = 0;
    chunks.forEach((rows, ci) => {
      const last = ci === chunks.length - 1;
      const thead = `<thead><tr><th class="grp" colspan="${pv.cols.length}">${esc(pv.group)}</th><th class="key" rowspan="2">${esc(pv.key)}</th><th rowspan="2">م</th></tr><tr>${[...pv.cols].reverse().map(c => `<th>${esc(c.ar)}${c.en ? `<small>${esc(c.en)}</small>` : ''}</th>`).join('')}</tr></thead>`;
      // الجدول مرسوم من الشمال لليمين: الأسعار (معكوسة) ثم الخط ثم م، فيتقرا من اليمين وأول عمود سعر جنب الخط زي العرض الأصلي
      const body = rows.map(r => { idx++; return `<tr>${[...r.p].reverse().map(v => `<td class="num${v == null ? ' na' : ''}">${v == null ? '—' : num(v.price) + (oneCur ? '' : ` <small>${esc(curOf(v.currency))}</small>`)}</td>`).join('')}<td class="key">${r.from ? `<span class="from">${esc(r.from)}</span> <span class="arrow">←</span>` : '<span class="arrow">←</span>'}${esc(r.to)}${r.mark ? `<sup class="star">${r.mark}</sup>` : ''}</td><td class="idx">${pad(idx)}</td></tr>`; }).join('');
      const tbl = `<table class="prices" dir="ltr">${thead}<tbody>${body}</tbody></table>`;
      html += `<section class="page${draft}">${head(3 + ci)}<div class="pbody"><div class="tbl-head"><div><div class="sec-k">PRICE LIST</div><h2>جدول <em>الأسعار</em>${chunks.length > 1 ? ` <small style="font-size:11pt;color:var(--muted)">(${ci + 1}/${chunks.length})</small>` : ''}</h2><div class="bar" style="margin-bottom:0"></div></div><div class="cur"><b>${oneCur ? esc(CUR[curs[0] || 'جنيه'] || curs[0]) + ' / ' + per : 'السعر ' + per + ' بعملة كل خط'}</b>${pv.sub ? `<br>${esc(pv.sub)}` : ''}${ship ? `<br>${esc(ship)}` : ''}</div></div>
        <div class="frame">${tbl}</div>
        ${last ? `<div class="tnotes">${pv.notes.map((n, i) => `<div><b>${'*'.repeat(i + 1)}</b> ${esc(n)}</div>`).join('')}${q.note ? `<div>${esc(q.note)}</div>` : ''}</div>` : ''}
        ${last ? `<div class="cover-band"><div class="lat">${LAT}</div>${pv.stats.map(([n, l, ic]) => `<div><div class="ico">${I[ic]}</div><div><b>${esc(n)}</b><span>${esc(l)}</span></div></div>`).join('')}</div>` : ''}</div>${foot}</section>`;
    });
    // 4. الشروط والتوقيع
    html += `<section class="page${draft}">${head(total)}<div class="pbody"><div class="sec-k">TERMS &amp; CONDITIONS</div><h2>الشروط <em>والأحكام</em></h2><div class="bar"></div>
      <ol class="terms">${[...q.terms, ...(det ? [det] : [])].map(t => `<li><span>${bold(t)}</span></li>`).join('')}</ol>
      <div class="why"><div><b>تغطية مرنة</b><span>من الدبابة حتى التريلا حسب حجم شحنتك.</span></div><div><b>متابعة مستمرة</b><span>تواصل مباشر معك من التحميل حتى التسليم.</span></div><div><b>أسعار ثابتة وواضحة</b><span>جدول أسعار معتمد لكل خط بلا رسوم مخفية.</span></div></div>
      <div class="contact"><div class="lat">${LAT}</div><div style="position:relative"><h3>جاهزين نبدأ معاكم</h3><p>لتأكيد العرض أو حجز أول نقلة، تواصلوا معنا مباشرة وفريقنا هيرتب كل التفاصيل.</p><p style="color:var(--gold-l);font-weight:700;margin-top:3mm" class="ltr">${esc(B.short)} – ${esc(B.en)}</p></div>
        <div class="phones"><span>${esc(B.phone)}</span><i>${I.phone}</i></div></div>
      <div class="sign"><div><b>عن ${esc(B.name)} (<bdi>${esc(B.short)}</bdi>)</b>الاسم /<br>التوقيع /</div><div><b>موافقة العميل (${esc(q.client_en || q.client_name)})</b>الاسم /<br>التوقيع /</div></div></div>${foot}</section>`;
    $('#doc').innerHTML = html;
    document.title = `${no} – ${q.client_name}`;
    return chunks.length;
  }
  // الجدول بيتقسم على صفحات حسب المساحة الفعلية: لو الصفحة فاضت، صفوف أقل في الصفحة. شريط الأرقام بيتشال لو مش لاقي مكان
  const over = (pg) => { const f = pg.querySelector('.pfoot').getBoundingClientRect().top; return [...pg.querySelector('.pbody').querySelectorAll('*')].some(e => e.getBoundingClientRect().bottom > f - 10); };
  async function layout(q) {
    await document.fonts.ready; let per = 22;
    for (;;) { const n = render(q, per); const pages = [...document.querySelectorAll('.page')].slice(2, 2 + n); const last = pages[pages.length - 1];
      if (pages.slice(0, -1).some(over) && per > 6) { per--; continue; }
      if (over(last)) { const band = last.querySelector('.cover-band'); if (band) band.remove(); if (over(last) && per > 6) { per--; continue; } }
      break; }
    $('#state').textContent = q.status === 'مسودة' ? 'معاينة مسودة (تحمل علامة «مسودة»). أصدر العرض من النظام ليحصل على رقم رسمي.' : `عرض ${q.no || q.code} • ${q.client_name}`;
  }

  $('#print').addEventListener('click', () => window.print());
  const code = new URLSearchParams(location.search).get('c');
  $('#back').href = '/staff/#/squotes' + (code ? '/' + encodeURIComponent(code) : '');   // الرجوع للعرض في النظام
  if (!code) { $('#state').textContent = 'لم يتم تحديد عرض'; return; }
  fetch('/api/sales-quotes/' + encodeURIComponent(code), { credentials: 'same-origin', headers: { 'X-Requested-With': 'app' } })
    .then(async (r) => { const j = await r.json().catch(() => null); if (r.status === 401) throw new Error('سجّل الدخول إلى النظام أولاً، ثم افتح العرض مرة أخرى'); if (!r.ok) throw new Error((j && j.error) || 'تعذر تحميل العرض'); return j; })
    .then(layout).catch((e) => { const s = $('#state'); s.textContent = e.message; s.className = 'err'; });
})();
