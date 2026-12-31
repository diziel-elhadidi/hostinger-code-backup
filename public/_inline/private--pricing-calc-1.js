const AREA = { 'x-app-area': 'staff', 'x-requested-with': 'app' };
let CFG = null, PLACES = [], CAN = false, T = 'calc';

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const money = (n) => n == null || n === '' ? '—' : Number(n).toLocaleString('ar-EG', { maximumFractionDigits: 2 });
const pctf = (x) => x == null ? '—' : (x * 100).toFixed(1) + '%';

async function api(path, opts) {
  const r = await fetch(path, Object.assign({ credentials: 'include', cache: 'no-store', headers: Object.assign({ 'content-type': 'application/json' }, AREA) }, opts || {}));
  const t = await r.text(); let b = null; try { b = JSON.parse(t); } catch (e) {}
  if (!r.ok) { const m = (b && (b.error || b.message)) || ('خطأ ' + r.status); throw new Error(m); }
  return b;
}
function main(html) { document.getElementById('main').innerHTML = html; }
function fail(e) { main('<div class="card err">' + esc(e.message || e) + '</div>'); }

async function boot() {
  try {
    const d = await api('/api/pricing');
    CFG = d.config; PLACES = d.places || []; CAN = !!d.can_edit;
    document.getElementById('meta').textContent = 'السياسة محفوظة في قاعدة البيانات · ' + (CAN ? 'تقدر تعدّلها' : 'التعديل للإدارة فقط');
  } catch (e) {
    const tb = document.getElementById('tabs'); if (tb) tb.style.display = 'none';
    main('<div class="card err">الصفحة دي للموظفين بس. سجّل الدخول من بوابة الموظفين (<a href="/" style="color:inherit">الرئيسية</a>) بحساب بيشوف التسعير، وبعدها ارجع للصفحة دي.<br><span class="mut">' + esc(e.message) + '</span></div>');
    return;
  }
  render();
}
function render() {
  [...document.querySelectorAll('.tab')].forEach(b => b.classList.toggle('on', b.dataset.t === T));
  if (T === 'calc') renderCalc(); else if (T === 'cfg') renderCfg(); else if (T === 'dm') renderDm(); else renderCal();
}
document.getElementById('tabs').onclick = (e) => { const b = e.target.closest('.tab'); if (!b) return; T = b.dataset.t; render(); };

// ---------------- الحاسبة ----------------
function truckOpts() { const f = (CFG.factors || []).find(x => x.id === 'truck'); return f ? f.options : []; }
function renderCalc() {
  const trucks = truckOpts(), axles = (CFG.axles && CFG.axles.options) || [], fx = Object.keys(CFG.fx || {});
  main(`<div class="card">
  <h3>مدخلات النقلة</h3>
  <datalist id="pl">${PLACES.map(p => '<option value="' + esc(p) + '">').join('')}</datalist>
  <div class="row">
    <div class="f"><label>من (مكان التحميل)</label><input id="q-from" list="pl" placeholder="مثال: القاهرة" autocomplete="off"></div>
    <div class="f"><label>إلى (الوجهة)</label><input id="q-to" list="pl" placeholder="مثال: أسيوط" autocomplete="off"></div>
    <div class="f"><label>المسافة (كم) — اختياري</label><input id="q-km" inputmode="decimal" placeholder="تتحسب من الأماكن لو فاضية"></div>
  </div>
  <div class="row" style="margin-top:10px">
    <div class="f"><label>الوزن (طن)</label><input id="q-tons" inputmode="decimal" value="${CFG.base_tons || 30}"></div>
    <div class="f"><label>عدد المحاور</label><select id="q-axles"><option value="">—</option>${axles.map(a => '<option value="' + a.n + '">' + esc(a.label) + (a.max_tons ? ' (حد ' + a.max_tons + ' طن)' : '') + '</option>').join('')}</select></div>
    <div class="f"><label>نوع العربية</label><select id="q-truck">${trucks.map((o, i) => '<option value="' + i + '">' + esc(o.label) + '</option>').join('')}</select></div>
    <div class="f"><label>العملة</label><select id="q-cur"><option value="EGP">جنيه مصري</option>${fx.map(c => '<option value="' + esc(c) + '">' + esc(c) + '</option>').join('')}</select></div>
    <div class="f"><label>سعر الصرف (لو مش في الإعدادات)</label><input id="q-rate" inputmode="decimal" placeholder="مثال: 50"></div>
  </div>
  <div class="row" style="margin-top:14px"><button id="q-go">احسب</button><span class="mut" id="q-msg"></span></div>
  </div><div id="q-res"></div>`);
  document.getElementById('q-go').onclick = calc;
  document.getElementById('q-cur').onchange = () => {};
  document.getElementById('q-tons').onkeydown = (e) => { if (e.key === 'Enter') calc(); };
  document.getElementById('q-to').onkeydown = (e) => { if (e.key === 'Enter') calc(); };
}
async function calc() {
  const g = (id) => document.getElementById(id).value.trim();
  const body = { from: g('q-from'), to: g('q-to'), tons: g('q-tons'), currency: g('q-cur') || 'EGP' };
  if (g('q-km')) body.km = g('q-km');
  if (g('q-axles')) body.axles = g('q-axles');
  if (g('q-rate')) body.fx_rate = g('q-rate');
  const ti = document.getElementById('q-truck').value; if (ti !== '') body.choices = { truck: +ti };
  const res = document.getElementById('q-res'); res.innerHTML = '<div class="card mut">بيحسب…</div>';
  try {
    const q = await api('/api/pricing/quote', { method: 'POST', body: JSON.stringify(body) });
    if (q.on_request) { res.innerHTML = '<div class="card"><strong>' + esc(q.label || '') + '</strong><div class="mut">' + esc(q.note || 'السعر بعد المعاينة') + '</div></div>'; return; }
    const m = q.margin || {}, c = q.cost || {};
    const flag = m.flag === 'red' ? '<span class="badge red">تحت الحد الأدنى</span>' : m.flag === 'ok' ? '<span class="badge grn">فوق الحد الأدنى</span>' : '<span class="badge">التكلفة مش متظبطة</span>';
    const marginTxt = m.egp == null ? '—' : money(m.egp) + ' جنيه';
    const marginCls = m.egp == null ? '' : (m.egp < 0 ? 'red' : (m.flag === 'red' ? 'warn' : 'grn'));
    res.innerHTML = `<div class="card">
      <div class="mut">${esc(q.from || '—')} → ${esc(q.to || '—')} · ${money(q.km_charged)} كم · ${money(q.tons)} طن${q.axle_label ? ' · ' + esc(q.axle_label) : ''}${q.max_tons ? ' · الحد المسموح ' + money(q.max_tons) + ' طن' : ''}${q.truck ? ' · ' + esc(q.truck) : ''}</div>
      <div class="kpi">
        <div><div class="l">سعر البيع</div><div class="big">${money(q.price)}</div><div class="mut">جنيه · ${money(q.per_ton)} جنيه/طن</div></div>
        <div><div class="l">تكلفة العربية والسواق</div><div class="big">${c.on ? money(c.total) : '—'}</div><div class="mut">${c.on ? 'جنيه' : 'مش متظبطة في الإعدادات'}</div></div>
        <div><div class="l">الهامش</div><div class="big ${marginCls}">${marginTxt}</div><div class="mut ${marginCls}">${m.pct == null ? '' : pctf(m.pct)} · الحد الأدنى ${pctf(m.min_pct)}</div></div>
      </div>
      <div style="margin-top:8px">${flag}</div>
      ${q.currency && q.currency !== 'EGP' ? '<div class="mut">بالعملة: ' + money(q.price_fx) + ' ' + esc(q.currency) + ' (سعر الصرف ' + money(q.fx_rate) + ')</div>' : ''}
      <div class="sec"><h3>تفصيل السعر</h3><table><thead><tr><th>البند</th><th>التفصيل</th><th>القيمة</th></tr></thead><tbody>
      ${(q.lines || []).map(l => '<tr><td>' + esc(l.label) + '</td><td class="mut">' + esc(l.detail || '') + '</td><td>' + money(l.value) + '</td></tr>').join('')}
      ${c.on ? (c.lines || []).map(l => '<tr><td class="mut">' + esc(l.label) + '</td><td class="mut">' + esc(l.detail || '') + '</td><td class="mut">' + money(l.value) + '</td></tr>').join('') : ''}
      </tbody></table></div>
      <div class="mut" style="margin-top:10px">${esc(q.note || '')}</div>
    </div>`;
  } catch (e) { res.innerHTML = '<div class="card err">' + esc(e.message) + '</div>'; }
}

// ---------------- الإعدادات ----------------
function renderCfg() {
  if (!CAN) { main('<div class="card err">تعديل السياسة للإدارة فقط (مدير النظام أو التنفيذي).</div>'); return; }
  const p = CFG.policy || {}, ax = (CFG.axles || { options: [] }), c = CFG.cost || {}, mg = CFG.margin || {}, fx = CFG.fx || {};
  const trucks = truckOpts().map(o => o.label);
  main(`
  <div class="card"><h3>سياسة السعر</h3>
    <div class="row">
      <div class="f"><label>نسبة الزيادة العامة على السعر %</label><input id="c-inc" inputmode="decimal" value="${(p.increase_pct * 100) || 0}"></div>
      <div class="f"><label>الحد المسموح للوزن (طن) — 0 = مفيش حد</label><input id="c-max" inputmode="decimal" value="${p.max_weight_tons || 0}"></div>
      <div class="f"><label>زيادة لكل طن فوق الحد %</label><input id="c-over" inputmode="decimal" value="${(p.over_limit_pct * 100) || 0}"></div>
      <div class="f"><label>جنيه لكل طن فوق الحد (رسم الأوزان)</label><input id="c-overegp" inputmode="decimal" value="${p.over_limit_egp || 0}"></div>
      <div class="f"><label>لو فوق الحد</label><select id="c-block"><option value="1"${p.block_over ? ' selected' : ''}>نمنع التسعير</option><option value="0"${p.block_over ? '' : ' selected'}>نحسب ونزوّد</option></select></div>
    </div>
    <div class="mut" style="margin-top:8px">الشرائح وسعر الطن والوزن الأساسي في شاشة «التسعير» القديمة (منيو النظام) — هنا بس اللي اتضاف جديد.</div>
  </div>
  <div class="card"><h3>المحاور</h3>
    <div class="row"><div class="f"><label>المحاور داخل الحساب</label><select id="a-on"><option value="1"${ax.on ? ' selected' : ''}>مفعّلة</option><option value="0"${ax.on ? '' : ' selected'}>مقفولة</option></select></div></div>
    <table><thead><tr><th>عدد المحاور</th><th>الاسم</th><th>الحد المسموح (طن)</th><th>معامل السعر</th><th>إضافة ثابتة</th></tr></thead><tbody id="a-rows">
    ${(ax.options || []).map((o, i) => `<tr><td><input data-a="n" data-i="${i}" value="${o.n}" style="width:70px"></td><td><input data-a="label" data-i="${i}" value="${esc(o.label)}"></td><td><input data-a="max_tons" data-i="${i}" value="${o.max_tons || 0}" style="width:90px"></td><td><input data-a="mult" data-i="${i}" value="${o.mult}" style="width:80px"></td><td><input data-a="add" data-i="${i}" value="${o.add || 0}" style="width:90px"></td></tr>`).join('')}
    </tbody></table>
    <button class="ghost sm" id="a-add" style="margin-top:8px">+ محور</button>
  </div>
  <div class="card"><h3>تكلفة العربية والسواق</h3>
    <div class="row">
      <div class="f"><label>التكلفة</label><select id="k-on"><option value="1"${c.on ? ' selected' : ''}>مفعّلة</option><option value="0"${c.on ? '' : ' selected'}>مقفولة</option></select></div>
      <div class="f"><label>أجر السائق</label><select id="k-drv"><option value="1"${c.driver_in !== false ? ' selected' : ''}>جوه حساب العربية</option><option value="0"${c.driver_in === false ? ' selected' : ''}>بند منفصل</option></select></div>
      <div class="f"><label>ثابت لكل رحلة (جنيه)</label><input id="k-trip" inputmode="decimal" value="${c.per_trip || 0}"></div>
      <div class="f"><label>لكل طن (جنيه)</label><input id="k-ton" inputmode="decimal" value="${c.per_ton || 0}"></div>
    </div>
    <table style="margin-top:10px"><thead><tr><th>حتى (كم)</th><th>جنيه/كم</th></tr></thead><tbody id="k-rows">
    ${(c.per_km || []).map((t, i) => `<tr><td><input data-k="upto" data-i="${i}" value="${t.upto == null ? '' : t.upto}" placeholder="بدون حد" style="width:110px"></td><td><input data-k="rate" data-i="${i}" value="${t.rate || 0}" style="width:110px"></td></tr>`).join('')}
    </tbody></table>
    <div class="sec"><h3>معامل التكلفة لنوع العربية</h3><div class="row">
    ${trucks.map(t => `<div class="f"><label>${esc(t)}</label><input data-tm="${esc(t)}" value="${(c.truck_mult || {})[t] || 1}" inputmode="decimal" style="width:90px"></div>`).join('')}
    </div></div>
  </div>
  <div class="card"><h3>الهامش والعملات</h3>
    <div class="row">
      <div class="f"><label>الحد الأدنى للهامش % (تحته أحمر)</label><input id="m-min" inputmode="decimal" value="${(mg.min_pct * 100) || 0}"></div>
      <div class="f"><label>الهامش المستهدف %</label><input id="m-tgt" inputmode="decimal" value="${(mg.target_pct * 100) || 0}"></div>
      ${Object.keys(fx).map(k => `<div class="f"><label>سعر صرف ${esc(k)}</label><input data-fx="${esc(k)}" value="${fx[k]}"></div>`).join('')}
      <div class="f"><label>إضافة عملة (كود)</label><input id="fx-new" placeholder="USD" maxlength="4"></div>
    </div>
  </div>
  <div class="card"><div class="row"><button id="c-save">حفظ السياسة</button><span class="mut" id="c-msg"></span></div></div>`);
  document.getElementById('a-add').onclick = () => { CFG.axles.options.push({ n: ((CFG.axles.options.reduce((m, o) => Math.max(m, +o.n || 0), 0)) + 1), label: '', max_tons: 0, mult: 1, add: 0 }); renderCfg(); };
  document.getElementById('c-save').onclick = saveCfg;
}
async function saveCfg() {
  const v = (id) => document.getElementById(id).value.trim();
  const out = JSON.parse(JSON.stringify(CFG));
  out.policy = { increase_pct: (+v('c-inc') || 0) / 100, max_weight_tons: +v('c-max') || 0, over_limit_pct: (+v('c-over') || 0) / 100, over_limit_egp: +v('c-overegp') || 0, block_over: v('c-block') === '1' };
  out.axles = { on: v('a-on') === '1', options: [...document.querySelectorAll('[data-a="n"]')].map(el => {
    const i = el.dataset.i, g = (k) => { const n = document.querySelector('[data-a="' + k + '"][data-i="' + i + '"]'); return n ? n.value.trim() : ''; };
    return { n: +g('n') || 0, label: g('label'), max_tons: +g('max_tons') || 0, mult: +g('mult') || 1, add: +g('add') || 0 };
  }) };
  out.cost = { on: v('k-on') === '1', driver_in: v('k-drv') === '1', per_trip: +v('k-trip') || 0, per_ton: +v('k-ton') || 0,
    per_km: [...document.querySelectorAll('[data-k="upto"]')].map(el => ({ upto: el.value.trim() === '' ? null : +el.value, rate: +(document.querySelector('[data-k="rate"][data-i="' + el.dataset.i + '"]').value) || 0 })),
    truck_mult: Object.fromEntries([...document.querySelectorAll('[data-tm]')].map(el => [el.dataset.tm, +el.value || 1]).filter(([, m]) => m !== 1)) };
  out.margin = { min_pct: (+v('m-min') || 0) / 100, target_pct: (+v('m-tgt') || 0) / 100 };
  const fx = {}; [...document.querySelectorAll('[data-fx]')].forEach(el => { const r = +el.value; if (r > 0) fx[el.dataset.fx] = r; });
  const nn = v('fx-new').toUpperCase(); if (/^[A-Z]{3,4}$/.test(nn) && !fx[nn]) fx[nn] = 1;
  out.fx = fx;
  const msg = document.getElementById('c-msg'); msg.textContent = 'بيحفظ…'; msg.className = 'mut';
  try { await api('/api/pricing', { method: 'PUT', body: JSON.stringify(out) }); CFG = out; msg.textContent = 'اتحفظ ✓'; msg.className = 'grn'; }
  catch (e) { msg.textContent = e.message; msg.className = 'err'; }
}

// ---------------- العطلة (demurrage) ----------------
const DM_UNITS = [['once', 'مرة واحدة'], ['hour', 'لكل ساعة'], ['day', 'لكل يوم']];
const dmNum = (v) => { const n = parseFloat(String(v == null ? '' : v).replace(/[,\s]/g, '')); return Number.isFinite(n) ? n : 0; };
function dmRow(r, i) {
  return `<tr>
    <td><input data-d="label" data-i="${i}" value="${esc(r.label)}" style="width:130px"></td>
    <td><input data-d="match" data-i="${i}" value="${esc(r.match)}" placeholder="محلي / السعودية، الإمارات…" style="width:190px"></td>
    <td><input data-d="truck" data-i="${i}" value="${esc(r.truck || '')}" placeholder="براد (اختياري)" style="width:90px"></td>
    <td><input data-d="free_load_h" data-i="${i}" value="${r.free_load_h}" inputmode="decimal" style="width:64px"></td>
    <td><input data-d="free_unload_h" data-i="${i}" value="${r.free_unload_h}" inputmode="decimal" style="width:64px"></td>
    <td><input data-d="free_days" data-i="${i}" value="${r.free_days}" inputmode="decimal" style="width:64px"></td>
    <td><input data-d="amount" data-i="${i}" value="${r.amount}" inputmode="decimal" style="width:84px"></td>
    <td><input data-d="currency" data-i="${i}" value="${esc(r.currency)}" style="width:60px"></td>
    <td><select data-d="unit" data-i="${i}">${DM_UNITS.map(u => `<option value="${u[0]}"${r.unit === u[0] ? ' selected' : ''}>${u[1]}</option>`).join('')}</select></td>
    <td><select data-d="unsure" data-i="${i}"><option value=""${!r.unsure ? ' selected' : ''}>متأكد</option><option value="unit"${r.unsure === 'unit' ? ' selected' : ''}>وحدة؟</option><option value="currency"${r.unsure === 'currency' ? ' selected' : ''}>عملة؟</option></select></td>
    <td><input data-d="origin" data-i="${i}" value="${esc(r.origin || '')}" placeholder="العريش" style="width:80px"></td>
    <td><input data-d="origin_free_days" data-i="${i}" value="${r.origin_free_days || 0}" inputmode="decimal" style="width:56px"></td>
    <td><button class="del" data-del="${i}" style="padding:2px 8px">×</button></td>
  </tr>`;
}
function renderDm() {
  const dm = CFG.demurrage || { on: true, rules: [] }; const rules = dm.rules || [];
  main(`<div class="card">
    <h3>العطلة / غرامة التأخير (demurrage)</h3>
    <div class="mut">دي الشروط الافتراضية اللي تظهر للعميل في عرض السعر وعلى البوليصة. العدّ من وقت التحميل الفعلي لحد وقت التفريغ الفعلي، وأي استثناء بيتكتب على الطلب ويطغى على الافتراضي.</div>
    <div class="row" style="margin-top:10px">
      <div class="f"><label>العطلة شغالة؟</label><select id="d-on"><option value="1"${dm.on ? ' selected' : ''}>شغالة</option><option value="0"${dm.on ? '' : ' selected'}>مقفولة</option></select></div>
    </div>
    <div style="overflow:auto;margin-top:12px">
    <table><thead><tr><th>البند</th><th>ينطبق على</th><th>نوع العربية</th><th>سماح تحميل (س)</th><th>سماح تفريغ (س)</th><th>سماح (يوم)</th><th>المبلغ</th><th>العملة</th><th>الوحدة</th><th>الحالة</th><th>تحميل من</th><th>سماحه (يوم)</th><th></th></tr></thead>
    <tbody>${rules.map(dmRow).join('')}</tbody></table></div>
    <div class="row" style="margin-top:10px"><button id="d-add">+ بند جديد</button><button id="d-save">احفظ جدول العطلة</button><span class="mut" id="d-msg"></span></div>
    <div class="mut" style="margin-top:10px">${esc(dm.note || '')}</div>
    <div class="card" style="background:#0d1620;border-color:#1d2b3a;margin-top:10px"><strong>اللي هيطلع للعميل:</strong><div class="mut" style="margin-top:6px">${esc(dmDefaultsText())}</div></div>
  </div>
  <div class="card">
    <h3>حساب عطلة نقلة</h3>
    <div class="row">
      <div class="f"><label>البند</label><select id="dm-rule"><option value="">تلقائي حسب الوجهة</option>${rules.map(r => `<option value="${esc(r.id)}">${esc(r.label)}</option>`).join('')}</select></div>
      <div class="f"><label>من</label><input id="dm-from" list="pl2" placeholder="القاهرة"><datalist id="pl2">${PLACES.map(p => '<option value="' + esc(p) + '">').join('')}</datalist></div>
      <div class="f"><label>إلى</label><input id="dm-to" list="pl2" placeholder="أسيوط"></div>
      <div class="f"><label>الدولة (دولي)</label><input id="dm-country" placeholder="السودان / السعودية"></div>
      <div class="f"><label>نوع العربية</label><input id="dm-truck" placeholder="تريلا مبردة"></div>
    </div>
    <div class="row" style="margin-top:10px">
      <div class="f"><label>وقت التحميل الفعلي</label><input id="dm-load" type="datetime-local"></div>
      <div class="f"><label>وقت التفريغ الفعلي (فاضي = لحد دلوقتي)</label><input id="dm-unload" type="datetime-local"></div>
      <div class="f"><label>استثناء: نص حر</label><input id="dm-extext" placeholder="اتفقنا على…"></div>
      <div class="f"><label>استثناء: المبلغ</label><input id="dm-examt" inputmode="decimal" placeholder="فاضي = الافتراضي"></div>
    </div>
    <div class="row" style="margin-top:12px"><button id="dm-go">احسب العطلة</button><span class="mut" id="dm-cmsg"></span></div>
    <div id="dm-res"></div>
  </div>`);
  document.getElementById('d-add').onclick = () => { const r = { id: 'r' + (rules.length + 1), label: 'بند جديد', match: '', truck: '', free_load_h: 0, free_unload_h: 0, free_days: 0, amount: 0, currency: 'EGP', unit: 'once', unsure: '', origin: '', origin_free_days: 0 }; rules.push(r); renderDm(); };
  [...document.querySelectorAll('[data-del]')].forEach(b => b.onclick = () => { rules.splice(+b.dataset.del, 1); renderDm(); });
  document.getElementById('d-save').onclick = saveDm;
  document.getElementById('dm-go').onclick = () => {
    const g = (id) => document.getElementById(id).value;
    const res = document.getElementById('dm-res'); const msg = document.getElementById('dm-cmsg');
    const o = { rule_id: g('dm-rule') || undefined, from: g('dm-from'), to: g('dm-to'), country: g('dm-country'), truck: g('dm-truck'),
      load_at: g('dm-load') || null, unload_at: g('dm-unload') || null, exception_text: g('dm-extext'), exception_amount: g('dm-examt') === '' ? null : g('dm-examt') };
    const r = dmCompute(o);
    if (!r) { res.innerHTML = ''; msg.textContent = 'مفيش بند مطابق'; msg.className = 'err'; return; }
    msg.textContent = ''; 
    res.innerHTML = `<div class="card" style="margin-top:12px">
      <div class="kpi">
        <div><div class="l">البند</div><div class="big" style="font-size:18px">${esc(r.label)}</div></div>
        <div><div class="l">المدة من التحميل</div><div class="big" style="font-size:18px">${r.hours == null ? '—' : money(r.hours) + ' ساعة'}</div></div>
        <div><div class="l">السماح</div><div class="big" style="font-size:18px">${r.free_hours == null ? '—' : money(r.free_hours) + ' ساعة'}</div></div>
        <div><div class="l">الزيادة</div><div class="big warn" style="font-size:18px">${r.over_hours == null ? '—' : money(r.over_hours) + ' ساعة'}</div></div>
        <div><div class="l">المبلغ</div><div class="big ${r.amount > 0 ? 'red' : 'grn'}" style="font-size:22px">${money(r.amount)} ${esc(r.currency)}</div></div>
      </div>
      <div class="mut" style="margin-top:8px">${esc(r.text || '')}${r.provisional ? ' · <span class="warn">مبدئي (لسه ما فرّغش)</span>' : ''}</div>
      ${(r.missing && r.missing.length) ? '<div class="err" style="margin-top:6px">ناقص: ' + esc(r.missing.join('، ')) + '</div>' : ''}
    </div>`;
  };
}
function dmDefaultsText() {
  const dm = CFG.demurrage || {}; if (!dm.on) return 'العطلة مقفولة.';
  const rules = dm.rules || []; if (!rules.length) return 'مفيش بنود.';
  const hw = (n) => n === 1 ? 'ساعة' : n === 2 ? 'ساعتين' : n + ' ساعات'; const dw = (n) => n === 1 ? 'يوم' : n === 2 ? 'يومين' : n + ' أيام';
  const freeOf = (r) => { const p = []; if (+r.free_load_h) p.push(hw(+r.free_load_h) + ' تحميل'); if (+r.free_unload_h) p.push(hw(+r.free_unload_h) + ' تفريغ'); if (+r.free_days) p.push(dw(+r.free_days) + ' من التحميل'); return p.length ? ' بعد ' + p.join(' + ') : ''; };
  const unitTxt = (r) => r.unit === 'hour' ? ' لكل ساعة' : r.unit === 'day' ? ' لكل يوم' : '';
  return 'العطلة (غرامة التأخير): ' + rules.map(r => `${r.label}: ${r.amount} ${r.currency}${unitTxt(r)}${freeOf(r)}` + (r.origin && +r.origin_free_days ? ` (${dw(+r.origin_free_days)} لو التحميل من ${r.origin})` : '')).join(' · ') + '. أي استثناء يُكتب على الطلب ويطغى على الافتراضي.';
}
const dmLoose = (s) => String(s || '').trim().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, ' ');
function dmCompute(o) {
  const dm = CFG.demurrage || {}; const rules = dm.rules || [];
  const exAmt = (o.exception_amount === '' || o.exception_amount == null) ? null : +o.exception_amount;
  const loadAt = o.load_at ? new Date(o.load_at).getTime() : null, unloadAt = o.unload_at ? new Date(o.unload_at).getTime() : null;
  if (exAmt != null && isFinite(exAmt)) {
    const hours = loadAt ? +(((unloadAt || Date.now()) - loadAt) / 3600000).toFixed(2) : null;
    return { label: 'استثناء على الطلب', hours, free_hours: null, over_hours: null, amount: exAmt, currency: 'EGP', provisional: !unloadAt,
      text: 'استثناء متفق عليه على الطلب' + (o.exception_text ? ': ' + o.exception_text : '') };
  }
  let r = null;
  if (o.rule_id) r = rules.find(x => x.id === o.rule_id);
  if (!r) {
    const truck = dmLoose(o.truck), hay = [o.country, o.to].filter(Boolean).map(dmLoose).join(' ');
    const isLocal = (x) => String(x.match || '').split(/[،,\/]/).map(dmLoose).some(t => t === 'محلي');
    const SYN = { 'براد': ['براد', 'مبرده', 'مبردة'], 'فرش': ['فرش', 'سطحة', 'سطوح'] };
    r = rules.find(x => { if (!x.truck || !truck) return false; const w = dmLoose(x.truck).split(' ').filter(Boolean);
      const hit = w.some(t => truck.includes(t)) || w.some(t => (SYN[t] || [t]).some(z => truck.includes(dmLoose(z))));
      if (!hit) return false; return isLocal(x) || !String(x.match || '').trim() || String(x.match).split(/[،,\/]/).map(dmLoose).some(t => t && hay.includes(t)); })
      || rules.find(x => !isLocal(x) && String(x.match || '').split(/[،,\/]/).map(dmLoose).some(t => t && hay.includes(t)))
      || rules.filter(isLocal).find(x => !x.truck) || rules[0];
  }
  if (!r) return null;
  const fromOrigin = !!(r.origin && o.from && dmLoose(o.from) === dmLoose(r.origin));
  const freeDays = fromOrigin ? (+r.origin_free_days || 0) : (+r.free_days || 0);
  const freeH = (+r.free_load_h || 0) + (+r.free_unload_h || 0) + freeDays * 24;
  const base = { label: r.label, currency: r.currency, free_hours: freeH, provisional: !unloadAt, missing: [] };
  if (!loadAt) return Object.assign(base, { hours: null, over_hours: null, amount: null, missing: ['وقت التحميل الفعلي'], text: dmDefaultsText() });
  const hours = +(((unloadAt || Date.now()) - loadAt) / 3600000).toFixed(2); const over = +(hours - freeH).toFixed(2);
  const units = over > 0 ? (r.unit === 'hour' ? Math.ceil(over - 1e-9) : r.unit === 'day' ? Math.ceil(over / 24 - 1e-9) : 1) : 0;
  return Object.assign(base, { hours, over_hours: over > 0 ? over : 0, units, amount: +(units * (+r.amount || 0)).toFixed(2), text: dmTermText(r, freeDays, fromOrigin) });
}
function dmTermText(r, freeDays, fromOrigin) {
  const hw = (n) => n === 1 ? 'ساعة' : n === 2 ? 'ساعتين' : n + ' ساعات'; const dw = (n) => n === 1 ? 'يوم' : n === 2 ? 'يومين' : n + ' أيام';
  const p = []; if (+r.free_load_h) p.push(hw(+r.free_load_h) + ' تحميل'); if (+r.free_unload_h) p.push(hw(+r.free_unload_h) + ' تفريغ'); if (+freeDays) p.push(dw(+freeDays) + ' من التحميل');
  const unitTxt = r.unit === 'hour' ? ' لكل ساعة' : r.unit === 'day' ? ' لكل يوم' : ' مرة واحدة';
  return `السماح: ${p.length ? p.join(' + ') : 'من أول يوم'}، وبعدها ${r.amount} ${r.currency}${unitTxt}` + (r.origin && +r.origin_free_days ? ` (ولو التحميل من ${r.origin}: ${dw(+r.origin_free_days)})` : '');
}
async function saveDm() {
  const val = (f, i) => { const el = document.querySelector('[data-d="' + f + '"][data-i="' + i + '"]'); return el ? el.value.trim() : ''; };
  const idx = [...new Set([...document.querySelectorAll('[data-d="label"]')].map(el => +el.dataset.i))].sort((a, b) => a - b);
  const rules = idx.map(i => ({ id: (CFG.demurrage.rules[i] || {}).id, label: val('label', i), match: val('match', i), truck: val('truck', i),
    free_load_h: dmNum(val('free_load_h', i)), free_unload_h: dmNum(val('free_unload_h', i)), free_days: dmNum(val('free_days', i)),
    amount: dmNum(val('amount', i)), currency: val('currency', i) || 'EGP', unit: val('unit', i) || 'once', unsure: val('unsure', i),
    origin: val('origin', i), origin_free_days: dmNum(val('origin_free_days', i)) }));
  const out = JSON.parse(JSON.stringify(CFG)); out.demurrage = { on: document.getElementById('d-on').value === '1', rules, note: (CFG.demurrage || {}).note || '' };
  const msg = document.getElementById('d-msg'); msg.textContent = 'بيحفظ…'; msg.className = 'mut';
  try { await api('/api/pricing', { method: 'PUT', body: JSON.stringify(out) }); CFG = out; msg.textContent = 'اتحفظ ✓'; msg.className = 'grn'; renderDm(); }
  catch (e) { msg.textContent = e.message; msg.className = 'err'; }
}

// ---------------- المعايرة ----------------
const calMed = (a) => { const s = a.slice().sort((x, y) => x - y); if (!s.length) return null; const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
function calNum(v) { const n = parseFloat(String(v == null ? '' : v).replace(/[,\s]/g, '')); return Number.isFinite(n) ? n : null; }
function calCsv(text) {
  const rows = []; let cell = '', row = [], q = false;
  for (let i = 0; i < text.length; i++) { const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
    else if (ch === '"') q = true; else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (ch !== '\r') cell += ch; }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  const grid = rows.filter(r => r.some(c => String(c).trim() !== ''));
  if (grid.length < 2) throw new Error('الملف فاضي أو فيه سطر عناوين بس');
  const head = grid[0].map(h => String(h).trim().toLowerCase()); const ix = (k) => head.indexOf(k);
  for (const need of ['to', 'sell', 'cost']) if (ix(need) < 0) throw new Error('عمود ناقص: ' + need + ' — الأعمدة المطلوبة: to, sell, cost (واختياري: date, from, tons, km, truck, axles)');
  const byLine = new Map(); let skipped = 0;
  for (const r of grid.slice(1)) {
    const to = String(r[ix('to')] || '').trim(), from = ix('from') > -1 ? String(r[ix('from')] || '').trim() : '';
    const sell = calNum(r[ix('sell')]), cost = calNum(r[ix('cost')]), tons = ix('tons') > -1 ? calNum(r[ix('tons')]) : null;
    if (!to || sell == null || cost == null) { skipped++; continue; }
    const key = (from || '—') + ' → ' + to;
    if (!byLine.has(key)) byLine.set(key, { line: key, from, to, trips: [], tons: [], km: [] });
    const L = byLine.get(key); L.trips.push({ sell, cost }); if (tons) L.tons.push(tons);
    if (ix('km') > -1 && calNum(r[ix('km')])) L.km.push(calNum(r[ix('km')]));
  }
  const lines = [];
  for (const L of byLine.values()) {
    lines.push({ line: L.line, from: L.from, to: L.to, trips: L.trips.length, tons: L.tons.length ? calMed(L.tons) : null,
      sell: calMed(L.trips.map(t => t.sell)), cost: calMed(L.trips.map(t => t.cost)), margin: calMed(L.trips.map(t => t.sell - t.cost)),
      unit: 'جنيه/رحلة', km: L.km.length ? calMed(L.km) : null });
  }
  return { lines, unclear: [], skipped };
}
function calBuild(d, minTrips) {
  minTrips = +minTrips || 3;
  const minPct = +((CFG.margin || {}).min_pct || 0);
  const lines = (d.lines || []).map(l => Object.assign({}, l));
  for (const L of lines) {
    if (L.sell != null && L.cost != null) { L.margin = +(L.sell - L.cost).toFixed(2); L.pct = L.sell > 0 ? +(L.margin / L.sell).toFixed(4) : null; }
    L.trips = L.trips || 0;
    const low = L.trips < minTrips && L.trips > 0;
    L.flag = low ? 'low' : (L.margin == null ? 'unclear' : (L.margin < 0 ? 'neg' : (L.pct != null && L.pct < minPct ? 'red' : (L.margin === 0 ? 'zero' : 'pos'))));
  }
  const counted = lines.filter(l => l.flag !== 'low');
  const summary = { lines: lines.length, counted: counted.length, min_trips: minTrips, skipped_rows: d.skipped || 0,
    positive: counted.filter(l => l.margin > 0).length, negative: counted.filter(l => l.margin < 0).length,
    under_min_margin: counted.filter(l => l.pct != null && l.pct < minPct).length, zero_margin: counted.filter(l => l.margin === 0).length,
    low_sample: lines.filter(l => l.flag === 'low').length, unclear: (d.unclear || []).length,
    trips: lines.reduce((a, l) => a + (l.trips || 0), 0) };
  return { generated_at: new Date().toISOString(), source: d.source || 'ملف مستورد', finding: d.finding || '',
    method: d.method || 'هامش كل خط = وسيط (سعر البيع − التكلفة) على رحلات الخط، بالجنيه. الوزن مش داخل في الهامش.',
    min_margin_pct: minPct, summary, lines, unclear: d.unclear || [] };
}
let PREV = null;
function calHtml(d) {
  const s = d.summary || {}; const L = d.lines || [], U = d.unclear || [];
  return `<div class="card">
      <div class="mut">المصدر: ${esc(d.source || '')} · ${d.generated_at ? new Date(d.generated_at).toLocaleString('ar-EG') : '—'} · الحد الأدنى للهامش ${pctf(d.min_margin_pct)}</div>
      ${d.finding ? '<div class="card" style="background:#2a2115;border-color:#5a4620;margin:12px 0 0"><strong class="warn">النتيجة المهمة</strong><div>' + esc(d.finding) + '</div></div>' : ''}
      <div class="kpi" style="margin-top:12px">
        <div><div class="l">خطوط هامش موجب</div><div class="big grn">${s.positive || 0}</div></div>
        <div><div class="l">خطوط هامش سالب</div><div class="big red">${s.negative || 0}</div></div>
        <div><div class="l">هامش صفر</div><div class="big">${s.zero_margin || 0}</div></div>
        <div><div class="l">تحت الحد الأدنى</div><div class="big red">${s.under_min_margin || 0}</div></div>
        <div><div class="l">وحدة غير مؤكدة</div><div class="big warn">${s.unclear || 0}</div></div>
      </div>
      ${d.method ? '<div class="mut" style="margin-top:10px">' + esc(d.method) + '</div>' : ''}
      <div class="row" style="margin-top:12px"><button id="cal-save">${CAN ? 'احفظ نتيجة المعايرة في الإعدادات' : 'الحفظ للإدارة فقط'}</button><span class="mut" id="cal-save-msg"></span></div>
    </div>
    <div class="card"><h3>خطوط الوحدة متطابقة (${L.length})</h3>
      <table><thead><tr><th>الخط</th><th>رحلات</th><th>الوحدة</th><th>الإيراد</th><th>التكلفة</th><th>الهامش</th><th>النسبة</th></tr></thead><tbody>
      ${L.map(l => `<tr><td>${esc(l.line)}</td><td>${money(l.trips)}</td><td class="mut">${esc(l.unit || '')}</td><td>${money(l.sell)}</td><td>${money(l.cost)}</td>
        <td class="${l.margin < 0 ? 'red' : (l.margin === 0 ? '' : 'grn')}">${money(l.margin)}</td>
        <td class="${l.flag === 'red' ? 'warn' : (l.margin < 0 ? 'red' : '')}">${pctf(l.pct)}</td></tr>`).join('')}
      </tbody></table></div>
    <div class="card"><h3>وحدة غير مؤكدة (${U.length}) — مش دخلت في العدّ</h3>
      ${U.length ? `<table><thead><tr><th>الخط</th><th>السبب</th></tr></thead><tbody>
      ${U.map(l => `<tr><td>${esc(l.line)}</td><td class="mut">${esc(l.reason || '')}</td></tr>`).join('')}</tbody></table>` : '<div class="mut">مفيش.</div>'}
    </div>`;
}
function calImportCard() {
  return `<div class="card">
    <h3>استيراد تكلفة العربية والسواق لكل رحلة</h3>
    <div class="mut">ارفع ملف CSV (أو JSON) فيه رحلة في كل سطر: <code dir="ltr">date,from,to,tons,sell,cost,km,truck,axles</code> — المطلوب بس <code dir="ltr">to</code> و<code dir="ltr">sell</code> و<code dir="ltr">cost</code>. الهامش = سعر البيع − (تكلفة العربية والسواق)، والوزن مش داخل في الهامش.</div>
    <div class="row" style="margin-top:10px">
      <div class="f"><label>ملف CSV / JSON</label><input id="cal-file" type="file" accept=".csv,.json,text/csv,application/json"></div>
      <div class="f"><label>أقل عدد رحلات للخط</label><input id="cal-min" inputmode="numeric" value="3"></div>
    </div>
    <div class="f" style="margin-top:10px"><label>أو الصق محتوى الملف هنا</label><textarea id="cal-txt" rows="5" placeholder="date,from,to,tons,sell,cost,km" style="width:100%;background:#0d1620;color:var(--tx);border:1px solid #1d2b3a;border-radius:10px;padding:10px;font-family:ui-monospace,monospace;direction:ltr"></textarea></div>
    <div class="row" style="margin-top:10px"><button id="cal-go">اعاير الملف</button><span class="mut" id="cal-msg"></span></div>
  </div>`;
}
async function renderCal() {
  const stored = CFG.calib || null;
  main(calImportCard() + '<div id="cal-res">' + (stored ? calHtml(stored) : '<div class="card mut">مفيش معايرة محفوظة لسه. استورد ملف الرحلات فوق، أو شغّل pricing-calibrate.js على السيرفر.</div>') + '</div>');
  const msg = document.getElementById('cal-msg');
  document.getElementById('cal-file').onchange = async () => { const f = document.getElementById('cal-file').files[0]; if (!f) return;
    try { const t = await f.text(); document.getElementById('cal-txt').value = t.slice(0, 500000); msg.textContent = 'الملف اتحمّل — دوس «اعاير الملف»'; msg.className = 'mut'; } catch (e) { msg.textContent = e.message; msg.className = 'err'; } };
  document.getElementById('cal-go').onclick = () => {
    const raw = document.getElementById('cal-txt').value.trim();
    if (!raw) { msg.textContent = 'اختار ملف أو الصق المحتوى الأول'; msg.className = 'err'; return; }
    try {
      let parsed; const first = raw[0];
      if (first === '{' || first === '[') { const j = JSON.parse(raw); parsed = Array.isArray(j) ? { lines: j } : j; }
      else parsed = calCsv(raw);
      PREV = calBuild(parsed, document.getElementById('cal-min').value);
      document.getElementById('cal-res').innerHTML = calHtml(PREV);
      msg.textContent = 'المعايرة اتحسبت — ' + (PREV.summary.counted || 0) + ' خط متطابق من ' + (PREV.summary.lines || 0);
      msg.className = 'grn'; bindSaveCal();
    } catch (e) { msg.textContent = e.message; msg.className = 'err'; }
  };
  bindSaveCal();
}
function bindSaveCal() {
  const b = document.getElementById('cal-save'); if (!b) return;
  b.onclick = async () => {
    const doc = PREV || CFG.calib; if (!doc) return;
    if (!CAN) { document.getElementById('cal-save-msg').textContent = 'التعديل للإدارة فقط — ابعت الملف للإدارة أو شغّل السكربت على السيرفر'; return; }
    const m = document.getElementById('cal-save-msg'); m.textContent = 'بيحفظ…';
    const out = JSON.parse(JSON.stringify(CFG)); out.calib = doc;
    try { await api('/api/pricing', { method: 'PUT', body: JSON.stringify(out) }); CFG = out; PREV = null; m.textContent = 'اتحفظ ✓'; m.className = 'grn'; }
    catch (e) { m.textContent = e.message; m.className = 'err'; }
  };
}

boot();
