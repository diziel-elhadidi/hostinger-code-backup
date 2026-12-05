'use strict';
const $ = (s, r = document) => r.querySelector(s);
// append / replaceChildren يتجاهلوا null و false ويفكّوا المصفوفات (بدل ما تتكتب كلمة "null" في الصفحة)
for (const m of ['append', 'replaceChildren']) { const orig = Element.prototype[m]; Element.prototype[m] = function (...kids) { return orig.apply(this, kids.flat(Infinity).filter(k => k != null && k !== false)); }; }
// زر عمله غير متزامن (حفظ / إرسال): الضغطة التانية لا تتنفّذ إلا بعد ما الأولى تخلص، فلا يتسجل القيد مرتين
function guard(el, fn) { let busy = false; return function (ev) { if (busy) { ev.preventDefault(); return; } const r = fn.call(this, ev); if (r && typeof r.then === 'function') { busy = true; el.setAttribute('aria-busy', 'true'); const done = () => { busy = false; el.removeAttribute('aria-busy'); }; r.then(done, (e) => { done(); if (e && e.message && e.message !== 'سجّل الدخول') fail(e); }); } return r; }; }
const TR_ATTR = new Set(['placeholder', 'title', 'aria-label', 'alt']);
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v == null) continue;
    if (k === 'class') el.className = v; else if (k === 'style') el.style.cssText = v;
    else if (k === 'onclick') el.addEventListener('click', guard(el, v)); else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (k === 'value') el.value = v; else el.setAttribute(k, v === true ? '' : (TR_ATTR.has(k) ? tr(v) : v));
  }
  const flat = kids.flat(Infinity); const raw = tag === 'textarea' || tag === 'pre';   // نص المستخدم جوه الخانات ما يتترجمش
  if (tag === 'option' && !(attrs && 'value' in attrs) && flat.length === 1 && typeof flat[0] === 'string') el.value = flat[0];   // القيمة المتبعتة للسيرفر تفضل الأصلية
  for (const kid of flat) { if (kid == null || kid === false) continue; el.append(kid.nodeType ? kid : document.createTextNode(raw ? String(kid) : tr(String(kid)))); }
  return el;
}
const S = { meta: null, data: {}, ui: {}, dash: null };
let WROTE_AT = 0;   // وقت آخر كتابة من المتصفح ده: أي قائمة اتحمّلت قبله تتحمّل من جديد
async function api(path, o = {}) {
  let r; try { r = await fetch('/api/' + path, { method: o.method || 'GET', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'app' }, body: o.body ? JSON.stringify(o.body) : undefined, credentials: 'same-origin' }); }
  catch { throw new Error('تعذر الاتصال بالخادم. تأكد من الإنترنت وحاول مرة أخرى.'); }
  if (o.method && o.method !== 'GET') WROTE_AT = Date.now();
  let j = null; try { j = await r.json(); } catch {}
  if (r.status === 401 && !['login', 'google', 'signup'].includes(path)) { S.meta = null; closeModal(); showEntry(); throw new Error('سجّل الدخول'); }
  if (!r.ok) { const e = new Error((j && j.error) || (r.status === 413 ? 'حجم الملف أكبر من المسموح' : 'حدث خطأ')); e.data = j; throw e; }
  return j;
}
// ---------- اللغة (العربية / English) والثيم (فاتح / غامق / حسب الجهاز) ----------
// تفضيلات عرض بس: البيانات المخزنة (الحالات والقيم والأرقام) ما بتتغيرش. الترجمة بتحصل عند العرض (h و toast)،
// من كتالوج رسائل واحد للنظام كله (/i18n-en.js): المفتاح هو النص العربي الأصلي، و {} مكان أي جزء متغير.
// الأسئلة الشائعة اللي السيرفر حطها في الصفحة الرئيسية (لمحركات البحث): بنحتفظ بيها ونعرضها جوه الموقع كمان، عشان المحتوى يفضل ظاهر للزائر
const SSR_FAQ = (() => { const el = document.getElementById('ssr-faq'); return el ? el.cloneNode(true) : null; })();
const PREF = (() => { try { return JSON.parse(localStorage.getItem('dz-prefs') || '{}') || {}; } catch { return {}; } })();
const savePref = (k, v) => { PREF[k] = v; try { localStorage.setItem('dz-prefs', JSON.stringify(PREF)); } catch {} };
const L10N = { lang: PREF.lang === 'en' ? 'en' : 'ar', dict: null, idx: null, memo: new Map(), miss: new Set(), ready: null };
const AR_RE = /[؀-ۿ]/;
const ASSET_V = (() => { try { return new URL(document.currentScript.src).searchParams.get('v') || ''; } catch { return ''; } })();
function setDir() { const el = document.documentElement; el.lang = L10N.lang; el.dir = L10N.lang === 'en' ? 'ltr' : 'rtl'; }
L10N.ready = (L10N.lang === 'en' ? new Promise((ok) => { const sc = document.createElement('script'); sc.src = '/i18n-en.js?v=' + ASSET_V; sc.onload = ok; sc.onerror = ok; document.head.append(sc); }) : Promise.resolve()).then(() => {
  if (L10N.lang === 'en' && !window.I18N_EN) L10N.lang = 'ar';   // لو الكتالوج ما اتحمّلش نفضل بالعربي بدل نص مكسور
  if (L10N.lang === 'en') { L10N.dict = Object.create(null); L10N.idx = new Map();
    for (const [k, v] of Object.entries(window.I18N_EN)) { if (!k.includes('{}')) { L10N.dict[k] = v; continue; }
      const parts = k.split('{}'); const re = new RegExp('^' + parts.map(p => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(.+?)') + '$'); const pat = { re, en: v, lit: parts.join('').replace(/[^\u0600-\u06FF]/g, '').length };
      const words = parts.join(' ').split(/[\s،,:.()\-–—•|/؟?!«»"']+/).filter(w => w && AR_RE.test(w)).sort((a, b) => b.length - a.length);
      const w = words[0] || ''; (L10N.idx.get(w) || L10N.idx.set(w, []).get(w)).push(pat); } }
  setDir();
});
const fillT = (en, caps) => { let i = 0; return en.replace(/\{(\d*)\}/g, (_, n) => { const v = n === '' ? caps[i++] : caps[+n]; return v == null ? '' : v; }); };
// look: ترجمة مباشرة (نص كامل أو قالب فيه {}). القالب القصير (زي "{} من {}") ما يمسكش نص عربي حر عشان ما يكسرش أسماء الأماكن والبيانات.
function look(key) {
  const d = L10N.dict[key]; if (d !== undefined) return d; let best = null, bm = null; const seen = new Set();
  const cands = key.split(/[\s،,:.()\-–—•|/؟?!«»"']+/).filter(x => x && AR_RE.test(x)).concat(['']);
  for (const w of cands) for (const p of (L10N.idx.get(w) || [])) { if (seen.has(p)) continue; seen.add(p); if (best && p.lit <= best.lit) continue; const m = p.re.exec(key); if (!m) continue;
    if (p.lit <= 4 && m.slice(1).some(c => AR_RE.test(c) && L10N.dict[c.trim()] === undefined)) continue; best = p; bm = m; }
  return best ? fillT(best.en, bm.slice(1).map(c => trq(c, 1))) : undefined;
}
// compound: نص متركّب من أجزاء (رمز + نص، أجزاء بفاصل، عنوان: قيمة، نص (تفصيلة)) — كل جزء يتترجم لوحده والبيانات تفضل زي ما هي
const SEPS = [[' • ', ' • '], [' — ', ' — '], ['، ', ', '], [' ← ', ' → '], [' | ', ' | '], [' / ', ' / ']];
function compound(key, dep) {
  if (dep > 3) return undefined; let m = /^([+＋−\-←→⚠⏳•✓✔✕×]+\s*)(.+)$/.exec(key);
  if (m) { const r = trq(m[2], dep + 1, true); return r === undefined ? undefined : m[1].replace('←', '→') + r; }
  for (const [sep, rep] of SEPS) if (key.includes(sep)) { let any = false; const out = key.split(sep).map(x => { const r = trq(x.trim(), dep + 1, true); if (r !== undefined) { any = true; return r; } return x.trim(); }); if (any) return out.join(rep); }
  m = /^(.+?)\s*\(([^()]+)\)$/.exec(key);
  if (m) { const a = trq(m[1], dep + 1, true), b = trq('(' + m[2] + ')', dep + 1, true) ?? trq(m[2], dep + 1, true); if (a !== undefined || b !== undefined) return (a ?? m[1]) + ' ' + (b !== undefined && b.startsWith('(') ? b : '(' + (b ?? m[2]) + ')'); }
  m = /^([^:]{1,40}):\s*(.+)$/.exec(key);
  if (m) { const a = trq(m[1] + ':', dep + 1, true), a2 = a === undefined ? trq(m[1], dep + 1, true) : undefined; const b = trq(m[2], dep + 1, true); if (a !== undefined || a2 !== undefined) return (a !== undefined ? a : a2 + ':') + ' ' + (b ?? m[2]); }
  return undefined;
}
// trq: ترجمة جزء؛ strict = رجّع undefined لو مالوش ترجمة (من غير ما يتسجل ناقص)
function trq(s, dep, strict) { const key = String(s).replace(/\s+/g, ' ').trim(); if (!AR_RE.test(key)) return key; const r = look(key) ?? compound(key, dep || 0); return r === undefined && !strict ? key : r; }
function tr(s) {
  if (L10N.lang === 'ar' || s == null || !L10N.dict) return s; const str = String(s); if (!AR_RE.test(str)) return str;
  const hit = L10N.memo.get(str); if (hit !== undefined) return hit;
  const key = str.replace(/\s+/g, ' ').trim(); let out = look(key); if (out === undefined) out = compound(key, 0);
  if (out === undefined) { L10N.miss.add(key); out = key; }
  out = str.match(/^\s*/)[0] + out + str.match(/\s*$/)[0]; L10N.memo.set(str, out); return out;
}
// الثيم
const THEME = { pref: ['light', 'dark', 'system'].includes(PREF.theme) ? PREF.theme : 'system', mq: window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null };
function themeApply() { const eff = THEME.pref === 'system' ? (THEME.mq && THEME.mq.matches ? 'dark' : 'light') : THEME.pref; document.documentElement.dataset.theme = eff; const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = eff === 'dark' ? '#071A30' : '#0B2240'; }
if (THEME.mq && THEME.mq.addEventListener) THEME.mq.addEventListener('change', () => { if (THEME.pref === 'system') themeApply(); });
themeApply(); setDir();
function setTheme(p, sync = true) { THEME.pref = p; savePref('theme', p); themeApply(); for (const b of document.querySelectorAll('.prefs .seg.th button')) { const on = b.dataset.v === p; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); } if (sync && S.meta) api('prefs', { method: 'PUT', body: { theme: p } }).catch(() => {}); }
async function setLang(l) { if (l === L10N.lang) return; savePref('lang', l); if (S.meta) { try { await api('prefs', { method: 'PUT', body: { lang: l } }); } catch {} } location.reload(); }
// أزرار اللغة والثيم: نفس الشكل في الموقع وكل التطبيقات
const PREF_IC = { light: ['M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10z', 'M12 1v2', 'M12 21v2', 'M4.2 4.2l1.4 1.4', 'M18.4 18.4l1.4 1.4', 'M1 12h2', 'M21 12h2', 'M4.2 19.8l1.4-1.4', 'M18.4 5.6l1.4-1.4'], dark: ['M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z'], system: ['M3 4h18v12H3z', 'M8 20h8', 'M12 16v4'] };
function prefsBar(cls) {
  const seg = (k, items, cur, on) => h('div', { class: 'seg ' + k, role: 'group', 'aria-label': k === 'th' ? 'المظهر' : 'اللغة' }, items.map(([v, lab, title]) => h('button', { type: 'button', class: v === cur ? 'on' : '', 'data-v': v, 'aria-pressed': v === cur ? 'true' : 'false', title, 'aria-label': title, onclick: () => on(v) }, lab)));
  return h('div', { class: 'prefs' + (cls ? ' ' + cls : '') }, seg('lg', [['ar', 'ع', 'العربية'], ['en', 'EN', 'English']], L10N.lang, setLang),
    seg('th', [['light', icon(PREF_IC.light, 16), 'فاتح'], ['dark', icon(PREF_IC.dark, 16), 'غامق'], ['system', icon(PREF_IC.system, 16), 'حسب الجهاز']], THEME.pref, setTheme));
}
function toast(msg, err) { const t = h('div', { class: err ? 'e' : '' }, msg); $('#toast').append(t); setTimeout(() => t.remove(), err ? 6000 : 3000); }
const fail = (e) => toast(e.message || String(e), true);

// ---------- formatting ----------
const fmtNum = (v, d = 0) => v == null || v === '' ? '' : (Number(v) < 0 ? '\u200E' : '') + Number(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: 2 });   // علامة السالب تفضل قبل الرقم في النص العربي
const p2 = (n) => String(n).padStart(2, '0');
// التاريخ فقط (2026-10-31) يُعرض كما هو. الوقت الكامل (ISO) يُعرض بتوقيت الجهاز، لا بتوقيت UTC
const fmtDate = (v) => { if (!v) return ''; const t = String(v); if (t.length > 10 && t.includes('T')) { const d = new Date(t); if (!Number.isNaN(d.getTime())) return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()}`; } return t.slice(0, 10).split('-').reverse().join('/'); };
const fmtDT = (v) => { const d = new Date(v); return !v || Number.isNaN(d.getTime()) ? String(v || '') : `${fmtDate(v)} ${p2(d.getHours())}:${p2(d.getMinutes())}`; };
const arDigits = (v) => String(v == null ? '' : v).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));   // الأرقام العربية تُقرأ كأرقام عادية
const tripTitle = (x) => (x.from_place || x.to_place) ? `${x.from_place || '؟'} ← ${x.to_place || '؟'}` : 'رحلة ' + (x.code || '');
const isNum = (t) => ['number', 'money', 'pct', 'int', 'rating'].includes(t);
function fmt(f, v) {
  if (v == null || v === '') return '';
  if (f.t === 'money') return fmtNum(v, Number.isInteger(+v) ? 0 : 2);
  if (f.t === 'pct') return +(v * 100).toFixed(2) + '%';
  if (f.t === 'number') return fmtNum(v); if (f.t === 'int' || f.t === 'rating') return String(v);
  if (f.t === 'date') return fmtDate(v);
  return String(v);
}
// العملات: الجنيه عملة الأساس. المبلغ اللي بعملة تانية بتتكتب عملته جنبه، والمجاميع تفضل بالجنيه فقط
const BASE_CUR = 'جنيه'; const curOf = (v) => v || BASE_CUR; const curSfx = (c) => c && c !== BASE_CUR ? ' ' + c : ''; const moneyC = (v, cur, d) => fmtNum(v, d) + ' ' + curOf(cur);
const CURK = ['c_cur', 'k_cur', 's_cur']; const inCur = (f) => f.group === 'cur' || CURK.includes(f.k);   // خانات العملة: بتتطوي في النماذج
const isFx = (r) => !!r && [r.c_cur, r.s_cur, r.k_cur, r.currency, r.s_currency, r.comm_currency, r.cur].some(c => c && c !== BASE_CUR);
function curTabs(d, onPick) { const cs = (d.currencies || []).map(x => typeof x === 'string' ? x : x.cur); if (cs.length < 2) return null;   // تبديل العملة في كشف الحساب / اليومية / الضرايب
  return h('div', { class: 'chips cur-tabs' }, h('span', { class: 'muted' }, 'العملة:'), cs.map(c => h('button', { class: 'chip' + (c === d.currency ? ' on' : ''), onclick: () => onPick(c) }, c))); }
function cell(ent, f, v, row) {
  let txt = fmt(f, v); if (txt && f.cur && row) txt += curSfx(row[f.cur]);
  const map = f.badge || (f.k === 'status' || f.k === 'type' ? ent.badge_status : null);
  if (txt && map && map[v]) return h('span', { class: 'badge', style: `background:${map[v]}` }, txt);
  if (txt && f.badBad) return h('span', { class: 'badge', style: `background:${v === 'سليم' ? '#C6EFCE' : '#F8CBAD'}` }, txt);
  return txt;
}
const todayISO = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

// ---------- data ----------
// تحميل قائمة: لو نفس القائمة اتطلبت من كذا مكان في نفس اللحظة بيطلع طلب واحد للسيرفر (إلا لو حصلت كتابة بعد ما الطلب بدأ)
const LOADING = {};
async function load(e, force) {
  if (!force && S.data[e]) return S.data[e];
  const cur = LOADING[e]; if (cur && cur.at >= WROTE_AT) return cur.req;
  const slot = { at: Date.now() }; slot.req = api(e).then((d) => { S.data[e] = d; return d; }).finally(() => { if (LOADING[e] === slot) delete LOADING[e]; }); LOADING[e] = slot; return slot.req;
}
const invalidate = () => { S.data = {}; S.dash = null; };
async function ensureRefs(entKey, force) { const ent = S.meta.entities[entKey]; const need = new Set(ent.fields.filter(f => f.t === 'ref' && S.meta.entities[f.ref]).map(f => f.ref)); await Promise.all([...need].map(e => load(e, force))); }
// قايمة منسدلة بالبحث لخانات الربط: الضغط بيفتح القايمة كلها، والكتابة بتفلتر (اللي بيبدأ بالحروف دي الأول، وبعدين اللي فيه الحروف)
function refCombo(labels, cur, ro) {
  const inp = h('input', { value: cur, disabled: ro, placeholder: 'دوس واختار، أو اكتب أول حروف الاسم', autocomplete: 'off', role: 'combobox', 'aria-expanded': 'false' });
  const list = h('div', { class: 'rc-list', role: 'listbox', hidden: true }); const wrap = h('div', { class: 'rc' }, inp, list); let items = [], at = -1, prev = cur;
  const norm = (s) => String(s || '').toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim();
  const draw = () => { const q = norm(inp.value === prev ? '' : inp.value); const nm = (l) => norm(l.split(' — ').slice(1).join(' — ') || l);
    items = q ? labels.filter(l => nm(l).startsWith(q) || norm(l).startsWith(q)).concat(labels.filter(l => !(nm(l).startsWith(q) || norm(l).startsWith(q)) && norm(l).includes(q))) : labels.slice();
    at = items.length ? 0 : -1; list.replaceChildren(...(items.length ? items.slice(0, 80).map((l, i) => h('div', { class: 'rc-it' + (i === at ? ' on' : ''), role: 'option', onmousedown: (e) => { e.preventDefault(); pick(l); } }, l)) : [h('div', { class: 'rc-none' }, 'مفيش نتايج')])); };
  const open = () => { if (ro) return; draw(); list.hidden = false; inp.setAttribute('aria-expanded', 'true'); };
  const close = () => { list.hidden = true; inp.setAttribute('aria-expanded', 'false'); };
  const pick = (l) => { inp.value = l; prev = l; close(); inp.dispatchEvent(new Event('change', { bubbles: true })); };
  const move = (d) => { if (!items.length) return; at = (at + d + Math.min(items.length, 80)) % Math.min(items.length, 80); [...list.children].forEach((c, i) => c.classList.toggle('on', i === at)); list.children[at] && list.children[at].scrollIntoView({ block: 'nearest' }); };
  inp.addEventListener('focus', open); inp.addEventListener('click', open); inp.addEventListener('input', () => { list.hidden = false; draw(); });
  inp.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown') { e.preventDefault(); if (list.hidden) open(); else move(1); } else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); } else if (e.key === 'Enter' && !list.hidden && at >= 0) { e.preventDefault(); pick(items[at]); } else if (e.key === 'Escape' && !list.hidden) { e.stopPropagation(); close(); } });
  inp.addEventListener('blur', () => { setTimeout(close, 120); if (!inp.value.trim()) prev = ''; });
  return wrap;
}
function refLabel(e, r) { const nm = r.name || (r.head_plate ? r.head_plate + (r.trailer_plate ? ' + مقطورة ' + r.trailer_plate : '') : '') || r.plate || r.client_name || ''; return `${r.code} — ${nm}`; }
// اللي اتكتب في خانة مرجع: كود، أو السطر المختار من القائمة، أو رقم اللوحة / الاسم نفسه (لو مطابق لسجل واحد)
const refKey = (s) => arDigits(String(s || '')).replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[^0-9a-zء-ي]/gi, '').toLowerCase();
function refCode(src, txt) { const t = String(txt || '').trim(); if (!t) return ''; const c = t.split(' — ')[0].trim(); if (src.some(r => r.code === c)) return c; const k = refKey(t); const hit = k ? src.filter(r => [r.plate, r.head_plate, r.name].some(v => v && refKey(v) === k)) : []; return hit.length === 1 ? hit[0].code : c; }

// ---------- login / shell ----------
function showLogin(note) { siteEvent('login'); siteEntryState('#login');
  assistRemove(); const app = APP || 'staff';
  const err = h('div', { class: 'err' }); const u = h('input', { autocomplete: 'username', autofocus: true, dir: 'auto' }), p = h('input', { type: 'password', autocomplete: 'current-password' });
  const go = async () => { try { await api('login', { method: 'POST', body: { username: u.value, password: p.value } }); S.tmpPw = p.value; await boot(); } catch (e) { err.textContent = tr(e.message); } };
  p.addEventListener('keydown', e => e.key === 'Enter' && go());
  mount(entryWrap(h('div', { class: 'login' }, SITE ? null : prefsBar('compact login-prefs'), SITE ? null : h('img', { class: 'app-ic', src: `/icons/${app}-192.png`, alt: '' }), h('h1', {}, SITE ? 'تسجيل الدخول' : APPS[APP].t), h('p', { id: 'co-name' }, typeof note === 'string' ? note : 'سجّل الدخول للمتابعة'),
    h('div', { class: 'field' }, h('label', {}, 'رقم الموبايل أو اسم المستخدم'), u), h('div', { class: 'field' }, h('label', {}, 'كلمة المرور'), p), err, h('button', { class: 'btn', onclick: go }, 'دخول'),
    h('div', { id: 'gbtn', class: 'gbtn' }), h('div', { class: 'or' }, 'مالكش حساب؟'),
    h('button', { class: 'btn ghost', onclick: () => showSignup() }, 'إنشاء حساب جديد'), installButton(), h('div', { id: 'sos', class: 'sos' }))), true);
  publicInfo().then(j => { const box = $('#sos'); if (!box) return; box.replaceChildren(); if (!SITE && typeof note !== 'string' && j.brand_name && $('#co-name')) $('#co-name').textContent = tr(j.brand_name); if (j.emergency_whatsapp) box.append(waButton(j.emergency_whatsapp, 'للطوارئ: تواصل معنا على واتساب', 'طوارئ - نظام العمليات: ')); googleButton($('#gbtn'), j.google_client_id, null); });
}
// ---------- واتساب ----------
function waNum(v) { let d = arDigits(v).replace(/[^\d]/g, ''); if (d.startsWith('00')) d = d.slice(2); if (/^01\d{9}$/.test(d)) d = '2' + d; return /^\d{10,15}$/.test(d) ? d : ''; }
function waLink(num, text) { const n = waNum(num); return n ? `https://wa.me/${n}${text ? '?text=' + encodeURIComponent(text) : ''}` : ''; }
function waButton(num, label, text, cls) { const href = waLink(num, text); return href ? h('a', { class: cls || 'btn wa', href, target: '_blank', rel: 'noopener' }, label) : null; }
const NAV = [['dashboard', 'لوحة التحكم'], ['approvals', 'الموافقات'], ['tasks', 'المهام'], ['ratings', 'تقييم الأطراف'], ['offers', 'الطلبات والعروض'], ['workorders', 'أوامر الشغل'], ['quotes', 'عروض أسعار الموردين'], ['squotes', 'عروض الأسعار للعملاء'], ['pricelog', 'سجل أسعار السوق'], ['operations', 'العمليات المنفذة'], ['tracking', 'خريطة التتبع'], ['pricing', 'التسعير'], ['shortages', 'العجز'], ['incidents', 'النزاعات والحوادث'], ['trucks', 'الشاحنات (القاطرات)'], ['trailers', 'المقطورات'], ['drivers', 'السائقين'], ['clients', 'العملاء'], ['suppliers', 'الموردين والملاك'], ['leads', 'العملاء المحتملون'], ['interactions', 'سجل التواصل'], ['ledger', 'الحسابات'], ['custody', 'سجل العُهد'], ['rent_bills', 'فواتير الإيجار'], ['tax', 'الضرايب'], ['journal', 'دفتر اليومية'], ['trialbal', 'ميزان المراجعة'], ['income', 'قائمة الدخل'], ['sitestats', 'استخدام الموقع'], ['intlprices', 'أسعار النقل الدولي'], ['balancesheet', 'المركز المالي'], ['cashbook', 'دفتر الخزينة'], ['statement', 'كشف حساب'], ['expenses', 'المصروفات العامة'], ['supplier_change_requests', 'طلبات تغيير المورد'], ['employees', 'الموظفين']];
const ADMIN_NAV = [['agents', 'وكلاء ديزل'], ['users', 'المستخدمين'], ['settings', 'الإعدادات'], ['audit', 'سجل التدقيق']];
// الأطراف جدول واحد في البيانات، لكن في القائمة مفصولين: العملاء تحت المبيعات، والموردين والبروكر والملاك مع الأسطول
const PARTY_VIEWS = { clients: { title: 'العملاء', is: (t) => String(t || '').startsWith('عميل') }, suppliers: { title: 'الموردين والبروكر والملاك', is: (t) => !String(t || '').startsWith('عميل') } };
// هل المستخدم يعتمد السجل ده؟ الإدارة العليا تعتمد الكل، ومدير القسم يعتمد شغل قسمه
const canApproveUI = (key, row) => { const ap = S.meta.user.approves; if (!ap) return false; if (ap.all) return true; const v = ap[key]; if (!v) return false; if (key !== 'parties') return true; const cl = String((row && row.type) || '').startsWith('عميل'); return v === 'clients' ? cl : !cl; };
const partyNav = (type) => PARTY_VIEWS.clients.is(type) ? 'clients' : 'suppliers';
// شؤون الموظفين: قسم لوحده في القائمة، منفصل عن المستخدمين (حسابات الدخول والصلاحيات تحت الإدارة)
NAV.push(['myhr', 'حضوري وإجازاتي'], ['attendance', 'الحضور والانصراف'], ['leaves', 'الإجازات'], ['payroll', 'المرتبات']);
const HR_ALLOW = { myhr: (u) => !!(u.hr && u.hr.self), employees: (u) => !!(u.hr && u.hr.team), attendance: (u) => !!(u.hr && u.hr.team), leaves: (u) => !!(u.hr && (u.hr.self || u.hr.approve)), payroll: (u) => !!(u.hr && u.hr.pay) };
const NAV_GROUPS = [['', ['dashboard', 'approvals', 'tasks', 'ratings']], ['المبيعات', ['clients', 'leads', 'offers', 'interactions']], ['التشغيل', ['workorders', 'quotes', 'pricelog', 'operations', 'tracking', 'pricing', 'intlprices', 'shortages', 'incidents']], ['الموردين والأسطول', ['suppliers', 'trucks', 'trailers', 'drivers', 'agents', 'supplier_change_requests']], ['الحسابات', ['ledger', 'tax', 'journal', 'trialbal', 'income', 'balancesheet', 'cashbook', 'statement', 'expenses']], ['الموظفين', ['myhr', 'employees', 'attendance', 'leaves', 'payroll']], ['الإدارة', ['users', 'settings', 'sitestats', 'audit']]];
const NAV_IC = { intlprices: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M3 12h18', 'M12 3a14 14 0 0 1 0 18', 'M12 3a14 14 0 0 0 0 18'], sitestats: ['M4 20V10', 'M10 20V4', 'M16 20v-7', 'M22 20H2'], ratings: ['M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z'], dashboard: ['M4 4h7v7H4z', 'M13 4h7v4h-7z', 'M13 10h7v10h-7z', 'M4 13h7v7H4z'], approvals: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M8.5 12.5l2.5 2.5 4.5-5'], tasks: ['M9 6h11', 'M9 12h11', 'M9 18h11', 'M4 6h.01', 'M4 12h.01', 'M4 18h.01'],
  offers: ['M6 2h8l4 4v16H6z', 'M14 2v4h4', 'M9 13h6', 'M9 17h6'], squotes: ['M6 2h12v20H6z', 'M9 7h6', 'M9 11h6', 'M9 15h3', 'M14 15h1'], quotes: ['M4 5h16v11H9l-5 4z', 'M8 9h8', 'M8 12.5h5'], pricelog: ['M4 20V10', 'M10 20V4', 'M16 20v-7', 'M21 20H3'], operations: ['M6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z', 'M18 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4z', 'M8 17h6a3 3 0 0 0 0-6h-4a3 3 0 0 1 0-6h6'], tracking: ['M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z', 'M12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z'],
  pricing: ['M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z', 'M8 7h8', 'M8 12h.01', 'M12 12h.01', 'M16 12h.01', 'M8 16h.01', 'M12 16h.01', 'M16 16h.01'], trucks: ['M3 7h11v9H3z', 'M14 10h4l3 3v3h-7z', 'M7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z', 'M17.5 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z'],
  drivers: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M3.5 11c5-2.5 12-2.5 17 0', 'M10.5 14.5 8 20', 'M13.5 14.5 16 20', 'M12 14.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4z'], supplier_change_requests: ['M7 4 3 8l4 4', 'M3 8h14', 'M17 12l4 4-4 4', 'M21 16H7'], driver_moves: ['M3 12a9 9 0 1 0 3-6.7', 'M3 4v5h5', 'M12 8v4l3 2'],
  parties: ['M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M2 21a7 7 0 0 1 14 0', 'M17 11a3.5 3.5 0 1 0-1-6.8', 'M22 21a6 6 0 0 0-5-5.9'], leads: ['M3 5h18l-7 8v6l-4-2v-4z'], interactions: ['M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.4A8 8 0 1 1 21 12z'],
  ledger: ['M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2z', 'M9 8h6', 'M9 12h6'], statement: ['M5 3h14v18H5z', 'M9 8h6', 'M9 12h6', 'M9 16h4'], expenses: ['M3 7a2 2 0 0 1 2-2h13v4', 'M3 7v10a2 2 0 0 0 2 2h15V9H5a2 2 0 0 1-2-2z', 'M16 14h.01'],
  employees: ['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M4 21a8 8 0 0 1 16 0'], users: ['M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z', 'M9 12l2 2 4-4'], settings: ['M4 6h10', 'M18 6h2', 'M4 12h4', 'M12 12h8', 'M4 18h12', 'M16 4v4', 'M10 10v4', 'M18 16v4'], audit: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M12 7v5l3 2'],
  trailers: ['M3 8h14v8H3z', 'M17 12h4', 'M7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z', 'M13 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z'],
  custody: ['M3 7h18v12H3z', 'M3 11h18', 'M7 15h4'], shortages: ['M12 4v16', 'M7 20h10', 'M5 8h14', 'M5 8l-2.5 6a2.8 2.8 0 0 0 5 0z', 'M19 8l-2.5 6a2.8 2.8 0 0 0 5 0z'], incidents: ['M12 4 3 20h18z', 'M12 10v5', 'M12 17.5h.01'],
  search: ['M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z', 'M20 20l-3.5-3.5'] };
// تعليم صفحة في القائمة وفتح قسمها (لصفحة الطرف: نوعه بيتعرف بعد التحميل)
function navMark(k) { const a = $(`.side a[href="#/${k}"]`); if (!a) return; for (const x of document.querySelectorAll('.side a.on')) x.classList.remove('on'); a.classList.add('on'); const b = $('.mtop b'); const lb = a.querySelector('.lb'); if (b && lb) b.textContent = lb.textContent;
  const g = a.closest('.grp.acc'); if (!g) return; S.navOpen = g.getAttribute('data-g'); for (const el of document.querySelectorAll('.side .grp.acc')) { const on = el === g; el.classList.toggle('open', on); el.querySelector('.sep').setAttribute('aria-expanded', on ? 'true' : 'false'); } }
NAV_IC.tax = ['M5 3h14v18H5z', 'M9 15l6-6', 'M9.5 9.5h.01', 'M14.5 14.5h.01']; NAV_IC.rent_bills = ['M6 3h12v18l-3-2-3 2-3-2-3 2z', 'M9 8h6', 'M9 12h6', 'M9 16h3']; NAV_IC.workorders = ['M9 3h6v3H9z', 'M7 5H5v16h14V5h-2', 'M9 12l2 2 4-4', 'M9 17h6']; NAV_IC.journal = ['M5 3h13a1 1 0 0 1 1 1v17H6a2 2 0 0 1-2-2V4a1 1 0 0 1 1-1z', 'M12 3v18', 'M7 8h3', 'M14 8h3', 'M7 12h3', 'M14 12h3']; NAV_IC.clients = NAV_IC.parties; NAV_IC.suppliers = ['M3 21h18', 'M5 21V8l7-4 7 4v13', 'M9 21v-6h6v6', 'M9 11h.01', 'M15 11h.01'];
NAV_IC.myhr = ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M12 7v5l3 2']; NAV_IC.attendance = ['M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z', 'M9.5 10l2 2 3.5-3.5']; NAV_IC.leaves = ['M4 5h16v15H4z', 'M4 9h16', 'M8 3v4', 'M16 3v4', 'M9 14h6']; NAV_IC.payroll = ['M3 7h18v10H3z', 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'M6 10v4', 'M18 10v4'];
NAV_IC.agents = ['M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M4 21a8 8 0 0 1 16 0', 'M17 14l2 2 3-3']; NAV_IC.trialbal = NAV_IC.journal; NAV_IC.income = ['M3 3v18h18', 'M7 14l4-4 3 3 5-6']; NAV_IC.balancesheet = ['M4 5h16', 'M4 5v14', 'M20 5v14', 'M4 19h16', 'M12 5v14', 'M7 9h2', 'M15 9h2']; NAV_IC.cashbook = ['M3 7h18v10H3z', 'M3 10h18', 'M7 14h4'];
function shell() {
  const m = S.meta; const E = m.entities; const cur = location.hash.replace(/^#\//, '').split('/')[0] || 'dashboard'; const LBL = Object.fromEntries([...NAV, ...ADMIN_NAV, ['parties', 'الأطراف']]);
  const allowed = (k) => HR_ALLOW[k] ? HR_ALLOW[k](m.user) : k === 'dashboard' ? true : k === 'ledger' ? ACC_TABS.some(([t]) => E[t]) : PARTY_VIEWS[k] ? !!E.parties && (m.user.party_sides || []).includes(k) : k === 'workorders' ? !!(E.offers && E.operations) : ['journal', 'tax', 'trialbal', 'income', 'balancesheet', 'cashbook'].includes(k) ? !!m.user.finance : k === 'statement' ? !!(E.ledger || m.user.role === 'sales') : k === 'tracking' ? !!E.operations : k === 'approvals' ? !!m.user.approves : k === 'ratings' ? !!(m.user.rating_tabs && m.user.rating_tabs.length) : k === 'pricing' ? !!m.user.sees_prices : k === 'quotes' ? !!m.user.quotes : k === 'squotes' ? !!m.user.sales_quotes : k === 'pricelog' ? !!(m.user.price_log && m.user.price_log.length) : k === 'agents' ? !!(m.user.manager || m.user.finance || m.user.role === 'data') : ['users', 'audit'].includes(k) ? m.user.role === 'admin' : k === 'sitestats' || k === 'intlprices' ? ['admin', 'executive'].includes(m.user.role) : k === 'settings' ? ['admin', 'executive'].includes(m.user.role) : !!E[k];
  const accPill = (k) => k === 'ledger' && S.pills ? ACC_TABS.reduce((a, [t]) => a + (+S.pills[t] || 0), 0) || null : S.pills && S.pills[k];   // الحسابات: صفحة واحدة لتلات تبويبات، والرقم مجموعهم
  const link = (k) => h('a', { href: '#/' + (k === 'ledger' ? (ACC_TABS.find(([t]) => E[t]) || ['ledger'])[0] : k), class: cur === k || (k === 'ledger' && ACC_TABS.some(([t]) => t === cur)) || (cur === 'party' && k === (S.partyNav || 'clients')) || (k === 'approvals' && cur === 'signups') ? 'on' : '' }, icon(NAV_IC[k] || NAV_IC.offers, 19), h('span', { class: 'lb' }, LBL[k]), accPill(k) ? h('span', { class: 'pill', title: PILL_TIP[k] || '' }, accPill(k)) : null);
  // الأقسام بتتفتح واحد واحد: فتح قسم يقفل اللي قبله، والقسم اللي فيه الصفحة الحالية بيتفتح لوحده
  const curKey = cur === 'party' ? (S.partyNav || 'clients') : cur === 'signups' ? 'approvals' : ACC_TABS.some(([t]) => t === cur) ? 'ledger' : cur; const curG = (NAV_GROUPS.find(([, keys]) => keys.includes(curKey)) || [''])[0];
  if (S.navCur !== curKey) { S.navCur = curKey; if (curG) S.navOpen = curG; }
  const navSet = (g) => { S.navOpen = g; for (const el of document.querySelectorAll('.side .grp.acc')) { const on = el.getAttribute('data-g') === g; el.classList.toggle('open', on); el.querySelector('.sep').setAttribute('aria-expanded', on ? 'true' : 'false'); } };
  const groups = NAV_GROUPS.map(([g, keys]) => { const ks = keys.filter(allowed); if (!ks.length) return null; if (!g) return h('div', { class: 'grp' }, ks.map(link)); const open = S.navOpen === g;
    return h('div', { class: 'grp acc' + (open ? ' open' : ''), 'data-g': g }, h('button', { class: 'sep', 'aria-expanded': open ? 'true' : 'false', onclick: () => navSet(S.navOpen === g ? '' : g) }, h('span', { class: 'lb' }, g), h('span', { class: 'pill gp', hidden: true }), icon(['M6 9l6 6 6-6'], 16)), h('div', { class: 'grp-b' }, ks.map(link))); });
  const title = LBL[curKey]; const ini = String(m.user.name || '').trim().split(/\s+/).slice(0, 2).map(w => w.charAt(0)).join('‌');
  const umenu = h('details', { class: 'umenu' }, h('summary', {}, h('u', {}, ini), h('span', {}, m.user.name, h('small', {}, m.user.role_name))), h('div', { class: 'umenu-b' }, h('button', { onclick: changePw }, 'تغيير كلمة المرور'), h('button', { onclick: logout }, 'خروج')));
  document.body.classList.add('brand', 'lx'); themeApply(); hideSplash(); $('#app').replaceChildren(h('div', { class: 'shell' }, h('div', { class: 'mtop' }, h('button', { class: 'mbtn', 'aria-label': 'القائمة', onclick: () => $('.shell').classList.toggle('open') }, icon(IC.menu, 24)), h('b', {}, title || brand()), h('span', { class: 'sp' }), hrClock(), ntfBell()), h('div', { class: 'mshade', onclick: () => $('.shell').classList.remove('open') }), h('nav', { class: 'side' },
    h('div', { class: 'brand' }, brandLogo('#/dashboard', () => { location.hash = '#/dashboard'; $('.shell')?.classList.remove('open'); }), h('small', {}, m.settings.company_name)), groups,
    m.settings.emergency_whatsapp ? h('div', { class: 'sosnav' }, waButton(m.settings.emergency_whatsapp, 'واتساب الطوارئ', `طوارئ - ${m.user.name}: `)) : null,
    h('div', { class: 'user' }, h('div', { class: 'u-n' }, m.user.name, h('small', {}, m.user.role_name)), prefsBar('in-nav'), h('div', { class: 'u-acts' }, h('button', { class: 'btn sm u-btn', onclick: changePw }, 'تغيير كلمة المرور'), h('button', { class: 'btn sm u-btn out', onclick: logout }, 'خروج')))),
    h('div', { class: 'sys-body' }, h('div', { class: 'sys-top' }, h('button', { class: 'sys-search', onclick: () => assistToggle(true) }, icon(NAV_IC.search, 18), h('span', {}, 'ابحث باسم أو كود أو لوحة، أو اسأل سؤال'), h('kbd', {}, 'Ctrl K')), h('span', { class: 'sp' }), hrClock(), ntfBell(), prefsBar(), umenu), h('main', { class: 'main', id: 'main' }))));
}
function changePw() {
  const o = h('input', { type: 'password' }), n = h('input', { type: 'password' }), e = h('div', { class: 'err' });
  modal('تغيير كلمة المرور', h('div', {}, h('div', { class: 'field' }, h('label', {}, 'كلمة المرور الحالية'), o), h('div', { class: 'field' }, h('label', {}, 'كلمة المرور الجديدة (8 أحرف على الأقل)'), n), e),
    [h('button', { class: 'btn', onclick: async () => { try { await api('password', { method: 'POST', body: { old: o.value, new: n.value } }); closeModal(); toast('تم تغيير كلمة المرور'); } catch (x) { e.textContent = tr(x.message); } } }, 'حفظ')], 460);
}
let modalEl = null;
function modal(title, body, actions, width) {
  closeOverlay(); modalEl = h('div', { class: 'overlay', onmousedown: (e) => { if (e.target === modalEl) closeModal(); } }, h('div', { class: 'modal', style: width ? `width:min(${width}px,100%)` : '' }, h('h3', {}, title), h('div', { class: 'modal-b' }, body), h('div', { class: 'actions' }, actions || [], h('button', { class: 'btn ghost', onclick: closeModal }, 'إغلاق'))));
  document.body.append(modalEl);
}
function closeOverlay() { if (modalEl) { modalEl.remove(); modalEl = null; } }
// closeModal: يقفل النافذة الصغيرة لو فيه، وإلا يقفل صفحة السجل المفتوحة ويرجع للقايمة
function closeModal() { if (modalEl) return closeOverlay(); if (!recEl) return; const back = recEl._back; recEl = null; history.replaceState(null, '', back); const n = S.routeN; setTimeout(() => { if (S.routeN === n && location.hash === back) route(); }); }
// صفحة السجل (فتح أو إضافة): بتتفتح صفحة كاملة مكان القايمة بدل نافذة فوقها، وزرار رجوع للقايمة (وزرار الرجوع في الموبايل/المتصفح كمان)
let recEl = null;
function recPage(title, body, actions, back, backLbl, navExtra) {
  closeOverlay(); const main = $('#main'); if (!main) return;
  recEl = h('div', { class: 'recpage' }, h('div', { class: 'rec-nav' }, h('button', { class: 'btn ghost sm rec-back', onclick: closeModal }, '→ ', 'رجوع', backLbl ? h('span', { class: 'muted' }, ' · ', backLbl) : null), h('span', { class: 'sp' }), navExtra || null),
    h('div', { class: 'modal rec' }, h('h3', {}, title), h('div', { class: 'modal-b' }, body), h('div', { class: 'actions' }, actions || [])));
  recEl._back = back; main.replaceChildren(recEl); window.scrollTo({ top: 0 }); main.scrollTop = 0;
}
// نوافذ التأكيد والسؤال داخل النظام (بدل نوافذ المتصفح): askConfirm ترجع true/false، و askText ترجع النص أو null عند الرجوع
function dialog(build) { return new Promise((resolve) => { let done = false; const ov = h('div', { class: 'overlay dlg' }); const onKey = (e) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); fin(null); } };
  const fin = (v) => { if (done) return; done = true; ov.remove(); document.removeEventListener('keydown', onKey, true); resolve(v); };
  ov.addEventListener('mousedown', (e) => { if (e.target === ov) fin(null); }); ov.append(build(fin)); document.body.append(ov); document.addEventListener('keydown', onKey, true); const f = ov.querySelector('textarea,input,button.btn'); if (f) f.focus(); }); }
function askConfirm(msg, okLabel, danger) { return dialog((fin) => h('div', { class: 'modal dlg-box', role: 'alertdialog', 'aria-modal': 'true' }, h('p', { class: 'dlg-msg' }, msg), h('div', { class: 'actions' }, h('button', { class: 'btn dlg-ok' + (danger ? ' danger' : ''), onclick: () => fin(true) }, okLabel || 'تأكيد'), h('button', { class: 'btn ghost', onclick: () => fin(null) }, 'رجوع')))).then(v => v === true); }
function askText(msg, def, opts = {}) { return dialog((fin) => { const ta = h('textarea', { rows: 3, class: 'dlg-in' }, def || ''); const er = h('div', { class: 'err' }); const go = () => { if (opts.required && !ta.value.trim()) { er.textContent = tr('لازم تكتب السبب'); ta.focus(); return; } fin(ta.value); };
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) go(); });
  return h('div', { class: 'modal dlg-box', role: 'dialog', 'aria-modal': 'true' }, h('label', { class: 'dlg-msg' }, msg), ta, er, h('div', { class: 'actions' }, h('button', { class: 'btn dlg-ok', onclick: go }, opts.ok || 'تأكيد'), h('button', { class: 'btn ghost', onclick: () => fin(null) }, 'رجوع'))); }); }
document.addEventListener('keydown', e => { if (e.key === 'Escape' && modalEl) { closeModal(); e.stopImmediatePropagation(); } });   // Escape يقفل النافذة المفتوحة فقط، وليس المساعد معها

// ---------- router ----------
async function route() {
  S.routeN = (S.routeN || 0) + 1; recEl = null;
  if (!S.meta || S.meta.user.must_change || S.meta.applicant || S.meta.driver || S.meta.agent) return; clearInterval(trkTimer); if (S.meta.portal) return portalRoute(); pillsOwner(); shell();
  const parts = location.hash.replace(/^#\//, '').split('/'); const k = parts[0] || 'dashboard'; const main = $('#main');
  try {
    paintPills(); loadPills().catch(() => {});   // الصفحة تتفتح فوراً بآخر عدّادات معروفة، والعدّادات تتحدّث في الخلفية
    if (k === 'dashboard') { await pageDashboard(main); const nn = ntfNudge(); if (nn) main.prepend(nn); }
    else if (k === 'statement') { let c = parts[1] || ''; try { c = decodeURIComponent(c); } catch {} await pageStatement(main, c); }
    else if (k === 'party') await pageParty(main, decodeURIComponent(parts[1] || ''));
    else if (k === 'tracking' && S.meta.entities.operations) await pageTracking(main, parts[1]);
    else if (k === 'approvals' && S.meta.user.approves) await pageApprovals(main);
    else if (k === 'signups' && S.meta.user.manager) await pageSignups(main);
    else if (k === 'agents' && (S.meta.user.manager || S.meta.user.finance || S.meta.user.role === 'data')) await pageAgents(main);
    else if (k === 'users') await pageUsers(main);
    else if (k === 'employee' && parts[1]) await pageEmployee(main, decodeURIComponent(parts[1]));
    else if (k === 'myhr' && HR_ALLOW.myhr(S.meta.user)) await pageMyHR(main);
    else if (k === 'attendance' && HR_ALLOW.attendance(S.meta.user)) await pageAttendance(main);
    else if (k === 'leaves' && HR_ALLOW.leaves(S.meta.user)) await pageLeaves(main);
    else if (k === 'payroll' && HR_ALLOW.payroll(S.meta.user)) await pagePayroll(main);
    else if (k === 'settings') pageSettings(main);
    else if (k === 'pricing' && S.meta.user.sees_prices) { if (parts[1] === 'analysis' && S.meta.user.finance) await pagePriceAnalysis(main); else await pagePricing(main); }
    else if (k === 'ratings' && S.meta.user.rating_tabs && S.meta.user.rating_tabs.length) await pageRatings(main, parts[1], parts[2]);
    else if (k === 'quotes' && S.meta.user.quotes) await pageQuotes(main);
    else if (k === 'pricelog' && S.meta.user.price_log && S.meta.user.price_log.length) await pagePriceLog(main);
    else if (k === 'squotes' && S.meta.user.sales_quotes) await pageSalesQuotes(main, parts[1] ? decodeURIComponent(parts[1]) : '');
    else if (k === 'workorders' && S.meta.entities.offers && S.meta.entities.operations) await pageWorkOrders(main, parts[1]);
    else if (k === 'journal' && S.meta.user.finance) await pageJournal(main);
    else if (k === 'trialbal' && S.meta.user.finance) await pageTrialBalance(main);
    else if (k === 'income' && S.meta.user.finance) await pageIncome(main);
    else if (k === 'sitestats' && ['admin', 'executive'].includes(S.meta.user.role)) await pageSiteStats(main);
    else if (k === 'intlprices' && ['admin', 'executive'].includes(S.meta.user.role)) await pageIntlPrices(main);
    else if (k === 'balancesheet' && S.meta.user.finance) await pageBalanceSheet(main);
    else if (k === 'cashbook' && S.meta.user.finance) await pageCashbook(main);
    else if (k === 'tax' && S.meta.user.finance) await pageTax(main);
    else if (k === 'audit' && S.meta.user.role === 'admin') await pageAudit(main);
    else if (k === 'supplier_change_requests') await pageRequests(main);
    else if (PARTY_VIEWS[k] && S.meta.entities.parties && (S.meta.user.party_sides || []).includes(k)) await pageEntity(main, 'parties', parts[1], k);
    else if (S.meta.entities[k]) await pageEntity(main, k, parts[1]);
    else main.append(h('p', {}, 'الصفحة غير موجودة'));
  } catch (e) { if (e.message !== 'سجّل الدخول') main.replaceChildren(h('p', { class: 'err' }, e.message)); }
}
// عدّادات القائمة الجانبية: ما ينتظر إجراءً من المستخدم الحالي
const PILL_TIP = { operations: 'نقلات جاهزة لاعتماد التسوية أو عليها عطلة بانتظار الاعتماد', approvals: 'حسابات وسجلات تنتظر موافقتك', tasks: 'مهام مفتوحة مكلَّف بها أو بانتظار اعتمادك', expenses: 'مصروفات بانتظار الاعتماد', supplier_change_requests: 'طلبات قيد المراجعة', shortages: 'بلاغات عجز بانتظار القرار', quotes: 'طلبات عروض محتاجة قرار أو فات ميعاد ردها', workorders: 'أوامر شغل مستنية سيارة وسائق', custody: 'عُهد سجّلها الأوبريشن بانتظار اعتمادك', incidents: 'نزاعات وحوادث مفتوحة' };
// عدّادات القائمة الجانبية: طلب واحد للسيرفر (/api/pills). بتتحدّث لو فات عليها 20 ثانية أو حصلت كتابة، ومش بتعطّل فتح الصفحة.
let PILLS_AT = 0, PILLS_REQ = null, PILLS_USER = '';
// مستخدم تاني دخل من نفس المتصفح: يبدأ بعدّاداته هو
function pillsOwner() { const who = S.meta && S.meta.user ? S.meta.user.username : ''; if (who !== PILLS_USER) { PILLS_USER = who; PILLS_AT = 0; S.pills = {}; } }
function paintPills() {
  for (const a of document.querySelectorAll('.side a[href^="#/"]')) { const pk = a.getAttribute('href').slice(2); const n = (S.pills || {})[pk]; const old = a.querySelector('.pill'); if (old) old.remove(); if (n) a.append(h('span', { class: 'pill', title: PILL_TIP[pk] || '' }, n)); }
  for (const g of document.querySelectorAll('.side .grp.acc')) { const n = [...g.querySelectorAll('.grp-b .pill')].reduce((a, x) => a + (+x.textContent || 0), 0); const gp = g.querySelector('.gp'); if (!gp) continue; gp.textContent = tr(n || ''); gp.hidden = !n; }   // عدّاد القسم = مجموع عدّادات صفحاته
}
async function loadPills(force) {
  pillsOwner();
  if (!force && PILLS_AT > WROTE_AT && Date.now() - PILLS_AT < 20000) return S.pills;
  if (PILLS_REQ) return PILLS_REQ;
  const req = api('pills').then((d) => { S.pills = d || {}; PILLS_AT = Date.now(); paintPills(); return S.pills; }).catch(() => S.pills).finally(() => { if (PILLS_REQ === req) PILLS_REQ = null; }); PILLS_REQ = req; return req;
}
window.addEventListener('hashchange', route);
async function boot() {
  S.meta = await api('meta'); invalidate(); const m = S.meta; const after = S.after; S.after = null;
  const up = (m.user && m.user.prefs) || {}; if (up.theme && up.theme !== THEME.pref) setTheme(up.theme, false); else if (!up.theme && PREF.theme) api('prefs', { method: 'PUT', body: { theme: THEME.pref } }).catch(() => {});
  if (up.lang && up.lang !== L10N.lang) { savePref('lang', up.lang); location.reload(); return; } if (!up.lang && PREF.lang) api('prefs', { method: 'PUT', body: { lang: L10N.lang } }).catch(() => {});
  // كل حساب يفتح في مكانه: الموظف في /staff والسائق في /driver، والعميل والمورد يفضلوا في الموقع أو في تطبيقهم
  const to = SITE ? (!m.applicant && (m.app === 'staff' || m.app === 'driver' || m.app === 'agent') ? m.app : '') : (m.app && m.app !== APP ? m.app : '');
  if (to) { location.replace('/' + to + '/' + (to === 'staff' && after ? '#/tracking/' + encodeURIComponent(after) : '')); return; }
  if (m.user.must_change) { S.after = after; return forcePw(); } S.tmpPw = null;
  if (m.applicant) { assistRemove(); return applicantApp(); }
  if (m.driver) { assistRemove(); return driverApp(); }
  if (m.agent) { assistRemove(); return agentApp(); }
  if (m.portal) { assistRemove(); ntfStart(); if (after) history.replaceState(null, '', '#/shipment/' + encodeURIComponent(after)); else if (!/^#\/(home|shipment|account|trucks|drivers|requests|request|quotes|me)(\/|$)/.test(location.hash)) history.replaceState(null, '', '#/home'); return portalRoute(); }
  assistInit(); ntfStart(); if (!location.hash || /^#\/(home|shipment|account|requests|request|me)(\/|$)/.test(location.hash)) location.hash = '#/dashboard'; route();
}

// ---------- الإشعارات: جرس وقائمة داخل التطبيق + إشعارات الموبايل (Web Push) ----------
const NTF = { unread: 0, timer: null };
const IC_BELL = ['M6 9a6 6 0 1 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9z', 'M10 20a2 2 0 0 0 4 0'];
const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const b64ToU8 = (s) => { const p = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - s.length % 4) % 4); return Uint8Array.from(atob(p), c => c.charCodeAt(0)); };
const ntfTxt = () => NTF.unread > 99 ? '99+' : String(NTF.unread || '');
function ntfBadge() { for (const el of document.querySelectorAll('.ntf-n')) { el.textContent = ntfTxt(); el.hidden = !NTF.unread; } }
async function ntfPoll() { if (!S.meta || S.meta.user.must_change || document.hidden) return; try { const r = await fetch('/api/notify/count', { headers: { 'X-Requested-With': 'app' }, credentials: 'same-origin' }); if (r.ok) { NTF.unread = (await r.json()).unread; ntfBadge(); } } catch {} }
function ntfBell() { return h('button', { class: 'ntf-bell', 'aria-label': 'الإشعارات', title: 'الإشعارات', onclick: ntfOpen }, icon(IC_BELL, 21), h('span', { class: 'ntf-n', hidden: !NTF.unread }, ntfTxt())); }
async function pushSub() { if (!pushSupported()) return null; try { const reg = await navigator.serviceWorker.ready; return await reg.pushManager.getSubscription(); } catch { return null; } }
// الجهاز اللي وافق على الإشعارات قبل كده بيتربط بالمستخدم الحالي أول ما يدخل
async function pushSync() { if (!pushSupported() || Notification.permission !== 'granted') return; const sub = await pushSub(); if (sub) api('notify/subscribe', { method: 'POST', body: sub.toJSON() }).catch(() => {}); }
async function pushEnable(key) {
  if (!pushSupported()) { toast('الجهاز أو المتصفح ده مش بيدعم إشعارات الموبايل', true); return false; }
  const perm = await Notification.requestPermission(); if (perm !== 'granted') { toast('الإشعارات مقفولة. افتحها من إعدادات المتصفح للموقع ده وجرّب تاني.', true); return false; }
  try { if (!key) key = (await api('notify')).push_key; const reg = await navigator.serviceWorker.ready; const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(key) });
    await api('notify/subscribe', { method: 'POST', body: sub.toJSON() }); toast('إشعارات الموبايل اتفعّلت على الجهاز ده'); return true; } catch (e) { toast('تعذر تفعيل الإشعارات: ' + (e.message || e), true); return false; }
}
async function pushDisable() { const sub = await pushSub(); if (!sub) return; try { await api('notify/unsubscribe', { method: 'POST', body: { endpoint: sub.endpoint } }); await sub.unsubscribe(); toast('اتوقفت إشعارات الموبايل على الجهاز ده'); } catch (e) { fail(e); } }
function goUrl(url) { const [pth, hash] = String(url || '/').split('#'); if (pth === location.pathname || (pth === '/' + APP + '/')) { if (hash != null && location.hash !== '#' + hash) location.hash = '#' + hash; else if (S.meta) (S.meta.portal ? portalRoute : route)(); } else location.href = url; }
async function ntfOpen() {
  let d; try { d = await api('notify'); } catch (e) { return fail(e); } NTF.unread = d.unread; ntfBadge(); const sub = await pushSub(); const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  await dialog((fin) => { const again = () => { fin(null); ntfOpen(); };
    const pushRow = !pushSupported() ? h('div', { class: 'asst-chk' }, h('span', {}, ios ? 'على الآيفون: ضيف التطبيق للشاشة الرئيسية الأول (زرار المشاركة ← إضافة إلى الشاشة الرئيسية)، وافتحه من الأيقونة، وبعدها فعّل الإشعارات من هنا.' : 'المتصفح ده مش بيدعم إشعارات الموبايل. الإشعارات هتفضل تظهر هنا جوه التطبيق.'))
      : Notification.permission === 'denied' ? h('div', { class: 'asst-chk warn' }, h('span', {}, 'الإشعارات مقفولة من إعدادات المتصفح. افتحها للموقع ده من الإعدادات عشان توصلك على الموبايل.'))
      : sub && d.devices ? h('div', { class: 'asst-chk ok' }, h('span', {}, 'إشعارات الموبايل شغالة على الجهاز ده.'), h('span', { class: 'q-acts' }, h('button', { class: 'btn sm ghost', onclick: async () => { try { await api('notify/test', { method: 'POST', body: { url: location.pathname } }); toast('اتبعت إشعار تجربة'); } catch (e) { fail(e); } } }, 'جرّب'), h('button', { class: 'btn sm ghost', onclick: async () => { await pushDisable(); again(); } }, 'إيقاف')))
      : h('div', { class: 'asst-chk warn' }, h('span', {}, 'فعّل إشعارات الموبايل عشان يوصلك التنبيه حتى والتطبيق مقفول.'), h('button', { class: 'btn sm gold', onclick: async () => { if (await pushEnable(d.push_key)) again(); } }, 'فعّل الإشعارات'));
    const open = async (x) => { if (!x.read_at) api('notify/read', { method: 'POST', body: { id: x.id } }).then(r => { NTF.unread = r.unread; ntfBadge(); }).catch(() => {}); fin(null); closeModal(); goUrl(x.url); };
    return h('div', { class: 'modal dlg-box wide ntf-box', role: 'dialog', 'aria-modal': 'true' }, h('h3', { class: 'dlg-msg' }, 'الإشعارات'), pushRow,
      d.items.length ? h('div', { class: 'ntf-list' }, d.items.map(x => h('button', { class: 'ntf-i' + (x.read_at ? '' : ' new'), onclick: () => open(x) }, h('b', {}, x.title), h('span', {}, x.body || ''), h('small', { class: 'muted' }, fmtDT(x.at))))) : h('div', { class: 'panel muted' }, 'لسه مفيش إشعارات.'),
      h('div', { class: 'actions' }, d.unread ? h('button', { class: 'btn', onclick: async () => { try { const r = await api('notify/read', { method: 'POST', body: { all: true } }); NTF.unread = r.unread; ntfBadge(); again(); } catch (e) { fail(e); } } }, 'علّم الكل مقروء') : null, h('button', { class: 'btn ghost', onclick: () => fin(null) }, 'إغلاق'))); });
}
// تنبيه لمرة واحدة يقترح تفعيل إشعارات الموبايل
function ntfNudge() {
  if (!pushSupported() || Notification.permission !== 'default' || PREF.ntfNo) return null; const el = h('div', { class: 'asst-chk warn ntf-nudge' });
  el.append(h('span', {}, 'فعّل الإشعارات عشان يوصلك أي جديد على موبايلك فوراً، حتى والتطبيق مقفول.'), h('span', { class: 'q-acts' }, h('button', { class: 'btn sm gold', onclick: async () => { if (await pushEnable()) el.remove(); } }, 'فعّل الإشعارات'), h('button', { class: 'btn sm ghost', onclick: () => { savePref('ntfNo', 1); el.remove(); } }, 'مش دلوقتي')));
  return el;
}
function ntfStart() { pushSync(); ntfPoll(); if (!NTF.timer) NTF.timer = setInterval(ntfPoll, 60000); }
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', (e) => { const m = e.data || {}; if (m.type === 'open') { closeModal(); goUrl(m.url); }
  if (m.type === 'notify') { ntfPoll(); if (S.meta && S.meta.portal && /^#\/(quotes|requests|home)/.test(location.hash) && !modalEl && !document.querySelector('.overlay.dlg')) portalRoute(); } });
document.addEventListener('visibilitychange', () => { if (!document.hidden) ntfPoll(); });

// ---------- اللوحات (أعمدة وكروت): العملاء المحتملون بالمراحل، والمهام داخل مشاريع ----------
// عرض محتاج متابعة: مستني رد العميل من 3 أيام، أو لسه ما اتسعّرش / ما اتبعتش من يومين
const OFFER_OPEN = ['جديد', 'قيد التسعير', 'مرسل للعميل', 'تفاوض'], OFFER_LOST = ['مرفوض', 'ملغي'];
const offerStale = (r) => r.idle_days != null && (['مرسل للعميل', 'تفاوض'].includes(r.status) ? r.idle_days >= 3 : ['جديد', 'قيد التسعير'].includes(r.status) ? r.idle_days >= 2 : false);
const daysAgo = (iso) => { const t = Date.parse(iso); return Number.isNaN(t) ? null : Math.round((Date.parse(todayISO()) - t) / 86400000); };
async function offerMove(r, to) {
  if (r.approval && r.approval !== 'معتمد') throw new Error('العرض لسه مستني موافقة الإدارة ومش هيتحرك قبلها.');
  const body = { status: to };
  if (to === 'تم الاتفاق') { if ('calc' in r && !r.calc) throw new Error('حدد طريقة الحساب في العرض الأول (وزن / عدد / إيجار يومي / شهري / مبلغ مقطوع) قبل تحويله لأمر شغل'); if ('price' in r && !(r.price > 0) && !await askConfirm(`العرض ${r.code} لسه من غير سعر للعميل، ففاتورة العميل مش هتطلع لوحدها أول ما النقلة تبدأ. تحوله لأمر شغل برضه؟`)) return false;
    if (!await askConfirm(`تحويل العرض ${r.code} لأمر شغل؟ هيروح للتشغيل (أوامر الشغل) عشان يتضاف عليه سيارة وسائق.`)) return false; }
  if (OFFER_LOST.includes(to)) { const why = await askText(to === 'مرفوض' ? 'سبب رفض العميل للعرض (بيتسجل عشان نعرف بنخسر ليه):' : 'سبب إلغاء العرض:', r.reason || '', { required: true }); if (why === null) return false; if (!why.trim()) throw new Error('لازم تكتب السبب'); body.reason = why.trim(); }
  await api('offers/' + encodeURIComponent(r.code), { method: 'PUT', body }); return { status: to === 'تم الاتفاق' ? 'أمر شغل (تم الاتفاق)' : to };
}
// مؤشرات فوق لوحة العروض: كل كارت بيفلتر اللوحة بضغطة
function offerInsights(rows, ui, draw) {
  const seeP = rows.some(r => 'price' in r); const val = (rs) => rs.reduce((a, r) => a + (curOf(r.currency) !== BASE_CUR ? 0 : (+r.price || 0) * (+r.trucks_needed > 0 ? +r.trucks_needed : 1)), 0);   // قيمة العروض بالجنيه فقط
  const open = rows.filter(r => OFFER_OPEN.includes(r.status)), wait = rows.filter(r => ['مرسل للعميل', 'تفاوض'].includes(r.status)), stale = rows.filter(offerStale), pend = rows.filter(r => r.approval === 'بانتظار الموافقة');
  const recent = rows.filter(r => { const d = daysAgo(r.date); return d != null && d <= 90; }), won = recent.filter(r => r.status === 'تم الاتفاق'), lost = recent.filter(r => OFFER_LOST.includes(r.status)); const rate = won.length + lost.length ? Math.round(won.length / (won.length + lost.length) * 100) : null;
  const why = new Map(); for (const r of lost) { const k = String(r.reason || '').trim(); if (k) why.set(k, (why.get(k) || 0) + 1); } const top = [...why.entries()].sort((x, y) => y[1] - x[1])[0];
  const card = (k, n, l, sub, warn) => h('button', { class: 'card ins' + (ui.only === k ? ' on' : '') + (warn ? ' warn' : ''), type: 'button', 'aria-pressed': ui.only === k ? 'true' : 'false', onclick: () => { ui.only = ui.only === k ? '' : k; draw(); } }, h('div', { class: 'n' }, n), h('div', { class: 'l' }, l), sub ? h('small', {}, sub) : null);
  return h('div', { class: 'cards ins-row' }, card('open', open.length, 'عروض مفتوحة', seeP && val(open) ? ['بقيمة', ' ', fmtNum(val(open)), ' ', 'جنيه'] : null),
    card('wait', wait.length, 'مستنية رد العميل', seeP && val(wait) ? ['بقيمة', ' ', fmtNum(val(wait)), ' ', 'جنيه'] : null),
    card('stale', stale.length, 'محتاجة متابعة', 'من غير حركة من يومين أو أكتر', stale.length > 0),
    pend.length ? card('pend', pend.length, 'بانتظار موافقة الإدارة', null, true) : null,
    h('div', { class: 'card' }, h('div', { class: 'n' }, rate == null ? '—' : rate + '%'), h('div', { class: 'l' }, 'نسبة التحويل لأمر شغل (آخر 90 يوم)'), h('small', {}, [String(won.length), ' ', 'اتفقنا', ' • ', String(lost.length), ' ', 'خسرنا'])),
    top ? h('div', { class: 'card txt' }, h('div', { class: 'n' }, top[0]), h('div', { class: 'l' }, 'أكتر سبب بنخسر بيه (آخر 90 يوم)'), h('small', {}, [String(top[1]), ' ', 'عرض'])) : null);
}
const BOARDS = {
  offers: { col: 'status', cols: () => ['جديد', 'قيد التسعير', 'مرسل للعميل', 'تفاوض', 'تم الاتفاق', 'مرفوض', 'ملغي'], colors: { 'جديد': '#6C5CE7', 'قيد التسعير': '#F39C12', 'مرسل للعميل': '#2D8CFF', 'تفاوض': '#E67E22', 'تم الاتفاق': '#27AE60', 'مرفوض': '#C0392B', 'ملغي': '#95A0B4' }, addIn: (c) => c === 'جديد', addLabel: 'عرض سعر جديد', countTip: 'جولات التفاوض على السعر',
    keep: (r) => OFFER_OPEN.includes(r.status) || (daysAgo(r.date) ?? 0) <= 30, note: 'اسحب الكارت من عمود لعمود عشان تغيّر حالته. السحب على "تم الاتفاق" بيحوله لأمر شغل، وعلى "مرفوض" أو "ملغي" بيطلب السبب. أعمدة العروض المقفولة بتعرض آخر 30 يوم بس، والباقي في عرض الجدول.',
    only: (r, ui) => !ui.only || (ui.only === 'open' ? OFFER_OPEN.includes(r.status) : ui.only === 'wait' ? ['مرسل للعميل', 'تفاوض'].includes(r.status) : ui.only === 'stale' ? offerStale(r) : ui.only === 'pend' ? r.approval === 'بانتظار الموافقة' : true), top: offerInsights,
    card: (r) => { const wait = r.approval && r.approval !== 'معتمد', stale = offerStale(r);
      return { title: r.client_name || r.client, sub: `${r.from_place || '؟'} ← ${r.to_place || '؟'}${r.cargo ? ' • ' + r.cargo : ''}`, tag: wait ? r.approval : r.market ? 'منشور للموردين' : r.ops_count ? `${r.ops_count} نقلة` : '', tagBg: wait ? '#FFE699' : r.market ? '#DCE9FB' : '#DDF3E4', who: r.sales_name,
        count: r.price_rounds || null, extra: [r.trucks_needed ? `${r.trucks_needed} شاحنة` : '', 'price' in r && r.price ? moneyC(r.price, r.currency) : ''].filter(Boolean).join(' • '), next: stale ? `محتاج متابعة: ${r.idle_days} يوم من غير حركة` : (r.code + ' • ' + fmtDate(r.date)), late: stale }; },
    move: offerMove },
  leads: { col: 'stage', cols: () => S.meta.lists.lead_stages || [], colors: { 'جديدة': '#6C5CE7', 'تم التواصل': '#2D8CFF', 'اجتماع ومعاينة': '#00A3A3', 'تم إرسال العرض': '#F39C12', 'قيد التفاوض': '#E67E22', 'تم الفوز': '#27AE60', 'مفقودة': '#95A0B4' }, addIn: (c) => !['تم الفوز', 'مفقودة'].includes(c), addLabel: 'عميل محتمل جديد',
    card: (r) => { const dq = r.data_quality === 'محتاجة تصحيح', iss = dq ? String(r.issues || '').split(' • ') : [];
      return { title: r.name, sub: [r.contact, r.phone].filter(Boolean).join(' • '), tag: r.followup_status || r.source, tagBg: FOLLOW_BG[r.followup_status] || '#EEF1F8', label: r.tag, labelBg: fieldBadge('leads', 'tag', r.tag), who: r.sales_name, count: r.contacts_count, extra: r.expected_trucks ? `${r.expected_trucks} شاحنة / شهر` : '',
        next: dq ? '⚠ ' + iss[0] + (iss.length > 1 ? ` (+${iss.length - 1})` : '') : r.next_followup ? 'متابعة ' + fmtDate(r.next_followup) : '', late: dq, act: canSQ() ? { label: '+ عرض سعر', run: () => sqNew(r.client ? { client: r.client } : { lead: r.code }) } : canQuoteLead(r) ? { label: '+ طلب', run: () => leadQuote(r) } : null }; },
    fold: ['مفقودة'], filters: [{ k: 'tag', all: 'كل الوسوم' }], only: (r, ui) => !ui.dq || r.data_quality === 'محتاجة تصحيح', top: (rows, ui, draw) => dqBar(rows, ui, draw),
    move: async (r, to) => { if (needLog(r, to)) { quickLog({ lead: r.code }, r.name, { note: LOG_NOTE(to), after: async () => { const res = await BOARDS.leads.move(Object.assign({}, r, { contacts_count: 1 }), to); if (res === false) { invalidate(); route(); return; } toast('تم النقل إلى: ' + ((res && res.status) || to)); invalidate(); route(); } }); return false; }
      const body = { stage: to }; if (to === 'مفقودة') { const why = await askText('سبب الخسارة:', '', { required: true, ok: 'تحديد كمفقودة' }); if (why === null) return false; body.reason = why.trim(); }
      if (to === 'تم الفوز' && !r.client) { const ct = await askClientType(r.name); if (!ct) return false; body.client_type = ct; }
      const res = await api('leads/' + r.code, { method: 'PUT', body }); return res && res.client ? { status: `${to} (${res.client})` } : null; } },
  tasks: { col: 'status', cols: () => ['جديدة', 'قيد التنفيذ', 'بانتظار الاعتماد', 'مكتملة'], colors: { 'جديدة': '#6C5CE7', 'قيد التنفيذ': '#F39C12', 'بانتظار الاعتماد': '#2D8CFF', 'مكتملة': '#27AE60' }, addIn: (c) => c === 'جديدة', addLabel: 'مهمة جديدة', projects: true,
    card: (r, ui) => ({ title: r.title, sub: ui && ui.project ? '' : (r.project_name || ''), tag: r.priority, tagBg: ({ 'عاجلة': '#FAD4D0', 'عالية': '#FDE3C8', 'متوسطة': '#E4E9FB', 'منخفضة': '#E6F4EA' })[r.priority] || '#EEF1F8', who: r.assignee_name, count: null, extra: r.code, next: r.due ? fmtDate(r.due) + (r.due_status && r.due_status !== 'قادمة' ? ' • ' + r.due_status : '') : '', late: r.due_status === 'متأخرة' }),
    move: (r, to) => { const open = ['جديدة', 'قيد التنفيذ'].includes(r.status), endCol = r.needs_approval === 'نعم' ? 'بانتظار الاعتماد' : 'مكتملة';   // المهمة اللي محتاجة اعتماد تنتهي في عمود الاعتماد، والباقي في المكتملة
      if (open && ['مكتملة', 'بانتظار الاعتماد'].includes(to) && to !== endCol) return Promise.reject(new Error(r.needs_approval === 'نعم' ? 'المهمة دي محتاجة اعتماد: اسحبها على عمود (بانتظار الاعتماد).' : 'المهمة دي مش محتاجة اعتماد: اسحبها على عمود (مكتملة).'));
      const act = r.status === 'جديدة' && to === 'قيد التنفيذ' ? 'start' : open && to === endCol ? 'done' : r.status === 'بانتظار الاعتماد' && to === 'مكتملة' ? 'approve' : null; if (!act) return Promise.reject(new Error('النقلة دي مش متاحة بالسحب. افتح المهمة واستخدم الأزرار.')); return api(`tasks/${r.code}/${act}`, { method: 'POST', body: { note: '' } }); } },
};
const fieldBadge = (key, k, v) => { const e = S.meta.entities[key], f = e && e.fields.find(x => x.k === k); return (f && f.badge && f.badge[v]) || null; };   // لون الشارة المعرّف للحقل في meta.js
const FOLLOW_BG = { 'متأخرة': '#FAD4D0', 'اليوم': '#FFE9B0', 'هذا الأسبوع': '#DCE9FB', 'قادمة': '#DDF3E4', 'خامل': '#FDE3C8', 'لم يتم التواصل': '#E8EAF0', 'بدون موعد': '#EEF1F8' };
// ترتيب الصفوف في اللوحة والجدول (نفس ui.sort): الافتراضي الأحدث أولاً، وفيه اختيارات تانية زي المتأخر في المتابعة
const ROW_ORDERS = { leads: [['-id', 'الأحدث أولاً'], ['due_at', 'المتأخر والأقرب موعداً أولاً'], ['-days_idle', 'الأطول من غير تواصل'], ['id', 'الأقدم أولاً']] };
const isLate = (r) => r.followup_status === 'متأخرة' || /فات/.test(r.next_reminder || '');   // متابعة فات ميعادها أو تذكير فات
function rowCmp(fields, sort) { const desc = sort.startsWith('-'), k = sort.replace(/^-/, ''); const sf = k === 'id' ? { k: 'id', t: 'int' } : fields.find(f => f.k === k) || fields[0];
  return (a, b) => { const x = a[sf.k], y = b[sf.k]; const bx = x == null || x === '', by = y == null || y === ''; if (bx || by) return bx && by ? (+b.id || 0) - (+a.id || 0) : bx ? 1 : -1;   // الفارغ في الآخر دائماً، تصاعدي أو تنازلي
    const c = isNum(sf.t) ? x - y : String(x).localeCompare(String(y), 'ar', { numeric: true }); return (desc ? -c : c) || (+b.id || 0) - (+a.id || 0); }; }
function orderCtl(key, ui, rows, draw) { const O = ROW_ORDERS[key]; if (!O) return null; const n = rows.filter(isLate).length;
  return [h('select', { class: 'kfilter', title: 'الترتيب', onchange: (e) => { ui.sort = e.target.value; ui.page = 0; draw(); } }, O.some(([v]) => v === ui.sort) ? null : h('option', { value: ui.sort, selected: true }, 'حسب عمود الجدول'), O.map(([v, l]) => h('option', { value: v, selected: ui.sort === v }, l))),
    n || ui.late ? h('button', { class: 'btn ghost' + (ui.late ? ' on' : ''), onclick: () => { ui.late = !ui.late; ui.page = 0; draw(); } }, '⏰ المتأخر بس', h('small', {}, ` (${n})`)) : null]; }
function viewTabs(ui, draw) { const tab = (k, l) => h('button', { class: 'vtab' + ((ui.view || 'board') === k ? ' on' : ''), onclick: () => { ui.view = k; draw(); } }, l); return h('div', { class: 'vtabs' }, tab('board', 'عرض اللوحة'), tab('table', 'عرض الجدول')); }
const initials = (n) => String(n || '').trim().split(/\s+/).slice(0, 2).map(w => w.charAt(0)).join('‌');
const AV_COLORS = ['#6C5CE7', '#00A3A3', '#E67E22', '#2D8CFF', '#C0392B', '#27AE60', '#8E44AD'];
const avColor = (n) => AV_COLORS[[...String(n || '')].reduce((a, ch) => a + ch.charCodeAt(0), 0) % AV_COLORS.length];
// نوع العميل وقت تحويل العميل المحتمل (لما المرحلة تبقى: تم الفوز)
function askClientType(name) { return dialog((fin) => h('div', { class: 'modal dlg-box', role: 'dialog', 'aria-modal': 'true' }, h('p', { class: 'dlg-msg' }, 'هيتسجّل ', h('b', {}, name || ''), ' عميل جديد بنفس البيانات، والعروض والتواصل والتعليقات بتتنقل له. نوع العميل؟'),
  h('div', { class: 'actions' }, h('button', { class: 'btn dlg-ok', onclick: () => fin('عميل مباشر') }, 'عميل مباشر'), h('button', { class: 'btn gold', onclick: () => fin('عميل باطن') }, 'عميل باطن'), h('button', { class: 'btn ghost', onclick: () => fin(null) }, 'رجوع')))); }
function boardView(main, { key, ent, rows, ui, openForm, draw }) {
  const B = BOARDS[key]; const cols = B.cols(); const q = (ui.search || '').trim(); let dragged = null;
  const projects = B.projects ? (S.data.projects || []) : null; if (B.projects && ui.project && ui.project !== '-' && !projects.some(p => p.code === ui.project)) ui.project = '';
  const inProject = (r) => !B.projects || !ui.project ? true : ui.project === '-' ? !r.project : r.project === ui.project;
  if (ui.who && !rows.some(r => (r.sales_name || r.assignee_name) === ui.who)) ui.who = '';   // فلتر مسؤول لم يعد موجوداً لا يخفي الكروت
  const flt = (B.filters || []).map(fl => Object.assign({ vals: [...new Set(rows.map(r => r[fl.k]).filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b), 'ar')) }, fl)); ui.filters = ui.filters || {};
  flt.forEach(fl => { if (ui.filters[fl.k] && !fl.vals.includes(ui.filters[fl.k])) ui.filters[fl.k] = ''; });   // نفس فلتر الجدول (ui.filters)، فالاختيار بيفضل لما تبدّل بين الكروت والجدول
  const list = rows.filter(r => (!B.keep || B.keep(r)) && (!B.only || B.only(r, ui)) && inProject(r) && (!ui.late || isLate(r)) && (!q || ent.fields.some(f => String(r[f.k] ?? '').includes(q))) && (!ui.who || (r.sales_name || r.assignee_name) === ui.who) && flt.every(fl => !ui.filters[fl.k] || r[fl.k] === ui.filters[fl.k]));
  const people = [...new Set(rows.map(r => r.sales_name || r.assignee_name).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ar'));
  const cardEl = (r) => { const c = B.card(r, ui); const el = h('div', { class: 'kcard' + (c.late ? ' late' : ''), draggable: ent.can.update ? 'true' : null, tabindex: 0, onclick: () => openForm(r), onkeydown: (e) => { if (e.key === 'Enter') openForm(r); } },
      c.tag || c.label ? h('div', { class: 'ktags' }, c.tag ? h('span', { class: 'ktag', style: 'background:' + c.tagBg }, c.tag) : null, c.label ? h('span', { class: 'ktag', style: 'background:' + (c.labelBg || '#EEF1F8') }, c.label) : null) : null, h('b', {}, c.title), c.sub ? h('small', {}, c.sub) : null, c.next ? h('small', { class: c.late ? 'err' : '' }, c.next) : null, r.next_reminder ? h('small', { class: 'krem' + (/فات/.test(r.next_reminder) ? ' late' : '') }, r.next_reminder) : null, c.act ? h('button', { class: 'kact', draggable: 'false', onclick: (e) => { e.stopPropagation(); c.act.run(); }, onkeydown: (e) => e.stopPropagation() }, c.act.label) : null,
      h('div', { class: 'kfoot' }, c.who ? h('span', { class: 'kav', style: 'background:' + avColor(c.who), title: c.who }, initials(c.who)) : h('span', {}), c.who ? h('span', { class: 'kwho' }, c.who) : null, h('span', { class: 'sp' }), c.extra ? h('span', { class: 'kx' }, c.extra) : null, c.count != null ? h('span', { class: 'kx', title: B.countTip || 'عدد التواصلات' }, icon(['M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.4A8 8 0 1 1 21 12z'], 15), ' ' + c.count) : null));
    el.addEventListener('dragstart', (e) => { dragged = r; el.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', r.code); } catch {} }); el.addEventListener('dragend', () => { dragged = null; el.classList.remove('drag'); }); return el; };
  const isShut = (name) => !!(B.fold && B.fold.includes(name) && !(ui.unfold || {})[name]);   // عمود مطوي زي الفولدر (زي مفقودة)
  const colEl = (name) => { const items = list.filter(r => r[B.col] === name).sort(ROW_ORDERS[key] ? rowCmp(ent.fields, ui.sort || '-id') : (a, b) => (+b.id || 0) - (+a.id || 0)); /* الأحدث فوق: الكارت الجديد يظهر أول العمود، إلا لو اختار ترتيب تاني */ const color = B.colors[name] || '#6C5CE7';
    const fold = B.fold && B.fold.includes(name), shut = isShut(name), tgl = () => { ui.unfold = Object.assign({}, ui.unfold, { [name]: shut }); draw(); };   // عمود مطوي زي الفولدر (زي مفقودة): بيتفتح بالضغط، والسحب عليه شغال وهو مقفول
    const head = h('header', fold ? { style: 'cursor:pointer', title: shut ? 'افتح' : 'اقفل', onclick: tgl } : {}, h('i', { style: 'background:' + color }), h('b', {}, name), h('span', { class: 'kn' }, items.length), fold && !shut ? h('span', { class: 'muted', style: 'display:inline-flex' }, icon(['M3 7l5 5-5 5', 'M21 7l-5 5 5 5'], 16)) : null);
    const el = shut ? h('section', { class: 'kcol', title: 'اضغط للفتح', style: 'min-height:320px;padding:12px 0 14px;overflow:hidden;cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:10px', onclick: tgl },   // مقفول: شريط رأسي رفيع، الاسم والعدد بالطول
        h('span', { style: `width:100%;height:4px;margin-top:-12px;border-radius:16px 16px 0 0;background:${color}` }), h('span', { class: 'kn', style: 'margin:0' }, items.length), h('b', { style: 'writing-mode:vertical-rl;font-size:14px;color:var(--ink)' }, name), h('span', { class: 'muted', style: 'display:inline-flex;margin-top:auto' }, icon(['M8 7l-5 5 5 5', 'M16 7l5 5-5 5'], 16))) : h('section', { class: 'kcol' }, head,
      ent.can.create && B.addIn(name) ? h('button', { class: 'kadd', style: 'background:' + color, onclick: () => openForm(null, Object.assign({ [B.col]: name }, B.projects && ui.project && ui.project !== '-' ? { project: ui.project } : {})) }, '+ ' + B.addLabel) : null,
      h('div', { class: 'klist' }, items.length ? items.map(cardEl) : h('div', { class: 'kempty' }, 'لا يوجد')));
    el.addEventListener('dragover', (e) => { if (dragged && dragged[B.col] !== name) { e.preventDefault(); el.classList.add('over'); } }); el.addEventListener('dragleave', () => el.classList.remove('over'));
    el.addEventListener('drop', async (e) => { e.preventDefault(); el.classList.remove('over'); const r = dragged; if (!r || r[B.col] === name) return; try { const res = await B.move(r, name); if (res === false) return; toast('تم النقل إلى: ' + ((res && res.status) || name)); invalidate(); route(); } catch (x) { fail(x); } }); return el; };
  const pjBar = projects ? h('div', { class: 'pjbar' }, [['', 'كل المهام', rows], ...projects.filter(p => p.status !== 'منتهي' || ui.project === p.code).map(p => [p.code, p.name, rows.filter(r => r.project === p.code), p]), ['-', 'بدون مشروع', rows.filter(r => !r.project)]].map(([code, name, rs, p]) => { const done = rs.filter(r => r.status === 'مكتملة').length, tot = rs.filter(r => r.status !== 'ملغاة').length;
      return h('button', { class: 'pj' + ((ui.project || '') === code ? ' on' : ''), onclick: () => { ui.project = code; draw(); } }, h('b', {}, name), h('small', {}, tot ? `المكتمل ${done} من ${tot}` : 'لا توجد مهام'), h('span', { class: 'pjbar-p' }, h('span', { style: `width:${tot ? Math.round(done / tot * 100) : 0}%` })), p && p.due ? h('small', {}, 'الموعد ' + fmtDate(p.due)) : null); }),
    h('button', { class: 'pj new', onclick: () => projectForm(null) }, '+ مشروع جديد')) : null;
  const cur = projects && ui.project && ui.project !== '-' ? projects.find(p => p.code === ui.project) : null;
  main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, cur ? cur.name : ent.title), cur ? h('span', { class: 'badge', style: 'background:' + ({ 'نشط': '#BDD7EE', 'متوقف': '#FFE699', 'منتهي': '#C6EFCE' }[cur.status] || '#eee') }, cur.status) : null, viewTabs(ui, draw), h('span', { class: 'sp' }), orderCtl(key, ui, rows, draw),
      cur ? h('button', { class: 'btn ghost', onclick: () => projectForm(cur) }, 'تعديل المشروع') : null, people.length > 1 ? h('select', { class: 'kfilter', onchange: (e) => { ui.who = e.target.value; draw(); } }, h('option', { value: '' }, 'كل المسؤولين'), people.map(p => h('option', { value: p, selected: ui.who === p }, p))) : null,
      ...flt.filter(fl => fl.vals.length).map(fl => h('select', { class: 'kfilter', onchange: (e) => { ui.filters[fl.k] = e.target.value; draw(); } }, h('option', { value: '' }, fl.all), fl.vals.map(v => h('option', { value: v, selected: ui.filters[fl.k] === v }, v)))),
      h('input', { type: 'search', class: 'kfilter', placeholder: 'بحث…', value: ui.search || '', onchange: (e) => { ui.search = e.target.value; draw(); } })),
    ...[cur && cur.details ? h('p', { class: 'muted', style: 'margin:-4px 0 10px' }, cur.details) : null, pjBar, B.top ? B.top(rows, ui, draw) : null, B.note ? h('p', { class: 'muted', style: 'margin:0 0 10px' }, B.note) : null, h('div', { class: 'kboard' + (cols.length > 5 ? ' kb-slim' : ''), style: cols.some(isShut) ? 'grid-template-columns:' + cols.map(c => isShut(c) ? '52px' : matchMedia('(max-width:820px)').matches ? '82vw' : cols.length > 5 ? 'minmax(204px,1fr)' : 'minmax(264px,1fr)').join(' ') : null }, cols.map(colEl))].filter(Boolean));
}
function projectForm(row) {
  load('employees').catch(() => []).then(E => { const nm = h('input', { value: row ? row.name : '' }), mg = h('select', {}, h('option', { value: '' }, '— بدون —'), E.map(x => h('option', { value: x.code, selected: row && row.manager === x.code }, `${x.code} — ${x.name}`))), st = h('select', {}, ['نشط', 'متوقف', 'منتهي'].map(x => h('option', { value: x, selected: row && row.status === x }, x))), due = h('input', { type: 'date', value: row ? row.due || '' : '' }), det = h('textarea', { rows: 3 }, row ? row.details || '' : ''), err = h('div', { class: 'err' });
    modal(row ? 'تعديل المشروع — ' + row.name : 'مشروع جديد', h('div', {}, h('div', { class: 'grid' }, h('div', { class: 'field' }, h('label', {}, 'اسم المشروع *'), nm), h('div', { class: 'field' }, h('label', {}, 'مسؤول المشروع'), mg), h('div', { class: 'field' }, h('label', {}, 'الحالة'), st), h('div', { class: 'field' }, h('label', {}, 'موعد الانتهاء'), due), h('div', { class: 'field full' }, h('label', {}, 'الوصف'), det)), err, h('small', { class: 'muted' }, 'بعد الحفظ افتح المشروع وأضف مهامه الفرعية من عمود "جديدة".')),
      [h('button', { class: 'btn', onclick: async () => { try { const body = { name: nm.value, manager: mg.value || null, status: st.value, due: due.value || null, details: det.value || null }; let code = row && row.code; if (row) await api('projects/' + row.code, { method: 'PUT', body }); else code = (await api('projects', { method: 'POST', body })).code; closeModal(); toast('تم حفظ المشروع'); invalidate(); if (S.ui.tasks) S.ui.tasks.project = code; route(); } catch (e) { err.textContent = tr(e.message); } } }, 'حفظ')], 680); });
}

// ---------- generic entity table ----------
function csvEscape(v) { v = v == null ? '' : String(v); if (/^[=+\-@\t\r]/.test(v) && Number.isNaN(Number(v.replace(/[,%]/g, '')))) v = "'" + v;   // نص يبدأ بعلامة معادلة يُكتب كنص حتى لا ينفَّذ في الإكسيل
  return /[",;\t\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
function download(name, text) { const a = h('a', { href: URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' })), download: name }); document.body.append(a); a.click(); a.remove(); }
function parseCSV(text) {
  const rows = []; let row = [], cur = '', q = false; text = text.replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) { const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true; else if (c === ',' || c === ';' || c === '\t') { row.push(cur); cur = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.some(x => x !== '')) rows.push(row); row = []; } else cur += c; }
  row.push(cur); if (row.some(x => x !== '')) rows.push(row); return rows;
}
function matchFilter(f, v, q, exact) {
  q = arDigits(q.trim()); if (!q) return true; const disp = arDigits(fmt(f, v)); const raw = v == null ? '' : arDigits(v);
  if (exact) return raw === q;                                   // فلتر القائمة المنسدلة: تطابق كامل. البحث الحر: جزء من النص
  if (isNum(f.t)) { const k = f.t === 'pct' ? 100 : 1; const m = q.match(/^(>=|<=|>|<|=)?\s*(-?[\d.,]+)%?$/); const r = q.match(/^(-?[\d.]+)\s*-\s*(-?[\d.]+)$/); const n = +(+v * k).toFixed(6);
    if (m && v != null && v !== '') { const x = parseFloat(m[2].replace(/,/g, '')); const op = m[1] || '='; return op === '>' ? n > x : op === '<' ? n < x : op === '>=' ? n >= x : op === '<=' ? n <= x : n === x; }
    if (r && v != null && v !== '') return n >= +r[1] && n <= +r[2]; }
  return (disp + ' ' + raw).toLowerCase().includes(q.toLowerCase());
}
// الحسابات: صفحة واحدة بتلات تبويبات (الحركات، العُهد، فواتير الإيجار)، وكل تبويب بصلاحياته. جوه الحركات الفلتر بالنوع (فواتير / تحصيل / سداد)
const ACC_TABS = [['ledger', 'الحركات: فواتير وتحصيل وسداد'], ['custody', 'العُهد'], ['rent_bills', 'فواتير الإيجار']];
function accTabs(key) { const E = S.meta.entities; const ts = ACC_TABS.filter(([k]) => E[k]); if (!ACC_TABS.some(([k]) => k === key) || ts.length < 2) return null;
  return h('div', { class: 'chips acc-tabs' }, ts.map(([k, l]) => h('a', { class: 'chip' + (k === key ? ' on' : ''), href: '#/' + k }, l, S.pills && S.pills[k] ? h('small', {}, S.pills[k]) : null))); }
async function pageEntity(main, key, openCode, navKey) {
  const pv = navKey ? PARTY_VIEWS[navKey] : null; const uiKey = navKey || key;   // pv: عرض العملاء أو الموردين من نفس جدول الأطراف
  const ent = S.meta.entities[key]; const [all] = await Promise.all([load(key, true), ensureRefs(key).catch(() => {}), key === 'tasks' && S.meta.entities.projects ? load('projects', true).catch(() => {}) : null]); const base = pv ? all.filter(r => pv.is(r.type)) : all; let rows;
  const ui = S.ui[uiKey] || (S.ui[uiKey] = { filters: {}, sort: ent.defaultSort || 'code', page: 0, search: '', hidden: new Set(ent.hiddenGroups), quick: '' });
  const pickRows = () => { rows = base.filter(r => !!r._arch === !!ui.arch); }; pickRows();   // المؤرشف بيختفي من القايمة، وزرار الأرشيف بيعرضه
  const fields = ent.fields; const quickF = fields.find(f => (f.k === 'type' || f.k === 'status' || f.k === 'stage') && (f.opts || f.filter));
  function view() {
    const cols = fields.filter(f => !f.group || !ui.hidden.has(f.group));
    const selVals = new Map(cols.map(f => { const vals = f.filter === 'select' || f.t === 'select' ? [...new Set(rows.map(r => r[f.k]).filter(x => x != null && x !== ''))].sort((a, b) => String(a).localeCompare(String(b), 'ar')) : null; return [f.k, vals && vals.length <= 40 ? vals : null]; }));   // الأعمدة اللي فلترها قائمة منسدلة
    let list = rows.filter(r => (!ui.late || isLate(r)) && (!ui.quick || r[quickF.k] === ui.quick) && (!ui.search || fields.some(f => matchFilter(f, r[f.k], ui.search))) && cols.every(f => !ui.filters[f.k] || matchFilter(f, r[f.k], ui.filters[f.k], !!selVals.get(f.k))));
    list.sort(rowCmp(fields, ui.sort));
    const per = 100, pages = Math.max(1, Math.ceil(list.length / per)); if (ui.page >= pages) ui.page = 0;
    const slice = list.slice(ui.page * per, (ui.page + 1) * per);
    const thead = h('thead', {}, h('tr', {}, cols.map(f => h('th', { onclick: () => { ui.sort = ui.sort === f.k ? '-' + f.k : f.k; ui.page = 0; draw(); } }, f.l, ui.sort === f.k ? ' ▲' : ui.sort === '-' + f.k ? ' ▼' : ''))),
      h('tr', { class: 'f' }, cols.map(f => { let inp; const vals = selVals.get(f.k);
        if (vals) { inp = h('select', { onchange: (e) => { ui.filters[f.k] = e.target.value; ui.page = 0; draw(); } }, h('option', { value: '' }, 'الكل'), vals.map(v => h('option', { value: v, selected: ui.filters[f.k] === v }, v))); }
        else { inp = h('input', { placeholder: isNum(f.t) ? '>100 أو 10-50' : 'بحث', value: ui.filters[f.k] || '', onchange: (e) => { ui.filters[f.k] = e.target.value; ui.page = 0; draw(); } }); }
        return h('th', {}, inp); })));
    const tfootCols = cols.filter(f => f.t === 'money'); 
    const tbody = h('tbody', {}, slice.map(r => h('tr', { onclick: () => openRow(r) }, cols.map(f => h('td', { class: isNum(f.t) ? 'num' : '' }, cell(ent, f, r[f.k], r))))));
    const tfoot = tfootCols.length && list.length ? h('tfoot', {}, h('tr', {}, cols.map((f, i) => h('td', { class: 'num' }, f.t === 'money' ? fmtNum(list.reduce((s, r) => s + (f.cur && curOf(r[f.cur]) !== BASE_CUR ? 0 : (+r[f.k] || 0)), 0), 0) : i === 0 ? (list.some(isFx) ? 'المجموع (بالجنيه فقط)' : 'المجموع') : '')))) : null;
    return { list, pages, node: h('div', {}, h('div', { class: 'tbl' }, h('table', {}, thead, tbody, tfoot)),
      h('div', { class: 'pager' }, h('span', {}, `${list.length} من ${rows.length} سجل`), pages > 1 ? [h('button', { class: 'btn ghost sm', disabled: ui.page === 0, onclick: () => { ui.page--; draw(); } }, 'السابق'), `صفحة ${ui.page + 1} من ${pages}`, h('button', { class: 'btn ghost sm', disabled: ui.page >= pages - 1, onclick: () => { ui.page++; draw(); } }, 'التالي')] : null)), cols };
  }
  const archTgl = () => ui.arch || base.some(r => r._arch) ? h('button', { class: 'btn ghost' + (ui.arch ? ' on' : ''), onclick: () => { ui.arch = !ui.arch; ui.page = 0; pickRows(); draw(); } }, ui.arch ? 'رجوع للسجلات' : ['الأرشيف', h('small', {}, ` (${base.filter(r => r._arch).length})`)]) : null;   // زرار الأرشيف في الجدول واللوحة
  function draw() {
    if (BOARDS[key] && ui.view !== 'table') { const out = boardView(main, { key, ent, rows, ui, openForm, draw }); const hd = main.querySelector('.head'), at = archTgl(); if (hd && at) hd.append(at); if (key === 'offers') main.prepend(salesFlow('offers')); return out; }
    const v = view(); const groups = Object.entries(ent.groups || {});
    const search = h('input', { type: 'search', placeholder: 'بحث في كل البيانات…', value: ui.search, oninput: (e) => { ui.search = e.target.value; clearTimeout(ui.t); ui.t = setTimeout(() => { ui.page = 0; const pos = e.target.selectionStart; draw(); const s = $('input[type=search]'); s.focus(); s.setSelectionRange(pos, pos); }, 250); } });
    main.replaceChildren(
      h('div', { class: 'head' }, h('h2', {}, pv ? pv.title : accTabs(key) ? 'الحسابات' : ent.title), BOARDS[key] ? viewTabs(ui, draw) : null, h('span', { class: 'sp' }), orderCtl(key, ui, rows, draw),
        ent.can.create && !ent.system ? [h('button', { class: 'btn', onclick: () => openForm(null) }, '+ جديد'), h('button', { class: 'btn ghost', onclick: () => importCsv() }, 'استيراد CSV')] : null,
        h('button', { class: 'btn ghost', onclick: () => exportCsv(v.list, v.cols) }, 'تصدير CSV'), archTgl(), Object.values(ui.filters).some(Boolean) || ui.search || ui.quick || ui.late ? h('button', { class: 'btn ghost', onclick: () => { ui.filters = {}; ui.search = ''; ui.quick = ''; ui.late = false; ui.page = 0; draw(); } }, 'مسح الفلاتر') : null),
      accTabs(key), h('div', { class: 'bar' }, search,
        quickF ? h('div', { class: 'chips' }, [''].concat([...new Set(rows.map(r => r[quickF.k]).filter(Boolean))]).map(q => h('button', { class: 'chip' + (ui.quick === q ? ' on' : ''), onclick: () => { ui.quick = q; ui.page = 0; draw(); } }, q || 'الكل', q ? h('small', {}, rows.filter(r => r[quickF.k] === q).length) : null))) : null,
        groups.length ? h('div', { class: 'chips' }, groups.map(([g, l]) => h('button', { class: 'chip grp' + (ui.hidden.has(g) ? '' : ' on'), title: 'إظهار/إخفاء مجموعة أعمدة', onclick: () => { ui.hidden.has(g) ? ui.hidden.delete(g) : ui.hidden.add(g); draw(); } }, (ui.hidden.has(g) ? '＋ ' : '− ') + l))) : null),
      v.node);
    if (key === 'offers') main.prepend(salesFlow('offers'));
  }
  function exportCsv(list, cols) { download(`${uiKey}-${todayISO()}.csv`, [cols.map(f => csvEscape(f.l)).join(','), ...list.map(r => cols.map(f => csvEscape(f.t === 'pct' && r[f.k] != null ? +(r[f.k] * 100).toFixed(4) + '%' : r[f.k])).join(','))].join('\r\n')); }
  function importCsv() {
    const inp = h('input', { type: 'file', accept: '.csv,text/csv' }); const out = h('div', {}); let payload = null;
    const inFields = fields.filter(f => !f.computed && !f.auto && !f.noform);
    inp.onchange = async () => { const rowsC = parseCSV(await inp.files[0].text()); if (rowsC.length < 2) { out.textContent = tr('الملف فارغ'); return; }
      const head = rowsC[0].map(x => x.trim()); const idx = head.map(hd => inFields.find(f => f.l === hd || f.k === hd)); const unknown = head.filter((x, i) => !idx[i]);
      payload = rowsC.slice(1).map(r => { const o = {}; r.forEach((v, i) => { const f = idx[i]; if (!f || v === '') return; o[f.k] = f.t === 'pct' && /%/.test(v) ? parseFloat(v) / 100 : f.t === 'date' ? v.replace(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/, (_, d, m, y) => `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`) : v; }); return o; });
      try { const rep = await api(key + '/import', { method: 'POST', body: { rows: payload, dry: true } }); out.replaceChildren(h('p', {}, `سيتم استيراد ${rep.created} صف صالح.`), unknown.length ? h('p', { class: 'muted' }, 'أعمدة متجاهلة: ' + unknown.join('، ')) : null, rep.errors.length ? h('div', {}, h('p', { class: 'err' }, `أخطاء (${rep.errors.length}) — لن يتم الاستيراد قبل إصلاحها:`), h('ul', {}, rep.errors.slice(0, 30).map(e => h('li', {}, `صف ${e.row}: ${e.msg}`)))) : h('button', { class: 'btn', onclick: async () => { try { const r2 = await api(key + '/import', { method: 'POST', body: { rows: payload } }); toast(`تم استيراد ${r2.created} سجل`); closeModal(); route(); } catch (e) { fail(e); } } }, 'تأكيد الاستيراد')); } catch (e) { out.replaceChildren(h('p', { class: 'err' }, e.message)); } };
    modal('استيراد من CSV', h('div', {}, h('p', { class: 'muted' }, 'السطر الأول عناوين الأعمدة بنفس أسماء الحقول (أو المفتاح). الأعمدة المسموحة: ' + inFields.map(f => f.l).join('، ')), h('p', { class: 'muted' }, 'التواريخ بصيغة 2026-10-31 أو 31/10/2026، والنسب مثل 50%. الاستيراد كله أو لا شيء.'), inp, out), [], 760);
  }
  function openRow(r) { if (key === 'employees' && S.meta.user.hr) { location.hash = '#/employee/' + encodeURIComponent(r.code); return; } openForm(r); }   // الموظف: ملفه الكامل (الراتب والحضور والإجازات)
  const cardHash = (row) => '#/' + (navKey || key) + '/' + encodeURIComponent(row.code);
  async function openForm(row, presets) {
    const recHash = '#/' + uiKey + '/' + (row ? encodeURIComponent(row.code) : 'new'); if (location.hash !== recHash && !/^#\/[^/]+\/new\?/.test(location.hash)) history.pushState(null, '', recHash);
    await ensureRefs(key, true).catch(() => {}); const creating = !row; const inputs = {}; const err = h('div', { class: 'err' }); const approvable = fields.some(f => f.k === 'approval'); const waiting = !creating && approvable && row.approval && row.approval !== 'معتمد';
    const me_ = S.meta.user; const notMine = !creating && ent.fields.length && 'created_by' in row && row.created_by !== me_.username && !(key === 'tasks' ? me_.manager : me_.finance);   // المهام والمصروفات: التعديل لصاحبها أو للإدارة / المالية
    const locked = !creating && (notMine || (key === 'tasks' && ['مكتملة', 'ملغاة'].includes(row.status)) || (key === 'expenses' && row.status !== 'بانتظار الاعتماد') || (key === 'ledger' && row.state === 'ملغى') || (key === 'custody' && row.state === 'ملغاة') || (key === 'shortages' && row.status !== 'بانتظار القرار') || (key === 'incidents' && ['تم الحل', 'مغلق بدون حل'].includes(row.status) && me_.role !== 'admin'));   // منتهية أو ملغاة: للعرض فقط
    const canEdit = !locked && (creating ? ent.can.create : ent.can.update);
    const formFields = fields.filter(f => !f.computed && !f.auto && !f.noform);
    const widgets = formFields.map(f => {
      const ro = !canEdit || !f.editable || (!creating && (f.lock || f.imm)); let w; const val = creating ? (presets && presets[f.k] != null && presets[f.k] !== '' ? presets[f.k] : key === 'leads' && f.k === 'sales_emp' && S.meta.user.employee ? S.meta.user.employee : (f.def === 'today' ? todayISO() : f.def)) : row[f.k];   // الفرصة الجديدة: موظف السيلز = موظف المستخدم
      if (f.t === 'select') { const base = pv && creating && f.k === 'type' ? (f.opts || []).filter(pv.is) : (f.opts || []); const opts = base.concat(val != null && val !== '' && !base.includes(val) ? [val] : []);   // قيمة محفوظة اتشالت من القائمة تفضل ظاهرة ولا تتمسح عند الحفظ
        w = h('select', { disabled: ro }, h('option', { value: '' }, '—'), opts.map(o => h('option', { value: o, selected: val === o }, o))); }
      else if (f.t === 'rating') w = h('select', { disabled: ro }, h('option', { value: '' }, '—'), [1, 2, 3, 4, 5].map(o => h('option', { value: o, selected: +val === o }, o)));
      else if (f.t === 'ref') { const src = (S.data[f.ref] || []).filter(r => (!f.refTypes || f.refTypes.includes(r.type)) && (!f.refRoles || f.refRoles.includes(r.role))); const id = `dl_${key}_${f.k}`; const cur = val ? (src.find(r => r.code === val) ? refLabel(f.ref, src.find(r => r.code === val)) : val) : '';
        w = refCombo(src.map(r => refLabel(f.ref, r)), cur, ro); w._get = () => refCode(src, w.querySelector('input').value); }
      else if (f.t === 'textarea') w = h('textarea', { rows: 2, disabled: ro }, val || '');
      else if (f.t === 'date') w = h('input', { type: 'date', value: val || '', disabled: ro });
      else if (isNum(f.t)) w = h('input', { type: 'text', inputmode: 'decimal', class: 'numin', autocomplete: 'off', value: val == null ? '' : (f.t === 'pct' ? +(val * 100).toFixed(4) : val), disabled: ro, placeholder: f.t === 'pct' ? '%' : '' });
      else w = h('input', { value: val || '', disabled: ro });
      inputs[f.k] = w; const wide = f.t === 'textarea';
      return h('div', { class: 'field' + (wide ? ' full' : '') }, h('label', {}, f.l, f.req ? ' *' : ''), w, f.hint && !creating ? h('small', { class: 'muted' }, f.hint) : null);
    });
    if (key === 'leads' && inputs.reason && inputs.stage) { const upd = () => { const fw = inputs.reason.parentElement; if (fw) fw.hidden = inputs.stage.value !== 'مفقودة'; }; inputs.stage.addEventListener('change', () => { upd(); if (inputs.stage.value === 'مفقودة') inputs.reason.focus(); }); setTimeout(upd); }   // سبب الخسارة بيظهر بس مع (مفقودة)
    const veh = creating && canEdit && (key === 'trucks' || key === 'trailers') ? vehicleSetup(key, inputs, presets) : null; if (key === 'offers' && canEdit) offerCalcWire(inputs);
    if (key === 'operations' && creating && inputs.truck) { const hint = h('small', { class: 'muted asg-unit' }); inputs.truck.append(hint); const ti = inputs.truck.querySelector('input'); const upd = () => { const t = (S.data.trucks || []).find(x => x.code === inputs.truck._get()); hint.replaceChildren(...(t ? [h('span', {}, 'القاطرة: ', h('b', {}, t.head_plate)), t.trailer_plate ? h('span', {}, ' + ', 'المقطورة: ', h('b', {}, t.trailer_plate)) : h('span', {}, ' — ', 'من غير مقطورة مربوطة')] : [])); }; ti.addEventListener('change', upd); ti.addEventListener('input', upd); upd(); }
    if (key === 'rent_bills' && creating && inputs.operation) { const oi = inputs.operation.querySelector('input'); const hint = h('small', { class: 'muted' }); inputs.operation.append(hint); let last = '';
      const sug = async () => { const c = inputs.operation._get(); if (!c || c === last) return; last = c; try { const d = await api('rent/' + encodeURIComponent(c)); if (!d.periodic) { hint.textContent = tr('النقلة دي مش إيجار بفاتورة كل شهر.'); return; } hint.textContent = d.next ? '' : tr('الإيجار اتفوتر لحد آخره. مفيش فترة تانية مستحقة.'); if (d.next) { if (!inputs.from_date.value) inputs.from_date.value = d.next.from; if (!inputs.to_date.value) inputs.to_date.value = d.next.to; if (!inputs.qty.value) inputs.qty.value = d.next.qty; if (d.next.to <= todayISO()) inputs.date.value = d.next.to; } } catch { hint.textContent = ''; } };
      oi.addEventListener('change', sug); sug(); }
    function read(f) { const w = inputs[f.k]; if (w._get) return w._get(); let v = w.value;
      if (isNum(f.t)) { v = arDigits(v).replace(/٫/g, '.').replace(/[,٬\s%]/g, ''); if (v === '') return ''; if (!/^(\d+\.?\d*|\.\d+)$/.test(v)) throw new Error(`${f.l}: اكتب رقم صحيح (أرقام فقط، بدون سالب أو حروف)`); if (f.t === 'pct') v = String(+(+v / 100).toFixed(8)); }   // رقم غير صالح يوقف الحفظ بدل ما يمسح القيمة المخزنة
      return v; }
    const save = async () => { try { const body = {}; for (const f of formFields) { if (!f.editable || (!creating && (f.lock || f.imm))) continue; const v = read(f); const old = creating ? '' : (row[f.k] == null ? '' : String(row[f.k])); if (creating ? v !== '' : String(v) !== old && !(isNum(f.t) && v !== '' && old !== '' && +v === +old)) body[f.k] = v === '' ? null : v; }
      if (key === 'offers' && calcMissing(inputs) && !(inputs.status && ['مرفوض', 'ملغي'].includes(inputs.status.value))) throw new Error('اختار طريقة الحساب: بالوزن أو بالعدد أو إيجار يومي أو شهري أو مبلغ مقطوع للنقلة');
      if (creating) { if (veh) veh.apply(body); const res = await api(key, { method: 'POST', body }); toast((veh && veh.done(res)) || (approvable && !canApproveUI(key, body) ? 'تم الحفظ — بانتظار موافقة الإدارة' : 'تم الحفظ')); } else { if (!Object.keys(body).length) { closeModal(); return; }
        if (key === 'leads' && body.stage && needLog(row, body.stage)) { closeModal(); quickLog({ lead: row.code }, row.name, { note: LOG_NOTE(body.stage), after: async () => { if (body.stage === 'تم الفوز' && !row.client) { const ct = await askClientType(row.name); if (!ct) { invalidate(); route(); return; } body.client_type = ct; }
          const res = await api(`leads/${row.code}`, { method: 'PUT', body }); toast(res && res.client ? 'اتحوّل لعميل: ' + res.client : 'تم التعديل'); invalidate(); if (res && res.client) location.hash = '#/clients/' + res.client; else route(); } }); return; }
        if (key === 'leads' && body.stage === 'تم الفوز' && !row.client) { const ct = await askClientType(row.name); if (!ct) return; body.client_type = ct; }
        const res = await api(`${key}/${row.code}`, { method: 'PUT', body }); if (res && res.client) { toast('اتحوّل لعميل: ' + res.client); closeModal(); invalidate(); location.hash = '#/clients/' + res.client; return; } toast('تم التعديل'); } closeModal(); invalidate(); route(); } catch (e) { err.textContent = tr(e.message); } };
    const comp = creating ? [] : fields.filter(f => (f.computed || f.auto || f.noform) && !(key === 'leads' && f.k === 'issues') && !(f.noform && (row[f.k] == null || row[f.k] === '')));
    const opTabs = !creating && key === 'operations' ? tripTabs(ent, row, formFields, widgets, comp) : null;
    const acts = [];
    if (canEdit) acts.push(h('button', { class: 'btn', onclick: save }, creating ? 'حفظ' : 'حفظ التعديلات'));
    if (!creating && key === 'parties' && row.type.startsWith('عميل') && row.approval !== 'مرفوض' && S.meta.entities.offers?.can.create) { if (canSQ()) acts.push(h('button', { class: 'btn gold', onclick: () => sqNew({ client: row.code }) }, '+ عرض سعر')); acts.push(h('button', { class: 'btn ghost', onclick: () => quoteHere({ client: row.code, name: row.name, back: cardHash(row) }) }, '+ طلب')); }
    if (!creating && key === 'parties') acts.push(h('button', { class: 'btn gold', onclick: () => { closeModal(); location.hash = '#/party/' + row.code; } }, 'الصفحة الكاملة'));
    if (!creating && key === 'employees' && me_.hr) acts.push(h('button', { class: 'btn gold', onclick: () => { closeModal(); location.hash = '#/employee/' + encodeURIComponent(row.code); } }, 'ملف الموظف'));
    if (waiting && canApproveUI(key, row)) { const dec = async (a, body, done) => { try { await api(`approvals/${key}/${encodeURIComponent(row.code)}/${a}`, { method: 'POST', body }); toast(done); closeModal(); invalidate(); route(); } catch (e) { err.textContent = tr(e.message); } };
      acts.push(h('button', { class: 'btn gold', onclick: () => dec('approve', {}, 'تم الاعتماد') }, 'موافقة الإدارة'), h('button', { class: 'btn danger', onclick: async () => { const n = await askText('سبب الرفض:', ''); if (n === null) return; if (!n.trim()) { err.textContent = tr('لازم تكتب السبب'); return; } dec('reject', { note: n }, 'تم الرفض'); } }, 'رفض')); }
    if (!creating && key === 'operations' && !waiting) acts.push(h('button', { class: 'btn gold', onclick: () => { closeModal(); location.hash = '#/tracking/' + row.code; } }, 'التتبع على الخريطة'));
    if (!creating && key === 'operations' && row.settle_status === 'جاهز للتسوية' && me_.money_boss) acts.push(actBtn('اعتماد تسوية المورد', 'gold', `operations/${row.code}/settle`, { confirm: `اعتماد صرف مستحق المورد عن النقلة ${row.code}${row.sinv != null ? ' (' + moneyC(row.sinv, row.s_cur, 2) + ')' : ''}؟ بعد الاعتماد حساب المورد على النقلة يتقفل.`, done: 'تم اعتماد التسوية — النقلة مستحقة للصرف' }));
    if (!creating && key === 'operations' && row.settle_status === 'معتمد للصرف' && me_.role === 'admin') acts.push(actBtn('إلغاء اعتماد التسوية', 'ghost', `operations/${row.code}/unsettle`, { ask: 'سبب إلغاء اعتماد التسوية:', required: true, done: 'تم إلغاء اعتماد التسوية' }));
    if (key === 'offers' && me_.sees_prices && canEdit && inputs.price) acts.push(h('button', { class: 'btn ghost', onclick: () => offerPriceHelp(inputs) }, 'سعر استرشادي'));
    if (!creating && key === 'ledger' && row.state !== 'ملغى' && me_.money_boss) acts.push(actBtn('إلغاء القيد', 'danger', `ledger/${row.code}/void`, { ask: 'سبب إلغاء القيد (القيد لا يُحذف، يفضل ظاهر في السجل كملغى):', required: true, done: 'تم إلغاء القيد' }));
    if (!creating && key === 'tasks') acts.push(...taskActions(row));
    if (!creating && key === 'expenses') acts.push(...expenseActions(row));
    if (!creating && key === 'custody' && row.state === 'بانتظار الاعتماد' && me_.money_boss) acts.push(actBtn('اعتماد العهدة', 'gold', `custody/${row.code}/approve`, { confirm: `اعتماد العهدة ${row.code} (${moneyC(row.amount, row.cur)}) على النقلة ${row.operation}؟ هتدخل حساب العميل كعربون، وعلى المورد عهدة تحت الحساب.`, done: 'تم اعتماد العهدة ودخلت حساب النقلة' }), actBtn('رفض العهدة', 'danger', `custody/${row.code}/reject`, { ask: 'سبب رفض العهدة:', required: true, done: 'تم رفض العهدة' }));
    if (!creating && key === 'custody' && row.state === 'سارية' && me_.money_boss) acts.push(actBtn('إلغاء العهدة', 'danger', `custody/${row.code}/void`, { ask: 'سبب إلغاء العهدة (العهدة لا تُحذف، تفضل في السجل كملغاة):', required: true, done: 'تم إلغاء العهدة' }));
    if (!creating && key === 'shortages') acts.push(...shortageActions(row));
    if (!creating && key === 'rent_bills') { const back = () => { closeModal(); route(); }; if (row.state === 'بانتظار الاعتماد' && me_.money_boss) acts.push(h('button', { class: 'btn gold', onclick: () => rentDecide(row, 'approve', back) }, 'اعتماد الفاتورة'), h('button', { class: 'btn danger', onclick: () => rentDecide(row, 'reject', back) }, 'رفض'));
      if (row.state === 'معتمدة') { acts.push(...rentPrintBtns(row, 'btn ghost').filter(Boolean)); if (me_.money_boss) acts.push(h('button', { class: 'btn danger', onclick: () => rentDecide(row, 'void', back) }, 'إلغاء الفاتورة')); }
      acts.push(h('button', { class: 'btn gold', onclick: () => { closeModal(); location.hash = '#/operations/' + encodeURIComponent(row.operation); } }, 'فتح النقلة')); }
    if (key === 'operations' && creating && canEdit && inputs.offer && inputs.truck) acts.push(h('button', { class: 'btn ghost', onclick: () => matchDialog(inputs.offer._get(), (c) => { inputs.truck.querySelector('input').value = `${c.truck} — ${c.plate}`; if (c.driver && inputs.driver) inputs.driver.querySelector('input').value = `${c.driver} — ${c.driver_name}`; toast('اتكتبت الشاحنة والسائق. راجع واحفظ.'); }) }, 'رشّح سيارات'));
    if (!creating && key === 'offers' && WO_FROM.includes(row.status) && !waiting && ent.can.update && row.client) acts.push(h('button', { class: 'btn gold', onclick: () => toWorkOrder(row) }, 'تحويل لأمر شغل'));
    if (!creating && key === 'offers' && row.status === 'تم الاتفاق' && !waiting && S.meta.entities.operations?.can.create && (!row.client_appr || row.client_appr === 'معتمد')) acts.push(h('button', { class: 'btn gold', onclick: () => { closeModal(); assignDialog(row.code); } }, 'إسناد سائق وشاحنة'));
    if (!creating && key === 'offers' && me_.sees_prices) acts.push(h('button', { class: 'btn ghost', onclick: () => agreementDoc(row) }, row.status === 'تم الاتفاق' ? 'طباعة الاتفاقية' : 'طباعة عرض السعر'));
    if (!creating && key === 'offers' && me_.sees_prices && row.price > 0 && !waiting && !['مرفوض', 'ملغي'].includes(row.status)) acts.push(h('button', { class: 'btn ghost', onclick: () => quoteWhatsApp(row) }, 'ابعت العرض واتساب'));
    if (!creating && key === 'parties' && S.meta.entities.ledger) acts.push(h('button', { class: 'btn gold', onclick: () => { closeModal(); location.hash = '#/statement/' + row.code; } }, 'كشف الحساب'));
    if (!creating && S.meta.entities.interactions?.can.create && ((key === 'parties' && row.type.startsWith('عميل')) || (key === 'leads' && !row.client))) acts.push(h('button', { class: 'btn gold', onclick: () => quickLog(key === 'parties' ? { party: row.code } : { lead: row.code }, row.name) }, 'تسجيل تواصل'));
    if (!creating && key === 'leads' && row.client) acts.push(h('button', { class: 'btn gold', onclick: () => { closeModal(); location.hash = '#/party/' + row.client; } }, 'كارت العميل'));
    if (!creating && key === 'trucks' && S.meta.entities.supplier_change_requests?.can.create) acts.push(h('button', { class: 'btn gold', onclick: () => requestSupplierChange(row) }, 'طلب تغيير المورد'));
    if (!creating && key === 'trucks' && !row.trailer && ent.can.update && S.meta.entities.trailers?.can.create) acts.push(h('button', { class: 'btn gold', onclick: () => addTrailerDialog(row) }, '+ إضافة مقطورة'));
    if (!creating && key === 'trucks' && row.trailer && canEdit && (fields.find(f => f.k === 'trailer') || {}).editable) acts.push(h('button', { class: 'btn ghost', onclick: () => unlinkTrailer(row) }, 'فصل المقطورة'));
    const archBtn = !creating && (me_.role === 'admin' || me_.manager) ? h('button', { class: 'btn ghost sm rec-arch', onclick: async () => { const on = !row._arch; if (!await askConfirm(on ? `أرشفة ${row.code}؟ هيختفي من القايمة ويفضل في زرار (الأرشيف).` : `رجوع ${row.code} من الأرشيف للقايمة؟`, on ? 'أرشفة' : 'رجوع من الأرشيف')) return; try { await api('archive', { method: 'POST', body: { e: key, code: row.code, on } }); toast(on ? 'اتأرشف' : 'رجع من الأرشيف'); invalidate(); closeModal(); } catch (e) { err.textContent = tr(e.message); } } }, row._arch ? 'رجوع من الأرشيف' : 'أرشفة') : null;
    const lostBtn = !creating && key === 'leads' && !row.client && row.stage !== 'مفقودة' && ent.can.update ? h('button', { class: 'btn ghost sm rec-lost', onclick: async () => { const why = await askText('سبب الخسارة:', '', { required: true, ok: 'تحديد كمفقودة' }); if (why === null) return; try { await api(`leads/${encodeURIComponent(row.code)}`, { method: 'PUT', body: { stage: 'مفقودة', reason: why.trim() } }); toast('اتسجّلت (مفقودة)'); invalidate(); closeModal(); } catch (e) { err.textContent = tr(e.message); } } }, 'تحديد كمفقودة') : null;
    const delBtn = !creating && ent.can.del && me_.role === 'admin' ? h('button', { class: 'btn ghost sm rec-del', onclick: async () => { if (!await askConfirm(`حذف ${row.code}؟ لا يمكن التراجع.`)) return; try { await api(`${key}/${row.code}`, { method: 'DELETE' }); toast('تم الحذف'); closeModal(); invalidate(); route(); } catch (e) { err.textContent = tr(e.message); } } }, 'حذف السجل') : null;
    recPage(creating ? 'إضافة — ' + ent.title : `${row.code} — ${row.name || row.title || row.head_plate || row.client_name || row.target_name || (key === 'expenses' ? `${row.category} (${fmtNum(row.amount)} جنيه)` : '')}`,
      h('div', {}, !creating && row._arch ? h('div', { class: 'asst-chk warn' }, 'السجل ده في الأرشيف: مش ظاهر في القايمة.') : null, veh ? veh.bar : null, !creating && key === 'trucks' ? h('div', { class: 'det-line veh-unit' }, h('span', {}, 'القاطرة: ', h('b', {}, row.head_plate)), row.trailer ? h('span', {}, 'المقطورة: ', h('b', {}, row.trailer_plate || ''), ' ', h('small', { class: 'muted', dir: 'ltr' }, row.trailer)) : h('span', { class: 'muted' }, 'من غير مقطورة مربوطة'), row.supplier_name ? h('span', {}, 'المورد: ', h('b', {}, row.supplier_name)) : null, h('span', {}, 'المالك: ', h('b', {}, row.owner1_name || row.supplier_name || '—'))) : null, !creating && key === 'offers' && row.calc_terms ? calcChip(row.calc_terms, row.unit_price, (CALC_LBL[row.calc] || [])[2], row.currency) : null, !creating && (key === 'parties' || key === 'drivers') && row.power != null ? ratingLine(key === 'drivers' ? 'drivers' : row.type.startsWith('عميل') ? 'clients' : 'suppliers', row) : null, !creating && S.meta.entities.offers && ((key === 'parties' && row.type.startsWith('عميل')) || key === 'leads') ? clientOffersBox(key === 'parties' ? row.code : row.client, 4, cardHash(row), key === 'leads' ? row : null) : null, waiting ? h('div', { class: 'asst-chk warn' }, row.approval === 'مرفوض' ? `مرفوض من الإدارة${row.approval_note ? ': ' + row.approval_note : ''}` : '⏳ بانتظار موافقة الإدارة. لن يدخل في أي طلب أو عملية قبل الموافقة.') : null,
        !creating && key === 'operations' && row.client_ok && row.client_ok !== 'موافق' && row.status === 'جاري التنفيذ' ? h('div', { class: 'asst-chk warn' }, row.client_ok === 'مرفوض' ? `العميل رفض السيارة${row.client_ok_note ? ': ' + row.client_ok_note : ''}. غيّر الشاحنة أو السائق وهتتبعت لموافقته تاني.` : 'الطلب ده العميل اللي بدأه، والرحلة مستنية موافقته على السيارة والسائق من تطبيقه.') : null,
        !creating && key === 'operations' && SETTLE_HINT[row.settle_status] ? h('div', { class: 'asst-chk ' + (row.settle_status === 'معتمد للصرف' ? 'ok' : 'warn') }, SETTLE_HINT[row.settle_status]) : null,
        !creating && key === 'custody' && row.state === 'ملغاة' ? h('div', { class: 'asst-chk warn' }, `عهدة ملغاة${row.void_reason ? ': ' + row.void_reason : ''}. لا تدخل في حساب النقلة.`) : null,
        !creating && key === 'custody' && row.state === 'بانتظار الاعتماد' ? h('div', { class: 'asst-chk warn' }, `⏳ عهدة سجّلها ${row.reported_by || 'الأوبريشن'} وبانتظار اعتماد الحسابات. مش هتدخل حساب النقلة قبل الاعتماد.`) : null,
        !creating && key === 'custody' && row.state === 'مرفوضة' ? h('div', { class: 'asst-chk warn' }, `الحسابات رفضت العهدة${row.review_note ? ': ' + row.review_note : ''}. لا تدخل في حساب النقلة.`) : null,
        key === 'rent_bills' ? h('div', { class: 'asst-chk ' + (!creating && row.state === 'معتمدة' ? 'ok' : 'warn') }, creating ? 'فاتورة فترة من إيجار طويل (فاتورة كل شهر). اختار النقلة والفترة والكمية: شهر كامل = 1، وجزء الشهر = الأيام ÷ 30. بعد اعتماد الحسابات بتدخل كشف العميل ومستحق المورد.' : row.state === 'معتمدة' ? `معتمدة${row.review_by ? ' من ' + row.review_by : ''}. داخلة في كشف حساب العميل ومستحق المورد، والسعر مثبّت عليها.` : row.state === 'بانتظار الاعتماد' ? `⏳ سجّلها ${row.reported_by || ''} وبانتظار اعتماد مدير الحسابات. مش هتدخل الحساب قبل الاعتماد.` : row.state === 'مرفوضة' ? `الحسابات رفضت الفاتورة${row.review_note ? ': ' + row.review_note : ''}. لا تدخل الحساب.` : `فاتورة ملغاة${row.void_reason ? ': ' + row.void_reason : ''}. لا تدخل الحساب.`) : null,
        key === 'custody' && creating && !me_.money ? h('div', { class: 'asst-chk warn' }, 'سجّل هنا العهدة اللي السائق استلمها من العميل (تُخصم من: العميل والمورد). هتتبعت للحسابات، وبعد اعتمادها تنزل في كشف حساب العميل والمورد.') : null,
        key === 'custody' && (creating || row.state !== 'ملغاة') ? h('div', { class: 'muted', style: 'margin-bottom:8px' }, 'العهدة سجل مستقل مربوط بالنقلة، ومجموع العُهد السارية هو اللي بيتخصم في حسابها. التاريخ والنقلة والجهة والمبلغ لا تتعدل بعد الحفظ: لو فيه خطأ الغِ العهدة بسبب وسجّل واحدة جديدة.') : null,
        key === 'shortages' ? h('div', { class: 'asst-chk ' + (!creating && row.status === 'معتمد' ? 'ok' : 'warn') }, creating || row.status === 'بانتظار القرار' ? 'العجز إجراء: البلاغ بيتسجل هنا، والحسابات أو مدير النظام يقرروا المبلغ. مفيش خصم بيدخل حساب النقلة قبل الاعتماد.' : row.status === 'معتمد' ? `معتمد${row.decided_by ? ' من ' + row.decided_by : ''}. الخصم دخل حساب النقلة.` : `${row.status}${row.decision_note ? ': ' + row.decision_note : ''}. لا يوجد خصم على النقلة.`) : null,
        !creating && key === 'ledger' && row.state === 'ملغى' ? h('div', { class: 'asst-chk warn' }, `قيد ملغى${row.void_reason ? ': ' + row.void_reason : ''}. لا يدخل في أي رصيد.`) : null,
        !creating && key === 'leads' ? issuesBox(row) : null, !creating && key === 'ledger' && row.state !== 'ملغى' ? h('div', { class: 'muted', style: 'margin-bottom:8px' }, 'التاريخ والنوع والطرف والمبلغ لا تتعدل بعد التسجيل. لو فيه خطأ: الغِ القيد بسبب وسجّل قيد جديد.') : null, opTabs ? opTabs : [!creating && comp.length ? h('div', { class: 'info' }, comp.filter(f => !(f.group === 'cur' && curOf(row[f.k]) === BASE_CUR)).map(f => h('div', {}, h('span', {}, f.l), cell(ent, f, row[f.k], row) || '—'))) : null, h('div', { class: 'grid' }, widgets.filter((w, i) => !inCur(formFields[i]) && formFields[i].k !== 'notes')), curFold(formFields.map((f, i) => inCur(f) ? [f, widgets[i]] : null).filter(Boolean), creating ? presets : row)], veh ? veh.sec : null, err, !creating && key === 'drivers' && !waiting && (me_.manager || me_.role === 'operations') ? driverAccountBox(row) : null, !creating && key === 'offers' && fields.some(f => f.k === 'price') ? negotiationBox(row) : null, !creating && key === 'offers' && !waiting ? quotesBox(row, () => { closeModal(); invalidate(); location.hash = '#/offers/' + encodeURIComponent(row.code); route(); }) : null, !creating && !opTabs && S.meta.attach.entities.includes(key) ? attachBox(key, row.code, null) : null, !creating && ACT_KEYS.includes(key) ? activityPanel(key, row) : null, notesSection(key, creating ? null : row, opTabs ? null : widgets[formFields.findIndex(f => f.k === 'notes')]), !creating && key !== 'operations' && (me_.role === 'admin' || me_.manager) ? historyBox(key, row.code) : null), acts, '#/' + uiKey, pv ? pv.title : ent.title, [lostBtn, archBtn, delBtn]);
  }
  draw();
  if (openCode) {   // فتح سجل أو نموذج جديد من الرابط، ثم تنظيف الرابط حتى لا يُعاد فتحه بعد الحفظ
    if (/^new(\?|$)/.test(openCode)) { if (ent.can.create && !ent.system) openForm(null, Object.fromEntries(new URLSearchParams(openCode.split('?')[1] || ''))); else toast('لا تملك صلاحية الإضافة هنا', true); }
    else { let c = openCode; try { c = decodeURIComponent(openCode); } catch {} const r = base.find(x => x.code === c); if (r) openForm(r); }
  }
}
// تحت صفحة السجل: الملاحظات (خانة السجل نفسها، بتتحفظ مع حفظ التعديلات) + تعليقات كتير، كل تعليق باسم كاتبه ووقته
// جودة بيانات الفرص (compute.js): شريط فوق لوحة الـCRM بعدد الأخطاء لكل موظف + زرار يعرض المحتاج تصحيح بس
function dqBar(rows, ui, draw) { const bad = rows.filter(r => r.data_quality === 'محتاجة تصحيح'); if (!bad.length && !ui.dq) return null;
  const per = {}; for (const r of bad) per[r.sales_name || 'من غير موظف'] = (per[r.sales_name || 'من غير موظف'] || 0) + 1;
  return h('div', { class: 'panel', style: 'display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0 0 10px;border-inline-start:4px solid #E5533D' },
    h('b', {}, `⚠ ${fmtNum(bad.length, 0)} فرصة بياناتها محتاجة تصحيح`), h('span', { class: 'muted' }, Object.entries(per).sort((a, b) => b[1] - a[1]).map(([n, c]) => `${n}: ${c}`).join(' • ')), h('span', { class: 'sp', style: 'flex:1' }),
    h('button', { class: 'btn ghost' + (ui.dq ? ' on' : ''), onclick: () => { ui.dq = !ui.dq; draw(); } }, ui.dq ? 'اعرض الكل' : '⚠ المحتاج تصحيح بس')); }
function issuesBox(row) { if (!row.issues) return null; const bad = row.data_quality === 'محتاجة تصحيح';
  return h('div', { class: 'panel', style: `margin:0 0 10px;border-inline-start:4px solid ${bad ? '#E5533D' : '#E0B400'}` }, h('b', {}, bad ? '⚠ البيانات دي محتاجة تصحيح' : 'بيانات ناقصة'),
    h('ul', { style: 'margin:6px 0 0;padding-inline-start:18px' }, row.issues.split(' • ').map(t => h('li', {}, t)))); }
function notesSection(key, row, notesW) {
  const list = row ? h('div', { class: 'cmt-list' }, h('p', { class: 'muted' }, 'بنحمّل التعليقات…')) : null;
  const ta = h('textarea', { rows: 2, placeholder: 'اكتب تعليق…', 'aria-label': 'تعليق جديد' }); const err = h('div', { class: 'err' }); let busy = false;
  const fmtAt = (iso) => new Date(iso).toLocaleString(L10N.lang === 'en' ? 'en-GB' : 'ar-EG', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const me = S.meta.user; const mgr = ['admin', 'executive'].includes(me.role);
  const load = async () => { if (!list) return; let rows; try { rows = await api(`comments?e=${key}&code=${encodeURIComponent(row.code)}`); } catch (e) { list.replaceChildren(h('div', { class: 'err' }, e.message)); return; }
    list.replaceChildren(...(rows.length ? rows.map(c => h('div', { class: 'cmt' }, h('div', { class: 'cmt-h' }, h('u', {}, String(c.created_by || '?').trim().charAt(0)), h('b', {}, c.created_by || ''), h('small', { class: 'muted' }, fmtAt(c.created_at)),
      c.created_by_id === me.id || mgr ? h('button', { type: 'button', class: 'btn ghost sm', title: 'مسح', onclick: async () => { if (!await askConfirm('مسح التعليق ده؟')) return; try { await api('comments/' + c.id, { method: 'DELETE' }); load(); } catch (x) { toast(x.message, true); } } }, '×') : null),
      h('div', { class: 'cmt-b' }, c.body))) : [h('p', { class: 'muted' }, 'لسه مفيش تعليقات.')])); };
  const add = async () => { if (busy || !ta.value.trim()) return; busy = true; err.textContent = ''; try { await api('comments', { method: 'POST', body: { e: key, code: row.code, body: ta.value } }); ta.value = ''; load(); } catch (e) { err.textContent = e.message; } finally { busy = false; } };
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) add(); });
  if (!notesW && !row) return null; load();
  return h('div', { class: 'panel rec-notes' }, h('h4', {}, 'الملاحظات والتعليقات'),
    notesW ? h('div', { class: 'grid' }, notesW) : null,
    row ? [h('h5', { class: 'cmt-t' }, 'التعليقات'), list, h('div', { class: 'cmt-new' }, ta, h('button', { type: 'button', class: 'btn', onclick: add }, 'أضف تعليق')), err] : null);
}
// النشاطات والتذكيرات على الفرصة أو المهمة: تسجيل نشاط (مكالمة، اجتماع، زيارة…) وموعد تذكير بالساعة، والإشعار بيوصل في الموعد
const ACT_KEYS = ['leads', 'tasks'];
function activityPanel(key, row) {
  const box = h('div', { class: 'act-list' }, h('p', { class: 'muted' }, 'بنحمّل النشاطات…'));
  const kind = h('select', { 'aria-label': 'نوع النشاط' }), note = h('textarea', { rows: 2, placeholder: 'اكتب اللي حصل أو اللي محتاج يتعمل', 'aria-label': 'الملاحظة' });
  const when = h('input', { type: 'datetime-local', 'aria-label': 'موعد التذكير' }), to = h('select', { 'aria-label': 'التذكير يوصل لمين' }, h('option', { value: 'me' }, 'أنا'), h('option', { value: 'owner' }, key === 'leads' ? 'موظف السيلز المسؤول' : 'المكلّف بالمهمة'));
  const err = h('div', { class: 'err' });
  const quick = (mins, label) => h('button', { type: 'button', class: 'chip', onclick: () => { const d = new Date(Date.now() + mins * 60000); d.setSeconds(0, 0); if (mins >= 1440) d.setHours(10, 0); when.value = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); } }, label);
  const fmtAt = (iso) => { if (!iso) return ''; const d = new Date(iso); return d.toLocaleString(L10N.lang === 'en' ? 'en-GB' : 'ar-EG', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); };
  const load = async () => { let d; try { d = await api(`activities?e=${key}&code=${encodeURIComponent(row.code)}`); } catch (e) { box.replaceChildren(h('div', { class: 'err' }, e.message)); return; }
    if (!kind.options.length) kind.append(...d.kinds.map(k => h('option', { value: k }, k)));
    to.querySelector('option[value=owner]').disabled = !d.owner;
    box.replaceChildren(...(d.rows.length ? d.rows.map(a => { const due = a.remind_at && !a.done; const late = due && new Date(a.remind_at) < new Date();
      return h('div', { class: 'act-row' + (a.done ? ' done' : '') }, h('label', { class: 'act-chk', title: 'تم' }, h('input', { type: 'checkbox', checked: !!a.done, onchange: async (e) => { try { await api('activities/' + a.id, { method: 'PUT', body: { done: e.target.checked } }); load(); } catch (x) { toast(x.message, true); } } })),
        h('div', { class: 'act-b' }, h('div', { class: 'act-h' }, h('b', {}, a.kind), a.remind_at ? h('span', { class: 'act-at' + (late ? ' late' : '') }, '⏰ ', fmtAt(a.remind_at), a.to_name ? ` · ${a.to_name}` : '', a.notified_at ? ' · اتبعت' : '') : null, h('small', { class: 'muted' }, `${a.created_by || ''} · ${fmtAt(a.created_at)}`)),
          a.note ? h('div', { class: 'act-note' }, a.note) : null),
        h('button', { type: 'button', class: 'btn ghost sm', title: 'مسح', onclick: async () => { if (!await askConfirm('مسح النشاط ده؟')) return; try { await api('activities/' + a.id, { method: 'DELETE' }); load(); } catch (x) { toast(x.message, true); } } }, '×')); }) : [h('p', { class: 'muted' }, 'لسه مفيش نشاطات. سجّل أول نشاط تحت.')])); };
  const add = async () => { err.textContent = ''; const body = { e: key, code: row.code, kind: kind.value, note: note.value, to: to.value };
    if (when.value) body.remind_at = new Date(when.value).toISOString();
    try { await api('activities', { method: 'POST', body }); note.value = ''; when.value = ''; toast(body.remind_at ? 'اتسجّل النشاط، والتذكير هيوصل في ميعاده' : 'اتسجّل النشاط'); load(); } catch (e) { err.textContent = e.message; } };
  load();
  return h('div', { class: 'panel act-panel' }, h('h4', {}, 'النشاطات والتذكيرات'), box,
    h('div', { class: 'act-form' }, h('div', { class: 'act-f1' }, kind, note), h('div', { class: 'act-f2' }, h('span', { class: 'muted' }, 'ذكّرني في:'), when, to),
      h('div', { class: 'chips act-quick' }, quick(60, 'بعد ساعة'), quick(180, 'بعد 3 ساعات'), quick(1440, 'بكرة 10 الصبح'), quick(10080, 'بعد أسبوع')), err,
      h('div', { class: 'actions', style: 'justify-content:flex-start' }, h('button', { type: 'button', class: 'btn gold', onclick: add }, 'سجّل النشاط'))));
}
// خانات العملة في النماذج: مطوية، وبتتفتح لوحدها لو السجل بعملة غير الجنيه
function curFold(pairs, row) { if (!pairs.length) return null; const open = pairs.some(([f]) => row && row[f.k] && row[f.k] !== BASE_CUR);
  return h('details', { class: 'fgrp cur-fold', open }, h('summary', {}, 'العملة (لو الحساب بغير الجنيه)'), h('div', { class: 'grid' }, pairs.map(([, w]) => w))); }
const POD_KIND = 'إثبات تسليم (POD)';
const SETTLE_HINT = { 'فواتير إيجار دورية': 'النقلة دي إيجار بفاتورة كل شهر: مستحق المورد بيدخل رصيده مع اعتماد كل فاتورة إيجار، ومفيش تسوية واحدة للنقلة.', 'ناقص اعتماد الكمية': 'الرحلة اتسلّمت، ولسه الكمية الفعلية بعد التحميل ما اتسجلتش واتعتمدت. سجّلها من (نظرة عامة) وبعد اعتمادها الحسابات تعتمد التسوية.', 'ناقص إثبات التسليم': 'المورد مش هيبقى مستحق للصرف قبل رفع إثبات التسليم. ارفعه من المرفقات تحت (النوع: إثبات تسليم) وبعدها الحسابات تعتمد التسوية.', 'ناقص نولون المورد': 'الرحلة اتسلّمت ولسه نولون المورد مش متسجّل، فلا يمكن اعتماد التسوية.', 'جاهز للتسوية': 'الرحلة اتسلّمت وإثبات التسليم مرفوع. مستنية اعتماد تسوية المورد من الحسابات.', 'معتمد للصرف': 'التسوية معتمدة والمورد مستحق للصرف. حساب المورد على النقلة مقفول.' };
// سجل التفاوض على سعر العرض: كل سعر نسخة محفوظة (من، متى، السعر، السبب، وسيلة التواصل)
function negotiationBox(row) {
  const box = h('div', { class: 'tl' }), listEl = h('div', {}); const ent = S.meta.entities.offers; const chOpts = (ent.fields.find(f => f.k === 'price_channel') || {}).opts || [];
  const refresh = async () => { try { const rows = await api(`offers/${encodeURIComponent(row.code)}/prices`);
    listEl.replaceChildren(rows.length ? h('div', { class: 'tblin' }, h('table', { class: 'mini' }, h('thead', {}, h('tr', {}, ['التاريخ والوقت', 'الطرف', 'السعر', 'وسيلة التواصل', 'السبب / الملاحظة', 'سجّله'].map(x => h('th', {}, x)))), h('tbody', {}, rows.map(r => h('tr', { style: 'cursor:default' }, h('td', {}, fmtDT(r.at)),
      h('td', {}, h('span', { class: 'badge', style: 'background:' + (r.side === 'عرض ديزل' ? '#BDD7EE' : '#FFE699') }, r.side), r.final ? h('span', { class: 'badge', style: 'background:#C6EFCE;margin-inline-start:4px' }, 'نهائي') : null), h('td', { class: 'num' }, h('b', {}, fmtNum(r.price))), h('td', {}, r.channel || ''), h('td', { style: 'white-space:normal' }, r.reason || ''), h('td', {}, r.by_name || '')))))) : h('div', { class: 'muted' }, 'لم يُسجَّل سعر بعد')); } catch (e) { listEl.replaceChildren(h('div', { class: 'err' }, e.message)); } };
  const pr = h('input', { type: 'text', inputmode: 'decimal', class: 'numin', placeholder: 'السعر اللي طلبه العميل' }), ch = h('select', {}, h('option', { value: '' }, 'وسيلة التواصل'), chOpts.map(o => h('option', { value: o }, o))), nt = h('input', { placeholder: 'ملاحظة (اختياري)' }), msg = h('small', { class: 'err' });
  const add = h('button', { class: 'btn sm', onclick: async () => { const v = arDigits(pr.value).replace(/[,٬\s]/g, ''); if (!/^\d+\.?\d*$/.test(v) || !(+v > 0)) { msg.textContent = tr('اكتب السعر رقم صحيح'); return; }
    try { await api(`offers/${encodeURIComponent(row.code)}/prices`, { method: 'POST', body: { price: v, channel: ch.value || null, reason: nt.value } }); pr.value = ''; nt.value = ''; msg.textContent = tr(''); toast('تم تسجيل رد العميل'); refresh(); } catch (e) { msg.textContent = tr(e.message); } } }, 'تسجيل رد العميل');
  box.append(h('h4', {}, 'سجل التفاوض على السعر'), listEl, ent.can.update ? h('div', { class: 'att-up' }, pr, ch, nt, add, msg) : null,
    h('small', { class: 'muted' }, 'لتغيير سعرنا: عدّل خانة (سعر العميل للشاحنة) فوق واكتب سبب التعديل. رد العميل بسعر مقابل بيتسجل هنا من غير ما يغيّر سعرنا. ولا سعر بيتمسح.'));
  refresh(); return box;
}
function timelineBox(key, row) {
  const box = h('div', { class: 'tl' }); if (!S.meta.entities.interactions || (key === 'parties' && !row.type.startsWith('عميل'))) return null;
  load('interactions', true).then(all => { const mine = all.filter(x => (key === 'parties' ? x.party : x.lead) === row.code).sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.id - a.id).slice(0, 6);
    box.replaceChildren(h('h4', {}, 'آخر التواصلات'), ...(mine.length ? mine.map(x => h('div', { class: 'tl-i' }, h('b', {}, fmtDate(x.date)), ' • ', x.type, x.topic ? ' • ' + x.topic : '', x.outcome ? h('span', { class: 'badge', style: 'margin-inline-start:6px;background:' + ({ 'إيجابي': '#C6EFCE', 'سلبي': '#F8CBAD', 'لم يرد': '#D9D9D9', 'محايد': '#EDEDED' }[x.outcome] || '#EDEDED') }, x.outcome) : null, h('div', {}, x.summary), x.next_date ? h('small', { class: 'muted' }, `المتابعة القادمة ${fmtDate(x.next_date)}${x.next_action ? ': ' + x.next_action : ''}`) : null)) : [h('div', { class: 'muted' }, 'لا يوجد تواصل مسجّل بعد')])); }).catch(() => {});
  return box;
}
// الفرصة اللي مفيش عليها ولا تواصل متسجل ما تتنقلش لمرحلة متقدمة غير بعد تسجيل التواصل (التعليق مش بيتحسب تواصل)
const needLog = (r, to) => !r.contacts_count && !['جديدة', 'مفقودة'].includes(to) && !!S.meta.entities.interactions?.can.create;
const LOG_NOTE = (to) => `قبل ما الفرصة تتنقل لـ (${to}) سجّل التواصل اللي حصل. التعليقات مش بتتحسب تواصل. بعد الحفظ الفرصة هتتنقل لوحدها.`;
function quickLog(target, name, opts = {}) {   // opts.note: ملاحظة فوق الشباك، opts.after: خطوة بعد حفظ التواصل (زي نقل مرحلة الفرصة)
  const E = S.meta.entities.interactions; const F = Object.fromEntries(E.fields.map(f => [f.k, f]));
  const sel = (k) => h('select', {}, h('option', { value: '' }, '—'), (F[k].opts || []).map(o => h('option', { value: o, selected: F[k].def === o }, o)));
  const type = sel('type'), topic = sel('topic'), outcome = sel('outcome'), summary = h('textarea', { rows: 3, placeholder: 'ماذا تم في هذا التواصل؟' }), act = h('input', { placeholder: 'مثال: إرسال عرض سعر' }), nd = h('input', { type: 'date' }), dt = h('input', { type: 'date', value: todayISO() }), err = h('div', { class: 'err' });
  const fld = (l, w, full) => h('div', { class: 'field' + (full ? ' full' : '') }, h('label', {}, l), w);
  const quick = h('div', { class: 'chips' }, [['غداً', 1], ['بعد 3 أيام', 3], ['بعد أسبوع', 7], ['بعد أسبوعين', 14]].map(([l, n]) => h('button', { class: 'chip', type: 'button', onclick: () => { const d = new Date(); d.setDate(d.getDate() + n); nd.value = new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); } }, l)));
  modal('تسجيل تواصل — ' + name, h('div', {}, opts.note ? h('div', { class: 'asst-chk warn', style: 'margin-bottom:10px' }, opts.note) : null, h('div', { class: 'grid' }, fld('التاريخ', dt), fld('طريقة التواصل', type), fld('الموضوع', topic), fld('النتيجة', outcome), fld('ملخص التواصل *', summary, true), fld('الإجراء القادم', act), fld('موعد المتابعة القادم', h('div', {}, nd, quick))), err),
    [h('button', { class: 'btn', onclick: async () => { try { await api('interactions', { method: 'POST', body: Object.assign({}, target, { date: dt.value, type: type.value, topic: topic.value || null, outcome: outcome.value || null, summary: summary.value, next_action: act.value || null, next_date: nd.value || null }) });
      // التواصل بيظهر كمان تعليق في صفحة السجل (تحت في الملاحظات والتعليقات)
      const cmt = ['📞 تواصل' + [type.value, topic.value, outcome.value].filter(Boolean).map(x => ' · ' + x).join('') + (dt.value && dt.value !== todayISO() ? ` (${fmtDate(dt.value)})` : ''), summary.value.trim(), act.value || nd.value ? 'الإجراء القادم: ' + [act.value, nd.value ? fmtDate(nd.value) : ''].filter(Boolean).join(' — ') : ''].filter(Boolean).join('\n');
      await api('comments', { method: 'POST', body: { e: target.party ? 'parties' : 'leads', code: target.party || target.lead, body: cmt } }).catch(() => {});
      toast('تم تسجيل التواصل'); closeModal(); if (opts.after) { try { await opts.after(); } catch (x) { fail(x); invalidate(); route(); } } else { invalidate(); route(); } } catch (e) { err.textContent = tr(e.message); } } }, 'حفظ')], 720);
}
function convertLead(row) {
  const t = h('select', {}, h('option', { value: 'عميل مباشر' }, 'عميل مباشر'), h('option', { value: 'عميل باطن' }, 'عميل باطن')); const err = h('div', { class: 'err' });
  modal('تحويل إلى عميل — ' + row.name, h('div', {}, h('p', { class: 'muted' }, 'سيتم إنشاء عميل بكود جديد بنفس البيانات وموظف السيلز، وينتقل سجل التواصل إلى العميل الجديد.'), h('div', { class: 'field' }, h('label', {}, 'نوع العميل'), t), err),
    [h('button', { class: 'btn', onclick: async () => { try { const r = await api(`leads/${row.code}/convert`, { method: 'POST', body: { type: t.value } }); toast('تم إنشاء العميل ' + r.code); closeModal(); invalidate(); location.hash = '#/clients/' + r.code; route(); } catch (e) { err.textContent = tr(e.message); } } }, 'تحويل')], 560);
}
function requestSupplierChange(truck) {
  load('parties').then(P => {
    const sup = P.filter(p => p.type === 'مورد' && p.code !== truck.supplier); const id = 'dl_newsup'; const i = h('input', { list: id, placeholder: 'اختر المورد الجديد' }), why = h('textarea', { rows: 3 }), err = h('div', { class: 'err' });
    modal(`طلب تغيير مورد الشاحنة ${truck.code} (${truck.head_plate})`, h('div', {}, h('p', { class: 'muted' }, `المورد الحالي: ${truck.supplier_name || truck.supplier}. التغيير يتم فقط بعد موافقة الإدارة.`), h('div', { class: 'field' }, h('label', {}, 'المورد الجديد'), i, h('datalist', { id }, sup.map(r => h('option', { value: refLabel('parties', r) })))), h('div', { class: 'field' }, h('label', {}, 'سبب التغيير *'), why), err),
      [h('button', { class: 'btn', onclick: async () => { try { await api('supplier_change_requests', { method: 'POST', body: { truck: truck.code, new_supplier: i.value.split(' — ')[0].trim(), reason: why.value } }); toast('تم إرسال الطلب للإدارة'); closeModal(); invalidate(); route(); } catch (e) { err.textContent = tr(e.message); } } }, 'إرسال الطلب')], 640);
  });
}
// سجل التعديلات تحت التعليقات في صفحة السجل (لمدير النظام والمديرين بس)
function historyBox(entity, code) {
  const box = h('div', { class: 'tbl' }, h('p', { class: 'muted' }, 'بنحمّل سجل التعديلات…'));
  api(`audit?entity=${entity}&code=${encodeURIComponent(code)}`).then(rows => box.replaceChildren(rows.length ? h('table', { class: 'mini' }, h('thead', {}, h('tr', {}, ['التاريخ', 'المستخدم', 'العملية', 'التفاصيل'].map(x => h('th', {}, x)))), h('tbody', {}, rows.map(r => h('tr', { style: 'cursor:default' }, h('td', {}, fmtDT(r.at)), h('td', {}, r.user), h('td', {}, r.action), h('td', { style: 'white-space:normal;max-width:420px' }, r.detail || ''))))) : h('p', { class: 'muted' }, 'مفيش تعديلات مسجّلة.'))).catch(e => box.replaceChildren(h('div', { class: 'err' }, e.message)));
  return h('details', { class: 'panel rec-hist' }, h('summary', {}, h('h4', {}, 'سجل التعديلات')), box);
}
async function showHistory(entity, code) {
  const rows = await api(`audit?entity=${entity}&code=${encodeURIComponent(code)}`);
  modal('سجل التعديلات — ' + code, h('div', { class: 'tbl', style: 'max-height:60vh' }, h('table', { class: 'mini' }, h('thead', {}, h('tr', {}, ['التاريخ', 'المستخدم', 'العملية', 'التفاصيل'].map(x => h('th', {}, x)))), h('tbody', {}, rows.map(r => h('tr', { style: 'cursor:default' }, h('td', {}, fmtDT(r.at)), h('td', {}, r.user), h('td', {}, r.action), h('td', { style: 'white-space:normal;max-width:420px' }, r.detail || '')))))), [], 900);
}

// ---------- supplier change requests ----------
async function pageRequests(main) {
  const ent = S.meta.entities.supplier_change_requests; const rows = await load('supplier_change_requests', true); const canDecide = ['admin', 'executive'].includes(S.meta.user.role);
  const decide = async (r, a) => { if (!await askConfirm(a === 'approve' ? `الموافقة على نقل الشاحنة ${r.truck} إلى ${r.new_name}؟` : 'رفض الطلب؟')) return; try { await api(`supplier_change_requests/${r.code}/${a}`, { method: 'POST' }); toast('تم'); invalidate(); route(); } catch (e) { fail(e); } };
  main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, ent.title), h('span', { class: 'sp' }), !ent.can.create ? null : h('button', { class: 'btn', onclick: async () => { const T = await load('trucks'); const id = 'dl_trk'; const i = h('input', { list: id, placeholder: 'اختر الشاحنة' }); modal('اختر الشاحنة', h('div', { class: 'field' }, i, h('datalist', { id }, T.map(t => h('option', { value: refLabel('trucks', t) })))), [h('button', { class: 'btn', onclick: () => { const t = T.find(x => x.code === i.value.split(' — ')[0].trim()); if (t) requestSupplierChange(t); else toast('اختر شاحنة صحيحة', true); } }, 'التالي')], 520); } }, '+ طلب جديد')),
    h('div', { class: 'tbl' }, h('table', {}, h('thead', {}, h('tr', {}, ['رقم الطلب', 'الشاحنة', 'اللوحة', 'المورد السابق', 'المورد الجديد', 'السبب', 'طلبه', 'الحالة', 'القرار', ''].map(x => h('th', {}, x)))),
      h('tbody', {}, rows.map(r => h('tr', { style: 'cursor:default' }, h('td', {}, r.code), h('td', {}, r.truck), h('td', {}, r.plate), h('td', {}, r.old_name), h('td', {}, r.new_name), h('td', { style: 'white-space:normal;max-width:260px' }, r.reason), h('td', {}, r.requested_by), h('td', {}, cell(ent, { k: 'status', t: 'select' }, r.status)), h('td', {}, r.decided_by ? `${r.decided_by} ${fmtDate(r.decided_at)}` : ''),
        h('td', {}, canDecide && r.status === 'قيد المراجعة' ? [h('button', { class: 'btn sm', onclick: () => decide(r, 'approve') }, 'موافقة'), ' ', h('button', { class: 'btn danger sm', onclick: () => decide(r, 'reject') }, 'رفض')] : null)))))));
}

// كشف الحساب بنفس تقسيمة الشيت المعتمد: سطر لكل نقلة بتفاصيلها، وسطر لكل دفعة
function stmtTable(lines, extraLabel, opLink) {
  // نفس أعمدة الشيت المعتمد. العمود الاختياري اللي مفيش فيه أي قيمة بيتشال لوحده عشان الجدول يبان كله على الشاشة.
  const n2 = (v) => v ? fmtNum(v, Number.isInteger(+v) ? 0 : 2) : ''; const m0 = (v) => fmtNum(v || 0, Number.isInteger(+(v || 0)) ? 0 : 2); const trips = lines.filter(l => l.kind === 'trip'); const has = (k) => trips.some(l => l[k] != null && l[k] !== '' && l[k] !== 0);
  const mid = [['السائق', 'driver'], ['الصنف', 'cargo'], ['تحميل', 'from_place', 0, 1], ['تعتيق', 'to_place', 0, 1], ['رقم السيارة', 'plate', 0, 1], ['رقم المقطورة', 'trailer'], ['إذن الشركة', 'company_permit'], ['إذن المقاول', 'contractor_permit'], ['الوزن / العدد', 'qty', 1, 1], ['نولون', 'rate', 1, 1],
    ['بياتات', 'overnight', 1], ['عطلات', 'detention', 1], ['رسوم طريق', 'road', 1], [extraLabel || 'عمولة', 'extra', 1], ['الإجمالي', 'total', 1, 1], ['الضريبة', 'vat', 1], ['عهدة', 'custody', 1], ['خصم مكتب', 'office', 1], ['عجز', 'short', 1]].filter(([, k, , keep]) => keep || has(k));
  const notes = lines.some(l => l.notes); const heads = [['التاريخ'], ['البيان'], ...mid.map(m => [m[0]]), ...(notes ? [['ملاحظات']] : []), ['دفعة', 'sk sk3'], ['القيمة النهائية', 'sk sk2'], ['الرصيد', 'sk sk1']];
  const td = (v, num, cls) => h('td', { class: (num ? 'num' : 'tx') + (cls ? ' ' + cls : '') }, v == null ? '' : v); const note = (l) => notes ? [h('td', { class: 'tx', style: 'max-width:220px' }, l.notes || '')] : [];
  const due = lines.reduce((a, l) => a + (+l.invoice || 0), 0), paid = lines.reduce((a, l) => a + (+l.payment || 0), 0);
  const anyHeld = lines.some(l => l.pending);
  const row = (l) => l.kind === 'trip' ? h('tr', { class: l.pending ? 'heldrow' : '', style: 'cursor:default' }, td(fmtDate(l.date), 0, 'nw'), td([opLink ? h('a', { href: opLink(l.operation) }, l.operation) : l.operation, l.bill ? h('small', { class: 'stm-bill' }, ' ', 'فاتورة إيجار', ' ', h('b', { dir: 'ltr' }, l.bill), ' ', h('span', {}, `${fmtDate(l.period[0])} ← ${fmtDate(l.period[1])}`)) : null, l.type === 'عمولة' ? h('small', { class: 'stm-bill' }, ' ', 'عمولة') : null, l.pending ? h('span', { class: 'badge held', title: l.settle_status || '' }, l.bill ? 'بانتظار الاعتماد' : 'تحت التسوية') : null], 0, l.bill ? '' : 'nw'),
      ...mid.map(([, k, num]) => td(k === 'qty' ? (l.qty == null ? '' : fmtNum(l.qty)) : num ? n2(l[k]) : l[k], num)), ...note(l), td('', 1, 'sk sk3'), h('td', { class: 'num sk sk2' }, l.pending ? h('span', { class: 'muted', title: 'غير مستحق بعد، لا يدخل الرصيد' }, '(' + m0(l.hold) + ')') : h('b', {}, m0(l.invoice))), td(m0(l.balance), 1, 'sk sk1'))
    : h('tr', { class: l.kind === 'pay' ? 'payrow' : '', style: 'cursor:default' }, td(fmtDate(l.date)), h('td', { colspan: 1 + mid.length, class: 'tx' }, [l.type, l.method, l.doc_no, l.operation ? 'على ' + l.operation : l.offer && l.offer !== l.doc_no ? 'على أمر الشغل ' + l.offer : ''].filter(Boolean).join(' • ')), ...note(l),
      td(l.payment ? m0(l.payment) : '', 1, 'sk sk3'), h('td', { class: 'num sk sk2' }, l.invoice ? h('b', {}, m0(l.invoice)) : ''), td(m0(l.balance), 1, 'sk sk1'));
  const foot = (label, v, strong) => h('tr', {}, h('td', { colspan: 2 + mid.length + (notes ? 1 : 0) }, ''), h('td', { colspan: 2, class: 'ftl sk sk2w' }, label), h('td', { class: 'num sk sk1' }, strong ? h('b', {}, m0(v)) : m0(v)));
  return h('div', { class: 'tbl stmt' }, h('table', {}, h('thead', {}, h('tr', {}, heads.map(([x, c]) => h('th', { style: 'cursor:default', class: c || '' }, x)))),
    h('tbody', {}, lines.length ? lines.map(row) : h('tr', {}, h('td', { colspan: heads.length, class: 'muted' }, 'لا توجد نقلات أو دفعات بعد'))),
    lines.length ? h('tfoot', {}, foot('المطلوب سداده', due), foot('يخصم دفعات', paid), foot('الرصيد النهائي', due - paid, true)) : null),
    anyHeld ? h('div', { class: 'muted stmt-note' }, 'النقلات المكتوب جنبها (تحت التسوية) قيمتها بين قوسين ولا تدخل الرصيد: بتبقى مستحقة بعد تسليم الرحلة ورفع إثبات التسليم واعتماد التسوية.') : null);
}
// ---------- statement ----------
async function pageStatement(main, code) {
  const P = await load('parties'); const id = 'dl_stm'; const inp = h('input', { list: id, placeholder: 'اكتب كود الطرف أو اسمه', value: code ? code : '', style: 'max-width:340px' });
  const go = () => { const t = inp.value.trim(); if (!t) return; const c = t.split(' — ')[0].trim(); let hit = P.find(x => x.code === c) || P.find(x => x.name === t); if (!hit) { const m = P.filter(x => (x.name || '').includes(t)); if (m.length === 1) hit = m[0]; else { toast(m.length ? 'أكتر من طرف بالاسم ده. اختار من القائمة.' : 'مفيش طرف بالكود أو الاسم ده', true); return; } }
    location.hash = '#/statement/' + encodeURIComponent(hit.code); };
  inp.addEventListener('change', go);
  const out = h('div', {});
  main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'كشف حساب'), h('span', { class: 'sp' }), h('button', { class: 'btn ghost', onclick: () => window.print() }, 'طباعة / PDF')), h('div', { class: 'bar' }, inp, h('datalist', { id }, P.map(p => h('option', { value: refLabel('parties', p) })))), out);
  if (!code) { out.append(h('p', { class: 'muted' }, 'اختر طرفاً لعرض كشف حسابه.')); return; }
  const show = async (cur) => { try {
    let s = await api('statement/' + encodeURIComponent(code) + (cur ? '?cur=' + encodeURIComponent(cur) : '')); if (!cur && !s.lines.length) { const fx = (s.currencies || []).find(x => x.cur !== s.currency && (x.invoiced || x.paid)); if (fx) s = await api('statement/' + encodeURIComponent(code) + '?cur=' + encodeURIComponent(fx.cur)); }   // مفيش حركة بالجنيه: افتح على العملة اللي فيها شغل
    const p = s.party; const fxc = s.currency && s.currency !== BASE_CUR ? s.currency : ''; const f = (v, c = 'money') => fmt({ t: c }, v) || '0';
    const card = (l, v, w) => h('div', { class: 'card' + (w ? ' warn' : '') }, h('div', { class: 'n' }, v), h('div', { class: 'l' }, l));
    out.replaceChildren(h('div', { class: 'printonly' }, h('h3', {}, S.meta.settings.company_name), h('div', {}, `كشف حساب بتاريخ ${fmtDate(todayISO())}`), fxc ? h('div', {}, 'العملة: ', h('b', {}, fxc)) : null),
      h('h3', {}, `${p.code} — ${p.name} (${p.type})`), curTabs(s, show), fxc ? h('div', { class: 'asst-chk warn stm-cur' }, h('span', {}, 'الكشف ده بعملة ', h('b', {}, fxc), '. كل عملة رصيدها لوحدها من غير تحويل.')) : null, h('p', { class: 'muted' }, [p.phone ? 'تليفون: ' + p.phone : '', p.sales_name ? ' • موظف السيلز: ' + p.sales_name : '', p.credit_limit ? ' • حد الائتمان: ' + f(p.credit_limit) : '', p.tax_class ? ' • للضريبة: ' + p.tax_class : '', p.credit_days != null ? ' • مدة السداد: ' + p.credit_days + ' يوم' : ''].join('')),
      h('div', { class: 'stm-head' }, card('المطلوب سداده', f(p.invoiced)), card('إجمالي الدفعات', f(p.paid)), card(s.direction, f(p.balance), p.balance > 0), card('المتأخر عن الاستحقاق', f(p.overdue), p.overdue > 0), p.pending ? card('تحت التسوية (غير مستحق بعد)', f(p.pending)) : null, p.credit_status ? card('حالة الائتمان', p.credit_status) : null, p.commit_label ? card('الالتزام التشغيلي', `${f(p.commit_pct, 'pct')} (${p.commit_label})`) : null),
      stmtTable(s.lines, s.extra_label, (c) => '#/operations/' + c));
  } catch (e) { out.replaceChildren(h('p', { class: 'err' }, e.message)); } };
  await show();
}

// ---------- dashboard ----------
function crmSection(c, card, bars, tbl, fm) {
  const link = (x) => h('a', { href: (x.kind === 'عميل' ? '#/party/' : '#/leads/') + x.code }, x.code);
  const stBadge = (st) => h('span', { class: 'badge', style: 'background:' + (st === 'متأخرة' ? '#F8CBAD' : '#FFE699') }, st);
  const mgr = ['admin', 'executive'].includes(S.meta.user.role);
  const webBadge = (st) => h('span', { class: 'badge', style: 'background:' + (st === 'جديدة' ? '#FFE699' : st === 'تم الفوز' ? '#C6EFCE' : st === 'مفقودة' ? '#F8CBAD' : '#E3EEF2') }, st || '');
  const web = mgr && c.web_bookings ? tbl(`حجوزات النقل الدولي من الموقع (${c.web_total})`, ['الكود', 'الاسم', 'التليفون', 'الخط', 'السعر', 'المرحلة', 'التاريخ'],
    c.web_bookings.map(x => [h('a', { href: '#/leads/' + x.code }, x.code), x.name, h('a', { href: 'tel:' + x.phone, dir: 'ltr' }, x.phone), x.route, x.price, webBadge(x.stage), fmtDate(x.at)])) : null;
  return h('div', { class: 'crm' }, h('h3', {}, 'متابعة العملاء (CRM)'),
    h('div', { class: 'cards' }, mgr && c.web_new != null ? card('حجوزات الموقع الجديدة', c.web_new, c.web_new > 0, '#/leads') : null, card('متابعات متأخرة', c.overdue, c.overdue > 0), card('متابعات اليوم', c.today, false), card('عملاء بلا متابعة (خاملين)', c.idle_clients, c.idle_clients > 0, '#/clients'),
      c.leads_open != null ? [card('عملاء محتملون مفتوحون', c.leads_open, false, '#/leads'), card('شاحنات متوقعة شهرياً', fm(c.pipeline_trucks)), c.pipeline_value != null ? card('قيمة الفرص المتوقعة', fm(c.pipeline_value)) : null, card('نسبة التحويل', c.conversion == null ? '—' : Math.round(c.conversion * 100) + '%')] : null),
    web, h('div', { class: 'cols' }, tbl('متابعات اليوم والمتأخرة', ['النوع', 'الكود', 'الاسم', 'الموعد', 'الإجراء', 'السيلز', ''], c.followups.map(x => [x.kind, link(x), x.name, fmtDate(x.date), x.action || '', x.sales || '', stBadge(x.status)])), c.leads_by_stage ? bars('العملاء المحتملون حسب المرحلة', c.leads_by_stage) : null));
}
// أول الداشبورد: ترحيب وإجراءات سريعة، وبعدين (محتاج تدخلك)، والأرقام الأساسية، وتذكيراتي الجاية. التفاصيل في الأقسام اللي تحت
const DI = { quote: ['M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z', 'M14 3v6h6', 'M9 14h6', 'M9 18h4'], lead: ['M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2', 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M19 8v6', 'M22 11h-6'], trip: ['M1 6h13v11H1z', 'M14 10h4l3 3v4h-7', 'M5.5 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4z', 'M17.5 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4z'], task: ['M9 11l3 3 8-8', 'M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11'], warn: ['M12 9v4', 'M12 17h.01', 'M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z'], ok: ['M20 6 9 17l-5-5'], bell: ['M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9', 'M13.7 21a2 2 0 0 1-3.4 0'], up: ['M7 17 17 7', 'M8 7h9v9'], down: ['M7 7l10 10', 'M17 8v9H8'] };
function dashTop(d, inc, rems, openable) {
  const u = S.meta.user, E = S.meta.entities, t = d.totals, fin = d.finance; const hr = new Date().getHours();
  const hi = hr < 12 ? 'صباح الخير' : 'مساء الخير'; const first = String(u.name || '').trim().split(/\s+/)[0];
  const today = new Date().toLocaleDateString(L10N.lang === 'en' ? 'en-GB' : 'ar-EG', { weekday: 'long', day: 'numeric', month: 'long' });
  const qa = (href, ic, l, ok) => ok ? h('a', { class: 'dq', href }, icon(DI[ic], 18), h('span', {}, l)) : null;
  const hero = h('div', { class: 'dz-hero' }, h('div', { class: 'dz-hi' }, h('small', {}, today), h('h2', {}, hi, first ? '، ' + first : ''), h('p', {}, 'ده ملخص شغلك النهارده.')),
    h('div', { class: 'dz-qa' }, (canSQ() ? qa('#/squotes/new', 'quote', 'عرض سعر جديد', true) : qa('#/offers/new', 'quote', 'عرض سعر جديد', E.offers?.can.create)), qa('#/leads/new', 'lead', 'عميل محتمل جديد', E.leads?.can.create), qa('#/operations/new', 'trip', 'نقلة جديدة', E.operations?.can.create), qa('#/tasks/new', 'task', 'مهمة جديدة', E.tasks?.can.create)));
  // محتاج تدخلك: كل رقم تنبيه أكبر من صفر
  const need = [[t.alerts_offers, 'عروض تحتاج تدخل', '#/offers'], [t.alerts_ops, 'عمليات بها تنبيه', '#/operations'], [t.shortages_pending, 'عجز بانتظار القرار', '#/shortages'], [t.incidents_open, 'نزاعات وحوادث مفتوحة', '#/incidents'],
    [t.trucks_incomplete, 'شاحنات بيانات ناقصة', '#/trucks'], [t.drivers_incomplete, 'سائقين بيانات ناقصة', '#/drivers'], fin && [fin.ready_to_settle, 'نقلات جاهزة لاعتماد التسوية', '#/operations'], fin && [fin.missing_pod, 'نقلات ناقصها إثبات تسليم', '#/operations'],
    fin && [fin.over_credit, 'عملاء تجاوزوا الائتمان', '#/clients'], d.crm && [d.crm.overdue, 'متابعات عملاء متأخرة', '#/leads'], d.crm && [d.crm.quality_bad, 'فرص بياناتها محتاجة تصحيح', '#/leads'], d.crm && [d.crm.web_new, 'حجوزات جديدة من الموقع', '#/leads']]
    .filter(x => x && +x[0] > 0 && openable(x[2]));
  const needBox = h('div', { class: 'panel dz-need' }, h('h4', {}, icon(need.length ? DI.warn : DI.ok, 18), need.length ? 'محتاج تدخلك' : 'مفيش حاجة مستنياك'),
    need.length ? h('div', { class: 'dn-list' }, need.map(([n, l, href]) => h('a', { class: 'dn', href }, h('b', {}, fmtNum(n, 0)), h('span', {}, l), h('i', {}, '←')))) : h('p', { class: 'muted' }, 'كل التنبيهات صفر. شغل نضيف 👌'));
  // الأرقام الأساسية: الفلوس (للي يشوفها) + التشغيل
  const k = (l, v, href, tone, ic) => v === undefined || v === null || !(href === '#/income' || openable(href)) ? null : h('a', { class: 'dk' + (tone ? ' ' + tone : ''), href: href || null }, h('span', { class: 'dk-l' }, ic ? icon(DI[ic], 15) : null, l), h('b', {}, typeof v === 'number' ? fmtNum(v, 0) : v));
  const money = inc ? [k('الإيراد', inc.total_revenue, '#/income', 'g', 'up'), k('المشتريات والمصروفات', inc.total_expenses, '#/income', 'o', 'down'), k(inc.net_profit >= 0 ? 'صافي الربح' : 'صافي الخسارة', inc.net_profit, '#/income', inc.net_profit >= 0 ? 'b' : 'r'),
    fin ? k('مستحق على العملاء', fin.receivable, '#/clients', fin.overdue_clients > 0 ? 'r' : '') : null] : [];
  const ops = [k('العمليات', t.operations, '#/operations'), k('العروض', t.offers, '#/offers'), k('العملاء', t.clients, '#/clients'), k('الشاحنات', t.trucks, '#/trucks'), k('السائقين', t.drivers, '#/drivers'), d.crm ? k('عملاء محتملين مفتوحين', d.crm.leads_open, '#/leads') : null];
  const kpis = h('div', { class: 'dz-kpis' }, money.filter(Boolean).length ? h('div', { class: 'dk-row money' }, money) : null, h('div', { class: 'dk-row' }, ops));
  // تذكيراتي الجاية (من النشاطات على الفرص والمهام)
  const remBox = rems && rems.length ? h('div', { class: 'panel dz-rem' }, h('h4', {}, icon(DI.bell, 18), 'تذكيراتي الجاية'), h('div', { class: 'dr-list' }, rems.slice(0, 6).map(a => { const late = new Date(a.remind_at) < new Date();
    return h('a', { class: 'dr' + (late ? ' late' : ''), href: `#/${a.ref_e}/${encodeURIComponent(a.ref_code)}` }, h('b', {}, a.kind), h('span', {}, a.ref_code, a.note ? ' · ' + a.note : ''), h('small', {}, (late ? 'فات: ' : '') + new Date(a.remind_at).toLocaleString(L10N.lang === 'en' ? 'en-GB' : 'ar-EG', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))); }))) : null;
  return h('div', { class: 'dz-top-wrap' }, hero, kpis, h('div', { class: 'dz-two' + (remBox ? '' : ' one') }, needBox, remBox));
}
async function pageDashboard(main) {
  const d = S.dash = await api('dashboard'); const t = d.totals; const fm = (v) => v === undefined ? undefined : fmtNum(v, 0);
  const E_ = S.meta.entities, sides_ = S.meta.user.party_sides || []; const openable = (href) => { if (!href) return true; const k = href.replace(/^#\//, '').split('/')[0]; return PARTY_VIEWS[k] ? sides_.includes(k) : !!E_[k]; };   // كارت بيودّي لصفحة مش من شغل القسم: ما يظهرش
  const card = (l, v, warn, href) => !openable(href) || v === undefined ? null : h('a', { class: 'card' + (warn ? ' warn' : ''), href: href || null, style: 'text-decoration:none;color:inherit' }, h('div', { class: 'n' }, v), h('div', { class: 'l' }, l));
  const bars = (title, arr) => { const mx = Math.max(1, ...arr.map(x => x.n)); return h('div', { class: 'panel' }, h('h4', {}, title), h('div', { class: 'bars' }, arr.map(x => h('div', {}, h('span', { class: 't' }, x.label), h('span', { class: 'b', style: `width:${Math.max(2, x.n / mx * 55)}%` }), x.n)))); };
  const tbl = (title, heads, rows) => h('div', { class: 'panel' }, h('h4', {}, title), rows.length ? h('table', { class: 'mini' }, h('thead', {}, h('tr', {}, heads.map(x => h('th', {}, x)))), h('tbody', {}, rows.map(r => h('tr', { style: 'cursor:default' }, r.map(c => h('td', {}, c)))))) : h('div', { class: 'muted' }, 'لا يوجد'));
  const fin = d.finance;
  const inc = fin ? await api('statements/income').catch(() => null) : null;   // ملخص مالي فوري من قائمة الدخل (كل العملات بالجنيه الأساس)
  const kpi = (l, v, tint, warn) => h('a', { href: '#/income', style: `text-decoration:none;color:inherit;flex:1 1 200px;min-width:190px;border-radius:14px;padding:16px 18px;background:${tint};border:1px solid rgba(0,0,0,.08)` + (warn ? ';box-shadow:0 0 0 2px #F8CBAD inset' : '') },
    h('div', { style: 'font-size:1.9em;font-weight:800;line-height:1.1' }, fmtNum(v || 0, 0)), h('div', { class: 'l', style: 'margin-top:4px;opacity:.75' }, l), h('div', { style: 'font-size:.72em;opacity:.6;margin-top:6px' }, 'اضغط للتفاصيل ←'));
  const rems = await api('activities/mine').catch(() => []);
  main.replaceChildren(dashTop(d, inc, rems, openable), ...accordion([
    h('h3', { class: 'sec' }, 'التشغيل'), h('div', { class: 'cards' }, card('الشاحنات', t.trucks, false, '#/trucks'), card('السائقين', t.drivers, false, '#/drivers'), card('العملاء', t.clients, false, '#/clients'), card('الموردين والملاك', t.suppliers, false, '#/suppliers'), card('العروض', t.offers, false, '#/offers'), card('العمليات المنفذة', t.operations, false, '#/operations'),
      card('شاحنات بيانات ناقصة', t.trucks_incomplete, t.trucks_incomplete > 0, '#/trucks'), card('سائقين بيانات ناقصة', t.drivers_incomplete, t.drivers_incomplete > 0, '#/drivers'), card('عروض تحتاج تدخل', t.alerts_offers, t.alerts_offers > 0, '#/offers'), card('عمليات بها تنبيه', t.alerts_ops, t.alerts_ops > 0, '#/operations'), S.meta.entities.shortages ? card('عجز بانتظار القرار', t.shortages_pending, t.shortages_pending > 0, '#/shortages') : null, S.meta.entities.incidents ? card('نزاعات وحوادث مفتوحة', t.incidents_open, t.incidents_open > 0, '#/incidents') : null, d.pending_requests ? card('طلبات تغيير مورد معلّقة', d.pending_requests, true, '#/supplier_change_requests') : null),
    fin ? h('h3', { class: 'sec' }, 'المالية') : null, fin ? h('div', { class: 'cards' }, card('مبيعات العملاء', fm(fin.sales)), card('تكلفة الموردين', fm(fin.cost)), card('صافي الربح المتوقع', fm(fin.expected_profit)), card('الربح النقدي حتى الآن', fm(fin.cash_profit)), card('مستحق على العملاء', fm(fin.receivable)), card('متأخر على العملاء', fm(fin.overdue_clients), fin.overdue_clients > 0), card('مستحق للموردين/الملاك (معتمد للصرف)', fm(fin.payable)), card('متأخر علينا للموردين', fm(fin.overdue_suppliers), fin.overdue_suppliers > 0),
      card('للموردين تحت التسوية (غير مستحق بعد)', fm(fin.pending_settlement)), card('نقلات جاهزة لاعتماد التسوية', fin.ready_to_settle, fin.ready_to_settle > 0, '#/operations'), card('نقلات ناقصها إثبات تسليم', fin.missing_pod, fin.missing_pod > 0, '#/operations'),
      fin.client_credits > 0 ? card('دفعات مقدمة من عملاء (لهم عندنا)', fm(fin.client_credits)) : null, fin.supplier_advances > 0 ? card('مدفوع زيادة لموردين (لنا عندهم)', fm(fin.supplier_advances), true) : null, card('عملاء تجاوزوا الائتمان', fin.over_credit, fin.over_credit > 0), card('عملاء في تحذير', fin.warn_credit, fin.warn_credit > 0), card('عمليات في الميعاد / متأخرة', fin.on_time === undefined ? undefined : `${fin.on_time} / ${fin.late}`), card('أطراف التزامها ضعيف', fin.weak_commit, fin.weak_commit > 0)) : null,
    fin && fin.fx && fin.fx.length ? h('div', { class: 'panel fx-panel' }, h('h4', {}, 'شغل بعملات أخرى'), h('p', { class: 'muted', style: 'margin:0 0 8px' }, 'الأرقام اللي فوق بالجنيه فقط. كل عملة تانية أرقامها لوحدها هنا من غير تحويل.'), (() => { const cols = [['العملة', 'cur'], ['مبيعات العملاء', 'sales'], ['تكلفة الموردين', 'cost'], ['الربح المتوقع', 'profit'], ['مستحق على العملاء', 'receivable'], ['مستحق للموردين', 'payable'], ['نقلات بعملتين (من غير ربحية)', 'mixed']].filter(([, k]) => fin.fx.some(x => k in x));
      return h('div', { class: 'tblin' }, h('table', { class: 'mini fx-t' }, h('thead', {}, h('tr', {}, cols.map(([l]) => h('th', {}, l)))), h('tbody', {}, fin.fx.map(x => h('tr', { style: 'cursor:default' }, cols.map(([, k]) => h('td', { class: k === 'cur' ? '' : 'num' }, k === 'cur' ? h('b', {}, x.cur) : k === 'mixed' ? (x.mixed || '') : fm(x[k])))))))); })()) : null,
    d.expenses ? expensesSection(d.expenses, fin, card, bars, tbl, fm) : null,
    d.crm ? crmSection(d.crm, card, bars, tbl, fm) : null,
    h('h3', { class: 'sec' }, 'التوزيع والمتابعة'), h('div', { class: 'cols' }, E_.offers ? bars('العروض حسب الحالة', d.offers_by_status) : null, E_.operations ? bars('العمليات حسب الحالة', d.ops_by_status) : null, E_.trucks ? bars('الشاحنات حسب الحالة', d.trucks_by_status) : null, E_.trucks ? bars('الشاحنات حسب النوع', d.trucks_by_type) : null, E_.trucks ? bars('حالة تراخيص الشاحنات', d.trucks_by_license) : null, sides_.length === 2 ? bars('الأطراف حسب النوع', d.parties_by_type) : null, fin ? bars('المدفوعات حسب الطريقة', d.payment_methods) : null),
    h('div', { class: 'cols', style: 'margin-top:14px' },
      E_.trucks ? tbl('تراخيص شاحنات تحتاج متابعة', ['الكود', 'اللوحة', 'الحالة', 'الأيام', 'المورد'], d.expiring_trucks.map(x => [x.code, x.plate, x.status, x.days, x.supplier])) : null,
      E_.drivers ? tbl('رخص سائقين تحتاج متابعة', ['الكود', 'الاسم', 'الحالة', 'التاريخ', 'آخر مورد'], d.expiring_drivers.map(x => [x.code, x.name, x.status, fmtDate(x.date), x.supplier])) : null,
      E_.operations ? tbl('عمليات بها تنبيه', ['العملية', 'العميل', 'التنبيه'], d.flagged_ops.map(x => [x.code, x.client, x.flag])) : null,
      d.top_balances ? tbl('أعلى الأرصدة المستحقة', ['الكود', 'الاسم', 'الرصيد', 'المتأخر'], d.top_balances.map(x => [h('a', { href: '#/party/' + x.code }, x.code), x.name, fm(x.balance), fm(x.overdue)])) : null,
      d.employees ? tbl('أداء الموظفين', ['الموظف', 'الوظيفة', 'كسيلز', 'كأوبريشن'], d.employees.map(x => [x.name, x.role, x.as_sales, x.as_ops])) : null)], 'dash'));
}

// أقسام قابلة للطي: كل عنوان (h3.sec أو قسم .crm) يبدأ قسماً، وفتح قسم يقفل الباقي. آخر قسم مفتوح بيتحفظ طول الجلسة.
function accordion(nodes, key) {
  S.acc = S.acc || {}; const out = [], secs = []; let body = null;
  const start = (title) => { body = h('div', { class: 'dsec-b' }); const d = h('details', { class: 'dsec' }, h('summary', {}, h('span', {}, title), icon(['M6 9l6 6 6-6'], 18)), body); d._t = title; secs.push(d); out.push(d); };
  for (const n of nodes.flat(Infinity)) { if (!n || !n.nodeType) continue;
    if (n.matches && n.matches('h3.sec')) { start(n.textContent); continue; }
    const t = n.matches && n.matches('.crm') ? n.querySelector(':scope > h3') : null; if (t) { start(t.textContent); t.remove(); body.append(n); body = null; continue; }
    if (body) body.append(n); else out.push(n); }
  if (key === 'dash' && secs.length) {   // الداشبورد: الأقسام تابات جنب بعض بدل قوايم عريضة فوق بعض
    const cur = secs.find(d => d._t === S.acc[key]) || secs[0]; const panes = secs.map(d => { const b = d.querySelector('.dsec-b'); b.classList.add('dtab-p'); b.hidden = d !== cur; return b; });
    const tabs = h('div', { class: 'dtabs', role: 'tablist' }, secs.map((d, i) => h('button', { type: 'button', role: 'tab', class: 'dtab' + (d === cur ? ' on' : ''), 'aria-selected': d === cur ? 'true' : 'false', onclick: (e) => { S.acc[key] = d._t; panes.forEach((p, j) => { p.hidden = j !== i; }); [...tabs.children].forEach((x, j) => { x.classList.toggle('on', j === i); x.setAttribute('aria-selected', j === i ? 'true' : 'false'); }); e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } }, d._t)));
    const at = out.indexOf(secs[0]); const rest = out.filter(n => !secs.includes(n)); rest.splice(at, 0, h('div', { class: 'dtab-wrap' }, tabs, panes)); return rest;
  }
  const first = secs.find(d => d._t === S.acc[key]) || secs[0];
  for (const d of secs) { d.open = d === first; d.addEventListener('toggle', () => { if (!d.open) return; S.acc[key] = d._t; for (const o of secs) if (o !== d) o.open = false; }); }
  return out;
}

// ---------- admin pages ----------
async function pageUsers(main) {
  const rows = await api('users'); const E = await load('employees').catch(() => []);
  const edit = (u) => { const un = h('input', { value: u?.username || '', disabled: !!u }), nm = h('input', { value: u?.name || '' }), rl = h('select', {}, u ? null : h('option', { value: '' }, '— اختر الدور —'), Object.entries(S.meta.roles).map(([k, v]) => h('option', { value: k, selected: u?.role === k }, v))), pw = h('input', { type: 'password', placeholder: u ? 'اتركه فارغاً لعدم التغيير' : '8 أحرف على الأقل' }), ac = h('select', {}, h('option', { value: 1 }, 'نشط'), h('option', { value: 0, selected: u && !u.active }, 'معطّل')), em = h('select', {}, h('option', { value: '' }, u ? '— غير مرتبط —' : '— إنشاء موظف جديد تلقائياً بنفس الاسم —'), E.map(x => h('option', { value: x.code, selected: u?.employee === x.code }, `${x.code} — ${x.name} (${x.role})`))), ho = h('input', { type: 'checkbox', checked: !!u?.hr_officer }), err = h('div', { class: 'err' });
    modal(u ? 'تعديل مستخدم' : 'مستخدم جديد', h('div', { class: 'grid' }, h('div', { class: 'field' }, h('label', {}, 'اسم المستخدم (إنجليزي)'), un), h('div', { class: 'field' }, h('label', {}, 'الاسم'), nm), h('div', { class: 'field' }, h('label', {}, 'الدور'), rl), u ? h('div', { class: 'field' }, h('label', {}, 'الحالة'), ac) : null, h('div', { class: 'field' }, h('label', {}, 'كلمة المرور'), pw), h('div', { class: 'field full' }, h('label', {}, 'الموظف المرتبط بهذا الحساب'), em, u ? null : h('small', { class: 'muted' }, 'كل مستخدم ليه سجل موظف (للراتب والحضور والإجازات). سيبها على (إنشاء تلقائي) أو اختار موظف موجود.'), h('small', { class: 'muted' }, 'مهم: موظف السيلز بيشوف عملاءه، وموظف الأوبريشن بيشوف شاحناته ونقلاتها، عن طريق الربط ده. من غير ربط هيشوف اللي سجّله بنفسه بس. مدير القسم بيشوف شغل قسمه كله.')), h('div', { class: 'field full' }, h('label', { style: 'display:flex;gap:8px;align-items:center;cursor:pointer' }, ho, 'مسؤول شؤون الموظفين'), h('small', { class: 'muted' }, 'بيتابع الحضور والانصراف لكل الموظفين ويعتمد الانصراف المبكر، ويوافق على الإجازات أو يرفضها، ويفتح ملفات الموظفين. الرواتب والمرتبات بتفضل للمالية بس. الصلاحية دي بتتضاف على دوره الأساسي.')), err),
      [h('button', { class: 'btn', onclick: async () => { try { if (!rl.value) throw new Error('اختر دور المستخدم'); const b = { name: nm.value, role: rl.value, employee: em.value, hr_officer: ho.checked }; if (pw.value) b.password = pw.value; if (u) { b.active = +ac.value; await api('users/' + u.id, { method: 'PUT', body: b }); } else { b.username = un.value; await api('users', { method: 'POST', body: b }); } closeModal(); route(); toast('تم'); } catch (e) { err.textContent = tr(e.message); } } }, 'حفظ')], 700); };
  main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'المستخدمين'), h('span', { class: 'sp' }), S.meta.user.hr && S.meta.user.hr.team ? h('a', { class: 'btn ghost', href: '#/employees' }, 'الموظفين (الراتب والحضور والإجازات)') : null, h('button', { class: 'btn', onclick: () => edit(null) }, '+ مستخدم')),
    h('div', { class: 'tbl' }, h('table', {}, h('thead', {}, h('tr', {}, ['المستخدم', 'الاسم', 'الدور', 'الموظف المرتبط', 'الحالة', 'أُنشئ'].map(x => h('th', {}, x)))), h('tbody', {}, rows.map(u => h('tr', { onclick: () => edit(u) }, h('td', {}, u.username), h('td', {}, u.name), h('td', {}, S.meta.roles[u.role], u.hr_officer ? h('small', { class: 'muted' }, ' + شؤون الموظفين') : null), h('td', {}, u.employee ? h('a', { href: '#/employee/' + encodeURIComponent(u.employee), onclick: (ev) => ev.stopPropagation() }, E.find(x => x.code === u.employee)?.name || u.employee) : h('span', { class: 'muted' }, 'غير مرتبط')), h('td', {}, u.active ? 'نشط' : 'معطّل'), h('td', {}, fmtDate(u.created_at))))))));
}
// ---------- شؤون الموظفين: الحضور والانصراف باللوكيشن، الإجازات، الراتب والمؤثرات وترحيل آخر الشهر ----------
const fmT = (v) => { if (!v) return ''; const d = new Date(v); return Number.isNaN(d.getTime()) ? '' : `${p2(d.getHours())}:${p2(d.getMinutes())}`; };
const fmDur = (a, b) => { if (!a || !b) return ''; const m = Math.max(0, Math.round((new Date(b) - new Date(a)) / 60000)); return `${Math.floor(m / 60)}:${p2(m % 60)}`; };
const mapA = (lat, lng, acc) => lat == null ? h('span', { class: 'muted' }, '—') : h('a', { href: `https://www.google.com/maps?q=${lat},${lng}`, target: '_blank', rel: 'noopener', onclick: (e) => e.stopPropagation() }, 'الخريطة', acc ? h('small', { class: 'muted' }, ` ±${acc}m`) : null);
const LV_BADGE = { 'قيد المراجعة': '#FFE699', 'موافق عليها': '#C6EFCE', 'مرفوضة': '#F8CBAD', 'ملغاة': '#D9D9D9', 'مرحّل': '#C6EFCE', 'ملغي': '#D9D9D9' };
const hrBadge = (s) => h('span', { class: 'badge', style: 'background:' + (LV_BADGE[s] || '#eee') }, s);
const hrCard = (n, l, cls) => h('div', { class: 'card' + (cls ? ' ' + cls : '') }, h('div', { class: 'n' }, n), h('div', { class: 'l' }, l));
const thd = (cols) => h('thead', {}, h('tr', {}, cols.filter(x => x != null).map(x => h('th', {}, x))));
const money2 = (v) => fmtNum(v, Number.isInteger(+v) ? 0 : 2);
function getPos() {
  return new Promise((ok, no) => { if (!navigator.geolocation) return no(new Error('المتصفح ده مش بيدعم تحديد الموقع. افتح النظام من الموبايل أو من متصفح تاني.'));
    navigator.geolocation.getCurrentPosition((p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude, acc: Math.round(p.coords.accuracy || 0) }), (e) => no(new Error(e.code === 1 ? 'لازم تسمح للنظام يعرف موقعك (اللوكيشن) عشان يسجّل الحضور والانصراف. فعّله من إعدادات المتصفح وجرّب تاني.' : 'تعذر تحديد موقعك. اتأكد إن اللوكيشن شغال وجرّب تاني.')), { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }); });
}
async function hrMeLoad(force) { if (!force && S.hrMe && S.hrMe._who === S.meta.user.username && Date.now() - S.hrMe._at < 60000) return S.hrMe; const me = await api('hr/me'); me._at = Date.now(); me._who = S.meta.user.username; S.hrMe = me; return me; }
async function hrPunch(kind) { toast('جاري تحديد موقعك…'); const pos = await getPos(); const r = await api('hr/' + kind, { method: 'POST', body: pos }); S.hrMe = null; toast(kind === 'checkin' ? 'تم تسجيل الحضور' : 'تم تسجيل الانصراف' + (r.hours != null ? ` — ${r.hours} ساعة` : '')); route(); }
// زر الحضور / الانصراف في أعلى الصفحة لكل موظف
function hrClock() {
  const u = S.meta.user; if (!u.hr || !u.hr.self) return null; const b = h('button', { class: 'btn sm hr-clock', title: 'تسجيل الحضور والانصراف (بياخد موقعك)', onclick: async () => { const me = await hrMeLoad(); await hrPunch(me.open ? 'checkout' : 'checkin'); } }, '…');
  hrMeLoad().then((me) => { if (!me.linked) return b.remove(); b.textContent = tr(me.open ? 'تسجيل انصراف' : 'تسجيل حضور'); b.classList.toggle('out', !!me.open); }).catch(() => b.remove()); return b;
}
function attTable(rows, withName) {
  if (!rows.length) return h('div', { class: 'panel muted' }, 'لا توجد تسجيلات حضور في الفترة دي.');
  return h('div', { class: 'tbl' }, h('table', { class: 'mini' }, thd([withName ? 'الموظف' : null, 'اليوم', 'الحضور', 'مكان الحضور', 'الانصراف', 'مكان الانصراف', 'المدة']),
    h('tbody', {}, rows.map(r => h('tr', { style: 'cursor:default' }, withName ? h('td', {}, h('a', { href: '#/employee/' + encodeURIComponent(r.emp) }, r.emp_name || r.emp)) : null, h('td', {}, fmtDate(r.day)), h('td', {}, fmT(r.in_at)), h('td', {}, mapA(r.in_lat, r.in_lng, r.in_acc)),
      h('td', {}, r.out_at ? fmT(r.out_at) + (r.out_at.slice(0, 10) !== r.in_at.slice(0, 10) ? ' (' + fmtDate(r.out_at) + ')' : '') : h('span', { class: 'badge', style: 'background:#FFE699' }, 'لسه موجود')), h('td', {}, r.out_at ? mapA(r.out_lat, r.out_lng, r.out_acc) : ''), h('td', { class: 'num' }, fmDur(r.in_at, r.out_at)))))));
}
function leavesTable(rows, o = {}) {
  if (!rows.length) return h('div', { class: 'panel muted' }, 'لا توجد طلبات إجازة.');
  const acts = (r) => { const a = []; if (o.decide && o.decide(r)) a.push(actBtn('موافقة', 'gold sm', `hr/leaves/${r.id}/approve`, { confirm: `الموافقة على إجازة ${r.kind} ${r.days} يوم؟`, done: 'تمت الموافقة' }), actBtn('رفض', 'danger sm', `hr/leaves/${r.id}/reject`, { ask: 'سبب الرفض:', required: true, done: 'تم الرفض' }));
    if (o.cancel && o.cancel(r)) a.push(actBtn('إلغاء الطلب', 'ghost sm', `hr/leaves/${r.id}/cancel`, { confirm: 'إلغاء طلب الإجازة؟', done: 'تم الإلغاء' })); return a; };
  return h('div', { class: 'tbl' }, h('table', { class: 'mini' }, thd([o.name ? 'الموظف' : null, 'النوع', 'من', 'إلى', 'الأيام', 'السبب', 'الحالة', 'القرار', '']),
    h('tbody', {}, rows.map(r => h('tr', { style: 'cursor:default' }, o.name ? h('td', {}, h('a', { href: '#/employee/' + encodeURIComponent(r.emp) }, r.emp_name || r.emp)) : null, h('td', {}, r.kind), h('td', {}, fmtDate(r.from_date)), h('td', {}, fmtDate(r.to_date)), h('td', { class: 'num' }, r.days), h('td', {}, r.reason || ''), h('td', {}, hrBadge(r.status)),
      h('td', {}, r.decided_by ? h('small', {}, r.decided_by, ' — ', fmtDate(r.decided_at), r.decision_note ? h('br') : null, r.decision_note || '') : ''), h('td', {}, h('div', { class: 'actions', style: 'margin:0;justify-content:flex-start' }, acts(r))))))));
}
function leaveForm(emp, empName) {
  const K_ = (S.meta.user.hr && S.meta.user.hr.leave_kinds) || ['سنوية', 'عارضة', 'مرضية', 'بدون مرتب']; const kd = h('select', {}, K_.map(k => h('option', { value: k }, k))), f = h('input', { type: 'date', value: todayISO() }), t = h('input', { type: 'date', value: todayISO() }), rs = h('textarea', { rows: 2 }), err = h('div', { class: 'err' });
  modal(empName ? 'طلب إجازة لـ ' + empName : 'طلب إجازة', h('div', { class: 'grid' }, h('div', { class: 'field' }, h('label', {}, 'نوع الإجازة'), kd), h('div', { class: 'field' }, h('label', {}, 'من'), f), h('div', { class: 'field' }, h('label', {}, 'إلى'), t), h('div', { class: 'field full' }, h('label', {}, 'السبب'), rs), h('small', { class: 'muted full' }, 'الطلب بيروح للإدارة ومدير القسم للموافقة. الإجازة بدون مرتب بتتخصم من مرتب الشهر.'), err),
    [h('button', { class: 'btn', onclick: async () => { try { const r = await api('hr/leaves', { method: 'POST', body: { emp: emp || undefined, kind: kd.value, from_date: f.value, to_date: t.value, reason: rs.value } }); closeModal(); S.hrMe = null; toast(`تم إرسال الطلب (${r.days} يوم)`); route(); } catch (e) { err.textContent = tr(e.message); } } }, 'إرسال الطلب')], 560);
}
async function pageMyHR(main) {
  const me = await hrMeLoad(true); if (!me.linked) { main.replaceChildren(h('div', { class: 'panel muted' }, 'حسابك مش مربوط بموظف. كلّم مدير النظام.')); return; } const op = me.open;
  main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'حضوري وإجازاتي'), h('span', { class: 'sp' }), h('span', { class: 'muted' }, me.emp.name, ' — ', me.emp.code)),
    h('div', { class: 'panel hr-punch' }, op ? h('p', {}, 'مسجّل حضور من ', h('b', {}, fmtDT(op.in_at))) : h('p', { class: 'muted' }, 'مش مسجّل حضور دلوقتي.'),
      h('button', { class: 'btn big ' + (op ? 'danger' : 'gold'), onclick: () => hrPunch(op ? 'checkout' : 'checkin') }, op ? 'تسجيل انصراف' : 'تسجيل حضور'), h('small', { class: 'muted' }, 'النظام بياخد موقعك (اللوكيشن) وقت الحضور ووقت الانصراف.')),
    h('div', { class: 'cards' }, hrCard(me.balance.left, 'رصيد الإجازات السنوية المتبقي'), hrCard(me.balance.used, 'أيام إجازة سنوية مستخدمة'), hrCard(me.today.length, 'تسجيلات النهارده')),
    h('div', { class: 'head' }, h('h3', {}, 'إجازاتي'), h('span', { class: 'sp' }), h('button', { class: 'btn', onclick: () => leaveForm() }, '+ طلب إجازة')),
    leavesTable(me.leaves, { cancel: (r) => r.status === 'قيد المراجعة' }),
    h('h3', {}, 'آخر تسجيلات الحضور'), attTable(me.recent, false),
    me.slips.length ? [h('h3', {}, 'كشوف مرتبي'), h('div', { class: 'tbl' }, h('table', { class: 'mini' }, thd(['الشهر', 'الصافي', 'تاريخ الترحيل']), h('tbody', {}, me.slips.map(x => h('tr', { style: 'cursor:default' }, h('td', {}, x.month), h('td', { class: 'num' }, h('b', {}, money2(x.net))), h('td', {}, fmtDate(x.posted_at)))))))] : null);
}
async function pageLeaves(main) {
  const ui = S.ui.leaves || (S.ui.leaves = { st: '' }); const d = await api('hr/leaves' + (ui.st ? '?status=' + encodeURIComponent(ui.st) : '')); const hr = S.meta.user.hr;
  main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'الإجازات'), h('span', { class: 'sp' }), hr.self ? h('button', { class: 'btn', onclick: () => leaveForm() }, '+ طلب إجازة') : null),
    h('div', { class: 'chips' }, [''].concat(d.statuses).map(s => h('button', { class: 'chip' + (ui.st === s ? ' on' : ''), onclick: () => { ui.st = s; route(); } }, s || 'الكل'))),
    leavesTable(d.rows, { name: true, decide: (r) => r.can_decide, cancel: (r) => r.can_cancel }));
}
async function pageAttendance(main) {
  const ui = S.ui.att || (S.ui.att = { from: todayISO().slice(0, 8) + '01', to: todayISO(), emp: '' });
  const d = await api(`hr/attendance?from=${ui.from}&to=${ui.to}` + (ui.emp ? '&emp=' + encodeURIComponent(ui.emp) : ''));
  const f = h('input', { type: 'date', value: ui.from, onchange: (e) => { ui.from = e.target.value; route(); } }), t = h('input', { type: 'date', value: ui.to, onchange: (e) => { ui.to = e.target.value; route(); } });
  const names = [...new Map(d.rows.concat(d.open).map(r => [r.emp, r.emp_name])).entries()]; const em = h('select', { onchange: (e) => { ui.emp = e.target.value; route(); } }, h('option', { value: '' }, 'كل الموظفين'), names.map(([c, n]) => h('option', { value: c, selected: ui.emp === c }, n)));
  const days = new Set(d.rows.map(r => r.emp + r.day)).size;
  main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'الحضور والانصراف')),
    h('div', { class: 'bar' }, h('label', {}, 'من ', f), h('label', {}, 'إلى ', t), em),
    h('div', { class: 'cards' }, hrCard(d.open.length, 'موجودين دلوقتي'), hrCard(days, 'أيام حضور في الفترة'), hrCard(d.rows.length, 'عدد التسجيلات')),
    d.open.length ? [h('h3', {}, 'موجودين دلوقتي'), h('div', { class: 'chips' }, d.open.map(r => h('span', { class: 'chip chip-wrap' }, h('a', { href: '#/employee/' + encodeURIComponent(r.emp) }, r.emp_name, h('small', {}, ' ' + fmT(r.in_at))),
      r.emp !== S.meta.user.employee ? h('button', { class: 'btn ghost sm', title: 'اعتماد انصراف مبكر (قبل 8 ساعات)', onclick: async () => { if (!await askConfirm(`اعتماد انصراف ${r.emp_name} دلوقتي؟ (قبل إكمال 8 ساعات شغل)`)) return; try { await api(`hr/attendance/${r.id}/checkout`, { method: 'POST', body: {} }); toast('تم اعتماد الانصراف'); route(); } catch (e) { toast(tr(e.message)); } } }, 'انصراف') : null)))] : null,
    attTable(d.rows, true));
}
async function pagePayroll(main) {
  const ui = S.ui.payroll || (S.ui.payroll = { month: todayISO().slice(0, 7) }); const d = await api('hr/payroll?month=' + ui.month);
  const mi = h('input', { type: 'month', value: ui.month, max: todayISO().slice(0, 7), onchange: (e) => { if (e.target.value) { ui.month = e.target.value; route(); } } }); const pm = payMethodSel(ui);
  const sum = (k) => d.rows.reduce((s, r) => s + (+r[k] || 0), 0); const waiting = d.rows.filter(r => !r.posted);
  const postAll = async () => { if (!await askConfirm(`ترحيل مرتبات شهر ${ui.month} لكل الموظفين اللي لسه ما اترحّلوش (${waiting.length})؟ بعد الترحيل الأرقام بتتقفل.`)) return; const r = await api('hr/payroll', { method: 'POST', body: { month: ui.month, all: true, method: ui.method || undefined } }); toast(`اترحّل ${r.posted} موظف` + (r.skipped.length ? ` — اتساب ${r.skipped.length} (من غير راتب)` : '')); route(); };
  main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'المرتبات'), h('span', { class: 'sp' }), h('label', {}, 'الشهر ', mi), waiting.length ? h('label', {}, 'الصرف ', pm) : null, waiting.length ? h('button', { class: 'btn gold', onclick: postAll }, 'ترحيل الشهر لكل الموظفين') : null),
    h('p', { class: 'muted', style: 'margin-top:-4px' }, 'الصافي = الراتب + العمولة + المكافآت − الخصومات − السلف − خصم الإجازة بدون مرتب. العمولة التلقائية على النقلات اللي اتسلّمت في الشهر. افتح الموظف عشان تسجّل خصم أو سلفة أو مكافأة.', h('br'), 'الترحيل بيسجّل مصروف معتمد (مرتبات وأجور) بتكلفة الشهر = الصافي + السلف، فيظهر في دفتر اليومية وقائمة الدخل والخزينة. ما تسجّلش المرتبات كمصروف يدوي عشان ما تتحسبش مرتين.'),
    h('div', { class: 'cards' }, hrCard(money2(sum('net')), 'إجمالي صافي المرتبات'), hrCard(money2(sum('commission')), 'إجمالي العمولات'), hrCard(money2(sum('deductions') + sum('advances')), 'خصومات وسلف'), hrCard(`${d.rows.length - waiting.length} / ${d.rows.length}`, 'اترحّل')),
    h('div', { class: 'tbl' }, h('table', {}, thd(['الموظف', 'الوظيفة', 'الراتب', 'العمولة', 'مكافآت', 'خصومات', 'سلف', 'خصم إجازات', 'الصافي', 'أيام الحضور', 'الحالة', '']),
      h('tbody', {}, d.rows.map(r => h('tr', { onclick: () => { location.hash = '#/employee/' + encodeURIComponent(r.emp); } }, h('td', {}, h('b', {}, r.name), h('br'), h('small', { class: 'muted' }, r.emp)), h('td', {}, r.role), ...['salary', 'commission', 'bonus', 'deductions', 'advances', 'unpaid_amt'].map(k => h('td', { class: 'num' }, r[k] ? money2(r[k]) : '')), h('td', { class: 'num' }, h('b', {}, money2(r.net))), h('td', { class: 'num' }, r.present_days || ''),
        h('td', {}, r.posted ? hrBadge('مرحّل') : h('span', { class: 'muted' }, 'لسه')), h('td', { onclick: (e) => e.stopPropagation() }, !r.posted && r.salary > 0 ? h('button', { class: 'btn gold sm', onclick: async () => { if (!await askConfirm(`ترحيل مرتب ${r.name} عن شهر ${ui.month}؟ الصافي ${money2(r.net)}`)) return; await api('hr/payroll', { method: 'POST', body: { emp: r.emp, month: ui.month, method: ui.method || undefined } }); toast('تم الترحيل'); route(); } }, 'ترحيل') : null)))),
      h('tfoot', {}, h('tr', {}, h('td', {}, 'الإجمالي'), h('td', {}), ...['salary', 'commission', 'bonus', 'deductions', 'advances', 'unpaid_amt', 'net'].map(k => h('td', { class: 'num' }, money2(sum(k)))), h('td', {}), h('td', {}), h('td', {}))))));
}
async function pageEmployee(main, code) {
  const ui = S.ui.empf || (S.ui.empf = { month: todayISO().slice(0, 7), tab: 'pay' }); if (ui.code !== code) { ui.code = code; ui.tab = 'pay'; }
  const d = await api(`hr/employee/${encodeURIComponent(code)}?month=${ui.month}`); const e = d.emp; if (!d.can.pay && ['pay', 'slips'].includes(ui.tab)) ui.tab = 'att';
  const tabs = [d.can.pay ? ['pay', 'الراتب والمؤثرات'] : null, ['att', 'الحضور والانصراف'], ['leave', 'الإجازات'], d.can.pay ? ['slips', 'المرتبات المرحّلة'] : null].filter(Boolean);
  const ent = S.meta.entities.employees; let body;
  if (ui.tab === 'pay') body = empPayTab(d, ui);
  else if (ui.tab === 'att') body = attTable(d.attendance, false);
  else if (ui.tab === 'leave') body = [h('div', { class: 'cards' }, hrCard(d.balance.total, 'رصيد الإجازات السنوية ' + d.balance.year), hrCard(d.balance.used, 'المستخدم'), hrCard(d.balance.left, 'المتبقي')),
    d.can.approve ? h('div', { class: 'actions', style: 'justify-content:flex-start' }, h('button', { class: 'btn', onclick: () => leaveForm(e.code, e.name) }, '+ تسجيل إجازة للموظف')) : null,
    leavesTable(d.leaves, { decide: (r) => d.can.approve && r.status === 'قيد المراجعة', cancel: (r) => r.status === 'قيد المراجعة' && e.code === S.meta.user.employee })];
  else body = slipsTab(d);
  main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, e.name), h('span', { class: 'muted' }, ` ${e.code} — ${e.role || ''}`), e.status && e.status !== 'نشط' ? hrBadge(e.status) : null, h('span', { class: 'sp' }),
      ent && ent.can.update ? h('a', { class: 'btn ghost', href: '#/employees/' + encodeURIComponent(e.code) }, 'تعديل البيانات') : null, HR_ALLOW.employees(S.meta.user) ? h('a', { class: 'btn ghost', href: '#/employees' }, 'كل الموظفين') : null),
    h('p', { class: 'muted', style: 'margin-top:-4px' }, e.phone ? ['التليفون: ', h('span', { dir: 'ltr' }, e.phone), ' — '] : null, d.users.length ? ['حساب الدخول: ', d.users.map(x => `${x.username} (${x.role_name}${x.active ? '' : ' — معطّل'})`).join('، ')] : 'مالوش حساب دخول على النظام'),
    h('div', { class: 'chips' }, tabs.map(([k, l]) => h('button', { class: 'chip' + (ui.tab === k ? ' on' : ''), onclick: () => { ui.tab = k; route(); } }, l))), body);
}
function empPayTab(d, ui) {
  const e = d.emp, c = d.calc, ps = d.posted, pay = d.pay; const hr = S.meta.user.hr; const err = h('div', { class: 'err' });
  const mi = h('input', { type: 'month', value: ui.month, max: todayISO().slice(0, 7), onchange: (ev) => { if (ev.target.value) { ui.month = ev.target.value; route(); } } });
  // إعدادات الراتب
  const ro = !d.can.pay_set; const num = (v) => h('input', { class: 'numin', inputmode: 'decimal', value: v == null ? '' : v, disabled: ro });
  const sal = num(pay.salary || ''), cb = h('select', { disabled: ro }, hr.comm.map(x => h('option', { value: x, selected: (pay.comm_basis || hr.comm[0]) === x }, x))), cp = num(pay.comm_pct ? +(pay.comm_pct * 100).toFixed(4) : ''), cf = num(pay.comm_fixed || ''), ld = num(pay.leave_days == null ? 21 : pay.leave_days), hd = h('input', { type: 'date', value: pay.hire_date || '', disabled: ro });
  const showC = () => { cp.closest('.field').hidden = !/نسبة/.test(cb.value); cf.closest('.field').hidden = !/ثابت/.test(cb.value); }; cb.addEventListener('change', showC);
  const rd = (w, l) => { const v = arDigits(w.value).replace(/[,٬\s%]/g, ''); if (v === '') return 0; if (!/^\d+(\.\d+)?$/.test(v)) throw new Error(`${l}: اكتب رقم صحيح`); return +v; };
  const saveSet = async () => { try { await api('hr/pay/' + encodeURIComponent(e.code), { method: 'PUT', body: { salary: rd(sal, 'الراتب'), comm_basis: cb.value, comm_pct: rd(cp, 'النسبة') / 100, comm_fixed: rd(cf, 'المبلغ'), leave_days: rd(ld, 'رصيد الإجازات'), hire_date: hd.value || null } }); toast('تم حفظ الراتب'); route(); } catch (x) { err.textContent = tr(x.message); } };
  const setP = h('div', { class: 'panel' }, h('h4', { class: 'set-h', style: 'margin-top:0' }, 'الراتب الأساسي والعمولة'), h('div', { class: 'grid' }, h('div', { class: 'field' }, h('label', {}, 'الراتب الأساسي الشهري'), sal), h('div', { class: 'field' }, h('label', {}, 'طريقة العمولة'), cb), h('div', { class: 'field' }, h('label', {}, 'نسبة العمولة %'), cp), h('div', { class: 'field' }, h('label', {}, 'عمولة ثابتة لكل نقلة'), cf), h('div', { class: 'field' }, h('label', {}, 'رصيد الإجازات السنوية (يوم)'), ld), h('div', { class: 'field' }, h('label', {}, 'تاريخ التعيين'), hd)),
    h('small', { class: 'muted' }, 'العمولة التلقائية بتتحسب على النقلات اللي اتسلّمت في الشهر والموظف عليها سيلز (موظف السيلز على العميل) أو أوبريشن.'), err, d.can.pay_set ? h('div', { class: 'actions', style: 'justify-content:flex-start' }, h('button', { class: 'btn', onclick: saveSet }, 'حفظ الراتب')) : null);
  setTimeout(showC);
  // حساب الشهر (أو الصورة المرحّلة)
  const v = ps || c; const line = (l, val, sign, sub) => h('tr', { style: 'cursor:default' }, h('td', {}, l, sub ? h('small', { class: 'muted' }, ' ' + sub) : null), h('td', { class: 'num' }, val ? (sign < 0 ? '− ' : '+ ') + money2(val) : '—'));
  const calcT = h('div', { class: 'tbl' }, h('table', { class: 'mini' }, h('tbody', {}, line('الراتب الأساسي', v.salary, 1), line('عمولة تلقائية على النقلات', v.comm_auto, 1, `(${(v.comm_ops || []).length} نقلة)`), line('عمولة مضافة يدوي', v.comm_manual, 1), line('مكافآت', v.bonus, 1), line('خصومات', v.deductions, -1), line('سلف', v.advances, -1), line('خصم إجازة بدون مرتب', v.unpaid_amt, -1, v.unpaid_days ? `(${v.unpaid_days} يوم × ${money2(round2u(v.salary / 30))})` : '')),
    h('tfoot', {}, h('tr', {}, h('td', {}, h('b', {}, ps ? 'الصافي المرحّل' : 'المتبقي من الراتب (الصافي)')), h('td', { class: 'num' }, h('b', { style: 'font-size:1.15em' }, money2(v.net)))))));
  const pui = S.ui.payroll || (S.ui.payroll = { month: ui.month });
  const head = h('div', { class: 'head' }, h('h3', {}, 'حساب شهر ', ui.month), h('span', { class: 'sp' }), h('label', {}, 'الشهر ', mi), !ps && d.can.post ? h('label', {}, 'الصرف ', payMethodSel(pui)) : null,
    !ps && d.can.post ? h('button', { class: 'btn gold', onclick: async () => { if (!await askConfirm(`ترحيل مرتب ${e.name} عن شهر ${ui.month}؟ الصافي ${money2(c.net)}. بعد الترحيل الأرقام والمؤثرات بتتقفل.`)) return; await api('hr/payroll', { method: 'POST', body: { emp: e.code, month: ui.month, method: S.ui.payroll?.method || undefined } }); toast('تم ترحيل مرتب الشهر وتسجيله مصروف'); route(); } }, 'ترحيل آخر الشهر') : null);
  const stat = h('div', { class: 'cards' }, hrCard(v.present_days || 0, 'أيام الحضور'), hrCard(v.hours || 0, 'ساعات العمل'), hrCard(v.leave_days || 0, 'أيام إجازة'));
  const banner = ps ? h('div', { class: 'panel', style: 'border-inline-start:4px solid #2e9e5b' }, 'مرتب الشهر ده اترحّل يوم ', h('b', {}, fmtDate(ps.posted_at)), ' بواسطة ', ps.posted_by, '. الأرقام دي صورة ثابتة من وقت الترحيل.', ps.expense ? [' اتسجّل مصروف ', h('a', { href: '#/expenses/' + encodeURIComponent(ps.expense) }, ps.expense), '.'] : null, d.can.void ? h('span', {}, ' ', actBtn('إلغاء الترحيل', 'ghost sm', `hr/payroll/${ps.id}/void`, { ask: 'سبب إلغاء الترحيل:', required: true, done: 'تم إلغاء الترحيل' })) : null) : null;
  const ops = (v.comm_ops || []).length ? [h('h4', { class: 'set-h' }, 'النقلات اللي عليها عمولة'), h('div', { class: 'tbl' }, h('table', { class: 'mini' }, thd(['النقلة', 'التاريخ', 'الخط', 'العميل', 'دوره', 'محسوبة على', 'العمولة']), h('tbody', {}, v.comm_ops.map(o => h('tr', { onclick: () => { location.hash = '#/operations/' + encodeURIComponent(o.code); } }, h('td', { dir: 'ltr' }, o.code), h('td', {}, fmtDate(o.date)), h('td', {}, o.route), h('td', {}, o.client), h('td', {}, o.as), h('td', { class: 'num' }, o.on == null ? '' : money2(o.on)), h('td', { class: 'num' }, money2(o.amount)))))))] : null;
  // المؤثرات
  const adj = v.adjustments || []; let addF = null;
  if (d.can.adj && !ps) { const kd = h('select', {}, hr.adj.map(k => h('option', { value: k }, k))), am = h('input', { class: 'numin', inputmode: 'decimal', placeholder: 'المبلغ' }), dt = h('input', { type: 'date', value: ui.month === todayISO().slice(0, 7) ? todayISO() : ui.month + '-01' }), nt = h('input', { placeholder: 'السبب / ملاحظة' }), er2 = h('div', { class: 'err' });
    addF = h('div', { class: 'panel' }, h('div', { class: 'bar', style: 'flex-wrap:wrap' }, kd, am, dt, nt, h('button', { class: 'btn', onclick: async () => { try { await api('hr/adjust', { method: 'POST', body: { emp: e.code, month: ui.month, kind: kd.value, amount: rd(am, 'المبلغ'), date: dt.value, note: nt.value } }); toast('تم تسجيل ' + kd.value); route(); } catch (x) { er2.textContent = tr(x.message); } } }, '+ إضافة')), er2); }
  const adjT = adj.length ? h('div', { class: 'tbl' }, h('table', { class: 'mini' }, thd(['التاريخ', 'النوع', 'المبلغ', 'ملاحظة', 'سجّله', '']), h('tbody', {}, adj.map(a => h('tr', { style: 'cursor:default' }, h('td', {}, fmtDate(a.date)), h('td', {}, h('span', { class: 'badge', style: 'background:' + (['خصم', 'سلفة'].includes(a.kind) ? '#F8CBAD' : '#C6EFCE') }, a.kind)), h('td', { class: 'num' }, money2(a.amount)), h('td', {}, a.note || ''), h('td', {}, a.created_by || ''),
    h('td', {}, d.can.adj && !ps && !a.payroll && a.id ? h('button', { class: 'btn ghost sm', onclick: async () => { if (!await askConfirm(`حذف ${a.kind} ${money2(a.amount)}؟`)) return; await api('hr/adjust/' + a.id, { method: 'DELETE' }); toast('تم الحذف'); route(); } }, 'حذف') : '')))))) : h('div', { class: 'panel muted' }, 'مفيش خصومات أو سلف أو مكافآت على الشهر ده.');
  return [setP, head, banner, h('div', { class: 'cols' }, h('div', {}, calcT), h('div', {}, stat)), ops, h('h4', { class: 'set-h' }, 'المؤثرات على الراتب (خصم / سلفة / مكافأة / عمولة)'), addF, adjT];
}
// طريقة صرف المرتبات (بتروح على المصروف ودفتر الخزينة)
function payMethodSel(ui) { const L = (S.meta.lists && S.meta.lists.payment_methods) || []; return h('select', { onchange: (e) => { ui.method = e.target.value; } }, h('option', { value: '' }, '— طريقة الصرف —'), L.map(m => h('option', { value: m, selected: ui.method === m }, m))); }
const round2u = (x) => Math.round((x + Number.EPSILON) * 100) / 100;
function slipsTab(d) {
  if (!d.payrolls.length) return h('div', { class: 'panel muted' }, 'لسه مفيش مرتبات مترحّلة للموظف ده.');
  return h('div', { class: 'tbl' }, h('table', { class: 'mini' }, thd(['الشهر', 'الراتب', 'العمولة', 'مكافآت', 'خصومات', 'سلف', 'خصم إجازات', 'الصافي', 'الحالة', 'رحّله', '']),
    h('tbody', {}, d.payrolls.map(r => h('tr', { style: 'cursor:default' + (r.status === 'ملغي' ? ';opacity:.55' : '') }, h('td', {}, r.month), ...['salary', 'commission', 'bonus', 'deductions', 'advances', 'unpaid_amt'].map(k => h('td', { class: 'num' }, r[k] ? money2(r[k]) : '')), h('td', { class: 'num' }, h('b', {}, money2(r.net))), h('td', {}, hrBadge(r.status), r.void_note ? h('small', { class: 'muted' }, ' ' + r.void_note) : null), h('td', {}, h('small', {}, r.posted_by, ' — ', fmtDate(r.posted_at))),
      h('td', {}, r.status === 'مرحّل' && d.can.void ? actBtn('إلغاء', 'ghost sm', `hr/payroll/${r.id}/void`, { ask: 'سبب إلغاء الترحيل:', required: true, done: 'تم إلغاء الترحيل' }) : ''))))));
}
function pageSettings(main) {
  const s = S.meta.settings; const L = S.meta.lists; const err = h('div', { class: 'err' });
  const vat = h('input', { type: 'number', step: '0.01', value: s.vat_rate }), whtC = h('input', { type: 'number', step: '0.005', min: 0, value: s.wht_client_rate ?? 0 }), whtS = h('input', { type: 'number', step: '0.005', min: 0, value: s.wht_supplier_rate ?? 0 }), alert = h('input', { type: 'number', value: s.alert_days }), warn = h('input', { type: 'number', step: '0.05', value: s.credit_warn }), idle = h('input', { type: 'number', value: s.idle_days ?? 30 }), co = h('input', { value: s.company_name }), bn = h('input', { value: s.brand_name || '' }), sos = h('input', { value: s.emergency_whatsapp || '', placeholder: 'مثال: 01012345678', inputmode: 'tel', dir: 'ltr' }), gid = h('input', { value: s.google_client_id || '', placeholder: 'xxxxxxxx.apps.googleusercontent.com', dir: 'ltr' }); const isAdmin = S.meta.user.role === 'admin';
  const dAddr = h('input', { value: s.company_address || '' }), dPhone = h('input', { value: s.company_phone || '', dir: 'ltr', inputmode: 'tel' }), dTax = h('input', { value: s.company_tax_id || '', dir: 'ltr' }), dCr = h('input', { value: s.company_cr || '', dir: 'ltr' }), dHours = h('input', { value: s.company_hours || '' }), qComm = h('input', { class: 'numin', inputmode: 'decimal', value: String(+((s.quote_commission_pct ?? 0.1) * 100).toFixed(2)) }), qMin = h('input', { class: 'numin', inputmode: 'numeric', value: String(s.quote_cancel_minutes ?? 15) }), dWb = h('textarea', { rows: 6 }, s.waybill_terms || ''), dAg = h('textarea', { rows: 6 }, s.agreement_terms || '');
  const names = { incident_types: 'أنواع النزاعات والحوادث', truck_types: 'أنواع الشاحنات', brands: 'ماركات الشاحنات', license_classes: 'درجات رخص القيادة', payment_methods: 'طرق الدفع', currencies: 'العملات (الجنيه عملة الأساس وبيفضل أول واحدة)', lead_sources: 'مصادر العملاء المحتملين', expense_categories: 'بنود المصروفات العامة' };
  const areas = Object.fromEntries(Object.keys(names).map(k => [k, h('textarea', { rows: 8 }, (L[k] || []).join('\n'))]));
  main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'الإعدادات')), h('div', { class: 'panel' }, h('div', { class: 'grid' }, h('div', { class: 'field' }, h('label', {}, 'اسم الشركة'), co), h('div', { class: 'field' }, h('label', {}, 'اسم الموقع والتطبيقات (يظهر للعملاء)'), bn), h('div', { class: 'field' }, h('label', {}, 'ضريبة القيمة المضافة الافتراضية (0.14 = 14%)'), vat), h('div', { class: 'field' }, h('label', {}, 'نسبة الخصم الضريبي اللي العملاء بيخصموها (0.03 = 3%)'), whtC, h('small', { class: 'muted' }, 'نسبة مقترحة وقت تسجيل الخصم، وتتغير على كل قيد. اسأل المحاسب القانوني عن النسبة.')), h('div', { class: 'field' }, h('label', {}, 'نسبة الخصم الضريبي من الموردين (0.01 = 1%)'), whtS), h('div', { class: 'field' }, h('label', {}, 'التنبيه قبل انتهاء التراخيص (أيام)'), alert), h('div', { class: 'field' }, h('label', {}, 'حد تحذير الائتمان (0.7 = 70%)'), warn), h('div', { class: 'field' }, h('label', {}, 'اعتبار العميل خاملاً بعد (أيام بلا تواصل)'), idle), h('div', { class: 'field' }, h('label', {}, 'رقم واتساب الطوارئ (يظهر كزر في النظام وصفحة الدخول)'), sos, h('small', { class: 'muted' }, 'اتركه فارغاً لإخفاء الزر.')), isAdmin ? h('div', { class: 'field' }, h('label', {}, 'معرّف جوجل للدخول بحساب جوجل (Client ID)'), gid, h('small', { class: 'muted' }, 'اتركه فارغاً لإخفاء زر الدخول بجوجل.')) : null),
    h('h4', { class: 'set-h' }, 'بيانات المستندات المطبوعة (بوليصة النقل والاتفاقية)'), h('div', { class: 'grid' }, h('div', { class: 'field' }, h('label', {}, 'عنوان الشركة'), dAddr), h('div', { class: 'field' }, h('label', {}, 'تليفون الشركة'), dPhone), h('div', { class: 'field' }, h('label', {}, 'رقم التسجيل الضريبي'), dTax), h('div', { class: 'field' }, h('label', {}, 'رقم السجل التجاري'), dCr), h('div', { class: 'field' }, h('label', {}, 'مواعيد العمل (بتظهر في الموقع وجوجل)'), dHours), h('div', { class: 'field' }, h('label', {}, 'عمولة ديزل على عروض الموردين %'), qComm, h('small', { class: 'muted' }, 'سعر العميل = سعر المورد + النسبة دي. تقدر تغيّرها على طلب معيّن من خانة العمولة في الطلب.')), h('div', { class: 'field' }, h('label', {}, 'مهلة انسحاب المورد بعد القبول (دقيقة)'), qMin),
      h('div', { class: 'field' }, h('label', {}, 'شروط بوليصة النقل (سطر لكل شرط)'), dWb), h('div', { class: 'field' }, h('label', {}, 'شروط الاتفاقية / عرض السعر (سطر لكل شرط)'), dAg, h('small', { class: 'muted' }, 'الشروط صياغة مبدئية. راجعها مع محاميك قبل ما تعتمد عليها.'))),
    h('h4', { class: 'set-h' }, 'القوائم'), h('div', { class: 'grid' }, Object.entries(names).map(([k, l]) => h('div', { class: 'field' }, h('label', {}, l + ' (سطر لكل عنصر)'), areas[k]))), err,
    h('button', { class: 'btn', onclick: async () => { try { for (const [w, l] of [[vat, 'ضريبة القيمة المضافة'], [whtC, 'نسبة خصم العملاء'], [whtS, 'نسبة خصم الموردين'], [alert, 'أيام التنبيه'], [warn, 'حد تحذير الائتمان'], [idle, 'أيام الخمول']]) if (String(w.value).trim() === '' || Number.isNaN(+w.value)) throw new Error(`${l}: اكتب رقم (الخانة لا تُترك فارغة)`);
      const lists = {}; for (const k of Object.keys(names)) lists[k] = areas[k].value.split('\n'); await api('settings', { method: 'PUT', body: { company_name: co.value, brand_name: bn.value, emergency_whatsapp: sos.value, company_address: dAddr.value, company_phone: dPhone.value, company_tax_id: dTax.value, company_cr: dCr.value, company_hours: dHours.value, quote_commission_pct: parseFloat(arDigits(qComm.value)) / 100, quote_cancel_minutes: arDigits(qMin.value), waybill_terms: dWb.value, agreement_terms: dAg.value, ...(isAdmin && gid.value.trim() !== (s.google_client_id || '') ? { google_client_id: gid.value } : {}), vat_rate: vat.value.trim(), wht_client_rate: whtC.value.trim(), wht_supplier_rate: whtS.value.trim(), alert_days: alert.value.trim(), credit_warn: warn.value.trim(), idle_days: idle.value.trim(), lists } }); S.meta = await api('meta'); toast('تم الحفظ'); route(); } catch (e) { err.textContent = tr(e.message); } } }, 'حفظ')), isAdmin ? backupPanel() : null);
}
// النسخة الاحتياطية الإضافية على جوجل درايف (لمدير النظام): الحالة، السكريبت الجاهز، وتجديد المفتاح
function backupPanel() {
  const box = h('div', { class: 'panel bk-panel' }, h('h4', {}, 'نسخة احتياطية إضافية على جوجل درايف'), h('div', { class: 'muted' }, 'جارِ التحميل…'));
  const showScript = async () => { try { const r = await api('backup-script'); let copied = false; try { await navigator.clipboard.writeText(r.script); copied = true; } catch {} const ta = h('textarea', { rows: 14, readonly: true, dir: 'ltr', class: 'bk-code', style: 'width:100%;font-family:monospace;font-size:12px' }, r.script);
      modal('سكريبت النسخ على جوجل درايف', h('div', {}, h('div', { class: 'asst-chk ' + (copied ? 'ok' : 'warn') }, copied ? 'السكريبت اتنسخ. الصقه في مشروع جديد على script.google.com.' : 'انسخ السكريبت ده كله والصقه في مشروع جديد على script.google.com.'), ta, h('small', { class: 'muted' }, 'السكريبت فيه مفتاح سري: ما تبعتوش لحد وما تحطوش في مكان عام.')), [h('button', { class: 'btn', onclick: async () => { ta.select(); try { await navigator.clipboard.writeText(r.script); toast('تم النسخ'); } catch { document.execCommand && document.execCommand('copy'); } } }, 'نسخ')], 820); } catch (e) { fail(e); } };
  const rotate = async () => { if (!await askConfirm('تجديد مفتاح النسخ الاحتياطي؟ السكريبت الحالي على جوجل هيقف، ولازم تنسخ السكريبت الجديد وتلصقه مكانه.', 'تجديد المفتاح', true)) return; try { await api('backup-key', { method: 'POST' }); toast('تم تجديد المفتاح. انسخ السكريبت الجديد.'); draw(await api('backup-status')); } catch (e) { fail(e); } };
  const mb = (n) => n == null ? '' : n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
  const draw = (st) => box.replaceChildren(h('h4', {}, 'نسخة احتياطية إضافية على جوجل درايف'),
    st.last_ack ? h('div', { class: 'asst-chk ' + (st.late ? 'warn' : 'ok') }, h('span', {}, st.late ? 'النسخ متوقف. آخر نسخة اتحفظت على درايف: ' : 'آخر نسخة اتحفظت على درايف: ', h('b', { dir: 'ltr' }, fmtDate(st.last_ack.slice(0, 10)) + ' ' + new Date(st.last_ack).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })), st.gz ? ` • ${mb(st.gz)}` : '', st.files != null ? ` • المرفقات: ${st.files}` : '', st.missing ? ` (باقي ${st.missing} للمرة الجاية)` : ''))
      : h('div', { class: 'asst-chk warn' }, st.last_pull ? 'السكريبت سحب نسخة، ولسه ما أكدش حفظها على درايف.' : 'لسه مفيش نسخة اتحفظت على درايف. اتبع الخطوات دي مرة واحدة.'),
    h('p', { class: 'muted', style: 'margin:8px 0 4px' }, 'النظام بيعمل نسخة يومية على السيرفر نفسه. النسخة دي إضافية خارج السيرفر: سكريبت على حساب جوجل بتاع الشركة بيسحب قاعدة البيانات والمرفقات كل يوم ويحفظهم في فولدر على درايف.'),
    h('ol', { class: 'bk-steps', style: 'margin:6px 18px;line-height:1.9' }, h('li', {}, 'اضغط "نسخ سكريبت درايف".'), h('li', {}, 'افتح ', h('a', { href: 'https://script.google.com/home/projects/create', target: '_blank', rel: 'noopener' }, 'script.google.com'), ' بحساب جوجل بتاع الشركة واعمل مشروع جديد، وامسح اللي فيه والصق السكريبت.'), h('li', {}, 'اختار الدالة setup من فوق واضغط Run، ووافق على الصلاحيات (مرة واحدة).'), h('li', {}, 'خلاص: كل يوم الساعة 3 الفجر النسخة بتتحفظ في فولدر "نسخ احتياطية - ديزل" على درايف، وبتفضل آخر 30 نسخة.')),
    h('div', { class: 'actions', style: 'justify-content:flex-start;margin-top:8px' }, h('button', { class: 'btn', onclick: showScript }, 'نسخ سكريبت درايف'), h('button', { class: 'btn ghost', onclick: rotate }, 'تجديد المفتاح')),
    h('small', { class: 'muted' }, 'النسخة فيها كل بيانات الشركة: أمّن حساب جوجل بالتحقق بخطوتين. لو المفتاح اتسرّب، جدّده من هنا.'));
  api('backup-status').then(draw).catch(() => box.replaceChildren(h('h4', {}, 'نسخة احتياطية إضافية على جوجل درايف'), h('div', { class: 'muted' }, 'تعذّر تحميل حالة النسخ.')));
  return box;
}
async function pageAudit(main) {
  const rows = await api('audit');
  main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'سجل التدقيق (آخر 300 حركة)')), h('div', { class: 'tbl' }, h('table', { class: 'mini' }, h('thead', {}, h('tr', {}, ['الوقت', 'المستخدم', 'العملية', 'الكيان', 'الكود', 'التفاصيل'].map(x => h('th', {}, x)))), h('tbody', {}, rows.map(r => h('tr', { style: 'cursor:default' }, h('td', {}, fmtDT(r.at)), h('td', {}, r.user), h('td', {}, r.action), h('td', {}, r.entity), h('td', {}, r.code), h('td', { style: 'white-space:normal;max-width:480px' }, r.detail || '')))))));
}

// ---------- المرفقات ----------
const fmtSize = (n) => n > 1048576 ? (n / 1048576).toFixed(1) + ' م.ب' : Math.max(1, Math.round(n / 1024)) + ' ك.ب';
function attachBox(entity, code, defKind) {
  const box = h('div', { class: 'tl att' }), listEl = h('div', {}), ent = S.meta.entities[entity];
  const canAdd = ent && (ent.can.create || ent.can.update);
  const refresh = async () => { try { const rows = await api(`attachments?entity=${entity}&code=${encodeURIComponent(code)}`);
    listEl.replaceChildren(...(rows.length ? rows.map(a => h('div', { class: 'att-i' }, h('span', { class: 'badge' }, a.kind || 'أخرى'), h('a', { href: `/api/attachments/${a.id}/file`, target: '_blank', rel: 'noopener' }, a.name), h('small', { class: 'muted' }, ` ${fmtSize(a.size)} • ${a.created_by} • ${fmtDate(a.created_at)}${a.note ? ' • ' + a.note : ''}`), h('span', { class: 'sp' }),
      h('a', { class: 'btn ghost sm', href: `/api/attachments/${a.id}/file?dl=1` }, 'تنزيل'), a.can_delete ? h('button', { class: 'btn danger sm', onclick: async () => { if (!await askConfirm(`حذف المرفق "${a.name}"؟`)) return; try { await api('attachments/' + a.id, { method: 'DELETE' }); toast('تم حذف المرفق'); refresh(); } catch (e) { fail(e); } } }, 'حذف') : null)) : [h('div', { class: 'muted' }, 'لا توجد مرفقات')])); } catch (e) { listEl.replaceChildren(h('div', { class: 'err' }, e.message)); } };
  const kind = h('select', {}, S.meta.attach.kinds.map(k => h('option', { value: k, selected: k === defKind }, k))), file = h('input', { type: 'file', accept: '.pdf,.jpg,.jpeg,.png,.webp,.gif,.doc,.docx,.xls,.xlsx,.txt,.csv' }), note = h('input', { placeholder: 'ملاحظة (اختياري)' }), msg = h('small', { class: 'muted' });
  const up = h('button', { class: 'btn sm', onclick: async () => { const f = file.files[0]; if (!f) { msg.textContent = tr('اختر ملفاً أولاً'); return; } if (f.size > 8 * 1024 * 1024) { msg.textContent = tr('حجم الملف أكبر من 8 ميجا'); return; }
    up.disabled = true; msg.textContent = tr('جاري الرفع…');
    try { const data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => no(new Error('تعذرت قراءة الملف')); r.readAsDataURL(f); });
      await api('attachments', { method: 'POST', body: { entity, code, kind: kind.value, name: f.name, note: note.value, data } }); file.value = ''; note.value = ''; msg.textContent = tr(''); toast('تم رفع المرفق'); if (entity === 'operations' && kind.value === POD_KIND && location.hash.startsWith('#/operations')) { closeModal(); invalidate(); location.hash = '#/operations/' + code; return; }   // حالة استحقاق المورد اتغيّرت: نعيد فتح العملية ببياناتها الجديدة
      refresh(); } catch (e) { msg.textContent = tr(e.message); } finally { up.disabled = false; } } }, 'رفع');
  box.append(h('h4', {}, 'المرفقات'), listEl, canAdd ? h('div', { class: 'att-up' }, kind, file, note, up, msg) : null, canAdd ? h('small', { class: 'muted' }, 'PDF أو صور أو Word أو Excel، حتى 8 ميجا للملف.') : null);
  refresh(); return box;
}

// ---------- إجراءات المهام والمصروفات ----------
function actBtn(label, cls, path, opts = {}) {
  return h('button', { class: 'btn ' + cls, onclick: async () => { let note = ''; if (opts.ask) { note = await askText(opts.ask, '', { required: !!opts.required }); if (note === null) return; if (opts.required && !note.trim()) { toast('لازم تكتب السبب', true); return; } } else if (opts.confirm && !await askConfirm(opts.confirm)) return;
    try { await api(path, { method: 'POST', body: { note } }); toast(opts.done || 'تم'); closeModal(); invalidate(); route(); } catch (e) { fail(e); } } }, label);
}
function taskActions(t) {
  const me = S.meta.user, mine = !!me.employee && t.assignee === me.employee, mgr = me.manager, owner = t.created_by === me.username || mgr; const a = [], base = 'tasks/' + t.code + '/';
  if (t.status === 'جديدة' && (mine || mgr)) a.push(actBtn('بدء التنفيذ', 'gold', base + 'start', { done: 'تم بدء المهمة' }));
  if (['جديدة', 'قيد التنفيذ'].includes(t.status) && (mine || mgr)) a.push(actBtn(t.needs_approval === 'نعم' ? 'إنهاء وإرسال للاعتماد' : 'إنهاء المهمة', 'gold', base + 'done', { ask: 'ما الذي تم تنفيذه؟ (اختياري)', done: 'تم إنهاء المهمة' }));
  if (t.status === 'بانتظار الاعتماد' && (mgr || (owner && !mine))) { a.push(actBtn('اعتماد', 'gold', base + 'approve', { confirm: 'اعتماد إنهاء المهمة؟', done: 'تم الاعتماد' })); a.push(actBtn('رفض وإعادة للتنفيذ', 'danger', base + 'reject', { ask: 'سبب الرفض:', required: true, done: 'تم الرفض' })); }
  if (!['مكتملة', 'ملغاة'].includes(t.status) && owner) a.push(actBtn('إلغاء المهمة', 'ghost', base + 'cancel', { confirm: 'إلغاء المهمة؟', done: 'تم الإلغاء' }));
  return a;
}
// ---------- العجز: قرار الحسابات أو مدير النظام ----------
function shortageActions(x) {
  const me = S.meta.user; if (!me.money_boss) return [];
  if (x.status === 'معتمد') return [actBtn('إلغاء قرار العجز', 'danger', `shortages/${x.code}/void`, { ask: 'سبب إلغاء القرار (الخصم هيتشال من حساب النقلة):', required: true, done: 'تم إلغاء قرار العجز' })];
  if (x.status !== 'بانتظار القرار') return [];
  return [h('button', { class: 'btn gold', onclick: () => shortageDecide(x) }, 'اعتماد العجز'), actBtn('رفض', 'danger', `shortages/${x.code}/reject`, { ask: 'سبب رفض البلاغ:', required: true, done: 'تم رفض البلاغ' })];
}
async function shortageDecide(x) {
  const ca = h('input', { class: 'numin', inputmode: 'decimal', autocomplete: 'off', value: x.claim || '' }), sa = h('input', { class: 'numin', inputmode: 'decimal', autocomplete: 'off' }), note = h('input', { autocomplete: 'off' }), err = h('div', { class: 'err' });
  const ok = await dialog((fin) => h('div', { class: 'modal dlg-box wide', role: 'dialog', 'aria-modal': 'true' }, h('h3', { class: 'dlg-msg' }, `اعتماد العجز ${x.code} — النقلة ${x.operation}`), h('p', { class: 'muted', style: 'margin:0' }, 'المبلغ اللي هيتخصم من حساب النقلة. اكتب جانب واحد أو الاتنين.'),
    h('div', { class: 'grid' }, h('div', { class: 'field' }, h('label', {}, 'يُخصم للعميل (من مستحقنا عنده)'), ca), h('div', { class: 'field' }, h('label', {}, 'يُخصم على المورد (من مستحقه)'), sa), h('div', { class: 'field full' }, h('label', {}, 'ملاحظة القرار (اختياري)'), note)), err,
    h('div', { class: 'actions' }, h('button', { class: 'btn gold', onclick: async () => { try { await api(`shortages/${x.code}/approve`, { method: 'POST', body: { c_amount: ca.value.trim(), s_amount: sa.value.trim(), note: note.value } }); fin(true); } catch (e) { err.textContent = tr(e.message); } } }, 'اعتماد الخصم'), h('button', { class: 'btn ghost', onclick: () => fin(null) }, 'رجوع'))));
  if (ok) { toast('تم اعتماد العجز ودخل حساب النقلة'); closeModal(); invalidate(); route(); }
}
// العُهد وبلاغات العجز والنزاعات المرتبطة بالنقلة، من جوه شاشة النقلة
// ---------- شاشة الرحلة: تبويبات (نظرة عامة، المراحل، التتبع، المستندات، العهد والعجز والنزاعات، الحسابات، التسوية، السجل) ----------
// نفس الحقول ونفس الحفظ: التبويبات بتقسّم العرض بس، وكل الخانات فاضلة في النموذج فـ"حفظ التعديلات" بيقرأها كلها
const TRIP_SETTLE = ['pod', 'settle_status', 's_payable', 'settled_by', 'settled_at'];
const TRIP_STEPS = ['جاري التنفيذ', 'تم التحميل', 'في الطريق', 'تم التسليم', 'مقفلة مالياً'];
const EV_IC = { open: '●', start: '▶', load: '⬆', road: '➜', deliver: '✓', close: '■', cancel: '✕', ok: '✓', bad: '✕', pod: '📄', doc: '📎', settle: '✓', track: '⌖', swap: '⇄', custody: '◆', short: '⚠', incident: '⚠', status: '•' };
let tripTabLast = { code: null, k: 'ov' };
function tripTabs(ent, row, formFields, widgets, comp) {
  const me_ = S.meta.user; const tabOf = (f) => TRIP_SETTLE.includes(f.k) ? 'st' : f.group === 'docs' ? 'docs' : (f.fin || f.group === 'cl' || f.group === 'sp') ? 'fin' : 'ov';
  const infoOf = (t, r = row) => { const l = comp.filter(f => tabOf(f) === t && f.group !== 'det' && !(f.cur === 'k_cur' && f.computed && r[f.k] == null)); return l.length ? h('div', { class: 'info' }, l.map(f => h('div', {}, h('span', {}, f.l), cell(ent, f, r[f.k], r) || '—'))) : null; };
  const curLine = (r) => isFx(r) ? h('div', { class: 'det-line cur-line' }, h('b', {}, 'العملة'), 'c_cur' in r ? h('span', {}, 'حساب العميل: ', h('b', {}, r.c_cur)) : null, 's_cur' in r ? h('span', {}, 'حساب المورد: ', h('b', {}, r.s_cur)) : null, 'k_cur' in r && r.k_cur !== r.c_cur ? h('span', {}, 'العمولة: ', h('b', {}, r.k_cur)) : null, 'c_cur' in r && 's_cur' in r && r.c_cur !== r.s_cur ? h('span', { class: 'muted' }, 'عملتين مختلفتين: ربحية النقلة ما بتتحسبش (مفيش تحويل بين العملات).') : null) : null;
  const gridOf = (t) => { const ws = widgets.filter((w, i) => tabOf(formFields[i]) === t && !CURK.includes(formFields[i].k) && !((row.qty_status || row.rent_status) && formFields[i].k === 'tons') && !(row.vat_status && formFields[i].k === 'c_vat')); return ws.length ? h('div', { class: 'grid' }, ws) : null; };
  const lazy = (fn) => { let el = null; return () => el || (el = fn()); };
  const cancelled = row.status === 'ملغاة'; const cur = TRIP_STEPS.indexOf(row.status);
  const stepper = h('ol', { class: 'trip-steps' + (cancelled ? ' off' : '') }, TRIP_STEPS.map((st, i) => h('li', { class: i < cur ? 'done' : i === cur ? 'on' : '' }, h('i', {}, i < cur ? '✓' : i + 1), h('span', {}, st))));
  const events = () => { const box = h('div', { class: 'trip-ev' }, h('div', { class: 'muted' }, 'جاري التحميل…'));
    api(`operations/${encodeURIComponent(row.code)}/events`).then(list => box.replaceChildren(list.length ? h('ol', { class: 'evl' }, list.map(e => h('li', { class: 'ev-' + e.kind }, h('i', {}, EV_IC[e.kind] || '•'), h('div', {}, h('b', {}, e.text), h('small', { class: 'muted' }, [fmtDT(e.at), e.by].filter(Boolean).join(' • ')))))) : h('div', { class: 'muted' }, 'لا توجد أحداث مسجّلة بعد'))).catch(e => box.replaceChildren(h('div', { class: 'err' }, tr(e.message)))); return box; };
  const track = () => h('div', { class: 'trip-trk' }, h('p', {}, row.status === 'جاري التنفيذ' || row.status === 'تم التحميل' || row.status === 'في الطريق' ? 'الموقع بييجي من موبايل السائق من تطبيق السائقين أو رابط التتبع، وبيتحدّث كل 20 ثانية.' : 'التتبع للرحلات الجارية فقط. تقدر تشوف آخر مسار متسجّل على الخريطة.'),
    h('div', { class: 'info' }, h('div', {}, h('span', {}, 'السائق'), row.driver_name || '—'), h('div', {}, h('span', {}, 'لوحة الرأس'), row.plate || '—'), h('div', {}, h('span', {}, 'المقطورة'), row.trailer || '—'), h('div', {}, h('span', {}, 'من → إلى'), `${row.from_place || '؟'} ← ${row.to_place || '؟'}`)),
    h('button', { class: 'btn gold', onclick: () => { closeModal(); location.hash = '#/tracking/' + row.code; } }, 'التتبع على الخريطة'));
  const docs = () => h('div', {}, infoOf('docs'), gridOf('docs'), S.meta.attach.entities.includes('operations') ? attachBox('operations', row.code, row.settle_status === 'ناقص إثبات التسليم' ? POD_KIND : null) : null,
    h('div', { class: 'actions', style: 'justify-content:flex-start;margin-top:10px' }, h('button', { class: 'btn ghost', onclick: () => waybillDoc(row) }, 'بوليصة النقل')));
  const settle = () => h('div', {}, infoOf('st'), gridOf('st'),
    h('small', { class: 'muted' }, 'المورد مش بيبقى مستحق للصرف على النقلة إلا بعد 3 حاجات: تسليم الرحلة، رفع إثبات التسليم، واعتماد التسوية من الحسابات.'));
  const audit = () => { const box = h('div', { class: 'tbl', style: 'max-height:52vh' }, h('div', { class: 'muted' }, 'جاري التحميل…'));
    api(`audit?entity=operations&code=${encodeURIComponent(row.code)}`).then(rows => box.replaceChildren(h('table', { class: 'mini' }, h('thead', {}, h('tr', {}, ['التاريخ', 'المستخدم', 'العملية', 'التفاصيل'].map(x => h('th', {}, x)))), h('tbody', {}, rows.map(r => h('tr', { style: 'cursor:default' }, h('td', {}, fmtDT(r.at)), h('td', {}, r.user), h('td', {}, r.action), h('td', { style: 'white-space:normal;max-width:420px' }, r.detail || ''))))))).catch(e => box.replaceChildren(h('div', { class: 'err' }, tr(e.message)))); return box; };
  const hasFin = comp.some(f => tabOf(f) === 'fin') || formFields.some(f => tabOf(f) === 'fin');
  const T = [['ov', 'نظرة عامة', () => h('div', {}, stepper, tripRentBox(row), tripQtyBox(row), tripDetBox(row), tripCustodyBox(row), infoOf('ov'), gridOf('ov'))], ['tl', 'المراحل', lazy(() => h('div', {}, stepper.cloneNode(true), events()))], ['trk', 'التتبع', lazy(track)], ['docs', 'المستندات', lazy(docs)],
    ['cl', 'العهد والعجز والنزاعات', lazy(() => tripClaimsBox(row) || h('div', { class: 'muted' }, 'لا توجد صلاحية'))], hasFin ? ['fin', 'الحسابات', () => { const inf = h('div', {}, infoOf('fin')); return h('div', {}, quoteHint(row), curLine(row), tripVatBox(row, (nr) => inf.replaceChildren(infoOf('fin', nr) || '')), inf, gridOf('fin'), curFold(formFields.map((f, i) => CURK.includes(f.k) ? [f, widgets[i]] : null).filter(Boolean), row)); }] : null, ['st', 'التسوية', lazy(settle)], me_.role === 'admin' ? ['au', 'سجل التدقيق', lazy(audit)] : null].filter(Boolean);
  const panes = {}; const bar = h('div', { class: 'optabs', role: 'tablist' }); const wrap = h('div', { class: 'optabs-w' }, bar);
  const show = (k) => { if (!T.some(t => t[0] === k)) k = 'ov'; tripTabLast = { code: row.code, k }; for (const b of bar.children) { const on = b.dataset.k === k; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); }
    for (const [tk, , fn] of T) { if (tk === k && !panes[tk]) { panes[tk] = h('div', { class: 'optab-p', role: 'tabpanel' }, fn()); wrap.append(panes[tk]); } if (panes[tk]) panes[tk].hidden = tk !== k; } };
  for (const [k, l] of T) bar.append(h('button', { type: 'button', role: 'tab', 'data-k': k, onclick: () => show(k) }, l));
  const want = tripTabLast.code === row.code ? tripTabLast.k : 'ov';
  for (const k of ['ov', 'fin']) if (T.some(t => t[0] === k)) show(k);   // الحقول اللي بتتحفظ لازم تبقى في الصفحة من الأول
  show(want); return wrap;
}
function tripClaimsBox(row) {
  const E = S.meta.entities; const off = (r) => r.state === 'ملغاة' || r.status === 'ملغى' || r.status === 'مرفوض';
  const secs = [['custody', 'العُهد على النقلة', 'عهدة', (r) => [fmtDate(r.date), r.side, moneyC(r.amount, r.cur, 0), r.state]], ['shortages', 'بلاغات العجز', 'بلاغ عجز', (r) => [fmtDate(r.date), r.details, r.status, r.c_amount != null || r.s_amount != null ? `عميل ${fmtNum(r.c_amount || 0)} • مورد ${fmtNum(r.s_amount || 0)}` : '']], ['incidents', 'نزاعات وحوادث', 'نزاع / حادث', (r) => [fmtDate(r.date), r.type, r.title, r.status]]].filter(([k]) => E[k]);
  if (!secs.length) return null; const box = h('div', { class: 'tl claims' });
  (async () => { const out = []; for (const [k, title, addL, cols] of secs) { let rows = []; try { rows = (await load(k, true)).filter(r => r.operation === row.code); } catch {}
    out.push(h('div', { class: 'cl-sec' }, h('h4', {}, `${title} (${rows.length})`, E[k].can.create ? h('a', { class: 'btn ghost sm', href: `#/${k}/new?operation=${encodeURIComponent(row.code)}`, onclick: () => closeModal() }, '+ ' + addL) : null),
      rows.length ? h('div', { class: 'cl-rows' }, rows.map(r => h('a', { class: 'cl-r' + (off(r) ? ' off' : ''), href: `#/${k}/${r.code}`, onclick: () => closeModal() }, h('b', { dir: 'ltr' }, r.code), cols(r).filter(x => x != null && x !== '').map(x => h('span', {}, x))))) : null)); }
    box.replaceChildren(...out); })();
  return box;
}
// ---------- مطابقة السيارات: ترشيح الشاحنات المناسبة للطلب مرتبة بالأفضلية ----------
async function matchDialog(offerCode, onPick) {
  if (!offerCode) { toast('اختار العرض (الطلب) الأول', true); return; }
  let d; try { d = await api('match?offer=' + encodeURIComponent(offerCode)); } catch (e) { return fail(e); }
  const sk = d.skipped; const skip = [[sk.busy, 'في رحلة جارية'], [sk.off, 'صيانة أو خارج الخدمة'], [sk.expired, 'ترخيصها منتهي'], [sk.pending, 'غير معتمدة']].filter(([n]) => n).map(([n, l]) => `${n} ${l}`).join(' • ');
  await dialog((fin) => h('div', { class: 'modal dlg-box wide mt-box', role: 'dialog', 'aria-modal': 'true' }, h('h3', { class: 'dlg-msg' }, 'ترشيح السيارات للطلب ' + d.offer.code),
    h('p', { class: 'muted', style: 'margin:0' }, [`${d.offer.from_place || '؟'} ← ${d.offer.to_place || '؟'}`, d.offer.cargo, d.offer.tons ? d.offer.tons + ' طن' : ''].filter(Boolean).join(' • ')),
    d.candidates.length ? h('div', { class: 'mt-list' }, d.candidates.map((c, i) => h('div', { class: 'mt-c' + (i === 0 ? ' best' : '') },
      h('div', { class: 'mt-h' }, h('b', {}, c.plate), h('span', { class: 'muted' }, [c.type, c.tons ? c.tons + ' طن' : '', c.dims || '', c.supplier_name].filter(Boolean).join(' • ')), h('span', { class: 'sp' }), h('span', { class: 'mt-s', title: 'درجة المطابقة من 100' }, c.score)),
      h('div', { class: 'mt-bar', 'aria-hidden': 'true' }, h('i', { style: `width:${c.score}%` })),
      h('ul', { class: 'mt-why' }, c.why.map(w => h('li', { class: w.ok === true ? 'ok' : w.ok === false ? 'no' : '' }, w.t))),
      h('div', { class: 'mt-f' }, h('span', {}, c.driver ? ['السائق المقترح: ', h('b', {}, c.driver_name)] : 'اختار السائق يدوي'), c.last_rate ? h('span', { class: 'muted' }, `آخر نولون للمورد على الخط: ${fmtNum(c.last_rate.s_rate, 0)}`) : null, c.quote ? h('span', { class: 'badge', style: 'background:' + (c.quote.status === 'مقبول' ? '#C6EFCE' : '#BDD7EE') }, `عرض المورد: ${fmtNum(c.quote.price)} ${c.quote.basis}`) : null, h('span', { class: 'sp' }), h('button', { class: 'btn sm' + (i === 0 ? ' gold' : ''), onclick: () => { fin(true); onPick(c); } }, 'اختيار')))))
      : h('div', { class: 'panel muted' }, 'مفيش سيارة متاحة مناسبة دلوقتي.'),
    h('small', { class: 'muted' }, `الترتيب حسب: التوفر، الحمولة، القرب من مكان التحميل، خبرة الخط والعميل، الالتزام بالميعاد، والتراخيص.${skip ? ' مستبعد: ' + skip + '.' : ''}`),
    h('div', { class: 'actions' }, h('button', { class: 'btn ghost', onclick: () => fin(null) }, 'إغلاق'))));
}
// ---------- عروض أسعار الموردين: طلب عروض، مقارنة، قبول، ومتابعة رد الموردين ----------
const Q_BG = { 'بانتظار الرد': '#FFE699', 'تم الرد': '#BDD7EE', 'اعتذر': '#E3E6EE', 'مقبول': '#C6EFCE', 'غير مختار': '#D9D9D9', 'ملغى': '#BFBFBF', 'انسحب المورد': '#F8CBAD' };
const hrsTxt = (v) => v == null ? '—' : v < 1 ? `${Math.max(1, Math.round(v * 60))} دقيقة` : v < 48 ? `${Math.round(v * 10) / 10} ساعة` : `${Math.round(v / 24)} يوم`;
const leftTxt = (iso) => { if (!iso) return ''; const m = (Date.parse(iso) - Date.now()) / 60000; return m <= 0 ? 'فات ميعاد الرد' : m < 60 ? `باقي ${Math.round(m)} دقيقة` : m < 2880 ? `باقي ${Math.round(m / 60)} ساعة` : `باقي ${Math.round(m / 1440)} يوم`; };
const pctTxt = (v) => v == null ? '—' : Math.round(v * 100) + '%';
const qBadge = (st, late) => [h('span', { class: 'badge', style: 'background:' + (Q_BG[st] || '#eee') }, st), late ? h('span', { class: 'badge', style: 'background:#F8CBAD;margin-inline-start:4px' }, 'متأخر') : null];
// رسالة واتساب للمورد (بالعربي دائماً: المورد هو اللي هيقراها)
const quoteMsg = (o, code, deadline) => [`طلب عرض سعر من ${brand()} (${code})`, `نقلة من ${o.from_place} إلى ${o.to_place}`, o.cargo ? 'البضاعة: ' + o.cargo : '', o.tons ? `الحمولة: ${o.tons} طن` : '', o.trucks_needed ? 'عدد الشاحنات: ' + o.trucks_needed : '', o.calc_terms ? 'طريقة حساب العميل: ' + o.calc_terms : '', o.det_terms ? `العطلات: ${o.det_terms}${o.det_rate_s ? ` — سعر اليوم ${moneyC(o.det_rate_s, o.s_currency, 0)}` : ''}` : '', deadline ? 'آخر ميعاد للرد: ' + fmtDT(deadline) : '', `ابعت سعرك من تطبيق المورد: ${location.origin}/supplier/#/quotes`].filter(Boolean).join('\n');
const numVal = (el) => arDigits(el.value).replace(/[,٬\s]/g, '').replace(/٫/g, '.');

async function quoteRequestDialog(offerCode) {
  let d; try { d = await api('quotes/candidates?offer=' + encodeURIComponent(offerCode)); } catch (e) { fail(e); return null; }
  const picked = new Set(), err = h('div', { class: 'err' }), cnt = h('b', {}, '0');
  const hrs = h('select', {}, [['', 'بدون مهلة'], ['2', 'ساعتين'], ['6', '6 ساعات'], ['12', '12 ساعة'], ['24', '24 ساعة'], ['48', '48 ساعة']].map(([v, l]) => h('option', { value: v, selected: v === '6' }, l))), note = h('input', { placeholder: 'ملاحظة للمورد (ميعاد التحميل، تفاصيل…)', autocomplete: 'off', maxlength: 300 }), tgt = h('input', { class: 'numin', inputmode: 'decimal', autocomplete: 'off', placeholder: 'اختياري' });
  const free = d.suppliers.filter(s => !s.asked);
  const rowEl = (s) => { const cb = h('input', { type: 'checkbox', disabled: !!s.asked, onchange: (e) => { if (e.target.checked) picked.add(s.code); else picked.delete(s.code); cnt.textContent = String(picked.size); } });
    return h('label', { class: 'q-sup' + (s.asked ? ' off' : '') }, cb, h('span', { class: 'q-sup-b' }, h('b', {}, s.name), h('small', { class: 'muted' }, [s.code, s.trucks ? `شاحنات متاحة ${s.trucks_free} من ${s.trucks}` : 'مفيش شاحنات مسجلة', s.route_trips ? `اشتغل على الخط ${s.route_trips} مرة` : '', s.response_rate != null ? `بيرد على ${pctTxt(s.response_rate)} من الطلبات` : '', s.avg_hours != null ? `متوسط الرد ${hrsTxt(s.avg_hours)}` : '', s.last_route ? `آخر سعر على الخط ${fmtNum(s.last_route.total)}` : ''].filter(Boolean).join(' • ')),
      s.asked ? h('small', {}, qBadge(s.asked)) : !s.has_account ? h('small', { class: 'q-warn' }, 'مالوش حساب على تطبيق المورد: هتكلمه وتسجّل رده بنفسك') : null)); };
  const res = await dialog((fin) => h('div', { class: 'modal dlg-box wide mt-box', role: 'dialog', 'aria-modal': 'true' }, h('h3', { class: 'dlg-msg' }, 'طلب عروض أسعار للطلب ' + d.offer.code),
    h('p', { class: 'muted', style: 'margin:0' }, [`${d.offer.from_place || '؟'} ← ${d.offer.to_place || '؟'}`, d.offer.cargo, d.offer.tons ? d.offer.tons + ' طن' : '', d.offer.trucks_needed ? d.offer.trucks_needed + ' شاحنة' : ''].filter(Boolean).join(' • ')),
    d.suppliers.length ? h('div', { class: 'q-sups' }, d.suppliers.map(rowEl)) : h('div', { class: 'panel muted' }, 'مفيش موردين معتمدين. ضيف مورد من صفحة الموردين والملاك أولاً.'),
    h('div', { class: 'grid' }, h('div', { class: 'field' }, h('label', {}, 'مهلة الرد'), hrs), h('div', { class: 'field' }, h('label', {}, 'ملاحظة للمورد'), note), d.offer && S.meta.user.quotes.sprices ? h('div', { class: 'field' }, h('label', {}, 'السعر المعروض على المورد للشاحنة'), tgt, h('small', { class: 'muted' }, 'لو كتبته: المورد يقبله أو يرفض أو يقترح سعر تاني. لو سبته فاضي: كل مورد يبعت سعره.')) : null), err,
    h('small', { class: 'muted' }, 'المورد بيشوف خط السير والبضاعة والحمولة بس. مش بيشوف اسم العميل ولا سعره ولا عروض الموردين التانيين.'),
    h('div', { class: 'actions' }, free.length ? h('button', { class: 'btn gold', onclick: async () => { if (!picked.size) { err.textContent = tr('اختار مورد واحد على الأقل'); return; } try { fin(await api('quotes', { method: 'POST', body: { offer: offerCode, suppliers: [...picked], hours: hrs.value || null, note: note.value, target: numVal(tgt) || null } })); } catch (e) { err.textContent = tr(e.message); } } }, 'اطلب العروض (', cnt, ')') : null, h('button', { class: 'btn ghost', onclick: () => fin(null) }, 'رجوع'))));
  if (!res) return null;
  if (res.created.length) await dialog((fin) => h('div', { class: 'modal dlg-box wide', role: 'dialog', 'aria-modal': 'true' }, h('h3', { class: 'dlg-msg' }, `اتبعت الطلب لـ ${res.created.length} مورد`), h('p', { class: 'muted', style: 'margin:0' }, 'الطلب ظهر عند كل مورد في تطبيقه. ابعت له رسالة واتساب عشان يرد أسرع:'),
    h('div', { class: 'q-sups' }, res.created.map(x => h('div', { class: 'q-sup' }, h('span', { class: 'q-sup-b' }, h('b', {}, x.name), h('small', { class: 'muted' }, [x.code, x.has_account ? '' : 'مالوش حساب على التطبيق'].filter(Boolean).join(' • '))), waButton(x.phone, 'واتساب', quoteMsg(res.offer, x.code, res.deadline), 'btn sm') || h('small', { class: 'q-warn' }, 'مفيش رقم تليفون مسجل')))),
    h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: () => fin(true) }, 'تمام'))));
  return res;
}
// نشر الطلب لكل الموردين: مهلة الرد، وسعر معروض اختياري
async function quotePublishDialog(offerCode, canPrice) {
  const hrs = h('select', {}, [['', 'بدون مهلة'], ['2', 'ساعتين'], ['6', '6 ساعات'], ['12', '12 ساعة'], ['24', '24 ساعة'], ['48', '48 ساعة']].map(([v, l]) => h('option', { value: v, selected: v === '6' }, l))), tgt = h('input', { class: 'numin', inputmode: 'decimal', autocomplete: 'off', placeholder: 'اختياري' }), note = h('input', { placeholder: 'ملاحظة للمورد (ميعاد التحميل، تفاصيل…)', autocomplete: 'off', maxlength: 300 }), err = h('div', { class: 'err' });
  return dialog((fin) => h('div', { class: 'modal dlg-box wide', role: 'dialog', 'aria-modal': 'true' }, h('h3', { class: 'dlg-msg' }, 'نشر الطلب لكل الموردين — ' + offerCode),
    h('p', { class: 'muted', style: 'margin:0' }, 'الطلب هيتبعت لكل الموردين اللي عندهم شاحنات معتمدة ويوصلهم إشعار. العميل يشوف العروض في تطبيقه بسعر المورد + عمولة ديزل ويختار.'),
    h('div', { class: 'grid' }, h('div', { class: 'field' }, h('label', {}, 'مهلة الرد'), hrs), canPrice ? h('div', { class: 'field' }, h('label', {}, 'السعر المعروض على المورد للشاحنة'), tgt, h('small', { class: 'muted' }, 'لو كتبته: المورد يقبله أو يرفض أو يقترح سعر تاني.')) : null, h('div', { class: 'field full' }, h('label', {}, 'ملاحظة للمورد'), note)), err,
    h('div', { class: 'actions' }, h('button', { class: 'btn gold', onclick: async () => { try { fin(await api('quotes/publish', { method: 'POST', body: { offer: offerCode, hours: hrs.value || null, target: numVal(tgt) || null, note: note.value } })); } catch (e) { err.textContent = tr(e.message); } } }, 'انشر'), h('button', { class: 'btn ghost', onclick: () => fin(null) }, 'رجوع'))));
}
// الموظف يسجّل رد المورد اللي جاله بالتليفون أو واتساب
async function quoteReplyDialog(q, d) {
  const pr = h('input', { class: 'numin', inputmode: 'decimal', autocomplete: 'off', value: q.price ?? '' }), bs = h('select', {}, d.basis.map(b => h('option', { value: b, selected: q.basis === b }, b))), tk = h('input', { class: 'numin', inputmode: 'numeric', autocomplete: 'off', value: q.trucks ?? d.offer.trucks_needed ?? 1 }), av = h('input', { type: 'date', value: q.available_date || '' }), via = h('select', {}, d.via.map(v => h('option', { value: v }, v))), nt = h('input', { autocomplete: 'off', maxlength: 300, value: q.note || '' }), err = h('div', { class: 'err' });
  const send = (fin, body) => async () => { try { await api(`quotes/${q.code}/reply`, { method: 'POST', body }); fin(true); } catch (e) { err.textContent = tr(e.message); } };
  return dialog((fin) => h('div', { class: 'modal dlg-box wide', role: 'dialog', 'aria-modal': 'true' }, h('h3', { class: 'dlg-msg' }, `رد المورد ${q.supplier_name} — ${q.code}`),
    h('div', { class: 'grid' }, h('div', { class: 'field' }, h('label', {}, 'السعر'), pr), h('div', { class: 'field' }, h('label', {}, 'السعر محسوب'), bs), h('div', { class: 'field' }, h('label', {}, 'عدد الشاحنات اللي يقدر يوفرها'), tk), h('div', { class: 'field' }, h('label', {}, 'متاح من تاريخ'), av), h('div', { class: 'field' }, h('label', {}, 'الرد جه عن طريق'), via), h('div', { class: 'field' }, h('label', {}, 'ملاحظة المورد'), nt)), err,
    h('div', { class: 'actions' }, h('button', { class: 'btn gold', onclick: () => send(fin, { price: numVal(pr), basis: bs.value, trucks: numVal(tk), available_date: av.value || null, via: via.value, note: nt.value })() }, 'حفظ السعر'), h('button', { class: 'btn danger', onclick: () => send(fin, { decline: true, via: via.value, note: nt.value })() }, 'المورد اعتذر'), h('button', { class: 'btn ghost', onclick: () => fin(null) }, 'رجوع'))));
}
// سعر العميل يدوياً من تكلفة المورد + عمولة ديزل (للطلبات اللي الشركة بتسعّرها بنفسها، مش المنشورة للعميل)
async function quoteClientPrice(d) {
  const cost = d.summary.chosen ?? d.summary.lowest; const m = h('input', { class: 'numin', inputmode: 'decimal', autocomplete: 'off', value: String(+((d.summary.commission ?? 0.1) * 100).toFixed(2)) }), out = h('input', { class: 'numin', inputmode: 'decimal', autocomplete: 'off' }), err = h('div', { class: 'err' }), hint = h('small', { class: 'muted' });
  const calc = () => { const p = parseFloat(numVal(m)); if (!(p >= 0) || p > 100) return; out.value = String(Math.ceil(Math.round(cost * (1 + p / 100) * 100) / 100)); show(); };
  const show = () => { const v = parseFloat(numVal(out)); hint.textContent = v > 0 ? tr(`عمولة ديزل ${fmtNum(v - cost)} ${curOf(d.offer.currency)} للشاحنة`) : ''; };
  m.addEventListener('input', calc); out.addEventListener('input', show); calc();
  return dialog((fin) => h('div', { class: 'modal dlg-box wide', role: 'dialog', 'aria-modal': 'true' }, h('h3', { class: 'dlg-msg' }, 'سعر العميل من عروض الموردين — ' + d.offer.code),
    h('p', { class: 'muted', style: 'margin:0' }, `تكلفة المورد للشاحنة (${d.summary.chosen != null ? 'العرض المقبول' : 'أقل عرض'}): ${moneyC(cost, d.offer.s_currency)}` + (d.offer.price != null ? ` • سعرنا الحالي للعميل: ${moneyC(d.offer.price, d.offer.currency)}` : '')),
    h('div', { class: 'grid' }, h('div', { class: 'field' }, h('label', {}, 'عمولة ديزل %'), m), h('div', { class: 'field' }, h('label', {}, 'سعر العميل للشاحنة'), out)), hint, err,
    h('div', { class: 'actions' }, h('button', { class: 'btn gold', onclick: async () => { const v = numVal(out); if (!(+v > 0)) { err.textContent = tr('اكتب السعر رقم صحيح'); return; } try { await api('offers/' + encodeURIComponent(d.offer.code), { method: 'PUT', body: { price: v, price_reason: `تسعير من عروض الموردين: تكلفة ${cost} + عمولة` } }); fin(true); } catch (e) { err.textContent = tr(e.message); } } }, 'اعتمد السعر للعميل'), h('button', { class: 'btn ghost', onclick: () => fin(null) }, 'رجوع'))));
}
// على شاشة النقلة (تبويب الحسابات): عرض المورد المقبول على نفس الطلب، عشان نولون المورد يتقارن بيه
function quoteHint(o) {
  const cap = S.meta.user.quotes; if (!cap || !cap.sprices || !o.offer || !o.supplier) return null; const el = h('div', { hidden: true, class: 'asst-chk ok', style: 'margin-bottom:10px' });
  api('quotes?offer=' + encodeURIComponent(o.offer)).then(d => { const q = d.rows.find(x => x.supplier === o.supplier && x.status === 'مقبول' && x.price != null); if (!q) return; el.hidden = false; el.replaceChildren(h('span', {}, 'عرض المورد المقبول على الطلب: ', h('b', {}, `${fmtNum(q.price)} ${q.basis}`), q.per_truck != null && q.basis === 'للطن' ? ` (${fmtNum(q.per_truck)} للشاحنة)` : '', q.client_price != null ? ` • سعر العميل ${fmtNum(q.client_price)}` : ''), h('span', { class: 'muted' }, q.code)); }).catch(() => {});
  return el;
}
// رسالة إبلاغ العميل بانسحاب المورد (بالعربي دائماً)
const withdrawMsg = (o) => [`${brand()}: بخصوص طلبك ${o.code} (من ${o.from_place} إلى ${o.to_place})`, 'المورد اللي اخترت عرضه اعتذر عن التنفيذ.', 'العروض التانية لسه متاحة: ادخل على تطبيقك واختار عرض تاني، أو كلّمنا ونرشّحلك سيارة.', `${location.origin}/client/#/requests`].join('\n');
function quotesBox(row, onPrice) {
  const cap = S.meta.user.quotes; if (!cap) return null; const box = h('div', { class: 'tl qbox' }), body = h('div', {});
  const post = async (path, b, msg) => { try { const r = await api(path, { method: 'POST', body: b || {} }); if (msg) toast(msg); refresh(); return r; } catch (e) { fail(e); return null; } };
  const refresh = async () => { let d; try { d = await api('quotes?offer=' + encodeURIComponent(row.code)); } catch (e) { body.replaceChildren(h('div', { class: 'err' }, e.message)); return; }
    const s = d.summary, sp = d.can.sprices, cp = d.can.cprices, rows = d.rows; const btn = (l, cls, fn) => h('button', { class: 'btn sm ' + cls, onclick: fn }, l);
    const acts = (q) => { const a = []; const open = ['بانتظار الرد', 'تم الرد', 'اعتذر'].includes(q.status) && !d.closed;
      if (q.status === 'انسحب المورد' && d.can.notify) a.push(q.client_notified_at ? h('small', { class: 'muted' }, `تم إبلاغ العميل (${q.client_notified_by})`) : btn('بلّغ العميل واتساب', 'gold', async () => { const r = await post(`quotes/${q.code}/notified`); if (!r) return; const href = waLink(r.phone, withdrawMsg(r.offer)); if (href) window.open(href, '_blank', 'noopener'); else toast('مفيش رقم تليفون مسجل للعميل. كلّمه واتسجّل إنك بلّغته.', true); }));
      if (q.status === 'بانتظار الرد' && d.can.request && !d.closed) a.push(btn('تذكير واتساب', 'ghost', async () => { const r = await post(`quotes/${q.code}/remind`); if (!r) return; const href = waLink(r.phone, quoteMsg(r.offer, r.code, r.deadline)); if (href) window.open(href, '_blank', 'noopener'); else toast('مفيش رقم تليفون مسجل للمورد', true); }));
      if (['تم الرد', 'غير مختار'].includes(q.status) && d.can.decide && !d.closed) a.push(btn('قبول العرض', s.market ? 'ghost' : 'gold', async () => { if (await askConfirm((s.market ? 'الطلب منشور والعميل بيختار من تطبيقه. تقبل العرض بالنيابة عنه؟ ' : '') + `قبول عرض ${q.supplier_name}${sp && q.price != null ? ` (${fmtNum(q.price)} ${q.basis})` : ''}؟`, 'قبول')) post(`quotes/${q.code}/accept`, {}, 'تم قبول العرض'); }));
      if (open && d.can.enter) a.push(btn(q.status === 'تم الرد' ? 'تعديل الرد' : 'سجّل رده', 'ghost', async () => { if (await quoteReplyDialog(q, d)) { toast('تم تسجيل رد المورد'); refresh(); } }));
      if (open && d.can.enter) a.push(btn(q.price != null ? 'سعر مقابل' : 'اعرض سعر', 'ghost', async () => { const v = await askText(`السعر اللي تعرضه على ${q.supplier_name} للشاحنة (يوصله إشعار، ويقبل أو يرفض أو يقترح سعر تاني):`, q.target || '', { required: true, ok: 'اعرض السعر' }); if (v) post(`quotes/${q.code}/offer`, { target: arDigits(v).replace(/[,٬\s]/g, '') }, 'اتبعت السعر للمورد'); }));
      if (open && d.can.request) a.push(btn('إلغاء', 'ghost', async () => { const n = await askText(`سبب إلغاء طلب العرض من ${q.supplier_name}:`, '', { required: true }); if (n) post(`quotes/${q.code}/cancel`, { reason: n }, 'تم إلغاء الطلب'); }));
      if (['مقبول', 'غير مختار'].includes(q.status) && d.can.reopen && !d.closed) a.push(btn('تراجع', 'ghost', async () => { const n = await askText('سبب التراجع عن القرار:', '', { required: true }); if (n) post(`quotes/${q.code}/reopen`, { note: n }, 'رجع العرض للمقارنة'); }));
      return a; };
    const tg = (q) => sp && q.target && ['بانتظار الرد', 'تم الرد', 'اعتذر'].includes(q.status) ? (q.agreed ? 'قبل السعر المعروض' : `معروض عليه ${fmtNum(q.target)}`) : '';
    const under = (q) => q.status === 'بانتظار الرد' ? [tg(q), q.seen_at ? 'فتح الطلب' : 'لسه ما فتحش الطلب', leftTxt(q.deadline), q.reminders ? `اتفكّر ${q.reminders} مرة` : ''].filter(Boolean).join(' • ') : ['تم الرد', 'اعتذر'].includes(q.status) ? tg(q)
      : q.status === 'مقبول' ? [q.via_accept === 'العميل' ? 'اختاره العميل' : 'قبلته الشركة', q.take ? `${q.take} شاحنة` : '', q.can_withdraw ? `المورد يقدر ينسحب لحد ${fmtDT(q.cancel_until).slice(-5)}` : 'ملزم للمورد'].filter(Boolean).join(' • ')
      : q.status === 'انسحب المورد' ? [fmtDT(q.withdrawn_at), q.withdraw_note].filter(Boolean).join(' • ') : '';
    const cs = d.offer && d.offer.s_currency !== BASE_CUR && d.offer.s_currency ? ` (${d.offer.s_currency})` : '', cc = d.offer && d.offer.currency !== BASE_CUR && d.offer.currency ? ` (${d.offer.currency})` : '';   // عملة حساب المورد / العميل في الطلب
    const head = ['المورد', 'الحالة', ...(sp ? ['سعر المورد' + cs, 'للشاحنة' + cs] : []), ...(cp ? ['سعر العميل' + cc] : []), 'شاحنات', 'متاح من', 'وقت الرد', 'ملاحظة', ''];
    const tbl = rows.length ? h('div', { class: 'tblin' }, h('table', { class: 'mini' }, h('thead', {}, h('tr', {}, head.map(x => h('th', {}, x)))), h('tbody', {}, rows.map(q => h('tr', { style: 'cursor:default', class: q.status === 'ملغى' ? 'q-void' : q.status === 'انسحب المورد' && !q.client_notified_at ? 'q-alert' : '' },
      h('td', {}, h('b', {}, q.supplier_name), h('br'), h('small', { class: 'muted' }, q.code)),
      h('td', {}, qBadge(q.status, q.late), under(q) ? h('div', {}, h('small', { class: 'muted' }, under(q))) : null),
      sp ? h('td', { class: 'num' }, q.price == null ? '—' : [h('b', {}, fmtNum(q.price)), ' ', h('small', { class: 'muted' }, q.basis), q.rounds > 1 ? h('div', {}, h('small', { class: 'muted', title: q.history.map(x => `${fmtNum(x.price)} ${x.basis}`).join(' ← ') }, `عدّل سعره ${q.rounds - 1} مرة`)) : null]) : null,
      sp ? h('td', { class: 'num' }, q.per_truck == null ? '—' : [h('b', {}, fmtNum(q.per_truck)), s.lowest != null && q.code === s.lowest_quote ? h('span', { class: 'badge', style: 'background:#C6EFCE;margin-inline-start:4px' }, 'الأقل') : (s.lowest ? h('small', { class: 'muted' }, ` +${Math.round((q.per_truck / s.lowest - 1) * 100)}%`) : null)]) : null,
      cp ? h('td', { class: 'num' }, q.client_price == null ? '—' : [h('b', {}, fmtNum(q.client_price)), !sp && q.code === s.lowest_quote ? h('span', { class: 'badge', style: 'background:#C6EFCE;margin-inline-start:4px' }, 'الأقل') : null]) : null,
      h('td', { class: 'num' }, q.trucks ?? ''), h('td', {}, fmtDate(q.available_date)), h('td', {}, q.replied_at ? [hrsTxt(q.response_hours), q.via && q.via !== 'تطبيق المورد' ? h('small', { class: 'muted' }, ' • ' + q.via) : null] : ''),
      h('td', { style: 'white-space:normal' }, [q.note, q.status !== 'انسحب المورد' ? q.decision_note : ''].filter(Boolean).join(' • ')), h('td', {}, h('div', { class: 'q-acts' }, acts(q)))))))) : h('div', { class: 'muted' }, 'لسه ما اتطلبش عرض من أي مورد على الطلب ده.');
    const line = rows.length ? h('div', { class: 'q-sum' }, s.market ? h('span', { class: 'good' }, 'منشور للموردين: العميل بيختار من تطبيقه') : null, h('span', {}, `اتطلب من ${s.asked}`), h('span', {}, `رد بسعر ${s.replied}`), s.waiting ? h('span', {}, `مستني ${s.waiting}`) : null, s.late ? h('span', { class: 'bad' }, `متأخر ${s.late}`) : null, s.declined ? h('span', {}, `اعتذر ${s.declined}`) : null, s.accepted ? h('span', { class: 'good' }, `مقبول ${s.accepted_trucks} من ${s.needed} شاحنة`) : null, s.to_notify ? h('span', { class: 'bad' }, 'مورد انسحب: بلّغ العميل') : null,
      sp && s.lowest != null ? h('span', {}, 'أقل عرض مورد للشاحنة ', h('b', {}, fmtNum(s.lowest))) : null, sp && s.chosen != null ? h('span', {}, 'المورد المقبول ', h('b', {}, fmtNum(s.chosen))) : null,
      cp && s.commission != null ? h('span', {}, 'عمولة ديزل ', h('b', {}, pctTxt(s.commission))) : null, cp && s.client_price != null ? h('span', {}, 'سعر العميل ', h('b', {}, fmtNum(s.client_price))) : cp && s.lowest_client != null ? h('span', {}, 'أقل سعر للعميل ', h('b', {}, fmtNum(s.lowest_client))) : null,
      d.can.all && s.margin != null ? h('span', { class: s.margin < 0 ? 'bad' : 'good' }, 'هامش ديزل للشاحنة ', h('b', {}, fmtNum(s.margin)), s.margin_pct != null ? ` (${pctTxt(s.margin_pct)})` : '') : null) : null;
    const foot = h('div', { class: 'q-foot' }, d.can.request && !d.closed && !s.market ? btn('انشر لكل الموردين', 'gold', async () => { const r = await quotePublishDialog(row.code, sp); if (r) { toast(`اتنشر الطلب لـ ${r.created.length} مورد`); refresh(); } }) : null,
      d.can.request && !d.closed ? btn(s.market ? 'ضيف موردين' : 'اطلب عروض من موردين محددين', s.market ? 'ghost' : '', async () => { if (await quoteRequestDialog(row.code)) refresh(); }) : null,
      d.can.request && !d.closed && s.market ? btn('انشر للموردين الجداد', 'ghost', async () => { const r = await post('quotes/publish', { offer: row.code }); if (r) toast(r.created.length ? `اتبعت لـ ${r.created.length} مورد جديد` : 'كل الموردين وصلهم الطلب بالفعل'); }) : null,
      d.can.all && !s.market && (s.chosen ?? s.lowest) != null && S.meta.entities.offers.can.update && !d.closed ? btn('سعّر للعميل من عروض الموردين', '', async () => { if (await quoteClientPrice(d)) { toast('تم تحديث سعر العميل. تقدر تطبع عرض السعر دلوقتي.'); if (onPrice) onPrice(); else refresh(); } }) : null,
      d.can.decide && (s.market || (rows.some(q => ['بانتظار الرد', 'تم الرد', 'اعتذر'].includes(q.status)) && s.accepted)) ? btn(s.market ? 'إيقاف النشر وإنهاء العروض' : 'إنهاء المقارنة', 'ghost', async () => { if (await askConfirm('إنهاء؟ العروض اللي ما اتقبلتش هتتقفل، واللي لسه ما ردش طلبه هيتلغى.', 'إنهاء')) post('quotes/close', { offer: row.code }, 'تم إنهاء المقارنة'); }) : null);
    body.replaceChildren(...[line, tbl, foot, h('small', { class: 'muted' }, sp ? `سعر العميل = سعر المورد للشاحنة + عمولة ديزل (العرض بالطن × حمولة الطلب). بعد القبول المورد يقدر ينسحب خلال ${d.cancel_minutes} دقيقة بس، والنقلة الجديدة بتاخد الأسعار من العرض المقبول.` : 'بتشوف سعر العميل بس (سعر المورد + عمولة ديزل). أسعار الموردين للإدارة والحسابات والأوبريشن.')].filter(Boolean)); };
  box.append(h('h4', {}, 'عروض أسعار الموردين'), body); refresh(); return box;
}
// شاشة المتابعة: كل الطلبات اللي عليها عروض مفتوحة + أداء كل مورد في الرد
async function pageQuotes(main) {
  const ui = S.ui.quotes || (S.ui.quotes = { all: false }); const d = await api('quotes' + (ui.all ? '?all=1' : '')); const sp = d.can.sprices, cp = d.can.cprices, t = d.totals;
  const card = (l, v, w) => h('div', { class: 'card' + (w && v ? ' warn' : '') }, h('div', { class: 'n' }, v), h('div', { class: 'l' }, l));
  const open = (code) => { location.hash = '#/offers/' + encodeURIComponent(code); };
  const bdg = (bg, l) => h('span', { class: 'badge', style: 'background:' + bg }, l);
  const state = (x) => x.s.to_notify ? bdg('#F8CBAD', 'مورد انسحب: بلّغ العميل') : !x.active ? bdg('#D9D9D9', 'انتهت') : x.s.late ? bdg('#F8CBAD', `متأخر ${x.s.late}`) : x.s.to_decide ? bdg('#BDD7EE', 'محتاج قرار') : x.s.with_client ? bdg('#BDD7EE', 'عند العميل يختار') : x.s.accepted ? bdg('#C6EFCE', 'تم الاختيار') : bdg('#FFE699', 'مستني ردود');
  main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'عروض أسعار الموردين'), h('span', { class: 'sp' }), h('label', { class: 'q-all' }, h('input', { type: 'checkbox', checked: ui.all, onchange: (e) => { ui.all = e.target.checked; route(); } }), h('span', {}, 'اعرض المنتهية كمان'))),
    h('div', { class: 'cards' }, card('طلبات عليها عروض مفتوحة', t.open), card('عند العميل يختار', t.with_client), card('ردود محتاجة قرار الشركة', t.to_decide, true), card('موردين لسه ما ردوش', t.waiting), card('فات ميعاد ردهم', t.late, true), card('مورد انسحب ومحتاج إبلاغ العميل', t.to_notify, true)),
    h('div', { class: 'panel' }, h('h4', {}, 'الطلبات'), d.offers.length ? h('div', { class: 'tblin' }, h('table', { class: 'mini' }, h('thead', {}, h('tr', {}, ['الطلب', 'خط السير', 'الحالة', 'اتطلب من', 'رد', 'مستني', 'اعتذر', ...(sp ? ['أقل عرض مورد'] : []), ...(cp ? ['سعر العميل'] : []), ...(d.can.all ? ['الهامش'] : []), 'أقرب مهلة', 'آخر حركة'].map(x => h('th', {}, x)))),
      h('tbody', {}, d.offers.map(x => h('tr', { onclick: () => open(x.code) }, h('td', {}, h('b', {}, x.code), h('br'), h('small', { class: 'muted' }, x.client_name)), h('td', {}, tripTitle(x), h('br'), h('small', { class: 'muted' }, [x.cargo, x.tons ? x.tons + ' طن' : '', x.trucks_needed ? x.trucks_needed + ' شاحنة' : '', x.market ? 'منشور' : ''].filter(Boolean).join(' • '))), h('td', {}, state(x)),
        h('td', { class: 'num' }, x.s.asked), h('td', { class: 'num' }, x.s.replied), h('td', { class: 'num' }, x.s.waiting || ''), h('td', { class: 'num' }, x.s.declined || ''),
        sp ? h('td', { class: 'num' }, x.s.lowest == null ? '—' : fmtNum(x.s.lowest)) : null, cp ? h('td', { class: 'num' }, (x.s.client_price ?? x.s.chosen_client ?? x.s.lowest_client) == null ? '—' : fmtNum(x.s.client_price ?? x.s.chosen_client ?? x.s.lowest_client)) : null, d.can.all ? h('td', { class: 'num' }, x.s.margin == null ? '—' : h('b', { style: x.s.margin < 0 ? 'color:var(--bad,#b3261e)' : '' }, fmtNum(x.s.margin))) : null,
        h('td', {}, x.next_deadline ? leftTxt(x.next_deadline) : ''), h('td', {}, fmtDT(x.last_at))))))) : h('div', { class: 'muted' }, 'مفيش طلبات عليها عروض مفتوحة. افتح أي طلب من (الطلبات والعروض) واضغط "انشر لكل الموردين".')),
    h('div', { class: 'panel' }, h('h4', {}, 'متابعة الموردين'), d.suppliers.length ? h('div', { class: 'tblin' }, h('table', { class: 'mini' }, h('thead', {}, h('tr', {}, ['المورد', 'اتطلب منه', 'رد بسعر', 'اعتذر', 'ما ردش', 'نسبة الرد', 'متوسط وقت الرد', 'عروض مقبولة', 'انسحب بعد القبول', ...(sp ? ['أغلى من الأقل بـ'] : [])].map(x => h('th', {}, x)))),
      h('tbody', {}, d.suppliers.map(s => h('tr', { onclick: () => { location.hash = '#/party/' + encodeURIComponent(s.supplier); } }, h('td', {}, h('b', {}, s.name), h('br'), h('small', { class: 'muted' }, s.supplier)), h('td', { class: 'num' }, s.asked), h('td', { class: 'num' }, s.replied), h('td', { class: 'num' }, s.declined || ''), h('td', { class: 'num' }, s.no_reply ? h('b', { style: 'color:var(--bad,#b3261e)' }, s.no_reply) : ''),
        h('td', { class: 'num' }, s.response_rate == null ? '—' : h('span', { class: 'badge', style: 'background:' + (s.response_rate >= 0.8 ? '#C6EFCE' : s.response_rate >= 0.5 ? '#FFE699' : '#F8CBAD') }, pctTxt(s.response_rate))), h('td', { class: 'num' }, hrsTxt(s.avg_hours)), h('td', { class: 'num' }, s.won || ''), h('td', { class: 'num' }, s.withdrew ? h('b', { style: 'color:var(--bad,#b3261e)' }, s.withdrew) : ''), sp ? h('td', { class: 'num' }, s.above_lowest == null ? '—' : pctTxt(s.above_lowest)) : null))))) : h('div', { class: 'muted' }, 'هتظهر هنا نسبة رد كل مورد وسرعته بعد أول طلب عروض.'),
      h('small', { class: 'muted' }, 'نسبة الرد = اللي رد بسعر أو اعتذر ÷ الطلبات اللي فات ميعادها أو اتبتّ فيها. "أغلى من الأقل" متوسط فرق سعره عن أقل عرض في نفس الطلب.')));
}
// ---------- سجل أسعار السوق: كل سعر من مورد أو لعميل، للقراءة فقط (يزيد ولا ينقص) ----------
async function pagePriceLog(main) {
  const ui = S.ui.plog || (S.ui.plog = { side: '', q: '' }); const d = await api('price-log?limit=500' + (ui.side ? '&side=' + encodeURIComponent(ui.side) : '') + (ui.q ? '&q=' + encodeURIComponent(ui.q) : ''));
  const card = (l, v) => h('div', { class: 'card' }, h('div', { class: 'n' }, fmtNum(v) || '0'), h('div', { class: 'l' }, l)); const both = d.sides.length > 1;
  const chip = (k, l) => h('button', { class: 'chip' + (ui.side === k ? ' on' : ''), onclick: () => { ui.side = k; route(); } }, l);
  const sBadge = (s) => h('span', { class: 'badge', style: 'background:' + (s === 'مورد' ? '#FFE699' : '#BDD7EE') }, s);
  const srch = h('input', { type: 'search', placeholder: 'بحث بالخط أو الطرف أو البضاعة أو كود الطلب…', value: ui.q, onchange: (e) => { ui.q = e.target.value.trim(); route(); } });
  const cols = [['at', 'التاريخ'], ['side', 'الجانب'], ['kind', 'النوع'], ['party_name', 'الطرف'], ['from_place', 'من'], ['to_place', 'إلى'], ['cargo', 'البضاعة'], ['tons', 'الحمولة (طن)'], ['price', 'السعر'], ['basis', 'محسوب'], ['per_truck', 'للشاحنة'], ['per_ton', 'للطن'], ['trucks', 'شاحنات'], ['offer', 'الطلب'], ['ref', 'المرجع'], ['via', 'الوسيلة'], ['by', 'سجّله']];
  const csv = () => download(`price-log-${todayISO()}.csv`, [cols.map(c => csvEscape(c[1])).join(','), ...d.rows.map(r => cols.map(c => csvEscape(r[c[0]])).join(','))].join('\r\n'));
  const mm = (x, k) => x ? fmtNum(x[k], 2) : '—';
  main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'سجل أسعار السوق'), h('span', { class: 'sp' }), h('button', { class: 'btn ghost', onclick: csv }, 'تصدير CSV')),
    h('p', { class: 'muted', style: 'margin-top:-4px' }, 'كل سعر قاله مورد أو اتعرض على عميل أو ردّ بيه عميل بيتسجل هنا لوحده سطر جديد. السجل بيزيد بس: مفيش تعديل ولا حذف، حتى لو الطلب اتلغى.'),
    h('div', { class: 'cards' }, d.sides.includes('مورد') ? card('أسعار موردين مسجّلة', d.counts['مورد']) : null, d.sides.includes('عميل') ? card('أسعار عملاء مسجّلة', d.counts['عميل']) : null, card('خطوط عليها أسعار', new Set(d.routes.map(r => r.from_place + '>' + r.to_place)).size)),
    h('div', { class: 'bar' }, both ? h('div', { class: 'chips' }, chip('', 'الكل'), chip('مورد', 'الموردين'), chip('عميل', 'العملاء')) : null, srch),
    h('div', { class: 'panel' }, h('h4', {}, 'سعر السوق حسب الخط'), d.routes.length ? h('div', { class: 'tblin' }, h('table', { class: 'mini' }, h('thead', {}, h('tr', {}, ['الخط', 'الجانب', 'عدد الأسعار', 'أقل سعر للطن', 'متوسط الطن', 'أعلى سعر للطن', 'متوسط الشاحنة', 'آخر سعر'].map(x => h('th', {}, x)))),
      h('tbody', {}, d.routes.map(r => h('tr', { onclick: () => { ui.q = r.to_place; ui.side = r.side; route(); } }, h('td', {}, h('b', {}, tripTitle(r)), curSfx(r.currency) ? h('small', { class: 'muted' }, curSfx(r.currency)) : null), h('td', {}, sBadge(r.side)), h('td', { class: 'num' }, r.n), h('td', { class: 'num' }, mm(r.ton, 'min')), h('td', { class: 'num' }, h('b', {}, mm(r.ton, 'avg'))), h('td', { class: 'num' }, mm(r.ton, 'max')), h('td', { class: 'num' }, mm(r.truck, 'avg')), h('td', {}, fmtDate(r.last))))))) : h('div', { class: 'muted' }, 'لسه مفيش أسعار مسجّلة بالبحث ده.')),
    h('div', { class: 'panel' }, h('h4', {}, `كل الأسعار (الأحدث أولاً) — ${fmtNum(d.total)}`), d.rows.length ? h('div', { class: 'tblin plog' }, h('table', { class: 'mini' }, h('thead', {}, h('tr', {}, ['التاريخ', 'الجانب', 'النوع', 'الطرف', 'الخط', 'البضاعة', 'الحمولة', 'السعر', 'للشاحنة', 'للطن', 'الطلب', 'سجّله'].map(x => h('th', {}, x)))),
      h('tbody', {}, d.rows.map(r => h('tr', { style: 'cursor:default' }, h('td', {}, fmtDT(r.at)), h('td', {}, sBadge(r.side)), h('td', {}, r.kind, r.final ? h('span', { class: 'badge', style: 'background:#C6EFCE;margin-inline-start:4px' }, 'نهائي') : null), h('td', {}, r.party_name || r.party || ''), h('td', {}, tripTitle(r)), h('td', {}, r.cargo || ''), h('td', { class: 'num' }, r.tons ?? ''),
        h('td', { class: 'num' }, h('b', {}, fmtNum(r.price, 2)), ' ', h('small', { class: 'muted' }, (r.basis || '') + curSfx(r.currency))), h('td', { class: 'num' }, r.per_truck == null ? '—' : fmtNum(r.per_truck, 2)), h('td', { class: 'num' }, r.per_ton == null ? '—' : fmtNum(r.per_ton, 2)), h('td', {}, r.offer || '', r.ref ? h('small', { class: 'muted' }, ' • ' + r.ref) : null), h('td', {}, [r.by, r.via].filter(Boolean).join(' • '))))))) : h('div', { class: 'muted' }, 'لا توجد أسعار.'),
      d.total > d.rows.length ? h('small', { class: 'muted' }, `معروض آخر ${d.rows.length} سعر من ${fmtNum(d.total)}. استخدم البحث أو التصدير.`) : null));
}
// ---------- عروض الأسعار للعملاء (المبيعات): خطوط كتير في عرض واحد، والسعر بيتقترح من سجل أسعار السوق ----------
const SQ_BADGE = { 'مسودة': ['var(--warn-bg,#FFE699)', 'var(--warn-fg,#8A5A00)'], 'مرسل': ['var(--info-bg,#BDD7EE)', 'var(--info-fg,#1E5A9A)'], 'مقبول': ['var(--good-bg,#C6EFCE)', 'var(--good,#16794A)'], 'مرفوض': ['var(--bad-bg,#F8CBAD)', 'var(--bad,#B3261E)'] };
const sqBadge = (s) => h('span', { class: 'badge', style: `background:${(SQ_BADGE[s] || [])[0] || '#eee'};color:${(SQ_BADGE[s] || [])[1] || 'inherit'}` }, s);
// خطوات البيع ورا بعض في مكان واحد: عرض السعر ← الطلب ← أمر الشغل ← النقلة ← الحسابات والفواتير (كل مستخدم بيشوف الخطوات المسموحة له بس)
function salesFlow(active) {
  const u = S.meta.user, E = S.meta.entities;
  const steps = [['squotes', 'عروض الأسعار', !!u.sales_quotes], ['offers', 'الطلبات', !!E.offers], ['workorders', 'أوامر الشغل', !!(E.offers && E.operations)], ['operations', 'النقلات', !!E.operations], ['ledger', 'الحسابات والفواتير', !!E.ledger]].filter(x => x[2]);
  if (steps.length < 2) return null;
  return h('nav', { class: 'sflow', 'aria-label': 'خطوات البيع' }, steps.map(([k, l], i) => [i ? h('span', { class: 'sf-ar' }, '←') : null, h('a', { href: '#/' + k, class: 'sf' + (k === active ? ' on' : '') }, h('b', {}, i + 1), l)]));
}
const canSQ = () => !!(S.meta.user.sales_quotes && S.meta.user.sales_quotes.write);
// زرار (عرض سعر) في الـCRM: بيفتح شاشة عروض الأسعار الجديدة والعميل أو الفرصة مختارين
const sqNew = ({ client, lead } = {}) => { const p = new URLSearchParams(); if (client) p.set('client', client); else if (lead) p.set('lead', lead); location.hash = '#/squotes/new' + (p.toString() ? '?' + p : ''); };
const sqOpen = (code) => window.open('/snt/quote.html?c=' + encodeURIComponent(code), '_blank', 'noopener');
async function pageSalesQuotes(main, code) {
  if (code) return pageSalesQuote(main, code);
  const d = await api('sales-quotes'); const ui = S.ui.sq || (S.ui.sq = { st: '', q: '' });
  const rows = d.rows.filter(r => (!ui.st || r.status === ui.st) && (!ui.q || [r.client_name, r.no, r.code, ...r.routes].some(v => String(v || '').includes(ui.q))));
  const n = (st) => d.rows.filter(r => r.status === st).length;
  const chip = (k, l) => h('button', { class: 'chip' + (ui.st === k ? ' on' : ''), onclick: () => { ui.st = k; route(); } }, l);
  const srch = h('input', { type: 'search', placeholder: 'بحث باسم العميل أو رقم العرض أو الخط…', value: ui.q, onchange: (e) => { ui.q = e.target.value.trim(); route(); } });
  navMark('offers');
  main.replaceChildren(salesFlow('squotes'), h('div', { class: 'head' }, h('h2', {}, 'عروض الأسعار للعملاء'), h('span', { class: 'sp' }), d.can_write ? h('a', { class: 'btn', href: '#/squotes/new' }, '+ عرض سعر جديد') : null),
    h('p', { class: 'muted', style: 'margin-top:-4px' }, 'يُقترح سعر كل خط تلقائياً من سجل أسعار السوق (أحدث سعر على نفس الخط ونوع السيارة). عند إصدار العرض تُسجَّل أسعاره كأحدث الأسعار للعروض القادمة.'),
    h('div', { class: 'cards' }, [['مسودة', 'مسودات'], ['مرسل', 'مُرسلة للعميل'], ['مقبول', 'مقبولة'], ['مرفوض', 'مرفوضة']].map(([k, l]) => h('div', { class: 'card' }, h('div', { class: 'n' }, fmtNum(n(k))), h('div', { class: 'l' }, l)))),
    h('div', { class: 'bar' }, h('div', { class: 'chips' }, chip('', 'الكل'), ['مسودة', 'مرسل', 'مقبول', 'مرفوض'].map(k => chip(k, k))), srch),
    h('div', { class: 'panel' }, rows.length ? h('div', { class: 'tblin', style: 'max-height:none' }, h('table', { class: 'mini' }, h('thead', {}, h('tr', {}, ['رقم العرض', 'العميل', 'التاريخ', 'الخطوط', 'الأسعار', 'الحالة', 'أعدّه', ''].map(x => h('th', {}, x)))),
      h('tbody', {}, rows.map(r => h('tr', { onclick: () => { location.hash = '#/squotes/' + encodeURIComponent(r.code); } },
        h('td', {}, h('b', { dir: 'ltr' }, r.no || r.code)), h('td', {}, r.client_name), h('td', {}, fmtDate(r.date)), h('td', { style: 'white-space:normal;min-width:240px' }, h('b', {}, r.lines), ' ', h('small', { class: 'muted' }, r.routes.join(' • ') + (r.lines > 3 ? '…' : ''))),
        h('td', { class: 'num' }, r.min == null ? '—' : r.min === r.max ? fmtNum(r.min) : `${fmtNum(r.min)} – ${fmtNum(r.max)}`), h('td', {}, sqBadge(r.status)), h('td', {}, r.created_name || ''),
        h('td', {}, r.status !== 'مسودة' ? h('button', { class: 'btn ghost sm', onclick: (e) => { e.stopPropagation(); sqOpen(r.code); } }, 'عرض PDF') : null)))))) : h('div', { class: 'muted' }, d.rows.length ? 'لا توجد عروض مطابقة.' : 'لا توجد عروض أسعار بعد.')));
}
async function pageSalesQuote(main, code) {
  const isNew = /^new(\?|$)/.test(code); const pre = isNew ? new URLSearchParams(code.split('?')[1] || '') : null;
  const [m, q0, parties, leadsAll] = await Promise.all([api('sales-quotes/meta'), isNew ? null : api('sales-quotes/' + encodeURIComponent(code)), load('parties').catch(() => []), S.meta.entities.leads ? load('leads').catch(() => []) : []]);
  const clients = (parties || []).filter(p => String(p.type || '').startsWith('عميل')); const leads = (leadsAll || []).filter(l => !l.client);   // الفرصة اللي اتحوّلت لعميل بتظهر كعميل
  const tSub = (t, v) => t.replace('{validity}', `${v} يومًا`);
  const q = q0 || { brand: 'SNT', status: 'مسودة', client: null, lead: null, info: { basis: 'للنقلة' }, client_name: '', client_en: '', attn: '', date: todayISO(), validity: 15, cover1: 'خدمات النقل', cover2: 'الثقيل لمنتجاتكم', lead_text: '', letter: m.letter, note: 'جميع الأسعار بالجنيه المصري للنقلة الواحدة.', subtitle: '', terms: m.def_terms.map(i => tSub(m.terms[i], 15)), lines: [{ from: '', to: '', truck: '', price: null }], can_edit: m.can_write };
  if (isNew && pre) { const c = pre.get('client') && clients.find(x => x.code === pre.get('client')), l = pre.get('lead') && leads.find(x => x.code === pre.get('lead')); if (c) { q.client = c.code; q.client_name = c.name; } else if (l) { q.lead = l.code; q.client_name = l.name; } }
  q.info = Object.assign({ basis: 'للنقلة' }, q.info || {});
  const ro = !q.can_edit || q.status !== 'مسودة'; let dirty = false;
  const lines = q.lines.map(l => Object.assign({ hist: null, open: false }, l));
  // كل خط (من ← إلى) سطر واحد، وجواه خانة لكل نوع عربية بسعرها. الخطوط المتتالية بنفس من وإلى بتتجمع في نفس السطر
  let GID = 0; lines.forEach((l, i) => { const p = lines[i - 1]; l.gid = p && l.from && p.from === l.from && p.to === l.to ? p.gid : ++GID; });
  const places = [...m.places], trucks = [...m.trucks];
  // ---- العميل والعرض ----
  const inp = (k, o = {}) => { const el = h(o.ta ? 'textarea' : 'input', Object.assign({ value: q[k] ?? '', disabled: ro, oninput: () => { q[k] = el.value; dirty = true; } }, o.ta ? { rows: o.rows || 3 } : { type: o.type || 'text' }, o.attrs || {})); return el; };
  const dl = h('datalist', { id: 'sq-clients' }, clients.map(c => h('option', { value: c.name }, 'عميل')), leads.map(l => h('option', { value: l.name }, 'عميل محتمل')));
  const cIn = inp('client_name', { attrs: { list: 'sq-clients', placeholder: 'اختر عميلاً مسجلاً أو اكتب اسماً جديداً' } });
  const cNote = h('small', { class: 'muted' });
  const syncClient = () => { const v = cIn.value.trim(); const hit = clients.find(c => c.name === v), hl = !hit && leads.find(l => l.name === v);
    if (!ro) { q.client = hit ? hit.code : null; q.lead = hl ? hl.code : null; }
    const c = q.client, l = q.lead; cNote.textContent = tr(c ? `مرتبط بالعميل ${c}` : l ? `مرتبط بالعميل المحتمل ${l}` : v ? 'غير مسجّل في النظام (سيظهر الاسم فقط)' : ''); };
  cIn.addEventListener('input', syncClient); syncClient();
  const fld = (l, el, hint) => h('div', { class: 'field' }, h('label', {}, l), el, hint || null);
  const val = inp('validity', { type: 'number', attrs: { min: 1, max: 180 } });
  // تفاصيل الشحنة والعطلة (اختيارية): الحاجات اللي كانت في نموذج الطلب القديم ومش موجودة في الخطوط
  const iIn = (k, o = {}) => { const el = h(o.ta ? 'textarea' : 'input', Object.assign({ value: q.info[k] ?? '', disabled: ro, oninput: () => { q.info[k] = el.value; dirty = true; } }, o.ta ? { rows: 2 } : { type: 'text', inputmode: o.num ? 'decimal' : null }, o.attrs || {})); return el; };
  const basisSel = h('select', { disabled: ro, onchange: async (e) => { q.info.basis = e.target.value; dirty = true; await Promise.all(lines.map(refresh)); drawLines(); } }, (m.bases || ['للنقلة', 'للطن']).map(b => h('option', { value: b, selected: q.info.basis === b }, b === 'للطن' ? 'للطن' : 'للنقلة (للسيارة)')));
  const chanSel = h('select', { disabled: ro, onchange: (e) => { q.info.channel = e.target.value || null; dirty = true; } }, h('option', { value: '' }, '—'), (m.channels || []).map(c => h('option', { value: c, selected: q.info.channel === c }, c)));
  const hasInfo = ['cargo', 'tons', 'det_load', 'det_unload', 'det_rate', 'channel', 'notes'].some(k => q.info[k] != null && q.info[k] !== '') || q.info.basis === 'للطن';
  const brandBox = h('div', { class: 'chips' }); const drawBrand = () => brandBox.replaceChildren(Object.entries(m.brands).map(([k, b]) => h('button', { type: 'button', class: 'chip' + (q.brand === k ? ' on' : ''), disabled: ro, onclick: () => { q.brand = k; dirty = true; drawBrand(); } }, b.label || k))); drawBrand();
  // ---- الخطوط ----
  const box = h('div', { class: 'sq-lines' });
  const sel = (arr, v, kind, onPick) => { const s = h('select', { disabled: ro }, h('option', { value: '' }, kind === 'truck' ? '— نوع السيارة —' : '— اختر —'), arr.map(x => h('option', { value: x, selected: x === v }, x)), ro ? null : h('option', { value: '__new' }, kind === 'truck' ? '+ نوع سيارة جديد…' : '+ مكان جديد…'));
    if (v && !arr.includes(v)) s.prepend(h('option', { value: v, selected: true }, v));
    s.addEventListener('change', async () => { if (s.value !== '__new') return onPick(s.value); const name = await askText(kind === 'truck' ? 'اسم نوع السيارة الجديد' : 'اسم المكان الجديد (المدينة أو المنطقة)', '', { required: true, ok: 'إضافة' }); if (!name || !name.trim()) { s.value = v || ''; return; }
      try { const r = await api('sales-quotes/places', { method: 'POST', body: { name: name.trim(), kind: kind === 'truck' ? 'truck' : 'place' } }); const list = kind === 'truck' ? trucks : places; if (!list.includes(r.name)) list.push(r.name); if (r.existed) toast(`«${r.name}» موجود بالفعل في القائمة`); onPick(r.name); } catch (e) { fail(e); s.value = v || ''; } });
    return s; };
  const fetchHist = async (l) => { l.hist = null; if (!l.from || !l.to) return; try { l.hist = await api(`sales-quotes/lookup?from=${encodeURIComponent(l.from)}&to=${encodeURIComponent(l.to)}&truck=${encodeURIComponent(l.truck || '')}&currency=${encodeURIComponent(l.currency || '')}&basis=${encodeURIComponent(q.info.basis || '')}`); } catch { l.hist = null; } };
  const suggest = (l) => { const hs = l.hist; if (!hs) return null; if (hs.same.length) return { price: hs.same[0].price, src: 'log' }; if (hs.calc) return { price: hs.calc.price, src: 'calc' }; return null; };
  const refresh = async (l) => { await fetchHist(l); const sg = suggest(l); if (l.src !== 'manual' || !(l.price > 0)) { l.price = sg ? sg.price : null; l.src = sg ? sg.src : null; } l.sug = sg ? sg.price : null; };
  const pick = async (l, k, v) => { l[k] = v; dirty = true; await refresh(l); drawLines(); };
  const pickRoute = async (g, k, v) => { dirty = true; await Promise.all(g.map(l => { l[k] = v; return refresh(l); })); drawLines(); };   // من/إلى بيتغيروا لكل عربيات الخط
  const money = (v) => fmtNum(v);
  function hint(l) {
    const cs = curSfx(l.currency);
    const hs = l.hist; const sg = suggest(l); const out = [];
    if (!ro && l.src === 'manual' && l.sug && +l.price !== l.sug) out.push(h('div', { class: 'sq-h ed' }, '✎ تم تعديل السعر المقترح ', h('b', {}, money(l.sug) + cs), '. سيُسجَّل السعر الجديد كأحدث سعر عند إصدار العرض. ', h('a', { href: '#', onclick: (e) => { e.preventDefault(); l.price = l.sug; l.src = sg ? sg.src : 'log'; drawLines(); } }, 'استرجاع المقترح')));
    if (hs && hs.same.length) { const x = hs.same[0]; out.push(h('div', { class: 'sq-h' }, h('span', { class: 'ok' }, x.final ? '✓ آخر سعر (مقبول)' : '● آخر سعر'), ' ', h('b', {}, money(x.price) + cs), h('br'), h('small', {}, `${x.party_name || '—'} • ${fmtDate(x.at)}`))); }
    else if (hs && hs.other.length) out.push(h('div', { class: 'sq-h' }, h('span', { class: 'calc' }, '● لا يوجد سعر لهذه السيارة بهذه العملة على الخط'), `، ويوجد ${hs.other.length} سعر لسيارات أو عملات أخرى.`));
    else if (hs && hs.calc) out.push(h('div', { class: 'sq-h calc' }, `● خط جديد بدون أسعار سابقة. ${money(hs.calc.price)} سعر استرشادي من حاسبة التسعير (${money(hs.calc.km)} كم).`));
    else if (hs) out.push(h('div', { class: 'sq-h muted' }, 'خط جديد بدون أسعار سابقة.'));
    if (hs && (hs.same.length + hs.other.length) > 0) out.push(h('a', { href: '#', class: 'sq-more', onclick: (e) => { e.preventDefault(); l.open = !l.open; drawLines(); } }, l.open ? 'إخفاء الأسعار' : `سجل أسعار الخط (${hs.same.length + hs.other.length})`));
    if (hs && hs.supplier) out.push(h('div', { class: 'sq-h cost' }, 'آخر تكلفة مورد: ', h('b', {}, money(hs.supplier.price) + cs), l.price > 0 ? ` · هامش ${Math.round((1 - hs.supplier.price / l.price) * 100)}%` : '', h('small', { class: 'muted' }, ' (للإدارة والحسابات فقط)')));
    return out;
  }
  function histTable(l) {
    const all = [...l.hist.same, ...l.hist.other];
    return h('div', { class: 'sq-hist' }, h('table', { class: 'mini' }, h('thead', {}, h('tr', {}, ['التاريخ', 'العميل', 'نوع السيارة', 'السعر', 'المرجع', ''].map(x => h('th', {}, x)))),
      h('tbody', {}, all.map(x => h('tr', { style: 'cursor:default' }, h('td', {}, fmtDate(x.at)), h('td', {}, x.party_name || '—'), h('td', {}, x.truck || 'غير محدد'), h('td', { class: 'num' }, h('b', {}, money(x.price)), h('small', { class: 'muted' }, curSfx(x.currency))), h('td', { dir: 'ltr' }, x.ref || ''), h('td', {}, x.final ? h('span', { class: 'badge', style: 'background:var(--good-bg,#C6EFCE);color:var(--good,#16794A)' }, '✓ مقبول') : '',
        ro ? null : h('button', { class: 'btn ghost sm', style: 'margin-inline-start:6px', onclick: () => { l.price = x.price; l.src = 'manual'; if (!l.truck && x.truck) l.truck = x.truck; l.currency = x.currency && x.currency !== BASE_CUR ? x.currency : null; drawLines(); } }, 'استخدام')))))));
  }
  // العرض اللي اتقبل: كل عربية على خط بتتحوّل لطلب في (الطلبات والعروض) بالعميل والخط والسعر، وبعدها تكمّل للتشغيل والفواتير
  const toOrder = (l) => { const I = q.info || {}; const p = { from_place: l.from, to_place: l.to, notes: `من عرض السعر ${q.no || q.code}` + (l.truck ? ` • نوع العربية: ${l.truck}` : '') + (l.note ? ` • ${l.note}` : '') };
    if (I.basis === 'للطن') { p.calc = 'بالوزن (طن)'; p.unit_price = l.price; } else p.price = l.price;
    if (I.cargo) p.cargo = I.cargo; if (I.tons && /^\d+(\.\d+)?$/.test(String(I.tons))) p.tons = I.tons; if (I.det_load != null) p.det_free_load = I.det_load; if (I.det_unload != null) p.det_free_unload = I.det_unload; if (I.det_rate != null) p.det_rate = I.det_rate;
    if (q.client) p.client = q.client; else if (q.lead) p.lead = q.lead; if (l.currency && l.currency !== BASE_CUR) p.currency = l.currency; location.hash = '#/offers/new?' + new URLSearchParams(p).toString(); };
  function drawLines() {
    const groups = []; const by = new Map(); for (const l of lines) { if (!by.has(l.gid)) { by.set(l.gid, []); groups.push(by.get(l.gid)); } by.get(l.gid).push(l); }
    const cell = (l, g) => {
      const pr = h('input', { inputmode: 'numeric', disabled: ro, value: l.price > 0 ? money(l.price) : '', class: l.src === 'manual' && l.sug && +l.price !== l.sug ? 'edited' : '', placeholder: 'السعر' });
      pr.addEventListener('input', () => { const v = +pr.value.replace(/[^\d.]/g, ''); l.price = v > 0 ? v : null; l.src = l.sug && v === l.sug ? suggest(l)?.src || 'log' : 'manual'; dirty = true; pr.classList.toggle('edited', l.src === 'manual' && !!l.sug && v !== l.sug); });
      pr.addEventListener('change', () => drawLines());
      return h('div', { class: 'sq-cell' }, h('div', { class: 'sq-ch' }, sel(trucks, l.truck, 'truck', (v) => pick(l, 'truck', v)), ro || g.length < 2 ? null : h('button', { class: 'sq-x', title: 'حذف هذه السيارة من الخط', onclick: () => { lines.splice(lines.indexOf(l), 1); dirty = true; drawLines(); } }, '×')),
        q.status === 'مقبول' && l.price > 0 && S.meta.entities.offers && S.meta.entities.offers.can && S.meta.entities.offers.can.create ? h('button', { class: 'btn sm sq-conv', type: 'button', title: 'فتح طلب جديد بهذا الخط والسعر', onclick: () => toOrder(l) }, 'تحويل إلى طلب ←') : null,
        h('div', { class: 'sq-pr' }, pr, h('select', { class: 'sq-cur', disabled: ro, title: 'العملة', onchange: (e) => pick(l, 'currency', e.target.value === BASE_CUR ? null : e.target.value) }, (m.currencies || [BASE_CUR]).map(c => h('option', { value: c, selected: curOf(l.currency) === c }, c)))), hint(l));
    };
    box.replaceChildren(h('div', { class: 'sq-lh' }, h('span', {}), h('span', {}, 'من'), h('span', {}, 'إلى'), h('span', {}, 'أنواع السيارات وأسعارها (زر + يضيف نوعاً آخر على نفس الخط)'), h('span', {})),
      groups.map((g, gi) => { const f = g[0];
        const nt = h('input', { class: 'sq-note', disabled: ro, value: f.note || '', placeholder: ro ? '' : 'ملاحظة على الخط (اختيارية، تظهر بعلامة * أسفل الجدول)', oninput: (e) => { g.forEach(l => { l.note = e.target.value; }); dirty = true; } });
        const add = ro ? null : h('button', { class: 'sq-add', type: 'button', title: 'إضافة نوع سيارة آخر على نفس الخط', onclick: async () => { const nl = { gid: f.gid, from: f.from, to: f.to, truck: '', currency: g[g.length - 1].currency || null, price: null, note: f.note || null }; lines.splice(lines.indexOf(g[g.length - 1]) + 1, 0, nl); dirty = true; await refresh(nl); drawLines(); } }, '+');
        return h('div', { class: 'sq-line' }, h('span', { class: 'sq-n' }, gi + 1),
          sel(places, f.from, 'place', (v) => pickRoute(g, 'from', v)), sel(places, f.to, 'place', (v) => pickRoute(g, 'to', v)),
          h('div', { class: 'sq-cells' }, g.map(l => cell(l, g)), add),
          ro ? h('span') : h('button', { class: 'sq-x', title: 'حذف الخط بالكامل', onclick: () => { g.forEach(l => lines.splice(lines.indexOf(l), 1)); dirty = true; drawLines(); } }, '×'),
          (f.note || !ro) ? h('div', { class: 'sq-notew' }, nt) : null,
          g.filter(l => l.open && l.hist).map(l => histTable(l)));
      }),
      ro ? null : h('div', { class: 'bar', style: 'margin-top:10px' }, h('button', { class: 'btn ghost', onclick: () => { const p = lines[lines.length - 1] || {}; lines.push({ gid: ++GID, from: p.from || '', to: '', truck: p.truck || '', currency: p.currency || null, price: null }); drawLines(); } }, '+ إضافة خط'), h('small', { class: 'muted' }, 'يأخذ الخط الجديد مكان التحميل ونوع السيارة من الخط السابق.')));
  }
  // ---- الغلاف والخطاب والشروط ----
  // الشروط: قايمة بتتعدّل في العرض ده بس (تعديل، مسح، ترتيب، شرط جديد، أو شرط جاهز من القايمة)
  const terms = [...q.terms]; const termsBox = h('div', { class: 'sq-terms' });
  const drawTerms = () => termsBox.replaceChildren(terms.map((t, i) => h('div', { class: 'sq-term' }, h('span', { class: 'sq-n' }, i + 1),
      h('textarea', { rows: 2, disabled: ro, oninput: (e) => { terms[i] = e.target.value; dirty = true; } }, t),
      ro ? null : h('div', { class: 'sq-tbtn' }, h('button', { class: 'sq-x', title: 'تحريك لأعلى', disabled: i === 0, onclick: () => { [terms[i - 1], terms[i]] = [terms[i], terms[i - 1]]; dirty = true; drawTerms(); } }, '↑'), h('button', { class: 'sq-x', title: 'تحريك لأسفل', disabled: i === terms.length - 1, onclick: () => { [terms[i + 1], terms[i]] = [terms[i], terms[i + 1]]; dirty = true; drawTerms(); } }, '↓'), h('button', { class: 'sq-x', title: 'حذف الشرط', onclick: () => { terms.splice(i, 1); dirty = true; drawTerms(); } }, '×')))),
    ro ? null : h('div', { class: 'bar', style: 'margin-top:8px' }, h('button', { class: 'btn ghost', onclick: () => { terms.push(''); drawTerms(); const tas = termsBox.querySelectorAll('textarea'); tas[tas.length - 1].focus(); } }, '+ شرط جديد'),
      h('select', { style: 'max-width:360px', onchange: (e) => { const k = e.target.value; if (k !== '') { terms.push(tSub(m.terms[+k], +val.value || 15)); dirty = true; drawTerms(); } } }, h('option', { value: '' }, '+ إضافة شرط جاهز…'), m.terms.map((t, k) => h('option', { value: String(k) }, t.replace(/\*\*/g, '').replace('{validity}', 'المدة')))),
      h('small', { class: 'muted' }, 'لكتابة نص بخط عريض ضعه بين نجمتين مزدوجتين: **نص**')));
  drawTerms();
  const collect = () => Object.assign({}, q, { info: q.info, validity: +val.value, lines: lines.map(l => ({ from: l.from, to: l.to, truck: l.truck || null, currency: l.currency || null, price: l.price, note: l.note || null, sug: l.sug || null, src: l.src || null })),
    terms: terms.map(x => String(x || '').trim()).filter(Boolean) });
  const save = async () => { syncClient(); const b = collect(); if (isNew) { const r = await api('sales-quotes', { method: 'POST', body: b }); dirty = false; return r.code; } await api('sales-quotes/' + encodeURIComponent(code), { method: 'POST', body: b }); dirty = false; return code; };
  const err = h('div', { class: 'err' });
  const acts = [];
  if (!ro) {
    acts.push(h('button', { class: 'btn', onclick: async () => { try { err.textContent = ''; const c = await save(); toast('تم حفظ المسودة'); if (isNew) location.hash = '#/squotes/' + c; } catch (e) { err.textContent = tr(e.message); } } }, 'حفظ كمسودة'));
    acts.push(h('button', { class: 'btn ghost', onclick: async () => { try { err.textContent = ''; const c = await save(); sqOpen(c); if (isNew) location.hash = '#/squotes/' + c; } catch (e) { err.textContent = tr(e.message); } } }, 'معاينة العرض'));
    acts.push(h('button', { class: 'btn gold', onclick: async () => { try { err.textContent = ''; const c = await save(); if (!await askConfirm('سيُصدر العرض برقم رسمي وتُسجَّل أسعاره في سجل أسعار السوق كأحدث الأسعار، ولا يمكن تعديله بعد الإصدار (يمكن إنشاء نسخة منه). هل تريد المتابعة؟', 'إصدار العرض')) { if (isNew) location.hash = '#/squotes/' + c; return; }
      const r = await api(`sales-quotes/${encodeURIComponent(c)}/issue`, { method: 'POST', body: {} }); toast(`تم إصدار العرض ${r.no}`); sqOpen(c); if (location.hash === '#/squotes/' + c) route(); else location.hash = '#/squotes/' + c; } catch (e) { err.textContent = tr(e.message); } } }, 'إصدار العرض PDF'));
    if (!isNew) acts.push(h('button', { class: 'btn ghost danger-t', onclick: async () => { if (!await askConfirm('هل تريد حذف هذه المسودة؟', 'حذف', true)) return; try { await api(`sales-quotes/${encodeURIComponent(code)}/delete`, { method: 'POST', body: {} }); toast('تم حذف المسودة'); location.hash = '#/squotes'; } catch (e) { fail(e); } } }, 'حذف المسودة'));
  } else if (!isNew) {
    acts.push(h('button', { class: 'btn gold', onclick: () => sqOpen(code) }, 'عرض PDF'));
    if (q.can_edit && !q.client) acts.push(h('button', { class: 'btn ghost', onclick: async () => { const v = await dialog((fin) => { const i = h('input', { list: 'sq-clients', placeholder: 'اسم العميل أو العميل المحتمل', value: q.client_name || '' }); return h('div', { class: 'modal dlg-box', role: 'dialog', 'aria-modal': 'true' }, h('label', { class: 'dlg-msg' }, 'ربط العرض بعميل أو عميل محتمل في الـCRM (الأسعار والملف لا يتغيران)'), i, h('div', { class: 'actions' }, h('button', { class: 'btn dlg-ok', onclick: () => fin(i.value.trim()) }, 'ربط'), h('button', { class: 'btn ghost', onclick: () => fin(null) }, 'رجوع'))); });
      if (!v) return; const c = clients.find(x => x.name === v), l = !c && leads.find(x => x.name === v); if (!c && !l) return toast('الاسم غير موجود في العملاء أو العملاء المحتملين', true);
      try { await api(`sales-quotes/${encodeURIComponent(code)}/link`, { method: 'POST', body: c ? { client: c.code } : { lead: l.code } }); toast('تم ربط العرض'); route(); } catch (e) { fail(e); } } }, q.lead ? 'ربط بعميل' : 'ربط بالـCRM'));
    if (q.can_edit && q.status !== 'مقبول') acts.push(h('button', { class: 'btn', onclick: async () => { if (!await askConfirm('تأكيد موافقة العميل على العرض؟ ستُعلَّم أسعاره كأسعار مقبولة ✓ في سجل الأسعار.', 'تأكيد الموافقة')) return; try { await api(`sales-quotes/${encodeURIComponent(code)}/decide`, { method: 'POST', body: { status: 'مقبول' } }); toast('تم تسجيل موافقة العميل'); route(); } catch (e) { fail(e); } } }, 'تسجيل موافقة العميل'));
    if (q.can_edit && q.status === 'مرسل') acts.push(h('button', { class: 'btn ghost', onclick: async () => { const why = await askText('سبب رفض العميل', '', { required: true, ok: 'تسجيل الرفض' }); if (why == null) return; try { await api(`sales-quotes/${encodeURIComponent(code)}/decide`, { method: 'POST', body: { status: 'مرفوض', reason: why } }); toast('تم تسجيل رفض العميل'); route(); } catch (e) { fail(e); } } }, 'تسجيل رفض العميل'));
    if (m.can_write) acts.push(h('button', { class: 'btn ghost', onclick: async () => { try { const r = await api(`sales-quotes/${encodeURIComponent(code)}/copy`, { method: 'POST', body: {} }); toast('تم إنشاء نسخة جديدة، وستُملأ الأسعار بأحدث الأسعار'); location.hash = '#/squotes/' + r.code; } catch (e) { fail(e); } } }, 'نسخ العرض'));
  }
  const title = isNew ? 'عرض سعر جديد' : (q.no || q.code);
  navMark('offers');
  main.replaceChildren(salesFlow('squotes'), h('div', { class: 'head' }, h('a', { class: 'btn ghost sm', href: '#/squotes' }, '→ ', 'جميع العروض'), h('h2', { dir: q.no ? 'ltr' : null }, title), sqBadge(q.status), h('span', { class: 'sp' }), q.created_name ? h('small', { class: 'muted' }, `أعدّه ${q.created_name}`, q.issued_at ? ` • صدر ${fmtDate(q.issued_at)}` : '', q.reason ? ` • سبب الرفض: ${q.reason}` : '') : null),
    dl,
    h('section', { class: 'panel' }, h('h4', {}, '1. العميل والعرض'), h('div', { class: 'grid' }, fld('العميل *', cIn, cNote), fld('عناية (اختياري)', inp('attn', { attrs: { placeholder: 'الأستاذ / … – مدير …' } })),
      fld('يصدر باسم', brandBox, h('small', { class: 'muted' }, 'التصميم والألوان والشعار وترقيم العرض حسب العلامة التجارية')),
      fld('تاريخ العرض', inp('date', { type: 'date' })), fld('صلاحية العرض (أيام)', val)),
      h('details', { class: 'sq-more-d', open: hasInfo || null }, h('summary', {}, 'تفاصيل الشحنة والعطلة (اختياري)'),
        h('div', { class: 'grid' }, fld('نوع البضاعة', iIn('cargo', { attrs: { placeholder: 'مثلاً: حديد، أسمدة، بالتات' } })), fld('الحمولة للنقلة (طن)', iIn('tons', { attrs: { placeholder: 'مثلاً: 30 أو 30–40' } })), fld('السعر محسوب', basisSel),
          fld('أيام السماح في التحميل', iIn('det_load', { num: true })), fld('أيام السماح في التعتيق', iIn('det_unload', { num: true })), fld('سعر يوم العطلة', iIn('det_rate', { num: true }), h('small', { class: 'muted' }, 'تظهر كشرط في العرض')),
          fld('وسيلة الإرسال', chanSel)), fld('ملاحظات داخلية (لا تظهر للعميل)', iIn('notes', { ta: true })))),
    h('section', { class: 'panel' }, h('h4', {}, '2. الخطوط والأسعار'), box, h('div', { class: 'sq-legend' }, h('span', {}, h('i', { style: 'background:var(--good,#16794A)' }), 'آخر سعر من السجل'), h('span', {}, h('i', { style: 'background:var(--info-fg,#1E5A9A)' }), 'خط جديد: سعر من حاسبة التسعير'), h('span', {}, h('i', { style: 'background:var(--gold,#C6952D)' }), 'سعر معدّل يدوياً'))),
    h('details', { class: 'panel' }, h('summary', {}, h('b', {}, '3. نصوص الطباعة'), h('small', { class: 'muted' }, ' — الغلاف والخطاب واسم العميل بالإنجليزي')),
      h('div', { class: 'grid', style: 'margin-top:10px' }, fld('اسم العميل بالإنجليزي', inp('client_en'), h('small', { class: 'muted' }, 'يظهر في خانة توقيع العميل')), fld('عنوان الغلاف (السطر الأبيض)', inp('cover1')), fld('عنوان الغلاف (السطر الدهبي)', inp('cover2')), fld('سطر فوق الجدول (اختياري)', inp('subtitle', { attrs: { placeholder: 'مثلاً: التحميل من المنطقة الصناعية الثالثة – العاشر من رمضان' } })), fld('ملاحظة تحت الجدول', inp('note'))),
      fld('وصف الغلاف', inp('lead_text', { ta: true, rows: 2 })), fld('نص الخطاب (بعد «يسعدنا في الشبكة العنكبوتية للنقل الثقيل (SNT)»)', inp('letter', { ta: true, rows: 3 }))),
    h('section', { class: 'panel' }, h('h4', {}, '4. الشروط والأحكام'), h('p', { class: 'muted', style: 'margin:-6px 0 10px;font-size:13px' }, 'هذه الشروط خاصة بهذا العرض ويمكن تعديلها بالكامل.'), termsBox),
    err, h('div', { class: 'actions sq-acts' }, acts));
  drawLines();
  await Promise.all(lines.map(async (l) => { await fetchHist(l); const sg = suggest(l); l.sug = sg ? sg.price : null; if (!ro && !(l.price > 0) && sg) { l.price = sg.price; l.src = sg.src; } else if (!l.src) l.src = l.sug && +l.price === l.sug ? (sg && sg.src) : (l.price > 0 && l.sug ? 'manual' : null); }));
  drawLines();
}
// ---------- المستندات المطبوعة: بوليصة النقل والاتفاقية ----------
function printSheet(title, sheet) {
  const go = () => { const old = document.getElementById('printdoc'); if (old) old.remove(); const root = h('div', { id: 'printdoc' }, sheet.cloneNode(true)); const pg = h('style', { id: 'printdoc-page' }, '@page{size:A4 portrait;margin:12mm}'); document.head.append(pg); document.body.append(root); document.body.classList.add('printing-doc');   // المستند بالطول حتى لو كشف الحساب بيتطبع بالعرض
    const done = () => { document.body.classList.remove('printing-doc'); root.remove(); pg.remove(); window.removeEventListener('afterprint', done); }; window.addEventListener('afterprint', done); window.print(); };
  modal(title, h('div', { class: 'doc-prev' }, sheet), [h('button', { class: 'btn', onclick: go }, 'طباعة / حفظ PDF')], 900);
}
function docHead(title, no, date) {
  const s = S.meta.settings; const lines = [s.company_address, s.company_phone ? 'ت: ' + s.company_phone : '', s.company_tax_id ? 'رقم التسجيل الضريبي: ' + s.company_tax_id : '', s.company_cr ? 'سجل تجاري: ' + s.company_cr : ''].filter(Boolean);
  return h('div', { class: 'doc-h' }, h('div', { class: 'doc-co' }, h('b', {}, s.company_name), s.brand_name && s.brand_name !== s.company_name ? h('span', {}, s.brand_name) : null, lines.map(x => h('small', {}, x))), h('div', { class: 'doc-t' }, h('h2', {}, title), h('div', {}, 'رقم: ', h('b', { dir: 'ltr' }, no)), h('div', {}, 'التاريخ: ', fmtDate(date) || '—')));
}
const docRow = (pairs) => h('table', { class: 'doc-tb' }, h('tbody', {}, h('tr', {}, pairs.map(([l]) => h('th', {}, l))), h('tr', {}, pairs.map(([, v]) => h('td', {}, v == null || v === '' ? ' ' : v)))));
const docSign = (names) => h('div', { class: 'doc-sign' }, names.map(([t, sub]) => h('div', {}, h('b', {}, t), sub ? h('small', {}, sub) : null, h('span', {}, 'الاسم:'), h('span', {}, 'التوقيع / الختم:'), h('span', {}, 'التاريخ والوقت:'))));
const docTerms = (text) => { const ls = String(text || '').split('\n').map(x => x.trim()).filter(Boolean); return ls.length ? h('div', { class: 'doc-terms' }, h('b', {}, 'الشروط'), h('ol', {}, ls.map(x => h('li', {}, x)))) : null; };
async function waybillDoc(o) {
  const [drivers, trucks] = await Promise.all([load('drivers').catch(() => []), load('trucks').catch(() => [])]); const d = drivers.find(x => x.code === o.driver) || {}, t = trucks.find(x => x.code === o.truck) || {}; const s = S.meta.settings;
  printSheet(`بوليصة النقل — ${o.code}`, h('div', { class: 'doc' }, docHead('بوليصة نقل بري', o.code, o.start_date),
    docRow([['الناقل', s.company_name], ['الشاحن (العميل)', o.client_name], ['المرسل إليه', '']]),
    docRow([['من (مكان التحميل)', o.from_place], ['إلى (مكان التسليم)', o.to_place], ['تاريخ التحميل', fmtDate(o.start_date)], ['إذن الشركة', o.company_permit], ['إذن المقاول', o.contractor_permit]]),
    docRow([['الصنف', o.cargo], ['الوزن / العدد عند التحميل', o.tons != null ? fmtNum(o.tons, 0) : ''], ['عدد الطرود / وصف التعبئة', ''], ['ملاحظات على البضاعة', '']]),
    docRow([['لوحة الرأس', o.plate], ['لوحة المقطورة', o.trailer || t.trailer_plate], ['نوع الشاحنة', t.type], ['السائق', o.driver_name], ['رقم الرخصة', d.license_no], ['موبايل السائق', d.phone]]),
    h('div', { class: 'doc-box' }, h('b', {}, 'بيانات الاستلام (تُملأ عند التسليم)'), docRow([['الكمية المستلمة', ''], ['حالة البضاعة', 'سليمة ☐      بها ملاحظات ☐'], ['عجز / تلف (إن وجد)', ''], ['تاريخ ووقت الاستلام', '']])),
    docSign([['الشاحن', 'سلّمت البضاعة الموضحة أعلاه'], ['السائق', 'استلمت البضاعة وأتعهد بتسليمها'], ['المستلم', 'استلمت البضاعة بالحالة الموضحة']]),
    docTerms(s.waybill_terms), h('div', { class: 'doc-foot' }, `لمتابعة الرحلة: ${location.host} — رقم الرحلة ${o.code}`)));
}
async function agreementDoc(f) {
  const parties = await load('parties').catch(() => []); const p = parties.find(x => x.code === f.client) || {}; const s = S.meta.settings; const agreed = f.status === 'تم الاتفاق'; const cls = p.tax_class || (p.type === 'عميل باطن' ? 'مقاول' : 'شركة'); const forced = !['مقاول', 'مكتب'].includes(cls);
  const total = f.price != null && f.trucks_needed ? f.price * f.trucks_needed : null; const vat = forced && total != null ? Math.round(total * s.vat_rate * 100) / 100 : null;
  printSheet(`${agreed ? 'اتفاقية نقل' : 'عرض سعر'} — ${f.code}`, h('div', { class: 'doc' }, docHead(agreed ? 'اتفاقية نقل' : 'عرض سعر نقل', f.code, f.date),
    h('table', { class: 'doc-tb' }, h('tbody', {}, h('tr', {}, h('th', {}, 'الطرف الأول (الناقل)'), h('th', {}, 'الطرف الثاني (العميل)')), h('tr', {}, h('td', {}, h('b', {}, s.company_name), [s.company_address, s.company_tax_id ? 'رقم التسجيل الضريبي: ' + s.company_tax_id : '', s.company_cr ? 'سجل تجاري: ' + s.company_cr : ''].filter(Boolean).map(x => h('div', {}, x))),
      h('td', {}, h('b', {}, f.client_name || p.name || ''), [p.contact ? 'المسؤول: ' + p.contact : '', p.phone ? 'ت: ' + p.phone : '', p.address, p.national_id ? 'رقم قومي / سجل تجاري: ' + p.national_id : ''].filter(Boolean).map(x => h('div', {}, x)))))),
    docRow([['من (مكان التحميل)', f.from_place], ['إلى (مكان التسليم)', f.to_place], ['نوع البضاعة', f.cargo], ['الحمولة (طن)', f.tons != null ? fmtNum(f.tons, 0) : '']]),
    docRow([['عدد الشاحنات', f.trucks_needed], [`سعر الشاحنة (${curOf(f.currency)})`, f.price != null ? fmtNum(f.price, 0) : ''], ['الإجمالي قبل الضريبة', total != null ? fmtNum(total, 0) : ''], ['ضريبة القيمة المضافة', `الأسعار قبل الضريبة. تُضاف ${+(s.vat_rate * 100).toFixed(2)}% على إجمالي الفاتورة النهائية عند استحقاقها.`]]),
    f.calc ? docRow(CALC_LBL[f.calc] ? [['طريقة الحساب', f.calc], [CALC_LBL[f.calc][0], f.qty_plan != null ? fmtNum(f.qty_plan) : ''], [CALC_LBL[f.calc][1] + ` (${curOf(f.currency)})`, f.unit_price != null ? fmtNum(f.unit_price) : ''], ['المحاسبة النهائية', 'على الكمية الفعلية المعتمدة بعد التحميل. سعر الشاحنة أعلاه تقديري بالكمية المتفق عليها.']] : [['طريقة الحساب', f.calc]]) : null,
    f.det_terms ? docRow([['بند العطلات (أيام تعطيل السيارة)', f.det_terms], [`سعر يوم العطلة للشاحنة (${curOf(f.currency)})`, f.det_rate ? fmtNum(f.det_rate, 0) : 'حسب الاتفاق'], ['احتساب كسر اليوم', 'أي جزء من يوم جديد بعد السماح يُحسب يوماً كاملاً']]) : null,
    docRow([['مدة السداد', p.credit_days ? `${p.credit_days} يوم من تاريخ التسليم` : 'حسب الاتفاق'], ['ملاحظات', f.notes]]),
    docTerms(s.agreement_terms), docSign([['الطرف الأول', s.company_name], ['الطرف الثاني', f.client_name || p.name || '']])));
}
// عرض السعر للعميل على واتساب (نفس أرقام عرض السعر المطبوع). الرسالة بالعربي دائماً.
async function quoteWhatsApp(f) {
  const parties = await load('parties').catch(() => []); const p = parties.find(x => x.code === f.client) || {}; if (!waNum(p.phone)) { toast('مفيش رقم تليفون مسجل للعميل. ضيفه من صفحة العملاء.', true); return; }
  const total = f.trucks_needed ? f.price * f.trucks_needed : null;
  const text = [`عرض سعر نقل من ${brand()} (${f.code})`, `من ${f.from_place || '؟'} إلى ${f.to_place || '؟'}`, f.cargo ? 'البضاعة: ' + f.cargo : '', f.tons ? `الحمولة: ${f.tons} طن` : '', f.trucks_needed ? 'عدد الشاحنات: ' + f.trucks_needed : '', f.calc_terms ? 'طريقة الحساب: ' + f.calc_terms : '', CALC_LBL[f.calc] && f.unit_price ? `${CALC_LBL[f.calc][1]}: ${moneyC(f.unit_price, f.currency)}` : '', `سعر الشاحنة${CALC_LBL[f.calc] ? ' (تقديري)' : ''}: ${moneyC(f.price, f.currency, 0)}`, total != null && f.trucks_needed > 1 ? `الإجمالي: ${moneyC(total, f.currency, 0)}` : '', f.det_terms ? `العطلات: ${f.det_terms}${f.det_rate ? ` — سعر اليوم ${moneyC(f.det_rate, f.currency, 0)} للشاحنة` : ''} (كسر اليوم يُحسب يوماً كاملاً)` : '', 'السعر لا يشمل ضريبة القيمة المضافة إن وُجدت.', 'للتأكيد ردّ على الرسالة دي.'].filter(Boolean).join('\n');
  window.open(waLink(p.phone, text), '_blank', 'noopener');
  if (['جديد', 'قيد التسعير'].includes(f.status) && S.meta.entities.offers.can.update && await askConfirm('نحوّل حالة الطلب إلى (مرسل للعميل)؟', 'تحويل')) { try { await api('offers/' + encodeURIComponent(f.code), { method: 'PUT', body: { status: 'مرسل للعميل' } }); toast('الحالة بقت: مرسل للعميل'); closeModal(); invalidate(); route(); } catch (e) { fail(e); } }
}
function expenseActions(x) {
  if (x.status === 'معتمد' && S.meta.user.money_boss) return [actBtn('إلغاء المصروف', 'danger', `expenses/${x.code}/void`, { ask: 'سبب إلغاء المصروف (المصروف لا يُحذف، يفضل في السجل كملغى):', required: true, done: 'تم إلغاء المصروف' })];
  if (x.status !== 'بانتظار الاعتماد' || !S.meta.user.money_boss || (S.meta.user.role !== 'admin' && x.created_by === S.meta.user.username)) return [];
  return [actBtn('اعتماد المصروف', 'gold', `expenses/${x.code}/approve`, { confirm: `اعتماد مصروف بمبلغ ${fmtNum(x.amount)} جنيه؟`, done: 'تم الاعتماد' }), actBtn('رفض', 'danger', `expenses/${x.code}/reject`, { ask: 'سبب الرفض:', required: true, done: 'تم الرفض' })];
}
function expensesSection(e, fin, card, bars, tbl, fm) {
  const mName = (m) => { const [y, mo] = m.split('-'); return ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'][+mo - 1] + ' ' + y; };
  return h('div', { class: 'crm' }, h('h3', {}, 'الربح بعد المصروفات العامة'),
    h('div', { class: 'cards' }, card('مصروفات عامة معتمدة', fm(e.approved), false, '#/expenses'), card('مصروفات بانتظار الاعتماد', `${fm(e.pending)} (${e.pending_n})`, e.pending_n > 0, '#/expenses'), card('صافي الربح المتوقع بعد المصروفات', fm(e.net_profit), e.net_profit < 0), card('الربح النقدي بعد المصروفات', fm(e.net_cash), e.net_cash < 0)),
    h('div', { class: 'cols' }, tbl('آخر 6 شهور', ['الشهر', 'ربح العمليات المتوقع', 'المصروفات العامة', 'الصافي'], e.monthly.map(m => [mName(m.month), fm(m.ops_profit) || '0', fm(m.expenses) || '0', h('b', { style: m.net < 0 ? 'color:#b3261e' : '' }, fm(m.net) || '0')])), e.by_category.length ? bars('المصروفات المعتمدة حسب البند', e.by_category) : null));
}


// ---------- عرض السعر من كارت العميل ← أمر شغل ← التشغيل ----------
const WO_FROM = ['جديد', 'قيد التسعير', 'مرسل للعميل', 'تفاوض'];   // حالات العرض اللي ينفع يتحول منها لأمر شغل
const WO_BG = { 'بانتظار سيارة': '#FFE699', 'ناقص سيارات': '#F8CBAD', 'تحت التشغيل': '#BDD7EE', 'اكتمل': '#C6EFCE' };
const LIVE_OPS = ['جاري التنفيذ', 'تم التحميل', 'في الطريق'];
// أمر الشغل = عرض (تم الاتفاق) ومعتمد. كل سيارة وسائق عليه = نقلة في العمليات
function workOrders(offers, ops) {
  const by = new Map(); for (const o of ops) (by.get(o.offer) || by.set(o.offer, []).get(o.offer)).push(o);
  return offers.filter(f => f.status === 'تم الاتفاق' && (f.approval || 'معتمد') === 'معتمد').map(f => { const trips = (by.get(f.code) || []).slice().sort((x, y) => x.id - y.id); const need = +f.trucks_needed > 0 ? +f.trucks_needed : 1; const used = Math.max(trips.length, +f.ops_count || 0); const left = Math.max(0, need - used); const live = trips.filter(o => LIVE_OPS.includes(o.status)).length;
    return { f, trips, need, used, left, live, state: left > 0 ? (used ? 'ناقص سيارات' : 'بانتظار سيارة') : live ? 'تحت التشغيل' : 'اكتمل' }; });
}
async function toWorkOrder(row) {
  if ('calc' in row && !row.calc) { toast('حدد طريقة الحساب في العرض الأول (وزن / عدد / إيجار يومي / شهري / مبلغ مقطوع) قبل تحويله لأمر شغل', true); return; }
  if ('price' in row && !(row.price > 0) && !await askConfirm(`العرض ${row.code} لسه من غير سعر للعميل، ففاتورة العميل مش هتطلع لوحدها أول ما النقلة تبدأ. تحوله لأمر شغل برضه؟`)) return;
  if (!await askConfirm(`تحويل العرض ${row.code} لأمر شغل؟ هيروح للتشغيل (أوامر الشغل) عشان يتضاف عليه سيارة وسائق.`)) return;
  try { await api('offers/' + encodeURIComponent(row.code), { method: 'PUT', body: { status: 'تم الاتفاق' } }); toast('اتحول لأمر شغل. هتلاقيه في التشغيل ← أوامر الشغل'); closeModal(); invalidate(); route(); } catch (e) { fail(e); }
}
const addTruckTo = (code) => assignDialog(code);   // السائق أولاً، ثم الشاحنة (القاطرة + المقطورة)، وبيانات الشحنة من أمر الشغل
// صندوق عروض الأسعار جوه كارت العميل: إضافة عرض، متابعة حالته، وتحويله لأمر شغل
function clientOffersBox(client, max = 6, back, lead) {
  const E = S.meta.entities; const box = h('div', { class: 'tl cofs' }); const sf = E.offers.fields.find(f => f.k === 'status');
  const draw = async () => { let rows = []; try { rows = (await load('offers', true)).filter(f => (client && f.client === client) || (lead && f.lead === lead.code)).sort((x, y) => (y.date || '').localeCompare(x.date || '') || y.id - x.id); } catch {}
    let sq = []; if (S.meta.user.sales_quotes) try { const lc = lead && (lead.client || null); sq = (await api('sales-quotes?' + (client || lc ? 'client=' + encodeURIComponent(client || lc) : 'lead=' + encodeURIComponent(lead.code)))).rows; if (lead && lc) sq = sq.concat((await api('sales-quotes?lead=' + encodeURIComponent(lead.code))).rows.filter(x => !sq.some(y => y.code === x.code))); } catch {}
    const sqBox = S.meta.user.sales_quotes ? [h('h4', {}, `عروض الأسعار (${sq.length})`, canSQ() ? h('button', { class: 'btn sm gold', onclick: () => sqNew(client ? { client } : lead.client ? { client: lead.client } : { lead: lead.code }) }, '+ عرض سعر') : null),
      sq.length ? h('div', { class: 'cl-rows' }, sq.slice(0, max).map(x => h('div', { class: 'cl-r cof' + (x.status === 'مرفوض' ? ' off' : '') }, h('a', { href: '#/squotes/' + encodeURIComponent(x.code), onclick: () => closeModal() }, h('b', { dir: 'ltr' }, x.no || x.code)), h('span', {}, fmtDate(x.date)), h('span', {}, `${x.lines} خط`), sqBadge(x.status), h('span', { class: 'sp' }), x.status !== 'مسودة' ? h('button', { class: 'btn sm ghost', onclick: () => sqOpen(x.code) }, 'عرض PDF') : null))) : h('div', { class: 'muted' }, 'لا توجد عروض أسعار بعد')] : [];
    const head = h('h4', {}, `الطلبات وأوامر الشغل (${rows.length})`, E.offers.can.create && (!lead || canQuoteLead(lead)) ? h('button', { class: 'btn sm ghost', onclick: () => client ? quoteHere({ client, back }) : leadQuote(lead) }, '+ طلب') : null);
    box.replaceChildren(sqBox, head, rows.length ? h('div', { class: 'cl-rows' }, rows.slice(0, max).map(f => { const waiting = f.approval && f.approval !== 'معتمد';
      return h('div', { class: 'cl-r cof' + (['مرفوض', 'ملغي'].includes(f.status) ? ' off' : '') }, h('a', { href: '#/offers/' + encodeURIComponent(f.code), onclick: () => closeModal() }, h('b', { dir: 'ltr' }, f.code)), h('span', {}, fmtDate(f.date)), h('span', {}, `${f.from_place || '؟'} ← ${f.to_place || '؟'}`), f.trucks_needed ? h('span', {}, `${f.trucks_needed} شاحنة`) : null, 'price' in f && f.price ? h('span', {}, moneyC(f.price, f.currency)) : null, cell(E.offers, sf, f.status),
        waiting ? h('span', { class: 'badge', style: 'background:#FFE699' }, f.approval) : null, f.ops_count ? h('span', { class: 'muted' }, `${f.ops_count} نقلة`) : null, h('span', { class: 'sp' }),
        !waiting && WO_FROM.includes(f.status) && E.offers.can.update && f.client ? h('button', { class: 'btn sm', onclick: () => toWorkOrder(f) }, 'تحويل لأمر شغل') : null,
        !waiting && f.status === 'تم الاتفاق' && E.operations ? h('a', { class: 'btn sm ghost', href: '#/workorders/' + encodeURIComponent(f.code), onclick: () => closeModal() }, 'أمر الشغل') : null); })) : h('div', { class: 'muted' }, 'لا توجد طلبات لهذا العميل بعد'),
      rows.length > max ? h('small', { class: 'muted' }, `ظاهر آخر ${max} من ${rows.length}. الباقي في صفحة الطلبات والعروض.`) : null); };
  draw(); return box;
}
// عرض سعر من جوّه الـ CRM: نموذج قصير بيفتح فوق كارت العميل أو العميل المحتمل من غير ما نسيب الصفحة.
// الحفظ بنفس مسار صفحة العروض (نفس القواعد والموافقات). عرض الفرصة بيتسجّل على العميل المحتمل نفسه وبيوديه (تم إرسال العرض)، والتحويل لعميل يدوي بزره.
const canQuoteLead = (r) => { const E = S.meta.entities; return !!E.offers?.can.create && r.stage !== 'مفقودة'; };
function leadQuote(row) { return quoteHere(row.client ? { client: row.client, name: row.name, back: '#/leads/' + encodeURIComponent(row.code) } : { lead: row, back: '#/leads/' + encodeURIComponent(row.code) }); }
async function quoteHere({ client, lead, name, back }) {
  const ent = S.meta.entities.offers; const F = (k) => ent.fields.find(f => f.k === k && f.editable); const err = h('div', { class: 'err' }); let code = client || null, busy = false;
  if (code && !name) { const ps = await load('parties').catch(() => []); name = (ps.find(x => x.code === code) || {}).name || ''; } if (lead) name = lead.name;
  const who = h('input', { disabled: true, value: code ? `${code} — ${name || ''}` : name || '' });
  const w = {}; const txt = (k) => (w[k] = h('input', {})); const num = (k, v) => (w[k] = h('input', { type: 'text', inputmode: 'decimal', class: 'numin', autocomplete: 'off', value: v == null ? '' : v }));
  const sel = (k, opts, v) => (w[k] = h('select', {}, opts.map(o => h('option', { value: o, selected: o === v }, o || '—'))));
  const fld = (k, el, full) => { const f = F(k); return f ? h('div', { class: 'field' + (full ? ' full' : '') }, h('label', {}, f.l), el()) : null; };
  const body = h('div', {}, lead && !code ? h('div', { class: 'asst-chk' }, 'العرض هيتسجّل على العميل المحتمل والمرحلة تبقى (تم إرسال العرض). التحويل لعميل بزر (تحويل إلى عميل) في الكارت وقت ما تحب، والعرض بيتنقل معاه.') : null,
    !S.meta.user.approves ? h('p', { class: 'muted' }, 'العرض هيفضل بانتظار موافقة الإدارة.') : null,
    h('div', { class: 'grid' }, h('div', { class: 'field' }, h('label', {}, lead && !code ? 'العميل المحتمل' : 'العميل'), who),
      fld('from_place', () => txt('from_place')), fld('to_place', () => txt('to_place')), fld('cargo', () => txt('cargo')), fld('tons', () => num('tons')), fld('trucks_needed', () => num('trucks_needed', 1)),
      fld('calc', () => sel('calc', [''].concat(F('calc').opts || []), '')), fld('qty_plan', () => num('qty_plan')), fld('unit_price', () => num('unit_price')), fld('bill_cycle', () => sel('bill_cycle', [''].concat(F('bill_cycle').opts || []), '')), fld('price', () => num('price')), fld('price_channel', () => sel('price_channel', [''].concat(F('price_channel').opts || []), '')),
      fld('deal', () => sel('deal', [''].concat(F('deal').opts || []), '')), fld('det_on', () => sel('det_on', [''].concat(F('det_on').opts || []), '')), fld('det_free_load', () => num('det_free_load')), fld('det_free_unload', () => num('det_free_unload')), fld('det_rate', () => num('det_rate')),
      fld('date', () => (w.date = h('input', { type: 'date', value: todayISO() }))), fld('status', () => sel('status', ['جديد', 'قيد التسعير', 'مرسل للعميل'], 'جديد')), fld('notes', () => (w.notes = h('textarea', { rows: 2 })), true)), err);
  const read = (k) => { if (!w[k]) return ''; const f = F(k); let v = String(w[k].value || '').trim();
    if (isNum(f.t)) { v = arDigits(v).replace(/٫/g, '.').replace(/[,٬\s]/g, ''); if (v !== '' && !/^(\d+\.?\d*|\.\d+)$/.test(v)) throw new Error(`${f.l}: اكتب رقم صحيح (أرقام فقط، بدون سالب أو حروف)`); } return v; };
  const save = async () => { if (busy) return; busy = true; err.textContent = '';
    try { const b = {}; for (const k of Object.keys(w)) { const v = read(k); if (v !== '') b[k] = v; }
      if (!b.from_place || !b.to_place) throw new Error('اكتب خط النقلة: من وإلى');
      if (calcMissing(w)) throw new Error('اختار طريقة الحساب: بالوزن أو بالعدد أو إيجار يومي أو شهري أو مبلغ مقطوع للنقلة');
      if (code) b.client = code; else b.lead = lead.code; const r = await api('offers', { method: 'POST', body: b });
      toast(canApproveUI('offers', b) ? `تم تسجيل عرض السعر ${r.code}` : `تم تسجيل عرض السعر ${r.code} — بانتظار موافقة الإدارة`); closeModal(); invalidate();
      if (back && location.hash !== back) location.hash = back; else route();
    } catch (e) { err.textContent = tr(e.message); } finally { busy = false; } };
  const backTo = back || location.hash;   // عرض السعر صفحة كاملة، والرجوع للكارت اللي اتفتح منه
  recPage('عرض سعر — ' + (name || code || ''), body, [h('button', { class: 'btn', onclick: save }, 'حفظ عرض السعر')], backTo, name || code || ''); offerCalcWire(w);
  setTimeout(() => { try { w.from_place && w.from_place.focus(); } catch {} }, 50);
}
// حساب أمر الشغل (جوه الكارت): فاتورة العميل على الأمر كله والمحصّل والمتبقي، وحساب كل مورد، والتقرير المصغّر (إيراد / مصروف / مكسب ولا خسارة) للإدارة بس
function woAccBlock(code) {
  const lbl = S.meta.user.manager ? 'الحساب والربحية' : 'حساب أمر الشغل'; const box = h('div', { class: 'wo-acc' });
  const btn = h('button', { class: 'btn sm ghost', onclick: async () => { if (box.firstChild) { box.replaceChildren(); btn.textContent = lbl; return; }
    btn.textContent = 'إخفاء الحساب'; box.replaceChildren(h('div', { class: 'muted' }, 'جاري التحميل…')); try { box.replaceChildren(woAccView(await api('workorders/' + encodeURIComponent(code)))); } catch (e) { box.replaceChildren(h('div', { class: 'err' }, e.message)); } } }, lbl);
  return h('div', { style: 'margin-top:10px' }, btn, box);
}
function woAccView(d) {
  const c = d.client, L = S.meta.entities.ledger; const m = (v) => fmtNum(v || 0, Number.isInteger(+(v || 0)) ? 0 : 2) + (c.cur && c.cur !== BASE_CUR ? ' ' + c.cur : ''); const kv = (l, v) => h('div', {}, h('span', {}, l), v);
  const pay = (q) => L && L.can.create ? '#/ledger/new?' + new URLSearchParams(q).toString() : null; const neg = (v) => +v < 0 ? h('b', { style: 'color:#2e7d32' }, m(v)) : h('b', {}, m(v));
  const cPay = pay({ type: 'تحصيل من عميل', party: c.code, offer: d.code });
  const client = h('div', { class: 'panel' }, h('h4', {}, 'فاتورة العميل: ', c.name || ''),
    h('div', { class: 'info' }, kv('النقلات اللي اتنفذت (بعد العهد والخصومات)', m(c.trips_inv)), c.wo_inv ? kv(`الشاحنات اللي لسه ما اتنفذتش (${c.left} × ${fmtNum(c.price)})`, m(c.wo_inv)) : null, c.deductions ? kv('العهد والخصومات المخصومة', m(c.deductions)) : null,
      kv('إجمالي الفاتورة', h('b', {}, m(c.total))), kv('المحصّل على الأمر', m(c.collected)), kv('المتبقي على العميل', neg(c.remaining))),
    h('div', { class: 'actions', style: 'justify-content:flex-start' }, cPay ? h('a', { class: 'btn sm gold', href: cPay }, 'تسجيل تحصيل على الأمر') : null, h('a', { class: 'btn sm ghost', href: '#/statement/' + encodeURIComponent(c.code) }, 'كشف حساب العميل')),
    h('small', { class: 'muted' }, 'الفاتورة بتنزل بالإجمالي أول ما العرض يبقى أمر شغل. كل سيارة بتتحمّل بتاخد مكان شاحنة بفاتورتها الفعلية (الكمية والعطلات والإضافات)، فمفيش حاجة بتتحسب مرتين. الأسعار قبل الضريبة.'));
  const sups = d.suppliers.length ? h('div', { class: 'panel' }, h('h4', {}, 'حساب الموردين على الأمر'), h('div', { class: 'tbl' }, h('table', { class: 'mini' }, h('thead', {}, h('tr', {}, ['المورد', 'النقلات', 'فاتورة المورد', 'الحالة', 'المدفوع', 'المتبقي', ''].map(x => h('th', {}, x)))),
      h('tbody', {}, d.suppliers.map(x => { const sp = pay({ type: 'سداد لمورد', party: x.code, offer: d.code }); return h('tr', { style: 'cursor:default' }, h('td', {}, h('a', { href: '#/statement/' + encodeURIComponent(x.code) }, x.name || x.code)), h('td', { class: 'num' }, x.trips), h('td', { class: 'num' }, m(x.invoice)), h('td', {}, h('span', { class: 'badge', style: 'background:' + (x.pending ? '#DCE9FB' : '#C6EFCE') }, x.state)), h('td', { class: 'num' }, m(x.paid)), h('td', { class: 'num' }, neg(x.remaining)),
        h('td', {}, sp ? h('a', { class: 'btn sm ghost', href: sp }, 'تسجيل دفعة') : null)); })))),
    h('small', { class: 'muted' }, 'تقدر تدفع للمورد دفعة مقدمة أو تحت الحساب من أول ما السيارة تتضاف. لحد اعتماد التسوية المدفوع بيبان رصيد مدين عليه في كشفه.')) : null;
  return h('div', {}, client, sups, d.pnl ? woPnl(d.pnl, m) : null);
}
function woPnl(p, m) {
  const pc = (v) => v == null ? '—' : (Math.round(v * 1000) / 10) + '%'; const col = (r) => r === 'مكسب' ? '#C6EFCE' : r === 'خسارة' ? '#F8CBAD' : '#EDEDED';
  const card = (n, l, cls) => h('div', { class: 'card' + (cls ? ' ' + cls : '') }, h('div', { class: 'n' }, n), h('div', { class: 'l' }, l)); const kv = (l, v) => h('div', {}, h('span', {}, l), v);
  return h('div', { class: 'panel wo-pnl' }, h('h4', {}, 'تقرير الربحية (للإدارة فقط)'),
    h('div', { class: 'cards' }, card(m(p.revenue), `الإيراد (${p.trips} نقلة اتنفذت)`), card(m(p.cost), 'المصروف'), card(h('span', {}, m(p.profit), ' ', h('span', { class: 'badge', style: 'background:' + col(p.result) }, p.result)), `النتيجة (${pc(p.pct)} من الإيراد)`, p.profit < 0 ? 'warn' : '')),
    h('div', { class: 'info' }, kv('تكلفة الموردين', m(p.supplier)), p.other ? kv('مصاريف أخرى على النقلات', m(p.other)) : null, p.agent ? kv('عمولة وكيل ديزل', m(p.agent)) : null,
      p.left || p.open ? kv(`المتوقع بعد ${p.left + p.open} شاحنة لسه (إيراد ${fmtNum(p.exp_revenue)} − تكلفة ${fmtNum(p.exp_cost)}${p.exp_src ? ' من ' + p.exp_src : ''})`, h('span', {}, h('b', {}, m(p.expected)), ' ', h('span', { class: 'badge', style: 'background:' + col(p.exp_result) }, p.exp_result))) : null,
      kv('الكاش الفعلي (المحصّل − المدفوع للموردين − المصاريف)', m(p.cash))),
    p.lines.length > 1 ? h('div', { class: 'tbl' }, h('table', { class: 'mini' }, h('thead', {}, h('tr', {}, ['النقلة', 'الشاحنة', 'الإيراد', 'المصروف', 'النتيجة'].map(x => h('th', {}, x)))),
      h('tbody', {}, p.lines.map(x => h('tr', { style: 'cursor:default' }, h('td', {}, h('a', { href: '#/operations/' + encodeURIComponent(x.code) }, h('b', { dir: 'ltr' }, x.code))), h('td', {}, x.plate), h('td', { class: 'num' }, m(x.revenue)), h('td', { class: 'num' }, m(x.cost)), h('td', { class: 'num', style: 'color:' + (x.profit < 0 ? '#c62828' : '#2e7d32') }, m(x.profit))))))) : null);
}
// صفحة أوامر الشغل (تحت التشغيل): العروض المتفق عليها، وكل أمر عليه سياراته وسائقينه
async function pageWorkOrders(main, open) {
  const E = S.meta.entities; const [offs, ops] = await Promise.all([load('offers', true), load('operations', true)]); const ui = S.ui.workorders || (S.ui.workorders = { tab: 'open', q: '' }); const canOp = E.operations.can.create;
  if (open) { try { open = decodeURIComponent(open); } catch {} history.replaceState(null, '', '#/workorders'); ui.q = open; ui.tab = 'all'; }
  const all = workOrders(offs, ops).sort((x, y) => (y.f.date || '').localeCompare(x.f.date || '') || y.f.id - x.f.id); const sfOp = E.operations.fields.find(f => f.k === 'status');
  const isOpen = (w) => w.left > 0 || w.live > 0; const n = { wait: all.filter(w => w.left > 0).length, live: all.filter(w => !w.left && w.live).length };
  const draw = () => { const q = ui.q.trim(); const list = all.filter(w => (ui.tab === 'all' || isOpen(w)) && (!q || [w.f.code, w.f.client_name, w.f.from_place, w.f.to_place, w.f.cargo, ...w.trips.flatMap(o => [o.code, o.plate, o.driver_name])].some(x => String(x || '').includes(q))));
    const chip = (k, l, c) => h('button', { class: 'chip' + (ui.tab === k ? ' on' : ''), onclick: () => { ui.tab = k; draw(); } }, l, h('small', {}, c));
    const card = (w) => { const f = w.f;
      return h('div', { class: 'panel wo' }, h('div', { class: 'wo-h' }, h('a', { href: '#/offers/' + encodeURIComponent(f.code) }, h('b', { dir: 'ltr' }, f.code)), h('b', {}, f.client_name || ''), h('span', { class: 'badge', style: 'background:' + WO_BG[w.state] }, w.state), h('span', { class: 'sp' }), h('span', { class: 'muted' }, fmtDate(f.date))),
        h('div', { class: 'wo-m' }, h('span', {}, `${f.from_place || '؟'} ← ${f.to_place || '؟'}`), f.cargo ? h('span', {}, f.cargo) : null, f.tons ? h('span', {}, `${fmtNum(f.tons)} طن`) : null, f.deal ? h('span', { class: 'badge', style: 'background:' + (f.deal.startsWith('مباشر') ? '#DCE9FB' : '#E9E2F8') }, f.deal) : null, h('span', {}, h('b', {}, `السيارات: ${w.used} من ${w.need}`))), calcChip(f.calc_terms, f.unit_price, (CALC_LBL[f.calc] || [])[2], f.currency), detChip(f.det_terms, f.det_rate, f.det_rate_s, f.det_terms_s),
        w.trips.length ? h('div', { class: 'cl-rows' }, w.trips.map(o => h('a', { class: 'cl-r' + (o.status === 'ملغاة' ? ' off' : ''), href: '#/operations/' + encodeURIComponent(o.code) }, h('b', { dir: 'ltr' }, o.code), h('span', {}, o.plate || o.truck || ''), h('span', {}, o.driver_name || ''), h('span', {}, fmtDate(o.start_date)), cell(E.operations, sfOp, o.status), o.approval && o.approval !== 'معتمد' ? h('span', { class: 'badge', style: 'background:#FFE699' }, o.approval) : null))) : h('div', { class: 'muted' }, 'لسه ما اتضافش عليه سيارة ولا سائق.'),
        w.left > 0 && f.client_appr && f.client_appr !== 'معتمد' ? h('div', { class: 'actions', style: 'justify-content:flex-start;margin-top:10px' }, h('span', { class: 'badge', style: 'background:' + (f.client_appr === 'مرفوض' ? '#F8CBAD' : '#FFE699') }, f.client_appr === 'مرفوض' ? 'العميل مرفوض من الإدارة' : 'العميل لسه مش معتمد: كمّل بياناته والإدارة تعتمده قبل التشغيل'), h('a', { class: 'btn ghost', href: '#/clients/' + encodeURIComponent(f.client) }, 'بيانات العميل'))
        : canOp && w.left > 0 ? h('div', { class: 'actions', style: 'justify-content:flex-start;margin-top:10px' }, h('button', { class: 'btn gold', onclick: () => addTruckTo(f.code) }, 'إضافة سيارة وسائق'), h('a', { class: 'btn ghost', href: '#/operations/new?offer=' + encodeURIComponent(f.code) }, 'إضافة يدوي')) : null,
        S.meta.user.sees_prices ? woAccBlock(f.code) : null); };
    main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'أوامر الشغل'), h('span', { class: 'sp' })),
      h('p', { class: 'muted', style: 'margin-top:-4px' }, 'أمر الشغل هو عرض سعر اتفقنا عليه مع العميل. ضيف عليه السيارة والسائق، وأول ما النقلة تبدأ فاتورة العميل بتنزل في كشف حسابه وفاتورة المورد تبقى تحت التسوية.'),
      h('div', { class: 'cards' }, h('div', { class: 'card' + (n.wait ? ' warn' : '') }, h('div', { class: 'n' }, n.wait), h('div', { class: 'l' }, 'مستنية سيارة وسائق')), h('div', { class: 'card' }, h('div', { class: 'n' }, n.live), h('div', { class: 'l' }, 'تحت التشغيل')), h('div', { class: 'card' }, h('div', { class: 'n' }, all.length), h('div', { class: 'l' }, 'كل أوامر الشغل'))),
      h('div', { class: 'bar' }, h('input', { type: 'search', placeholder: 'بحث بالكود أو العميل أو الخط أو اللوحة…', value: ui.q, onchange: (e) => { ui.q = e.target.value; draw(); } }), h('div', { class: 'chips' }, chip('open', 'المفتوحة', all.filter(isOpen).length), chip('all', 'الكل', all.length))),
      list.length ? h('div', { class: 'wo-list' }, list.map(card)) : h('div', { class: 'panel muted' }, all.length ? 'مفيش أوامر شغل بالبحث ده.' : 'مفيش أوامر شغل لسه. حوّل عرض سعر لأمر شغل من كارت العميل أو من صفحة الطلبات والعروض.')); };
  draw();
}
// العهدة من جوه النقلة: السائق استلم من العميل. الحسابات ومدير النظام بتدخل الحساب فوراً، والأوبريشن بيسجّل والحسابات تعتمد
// ---------- تقييم القوة والالتزام (عملاء، موردين، سائقين): درجة من 100 وأسبابها ----------
const POWER_C = (v) => v >= 80 ? '#2e7d32' : v >= 60 ? '#7cb342' : v >= 40 ? '#f9a825' : '#c62828';
const POWER_BG = { 'قوي': '#C6EFCE', 'جيد': '#DDEBC8', 'متوسط': '#FFE699', 'ضعيف': '#F8CBAD' };
const facRows = (fs) => fs.map(x => h('div', {}, h('span', { class: 't' }, `${x.l} (${x.w}%)`), h('span', { class: 'bg' }, h('span', { class: 'b', style: `width:${x.v}%;background:${POWER_C(x.v)}` })), h('b', {}, x.v), h('small', { class: 'muted' }, x.why)));
function ratingPanel(r, title) { if (!r || r.score == null) return null; const col = POWER_C(r.score);
  return h('div', { class: 'panel health' }, h('h4', {}, title || 'تقييم القوة والالتزام'), h('div', { class: 'hrow' }, h('div', { class: 'hscore', style: `border-color:${col};color:${col}` }, r.score, h('small', {}, r.label)),
    h('div', { class: 'hfac' }, facRows(r.factors), h('small', { class: 'muted' }, 'الدرجة متوسط مرجّح للعوامل اللي عليها بيانات فقط، ومحسوبة من حركة النظام نفسها.')))); }
function ratingLine(kind, row) { const ok = (S.meta.user.rating_tabs || []).includes(kind); return h('div', { class: 'det-line' }, h('b', {}, 'التقييم'), h('span', { class: 'badge', style: 'background:' + (POWER_BG[row.power_label] || '#eee') }, row.power_label), h('span', {}, h('b', {}, row.power), ' من 100'), ok ? h('a', { href: `#/ratings/${kind}/${encodeURIComponent(row.code)}`, onclick: () => closeModal() }, 'تفاصيل التقييم') : null); }
async function pageRatings(main, tab, open) {
  const tabs = S.meta.user.rating_tabs || []; const T = { clients: 'العملاء', suppliers: 'الموردين', drivers: 'السائقين' }; const ui = S.ui.ratings || (S.ui.ratings = { tab: tabs[0], q: '', only: '' });
  if (tab && tabs.includes(tab)) { ui.tab = tab; if (open) { try { ui.open = decodeURIComponent(open); } catch { ui.open = open; } ui.q = ''; ui.only = ''; } history.replaceState(null, '', '#/ratings'); } if (!tabs.includes(ui.tab)) ui.tab = tabs[0];
  const d = await api('rating?kind=' + ui.tab); const s = d.summary;
  const draw = () => { const q = ui.q.trim(); const list = d.rows.filter(r => (!q || [r.code, r.name, r.sub].some(x => String(x || '').includes(q))) && (ui.only === 'strong' ? r.score >= 80 : ui.only === 'weak' ? r.rated && r.score < 40 : ui.only === 'none' ? !r.rated : true));
    const card = (k, n, l, cls) => h('button', { class: 'card' + (cls ? ' ' + cls : '') + (ui.only === k ? ' on' : ''), onclick: () => { ui.only = ui.only === k ? '' : k; draw(); } }, h('div', { class: 'n' }, n == null ? '—' : n), h('div', { class: 'l' }, l));
    const rowEl = (r) => { const isOpen = ui.open === r.code; const href = ui.tab === 'drivers' ? '#/drivers/' + encodeURIComponent(r.code) : '#/party/' + encodeURIComponent(r.code);
      return h('div', { class: 'panel rt' + (isOpen ? ' open' : '') }, h('div', { class: 'rt-h', role: 'button', tabindex: 0, onclick: () => { ui.open = isOpen ? '' : r.code; draw(); }, onkeydown: (e) => { if (e.key === 'Enter') { ui.open = isOpen ? '' : r.code; draw(); } } },
          r.rated ? h('span', { class: 'rt-s', style: `border-color:${POWER_C(r.score)};color:${POWER_C(r.score)}` }, r.score) : h('span', { class: 'rt-s none' }, '—'), h('div', { class: 'rt-n' }, h('b', {}, r.name), h('small', { class: 'muted' }, [r.code, r.sub].filter(Boolean).join(' • '))),
          r.rated ? h('span', { class: 'badge', style: 'background:' + (POWER_BG[r.label] || '#eee') }, r.label) : h('span', { class: 'muted' }, 'مفيش بيانات كفاية للتقييم'), h('span', { class: 'sp' }),
          r.rated ? h('span', { class: 'rt-f' }, r.factors.map(x => h('span', { title: x.why, style: 'color:' + POWER_C(x.v) }, x.l, ' ', h('b', {}, x.v)))) : null),
        isOpen && r.rated ? h('div', { class: 'hfac', style: 'margin-top:10px' }, facRows(r.factors), h('a', { class: 'btn ghost sm', href, style: 'margin-top:6px' }, 'افتح الكارت')) : null); };
    main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'تقييم القوة والالتزام'), h('span', { class: 'sp' })),
      h('p', { class: 'muted', style: 'margin-top:-4px' }, 'درجة من 100 لكل عميل ومورد وسائق، محسوبة من حركة النظام نفسها: السداد، الالتزام بالميعاد، حجم الشغل، القدرة، والمشاكل. اضغط على أي اسم عشان تشوف سبب كل عامل.'),
      tabs.length > 1 ? h('div', { class: 'chips', style: 'margin-bottom:10px' }, tabs.map(k => h('button', { class: 'chip' + (ui.tab === k ? ' on' : ''), onclick: () => { ui.tab = k; ui.only = ''; ui.open = ''; route(); } }, T[k]))) : null,
      h('div', { class: 'cards' }, h('div', { class: 'card' }, h('div', { class: 'n' }, s.avg == null ? '—' : s.avg), h('div', { class: 'l' }, 'متوسط التقييم')), card('strong', s.strong, 'قوي (80 فأكثر)'), card('weak', s.weak, 'ضعيف (أقل من 40)', s.weak ? 'warn' : ''), card('none', s.total - s.rated, 'من غير تقييم لسه')),
      h('div', { class: 'bar' }, h('input', { type: 'search', placeholder: 'بحث بالاسم أو الكود…', value: ui.q, onchange: (e) => { ui.q = e.target.value; draw(); } })),
      list.length ? h('div', { class: 'wo-list' }, list.map(rowEl)) : h('div', { class: 'panel muted' }, 'مفيش نتائج.'));
    if (ui.open) { const el = main.querySelector('.rt.open'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' }); } };
  draw();
}
// ---------- تحليل الأسعار والأرباح (داخل التسعير): عروض العملاء والموردين لكل خط، الربح المتوقع بالنسبة، واقتراحات تعديل السعر ----------
async function pagePriceAnalysis(main) {
  const d = await api('price-analysis'); navMark('pricing'); const pc = (v) => v == null ? '—' : (Math.round(v * 1000) / 10) + '%'; const mny = (v) => v == null ? '—' : fmtNum(v); const LV = { bad: '#F8CBAD', warn: '#FFE699', info: '#DCE9FB', ok: '#C6EFCE' }; const tp = Math.round(d.target * 1000) / 10;
  const pcB = (v, lv) => h('span', { class: 'badge', style: 'background:' + (v == null ? '#EDEDED' : LV[lv] || LV.ok) }, pc(v)); const routeT = (x) => `${x.from_place || '؟'} ← ${x.to_place || '؟'}`;
  const tbl = (heads, rows) => h('div', { class: 'tbl' }, h('table', { class: 'mini' }, h('thead', {}, h('tr', {}, heads.map(x => h('th', {}, x)))), h('tbody', {}, rows)));
  const td = (v, cls) => h('td', cls ? { class: cls } : {}, v == null ? '' : v); const kv = (l, v) => h('div', {}, h('span', {}, l), v);
  const dealCard = (x) => h('div', { class: 'panel' }, h('h4', {}, x.deal), h('div', { class: 'info' }, kv('عدد النقلات المسعّرة', x.trips), kv('إجمالي العملاء', mny(x.revenue)), kv('تكلفة الموردين', mny(x.cost)), kv(x.direct ? 'الربح' : 'العمولة (الربح)', mny(x.profit)), kv('نسبة الربح', pc(x.pct)),
      x.direct ? kv('رأس مال تشغيلي مطلوب (نقلات لسه ما اتحصّلتش)', mny(x.capital_open)) : null, x.direct ? kv('مدفوع للموردين قبل التحصيل', mny(x.tied)) : null),
    h('small', { class: 'muted' }, x.direct ? 'الشغلانة المباشرة: الشركة بتدفع للمورد وتحصّل من العميل بعد مدة السداد، فمحتاجة رأس مال تشغيلي بقيمة تكلفة المورد.' : 'شغلانة الباطن: العميل هو اللي بيموّل واحنا بنوصّلهم ببعض، ولينا العمولة فقط. مفيش رأس مال تشغيلي.'));
  const offRow = (o) => [h('tr', { style: 'cursor:default' }, td(h('a', { href: '#/offers/' + encodeURIComponent(o.code) }, h('b', { dir: 'ltr' }, o.code))), td(o.client_name), td(routeT(o)), td(o.deal), td(mny(o.price), 'num'), td(o.exp_cost == null ? '—' : h('span', {}, mny(o.exp_cost), h('br'), h('small', { class: 'muted' }, o.exp_src)), 'num'), td(mny(o.exp_profit), 'num'), td(pcB(o.exp_pct, o.level)), td(mny(o.exp_capital), 'num')), h('tr', { class: 'an-tr', style: 'cursor:default' }, h('td', { colspan: 9 }, h('span', { class: 'an-tip lv-' + o.level }, o.tip)))];
  const tripRow = (o) => h('tr', { style: 'cursor:default' }, td(h('a', { href: '#/operations/' + encodeURIComponent(o.code) }, h('b', { dir: 'ltr' }, o.code))), td(fmtDate(o.date)), td(o.client_name), td(o.supplier_name), td(routeT(o)), td(o.deal), td(mny(o.client_price), 'num'), td(mny(o.supplier_price), 'num'), td(mny(o.margin), 'num'), td(pcB(o.pct, o.level)), td(mny(o.capital), 'num'));
  const routeCard = (r) => h('div', { class: 'panel an-r' }, h('div', { class: 'wo-h' }, h('b', {}, routeT(r)), h('span', { class: 'badge', style: 'background:' + LV[r.level] }, r.exp_pct == null ? 'ناقص بيانات' : 'نسبة الربح المتوقعة ' + pc(r.exp_pct)), h('span', { class: 'sp' }), r.act_pct != null ? h('span', { class: 'muted' }, 'الفعلية من النقلات: ', h('b', {}, pc(r.act_pct))) : null),
    h('div', { class: 'wo-m' }, h('span', {}, `عروض العملاء: ${r.offers}`), r.won + r.lost ? h('span', {}, `كسبنا ${r.won} وخسرنا ${r.lost}`) : null, r.c_ref != null ? h('span', {}, 'سعر العميل: ', h('b', {}, mny(r.c_ref))) : null, r.s_avg != null ? h('span', {}, 'متوسط المورد: ', h('b', {}, mny(r.s_avg))) : null, r.s_n > 1 ? h('span', {}, `من ${mny(r.s_min)} إلى ${mny(r.s_max)}`) : null, r.suppliers ? h('span', {}, `موردين: ${r.suppliers}`) : null, r.trips ? h('span', {}, `نقلات: ${r.trips}`) : null),
    h('ul', { class: 'an-tips' }, r.tips.map(x => h('li', { class: 'lv-' + x.level }, x.text))));
  main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'تحليل الأسعار والأرباح'), h('span', { class: 'sp' }), h('a', { class: 'btn ghost', href: '#/pricelog' }, 'سجل أسعار السوق'), h('a', { class: 'btn ghost', href: '#/pricing' }, 'حاسبة وشرائح التسعير')),
    h('p', { class: 'muted', style: 'margin-top:-4px' }, `التحليل بيقرأ عروض أسعار العملاء وعروض الموردين والنقلات المنفذة. نسبة الربح = الربح ÷ تكلفة المورد، والمستهدف ${tp}% (عمولة ديزل من الإعدادات).`),
    h('div', { class: 'cards' }, h('div', { class: 'card' + (d.counts.offers_low ? ' warn' : '') }, h('div', { class: 'n' }, d.counts.offers_low), h('div', { class: 'l' }, 'عروض مفتوحة ربحها أقل من المستهدف')), h('div', { class: 'card' + (d.counts.need ? ' warn' : '') }, h('div', { class: 'n' }, d.counts.need), h('div', { class: 'l' }, 'خطوط محتاجة تعديل سعر')), h('div', { class: 'card' + (d.counts.trips_low ? ' warn' : '') }, h('div', { class: 'n' }, d.counts.trips_low), h('div', { class: 'l' }, 'نقلات ربحها أقل من المستهدف')), h('div', { class: 'card' }, h('div', { class: 'n' }, d.counts.routes), h('div', { class: 'l' }, 'خطوط عليها أسعار'))),
    h('h3', { class: 'sec' }, 'حسب نوع الشغلانة'), h('div', { class: 'cols wide' }, d.deals.map(dealCard)),
    h('h3', { class: 'sec' }, 'العروض المفتوحة: الربح المتوقع والاقتراح'), d.offers.length ? tbl(['العرض', 'العميل', 'الخط', 'نوع الشغلانة', 'سعر العميل للشاحنة', 'تكلفة المورد المتوقعة', 'الربح المتوقع', 'النسبة', 'رأس المال المطلوب'], d.offers.flatMap(offRow)) : h('div', { class: 'panel muted' }, 'مفيش عروض مفتوحة دلوقتي.'),
    h('h3', { class: 'sec' }, 'تحليل الخطوط واقتراحات السعر'), d.routes.length ? h('div', { class: 'wo-list' }, d.routes.map(routeCard)) : h('div', { class: 'panel muted' }, 'لسه مفيش أسعار مسجلة على أي خط.'),
    h('h3', { class: 'sec' }, 'النقلات: الربح ونسبته'), d.trips.length ? tbl(['النقلة', 'التاريخ', 'العميل', 'المورد', 'الخط', 'نوع الشغلانة', 'إجمالي العميل', 'إجمالي المورد', 'الربح', 'النسبة', 'رأس المال'], d.trips.map(tripRow)) : h('div', { class: 'panel muted' }, 'مفيش نقلات مسعّرة للعميل والمورد لسه.'));
}
// ---------- العطلات: الشرط جاي من العرض. الأوبريشن يسجل أيام الانتظار، ومدير التشغيل يعتمد، وبعدها تدخل حساب العميل والمورد ----------
const DET_BG = { 'بانتظار الاعتماد': '#FFE699', 'معتمدة': '#C6EFCE', 'مرفوضة': '#F8CBAD' };
// سطر بند العطلات: الشرط للكل، وسعر اليوم لمن يراه (العميل سعره، والمورد سعره)
// ---------- طريقة الحساب في عرض العميل: بالوزن / بالعدد / إيجار يومي / شهري / مبلغ مقطوع ----------
const CALC_LUMP = 'بالنقلة (مبلغ مقطوع)';
const CALC_LBL = { 'بالوزن (طن)': ['الحمولة المتفق عليها للشاحنة (طن)', 'سعر الطن للعميل', 'طن'], 'بالعدد': ['العدد المتفق عليه للشاحنة', 'سعر الوحدة للعميل', 'وحدة'], 'إيجار يومي': ['عدد الأيام المتفق عليها', 'سعر اليوم للعميل', 'يوم'], 'إيجار شهري': ['عدد الشهور المتفق عليها', 'سعر الشهر للعميل', 'شهر'] };
const QTY_BG = { 'لم تُسجَّل': '#D9D9D9', 'بانتظار الاعتماد': '#FFE699', 'معتمدة': '#C6EFCE', 'مرفوضة': '#F8CBAD' };
function calcChip(terms, unitPrice, unit, cur) { if (!terms) return null; return h('div', { class: 'det-line calc-line' }, h('b', {}, 'طريقة الحساب'), h('span', {}, terms), unitPrice != null && unitPrice !== '' && +unitPrice > 0 ? h('span', {}, 'سعر الوحدة: ', h('b', {}, moneyC(unitPrice, cur)), unit ? h('span', {}, ' / ', h('span', {}, unit)) : null) : null); }
// ربط خانات العرض ببعض: الكمية والسعر يظهروا مع الحساب بالكمية فقط، وسعر الشاحنة = سعر الوحدة × الكمية (والعكس لو اتكتب سعر الشاحنة)
function offerCalcWire(w) {
  if (!w.calc) return; const num = (el) => { if (!el) return null; const v = arDigits(el.value).replace(/٫/g, '.').replace(/[,٬\s]/g, ''); return v !== '' && /^(\d+\.?\d*|\.\d+)$/.test(v) ? +v : null; }; const r2 = (n) => Math.round(n * 100) / 100;
  const base = {}; for (const k of ['qty_plan', 'unit_price']) { const l = w[k] && w[k].parentNode && w[k].parentNode.querySelector('label'); if (l) base[k] = l; }
  const show = (el, on) => { if (el && el.parentNode) el.parentNode.hidden = !on; };
  const sync = () => { const L = CALC_LBL[w.calc.value]; const rent = /^إيجار/.test(w.calc.value); show(w.bill_cycle, rent); if (w.bill_cycle && !w.bill_cycle.disabled) { if (!rent) w.bill_cycle.value = ''; else if (w.calc.value === 'إيجار شهري' && !w.bill_cycle.value) w.bill_cycle.value = 'فاتورة كل شهر'; } show(w.qty_plan, !!L); show(w.unit_price, !!L); if (L) { if (base.qty_plan) base.qty_plan.textContent = tr(L[0]) + ' *'; if (base.unit_price) base.unit_price.textContent = tr(L[1]); } };
  const toPrice = () => { if (!CALC_LBL[w.calc.value] || !w.price) return; const u = num(w.unit_price), q = num(w.qty_plan); if (u != null && q != null) w.price.value = r2(u * q); };
  { const cl = w.calc.parentNode && w.calc.parentNode.querySelector('label'); if (cl && !w.calc.disabled && !/\*/.test(cl.textContent)) cl.append(' *'); }
  w.calc.addEventListener('change', () => { sync(); if (w.calc.value === 'بالوزن (طن)' && w.tons && w.qty_plan && !w.qty_plan.value) w.qty_plan.value = w.tons.value; toPrice(); });
  if (w.unit_price) w.unit_price.addEventListener('input', toPrice);
  if (w.qty_plan) w.qty_plan.addEventListener('input', () => { if (w.calc.value === 'بالوزن (طن)' && w.tons) w.tons.value = w.qty_plan.value; toPrice(); });
  if (w.tons && w.qty_plan) w.tons.addEventListener('input', () => { if (w.calc.value === 'بالوزن (طن)') { w.qty_plan.value = w.tons.value; toPrice(); } });
  if (w.price && w.unit_price) w.price.addEventListener('input', () => { if (!CALC_LBL[w.calc.value]) return; const p = num(w.price), q = num(w.qty_plan); if (p != null && q) w.unit_price.value = r2(p / q); });
  sync();
}
const calcMissing = (w) => !!w.calc && !w.calc.disabled && !w.calc.value;
// ---------- ضريبة القيمة المضافة: الأسعار قبل الضريبة لكل العملاء، والضريبة تدخل الحساب بتأكيد الحسابات على الفاتورة النهائية فقط ----------
const VAT_BG = { 'مؤكدة': '#C6EFCE', 'بدون ضريبة': '#D9D9D9', 'لم تتأكد': '#FFE699' };
const pctLabel = (r) => `${+((+r || 0) * 100).toFixed(2)}%`;
// تأكيد أو إلغاء الضريبة على نقلة (path = operations/<code>, key = c_vat) أو فاتورة إيجار (rent_bills/<code>, vat)
async function vatSet(path, key, val, text, after) {
  if (!await askConfirm(text)) return; try { await api(path, { method: 'PUT', body: { [key]: val } }); toast(val === 'نعم' ? 'تم تأكيد الضريبة ودخلت الحساب' : val === 'لا' ? 'اتسجّلت الفاتورة بدون ضريبة' : 'رجعت الضريبة لحالة (لم تتأكد)'); invalidate(); if (after) after(); } catch (e) { fail(e); }
}
// صندوق الضريبة في حسابات النقلة
function tripVatBox(row, onChange) {
  if (!('vat_status' in row) || !row.vat_status) return null; const me = S.meta.user; const box = h('div', { class: 'tl tvat' });
  const draw = (r) => { const st = r.vat_status; const rate = r.c_vat_rate; const base = r.client_price || 0; const would = Math.round(base * (+rate || 0) * 100) / 100; const rent = !!r.rent_status; const open = r.status !== 'مقفلة مالياً';
    const reload = async () => { S.data.operations = null; let nr = r; try { nr = (await load('operations', true)).find(x => x.code === r.code) || r; } catch {} draw(nr); if (onChange) onChange(nr); };
    const P = 'operations/' + encodeURIComponent(r.code); const btn = (l, cls, val, text) => h('button', { class: 'btn sm ' + cls, onclick: () => vatSet(P, 'c_vat', val, text, reload) }, l);
    box.replaceChildren(h('h4', {}, 'ضريبة القيمة المضافة', h('span', { class: 'badge', style: 'background:' + (VAT_BG[st] || '#EDEDED') }, st)),
      h('div', { class: 'det-line calc-line' }, h('span', {}, 'الإجمالي قبل الضريبة: ', h('b', {}, moneyC(base, r.c_cur))), h('span', {}, 'النسبة: ', h('b', {}, pctLabel(rate))), r.c_vat_amt ? h('span', {}, 'الضريبة المؤكدة: ', h('b', {}, moneyC(r.c_vat_amt, r.c_cur))) : null, r.c_vat === 'نعم' && r.c_vat_by ? h('span', { class: 'muted' }, 'أكّدها ' + r.c_vat_by + (r.c_vat_at ? ' — ' + fmtDate(r.c_vat_at) : '')) : null),
      me.money && open ? h('div', { class: 'actions', style: 'justify-content:flex-start;margin-top:8px' },
        r.c_vat !== 'نعم' ? btn(rent ? 'تأكيد الضريبة على إضافات النقلة' : 'تأكيد إضافة الضريبة', 'gold', 'نعم', rent ? `تأكيد ضريبة ${pctLabel(rate)} على الإضافات اللي على النقلة ${r.code} نفسها (بياتات / عطلات / رسوم)؟ فواتير الإيجار ضريبتها بتتأكد على كل فاتورة لوحدها.` : `تأكيد إضافة ضريبة القيمة المضافة ${pctLabel(rate)} على فاتورة النقلة ${r.code}؟ الضريبة ${fmtNum(would)} ${curOf(r.c_cur)} على إجمالي ${fmtNum(base)} ${curOf(r.c_cur)}، وهتدخل كشف حساب العميل وحساب الضريبة.`) : null,
        r.c_vat === 'نعم' ? btn('إلغاء الضريبة', 'danger', 'لا', `إلغاء ضريبة القيمة المضافة من فاتورة النقلة ${r.code}؟ هتتشال من كشف حساب العميل ومن حساب الضريبة.`) : null,
        !r.c_vat ? btn('بدون ضريبة', 'ghost', 'لا', `تسجيل فاتورة النقلة ${r.code} بدون ضريبة قيمة مضافة؟`) : null) : null,
      h('small', { class: 'muted' }, rent ? 'الأسعار قبل الضريبة. في الإيجار بفاتورة كل شهر الضريبة بتتأكد على كل فاتورة إيجار من صندوق (فواتير الإيجار)، والزر هنا للإضافات اللي على النقلة نفسها.' : 'الأسعار قبل الضريبة. الضريبة اختيارية، وما بتدخلش كشف العميل ولا حساب الضريبة إلا لما الحسابات تأكدها بعد الفاتورة النهائية، وبتتحسب على إجمالي الفاتورة.')); };
  draw(row); return box;
}
// ---------- الضرايب: القيمة المضافة (مؤكدة على الفواتير وسدادها)، الخصم والتحصيل اللي خصمناه من الموردين (نورّده)، واللي خصمه العملاء علينا (رصيد لنا) ----------
const TAX_KIND = { vat: 'قيمة مضافة', out: 'خصم وتحصيل (موردين)', in: 'تسوية خصم العملاء' };
const quarterOf = (iso) => `${iso.slice(0, 4)}-Q${Math.ceil(+iso.slice(5, 7) / 3)}`;
async function taxPayDialog(d, after, tab = 'vat') {
  const L = (S.meta.lists && S.meta.lists.payment_methods) || []; const err = h('div', { class: 'err' }); const settle = tab === 'in'; const src = tab === 'vat' ? d.months : d['wht_' + tab].periods; const due = src.find(m => m.remaining > 0); const today = todayISO();
  const dt = h('input', { type: 'date', value: today }), amt = h('input', { type: 'text', inputmode: 'decimal', class: 'numin', autocomplete: 'off', value: due ? due.remaining : '' }), mt = h('select', {}, h('option', { value: '' }, '—'), L.map(o => h('option', { value: o }, o))), ref = h('input', { autocomplete: 'off' }), nt = h('textarea', { rows: 2 });
  const per = tab === 'vat' ? h('input', { type: 'month', value: due ? due.period : today.slice(0, 7) }) : tab === 'out' ? h('select', {}, [...new Set([...(due ? [due.period] : []), ...src.map(m => m.period), quarterOf(today)])].map(q => h('option', { value: q, selected: due ? q === due.period : q === quarterOf(today) }, q))) : h('input', { type: 'text', inputmode: 'numeric', class: 'numin', maxlength: 4, value: due ? due.period : today.slice(0, 4) });
  per.addEventListener('change', () => { const m = src.find(x => x.period === per.value); if (m && m.remaining > 0) amt.value = m.remaining; });
  const fld = (l, el) => h('div', { class: 'field' }, h('label', {}, l), el);
  const save = async () => { const v = arDigits(amt.value).replace(/٫/g, '.').replace(/[,٬\s]/g, ''); if (v === '' || !/^(\d+\.?\d*|\.\d+)$/.test(v) || !(+v > 0)) { err.textContent = tr('اكتب المبلغ رقم أكبر من صفر'); return; } if (!per.value) { err.textContent = tr('اختار الفترة اللي السداد عنها'); return; } if (!settle && !mt.value) { err.textContent = tr('اختر طريقة الدفع'); return; }
    try { const r = await api('tax_payments', { method: 'POST', body: { date: dt.value || today, kind: TAX_KIND[tab], period: arDigits(per.value).trim(), amount: v, method: settle ? null : mt.value, ref_no: ref.value.trim() || null, notes: nt.value.trim() || null, currency: d.currency && d.currency !== BASE_CUR ? d.currency : null } }); toast(settle ? `تم تسجيل التسوية ${r.code}` : `تم تسجيل سداد الضريبة ${r.code}`); closeModal(); invalidate(); if (after) after(); } catch (e) { err.textContent = tr(e.message); } };
  modal(tab === 'vat' ? 'سداد ضريبة القيمة المضافة' : tab === 'out' ? 'توريد ضريبة الخصم والتحصيل للمصلحة' : 'تسوية الضرائب المخصومة من العملاء',
    h('div', {}, h('p', { class: 'muted' }, settle ? 'التسوية بتستخدم رصيدنا عند المصلحة (اللي العملاء خصموه من فواتيرنا) مقابل ضريبة مستحقة علينا في الإقرار. قيد غير نقدي، ولو فيه غلط يتلغى بسبب ويتسجل غيره.' : 'السداد للمصلحة بيتخصم من رصيد حساب الضريبة ويتسجل في دفتر اليومية. لو فيه غلط: السداد يتلغى بسبب ويتسجل غيره.'),
      h('div', { class: 'grid' }, fld(settle ? 'تاريخ التسوية *' : 'تاريخ السداد *', dt), fld(tab === 'vat' ? 'عن شهر *' : tab === 'out' ? 'عن ربع السنة *' : 'عن سنة *', per), fld(settle ? 'مبلغ التسوية *' : 'المبلغ المسدد *', amt), settle ? null : fld('طريقة الدفع *', mt), fld('رقم الإيصال / الإقرار', ref), h('div', { class: 'field full' }, h('label', {}, 'ملاحظات'), nt)), err), [h('button', { class: 'btn', onclick: save }, settle ? 'حفظ التسوية' : 'حفظ السداد')], 720);
}
// تسجيل خصم ضريبي: side = 'in' العميل خصم من فاتورتنا، 'out' إحنا خصمنا من المورد. بيتسجل قيد في الحسابات وينقص رصيد الطرف
async function whtDialog(d, side, after) {
  const cl = side === 'in'; const P = (await load('parties')).filter(p => String(p.type || '').startsWith('عميل') === cl && (p.approval || 'معتمد') === 'معتمد'); const O = S.meta.entities.operations ? await load('operations') : []; const err = h('div', { class: 'err' }); const rate0 = cl ? d.wht_rates.client : d.wht_rates.supplier;
  const dt = h('input', { type: 'date', value: todayISO() }), pi = h('input', { list: 'dl_wht_p', placeholder: 'اكتب للبحث بالكود أو الاسم', autocomplete: 'off' }), oi = h('select', {}, h('option', { value: '' }, 'على الحساب (غير مربوط بنقلة)')), base = h('input', { type: 'text', inputmode: 'decimal', class: 'numin', autocomplete: 'off' }), rate = h('input', { type: 'text', inputmode: 'decimal', class: 'numin', autocomplete: 'off', value: rate0 ? String(+(rate0 * 100).toFixed(3)) : '' }), amt = h('input', { type: 'text', inputmode: 'decimal', class: 'numin', autocomplete: 'off' }), doc = h('input', { autocomplete: 'off' }), nt = h('textarea', { rows: 2 });
  const num = (el) => { const v = arDigits(el.value).replace(/٫/g, '.').replace(/[,٬\s%]/g, ''); return v !== '' && /^(\d+\.?\d*|\.\d+)$/.test(v) ? +v : null; };
  const calc = () => { const b = num(base), r = num(rate); if (b != null && r != null) amt.value = String(Math.round(b * r) / 100); }; base.addEventListener('input', calc); rate.addEventListener('input', calc);
  const fillOps = () => { const code = refCode(P, pi.value); const mine = O.filter(o => (cl ? o.client === code : o.supplier === code) && o.status !== 'ملغاة' && (cl || o.settle_status === 'معتمد للصرف' || o.settle_status === 'فواتير إيجار دورية')); oi.replaceChildren(h('option', { value: '' }, 'على الحساب (غير مربوط بنقلة)'), mine.map(o => h('option', { value: o.code }, `${o.code} — ${[o.from_place, o.to_place].filter(Boolean).join(' ← ')}`))); }; pi.addEventListener('change', fillOps);
  const fld = (l, el, hint) => h('div', { class: 'field' }, h('label', {}, l), el, hint ? h('small', { class: 'muted' }, hint) : null);
  const save = async () => { const party = refCode(P, pi.value); if (!party || !P.some(p => p.code === party)) { err.textContent = tr(cl ? 'اختار العميل' : 'اختار المورد'); return; } const a = num(amt), b = num(base), r = num(rate); if (!(a > 0)) { err.textContent = tr('اكتب مبلغ الخصم رقم أكبر من صفر'); return; }
    try { const x = await api('ledger', { method: 'POST', body: { date: dt.value || todayISO(), type: cl ? 'خصم ضريبي من عميل' : 'خصم ضريبي على مورد', party, operation: oi.value || null, net: a, wht_base: b > 0 ? b : null, wht_rate: r > 0 ? r / 100 : null, doc_no: doc.value.trim() || null, notes: nt.value.trim() || null, currency: !oi.value && d.currency && d.currency !== BASE_CUR ? d.currency : null } }); toast(`تم تسجيل الخصم الضريبي ${x.code}`); closeModal(); invalidate(); if (after) after(); } catch (e) { err.textContent = tr(e.message); } };
  modal(cl ? 'ضريبة خصمها العميل من فاتورتنا' : 'ضريبة خصمناها من المورد', h('div', {}, h('p', { class: 'muted' }, cl ? 'العميل دفع الفاتورة ناقصة ضريبة الخصم وادّانا شهادة بيها. المبلغ بينزل من رصيد العميل زي التحصيل، ويبقى رصيد لنا عند المصلحة.' : 'خصمنا الضريبة من مستحق المورد وقت السداد. المبلغ بينزل من رصيد المورد، ويبقى مستحق علينا نورّده للمصلحة.'),
    h('datalist', { id: 'dl_wht_p' }, P.map(p => h('option', { value: refLabel('parties', p) }))),
    h('div', { class: 'grid' }, fld('التاريخ *', dt), fld(cl ? 'العميل *' : 'المورد *', pi), fld('النقلة', oi, cl ? null : 'بتظهر النقلات المعتمدة للصرف بس.'), fld('قيمة الفاتورة (المبلغ الخاضع)', base), fld('نسبة الخصم %', rate, rate0 ? null : 'النسبة الافتراضية بتتحدد من الإعدادات حسب المحاسب القانوني.'), fld('مبلغ الخصم *', amt), fld(cl ? 'رقم شهادة الخصم' : 'رقم المستند / الفاتورة', doc), h('div', { class: 'field full' }, h('label', {}, 'ملاحظات'), nt)), err), [h('button', { class: 'btn', onclick: save }, 'حفظ الخصم')], 760);
}
async function pageTax(main) {
  const tu = S.taxUi || (S.taxUi = { tab: 'vat' }); const d = await api('tax' + (tu.cur ? '?cur=' + encodeURIComponent(tu.cur) : '')); const fxc = d.currency && d.currency !== BASE_CUR ? d.currency : ''; const again = () => route(); const m0 = (v) => fmtNum(v || 0, Number.isInteger(+(v || 0)) ? 0 : 2); const card = (l, v, w) => h('div', { class: 'card' + (w ? ' warn' : '') }, h('div', { class: 'n' }, v), h('div', { class: 'l' }, l));
  const ui = S.taxUi || (S.taxUi = { tab: 'vat' }); const tab = ui.tab;
  const refLink = (x) => h('a', { href: x.kind === 'فاتورة إيجار' ? '#/rent_bills/' + encodeURIComponent(x.ref) : x.kind === 'مستحق يدوي' ? '#/ledger/' + encodeURIComponent(x.ref) : '#/operations/' + encodeURIComponent(x.ref) }, h('b', { dir: 'ltr' }, x.ref));
  const th = (xs) => h('thead', {}, h('tr', {}, xs.map(x => h('th', {}, x)))); const num = (v) => h('td', { class: 'num' }, v);
  const voidPay = async (p) => { const n = await askText(`سبب إلغاء سداد الضريبة ${p.code} (السداد لا يُحذف، يفضل في السجل كملغى):`, '', { required: true }); if (n === null) return; if (!n.trim()) { toast('لازم تكتب السبب', true); return; } try { await api(`tax_payments/${encodeURIComponent(p.code)}/void`, { method: 'POST', body: { reason: n } }); toast('تم إلغاء السداد'); invalidate(); again(); } catch (e) { fail(e); } };
  const voidWht = async (x) => { const n = await askText(`سبب إلغاء قيد الخصم الضريبي ${x.code} (القيد لا يُحذف، ورصيد الطرف بيرجع زي ما كان):`, '', { required: true }); if (n === null) return; if (!n.trim()) { toast('لازم تكتب السبب', true); return; } try { await api(`ledger/${encodeURIComponent(x.code)}/void`, { method: 'POST', body: { reason: n } }); toast('تم إلغاء القيد'); invalidate(); again(); } catch (e) { fail(e); } };
  const payTable = (rows, cls, perL, none) => rows.length ? h('div', { class: 'tblin' }, h('table', { class: 'mini ' + cls }, th(['التاريخ', 'رقم السداد', perL, 'المبلغ', 'طريقة الدفع', 'رقم الإيصال / الإقرار', 'ملاحظات', '']), h('tbody', {}, rows.map(p => h('tr', { style: 'cursor:default' }, h('td', {}, fmtDate(p.date)), h('td', { dir: 'ltr' }, h('b', {}, p.code)), h('td', { dir: 'ltr' }, p.period), num(m0(p.amount)), h('td', {}, p.method || ''), h('td', {}, p.ref_no), h('td', {}, p.notes), h('td', {}, d.can.void ? h('button', { class: 'btn sm ghost', onclick: () => voidPay(p) }, 'إلغاء السداد') : null)))))) : h('div', { class: 'muted' }, none || 'لسه مفيش سداد مسجّل.');
  const chip = (k, l, n) => h('button', { class: 'chip' + (tab === k ? ' on' : ''), 'data-tab': k, onclick: () => { ui.tab = k; again(); } }, l, n ? h('span', { class: 'pill' }, n) : null);
  const head = h('div', { class: 'head' }, h('h2', {}, 'الضرايب'), h('span', { class: 'sp' }),
    tab !== 'vat' && d.can.pay ? h('button', { class: 'btn', onclick: () => whtDialog(d, tab, again) }, '+ تسجيل خصم ضريبي') : null,
    d.can.pay ? h('button', { class: 'btn' + (tab === 'vat' ? '' : ' ghost'), onclick: () => taxPayDialog(d, again, tab) }, tab === 'vat' ? '+ سداد ضريبة' : tab === 'out' ? '+ توريد للمصلحة' : '+ تسوية') : null, h('button', { class: 'btn ghost', onclick: () => window.print() }, 'طباعة / PDF'));
  const bar = h('div', { class: 'chips tax-tabs', role: 'tablist', style: 'margin-bottom:12px' }, chip('vat', 'القيمة المضافة', d.open.length), chip('out', 'خصم وتحصيل من الموردين'), chip('in', 'خصم العملاء من فواتيرنا'));
  const openRow = (x) => { const bill = x.kind === 'فاتورة إيجار'; const P = (bill ? 'rent_bills/' : 'operations/') + encodeURIComponent(x.ref), K_ = bill ? 'vat' : 'c_vat';
    return h('tr', { style: 'cursor:default' }, h('td', {}, fmtDate(x.date)), h('td', {}, refLink(x)), h('td', {}, x.kind), h('td', {}, x.party_name || ''), num(m0(x.base)), num(m0(x.would)), h('td', {}, d.can.confirm ? h('div', { class: 'actions', style: 'justify-content:flex-start;gap:6px' }, h('button', { class: 'btn sm gold', onclick: () => vatSet(P, K_, 'نعم', `تأكيد إضافة ضريبة ${pctLabel(d.rate)} على ${x.ref}؟ الضريبة ${m0(x.would)} ${curOf(d.currency)} على إجمالي ${m0(x.base)} ${curOf(d.currency)}.`, again) }, 'تأكيد الضريبة'), h('button', { class: 'btn sm ghost', onclick: () => vatSet(P, K_, 'لا', `تسجيل ${x.ref} بدون ضريبة قيمة مضافة؟`, again) }, 'بدون ضريبة')) : null)); };
  const vatBody = () => [
    h('p', { class: 'muted', style: 'margin-top:-4px' }, 'الأسعار دائماً قبل الضريبة. الضريبة اختيارية على كل فاتورة، وبتدخل هنا بس بعد ما الحسابات تأكدها على الفاتورة النهائية. الرصيد هو المستحق سداده للمصلحة، ونفس الرقم في حساب (ضريبة القيمة المضافة) في دفتر اليومية.'),
    h('div', { class: 'cards' }, card('الضريبة المؤكدة على الفواتير', m0(d.totals.vat)), card('المسدد للمصلحة', m0(d.totals.paid)), card('الرصيد المستحق للمصلحة', m0(d.totals.balance), d.totals.balance > 0), card('نسبة الضريبة الحالية', pctLabel(d.rate)), card('فواتير نهائية لم تتأكد ضريبتها', d.open.length, d.open.length > 0)),
    h('div', { class: 'panel' }, h('h4', {}, 'الضريبة حسب الشهر'), d.months.length ? h('div', { class: 'tblin' }, h('table', { class: 'mini tax-m' }, th(['الشهر', 'عدد الفواتير', 'قيمة الفواتير قبل الضريبة', 'الضريبة المؤكدة', 'المسدد عن الشهر', 'المتبقي']), h('tbody', {}, d.months.map(m => h('tr', { style: 'cursor:default' }, h('td', { dir: 'ltr' }, h('b', {}, m.period)), num(m.n), num(m0(m.base)), num(m0(m.vat)), num(m0(m.paid)), h('td', { class: 'num' }, h('b', { style: m.remaining > 0 ? 'color:#B42318' : '' }, m0(m.remaining)))))))) : h('div', { class: 'muted' }, 'لسه مفيش ضريبة مؤكدة على أي فاتورة.')),
    d.open.length ? h('div', { class: 'panel' }, h('h4', {}, `فواتير نهائية لم تتأكد ضريبتها (${d.open.length})`), h('p', { class: 'muted', style: 'margin:0 0 8px' }, 'نقلات اتسلّمت وفواتير إيجار معتمدة، ولسه محدش قرر: بضريبة ولا بدون. مش داخلة حساب الضريبة لحد ما تتأكد.'), h('div', { class: 'tblin' }, h('table', { class: 'mini tax-o' }, th(['التاريخ', 'المرجع', 'النوع', 'العميل', 'الإجمالي قبل الضريبة', 'الضريبة لو اتأكدت', '']), h('tbody', {}, d.open.map(openRow))))) : null,
    h('div', { class: 'panel' }, h('h4', {}, `سداد الضريبة للمصلحة (${d.payments.length})`), payTable(d.payments, 'tax-p', 'عن شهر')),
    h('div', { class: 'panel' }, h('h4', {}, `الفواتير اللي عليها ضريبة مؤكدة (${d.totals.invoices})`), d.items.length ? h('div', { class: 'tblin' }, h('table', { class: 'mini tax-i' }, th(['تاريخ الضريبة', 'المرجع', 'النوع', 'العميل', 'الإجمالي قبل الضريبة', 'النسبة', 'الضريبة']), h('tbody', {}, d.items.map(x => h('tr', { style: 'cursor:default' }, h('td', {}, fmtDate(x.date)), h('td', {}, refLink(x), x.operation && x.operation !== x.ref ? h('small', { class: 'muted', dir: 'ltr' }, ' ' + x.operation) : null), h('td', {}, x.kind), h('td', {}, x.party_name || ''), num(m0(x.base)), num(pctLabel(x.rate)), h('td', { class: 'num' }, h('b', {}, m0(x.vat)))))))) : h('div', { class: 'muted' }, 'لسه مفيش ضريبة مؤكدة على أي فاتورة.'))];
  const whtBody = (side) => { const w = d['wht_' + side]; const out = side === 'out'; const rate = out ? d.wht_rates.supplier : d.wht_rates.client;
    return [h('p', { class: 'muted', style: 'margin-top:-4px' }, out ? 'ضريبة الخصم والتحصيل اللي بنخصمها من مستحقات الموردين وقت السداد. بتنزل من رصيد المورد، وبتفضل مستحقة علينا لحد ما نورّدها للمصلحة كل ربع سنة.' : 'ضريبة الخصم اللي العميل بيخصمها من فاتورتنا ويدّينا بيها شهادة. بتنزل من رصيد العميل زي التحصيل، وبتفضل رصيد لنا عند المصلحة لحد ما نسوّيها في الإقرار.'),
      h('div', { class: 'cards' }, card(out ? 'المخصوم من الموردين' : 'المخصوم من فواتيرنا', m0(w.totals.tax)), card(out ? 'المورَّد للمصلحة' : 'اللي اتسوّى', m0(w.totals.paid)), card(out ? 'المستحق توريده للمصلحة' : 'رصيدنا عند المصلحة', m0(w.totals.balance), out && w.totals.balance > 0), card('عدد قيود الخصم', w.totals.n), card('النسبة الافتراضية', rate ? pctLabel(rate) : 'غير محددة')),
      h('div', { class: 'panel' }, h('h4', {}, out ? 'الخصم حسب ربع السنة' : 'الخصم حسب السنة'), w.periods.length ? h('div', { class: 'tblin' }, h('table', { class: 'mini wht-m' }, th([out ? 'ربع السنة' : 'السنة', 'عدد القيود', 'المبالغ الخاضعة', 'الضريبة المخصومة', out ? 'المورَّد' : 'اللي اتسوّى', 'المتبقي']), h('tbody', {}, w.periods.map(m => h('tr', { style: 'cursor:default' }, h('td', { dir: 'ltr' }, h('b', {}, m.period)), num(m.n), num(m0(m.base)), num(m0(m.tax)), num(m0(m.paid)), h('td', { class: 'num' }, h('b', { style: out && m.remaining > 0 ? 'color:#B42318' : '' }, m0(m.remaining)))))))) : h('div', { class: 'muted' }, 'لسه مفيش خصم ضريبي مسجّل.')),
      h('div', { class: 'panel' }, h('h4', {}, `${out ? 'قيود الخصم من الموردين' : 'قيود خصم العملاء'} (${w.totals.n})`), w.items.length ? h('div', { class: 'tblin' }, h('table', { class: 'mini wht-i' }, th(['التاريخ', 'رقم القيد', out ? 'المورد' : 'العميل', 'رقم التسجيل الضريبي', 'النقلة', 'المبلغ الخاضع', 'النسبة', 'الضريبة المخصومة', out ? 'رقم المستند' : 'رقم شهادة الخصم', '']), h('tbody', {}, w.items.map(x => h('tr', { style: 'cursor:default' }, h('td', {}, fmtDate(x.date)), h('td', { dir: 'ltr' }, h('a', { href: '#/ledger/' + encodeURIComponent(x.code) }, h('b', {}, x.code))), h('td', {}, x.party_name || x.party), h('td', { dir: 'ltr' }, x.tax_no || ''), h('td', { dir: 'ltr' }, x.operation ? h('a', { href: '#/operations/' + encodeURIComponent(x.operation) }, x.operation) : ''), num(x.base != null ? m0(x.base) : ''), num(x.rate != null ? pctLabel(x.rate) : ''), h('td', { class: 'num' }, h('b', {}, m0(x.amount))), h('td', {}, x.doc_no), h('td', {}, d.can.void ? h('button', { class: 'btn sm ghost', onclick: () => voidWht(x) }, 'إلغاء القيد') : null)))))) : h('div', { class: 'muted' }, 'لسه مفيش خصم ضريبي مسجّل.')),
      h('div', { class: 'panel' }, h('h4', {}, `${out ? 'التوريد للمصلحة' : 'التسويات'} (${w.payments.length})`), payTable(w.payments, 'wht-p', out ? 'عن ربع السنة' : 'عن سنة', out ? 'لسه مفيش توريد مسجّل.' : 'لسه مفيش تسوية مسجّلة.'))]; };
  main.replaceChildren(head, bar, curTabs(d, (c) => { tu.cur = c === BASE_CUR ? '' : c; again(); }), fxc ? h('div', { class: 'asst-chk warn' }, h('span', {}, 'حساب ضرايب عملة ', h('b', {}, fxc), '. كل عملة حسابها لوحدها من غير تحويل.')) : null, ...(tab === 'vat' ? vatBody() : whtBody(tab)).filter(Boolean));
}
// ---------- الإيجار الطويل: فاتورة كل شهر للعميل والمورد ----------
const RB_BG = { 'معتمدة': '#C6EFCE', 'بانتظار الاعتماد': '#FFE699', 'مرفوضة': '#F8CBAD', 'ملغاة': '#BFBFBF' };
const RENT_BG = { 'فاتورة مستحقة': '#F8CBAD', 'فاتورة بانتظار الاعتماد': '#FFE699', 'مفوتر': '#C6EFCE', 'لم تبدأ الفوترة': '#D9D9D9' };
const rentPeriod = (b) => `${fmtDate(b.from_date || b.from)} ← ${fmtDate(b.to_date || b.to)}`;
// قرارات فاتورة الإيجار (اعتماد / رفض / إلغاء): لمدير الحسابات ومدير النظام
async function rentDecide(b, act, after) {
  let body = {};
  if (act === 'approve') { if (!await askConfirm(`اعتماد فاتورة الإيجار ${b.code} عن الفترة ${rentPeriod(b)}؟ هتدخل كشف حساب العميل ومستحق المورد، والسعر يتثبّت عليها.`)) return; }
  else { const n = await askText(act === 'reject' ? 'سبب رفض الفاتورة:' : 'سبب إلغاء الفاتورة (الفاتورة لا تُحذف، تفضل في السجل كملغاة):', '', { required: true }); if (n === null) return; if (!n.trim()) { toast('لازم تكتب السبب', true); return; } body = { reason: n, note: n }; }
  try { await api(`rent_bills/${encodeURIComponent(b.code)}/${act}`, { method: 'POST', body }); toast(act === 'approve' ? 'تم اعتماد فاتورة الإيجار ودخلت الحساب' : act === 'reject' ? 'تم رفض الفاتورة' : 'تم إلغاء الفاتورة'); invalidate(); loadPills(true).catch(() => {}); if (after) after(); } catch (e) { fail(e); }
}
// فاتورة الإيجار المطبوعة: نسخة العميل (بالضريبة) أو مستخلص المورد عن الفترة
async function rentInvoiceDoc(b, side) {
  const [ops, parties] = await Promise.all([load('operations').catch(() => []), load('parties').catch(() => [])]); const o = ops.find(x => x.code === b.operation) || {}; const s = S.meta.settings; const cl = side === 'client';
  const p = parties.find(x => x.code === (cl ? o.client : o.supplier)) || {}; const name = cl ? (b.client_name || p.name || '') : (b.supplier_name || p.name || ''); const title = cl ? 'فاتورة إيجار' : 'مستخلص إيجار للمورد'; const unit = b.unit || '';
  const rate = cl ? b.c_rate : b.s_rate, total = cl ? b.c_total : b.s_total, net = rate != null ? Math.round(rate * b.qty * 100) / 100 : null; const dcur = cl ? (b.c_cur || o.c_cur) : (b.s_cur || o.s_cur);
  printSheet(`${title} — ${b.code}`, h('div', { class: 'doc' }, docHead(title, b.code, b.date),
    h('table', { class: 'doc-tb' }, h('tbody', {}, h('tr', {}, h('th', {}, cl ? 'المؤجِّر (الناقل)' : 'الشركة'), h('th', {}, cl ? 'العميل' : 'المورد')), h('tr', {}, h('td', {}, h('b', {}, s.company_name), [s.company_address, s.company_tax_id ? 'رقم التسجيل الضريبي: ' + s.company_tax_id : '', s.company_cr ? 'سجل تجاري: ' + s.company_cr : ''].filter(Boolean).map(x => h('div', {}, x))),
      h('td', {}, h('b', {}, name), [p.contact ? 'المسؤول: ' + p.contact : '', p.phone ? 'ت: ' + p.phone : '', p.address, p.national_id ? 'رقم قومي / سجل تجاري: ' + p.national_id : ''].filter(Boolean).map(x => h('div', {}, x)))))),
    docRow([['رقم النقلة (عقد الإيجار)', b.operation], ['الشاحنة', b.plate], ['السائق', b.driver_name], ['الموقع / خط السير', b.route]]),
    docRow([['الفترة من', fmtDate(b.from_date)], ['إلى', fmtDate(b.to_date)], [`الكمية (${tr(unit)})`, fmtNum(b.qty)], [`سعر ال${unit} (${curOf(dcur)})`, rate != null ? fmtNum(rate) : '']]),
    cl ? docRow([['قيمة الإيجار', net != null ? fmtNum(net) : ''], ...(total != null && net != null && total !== net ? [['عمولة', fmtNum(Math.round((total - net) * 100) / 100)]] : []), ['الإجمالي قبل الضريبة', total != null ? fmtNum(total) : ''], ['ضريبة القيمة المضافة', b.c_vat ? fmtNum(b.c_vat) : 'لا يوجد'], ['الإجمالي المستحق', b.c_inv != null ? fmtNum(b.c_inv) + curSfx(dcur) : ''], ['تاريخ الاستحقاق', b.c_due ? fmtDate(b.c_due) : '']])
      : docRow([['قيمة الإيجار المستحقة للمورد', total != null ? fmtNum(total) + curSfx(dcur) : ''], ['الحالة', b.state]]),
    docRow([['رقم الفاتورة الضريبية / المستند', b.doc_no], ['ملاحظات', b.notes]]),
    docSign(cl ? [['الشركة', s.company_name], ['العميل', name]] : [['الشركة', s.company_name], ['المورد', name]])));
}
const rentPrintBtns = (b, cls = 'btn sm ghost') => { const me = S.meta.user; return [me.finance && b.c_inv != null ? h('button', { class: cls, onclick: () => rentInvoiceDoc(b, 'client') }, 'طباعة فاتورة العميل') : null, me.sees_supplier && b.s_total != null ? h('button', { class: cls, onclick: () => rentInvoiceDoc(b, 'supplier') }, 'طباعة مستخلص المورد') : null]; };
// صندوق فواتير الإيجار على النقلة: الفترات المتفوترة، الفترة التالية المقترحة، التسجيل والاعتماد
function tripRentBox(row) {
  if (!row.rent_status || !S.meta.entities.rent_bills) return null; const box = h('div', { class: 'tl trent' }, h('h4', {}, 'فواتير الإيجار (فاتورة كل شهر)'), h('div', { class: 'muted' }, 'جاري التحميل…'));
  const draw = async () => { let d; try { d = await api('rent/' + encodeURIComponent(row.code)); } catch (e) { box.replaceChildren(h('h4', {}, 'فواتير الإيجار (فاتورة كل شهر)'), h('div', { class: 'err' }, tr(e.message))); return; }
    const u = d.unit; const q = (v) => `${fmtNum(+v || 0)} ${tr(u)}`; const nx = d.next; const msg = h('small', { class: 'err' }); const again = () => { S.data.operations = null; draw(); };
    const fr = h('input', { type: 'date', value: nx ? nx.from : '', 'aria-label': 'من تاريخ' }), to = h('input', { type: 'date', value: nx ? nx.to : '', 'aria-label': 'إلى تاريخ' }), qty = h('input', { type: 'text', inputmode: 'decimal', class: 'numin', autocomplete: 'off', value: nx ? nx.qty : '', 'aria-label': 'الكمية' }), dt = h('input', { type: 'date', value: nx && nx.to <= todayISO() ? nx.to : todayISO(), 'aria-label': 'تاريخ الفاتورة' });
    const save = async () => { const v = arDigits(qty.value).replace(/٫/g, '.').replace(/[,٬\s]/g, ''); if (!fr.value || !to.value) { msg.textContent = tr('اكتب بداية الفترة ونهايتها'); return; } if (v === '' || !/^(\d+\.?\d*|\.\d+)$/.test(v) || !(+v > 0)) { msg.textContent = tr('اكتب الكمية رقم أكبر من صفر'); return; }
      try { const r = await api('rent_bills', { method: 'POST', body: { operation: row.code, from_date: fr.value, to_date: to.value, qty: v, date: dt.value || todayISO() } }); toast(d.can.approve ? `تم تسجيل فاتورة الإيجار ${r.code} ودخلت الحساب` : `تم تسجيل فاتورة الإيجار ${r.code} — بانتظار اعتماد الحسابات`); invalidate(); loadPills(true).catch(() => {}); draw(); } catch (e) { msg.textContent = tr(e.message); } };
    const st = d.status; const line = (b) => { const off = b.state === 'ملغاة' || b.state === 'مرفوضة';
      return h('div', { class: 'cl-r' + (off ? ' off' : '') }, h('a', { href: '#/rent_bills/' + encodeURIComponent(b.code), onclick: () => closeModal() }, h('b', { dir: 'ltr' }, b.code)), h('span', {}, rentPeriod(b)), h('b', {}, q(b.qty)), h('span', { class: 'badge', style: 'background:' + (RB_BG[b.state] || '#EDEDED') }, b.state),
        'c_inv' in b && b.c_inv != null ? h('span', {}, 'العميل: ', h('b', {}, moneyC(b.c_inv, b.c_cur || row.c_cur))) : null, 's_total' in b && b.s_total != null ? h('span', {}, 'المورد: ', h('b', {}, moneyC(b.s_total, b.s_cur || row.s_cur))) : null, b.state === 'مرفوضة' && b.review_note ? h('span', { class: 'muted' }, b.review_note) : null, b.state === 'ملغاة' && b.void_reason ? h('span', { class: 'muted' }, b.void_reason) : null,
        h('span', { class: 'sp' }), b.state === 'بانتظار الاعتماد' && d.can.approve ? [h('button', { class: 'btn sm gold', onclick: () => rentDecide(b, 'approve', again) }, 'اعتماد'), h('button', { class: 'btn sm danger', onclick: () => rentDecide(b, 'reject', again) }, 'رفض')] : null, b.state === 'معتمدة' && 'vat' in b ? (b.vat === 'نعم' ? h('span', { class: 'badge', style: 'background:#C6EFCE' }, 'بضريبة') : S.meta.user.money ? h('button', { class: 'btn sm gold', onclick: () => vatSet('rent_bills/' + encodeURIComponent(b.code), 'vat', 'نعم', `تأكيد إضافة ضريبة القيمة المضافة على فاتورة الإيجار ${b.code}؟ هتتحسب على إجمالي الفاتورة (${moneyC(b.c_total, b.c_cur || row.c_cur)}) وتدخل كشف العميل وحساب الضريبة.`, again) }, 'تأكيد الضريبة') : h('span', { class: 'badge', style: 'background:#FFE699' }, b.vat === 'لا' ? 'بدون ضريبة' : 'الضريبة لم تتأكد')) : null,
        b.state === 'معتمدة' ? rentPrintBtns(b) : null, b.state === 'معتمدة' && d.can.approve ? h('button', { class: 'btn sm ghost', onclick: () => rentDecide(b, 'void', again) }, 'إلغاء الفاتورة') : null); };
    box.replaceChildren(h('h4', {}, 'فواتير الإيجار (فاتورة كل شهر)', st ? h('span', { class: 'badge', style: 'background:' + (RENT_BG[st] || '#EDEDED') }, st) : null),
      h('div', { class: 'det-line calc-line' }, h('b', {}, 'طريقة الحساب'), h('span', {}, d.calc), d.plan != null ? h('span', {}, 'المتفق عليه: ', h('b', {}, q(d.plan))) : null, h('span', {}, 'المفوتر والمعتمد: ', h('b', {}, q(d.billed))), d.until ? h('span', {}, 'مفوتر حتى: ', h('b', {}, fmtDate(d.until))) : null),
      d.bills.length ? h('div', { class: 'cl-rows' }, d.bills.map(line)) : h('div', { class: 'muted' }, 'لسه مفيش فواتير إيجار على النقلة. حساب العميل والمورد بيبدأ مع أول فاتورة معتمدة.'),
      d.can.record && nx ? h('div', { class: 'att-up' }, h('label', { class: 'det-f' }, h('small', {}, 'من تاريخ'), fr), h('label', { class: 'det-f' }, h('small', {}, 'إلى تاريخ'), to), h('label', { class: 'det-f' }, h('small', {}, `${tr('الكمية')} (${tr(u)})`), qty), h('label', { class: 'det-f' }, h('small', {}, 'تاريخ الفاتورة'), dt), h('button', { class: 'btn sm', onclick: save }, 'تسجيل فاتورة الفترة'), msg) : null,
      h('small', { class: 'muted' }, !nx && d.can.record ? 'الإيجار اتفوتر لحد آخره. مفيش فترة تانية مستحقة.' : d.can.approve ? 'الفترة المقترحة شهر من آخر فترة متفوترة. شهر كامل = 1، وجزء الشهر = الأيام ÷ 30 (تقدر تعدّل الكمية لو فيه أيام عطل). اللي بتسجّله بيتعتمد على طول ويدخل كشف العميل ومستحق المورد.' : 'الفترة المقترحة شهر من آخر فترة متفوترة. شهر كامل = 1، وجزء الشهر = الأيام ÷ 30 (تقدر تعدّل الكمية لو فيه أيام عطل). الفاتورة بتتبعت لمدير الحسابات، وبعد اعتمادها تدخل كشف العميل ومستحق المورد.')); };
  draw(); return box;
}
// ---------- النقلة: الكمية الفعلية بعد التحميل. الأوبريشن يسجل، ومدير التشغيل أو مدير الحسابات أو الإدارة يعتمد، وبعدها تدخل الفاتورة ----------
function tripQtyBox(row) {
  if (!row.qty_status) return null; const me = S.meta.user; const ent = S.meta.entities.operations; const boss = !!((me.approves && (me.approves.all || me.approves.operations)) || me.money_boss);
  const fT = ent.fields.find(f => f.k === 'tons'); const open = !['ملغاة', 'مقفلة مالياً'].includes(row.status) && row.settle_status !== 'معتمد للصرف';
  const box = h('div', { class: 'tl tqty' }); const L = CALC_LBL[row.calc] || ['', '', '']; const u = L[2]; const q = (v) => `${fmtNum(+v || 0)} ${tr(u)}`;
  const draw = (r) => { const st = r.qty_status; const canRec = !!(fT && fT.editable) && open && (st !== 'معتمدة' || boss);
    const inp = h('input', { type: 'text', inputmode: 'decimal', class: 'numin', autocomplete: 'off', value: r.tons == null ? '' : r.tons, placeholder: r.qty_plan != null ? String(r.qty_plan) : '', 'aria-label': 'الكمية الفعلية بعد التحميل' }), msg = h('small', { class: 'err' });
    const reload = async () => { S.data.operations = null; let nr = r; try { nr = (await load('operations', true)).find(x => x.code === r.code) || r; } catch {} draw(nr); loadPills().catch(() => {}); };
    const save = async () => { const v = arDigits(inp.value).replace(/٫/g, '.').replace(/[,٬\s]/g, ''); if (v === '' || !/^(\d+\.?\d*|\.\d+)$/.test(v) || !(+v > 0)) { msg.textContent = tr('اكتب الكمية الفعلية رقم أكبر من صفر'); return; }
      try { await api(`operations/${encodeURIComponent(r.code)}`, { method: 'PUT', body: { tons: v } }); toast(boss ? 'تم تسجيل الكمية الفعلية ودخلت حساب النقلة' : 'تم تسجيل الكمية الفعلية — بانتظار الاعتماد'); reload(); } catch (e) { msg.textContent = tr(e.message); } };
    const decide = (act) => async () => { let note = ''; if (act === 'reject') { note = await askText('سبب رفض الكمية:', '', { required: true }); if (note === null) return; if (!note.trim()) { toast('لازم تكتب السبب', true); return; } } else if (!await askConfirm(`اعتماد الكمية الفعلية للنقلة ${r.code} (${q(r.tons)})؟ هتدخل فاتورة العميل وحساب المورد.`)) return;
      try { await api(`operations/${encodeURIComponent(r.code)}/quantity/${act}`, { method: 'POST', body: { note } }); toast(act === 'approve' ? 'تم اعتماد الكمية الفعلية' : 'تم رفض الكمية'); reload(); } catch (e) { fail(e); } };
    box.replaceChildren(h('h4', {}, 'الكمية الفعلية بعد التحميل', h('span', { class: 'badge', style: 'background:' + (QTY_BG[st] || '#EDEDED') }, st)),
      h('div', { class: 'det-line calc-line' }, h('b', {}, 'طريقة الحساب'), h('span', {}, r.calc), r.qty_plan != null ? h('span', {}, 'المتفق عليه قبل التحميل: ', h('b', {}, q(r.qty_plan))) : null, r.tons != null ? h('span', {}, 'الفعلي بعد التحميل: ', h('b', {}, q(r.tons))) : null, r.qty != null ? h('span', {}, 'المحتسب في الحساب الآن: ', h('b', {}, q(r.qty))) : null, 's_calc' in r && r.s_calc ? h('span', {}, 'المورد: ', h('span', {}, r.s_calc)) : null),
      st === 'بانتظار الاعتماد' ? h('div', { class: 'cl-rows' }, h('div', { class: 'cl-r' }, h('b', {}, q(r.tons)), r.qty_by ? h('span', { class: 'muted' }, 'سجّلها ' + r.qty_by) : null, h('span', { class: 'sp' }), boss ? [h('button', { class: 'btn sm gold', onclick: decide('approve') }, 'اعتماد'), h('button', { class: 'btn sm danger', onclick: decide('reject') }, 'رفض')] : h('span', { class: 'muted' }, 'مستنية الاعتماد'))) : null,
      st === 'مرفوضة' && r.qty_review_note ? h('div', { class: 'err' }, 'سبب الرفض: ', r.qty_review_note) : null,
      canRec ? h('div', { class: 'att-up' }, h('label', { class: 'det-f' }, h('small', {}, `${tr('الكمية الفعلية بعد التحميل')} (${tr(u)})`), inp), h('button', { class: 'btn sm', onclick: save }, r.tons != null ? 'تعديل الكمية الفعلية' : 'تسجيل الكمية الفعلية'), msg) : null,
      h('small', { class: 'muted' }, st === 'معتمدة' ? (boss ? 'الكمية معتمدة وداخلة في الحساب. تعديلك بيتعتمد على طول.' : 'الكمية معتمدة وداخلة في الحساب. تعديلها لمدير التشغيل أو مدير الحسابات أو الإدارة.') : boss ? 'اللي بتسجّله بيتعتمد على طول ويدخل فاتورة العميل وحساب المورد. قبل كده الحساب تقديري بالكمية المتفق عليها.' : 'الحساب تقديري بالكمية المتفق عليها لحد ما الكمية الفعلية تتسجل وتتعتمد من مدير التشغيل أو مدير الحسابات.')); };
  draw(row); return box;
}
// ---------- تسجيل المركبات: قاطرة فقط / شاحنة كاملة (قاطرة + مقطورة) / مقطورة فقط ----------
// خانات المقطورة الجديدة: بتتسجل بكود مقطورة تلقائي وتتربط بنفس القاطرة، بمورد القاطرة، وتتفصل بعدين لو لزم
function trailerFields() {
  const E = S.meta.entities.trailers; const opt = (k) => ((E.fields.find(f => f.k === k) || {}).opts) || []; const owners = (S.data.parties || []).filter(p => p.type === 'مالك فرد');
  const w = { plate: h('input', { autocomplete: 'off', placeholder: 'مثال: ن ق ل 4521' }), type: h('select', {}, h('option', { value: '' }, '—'), opt('type').map(o => h('option', { value: o }, o))), tons: h('input', { type: 'text', inputmode: 'decimal', class: 'numin', autocomplete: 'off' }), axles: h('input', { type: 'text', inputmode: 'numeric', class: 'numin', autocomplete: 'off' }), license_exp: h('input', { type: 'date' }), owner: h('input', { list: 'dl_ntl_owner', placeholder: 'اكتب للبحث بالكود أو الاسم', autocomplete: 'off' }) };
  const fld = (l, el) => h('div', { class: 'field' }, h('label', {}, l), el);
  const node = h('div', { class: 'grid ntl-grid' }, fld('لوحة المقطورة *', w.plate), fld('نوع المقطورة', w.type), fld('حمولة المقطورة (طن)', w.tons), fld('عدد المحاور', w.axles), fld('انتهاء ترخيص المقطورة', w.license_exp), h('div', { class: 'field' }, h('label', {}, 'مالك المقطورة (اختياري)'), w.owner, h('datalist', { id: 'dl_ntl_owner' }, owners.map(r => h('option', { value: refLabel('parties', r) }))), h('small', { class: 'muted' }, 'لو سيبتها فاضية بياخد مالك القاطرة.')));
  const read = () => { const n = (el, l) => { const v = arDigits(el.value).replace(/٫/g, '.').replace(/[,٬\s]/g, ''); if (v !== '' && !/^(\d+\.?\d*|\.\d+)$/.test(v)) throw new Error(`${l}: اكتب رقم صحيح (أرقام فقط، بدون سالب أو حروف)`); return v; };
    if (!w.plate.value.trim()) throw new Error('اكتب رقم لوحة المقطورة'); const o = { plate: w.plate.value.trim() }; if (w.type.value) o.type = w.type.value; const t = n(w.tons, 'حمولة المقطورة (طن)'), a = n(w.axles, 'عدد المحاور'); if (t) o.tons = t; if (a) o.axles = a; if (w.license_exp.value) o.license_exp = w.license_exp.value; const ow = refCode(owners, w.owner.value); if (ow) o.owner = ow; return o; };
  return { node, read, focus: () => { try { w.plate.focus(); } catch {} } };
}
async function addTrailerDialog(truck) {
  await load('parties').catch(() => {}); const tf = trailerFields(); const err = h('div', { class: 'err' });
  const save = async () => { try { const r = await api('trucks/' + encodeURIComponent(truck.code), { method: 'PUT', body: { new_trailer: tf.read() } }); toast('تم تسجيل المقطورة وربطها بالقاطرة'); closeModal(); invalidate(); route(); return r; } catch (e) { err.textContent = tr(e.message); } };
  modal(`إضافة مقطورة — ${truck.code} (${truck.head_plate})`, h('div', {}, h('p', { class: 'muted' }, 'المقطورة هتاخد كود مقطورة تلقائي وتتربط بالقاطرة دي، بنفس المورد. تقدر تفصلها بعدين من زر (فصل المقطورة).'), tf.node, err), [h('button', { class: 'btn', onclick: save }, 'حفظ المقطورة')], 720); setTimeout(tf.focus, 50);
}
async function unlinkTrailer(truck) {
  if (!await askConfirm(`فصل المقطورة ${truck.trailer} (${truck.trailer_plate || ''}) عن القاطرة ${truck.code} (${truck.head_plate})؟ المقطورة هتفضل مسجّلة في المقطورات وتقدر تربطها بأي قاطرة.`)) return;
  try { await api('trucks/' + encodeURIComponent(truck.code), { method: 'PUT', body: { trailer: null } }); toast('تم فصل المقطورة عن القاطرة'); closeModal(); invalidate(); route(); } catch (e) { fail(e); }
}
// شريط نوع التسجيل فوق نموذج المركبة الجديدة + قسم المقطورة للشاحنة الكاملة. يرجّع { node, apply(body), done(res) }
function vehicleSetup(key, inputs, presets) {
  let kind = key === 'trailers' ? 'trailer' : (presets && presets.kind === 'full' ? 'full' : 'head'); let fresh = false; const canTl = !!(S.meta.entities.trailers && S.meta.entities.trailers.can.create);
  const tlField = inputs.trailer ? inputs.trailer.parentNode : null; const tf = canTl && key === 'trucks' ? trailerFields() : null;
  const go = (k) => { if (k === kind) return; if ((k === 'trailer') !== (key === 'trailers')) { closeModal(); location.hash = k === 'trailer' ? '#/trailers/new' : '#/trucks/new?kind=' + k; return; } kind = k; paint(); };
  const bar = h('div', { class: 'chips veh-kind', role: 'tablist' }); const sec = h('div', { class: 'veh-tl' });
  const paint = () => { bar.replaceChildren(h('b', {}, 'نوع التسجيل:'), ...[['head', 'قاطرة فقط'], ['full', 'شاحنة كاملة (قاطرة + مقطورة)'], ['trailer', 'مقطورة فقط']].filter(([k]) => k !== 'trailer' || canTl || key === 'trailers').map(([k, l]) => h('button', { type: 'button', class: 'chip' + (kind === k ? ' on' : ''), 'data-kind': k, onclick: () => go(k) }, l)));
    if (key !== 'trucks') { sec.replaceChildren(); return; } if (tlField) tlField.hidden = kind !== 'full' || fresh;
    sec.hidden = kind !== 'full'; if (kind !== 'full') { sec.replaceChildren(); return; }
    sec.replaceChildren(h('h4', {}, 'المقطورة'), fresh ? [h('p', { class: 'muted' }, 'المقطورة الجديدة هتاخد كود مقطورة تلقائي وتتربط بنفس القاطرة، بنفس المورد. تقدر تفصلهم بعدين.'), tf.node, h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { fresh = false; paint(); } }, 'إلغاء — اختار مقطورة مسجّلة')]
      : [h('p', { class: 'muted' }, 'اكتب كود المقطورة أو رقم لوحتها في خانة (المقطورة المربوطة) لو مسجّلة قبل كده، أو سجّل مقطورة جديدة:'), tf ? h('button', { type: 'button', class: 'btn gold sm', 'data-act': 'new-trailer', onclick: () => { fresh = true; if (inputs.trailer) inputs.trailer.querySelector('input').value = ''; paint(); tf.focus(); } }, '+ إضافة مقطورة') : null]); };
  paint();
  return { bar, sec, apply(body) { if (key !== 'trucks') return; if (kind !== 'full') { delete body.trailer; return; } if (fresh) { delete body.trailer; body.new_trailer = tf.read(); } else if (!body.trailer) throw new Error('شاحنة كاملة: اكتب المقطورة المربوطة (كود أو رقم لوحة) أو اضغط (إضافة مقطورة)'); },
    done(res) { return res && res.trailer ? `تم الحفظ — القاطرة ${res.code} والمقطورة ${res.trailer}` : null; } };
}
// ---------- إسناد سيارة لأمر الشغل: السائق أولاً، ثم الشاحنة (القاطرة + المقطورة المربوطة بيها)، وبيانات الشحنة من أمر الشغل ----------
async function assignDialog(offerCode, opts = {}) {
  if (!offerCode) { toast('اختار العرض (الطلب) الأول', true); return; }
  let d; try { d = await api('match?all=1&offer=' + encodeURIComponent(offerCode)); } catch (e) { return fail(e); }
  const o = d.offer; let drv = null, trk = null, busy = false; const err = h('div', { class: 'err' }); const date = h('input', { type: 'date', value: todayISO(), 'aria-label': 'تاريخ بدء التشغيل' });
  const drvIn = h('input', { list: 'dl_asg_drv', placeholder: 'اكتب اسم السائق أو كوده أو موبايله', autocomplete: 'off', 'aria-label': 'السائق' }); const drvInfo = h('div', { class: 'asg-info' }), trkBox = h('div', { class: 'asg-trk' }), pick = h('div', { class: 'asg-pick' }); const flt = h('input', { type: 'search', placeholder: 'بحث برقم القاطرة أو المقطورة أو المورد…' });
  const findDrv = () => { const t = drvIn.value.trim(); if (!t) return null; const c = t.split(' — ')[0].trim(); const hit = d.drivers.find(x => x.code === c); if (hit) return hit; const k = refKey(t); const m = d.drivers.filter(x => refKey(x.name) === k || (x.phone && refKey(x.phone) === k)); return m.length === 1 ? m[0] : null; };
  const unit = (c) => [h('span', {}, 'القاطرة: ', h('b', {}, c.plate), ' ', h('small', { class: 'muted', dir: 'ltr' }, c.truck)), c.trailer ? h('span', {}, ' + ', 'المقطورة: ', h('b', {}, c.trailer_plate), c.trailer_type ? h('small', { class: 'muted' }, ' ' + c.trailer_type) : null) : h('span', { class: 'muted' }, ' — ', 'من غير مقطورة مربوطة')];
  const drawPick = () => { pick.replaceChildren(trk ? h('div', { class: 'asst-chk ok' }, h('div', {}, 'السائق: ', h('b', {}, drv.name)), h('div', { class: 'asg-unit' }, unit(trk)), h('div', { class: 'muted' }, [trk.type, trk.tons ? trk.tons + ' طن' : '', trk.dims || '', trk.supplier_name ? 'المورد: ' + trk.supplier_name : ''].filter(Boolean).join(' • '))) : null); };
  const drawTrucks = () => { if (!drv) { trkBox.replaceChildren(h('div', { class: 'panel muted' }, 'اختار السائق الأول، وبعدها تظهر الشاحنات المتاحة (القاطرة والمقطورة المربوطة بيها).')); return; }
    const q = refKey(flt.value); const list = d.candidates.filter(c => !q || [c.plate, c.trailer_plate, c.supplier_name, c.truck].some(v => v && refKey(v).includes(q))).sort((a, b) => (b.truck === drv.last_truck) - (a.truck === drv.last_truck));
    trkBox.replaceChildren(d.candidates.length > 6 ? flt : null, list.length ? h('div', { class: 'mt-list' }, list.slice(0, 30).map(c => h('div', { class: 'mt-c' + (trk && trk.truck === c.truck ? ' best' : ''), 'data-truck': c.truck },
      h('div', { class: 'mt-h asg-unit' }, unit(c), h('span', { class: 'sp' }), h('span', { class: 'mt-s', title: 'درجة المطابقة من 100' }, c.score)),
      h('div', { class: 'mt-f' }, h('span', { class: 'muted' }, [c.type, c.tons ? c.tons + ' طن' : '', c.dims || '', c.supplier_name].filter(Boolean).join(' • ')), c.truck === drv.last_truck ? h('span', { class: 'badge', style: 'background:#C6EFCE' }, 'آخر شاحنة اشتغل عليها السائق') : null, c.quote ? h('span', { class: 'badge', style: 'background:' + (c.quote.status === 'مقبول' ? '#C6EFCE' : '#BDD7EE') }, `عرض المورد: ${fmtNum(c.quote.price)} ${c.quote.basis}`) : null, h('span', { class: 'sp' }), h('button', { class: 'btn sm' + (trk && trk.truck === c.truck ? ' gold' : ''), onclick: () => { trk = c; drawTrucks(); drawPick(); fillRates(); } }, trk && trk.truck === c.truck ? 'تم الاختيار' : 'اختيار')))))
      : h('div', { class: 'panel muted' }, d.candidates.length ? 'مفيش شاحنة بالبحث ده.' : 'مفيش سيارة متاحة مناسبة دلوقتي.')); };
  flt.oninput = () => { drawTrucks(); flt.focus(); };
  // التسعير على نفس الشاشة: نولون العميل والمورد بيتسجلوا على النقلة وقت فتحها، فتنزل فاتورة العميل وفاتورة المورد (تحت التسوية) على طول
  const P = d.pricing, opF = (k) => S.meta.entities.operations.fields.find(f => f.k === k) || {}; const canC = !!(P && opF('c_rate').editable), canS = !!(P && opF('s_rate').editable);
  const per = P && P.qty_plan ? 'لل' + P.unit : 'للنقلة', lumpV = (opF('s_calc').opts || [])[0]; const numOf = (el) => arDigits(el.value).replace(/٫/g, '.').replace(/[,٬\s]/g, ''); const okNum = (v) => /^(\d+\.?\d*|\.\d+)$/.test(v);
  const rateIn = (l, v) => h('input', { type: 'text', inputmode: 'decimal', class: 'numin', autocomplete: 'off', value: v == null ? '' : v, placeholder: '0', 'aria-label': l });
  const cIn = canC ? rateIn('نولون العميل', P.c_rate) : null, sIn = canS ? rateIn('نولون المورد', null) : null; let cDirty = false, sDirty = false;
  const sMode = canS && P.qty_plan && lumpV ? h('select', { 'aria-label': 'طريقة حساب المورد' }, h('option', { value: '' }, `بنفس طريقة العميل (× ${fmtNum(P.qty_plan)} ${P.unit})`), h('option', { value: lumpV }, 'مبلغ مقطوع للنقلة')) : null;
  const sum = h('div', { class: 'asg-sum det-line' }), sHint = h('small', { class: 'muted' });
  const drawSum = () => { if (!P || !(canC || canS)) return; const q = P.qty_plan || 1; const cv = cIn && okNum(numOf(cIn)) ? +numOf(cIn) : null, sv = sIn && okNum(numOf(sIn)) ? +numOf(sIn) : null; const sq = sMode && sMode.value ? 1 : q;
    const ct = cv == null ? null : Math.round(cv * q * 100) / 100, st = sv == null ? null : Math.round(sv * sq * 100) / 100;
    sum.replaceChildren(ct != null ? h('span', {}, 'إجمالي العميل: ', h('b', {}, moneyC(ct, P.c_cur))) : null, st != null ? h('span', {}, 'إجمالي المورد: ', h('b', {}, moneyC(st, P.s_cur))) : null, ct != null && st != null && P.c_cur === P.s_cur ? h('span', {}, 'الربحية: ', h('b', { class: ct - st < 0 ? 'err' : '' }, moneyC(Math.round((ct - st) * 100) / 100, P.c_cur))) : null, P.qty_plan && (ct != null || st != null) ? h('small', { class: 'muted' }, `تقديري على الكمية المتفق عليها (${fmtNum(P.qty_plan)} ${P.unit})، والفاتورة النهائية على الكمية الفعلية المعتمدة بعد التحميل.`) : null); };
  const fillRates = () => { if (!P) return; const r = trk && trk.rates; if (sIn && !sDirty) { sIn.value = r && r.s_rate != null ? r.s_rate : ''; if (sMode) sMode.value = r && r.s_lump ? lumpV : ''; }
    if (cIn && !cDirty) cIn.value = r && r.c_rate != null ? r.c_rate : (P.c_rate ?? '');
    sHint.textContent = !trk ? tr('اختار الشاحنة عشان يظهر عرض موردها لو موجود.') : r && r.s_rate != null ? tr('النولون من عرض المورد المقبول على الطلب. تقدر تعدّله.') : trk.last_rate ? `${tr('آخر نولون للمورد ده على نفس الخط')}: ${fmtNum(trk.last_rate.s_rate)} (${fmtDate(trk.last_rate.date)})` : ''; drawSum(); };
  if (cIn) cIn.addEventListener('input', () => { cDirty = true; drawSum(); }); if (sIn) sIn.addEventListener('input', () => { sDirty = true; drawSum(); }); if (sMode) sMode.addEventListener('change', () => { sDirty = true; drawSum(); });
  // عهدة / سلفة وقت الإسناد (اختياري): بتتسجل على النقلة بعد فتحها، وبتتخصم من مستحق المورد (وعلى حسابه في دفتر اليومية)
  const ECU = S.meta.entities.custody, me = S.meta.user; const canCu = !!(ECU && ECU.can.create); const cuAm = canCu ? rateIn('مبلغ العهدة', null) : null;
  const cuSide = canCu ? h('select', { 'aria-label': 'نوع العهدة' }, (me.money ? [['المورد فقط', 'سلفة من الشركة للمورد / السائق'], ['العميل والمورد', 'السائق استلمها من العميل']] : [['العميل والمورد', 'السائق استلمها من العميل']]).map(([v, l]) => h('option', { value: v }, l))) : null;
  const cuMt = canCu ? h('select', { 'aria-label': 'طريقة الدفع' }, ((ECU.fields.find(f => f.k === 'method') || {}).opts || []).map(o => h('option', { value: o, selected: o === 'نقدي' }, o))) : null;
  const onDrv = () => { const x = findDrv(); if ((x && drv && x.code === drv.code) || (!x && !drv)) return; drv = x; if (!x) { trk = null; fillRates(); }
    drvInfo.replaceChildren(x ? h('div', { class: 'det-line' }, h('b', {}, x.name), x.phone ? h('span', { dir: 'ltr' }, x.phone) : null, h('span', {}, 'الرخصة: ', h('span', {}, x.license_status)), x.trips ? h('span', {}, `${x.trips} رحلة معانا`) : h('span', {}, 'أول رحلة معانا'), x.last_plate ? h('span', {}, 'آخر شاحنة: ', h('b', {}, x.last_plate)) : null) : (drvIn.value.trim() ? h('small', { class: 'err' }, 'السائق ده مش في المتاحين (لازم يكون معتمد، رخصته سارية، ومش في رحلة جارية).') : null)); drawTrucks(); drawPick(); };
  drvIn.addEventListener('change', onDrv); drvIn.addEventListener('input', () => { if (findDrv() || !drvIn.value.trim()) onDrv(); });
  const save = async () => { if (busy) return; onDrv(); err.textContent = ''; if (!drv) { err.textContent = tr('اختار السائق الأول'); return; } if (!trk) { err.textContent = tr('اختار الشاحنة'); return; } busy = true;
    const body = { offer: o.code, driver: drv.code, truck: trk.truck, start_date: date.value || todayISO() }; const cv = cIn ? numOf(cIn) : '', sv = sIn ? numOf(sIn) : '', cu = cuAm ? numOf(cuAm) : '';
    if ([cv, sv].some(v => v !== '' && !okNum(v))) { err.textContent = tr('اكتب النولون رقم صحيح'); busy = false; return; } if (cu !== '' && !(okNum(cu) && +cu > 0)) { err.textContent = tr('اكتب مبلغ العهدة رقم أكبر من صفر أو سيبه فاضي'); busy = false; return; }
    if (cv !== '') body.c_rate = cv; if (sv !== '') { body.s_rate = sv; if (sMode && sMode.value) body.s_calc = sMode.value; }
    const miss = canC && cv === '' ? (canS && sv === '' ? 'مكتبتش نولون العميل ولا نولون المورد: النقلة هتتفتح بالسعر اللي في العرض لو موجود، ولو مفيش سعر مش هتنزل فاتورة. تكمل؟' : 'مكتبتش نولون العميل: فاتورة العميل مش هتنزل لحد ما النقلة تتسعّر (لو العرض مفيهوش سعر). تكمل؟') : canS && sv === '' ? 'مكتبتش نولون المورد: فاتورة المورد مش هتنزل لحد ما النقلة تتسعّر (لو مفيش عرض مقبول من المورد). تكمل؟' : '';
    if (miss && !await askConfirm(tr(miss), 'فتح النقلة')) { busy = false; return; }
    try { const r = await api('operations', { method: 'POST', body }); let note = '';
      if (cu !== '') { try { await api('custody', { method: 'POST', body: { operation: r.code, date: body.start_date, side: cuSide.value, amount: cu, method: cuMt.value || null, received_by: drv.name || null } }); note = ' — ' + tr(me.money ? 'واتسجلت العهدة' : 'والعهدة اتبعتت للحسابات للاعتماد'); S.data.custody = null; } catch (e) { toast(tr('النقلة اتفتحت بس العهدة ما اتسجلتش') + ': ' + tr(e.message), true); } }
      toast(tr('تم فتح النقلة') + ' ' + r.code + note); closeModal(); invalidate(); location.hash = '#/operations/' + encodeURIComponent(r.code); } catch (e) { err.textContent = tr(e.message); } finally { busy = false; } };
  modal('إسناد سيارة — أمر الشغل ' + o.code, h('div', { class: 'asg' },
    h('div', { class: 'panel asg-ship' }, h('h4', {}, 'بيانات الشحنة (من أمر الشغل)'), h('div', { class: 'info' }, h('div', {}, h('span', {}, 'العميل'), o.client_name || '—'), h('div', {}, h('span', {}, 'من → إلى'), `${o.from_place || '؟'} ← ${o.to_place || '؟'}`), h('div', {}, h('span', {}, 'الصنف'), o.cargo || '—'), o.tons != null ? h('div', {}, h('span', {}, 'الحمولة المطلوبة (طن)'), fmtNum(o.tons)) : null), calcChip(o.calc_terms), o.det_terms ? detChip(o.det_terms) : null, h('small', { class: 'muted' }, 'البيانات دي بتنزل على النقلة لوحدها: الصنف، طريقة الحساب، الكمية المتفق عليها، وبند العطلات.')),
    h('h4', { class: 'asg-st' }, '1. السائق'), drvIn, h('datalist', { id: 'dl_asg_drv' }, d.drivers.map(x => h('option', { value: `${x.code} — ${x.name}${x.phone ? ' — ' + x.phone : ''}` }))), drvInfo, d.drivers.length ? null : h('div', { class: 'asst-chk warn' }, 'مفيش سائق متاح دلوقتي. سجّل سائق من الأسطول ← السائقين.'),
    h('h4', { class: 'asg-st' }, '2. الشاحنة (القاطرة + المقطورة)'), trkBox, pick,
    canC || canS ? [h('h4', { class: 'asg-st' }, '3. السعر'), h('div', { class: 'grid' }, cIn ? h('div', { class: 'field' }, h('label', {}, `نولون العميل ${per}`, curSfx(P.c_cur)), cIn) : null, sIn ? h('div', { class: 'field' }, h('label', {}, sMode ? 'نولون المورد' : `نولون المورد ${per}`, curSfx(P.s_cur)), sIn, sHint) : null, sMode ? h('div', { class: 'field' }, h('label', {}, 'المورد بيتحاسب'), sMode) : null), sum,
      h('small', { class: 'muted' }, 'النقلة بتتفتح (جاري التنفيذ) بالسعر ده: فاتورة العميل بتنزل في كشف حسابه على طول، وفاتورة المورد بتنزل في كشفه تحت التسوية لحد اعتماد التسوية بعد التسليم.')] : null,
    canCu ? [h('h4', { class: 'asg-st' }, (canC || canS ? '4' : '3') + '. عهدة (اختياري)'), h('div', { class: 'grid' }, h('div', { class: 'field' }, h('label', {}, 'المبلغ', P ? curSfx(P.s_cur) : ''), cuAm), h('div', { class: 'field' }, h('label', {}, 'نوع العهدة'), cuSide), h('div', { class: 'field' }, h('label', {}, 'طريقة الدفع'), cuMt)),
      h('small', { class: 'muted' }, me.money ? 'العهدة بتتسجل على النقلة وبتتخصم من مستحق المورد عليها، وبتنزل في دفتر اليومية على حساب المورد. ولو السائق استلمها من العميل بتتخصم كمان من حساب العميل كعربون.' : 'العهدة بتتبعت للحسابات، وبعد اعتمادها بتتخصم من حساب العميل ومن مستحق المورد.')] : null,
    h('div', { class: 'grid', style: 'margin-top:10px' }, h('div', { class: 'field' }, h('label', {}, 'تاريخ بدء التشغيل'), date)), err),
    [h('button', { class: 'btn gold', onclick: save }, 'فتح النقلة'), h('a', { class: 'btn ghost', href: '#/operations/new?offer=' + encodeURIComponent(o.code), onclick: () => closeModal() }, 'إضافة يدوي')], 860);
  drawTrucks(); fillRates(); setTimeout(() => { try { drvIn.focus(); } catch {} }, 50);
}
function detChip(terms, rateC, rateS, termsS, curC, curS) { if (!terms) return null; const m = (v) => v != null && v !== '' && +v > 0; return h('div', { class: 'det-line' }, h('b', {}, 'العطلات'), h('span', {}, terms), termsS && termsS !== terms ? h('span', {}, 'سماح المورد: ', h('span', {}, termsS)) : null, m(rateC) ? h('span', {}, 'سعر اليوم للعميل: ', h('b', {}, moneyC(rateC, curC))) : null, m(rateS) ? h('span', {}, 'سعر اليوم للمورد: ', h('b', {}, moneyC(rateS, curS))) : null); }
function tripDetBox(row) {
  const me = S.meta.user; if (!('det_status' in row)) return null; const boss = !!(me.approves && (me.approves.all || me.approves.operations));
  const canRec = ['admin', 'executive', 'operations'].includes(me.role) && !['ملغاة', 'مقفلة مالياً'].includes(row.status) && (!row.approval || row.approval === 'معتمد') && row.settle_status !== 'معتمد للصرف';
  if (!row.det_terms && !row.det_status && !canRec) return null; const box = h('div', { class: 'tl tdet' }); const dn = (v) => fmtNum(+v || 0);
  const draw = (r) => { const st = r.det_status || ''; const dayIn = (v, l) => h('input', { type: 'text', inputmode: 'decimal', class: 'numin', autocomplete: 'off', value: v == null ? '' : v, placeholder: '0', 'aria-label': l });
    const ld = dayIn(r.det_load_days, 'أيام الانتظار في التحميل'), ud = dayIn(r.det_unload_days, 'أيام الانتظار في التعتيق'), nt = h('input', { value: r.det_note || '', autocomplete: 'off', 'aria-label': 'سبب العطلة' }), msg = h('small', { class: 'err' });
    const reload = async () => { S.data.operations = null; let nr = r; try { nr = (await load('operations', true)).find(x => x.code === r.code) || r; } catch {} draw(nr); loadPills().catch(() => {}); };
    const dv = (el) => arDigits(el.value).replace(/٫/g, '.').replace(/[,٬\s]/g, '');
    const save = async () => { const a = dv(ld), b = dv(ud); if ([a, b].some(v => v !== '' && !/^(\d+\.?\d*|\.\d+)$/.test(v))) { msg.textContent = tr('اكتب عدد الأيام رقم (يُقبل نصف يوم)'); return; }
      try { const res = await api(`operations/${encodeURIComponent(r.code)}/detention`, { method: 'POST', body: { load_days: a, unload_days: b, note: nt.value } }); toast(res.status === 'معتمدة' ? 'تم تسجيل العطلة ودخلت حساب النقلة' : res.status ? 'تم تسجيل العطلة — بانتظار اعتماد مدير التشغيل' : 'تم مسح العطلة من النقلة'); reload(); } catch (e) { msg.textContent = tr(e.message); } };
    const decide = (act) => async () => { let note = ''; if (act === 'reject') { note = await askText('سبب رفض العطلة:', '', { required: true }); if (note === null) return; if (!note.trim()) { toast('لازم تكتب السبب', true); return; } } else if (!await askConfirm(`اعتماد عطلة النقلة ${r.code} (المحتسب: ${dn(r.det_days)} يوم)؟ هتدخل حساب العميل والمورد.`)) return;
      try { await api(`operations/${encodeURIComponent(r.code)}/detention/${act}`, { method: 'POST', body: { note } }); toast(act === 'approve' ? 'تم اعتماد العطلة' : 'تم رفض العطلة'); reload(); } catch (e) { fail(e); } };
    const m = (v) => v != null && v !== '' && +v > 0; const locked = st === 'معتمدة' && !boss;
    box.replaceChildren(h('h4', {}, 'العطلات (أيام تعطيل السيارة)', st ? h('span', { class: 'badge', style: 'background:' + (DET_BG[st] || '#EDEDED') }, st) : null),
      r.det_terms ? detChip(r.det_terms, r.c_det_rate, r.s_det_rate, r.det_terms_s, r.c_cur, r.s_cur) : h('div', { class: 'muted' }, 'العرض مفيهوش بند عطلات. لو اتسجلت أيام هتتحسب في التحميل والتعتيق من غير سماح، بسعر اليوم المكتوب في حسابات النقلة.'),
      st ? h('div', { class: 'cl-rows' }, h('div', { class: 'cl-r' + (st === 'مرفوضة' ? ' off' : '') }, h('span', {}, `التحميل: ${dn(r.det_load_days)} يوم`), h('span', {}, `التعتيق: ${dn(r.det_unload_days)} يوم`), 'det_days_s' in r && r.det_days_s !== r.det_days ? [h('b', {}, `المحتسب على العميل: ${dn(r.det_days)} يوم`), h('b', {}, `المحتسب للمورد: ${dn(r.det_days_s)} يوم`)] : h('b', {}, `المحتسب بعد السماح: ${dn(r.det_days)} يوم`),
        st === 'معتمدة' && m(r.c_det) ? h('span', {}, 'على العميل: ', h('b', {}, moneyC(r.c_det, r.c_cur))) : null, st === 'معتمدة' && m(r.s_det) ? h('span', {}, 'للمورد: ', h('b', {}, moneyC(r.s_det, r.s_cur))) : null,
        r.det_by ? h('span', { class: 'muted' }, 'سجّلها ' + r.det_by) : null, h('span', { class: 'sp' }), st === 'بانتظار الاعتماد' && boss ? [h('button', { class: 'btn sm gold', onclick: decide('approve') }, 'اعتماد'), h('button', { class: 'btn sm danger', onclick: decide('reject') }, 'رفض')] : null)) : null,
      st === 'مرفوضة' && r.det_review_note ? h('div', { class: 'err' }, 'سبب الرفض: ', r.det_review_note) : null, r.det_note ? h('small', { class: 'muted' }, 'ملاحظة: ', r.det_note) : null,
      canRec && !locked ? h('div', { class: 'att-up' }, h('label', { class: 'det-f' }, h('small', {}, 'أيام الانتظار في التحميل'), ld), h('label', { class: 'det-f' }, h('small', {}, 'أيام الانتظار في التعتيق'), ud), h('label', { class: 'det-f' }, h('small', {}, 'سبب العطلة (اختياري)'), nt), h('button', { class: 'btn sm', onclick: save }, st ? 'تعديل أيام العطلة' : 'تسجيل العطلة'), msg) : null,
      h('small', { class: 'muted' }, locked ? 'العطلة معتمدة. مدير التشغيل هو اللي يعدّلها أو يلغيها.' : boss ? 'اللي بتسجّله بيتعتمد على طول ويدخل حساب العميل والمورد: (أيام الانتظار − أيام السماح) × سعر اليوم، وأي كسر يوم بيتحسب يوم كامل. اكتب صفر في الخانتين عشان تلغي العطلة.' : 'الأيام بتتبعت لمدير التشغيل. بعد اعتمادها بتدخل حساب العميل والمورد: (أيام الانتظار − أيام السماح) × سعر اليوم، وأي كسر يوم بيتحسب يوم كامل.')); };
  draw(row); return box;
}
function tripCustodyBox(row) {
  const E = S.meta.entities; const me = S.meta.user; if (!E.custody) return null; const box = h('div', { class: 'tl tcu' }); const canAdd = E.custody.can.create && !['ملغاة', 'مقفلة مالياً'].includes(row.status) && (!row.approval || row.approval === 'معتمد');
  const mOpts = (E.custody.fields.find(f => f.k === 'method') || {}).opts || []; const BG = { 'سارية': '#C6EFCE', 'بانتظار الاعتماد': '#FFE699', 'مرفوضة': '#F8CBAD', 'ملغاة': '#D9D9D9' };
  const draw = async () => { let rows = []; try { rows = (await load('custody', true)).filter(r => r.operation === row.code); } catch {}
    const am = h('input', { type: 'text', inputmode: 'decimal', class: 'numin', autocomplete: 'off', placeholder: isFx(row) ? 'المبلغ' : 'المبلغ بالجنيه', 'aria-label': 'مبلغ العهدة' }), mt = h('select', { 'aria-label': 'طريقة الدفع' }, h('option', { value: '' }, 'طريقة الدفع'), mOpts.map(o => h('option', { value: o, selected: o === 'نقدي' }, o))), dn = h('input', { placeholder: 'رقم الإيصال (اختياري)', autocomplete: 'off' }), msg = h('small', { class: 'err' });
    const save = async () => { const v = arDigits(am.value).replace(/[,٬\s]/g, ''); if (!/^\d+\.?\d*$/.test(v) || !(+v > 0)) { msg.textContent = tr('اكتب المبلغ رقم صحيح أكبر من صفر'); return; }
      try { await api('custody', { method: 'POST', body: { operation: row.code, date: todayISO(), side: 'العميل والمورد', amount: v, method: mt.value || null, received_by: row.driver_name || null, doc_no: dn.value || null } }); toast(me.money ? 'تم تسجيل العهدة ودخلت حساب النقلة' : 'تم تسجيل العهدة — بانتظار اعتماد الحسابات'); S.data.custody = null; S.data.operations = null; draw(); loadPills().catch(() => {}); } catch (e) { msg.textContent = tr(e.message); } };
    const decide = (r, act) => async () => { let note = ''; if (act === 'reject') { note = await askText('سبب رفض العهدة:', '', { required: true }); if (note === null) return; if (!note.trim()) { toast('لازم تكتب السبب', true); return; } } else if (!await askConfirm(`اعتماد العهدة ${r.code} (${moneyC(r.amount, r.cur)})؟ هتدخل حساب العميل كعربون، وعلى المورد عهدة تحت الحساب.`)) return;
      try { await api(`custody/${r.code}/${act}`, { method: 'POST', body: { note } }); toast(act === 'approve' ? 'تم اعتماد العهدة' : 'تم رفض العهدة'); S.data.custody = null; S.data.operations = null; draw(); loadPills().catch(() => {}); } catch (e) { fail(e); } };
    box.replaceChildren(h('h4', {}, 'عهدة استلمها السائق من العميل'),
      rows.length ? h('div', { class: 'cl-rows' }, rows.map(r => h('div', { class: 'cl-r' + (['ملغاة', 'مرفوضة'].includes(r.state) ? ' off' : '') }, h('a', { href: '#/custody/' + r.code, onclick: () => closeModal() }, h('b', { dir: 'ltr' }, r.code)), h('span', {}, fmtDate(r.date)), h('span', {}, r.side), h('b', {}, moneyC(r.amount, r.cur)), h('span', { class: 'badge', style: 'background:' + (BG[r.state] || '#EDEDED') }, r.state), r.reported_by ? h('span', { class: 'muted' }, 'سجّلها ' + r.reported_by) : null, h('span', { class: 'sp' }),
        r.state === 'بانتظار الاعتماد' && me.money_boss ? [h('button', { class: 'btn sm gold', onclick: decide(r, 'approve') }, 'اعتماد'), h('button', { class: 'btn sm danger', onclick: decide(r, 'reject') }, 'رفض')] : null))) : null,
      canAdd ? h('div', { class: 'att-up' }, am, mt, dn, h('button', { class: 'btn sm', onclick: save }, 'تسجيل العهدة'), msg) : null,
      h('small', { class: 'muted' }, me.money ? 'بتدخل حساب النقلة فوراً: بتتخصم للعميل من عربون الشغلانة في كشف حسابه، وعلى المورد عهدة تحت الحساب لحين التسوية. وبتنزل قيد في دفتر اليومية.' : 'المبلغ بيتبعت للحسابات. بعد اعتماده بيتخصم للعميل من عربون الشغلانة في كشف حسابه، وعلى المورد عهدة تحت الحساب لحين التسوية.')); };
  draw(); return box;
}
// ---------- دفتر اليومية: قيود مدين / دائن مشتقة من النقلات والعُهد والتحصيل والسداد ----------
async function pageJournal(main) {
  const ui = S.ui.journal || (S.ui.journal = { from: todayISO().slice(0, 8) + '01', to: '', q: '', range: 'month', acc: false });
  const d = await api('journal?' + [['from', ui.from], ['to', ui.to], ['q', ui.q], ['cur', ui.cur]].filter(([, v]) => v).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&'));
  const setRange = (k) => { const t = todayISO(); ui.range = k; ui.to = ''; ui.from = k === 'month' ? t.slice(0, 8) + '01' : k === 'year' ? t.slice(0, 5) + '01-01' : k === '30' ? (() => { const x = new Date(); x.setDate(x.getDate() - 30); return new Date(x - x.getTimezoneOffset() * 60000).toISOString().slice(0, 10); })() : ''; route(); };
  const chip = (k, l) => h('button', { class: 'chip' + (ui.range === k ? ' on' : ''), onclick: () => setRange(k) }, l);
  const fr = h('input', { type: 'date', value: ui.from, 'aria-label': 'من تاريخ', onchange: (e) => { ui.from = e.target.value; ui.range = ''; route(); } }), to = h('input', { type: 'date', value: ui.to, 'aria-label': 'إلى تاريخ', onchange: (e) => { ui.to = e.target.value; ui.range = ''; route(); } });
  const srch = h('input', { type: 'search', placeholder: 'بحث بالحساب أو الطرف أو كود النقلة أو البيان…', value: ui.q, onchange: (e) => { ui.q = e.target.value.trim(); route(); } });
  const KBG = { 'فاتورة عميل': '#BDD7EE', 'فاتورة مورد': '#FFE699', 'فاتورة مورد (تحت التسوية)': '#FCE4D6', 'عهدة': '#E4DFEC', 'تحصيل من عميل': '#C6EFCE', 'سداد لمورد': '#E2EFDA', 'مستحق يدوي': '#EDEDED', 'مصروف عام': '#F8CBAD', 'خصم ضريبي': '#E4DFEC', 'ضريبة مؤكدة': '#DDEBF7', 'سداد ضريبة': '#D9D9D9' };
  const refLink = (e) => { const ent = e.kind === 'عهدة' ? 'custody' : e.kind === 'مصروف عام' ? 'expenses' : /^RB-/.test(e.ref) ? 'rent_bills' : /^TP-/.test(e.ref) ? 'tax_payments' : ['تحصيل من عميل', 'سداد لمورد', 'مستحق يدوي', 'خصم ضريبي'].includes(e.kind) ? 'ledger' : 'operations'; return S.meta.entities[ent] ? h('a', { href: `#/${ent}/${encodeURIComponent(e.ref)}`, dir: 'ltr' }, e.ref) : h('span', { dir: 'ltr' }, e.ref); };
  const money = (v) => v ? fmtNum(v, 2) : '';
  const csv = () => download(`journal-${todayISO()}.csv`, [['رقم القيد', 'التاريخ', 'النوع', 'المرجع', 'البيان', 'الحساب', 'مدين', 'دائن'].map(csvEscape).join(','), ...d.entries.slice().reverse().flatMap(e => e.lines.map(l => [e.no, e.date, e.kind, e.ref, e.text, l.account, l.debit || '', l.credit || ''].map(csvEscape).join(',')))].join('\r\n'));
  const body = d.entries.flatMap(e => e.lines.map((l, i) => h('tr', { class: 'jr' + (i === 0 ? ' jr-0' : '') + (e.pending ? ' jr-p' : ''), style: 'cursor:default' },
    i === 0 ? [h('td', { rowspan: e.lines.length, class: 'num' }, e.no), h('td', { rowspan: e.lines.length }, fmtDate(e.date)), h('td', { rowspan: e.lines.length }, h('span', { class: 'badge', style: 'background:' + (KBG[e.kind] || '#EDEDED') }, e.kind)), h('td', { rowspan: e.lines.length }, refLink(e)), h('td', { rowspan: e.lines.length, class: 'jr-t' }, e.text, [e.route, e.doc ? ['مستند', ' ', e.doc] : null, e.ded ? `بعد خصم ${fmtNum(e.ded, 2)} (خصم مكتب وعجز)` : null].filter(Boolean).map(x => h('small', { class: 'muted' }, x)))] : null,
    h('td', { class: l.credit ? 'jr-cr' : '' }, h('span', { class: 'jr-x' }, l.credit ? 'إلى ح/' : 'من ح/'), ' ', l.account), h('td', { class: 'num' }, money(l.debit)), h('td', { class: 'num' }, money(l.credit)))));
  const accTbl = () => h('div', { class: 'tblin' }, h('table', { class: 'mini' }, h('thead', {}, h('tr', {}, ['الحساب', 'مدين', 'دائن', 'الرصيد'].map(x => h('th', {}, x)))),
    h('tbody', {}, d.groups.flatMap(g => [h('tr', { class: 'jr-g', style: 'cursor:default' }, h('td', {}, h('b', {}, g.group)), h('td', { class: 'num' }, h('b', {}, fmtNum(g.debit, 2))), h('td', { class: 'num' }, h('b', {}, fmtNum(g.credit, 2))), h('td', { class: 'num' }, h('b', {}, fmtNum(Math.abs(g.balance), 2)), ' ', h('small', {}, g.balance >= 0 ? 'مدين' : 'دائن'))),
      ...(ui.acc ? d.accounts.filter(a => a.group === g.group && a.account !== g.group).map(a => h('tr', { style: 'cursor:default' }, h('td', { style: 'padding-inline-start:22px' }, a.account), h('td', { class: 'num' }, fmtNum(a.debit, 2)), h('td', { class: 'num' }, fmtNum(a.credit, 2)), h('td', { class: 'num' }, fmtNum(Math.abs(a.balance), 2), ' ', h('small', {}, a.balance >= 0 ? 'مدين' : 'دائن')))) : [])]))));
  main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'دفتر اليومية'), h('span', { class: 'sp' }), h('button', { class: 'btn ghost', onclick: csv }, 'تصدير CSV'), h('button', { class: 'btn ghost', onclick: () => window.print() }, 'طباعة / PDF')),
    h('p', { class: 'muted', style: 'margin-top:-4px' }, 'كل فاتورة وعهدة ودفعة بتنزل هنا قيد مدين ودائن لوحدها من حركة النظام، ومفيش إدخال يدوي. فاتورة العميل بتنزل أول ما النقلة تبدأ، وفاتورة المورد بتفضل "تحت التسوية" لحد ما الحسابات تعتمدها. رصيد أي عميل أو مورد هنا هو نفس رصيده في كشف حسابه.'),
    curTabs(d, (c) => { ui.cur = c === BASE_CUR ? '' : c; route(); }), d.currency && d.currency !== BASE_CUR ? h('div', { class: 'asst-chk warn' }, h('span', {}, 'دفتر عملة ', h('b', {}, d.currency), '. كل عملة دفترها لوحدها من غير تحويل.')) : null,
    h('div', { class: 'cards' }, h('div', { class: 'card' }, h('div', { class: 'n' }, d.total), h('div', { class: 'l' }, 'عدد القيود')), h('div', { class: 'card' }, h('div', { class: 'n' }, fmtNum(d.totals.debit, 2) || '0'), h('div', { class: 'l' }, 'إجمالي المدين')), h('div', { class: 'card' + (d.totals.balanced ? '' : ' warn') }, h('div', { class: 'n' }, fmtNum(d.totals.credit, 2) || '0'), h('div', { class: 'l' }, d.totals.balanced ? 'إجمالي الدائن (متزن)' : 'إجمالي الدائن (غير متزن)'))),
    h('div', { class: 'bar' }, h('div', { class: 'chips' }, chip('month', 'الشهر ده'), chip('30', 'آخر 30 يوم'), chip('year', 'السنة دي'), chip('all', 'الكل')), h('span', { class: 'jr-d' }, 'من', fr, 'إلى', to), srch),
    h('div', { class: 'panel' }, h('h4', {}, 'ملخص الحسابات عن الفترة', h('button', { class: 'btn ghost sm', style: 'margin-inline-start:12px', onclick: () => { ui.acc = !ui.acc; route(); } }, ui.acc ? 'إخفاء التفاصيل' : 'تفاصيل كل حساب')), d.groups.length ? accTbl() : h('div', { class: 'muted' }, 'لا توجد حركة في الفترة دي.')),
    d.entries.length ? h('div', { class: 'tbl' }, h('table', { class: 'jrn' }, h('thead', {}, h('tr', {}, ['رقم القيد', 'التاريخ', 'النوع', 'المرجع', 'البيان', 'الحساب', 'مدين', 'دائن'].map(x => h('th', {}, x)))), h('tbody', {}, body),
      h('tfoot', {}, h('tr', {}, h('td', { colspan: 6 }, 'المجموع'), h('td', { class: 'num' }, fmtNum(d.totals.debit, 2)), h('td', { class: 'num' }, fmtNum(d.totals.credit, 2)))))) : h('div', { class: 'panel muted' }, 'لا توجد قيود في الفترة دي. غيّر التاريخ أو اختار "الكل".'),
    d.shown < d.total ? h('p', { class: 'muted' }, `ظاهر أحدث ${d.shown} قيد من ${d.total}. ضيّق الفترة أو صدّر CSV.`) : null);
}

// ---------- القوائم المالية (ميزان مراجعة / قائمة دخل / مركز مالي / دفتر خزينة) ----------
const STMO = (v) => fmtNum(v || 0, Number.isInteger(+(v || 0)) ? 0 : 2);
function stmtRange(ui, hasFrom) {   // شريط الفترة المشترك
  const t = todayISO();
  const setRange = (k) => { ui.range = k; ui.to = ''; ui.from = k === 'month' ? t.slice(0, 8) + '01' : k === 'year' ? t.slice(0, 5) + '01-01' : k === '30' ? (() => { const x = new Date(); x.setDate(x.getDate() - 30); return new Date(x - x.getTimezoneOffset() * 60000).toISOString().slice(0, 10); })() : ''; route(); };
  const chip = (k, l) => h('button', { class: 'chip' + (ui.range === k ? ' on' : ''), onclick: () => setRange(k) }, l);
  const fr = h('input', { type: 'date', value: ui.from || '', 'aria-label': 'من تاريخ', onchange: (e) => { ui.from = e.target.value; ui.range = ''; route(); } });
  const to = h('input', { type: 'date', value: ui.to || '', 'aria-label': 'إلى تاريخ', onchange: (e) => { ui.to = e.target.value; ui.range = ''; route(); } });
  return h('div', { class: 'bar' }, h('div', { class: 'chips' }, hasFrom ? chip('month', 'الشهر ده') : null, hasFrom ? chip('30', 'آخر 30 يوم') : null, hasFrom ? chip('year', 'السنة دي') : null, chip('all', hasFrom ? 'الكل' : 'كل الفترة')), h('span', { class: 'jr-d' }, hasFrom ? ['من', fr, 'إلى', to] : ['حتى تاريخ', to]), h('span', { class: 'sp' }), h('button', { class: 'btn ghost', onclick: () => window.print() }, 'طباعة / PDF'));
}
const stmtCurTabs = (d, ui) => curTabs(d, (c) => { ui.cur = c === BASE_CUR ? '' : c; route(); });
const balBadge = (ok) => h('span', { class: 'badge', style: 'background:' + (ok ? '#C6EFCE' : '#F8CBAD') }, ok ? 'متزن ✓' : 'غير متزن ✗');
const stmtNote = 'القوائم مبنية من دفتر اليومية (نفس أرقام كشوف الحساب). كل عملة قوائمها لوحدها من غير تحويل.';

async function pageTrialBalance(main) {
  const ui = S.ui.trialbal || (S.ui.trialbal = { to: '', range: 'all', acc: false });
  const d = await api('statements/trial-balance?' + [['to', ui.to], ['cur', ui.cur]].filter(([, v]) => v).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&'));
  const byType = {}; for (const g of d.groups) (byType[g.type] || (byType[g.type] = [])).push(g);
  const order = ['asset', 'liability', 'equity', 'revenue', 'expense']; const TAR = { asset: 'الأصول', liability: 'الخصوم', equity: 'حقوق الملكية', revenue: 'الإيرادات', expense: 'المصروفات والتكاليف' };
  const rowG = (g) => h('tr', { class: 'jr-g', style: 'cursor:default' }, h('td', {}, h('b', {}, g.group)), h('td', { class: 'num' }, STMO(g.debit)), h('td', { class: 'num' }, STMO(g.credit)), h('td', { class: 'num' }, STMO(Math.abs(g.balance)), ' ', h('small', {}, g.balance >= 0 ? 'مدين' : 'دائن')));
  const rowA = (a) => h('tr', { style: 'cursor:default' }, h('td', { style: 'padding-inline-start:22px' }, a.account), h('td', { class: 'num' }, STMO(a.debit)), h('td', { class: 'num' }, STMO(a.credit)), h('td', { class: 'num' }, STMO(Math.abs(a.balance)), ' ', h('small', {}, a.balance >= 0 ? 'مدين' : 'دائن')));
  main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'ميزان المراجعة'), h('span', { class: 'sp' }), h('button', { class: 'btn ghost sm', onclick: () => { ui.acc = !ui.acc; route(); } }, ui.acc ? 'إخفاء تفاصيل الحسابات' : 'تفاصيل كل حساب')),
    h('p', { class: 'muted', style: 'margin-top:-4px' }, stmtNote), stmtCurTabs(d, ui), stmtRange(ui, false),
    h('div', { class: 'cards' }, h('div', { class: 'card' }, h('div', { class: 'n' }, STMO(d.total_debit)), h('div', { class: 'l' }, 'إجمالي المدين')), h('div', { class: 'card' + (d.balanced ? '' : ' warn') }, h('div', { class: 'n' }, STMO(d.total_credit)), h('div', { class: 'l' }, d.balanced ? 'إجمالي الدائن (متزن)' : 'إجمالي الدائن (غير متزن)'))),
    d.groups.length ? h('div', { class: 'tbl' }, h('table', { class: 'mini' }, h('thead', {}, h('tr', {}, ['الحساب', 'مدين', 'دائن', 'الرصيد'].map(x => h('th', {}, x)))),
      h('tbody', {}, order.filter(t => byType[t]).flatMap(t => [h('tr', { class: 'jr-t2', style: 'cursor:default;background:#f0f3f8' }, h('td', { colspan: 4 }, h('b', {}, TAR[t]))), ...byType[t].flatMap(g => [rowG(g), ...(ui.acc ? d.accounts.filter(a => a.group === g.group && a.account !== g.group).map(rowA) : [])])])),
      h('tfoot', {}, h('tr', {}, h('td', {}, 'الإجمالي'), h('td', { class: 'num' }, STMO(d.total_debit)), h('td', { class: 'num' }, STMO(d.total_credit)), h('td', {}, balBadge(d.balanced)))))) : h('div', { class: 'panel muted' }, 'لا توجد حركة في الفترة دي.'));
}

// استخدام الموقع العام: كام زيارة وحساب سعر وضغطة واتساب… (آخر 30 يوم)، والأرقام الحقيقية اللي بتظهر في الموقع
// أسعار النقل الدولي: رفع شيت Excel أو CSV (أو لصق من Excel)، معاينة، وبعدين حفظ. الأسعار دي بتظهر للزوار في صفحات النقل الدولي
async function pageIntlPrices(main) {
  const cur = await api('intl-prices'); let preview = null;
  const COLS = [['from', 'من'], ['country', 'الدولة'], ['to', 'إلى'], ['truck', 'نوع التريلا'], ['price', 'السعر'], ['currency', 'العملة'], ['note', 'ملاحظات']];
  const table = (rows) => h('div', { class: 'tbl' }, h('table', { class: 'mini' }, h('thead', {}, h('tr', {}, COLS.map(([, l]) => h('th', {}, l)))), h('tbody', {}, rows.map(r => h('tr', { style: 'cursor:default' }, COLS.map(([k]) => h('td', { class: k === 'price' ? 'num' : '' }, k === 'price' ? fmtNum(r[k], 2) : r[k] || '')))))));
  const file = h('input', { type: 'file', accept: '.xlsx,.csv,text/csv', 'aria-label': 'ملف الأسعار' }); const paste = h('textarea', { rows: 4, placeholder: 'أو انسخ الجدول من Excel والصقه هنا (بالعناوين أو من غيرها)' });
  const box = h('div', {}); const err = h('div', { class: 'err' });
  const read = async () => { err.textContent = ''; let body;
    if (file.files[0]) { const f = file.files[0]; if (f.size > 5e6) { err.textContent = tr('الملف أكبر من 5 ميجا'); return; } body = { name: f.name, data: await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = no; r.readAsDataURL(f); }) }; }
    else if (paste.value.trim()) body = { text: paste.value }; else { err.textContent = tr('اختار ملف أو الصق الجدول الأول'); return; }
    try { preview = await api('intl-prices/parse', { method: 'POST', body }); draw(); } catch (e) { err.textContent = e.message; } };
  const save = async () => { try { const r = await api('intl-prices', { method: 'PUT', body: { rows: preview.rows } }); toast(`اتحفظ ${r.count} سطر، والأسعار ظهرت في الموقع`); preview = null; file.value = ''; paste.value = ''; await pageIntlPrices(main); } catch (e) { err.textContent = e.message; } };
  const draw = () => box.replaceChildren(preview ? h('div', { class: 'panel' }, h('h4', {}, `معاينة: ${preview.rows.length} سطر صالح`), preview.errors.length ? h('div', { class: 'err', style: 'white-space:pre-line' }, preview.errors.slice(0, 20).join('\n') + (preview.errors.length > 20 ? `\n… و${preview.errors.length - 20} غيرهم` : '')) : null,
    preview.rows.length ? table(preview.rows) : null, h('div', { class: 'actions', style: 'justify-content:flex-start' }, preview.rows.length ? h('button', { class: 'btn gold', onclick: save }, `احفظ الأسعار دي (${preview.rows.length} سطر) مكان القديمة`) : null, h('button', { class: 'btn ghost', onclick: () => { preview = null; draw(); } }, 'إلغاء'))) : '');
  const countries = [...new Set(cur.rows.map(r => r.country))];
  main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'أسعار النقل الدولي'), h('span', { class: 'sp' }), h('a', { class: 'btn ghost', href: '/international', target: '_blank', rel: 'noopener' }, 'افتح صفحة الموقع')),
    h('p', { class: 'muted', style: 'margin-top:-4px' }, 'الأسعار دي بتظهر للزوار في صفحات النقل الدولي: يختار الدولة ومدينة التحميل والتسليم ونوع التريلا، يشوف السعر ويحجز، والحجز بيوصلكم عميل محتمل جديد في المبيعات.'),
    h('div', { class: 'panel' }, h('h4', {}, 'رفع شيت الأسعار'), h('p', { class: 'muted', style: 'margin:0 0 8px' }, 'الأعمدة: من، الدولة، إلى، نوع التريلا، السعر، العملة، ملاحظات. الشيت الجديد بيحل مكان القديم كله.'),
      h('div', { class: 'actions', style: 'justify-content:flex-start;flex-wrap:wrap' }, file, h('a', { class: 'btn ghost', href: '/api/intl-prices/template.xlsx' }, 'نزّل نموذج الشيت (Excel)'), cur.rows.length ? h('a', { class: 'btn ghost', href: '/api/intl-prices/current.xlsx' }, 'نزّل الأسعار الحالية (Excel)') : null), paste, err, h('div', { class: 'actions', style: 'justify-content:flex-start' }, h('button', { class: 'btn', onclick: read }, 'اقرأ الشيت وورّيني'))), box,
    h('div', { class: 'panel' }, h('h4', {}, cur.rows.length ? `الأسعار الحالية: ${cur.rows.length} سطر · ${countries.join('، ')}` : 'لسه مفيش أسعار مرفوعة'), cur.updated_at ? h('p', { class: 'muted', style: 'margin:0 0 8px' }, `آخر تحديث: ${fmtDate(cur.updated_at)}`) : null, cur.rows.length ? table(cur.rows) : h('p', { class: 'muted' }, 'لحد ما ترفع شيت، صفحات النقل الدولي بتقول إن الأسعار هتنزل قريب.')));
}
async function pageSiteStats(main) {
  const d = await api('site-stats'); const keys = Object.keys(d.labels); const kv = (l, v) => h('div', {}, h('span', {}, l), h('b', {}, v));
  const max = Math.max(1, ...d.days.map(x => x.visit || 0));
  main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'استخدام الموقع العام')), h('p', { class: 'muted', style: 'margin-top:-4px' }, `آخر 30 يوم (من ${d.from}). العدّاد بسيط ومن غير كوكيز: الزيارة بتتحسب مرة واحدة لكل جلسة.`),
    h('div', { class: 'cards' }, keys.map(k => h('div', { class: 'card' }, h('div', { class: 'n' }, fmtNum(d.totals[k] || 0)), h('div', { class: 'l' }, d.labels[k])))),
    h('div', { class: 'panel' }, h('h4', {}, 'الأرقام اللي بتظهر في الموقع'), h('div', { class: 'info' }, kv('رحلات اتسلّمت', fmtNum(d.public.delivered)), kv('شاحنات معتمدة', fmtNum(d.public.trucks)), kv('سائقين معتمدين', fmtNum(d.public.drivers)), kv('خطوط بتظهر على الخريطة', d.public.routes.length ? d.public.routes.slice(0, 8).map(r => `${r.a} ← ${r.b} (${r.c})`).join('، ') : 'لسه مفيش خط عليه 3 رحلات'))),
    h('div', { class: 'panel' }, h('h4', {}, 'كل يوم'), d.days.length ? h('div', { class: 'tbl' }, h('table', { class: 'mini' }, h('thead', {}, h('tr', {}, h('th', {}, 'اليوم'), ...keys.map(k => h('th', {}, d.labels[k])))),
      h('tbody', {}, d.days.slice().reverse().map(x => h('tr', { style: 'cursor:default' }, h('td', {}, x.day), ...keys.map(k => h('td', { class: 'num' }, k === 'visit' ? h('span', { class: 'ss-bar' }, h('i', { style: `width:${Math.round((x.visit || 0) / max * 100)}%` }), fmtNum(x[k] || 0)) : fmtNum(x[k] || 0)))))))) : h('p', { class: 'muted' }, 'لسه مفيش استخدام متسجّل.')));
}
async function pageIncome(main) {
  const ui = S.ui.income || (S.ui.income = { from: todayISO().slice(0, 5) + '01-01', to: '', range: 'year' });
  const d = await api('statements/income?' + [['from', ui.from], ['to', ui.to], ['cur', ui.cur]].filter(([, v]) => v).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&'));
  const lst = (title, arr, tot) => h('div', { class: 'panel' }, h('h4', {}, title), h('table', { class: 'mini' }, h('tbody', {}, arr.length ? arr.map(r => h('tr', { style: 'cursor:default' }, h('td', {}, r.group), h('td', { class: 'num' }, STMO(r.amount)))) : [h('tr', {}, h('td', { class: 'muted' }, 'لا يوجد'))], h('tr', { class: 'jr-g' }, h('td', {}, h('b', {}, 'الإجمالي')), h('td', { class: 'num' }, h('b', {}, STMO(tot)))))));
  main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'قائمة الدخل (الأرباح والخسائر)')),
    h('p', { class: 'muted', style: 'margin-top:-4px' }, stmtNote), stmtCurTabs(d, ui), stmtRange(ui, true),
    h('div', { class: 'cards' }, h('div', { class: 'card' }, h('div', { class: 'n' }, STMO(d.total_revenue)), h('div', { class: 'l' }, 'إجمالي الإيرادات')), h('div', { class: 'card' }, h('div', { class: 'n' }, STMO(d.total_expenses)), h('div', { class: 'l' }, 'إجمالي المصروفات والتكاليف')), h('div', { class: 'card' + (d.net_profit < 0 ? ' warn' : '') }, h('div', { class: 'n' }, STMO(d.net_profit)), h('div', { class: 'l' }, d.net_profit >= 0 ? 'صافي الربح' : 'صافي الخسارة'))),
    h('div', { class: 'cols' }, lst('الإيرادات', d.revenue, d.total_revenue), lst('المصروفات والتكاليف', d.expenses, d.total_expenses)));
}

async function pageBalanceSheet(main) {
  const ui = S.ui.balancesheet || (S.ui.balancesheet = { to: '', range: 'all' });
  const d = await api('statements/balance-sheet?' + [['to', ui.to], ['cur', ui.cur]].filter(([, v]) => v).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&'));
  const side = (title, arr, tot) => h('div', { class: 'panel' }, h('h4', {}, title), h('table', { class: 'mini' }, h('tbody', {}, arr.length ? arr.map(r => h('tr', { style: 'cursor:default' }, h('td', {}, r.group), h('td', { class: 'num' }, STMO(r.amount)))) : [h('tr', {}, h('td', { class: 'muted' }, 'لا يوجد'))], h('tr', { class: 'jr-g' }, h('td', {}, h('b', {}, 'الإجمالي')), h('td', { class: 'num' }, h('b', {}, STMO(tot)))))));
  main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'المركز المالي (الميزانية)'), h('span', { class: 'sp' }), balBadge(d.balanced)),
    h('p', { class: 'muted', style: 'margin-top:-4px' }, stmtNote), stmtCurTabs(d, ui), stmtRange(ui, false),
    h('div', { class: 'cols' }, side('الأصول', d.assets, d.total_assets),
      h('div', {}, side('الخصوم', d.liabilities, d.total_liabilities), side('حقوق الملكية', d.equity, d.total_equity))),
    d.balanced ? null : h('p', { class: 'err' }, 'فرق غير متزن: ' + STMO(d.diff)));
}

async function pageCashbook(main) {
  const ui = S.ui.cashbook || (S.ui.cashbook = { from: todayISO().slice(0, 8) + '01', to: '', range: 'month' });
  const d = await api('statements/cashbook?' + [['from', ui.from], ['to', ui.to], ['cur', ui.cur]].filter(([, v]) => v).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&'));
  main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'دفتر الخزينة (النقدية)')),
    h('p', { class: 'muted', style: 'margin-top:-4px' }, 'حركة النقدية (الوارد والمنصرف) برصيد جارٍ، مشتقة من دفتر اليومية. كل عملة لوحدها.'), stmtCurTabs(d, ui), stmtRange(ui, true),
    h('div', { class: 'cards' }, h('div', { class: 'card' }, h('div', { class: 'n' }, STMO(d.opening)), h('div', { class: 'l' }, 'رصيد افتتاحي')), h('div', { class: 'card' + (d.closing < 0 ? ' warn' : '') }, h('div', { class: 'n' }, STMO(d.closing)), h('div', { class: 'l' }, 'الرصيد الختامي'))),
    d.rows.length ? h('div', { class: 'tbl' }, h('table', { class: 'mini' }, h('thead', {}, h('tr', {}, ['التاريخ', 'البيان', 'الخزينة', 'وارد', 'منصرف', 'الرصيد'].map(x => h('th', {}, x)))),
      h('tbody', {}, d.rows.map(r => h('tr', { style: 'cursor:default' }, h('td', {}, fmtDate(r.date)), h('td', {}, r.text), h('td', {}, (r.account || '').replace('النقدية — ', '')), h('td', { class: 'num' }, r.in ? STMO(r.in) : ''), h('td', { class: 'num' }, r.out ? STMO(r.out) : ''), h('td', { class: 'num' }, STMO(r.balance))))))) : h('div', { class: 'panel muted' }, 'لا توجد حركة نقدية في الفترة دي.'));
}

// ---------- صفحة الطرف الكاملة ----------
async function pageParty(main, code) {
  if (!code) { location.hash = '#/clients'; return; }
  const d = await api('party360/' + encodeURIComponent(code)); const p = d.party;
  S.partyNav = partyNav(p.type); S.navCur = S.partyNav; navMark(S.partyNav);   // القائمة تعلّم على القسم الصح: عميل تحت المبيعات، غير كده مع الموردين
  const E = S.meta.entities; const me = S.meta.user;
  const f = (v, t = 'money') => fmt({ t }, v) || '0'; const has = (k) => k in p;
  const card = (l, v, w) => h('div', { class: 'card' + (w ? ' warn' : '') + (String(v ?? '').length > 11 ? ' txt' : '') }, h('div', { class: 'n' }, v == null || v === '' ? '—' : v), h('div', { class: 'l' }, l));
  const st = (ent, k, v) => cell(E[ent] || {}, (E[ent]?.fields || []).find(x => x.k === k) || { k, t: 'select' }, v);
  const tbl = (title, heads, rows, more) => h('div', { class: 'panel' }, h('h4', {}, title, more || null), rows.length ? h('div', { class: 'tblin' }, h('table', { class: 'mini' }, h('thead', {}, h('tr', {}, heads.map(x => h('th', {}, x)))), h('tbody', {}, rows.map(r => h('tr', { style: 'cursor:default' }, r.map(c => h('td', {}, c))))))) : h('div', { class: 'muted' }, 'لا يوجد'));
  const lnk = (ent, c) => E[ent] ? h('a', { href: `#/${ent}/${c}` }, c) : c;
  const hl = d.health; const hColor = hl ? ({ 'ممتاز': '#2e7d32', 'جيد': '#558b2f', 'معرّض للخطر': '#b26a00', 'حرج': '#b3261e' })[hl.label] : '';
  const waText = `السلام عليكم ${p.contact || p.name}، معكم ${me.name} من ${S.meta.settings.company_name}. `;
  main.replaceChildren(
    h('div', { class: 'head' }, h('h2', {}, `${p.code} — ${p.name}`), st('parties', 'type', p.type), p.status ? h('span', { class: 'badge', style: 'background:' + (p.status === 'نشط' ? '#C6EFCE' : '#D9D9D9') }, p.status) : null, p.tier ? h('span', { class: 'badge', style: 'background:#BDD7EE' }, 'تصنيف ' + p.tier) : null, h('span', { class: 'sp' }),
      E.parties.can.update ? h('a', { class: 'btn', href: '#/' + partyNav(p.type) + '/' + p.code }, 'تعديل البيانات') : null,
      d.is_client && E.interactions?.can.create ? h('button', { class: 'btn gold', onclick: () => quickLog({ party: p.code }, p.name) }, 'تسجيل تواصل') : null,
      d.statement ? h('a', { class: 'btn ghost', href: '#/statement/' + p.code }, 'كشف الحساب') : null, waButton(p.phone, 'واتساب', waText), h('button', { class: 'btn ghost', onclick: () => window.print() }, 'طباعة / PDF')),
    h('p', { class: 'muted' }, [p.phone ? 'تليفون: ' + p.phone : '', p.contact ? ' • المسؤول: ' + p.contact : '', p.address ? ' • ' + p.address : '', p.sales_name ? ' • موظف السيلز: ' + p.sales_name : '', p.reg_date ? ' • مسجّل منذ ' + fmtDate(p.reg_date) : ''].join('') || 'لا توجد بيانات تواصل'),
    h('div', { class: 'cards' },
      has('balance') ? [card(d.is_client ? 'الرصيد المستحق عليه' : 'الرصيد المستحق له', f(p.balance), p.balance > 0 && d.is_client), card('المتأخر عن الاستحقاق', f(p.overdue), p.overdue > 0), p.fx_balance ? card('أرصدة بعملات أخرى', p.fx_balance, true) : null] : null,
      has('credit_status') && d.is_client ? card('حالة الائتمان', p.credit_status ? `${p.credit_status}${p.usage != null ? ' (' + f(p.usage, 'pct') + ')' : ''}` : '—', p.credit_status === 'تجاوز الحد') : null,
      card('العمليات (جارية / إجمالي)', `${d.ops_active} / ${d.ops_total}`), card('الالتزام التشغيلي', p.commit_label ? `${f(p.commit_pct, 'pct')} (${p.commit_label})` : '—', p.commit_label === 'ضعيف'),
      d.is_client ? [card('آخر عملية', d.last_op ? fmtDate(d.last_op) : 'لا يوجد'), has('last_contact') ? card(p.last_contact ? `آخر تواصل (منذ ${p.days_idle} يوم)` : 'آخر تواصل', p.last_contact ? fmtDate(p.last_contact) : 'لا يوجد', ['خامل', 'لم يتم التواصل'].includes(p.followup_status)) : null, has('next_followup') ? card('المتابعة القادمة', p.next_followup ? `${fmtDate(p.next_followup)} — ${p.followup_status}` : (p.followup_status || '—'), p.followup_status === 'متأخرة') : null] : null,
      !d.is_client && p.patience ? card('تقييم التحمل والصبر', p.patience + ' / 5') : null),
    ratingPanel(d.rating),
    hl ? h('div', { class: 'panel health' }, h('h4', {}, 'مؤشر صحة العميل'), h('div', { class: 'hrow' }, h('div', { class: 'hscore', style: `border-color:${hColor};color:${hColor}` }, hl.score, h('small', {}, hl.label)),
      h('div', { class: 'hfac' }, hl.factors.map(x => h('div', {}, h('span', { class: 't' }, `${x.l} (${x.w}%)`), h('span', { class: 'bg' }, h('span', { class: 'b', style: `width:${x.v}%;background:${x.v >= 80 ? '#2e7d32' : x.v >= 60 ? '#7cb342' : x.v >= 40 ? '#f9a825' : '#c62828'}` })), h('b', {}, x.v), h('small', { class: 'muted' }, x.why))), h('small', { class: 'muted' }, 'المؤشر متوسط مرجّح للعوامل المتاحة فقط. العامل الذي لا توجد له بيانات لا يدخل في الحساب.')))) : null,
    h('div', { class: 'cols wide' },
      tbl('العمليات', ['الكود', 'التاريخ', 'من ← إلى', 'الشاحنة', 'السائق', 'الحالة', 'client_price' in (d.operations[0] || {}) ? 'الإجمالي للعميل' : null, 'crem' in (d.operations[0] || {}) && d.is_client ? 'المتبقي' : null].filter(Boolean), d.operations.slice(0, 15).map(o => [lnk('operations', o.code), fmtDate(o.start_date), `${o.from_place || ''} ← ${o.to_place || ''}`, o.plate || o.truck, o.driver_name || '', st('operations', 'status', o.status), 'client_price' in o ? f(o.client_price) + curSfx(o.c_cur) : null, 'crem' in o && d.is_client ? f(o.crem) + curSfx(o.c_cur) : null].filter(x => x !== null)), d.ops_total > 15 ? h('small', { class: 'muted' }, ` (آخر 15 من ${d.ops_total})`) : null),
      d.is_client ? (E.offers ? h('div', { class: 'panel' }, clientOffersBox(p.code, 12)) : tbl('العروض', ['الكود', 'التاريخ', 'من ← إلى', 'شاحنات', 'الحالة'], d.offers.slice(0, 12).map(o => [lnk('offers', o.code), fmtDate(o.date), `${o.from_place || ''} ← ${o.to_place || ''}`, o.trucks_needed ?? '', st('offers', 'status', o.status)]))) : null,
      d.trucks.length ? tbl('الشاحنات', ['الكود', 'اللوحة', 'النوع', 'الحالة', 'التراخيص'], d.trucks.map(t => [lnk('trucks', t.code), t.head_plate, t.type, st('trucks', 'status', t.status), st('trucks', 'license_status', t.license_status)])) : null,
      d.drivers.length ? tbl('السائقين', ['الكود', 'الاسم', 'التليفون', 'الحالة', 'الرخصة'], d.drivers.map(x => [lnk('drivers', x.code), x.name, x.phone || '', st('drivers', 'status', x.status), st('drivers', 'license_status', x.license_status)])) : null,
      d.statement ? tbl('آخر حركات الحساب', ['التاريخ', 'النوع', 'مستحق', 'دفعة', 'الرصيد'], d.statement.slice().reverse().map(l => [fmtDate(l.date), l.type, l.invoice ? fmtNum(l.invoice, 2) : '', l.payment ? fmtNum(l.payment, 2) : '', fmtNum(l.balance, 2)])) : null,
      d.interactions ? h('div', { class: 'panel' }, h('h4', {}, 'سجل التواصل'), d.interactions.length ? d.interactions.slice(0, 10).map(x => h('div', { class: 'tl-i' }, h('b', {}, fmtDate(x.date)), ' • ', x.type, x.topic ? ' • ' + x.topic : '', x.outcome ? h('span', { class: 'badge', style: 'margin-inline-start:6px;background:' + ({ 'إيجابي': '#C6EFCE', 'سلبي': '#F8CBAD', 'لم يرد': '#D9D9D9' }[x.outcome] || '#EDEDED') }, x.outcome) : null, h('div', {}, x.summary), x.next_date ? h('small', { class: 'muted' }, `المتابعة القادمة ${fmtDate(x.next_date)}${x.next_action ? ': ' + x.next_action : ''}`) : null)) : h('div', { class: 'muted' }, 'لا يوجد تواصل مسجّل')) : null,
      tbl('المهام المرتبطة', ['الرقم', 'المهمة', 'المكلّف', 'الموعد', 'الحالة'], d.tasks.map(t => [lnk('tasks', t.code), t.title, t.assignee_name, fmtDate(t.due), st('tasks', 'status', t.status)]), h('small', { class: 'muted' }, ` (اكتب ${p.code} في خانة "كود مرتبط" عند إنشاء المهمة)`)),
      h('div', { class: 'panel' }, attachBox('parties', p.code)), me.manager ? portalAccountsBox(p) : null));
}


// ---------- المساعد: بحث شامل + أسئلة جاهزة + دليل الخطوات (بدون ذكاء اصطناعي خارجي) ----------
const AST = { menu: null, t: null, seq: 0 };
function assistRemove() { for (const id of ['#asst', '#asst-fab']) { const e = $(id); if (e) e.remove(); } AST.menu = null; }
function assistInit() {
  if ($('#asst')) return;
  const input = h('input', { type: 'search', id: 'asst-q', placeholder: 'ابحث باسم أو كود أو لوحة، أو اكتب سؤالك…', autocomplete: 'off', oninput: () => { clearTimeout(AST.t); AST.t = setTimeout(assistAsk, 280); } });
  const panel = h('div', { id: 'asst', class: 'asst', hidden: true }, h('div', { class: 'asst-h' }, h('b', {}, 'المساعد'), h('small', {}, 'بحث • أسئلة جاهزة • خطوات'), h('span', { class: 'sp' }), h('button', { class: 'btn ghost sm', onclick: () => assistToggle(false) }, 'إغلاق')), h('div', { class: 'asst-s' }, input), h('div', { class: 'asst-b', id: 'asst-b' }));
  document.body.append(h('button', { id: 'asst-fab', class: 'asst-fab', title: 'المساعد (Ctrl+K)', onclick: () => assistToggle() }, 'المساعد'), panel);
}
function assistToggle(open) {
  const p = $('#asst'); if (!p) return; const show = open === undefined ? p.hidden : open; p.hidden = !show; $('#asst-fab').hidden = show;
  if (show) { const q = $('#asst-q'); if (!q.value) assistHome(); setTimeout(() => q.focus(), 30); }
}
document.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && $('#asst')) { e.preventDefault(); assistToggle(); } else if (e.key === 'Escape' && !modalEl && $('#asst') && !$('#asst').hidden) assistToggle(false); });
function assistGo(link) { if (!link) return; if (window.innerWidth < 900) assistToggle(false); if (location.hash === link) route(); else location.hash = link; }
const asstBody = (...kids) => { const b = $('#asst-b'); if (b) { b.replaceChildren(...kids.flat(Infinity).filter(Boolean)); b.scrollTop = 0; } };
const asstBack = () => h('button', { class: 'btn ghost sm', onclick: () => ($('#asst-q').value ? assistAsk() : assistHome()) }, '→ رجوع');
function asstGroups(items, render) { const g = {}; for (const i of items) (g[i.group] || (g[i.group] = [])).push(i); return Object.entries(g).map(([name, list]) => h('div', { class: 'asst-g' }, h('small', {}, name), h('div', { class: 'asst-list' }, list.map(render)))); }
const qChip = (q) => h('button', { class: 'chip', onclick: () => assistAnswer(q.id) }, q.q);
const gItem = (g) => h('button', { class: 'asst-item', onclick: () => assistGuide(g.id) }, g.title);
async function assistHome() {
  try { if (!AST.menu) AST.menu = await api('assist/menu'); } catch (e) { asstBody(h('div', { class: 'err' }, e.message)); return; }
  const m = AST.menu;
  asstBody(h('h4', {}, 'اسأل عن…'), m.questions.length ? asstGroups(m.questions, qChip) : h('div', { class: 'muted' }, 'لا توجد أسئلة متاحة لدورك'), h('h4', {}, 'عايز أعمل إيه؟'), asstGroups(m.guides, gItem), h('small', { class: 'muted asst-foot' }, 'المساعد يعمل من بيانات النظام مباشرة، وكل مستخدم يرى ما تسمح به صلاحياته.'));
}
async function assistAsk() {
  const q = $('#asst-q').value.trim(); if (!q) return assistHome(); const my = ++AST.seq;
  let r; try { r = await api('assist/ask?q=' + encodeURIComponent(q)); } catch (e) { asstBody(h('div', { class: 'err' }, e.message)); return; }
  if (my !== AST.seq) return;
  const res = r.results.length ? [h('h4', {}, `نتائج البحث (${r.results.length})`), h('div', { class: 'asst-list' }, r.results.map(x => h('button', { class: 'asst-item res', onclick: () => assistGo(x.link) }, h('span', { class: 'badge' }, x.kind), h('b', {}, x.label), h('small', { class: 'muted' }, ` ${x.code}${x.sub ? ' • ' + x.sub : ''}`))))] : null;
  const gs = r.guides.length ? [h('h4', {}, 'خطوات'), h('div', { class: 'asst-list' }, r.guides.map(gItem))] : null;
  const qs = r.questions.length ? [h('h4', {}, 'أسئلة قريبة'), h('div', { class: 'asst-list chips' }, r.questions.map(qChip))] : null;
  if (!res && !gs && !qs) { asstBody(h('div', { class: 'muted' }, 'لم أجد شيئاً بهذه الكلمات. جرّب اسماً أو كوداً أو رقم لوحة، أو اختر من القائمة:'), h('button', { class: 'btn ghost sm', onclick: () => { $('#asst-q').value = ''; assistHome(); } }, 'عرض كل الأسئلة والخطوات')); return; }
  asstBody(r.how ? [gs, qs, res] : [qs, res, gs]);
}
async function assistAnswer(id) {
  let a; try { a = await api('assist/answer/' + id); } catch (e) { fail(e); return; }
  asstBody(h('div', { class: 'asst-top' }, asstBack(), h('b', {}, a.title), h('span', { class: 'badge' }, a.total)),
    a.rows.length ? h('div', { class: 'tblin' }, h('table', { class: 'mini' }, h('thead', {}, h('tr', {}, a.columns.map(c => h('th', {}, c)))), h('tbody', {}, a.rows.map(r => h('tr', { style: r.link ? '' : 'cursor:default', onclick: () => assistGo(r.link) }, r.cells.map(c => h('td', {}, c))))))) : h('div', { class: 'asst-ok' }, a.empty),
    a.total > a.rows.length ? h('small', { class: 'muted' }, `معروض أول ${a.rows.length} من ${a.total}.`) : null, a.note ? h('small', { class: 'muted' }, a.note) : null,
    a.rows.some(r => r.link) ? h('small', { class: 'muted' }, 'اضغط على أي صف لفتحه.') : null, a.more ? h('button', { class: 'btn ghost sm', onclick: () => assistGo(a.more) }, 'فتح الصفحة كاملة') : null);
}
async function assistGuide(id) {
  let g; try { g = await api('assist/guide/' + id); } catch (e) { fail(e); return; }
  asstBody(h('div', { class: 'asst-top' }, asstBack(), h('b', {}, g.title)),
    g.checks.map(c => h('div', { class: 'asst-chk' + (c.warn ? ' warn' : '') }, h('span', {}, (c.warn ? '⚠ ' : '') + (c.warn || c.info)), c.link ? h('button', { class: 'btn sm' + (c.warn ? ' gold' : ' ghost'), onclick: () => assistGo(c.link) }, c.label || 'فتح') : null)),
    h('ol', { class: 'asst-steps' }, g.steps.map(s => h('li', {}, s))), g.go ? h('button', { class: 'btn', onclick: () => assistGo(g.go.link) }, g.go.label) : null);
}

// ---------- الخريطة (Leaflet + OpenStreetMap، بدون مفاتيح أو اشتراكات) ----------
let leafletP = null;
function loadLeaflet() {
  if (window.L) return Promise.resolve();
  if (!leafletP) leafletP = new Promise((ok, no) => { document.head.append(h('link', { rel: 'stylesheet', href: '/vendor/leaflet.css' })); const s = h('script', { src: '/vendor/leaflet.js' }); s.onload = () => ok(); s.onerror = () => { leafletP = null; no(new Error('تعذر تحميل الخريطة')); }; document.head.append(s); });
  return leafletP;
}
function makeMap(el) {
  const map = L.map(el, { attributionControl: true }).setView([27.5, 30.8], 6);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap', referrerPolicy: 'strict-origin-when-cross-origin' }).addTo(map);
  setTimeout(() => map.invalidateSize(), 60); return map;
}
const pinIcon = (state, label) => L.divIcon({ className: 'pin ' + state, html: h('div', {}, h('i', {}), label ? h('b', {}, label) : null), iconSize: [20, 20], iconAnchor: [10, 10] });
const gmaps = (lv) => `https://www.google.com/maps?q=${lv.lat},${lv.lng}`;
const ago = (m) => m < 1 ? 'الآن' : m < 60 ? `منذ ${m} دقيقة` : m < 1440 ? `منذ ${Math.round(m / 60)} ساعة` : `منذ ${Math.round(m / 1440)} يوم`;
function liveBadge(lv, started) {
  if (!lv) return h('span', { class: 'badge', style: 'background:#E3E6EE' }, started === false ? 'لم يُرسل الرابط للسائق' : 'السائق لم يبدأ المشاركة');
  return lv.state === 'live' ? h('span', { class: 'badge live' }, 'مباشر الآن') : h('span', { class: 'badge', style: 'background:#FFE699' }, 'آخر موقع ' + ago(lv.age_min));
}
async function copyText(t) { try { await navigator.clipboard.writeText(t); } catch { const a = h('textarea', { style: 'position:fixed;opacity:0' }, t); document.body.append(a); a.select(); try { document.execCommand('copy'); } catch {} a.remove(); } toast('تم النسخ'); }

// ---------- خريطة التتبع (للموظفين) ----------
let trkTimer = null;
async function pageTracking(main, sel) {
  clearInterval(trkTimer); let myTimer = null; let d = await api('tracking'); await loadLeaflet();
  const mapEl = h('div', { class: 'map', dir: 'ltr' }), listEl = h('div', { class: 'trk-list' }), infoEl = h('div', { class: 'trk-info' }); let cur = sel ? decodeURIComponent(sel) : null, first = true, line = null, lastPin = null; const markers = new Map();
  main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'خريطة التتبع'), h('span', { class: 'sp' }), h('button', { class: 'btn ghost', onclick: () => refresh() }, 'تحديث')),
    h('p', { class: 'muted', style: 'margin-top:-6px' }, 'الموقع بييجي من موبايل السائق لما يفتح رابط التتبع الخاص بالرحلة. بيتحدّث لوحده كل 20 ثانية.'),
    h('div', { class: 'trk' }, h('div', { class: 'trk-side' }, listEl), h('div', { class: 'trk-main' }, mapEl, infoEl)));
  const map = makeMap(mapEl);
  function drawList() {
    const n = d.trips.filter(t => t.live && t.live.state === 'live').length;
    listEl.replaceChildren(h('div', { class: 'muted', style: 'padding:2px 4px 8px' }, d.trips.length ? `${d.trips.length} رحلة جارية • ${n} مباشر الآن` : 'لا توجد رحلات جارية الآن'),
      ...d.trips.map(t => h('button', { class: 'trk-item' + (cur === t.code ? ' on' : ''), onclick: () => select(t.code, true) }, h('b', {}, tripTitle(t)), h('small', {}, `${t.code} • ${t.plate || t.truck}${t.driver_name ? ' • ' + t.driver_name : ''}`), h('small', {}, t.client_name), liveBadge(t.live, t.has_link || t.has_app))));
  }
  function drawMarkers() {
    const seen = new Set();
    for (const t of d.trips) { if (!t.live) continue; seen.add(t.code); const ll = [t.live.lat, t.live.lng]; let mk = markers.get(t.code);
      const ic = pinIcon(t.live.state + (cur === t.code ? ' sel' : ''), t.plate || t.code);
      if (!mk) { mk = L.marker(ll, { icon: ic }).addTo(map).on('click', () => select(t.code, false)); markers.set(t.code, mk); } else { mk.setLatLng(ll); mk.setIcon(ic); } }
    for (const [c, mk] of markers) if (!seen.has(c)) { mk.remove(); markers.delete(c); }
    if (first && !cur && markers.size) { map.fitBounds(L.latLngBounds([...markers.values()].map(m => m.getLatLng())).pad(0.25), { maxZoom: 13 }); }
    first = false;
  }
  async function select(code, fly) {
    cur = code; let t; try { t = await api('tracking/' + encodeURIComponent(code)); } catch (e) { infoEl.replaceChildren(h('p', { class: 'err' }, e.message)); return; }
    if (cur !== code) return; drawList(); drawMarkers();
    if (line) { line.remove(); line = null; } if (lastPin) { lastPin.remove(); lastPin = null; }
    if (t.path.length > 1) line = L.polyline(t.path, { color: '#B8892B', weight: 4, opacity: .85 }).addTo(map);
    if (t.live && !markers.has(code)) lastPin = L.marker([t.live.lat, t.live.lng], { icon: pinIcon(t.live.state + ' sel', t.plate || t.code) }).addTo(map);   // رحلة منتهية: آخر موقع مسجّل
    if (fly && t.live) map.setView([t.live.lat, t.live.lng], Math.max(map.getZoom(), 13)); else if (fly && line) map.fitBounds(line.getBounds().pad(0.2));
    const lv = t.live;
    infoEl.replaceChildren(h('div', { class: 'panel' }, h('h4', {}, `${t.code} — ${tripTitle(t)} `, liveBadge(lv, t.has_link || t.has_app)),
      h('div', { class: 'muted' }, [t.client_name, t.plate ? 'الشاحنة ' + t.plate : '', t.driver_name ? 'السائق ' + t.driver_name : '', t.status].filter(Boolean).join(' • ')),
      lv ? h('div', { style: 'margin:6px 0' }, `آخر موقع: ${new Date(lv.at).toLocaleString('ar-EG', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`, lv.speed != null ? ` • السرعة ${lv.speed} كم/س` : '', lv.acc != null ? ` • الدقة ${lv.acc} متر` : '') : h('div', { style: 'margin:6px 0' }, t.active ? (t.has_link || t.has_app ? 'السائق لسه مابدأش مشاركة الموقع (من تطبيقه أو من الرابط).' : 'ابعت رابط التتبع للسائق، أو اعمله حساب على تطبيق السائقين، عشان موقعه يظهر هنا.') : 'لا توجد مواقع مسجّلة لهذه الرحلة.'),
      lv && lv.state === 'stale' && t.active ? h('div', { class: 'asst-chk warn' }, 'المشاركة متوقفة: غالباً السائق قفل الصفحة أو النت مقطوع. كلّمه يفتح الرابط تاني.') : null,
      h('div', { class: 'actions' }, t.can_manage && t.active ? h('button', { class: 'btn', onclick: () => driverLink(t).then(() => refresh()) }, t.has_link ? 'رابط السائق' : 'إنشاء رابط للسائق') : null,
        lv ? h('a', { class: 'btn ghost', href: gmaps(lv), target: '_blank', rel: 'noopener' }, 'فتح في خرائط جوجل') : null, waButton(t.driver_phone, 'واتساب السائق', `السلام عليكم ${t.driver_name || ''}، `, 'btn ghost'), h('a', { class: 'btn ghost', href: '#/operations/' + t.code }, 'فتح العملية'))));
  }
  async function refresh() {
    if (!document.body.contains(mapEl)) { clearInterval(myTimer); return; }
    try { d = await api('tracking'); drawList(); drawMarkers(); if (cur) await select(cur, false); } catch {}
  }
  drawList(); drawMarkers(); if (cur) await select(cur, true);
  myTimer = trkTimer = setInterval(refresh, 20000);
}
async function driverLink(t, renew) {
  let r; try { r = await api(`tracking/${t.code}/link`, { method: 'POST', body: { renew: !!renew } }); } catch (e) { fail(e); return; }
  const url = `${location.origin}/t/${r.token}`; const inp = h('input', { value: url, readonly: true, dir: 'ltr', onfocus: (e) => e.target.select() });
  const msg = `السلام عليكم${t.driver_name ? ' يا ' + t.driver_name : ''}، ده رابط تتبع رحلة ${t.from_place} ← ${t.to_place}.\nافتحه واضغط "ابدأ مشاركة الموقع" وسيب الصفحة مفتوحة طول الرحلة:\n${url}`;
  modal('رابط التتبع للسائق — ' + t.code, h('div', {}, h('p', {}, 'ابعت الرابط ده للسائق. لما يفتحه على موبايله ويضغط "ابدأ مشاركة الموقع" الشاحنة هتظهر على الخريطة عندك وعند العميل.'), h('div', { class: 'field' }, inp),
    h('ul', { class: 'muted', style: 'margin:0;padding-inline-start:18px;line-height:1.9' }, h('li', {}, 'الرابط خاص بالرحلة دي بس، وبيقف لوحده لما الرحلة تتسلّم أو تتلغي.'), h('li', {}, 'المشاركة شغالة طول ما الصفحة مفتوحة على موبايل السائق.'), h('li', {}, 'لو الرابط وصل لحد غلط، اضغط "رابط جديد" والقديم يتلغي.')),
    t.driver_phone ? null : h('p', { class: 'muted' }, 'تليفون السائق مش مسجّل، فزر الواتساب هيفتح لك اختيار جهة الاتصال.')),
    [waButton(t.driver_phone, 'إرسال للسائق على واتساب', msg) || h('a', { class: 'btn wa', href: 'https://wa.me/?text=' + encodeURIComponent(msg), target: '_blank', rel: 'noopener' }, 'إرسال على واتساب'), h('button', { class: 'btn ghost', onclick: () => copyText(url) }, 'نسخ الرابط'),
      h('button', { class: 'btn ghost', onclick: async () => { if (await askConfirm('إلغاء الرابط الحالي وإنشاء رابط جديد؟ السائق لازم يفتح الجديد.')) driverLink(t, true); } }, 'رابط جديد'),
      h('button', { class: 'btn danger', onclick: async () => { if (!await askConfirm('إيقاف التتبع لهذه الرحلة؟')) return; try { await api(`tracking/${t.code}/stop`, { method: 'POST', body: {} }); toast('تم إيقاف الرابط'); closeModal(); if (location.hash.startsWith('#/tracking')) route(); } catch (e) { fail(e); } } }, 'إيقاف التتبع')], 640);
}

// ---------- حسابات دخول الطرف (للإدارة، داخل صفحة الطرف) ----------
function portalAccountsBox(p) {
  const box = h('div', { class: 'panel' }), body = h('div', {}); const isClient = p.type.startsWith('عميل'), isBroker = p.type === 'بروكر';
  let permKeys = [], labels = {};
  const showCreds = (c, isNew) => {
    const url = location.origin; const msg = `السلام عليكم ${p.contact || p.name}،\nده حسابك على نظام ${S.meta.settings.company_name} لمتابعة رحلاتك:\n${url}\nاسم المستخدم: ${c.username}\nكلمة المرور المؤقتة: ${c.password}\nهيطلب منك تغيّرها أول ما تدخل.`;
    modal(isNew ? 'تم إنشاء الحساب' : 'كلمة مرور مؤقتة جديدة', h('div', {}, h('p', { class: 'asst-chk warn' }, 'كلمة المرور المؤقتة بتظهر مرة واحدة بس. ابعتها للطرف دلوقتي.'),
      h('div', { class: 'info' }, h('div', {}, h('span', {}, 'رابط الدخول'), h('b', { dir: 'ltr' }, url)), h('div', {}, h('span', {}, 'اسم المستخدم'), h('b', { dir: 'ltr', id: 'pa-user' }, c.username)), h('div', {}, h('span', {}, 'كلمة المرور المؤقتة'), h('b', { dir: 'ltr', id: 'pa-pass' }, c.password))),
      h('p', { class: 'muted' }, 'الطرف هيتطلب منه يختار كلمة مرور خاصة بيه أول ما يدخل.')),
      [waButton(p.phone, 'إرسال على واتساب', msg) || h('a', { class: 'btn wa', href: 'https://wa.me/?text=' + encodeURIComponent(msg), target: '_blank', rel: 'noopener' }, 'إرسال على واتساب'), h('button', { class: 'btn ghost', onclick: () => copyText(msg) }, 'نسخ البيانات')], 620);
  };
  const permBoxes = (cur, onchange, member) => permKeys.filter(k => !(member && k === 'owner')).map(k => h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: !!cur[k], 'data-k': k, onchange }), ' ' + (labels[k] || k)));
  const readPerms = (root) => { const o = { accounts: false, driver_phone: true, map: true }; root.querySelectorAll('input[data-k]').forEach(i => { o[i.getAttribute('data-k')] = i.checked; }); return o; };
  const create = () => {
    const nm = h('input', { value: p.contact || p.name }), err = h('div', { class: 'err' }), pr = h('div', { class: 'chks' }, permBoxes({ owner: true, accounts: false, driver_phone: true, map: true, request: true, approve_truck: true, fleet: true }));
    modal('حساب دخول جديد — ' + p.name, h('div', {}, h('p', { class: 'muted' }, 'الحساب ده يخلّي الطرف يدخل من نفس رابط النظام ويشوف بياناته هو بس.'), h('div', { class: 'field' }, h('label', {}, 'اسم صاحب الحساب'), nm), h('div', { class: 'field' }, h('label', {}, 'الصلاحيات'), pr), err),
      [h('button', { class: 'btn', onclick: async () => { try { const c = await api('portal-accounts', { method: 'POST', body: { party: p.code, name: nm.value, perms: readPerms(pr) } }); refresh(); showCreds(c, true); } catch (e) { err.textContent = tr(e.message); } } }, 'إنشاء الحساب')], 560);
  };
  const put = async (a, body, done) => { try { const r = await api('portal-accounts/' + a.id, { method: 'PUT', body }); if (done) toast(done); if (r.password) showCreds(r, false); refresh(); } catch (e) { fail(e); refresh(); } };
  async function refresh() {
    let d; try { d = await api('portal-accounts?party=' + encodeURIComponent(p.code)); } catch (e) { body.replaceChildren(h('div', { class: 'err' }, e.message)); return; }
    labels = d.perm_labels; permKeys = Object.keys(labels);
    body.replaceChildren(...(d.accounts.length ? d.accounts.map(a => { const row = h('div', { class: 'pa' + (a.active ? '' : ' off') });
      row.append(h('div', { class: 'pa-h' }, h('b', { dir: 'ltr' }, a.username), h('span', {}, a.name), h('span', { class: 'badge', style: 'background:' + (a.pending ? '#FFE699' : a.active ? '#C6EFCE' : '#D9D9D9') }, a.pending ? 'بانتظار موافقتك' : a.active ? 'نشط' : 'معطّل'), h('span', { class: 'badge', style: 'background:' + (a.member ? '#EDEDED' : '#BDD7EE') }, a.member ? `موظف مؤسسة${a.by ? ' (أضافه ' + a.by + ')' : ''}` : a.perms.owner ? 'الشخص المفوَّض' : 'حساب'), h('small', { class: 'muted' }, a.last_login ? 'آخر دخول ' + fmtDate(a.last_login) : 'لم يدخل بعد', a.must_change && a.last_login ? ' • لسه بكلمة المرور المؤقتة' : ''), h('span', { class: 'sp' }),
        h('button', { class: 'btn ghost sm', onclick: async () => { if (await askConfirm(`إصدار كلمة مرور مؤقتة جديدة للحساب ${a.username}؟ القديمة هتتلغي.`)) put(a, { reset: true }); } }, 'كلمة مرور جديدة'),
        a.pending ? [h('button', { class: 'btn sm gold', onclick: () => put(a, { approve: true }, 'تم اعتماد الحساب') }, 'اعتماد الحساب'), h('button', { class: 'btn sm danger', onclick: async () => { const n = await askText(`سبب رفض الحساب ${a.username}:`, '', { required: true }); if (n !== null) put(a, { approve: false, note: n }, 'تم الرفض'); } }, 'رفض')]
        : h('button', { class: 'btn sm ' + (a.active ? 'danger' : 'gold'), onclick: async () => { if (!a.active || await askConfirm(`تعطيل الحساب ${a.username}؟ مش هيقدر يدخل.`)) put(a, { active: !a.active }, a.active ? 'تم تعطيل الحساب' : 'تم تفعيل الحساب'); } }, a.active ? 'تعطيل' : 'تفعيل')),
        h('div', { class: 'chks' }, permBoxes(a.perms, () => put(a, { perms: readPerms(row) }, 'تم حفظ الصلاحيات'), a.member)));
      return row; }) : [h('div', { class: 'muted' }, 'لا يوجد حساب دخول لهذا الطرف بعد.')]));
  }
  box.append(h('h4', {}, 'حسابات دخول الطرف (البوابة) ', h('button', { class: 'btn sm', style: 'margin-inline-start:8px', onclick: create }, '+ حساب دخول')), body); refresh(); return box;
}

// ---------- تغيير كلمة المرور المؤقتة (إجباري عند أول دخول) ----------
function forcePw() {
  assistRemove(); const m = S.meta; const known = S.tmpPw || ''; const o = h('input', { type: 'password', autocomplete: 'current-password' }), n = h('input', { type: 'password', autocomplete: 'new-password' }), n2 = h('input', { type: 'password', autocomplete: 'new-password' }), err = h('div', { class: 'err' });
  const go = async () => { err.textContent = tr(''); if (n.value.length < 8) { err.textContent = tr('كلمة المرور الجديدة 8 أحرف على الأقل'); return; } if (n.value !== n2.value) { err.textContent = tr('الكلمتين مش زي بعض'); return; }
    try { await api('password', { method: 'POST', body: { old: known || o.value, new: n.value } }); S.tmpPw = null; toast('تم حفظ كلمة المرور'); await boot(); } catch (e) { err.textContent = tr(e.message); } };
  n2.addEventListener('keydown', e => e.key === 'Enter' && go());
  mount(entryWrap(h('div', { class: 'login' }, h('h1', {}, 'أهلاً ' + m.user.name), h('p', {}, 'دي أول مرة تدخل. اختار كلمة مرور خاصة بيك عشان تكمل.'),
    known ? null : h('div', { class: 'field' }, h('label', {}, 'كلمة المرور المؤقتة'), o), h('div', { class: 'field' }, h('label', {}, 'كلمة المرور الجديدة (8 أحرف على الأقل)'), n), h('div', { class: 'field' }, h('label', {}, 'أعد كتابة كلمة المرور الجديدة'), n2), err,
    h('button', { class: 'btn', onclick: go }, 'حفظ ودخول'), h('button', { class: 'btn ghost', style: 'margin-top:8px;width:100%', onclick: logout }, 'خروج'))));
}
async function logout() { if (DRV.sharing) drvStop(true); try { const sub = await pushSub(); if (sub) await api('notify/unsubscribe', { method: 'POST', body: { endpoint: sub.endpoint } }); } catch {} NTF.unread = 0; try { await api('logout', { method: 'POST' }); } catch {} S.meta = null; S.tmpPw = null; DRV.home = null; for (const t of [trkTimer, PORTAL.timer, DRV.timer, APPL.timer]) clearInterval(t); S.after = null; PORTAL.home = null; if (location.hash) history.replaceState(null, '', location.pathname); showEntry(); }

// ---------- بوابة الأطراف (عميل / مورد / مالك / بروكر) ----------
const PORTAL = { home: null, timer: null, filter: 'all', q: '' };
const PSTATUS = { 'جاري التنفيذ': '#BDD7EE', 'تم التحميل': '#FFE699', 'في الطريق': '#F8CBAD', 'تم التسليم': '#C6EFCE', 'ملغاة': '#D9D9D9' };
const pMoney = (v, cur) => (fmtNum(v, Number.isInteger(+v) ? 0 : 2) || '0') + (cur && cur !== BASE_CUR ? ' ' + cur : ' ج.م');   // المبلغ بعملته (الجنيه مختصر)
const pTime = (iso) => new Date(iso).toLocaleString('ar-EG', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
function stepper(s, stages, times) {
  if (s.cancelled) return h('div', { class: 'steps cancelled' }, 'الرحلة ملغاة');
  return h('div', { class: 'steps' }, stages.map((st, i) => h('div', { class: 'step' + (i < s.stage ? ' done' : i === s.stage ? ' now' : '') }, h('i', {}, i < s.stage || (i === s.stage && i === stages.length - 1) ? '✓' : String(i + 1)), h('span', {}, st), times && times[st] ? h('small', {}, times[st]) : null)));
}
const P_STAGES = ['جاري التنفيذ', 'تم التحميل', 'في الطريق', 'تم التسليم'];
// لما العميل/المورد يرجع للتطبيق بعد ما كان في الخلفية: حدّث الصفحة عشان يشوف أي جديد (مثلاً رحلة مستنية موافقته)
document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible' || !S.meta || !S.meta.portal || !PORTAL.home) return; if (document.querySelector('.overlay') || /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '')) return; portalRoute(); });
async function portalRoute() {
  clearInterval(PORTAL.timer); const parts = location.hash.replace(/^#\//, '').split('/'); const k = parts[0] || 'home'; if (PORTAL.last !== location.hash) { PORTAL.last = location.hash; window.scrollTo(0, 0); }
  try {
    PORTAL.home = await api('portal/home'); const hm = PORTAL.home;
    if (k === 'shipment' && parts[1]) return await portalShipment(decodeURIComponent(parts[1]));
    if (k === 'request' && hm.requests && hm.perms.request) { history.replaceState(null, '', '#/requests'); portalRequests(); return requestForm(); }
    if (k === 'me') return portalMe();
    if (k === 'requests' && hm.requests) return portalRequests();
    if (k === 'account' && hm.perms.accounts) return await portalAccount();
    if (k === 'quotes' && hm.quotes) return portalQuotes();
    if (k === 'trucks' && hm.trucks) return portalTrucks();
    if (k === 'drivers' && hm.drivers) return portalDrivers();
    portalHome();
  } catch (e) { if (e.data && e.data.must_change) { S.meta.user.must_change = true; return forcePw(); } if (e.message !== 'سجّل الدخول') portalShell(k, h('p', { class: 'err' }, e.message)); }
}
function portalHome() {
  const hm = PORTAL.home, s = hm.summary, a = hm.account; const list = h('div', { class: 'p-list' });
  const card = (l, v, w) => h('div', { class: 'card' + (w ? ' warn' : '') }, h('div', { class: 'n' }, v), h('div', { class: 'l' }, l));
  const isActive = (x) => !x.cancelled && x.stage >= 0 && x.stage < 3;
  const draw = () => {
    const q = PORTAL.q.trim(); const rows = hm.shipments.filter(x => (PORTAL.filter === 'all' || (PORTAL.filter === 'active') === isActive(x)) && (!q || [x.code, x.from_place, x.to_place, x.plate, x.driver_name, x.cargo].some(v => String(v || '').includes(q)))).sort((a2, b2) => isActive(b2) - isActive(a2));   // الجارية أولاً
    list.replaceChildren(...(rows.length ? rows.map(x => h('a', { class: 'ship', href: '#/shipment/' + x.code },
      h('div', { class: 'ship-h' }, h('b', {}, tripTitle(x)), h('span', { class: 'badge', style: 'background:' + (PSTATUS[x.status] || '#eee') }, x.status), x.live && x.live.state === 'live' ? h('span', { class: 'badge live' }, 'على الخريطة الآن') : null, x.pod === false && x.stage === 3 && !x.cancelled ? h('span', { class: 'badge', style: 'background:#F8CBAD' }, 'ناقص إثبات التسليم') : null, x.can_decide ? h('span', { class: 'badge', style: 'background:#FFE699' }, x.client_ok === 'مرفوض' ? 'رفضت السيارة' : 'مستنية موافقتك على السيارة') : null),
      h('div', { class: 'muted' }, [x.code, fmtDate(x.start_date), x.plate ? 'شاحنة ' + x.plate : '', x.driver_name || '', x.cargo || ''].filter(Boolean).join(' • ')),
      stepper(x, P_STAGES),
      'price' in x ? h('div', { class: 'ship-m' }, h('span', {}, 'السعر: ', h('b', {}, x.price == null ? '—' : pMoney(x.price, x.currency))), x.settle_status && x.settle_status !== 'معتمد للصرف' ? h('span', { class: 'muted' }, x.settle_status) : h('span', {}, 'المتبقي: ', h('b', { style: x.remaining > 0 ? 'color:#b3261e' : '' }, pMoney(x.remaining, x.currency))), h('span', { class: 'badge' }, x.pay_status)) : null)) : [h('div', { class: 'panel muted' }, hm.shipments.length ? 'لا توجد رحلات بهذا البحث.' : hm.requests ? 'لسه مفيش رحلات. ابعت أول طلب نقل وهنرد عليك بالسعر.' : 'لسه مفيش رحلات مسجّلة.')]));
  };
  const chip = (k, l, n) => h('button', { class: 'chip' + (PORTAL.filter === k ? ' on' : ''), 'data-k': k, onclick: (e) => { PORTAL.filter = k; for (const b of e.currentTarget.parentNode.children) b.classList.toggle('on', b.getAttribute('data-k') === k); draw(); } }, l, h('small', {}, n));   // تغيير الفلتر يعيد رسم القائمة فقط، والخريطة وتحديثها يفضلوا شغالين
  const cl = hm.kind === 'client'; const anyLive = hm.perms.map && hm.shipments.some(x => x.live); const mapEl = h('div', { class: 'map small', dir: 'ltr' }), mapNote = h('div', { class: 'muted dz-mapnote' });
  portalShell('home', h('h1', { class: 'dz-h1' }, cl ? 'شحناتي' : 'رحلاتي'),
    h('div', { class: 'muted dz-hello' }, `أهلاً ${S.meta.user.name}، ` + (s.active ? `عندك ${tripsWord(s.active)} على الطريق دلوقتي.` : 'مفيش رحلات جارية دلوقتي.')),
    ntfNudge(),
    s.offers_gone ? h('a', { class: 'asst-chk warn q-go', href: '#/requests' }, h('span', {}, 'المورد اللي اخترت عرضه اعتذر عن التنفيذ.'), h('span', { class: 'muted' }, 'اضغط هنا واختار عرض تاني.')) : null,
    s.offers_open ? h('a', { class: 'asst-chk warn q-go', href: '#/requests' }, h('span', {}, s.offers_open === 1 ? 'وصلك عروض أسعار على طلبك.' : `وصلك عروض أسعار على ${s.offers_open} طلبات.`), h('span', { class: 'muted' }, 'اضغط هنا واختار العرض المناسب.')) : null,
    s.quotes_open ? h('a', { class: 'asst-chk warn q-go', href: '#/quotes' }, h('span', {}, s.quotes_open === 1 ? 'فيه طلب عرض سعر مستني ردّك.' : `فيه ${s.quotes_open} طلبات عروض أسعار مستنية ردّك.`), h('span', { class: 'muted' }, 'اضغط هنا وابعت سعرك.')) : null,
    s.need_ok ? h('div', { class: 'asst-chk warn' }, h('span', {}, s.need_ok === 1 ? 'فيه رحلة مستنية موافقتك على السيارة.' : `فيه ${s.need_ok} رحلات مستنية موافقتك على السيارة.`), h('span', { class: 'muted' }, 'افتح الرحلة وراجع السيارة والسائق.')) : null,
    h('div', { class: 'cards' }, card('رحلات جارية الآن', s.active), card('تم تسليمها هذا الشهر', s.delivered_month), hm.requests && hm.perms.request ? h('a', { class: 'card go', href: '#/request' }, icon(IC.req, 24), h('span', {}, 'طلب نقل جديد')) : card('إجمالي الرحلات', s.total),
      a ? [card(a.direction, pMoney(a.balance), cl && a.balance > 0), a.overdue > 0 ? card('متأخر عن موعد السداد', pMoney(a.overdue), true) : null, a.pending > 0 ? card('تحت التسوية (بعد إثبات التسليم)', pMoney(a.pending)) : null, (a.fx || []).filter(x => x.balance || x.pending).map(x => card(`${a.direction} (${x.cur})`, pMoney(x.balance, x.cur), cl && x.balance > 0))] : null),
    h('div', { class: 'dz-grid' + (anyLive ? '' : ' one') },
      h('div', {}, h('div', { class: 'bar' }, h('div', { class: 'chips' }, chip('all', 'الكل', hm.shipments.length), chip('active', 'الجارية', hm.shipments.filter(isActive).length), chip('done', 'المنتهية', hm.shipments.filter(x => !isActive(x)).length)),
        hm.shipments.length > 5 ? h('input', { type: 'search', placeholder: 'بحث بالكود أو المكان أو اللوحة…', value: PORTAL.q, oninput: (e) => { PORTAL.q = e.target.value; draw(); } }) : null), list, hm.shipments.length >= 150 ? h('small', { class: 'muted' }, 'معروض آخر 150 رحلة.') : null),
      anyLive ? h('div', { class: 'panel dz-map' }, h('h4', {}, icon(IC.pin, 18), ' شاحناتك على الخريطة'), mapEl, mapNote) : null));
  draw(); if (anyLive) portalLiveMap(mapEl, mapNote);
}
async function portalShipment(code) {
  let s; try { s = await api('portal/shipment/' + encodeURIComponent(code)); } catch (e) { portalShell('shipment', h('a', { class: 'btn ghost sm dz-back', href: '#/home' }, '→ كل الرحلات'), h('p', { class: 'err' }, e.message)); return; }
  const times = {}; for (const t of s.timeline) times[t.status] = pTime(t.at);
  const row = (l, v) => v == null || v === '' ? null : h('div', {}, h('span', {}, l), v);
  const mapBox = h('div', { class: 'panel', hidden: !s.live }), mapEl = h('div', { class: 'map small', dir: 'ltr' }), mapInfo = h('div', { class: 'p-mapinfo' }); mapBox.append(h('h4', {}, 'موقع الشاحنة الآن'), mapEl, mapInfo);
  portalShell('shipment', h('a', { class: 'btn ghost sm dz-back', href: '#/home' }, '→ كل الرحلات'),
    h('div', { class: 'panel' }, h('h3', { style: 'margin:0 0 4px' }, tripTitle(s)), h('div', { class: 'muted' }, `رحلة ${s.code} • بدأت ${fmtDate(s.start_date)}`), stepper(s, s.stages, times)),
    s.settle_status && s.settle_status !== 'معتمد للصرف' && s.stage === 3 ? h('div', { class: 'asst-chk warn' }, s.settle_status === 'ناقص إثبات التسليم' ? 'مستحق الرحلة هيتحسب لك بعد رفع إثبات التسليم (إيصال الاستلام) واعتماد الحسابات. ابعته للشركة أو خلّي السائق يرفعه من تطبيقه.' : 'مستحق الرحلة تحت التسوية عند الحسابات.') : null,
    s.client_ok ? h('div', { class: 'panel truck-ok' }, h('h4', {}, 'السيارة المرشّحة لرحلتك'), h('div', { class: 'info' }, row('لوحة الشاحنة', s.plate), row('نوع السيارة', s.truck_type), row('لوحة المقطورة', s.trailer), row('السائق', s.driver_name)),
      s.client_ok === 'موافق' ? h('span', { class: 'badge', style: 'background:#C6EFCE' }, 'وافقت على السيارة') : !s.can_decide ? h('span', { class: 'badge' }, s.client_ok) : [
        h('p', { class: 'muted', style: 'margin:8px 0' }, s.client_ok === 'مرفوض' ? `رفضت السيارة دي${s.client_ok_note ? ' (' + s.client_ok_note + ')' : ''}. هنرشّح لك سيارة تانية، ولو غيّرت رأيك تقدر توافق.` : 'الرحلة مش هتبدأ غير بعد موافقتك على السيارة والسائق.'),
        h('div', { class: 'dz-acts' }, h('button', { class: 'btn gold', onclick: async () => { try { await api(`portal/shipments/${encodeURIComponent(s.code)}/truck`, { method: 'POST', body: { ok: true } }); toast('تمت الموافقة على السيارة'); PORTAL.home = null; portalRoute(); } catch (e) { fail(e); } } }, 'موافق على السيارة'),
          s.client_ok === 'مرفوض' ? null : h('button', { class: 'btn ghost', onclick: async () => { const n = await askText('سبب رفض السيارة (هنرشّح لك غيرها):', '', { required: true, ok: 'رفض السيارة' }); if (n === null) return; try { await api(`portal/shipments/${encodeURIComponent(s.code)}/truck`, { method: 'POST', body: { ok: false, note: n } }); toast('تم إبلاغ الشركة'); PORTAL.home = null; portalRoute(); } catch (e) { fail(e); } } }, 'رفض'))]) : null,
    mapBox,
    h('div', { class: 'panel' }, h('h4', {}, 'بيانات الرحلة'), h('div', { class: 'info' }, row('البضاعة', s.cargo), s.calc ? row('طريقة الحساب', s.calc.terms) : row('الحمولة (طن)', s.tons != null ? fmtNum(s.tons) : null), row('لوحة الشاحنة', s.plate), row('السائق', s.driver_name),
      s.driver_phone ? h('div', {}, h('span', {}, 'تليفون السائق'), h('a', { href: 'tel:' + s.driver_phone, dir: 'ltr' }, s.driver_phone), ' ', waButton(s.driver_phone, 'واتساب', '', 'btn wa sm')) : null,
      row('تاريخ التسليم', s.delivery_date ? fmtDate(s.delivery_date) : null), row('في الميعاد؟', s.on_time))),
    s.det ? h('div', { class: 'panel' }, h('h4', {}, 'العطلات (أيام تعطيل السيارة)'), detParty(s.det, s.currency), s.det.status === 'معتمدة' ? h('div', { class: 'info', style: 'margin-top:8px' }, row('أيام الانتظار في التحميل', fmtNum(s.det.load_days || 0)), row('أيام الانتظار في التعتيق', fmtNum(s.det.unload_days || 0)), row('أيام العطلة المحتسبة', fmtNum(s.det.days || 0)), s.det.amount != null ? row('قيمة العطلة', pMoney(s.det.amount, s.currency)) : null) : h('div', { class: 'muted', style: 'margin-top:6px' }, 'لا توجد عطلات معتمدة على الرحلة دي.')) : null,
    s.rent ? h('div', { class: 'panel' }, h('h4', {}, 'فواتير الإيجار'), s.rent.bills.length ? h('table', { class: 'mini brk' }, h('thead', {}, h('tr', {}, ['رقم الفاتورة', 'الفترة', 'الكمية', ...(s.rent.bills.some(b => b.amount != null) ? ['المبلغ'] : [])].map(x => h('th', {}, x)))), h('tbody', {}, s.rent.bills.map(b => h('tr', { style: 'cursor:default' }, h('td', { dir: 'ltr' }, b.code), h('td', {}, rentPeriod(b)), h('td', { class: 'num' }, `${fmtNum(b.qty)} ${tr(s.rent.unit)}`), b.amount != null ? h('td', { class: 'num' }, pMoney(b.amount, s.currency)) : null)))) : h('div', { class: 'muted' }, 'لسه مفيش فواتير إيجار معتمدة على الرحلة دي.')) : null,
    s.breakdown ? h('div', { class: 'panel' }, h('h4', {}, 'حساب الرحلة'), h('table', { class: 'mini brk' }, h('tbody', {}, s.breakdown.map(x => h('tr', { class: x.k === 'sum' ? 'sum' : '', style: 'cursor:default' }, h('td', {}, x.l), h('td', { class: 'num' }, x.k === 'num' ? fmtNum(x.v) : pMoney(x.v, s.currency)))))), h('div', { style: 'margin-top:8px' }, h('span', { class: 'badge' }, s.pay_status)), s.commission ? h('div', { class: 'det-line', style: 'margin-top:10px' }, h('b', {}, 'العمولة (حساب بعملتها)'), h('span', {}, 'المستحق: ', h('b', {}, pMoney(s.commission.invoiced, s.commission.currency))), h('span', {}, 'المدفوع: ', h('b', {}, pMoney(s.commission.paid, s.commission.currency))), h('span', {}, 'المتبقي: ', h('b', {}, pMoney(s.commission.remaining, s.commission.currency)))) : null) : 'price' in s ? h('div', { class: 'panel muted' }, 'حساب الرحلة هيظهر هنا بعد تسجيل النولون.') : null,
    h('div', { class: 'panel' }, h('h4', {}, 'تسلسل الرحلة'), s.timeline.map(t => h('div', { class: 'tl-i' }, h('b', {}, t.status), h('small', { class: 'muted' }, ' — ' + pTime(t.at))))));
  if (!s.live) return;
  let map, pin, line;
  const paint = (x) => { const ll = [x.live.lat, x.live.lng];
    if (!pin) { pin = L.marker(ll, { icon: pinIcon(x.live.state + ' sel', x.plate) }).addTo(map); map.setView(ll, 12); } else { pin.setLatLng(ll); pin.setIcon(pinIcon(x.live.state + ' sel', x.plate)); }
    if (line) line.remove(); line = x.path && x.path.length > 1 ? L.polyline(x.path, { color: '#B8892B', weight: 4, opacity: .85 }).addTo(map) : null;
    mapInfo.replaceChildren(liveBadge(x.live), h('span', { class: 'muted' }, ` آخر تحديث ${ago(x.live.age_min)}${x.live.speed != null && x.live.state === 'live' ? ' • السرعة ' + x.live.speed + ' كم/س' : ''} `), h('a', { class: 'btn ghost sm', href: gmaps(x.live), target: '_blank', rel: 'noopener' }, 'فتح في خرائط جوجل')); };
  try { await loadLeaflet(); map = makeMap(mapEl); paint(s); } catch (e) { mapEl.replaceWith(h('p', { class: 'muted' }, 'تعذر تحميل الخريطة.')); mapInfo.replaceChildren(h('a', { class: 'btn ghost sm', href: gmaps(s.live), target: '_blank', rel: 'noopener' }, 'فتح الموقع في خرائط جوجل')); return; }
  const myT = PORTAL.timer = setInterval(async () => { if (!document.body.contains(mapEl)) { clearInterval(myT); return; } try { const x = await api('portal/shipment/' + encodeURIComponent(code)); if (x.live) paint(x); else { clearInterval(myT); portalRoute(); } } catch {} }, 30000);
}
async function portalAccount(cur) {
  let st = await api('portal/statement' + (cur ? '?cur=' + encodeURIComponent(cur) : '')); if (!cur && !st.lines.length) { const fx = (st.currencies || []).find(x => x.cur !== st.currency && (x.invoiced || x.paid)); if (fx) st = await api('portal/statement?cur=' + encodeURIComponent(fx.cur)); }
  const t = st.totals; const pM = (v) => pMoney(v, st.currency); const card = (l, v, w) => h('div', { class: 'card' + (w ? ' warn' : '') }, h('div', { class: 'n' }, v), h('div', { class: 'l' }, l));
  portalShell('account', h('div', { class: 'printonly' }, h('h3', {}, S.meta.settings.company_name), h('div', {}, `كشف حساب ${PORTAL.home.party.name} بتاريخ ${fmtDate(todayISO())}`)),
    curTabs(st, (c) => portalAccount(c)),
    h('div', { class: 'cards' }, card('المطلوب سداده', pM(t.invoiced)), card('إجمالي الدفعات', pM(t.paid)), card(st.direction, pM(t.balance), PORTAL.home.kind === 'client' && t.balance > 0), card('متأخر عن موعد السداد', pM(t.overdue), t.overdue > 0), t.pending > 0 ? card('تحت التسوية (غير مستحق بعد)', pM(t.pending)) : null),
    h('div', { class: 'head' }, h('h1', { class: 'dz-h1' }, 'كشف الحساب'), h('span', { class: 'sp' }), h('button', { class: 'btn ghost', onclick: () => window.print() }, 'طباعة / PDF')),
    stmtTable(st.lines, st.extra_label, (c) => '#/shipment/' + c));
}
// بند العطلات كما يراه العميل أو المورد أو السائق: الشرط، وسعر اليوم لو مسموح له
const detParty = (d, cur) => !d || !d.terms ? null : h('div', { class: 'det-line' }, h('b', {}, 'العطلات'), h('span', {}, d.terms), d.rate != null && +d.rate > 0 ? h('span', {}, 'سعر اليوم: ', h('b', {}, pMoney(d.rate, cur))) : null);
const pBadge = (v, good) => v ? h('span', { class: 'badge', style: 'background:' + (good.includes(v) ? '#C6EFCE' : /قريب/.test(v) ? '#FFE699' : /غير/.test(v) ? '#E3E6EE' : '#F8CBAD') }, v) : '';
const apprBadge = (x) => x.approval && x.approval !== 'معتمد' ? h('span', { class: 'badge', style: 'background:' + (x.approval === 'مرفوض' ? '#F8CBAD' : '#FFE699'), title: x.approval_note || '' }, x.approval === 'مرفوض' ? 'مرفوض' + (x.approval_note ? ': ' + x.approval_note : '') : 'بانتظار موافقة الشركة') : h('span', { class: 'badge', style: 'background:#C6EFCE' }, 'معتمد');
function portalForm(title, path, defs, done, after) {
  const w = {}, err = h('div', { class: 'err' });
  const fields = defs.map(([k, l, t, opts]) => { const el = t === 'select' ? h('select', {}, h('option', { value: '' }, '—'), opts.map(o => h('option', { value: o }, o))) : t === 'textarea' ? h('textarea', { rows: 2 }) : h('input', Object.assign({ type: t || 'text' }, t === 'number' ? { step: 'any', inputmode: 'decimal' } : {}, t === 'tel' ? { dir: 'ltr', inputmode: 'tel' } : {})); w[k] = el; return h('div', { class: 'field' + (t === 'textarea' ? ' full' : '') }, h('label', {}, l), el); });
  modal(title, h('div', {}, h('div', { class: 'grid' }, fields), err, h('small', { class: 'muted' }, 'بعد الحفظ هيتراجع من الشركة، وهتلاقي حالته عندك.')),
    [h('button', { class: 'btn', onclick: async () => { try { const body = {}; for (const [k] of defs) if (w[k].value !== '') body[k] = w[k].value; await api(path, { method: 'POST', body }); closeModal(); toast(done); (after || portalRoute)(); } catch (e) { err.textContent = tr(e.message); } } }, 'إرسال للمراجعة')], 720);
}
const requestForm = () => portalForm('طلب نقل جديد', 'portal/requests', [['from_place', 'مكان التحميل *'], ['to_place', 'مكان التسليم *'], ['cargo', 'نوع البضاعة'], ['tons', 'الحمولة (طن)', 'number'], ['trucks_needed', 'عدد الشاحنات', 'number'], ['notes', 'ملاحظات (ميعاد التحميل، تفاصيل…)', 'textarea']], 'تم إرسال الطلب، وهنرد عليك بعد المراجعة');
// عروض الموردين على طلب العميل: السعر شامل عمولة ديزل، من غير اسم المورد. العميل يقبل أو يرفض.
function clientOffers(x) {
  const m = x.market; const url = (o) => `portal/requests/${encodeURIComponent(x.code)}/offers/${encodeURIComponent(o.id)}`;
  const accept = async (o) => { if (!await askConfirm(`تأكيد اختيار العرض: ${pMoney(o.price, x.currency)} للشاحنة${o.count > 1 ? ` × ${o.count} شاحنة = ${pMoney(o.total, x.currency)}` : ''}؟ السعر لا يشمل ضريبة القيمة المضافة إن وُجدت.`, 'اقبل العرض')) return; try { const r = await api(url(o), { method: 'POST', body: { ok: true, price: o.price } }); toast(r.minutes ? `تم اختيار العرض. المورد قدامه ${r.minutes} دقيقة يأكد، وهنبلّغك لو اعتذر.` : 'تم اختيار العرض'); } catch (e) { fail(e); } portalRoute(); };
  const reject = async (o) => { const n = await askText('سبب رفض العرض (اختياري):', '', { ok: 'ارفض العرض' }); if (n === null) return; try { await api(url(o), { method: 'POST', body: { ok: false, note: n } }); toast('تم رفض العرض'); } catch (e) { fail(e); } portalRoute(); };
  return h('div', { class: 'c-offers' }, m.withdrawn.length ? h('div', { class: 'asst-chk warn' }, h('span', {}, 'المورد اللي اخترت عرضه اعتذر عن التنفيذ. اختار عرض تاني من المتاح، أو كلّمنا.')) : null,
    h('div', { class: 'c-offers-h' }, h('b', {}, 'عروض الأسعار'), h('span', { class: 'muted' }, m.needed > 1 ? `اخترت ${m.chosen} من ${m.needed} شاحنة` : m.chosen ? 'تم اختيار العرض' : m.offers.length ? 'اختار العرض المناسب' : '')),
    m.offers.length ? m.offers.map((o, i) => h('div', { class: 'c-offer' + (o.accepted ? ' on' : '') }, h('div', { class: 'c-offer-p' }, h('b', {}, pMoney(o.price, x.currency)), h('small', { class: 'muted' }, 'للشاحنة')),
      h('div', { class: 'c-offer-b' }, h('span', {}, [o.trucks > 1 ? `متاح ${o.trucks} شاحنة` : 'شاحنة واحدة', o.available_date ? 'من ' + fmtDate(o.available_date) : ''].filter(Boolean).join(' • ')), h('small', { class: 'muted' }, [o.trips ? `نفّذ معانا ${o.trips} رحلة` : 'مورد جديد معانا', o.on_time != null ? `التزام بالميعاد ${Math.round(o.on_time * 100)}%` : ''].filter(Boolean).join(' • ')),
        o.accepted ? h('small', { class: o.firm ? 'c-ok' : 'q-warn' }, o.firm ? 'اخترته، والعرض مؤكد' : `اخترته. مستني تأكيد المورد لحد ${fmtDT(o.firm_at).slice(-5)}`) : null),
      o.can_choose ? h('div', { class: 'q-acts' }, h('button', { class: 'btn gold', onclick: () => accept(o) }, 'اقبل'), h('button', { class: 'btn ghost', onclick: () => reject(o) }, 'ارفض')) : null))
      : h('div', { class: 'muted' }, m.waiting ? `بنجمع لك عروض من الموردين (${m.waiting} لسه ما ردوش). هتظهر هنا أول ما توصل.` : 'لسه مفيش عروض متاحة. هنبلّغك أول ما يوصل عرض.'));
}
function portalRequests() {
  const R = PORTAL.home.requests; const BG = { 'بانتظار موافقة الشركة': '#FFE699', 'اختار من العروض': '#F4B183', 'بنجمع لك عروض': '#BDD7EE', 'جاري التسعير': '#BDD7EE', 'تم إرسال عرض السعر': '#F4B183', 'تم الاتفاق': '#C6EFCE', 'مرفوض': '#F8CBAD', 'ملغي': '#D9D9D9' };
  if (R.some(x => x.market && x.market.left > 0)) PORTAL.timer = setInterval(() => { if (!modalEl && !document.querySelector('.overlay.dlg')) portalRoute(); }, 30000);   // العروض بتوصل والعميل فاتح الصفحة
  portalShell('requests', h('div', { class: 'head' }, h('h1', { class: 'dz-h1' }, 'طلباتي'), h('span', { class: 'sp' }), PORTAL.home.perms.request ? h('button', { class: 'btn gold', onclick: requestForm }, icon(IC.plus, 18), h('span', {}, 'طلب نقل جديد')) : null),
    h('div', { class: 'p-list' }, R.length ? R.map(x => h('div', { class: 'ship', style: 'cursor:default' }, h('div', { class: 'ship-h' }, h('b', {}, tripTitle(x)), h('span', { class: 'badge', style: 'background:' + (BG[x.state] || '#eee') }, x.state)),
      h('div', { class: 'muted' }, [x.code, fmtDate(x.date), x.cargo, x.tons ? x.tons + ' طن' : '', x.trucks_needed ? x.trucks_needed + ' شاحنة' : '', x.trips ? `تم تنفيذ ${x.trips} رحلة` : ''].filter(Boolean).join(' • ')), x.note ? h('div', { class: 'err' }, x.note) : null,
      'price' in x && x.price != null ? h('div', { class: 'ship-m' }, h('span', {}, 'السعر للشاحنة: ', h('b', {}, pMoney(x.price, x.currency)))) : null, x.calc ? calcChip(x.calc.terms, x.calc.unit_price, x.calc.unit, x.currency) : null, x.det ? detParty(x.det, x.currency) : null, x.market ? clientOffers(x) : null)) : h('div', { class: 'panel muted' }, 'لسه ما بعتش طلبات. اضغط "طلب نقل جديد".')));
}
// ---------- تطبيق المورد: طلبات عروض الأسعار ----------
function portalQuoteForm(x) {
  const pr = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', value: x.price ?? '' }), bs = h('select', {}, (x.tons ? ['للنقلة', 'للطن'] : ['للنقلة']).map(b => h('option', { value: b, selected: x.basis === b }, b === 'للنقلة' ? 'للنقلة كلها (الشاحنة الواحدة)' : 'للطن'))), tk = h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', value: x.trucks ?? x.trucks_needed ?? 1 }), av = h('input', { type: 'date', value: x.available_date || '' }), nt = h('textarea', { rows: 2, maxlength: 300 }, x.note || ''), err = h('div', { class: 'err' });
  modal('عرض سعرك — ' + tripTitle(x), h('div', {}, h('div', { class: 'muted', style: 'margin-bottom:8px' }, [x.cargo, x.tons ? x.tons + ' طن' : '', x.trucks_needed ? `مطلوب ${x.trucks_needed} شاحنة` : ''].filter(Boolean).join(' • ')), x.det ? detParty(x.det) : null,
    h('div', { class: 'grid' }, h('div', { class: 'field' }, h('label', {}, `السعر (${curOf(x.currency)}) *`), pr), h('div', { class: 'field' }, h('label', {}, 'السعر محسوب'), bs), h('div', { class: 'field' }, h('label', {}, 'عدد الشاحنات اللي تقدر توفرها'), tk), h('div', { class: 'field' }, h('label', {}, 'متاح من تاريخ'), av), h('div', { class: 'field full' }, h('label', {}, 'ملاحظات'), nt)), err,
    h('small', { class: 'muted' }, 'تقدر تعدّل سعرك لحد ما الشركة تختار. سعرك مش بيظهر لأي مورد تاني.')),
    [h('button', { class: 'btn gold', onclick: async () => { try { await api('portal/quotes/' + encodeURIComponent(x.code), { method: 'POST', body: { price: numVal(pr), basis: bs.value, trucks: numVal(tk), available_date: av.value || null, note: nt.value } }); closeModal(); toast('تم إرسال سعرك للشركة'); portalRoute(); } catch (e) { err.textContent = tr(e.message); } } }, x.price != null ? 'حفظ السعر الجديد' : 'إرسال السعر')], 720);
}
function portalQuotes() {
  const Q = PORTAL.home.quotes || []; const BG = Q_BG;
  const withdraw = async (x) => { const n = await askText('سبب إلغاء العرض (هيتبلّغ بيه العميل والشركة):', '', { required: true, ok: 'إلغاء العرض' }); if (!n) return; try { await api('portal/quotes/' + encodeURIComponent(x.code), { method: 'POST', body: { cancel: true, note: n } }); toast('تم إلغاء عرضك وإبلاغ الشركة'); portalRoute(); } catch (e) { fail(e); portalRoute(); } };
  const acceptT = async (x) => { if (!await askConfirm(`تقبل السعر المعروض ${pMoney(x.target, x.currency)} للشاحنة على نقلة ${tripTitle(x)}؟`, 'اقبل السعر')) return; try { await api('portal/quotes/' + encodeURIComponent(x.code), { method: 'POST', body: { accept: true } }); toast('تم قبول السعر وإبلاغ الشركة'); } catch (e) { fail(e); } portalRoute(); };
  const decline = async (x) => { const n = await askText('سبب رفض الطلب (اختياري):', '', { ok: 'ارفض' }); if (n === null) return; try { await api('portal/quotes/' + encodeURIComponent(x.code), { method: 'POST', body: { decline: true, note: n } }); toast('تم تسجيل رفضك'); portalRoute(); } catch (e) { fail(e); } };
  const card = (x) => h('div', { class: 'ship q-card' + (x.open && x.status === 'بانتظار الرد' ? ' need' : ''), style: 'cursor:default' },
    h('div', { class: 'ship-h' }, h('b', {}, tripTitle(x)), h('span', { class: 'badge', style: 'background:' + (BG[x.status] || '#eee') }, x.state), x.late && x.open ? h('span', { class: 'badge', style: 'background:#F8CBAD' }, 'فات ميعاد الرد') : null),
    h('div', { class: 'muted' }, [x.code, fmtDT(x.requested_at), x.cargo, x.tons ? x.tons + ' طن' : '', x.trucks_needed ? `مطلوب ${x.trucks_needed} شاحنة` : ''].filter(Boolean).join(' • ')),
    x.note_out ? h('div', { class: 'q-note' }, x.note_out) : null, x.calc ? calcChip(x.calc.terms) : null, x.det ? detParty(x.det, x.currency) : null,
    x.open && x.status === 'بانتظار الرد' && x.deadline ? h('div', { class: 'muted' }, `آخر ميعاد للرد: ${fmtDT(x.deadline)} (${leftTxt(x.deadline)})`) : null,
    x.price != null ? h('div', { class: 'ship-m' }, h('span', {}, 'سعرك: ', h('b', {}, pMoney(x.price, x.currency)), ' ', x.basis), x.trucks ? h('span', {}, `شاحنات: ${x.trucks}`) : null, x.available_date ? h('span', {}, 'متاح من ' + fmtDate(x.available_date)) : null) : null,
    x.status === 'مقبول' ? h('div', { class: 'asst-chk ' + (x.can_withdraw ? 'warn' : 'ok'), style: 'margin-top:8px' }, h('span', {}, x.can_withdraw ? `عرضك اتقبل${x.take ? ` (${x.take} شاحنة)` : ''}. لو مش هتقدر تنفّذ، الغِ قبل ${fmtDT(x.cancel_until).slice(-5)}. بعد كده العرض ملزم.` : `عرضك مقبول وملزم${x.take ? ` (${x.take} شاحنة)` : ''}. الشركة هتتواصل معاك لتجهيز الرحلة.`), x.can_withdraw ? h('button', { class: 'btn sm danger', onclick: () => withdraw(x) }, 'إلغاء العرض') : null) : null,
    x.open && x.target ? h('div', { class: 'q-target' }, h('span', {}, 'السعر المعروض عليك: '), h('b', {}, pMoney(x.target, x.currency)), h('span', {}, ' للشاحنة'), x.agreed && x.status === 'تم الرد' ? h('span', { class: 'badge', style: 'background:#C6EFCE;margin-inline-start:6px' }, 'قبلته') : null) : null,
    x.open ? h('div', { class: 'q-acts' }, x.target && !(x.agreed && x.status === 'تم الرد') ? h('button', { class: 'btn gold', onclick: () => acceptT(x) }, 'اقبل السعر') : null,
      h('button', { class: 'btn' + (x.target && !(x.agreed && x.status === 'تم الرد') ? '' : ' gold'), onclick: () => portalQuoteForm(x) }, x.target ? 'اقترح سعر تاني' : x.price != null && x.status === 'تم الرد' ? 'تعديل السعر' : 'ابعت سعرك'), x.status !== 'اعتذر' ? h('button', { class: 'btn ghost', onclick: () => decline(x) }, 'ارفض') : null) : null);
  const open = Q.filter(x => x.open || x.can_withdraw), done = Q.filter(x => !x.open && !x.can_withdraw);
  if (Q.some(x => x.can_withdraw)) PORTAL.timer = setInterval(() => { if (!modalEl && !document.querySelector('.overlay.dlg')) portalRoute(); }, 30000);
  portalShell('quotes', h('h1', { class: 'dz-h1' }, 'طلبات عروض الأسعار'), h('div', { class: 'muted dz-hello' }, 'الشركة بتطلب سعرك على نقلات جديدة. ابعت سعرك من هنا، وهتعرف لو عرضك اتقبل.'),
    h('div', { class: 'p-list' }, open.length ? open.map(card) : h('div', { class: 'panel muted' }, 'مفيش طلبات مستنية ردّك دلوقتي.')),
    done.length ? [h('h4', { class: 'q-h4' }, 'طلبات سابقة'), h('div', { class: 'p-list' }, done.map(card))] : null);
}
function portalTrucks() {
  const hm = PORTAL.home, T = hm.trucks, L = hm.lists;
  const add = L ? h('button', { class: 'btn', onclick: () => portalForm('إضافة شاحنة', 'portal/trucks', [['head_plate', 'لوحة الرأس *'], ['trailer_plate', 'لوحة المقطورة'], ['type', 'نوع الشاحنة *', 'select', L.truck_types], ['brand', 'الماركة', 'select', L.brands], ['model', 'الموديل'], ['year', 'سنة الصنع', 'number'], ['tons', 'الحمولة (طن)', 'number'], ['head_exp', 'انتهاء ترخيص الرأس', 'date'], ['trailer_exp', 'انتهاء ترخيص المقطورة', 'date'], ['insurance_exp', 'انتهاء التأمين', 'date']], 'تمت إضافة الشاحنة وبانتظار موافقة الشركة') }, icon(IC.plus, 18), h('span', {}, 'إضافة شاحنة')) : null;
  portalShell('trucks', h('div', { class: 'head' }, h('h1', { class: 'dz-h1' }, `الشاحنات (${T.length})`), h('span', { class: 'sp' }), add), h('div', { class: 'tbl' }, h('table', {}, h('thead', {}, h('tr', {}, ['الكود', 'لوحة الرأس', 'لوحة المقطورة', 'النوع', 'الموافقة', 'الحالة', 'التراخيص', 'أقرب انتهاء', 'أيام متبقية'].map(x => h('th', {}, x)))),
    h('tbody', {}, T.length ? T.map(t => h('tr', { style: 'cursor:default' }, h('td', {}, t.code), h('td', {}, t.head_plate), h('td', {}, t.trailer_plate), h('td', {}, t.type), h('td', {}, apprBadge(t)), h('td', {}, t.status), h('td', {}, pBadge(t.license_status, ['ساري'])), h('td', {}, fmtDate(t.nearest_exp)), h('td', { class: 'num' }, t.days_left ?? ''))) : h('tr', {}, h('td', { colspan: 9, class: 'muted' }, 'لا توجد شاحنات مسجّلة'))))));
}
function portalDrivers() {
  const hm = PORTAL.home, R = hm.drivers, L = hm.lists;
  const add = L ? h('button', { class: 'btn', onclick: () => portalForm('إضافة سائق', 'portal/drivers', [['name', 'الاسم الرباعي *'], ['phone', 'رقم الموبايل', 'tel'], ['national_id', 'الرقم القومي (14 رقم)', 'tel'], ['license_no', 'رقم رخصة القيادة'], ['license_class', 'درجة الرخصة', 'select', L.license_classes], ['license_exp', 'انتهاء الرخصة', 'date']], 'تمت إضافة السائق وبانتظار موافقة الشركة') }, icon(IC.plus, 18), h('span', {}, 'إضافة سائق')) : null;
  portalShell('drivers', h('div', { class: 'head' }, h('h1', { class: 'dz-h1' }, `السائقين (${R.length})`), h('span', { class: 'sp' }), add), h('p', { class: 'muted', style: 'margin-top:-4px' }, 'السائقين اللي سجّلتهم من تطبيقك واللي اشتغلوا على شاحناتك. السائق مش مربوط بمورد: الشركة تقدر تطلّعه مع أي شاحنة.'), h('div', { class: 'tbl' }, h('table', {}, h('thead', {}, h('tr', {}, ['الكود', 'الاسم', 'التليفون', 'الموافقة', 'الحالة', 'الرخصة', 'انتهاء الرخصة'].map(x => h('th', {}, x)))),
    h('tbody', {}, R.length ? R.map(d => h('tr', { style: 'cursor:default' }, h('td', {}, d.code), h('td', {}, d.name), h('td', { dir: 'ltr' }, d.phone), h('td', {}, apprBadge(d)), h('td', {}, d.status), h('td', {}, pBadge(d.license_status, ['سارية'])), h('td', {}, fmtDate(d.license_exp)))) : h('tr', {}, h('td', { colspan: 7, class: 'muted' }, 'لا يوجد سائقين مسجّلين'))))));
}

// ---------- التطبيقات الأربعة: نفس الواجهة من مسارات مختلفة (/client/ /supplier/ /driver/ /staff/) ----------
const APPS = { client: { t: 'تطبيق العملاء', name: 'اسم الشركة / العميل' }, supplier: { t: 'تطبيق الموردين', name: 'اسم المورد / المؤسسة' }, driver: { t: 'تطبيق السائقين', name: 'الاسم الرباعي' }, staff: { t: 'تطبيق الموظفين', name: 'الاسم' }, agent: { t: 'تطبيق الوكلاء', name: 'الاسم الرباعي' } };
const APP = APPS[location.pathname.split('/')[1]] ? location.pathname.split('/')[1] : '';
const KIND_NAMES = { client: 'عميل', supplier: 'مورد (صاحب شاحنات)', driver: 'سائق', staff: 'موظف في الشركة', agent: 'وكيل ديزل' };
const AG_TRACKS = ['استقطاب سائقين وملاك فقط', 'استقطاب ومتابعة تشغيل', 'إدارة أسطول (سيارات الغير)'];
// كود وكيل ديزل من رابط الوكيل (?agent=AG-001): بيتحفظ لحد ما السائق أو المورد يسجّل، فيتحسب للوكيل
const AGENT_REF = { get: () => { try { return localStorage.getItem('agent-ref') || ''; } catch { return ''; } }, set: (v) => { try { v ? localStorage.setItem('agent-ref', v) : localStorage.removeItem('agent-ref'); } catch {} } };
const AGENT_URL = (new URLSearchParams(location.search).get('agent') || '').trim().toUpperCase(); if (/^AG-\d{1,6}$/.test(AGENT_URL)) AGENT_REF.set(AGENT_URL);
let installEvt = null; window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; });
if ('serviceWorker' in navigator) window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}); });
const standalone = () => (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
function icon(paths, size = 20) { const ns = 'http://www.w3.org/2000/svg'; const s = document.createElementNS(ns, 'svg'); for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) s.setAttribute(k, v); for (const d of paths) { const p = document.createElementNS(ns, 'path'); p.setAttribute('d', d); s.append(p); } return s; }
const IC = { install: ['M12 3v12', 'M7 10l5 5 5-5', 'M5 21h14'], menu: ['M4 6h16', 'M4 12h16', 'M4 18h16'], plus: ['M12 5v14', 'M5 12h14'], upload: ['M12 16V4', 'M7 9l5-5 5 5', 'M5 20h14'], pin: ['M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z', 'M12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z'] };
const olist = (items) => h('ol', { class: 'asst-steps' }, items.map(x => h('li', {}, x)));
function installButton() {
  if (standalone()) return null;
  if (APP !== 'staff') return brand() === 'ديزل' ? h('a', { class: 'btn install', href: PLAY_URL, target: '_blank', rel: 'noopener' }, icon(IC.install), h('span', {}, 'حمّل التطبيق من جوجل بلاي')) : null;
  return h('button', { class: 'btn install', onclick: doInstall }, icon(IC.install), h('span', {}, 'تثبيت التطبيق على الموبايل'));
}
async function doInstall() {
  if (installEvt) { const ev = installEvt; installEvt = null; ev.prompt(); try { await ev.userChoice; } catch {} return; }
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  modal('تثبيت ' + APPS[APP].t, h('div', { style: 'text-align:center' }, h('img', { class: 'app-ic', src: `/icons/${APP}-192.png`, alt: '' }), h('div', { style: 'text-align:start' }, ios ? olist(['افتح الصفحة دي من متصفح سفاري.', 'اضغط زر المشاركة أسفل الشاشة.', 'اختار "إضافة إلى الشاشة الرئيسية".']) : olist(['افتح الصفحة دي من جوجل كروم.', 'اضغط القائمة ⋮ أعلى الشاشة.', 'اختار "تثبيت التطبيق" أو "إضافة إلى الشاشة الرئيسية".']))), [], 440);
}
// زر الدخول بجوجل (يظهر فقط لو مدير النظام فعّله من الإعدادات)
let gsiP = null;
function loadGsi() { if (window.google && window.google.accounts) return Promise.resolve(); if (!gsiP) gsiP = new Promise((ok, no) => { const s = h('script', { src: 'https://accounts.google.com/gsi/client' }); s.onload = () => ok(); s.onerror = () => { gsiP = null; no(new Error('gsi')); }; document.head.append(s); }); return gsiP; }
async function googleButton(el, clientId, kindFn) {
  if (!clientId || !el) return; try { await loadGsi(); } catch { return; } if (!document.body.contains(el)) return;
  window.google.accounts.id.initialize({ client_id: clientId, callback: async (r) => { try { await api('google', { method: 'POST', body: { credential: r.credential, kind: kindFn ? kindFn() : undefined } }); await boot(); } catch (e) { toast(e.message, true); } } });
  window.google.accounts.id.renderButton(el, { theme: 'outline', size: 'large', text: kindFn ? 'signup_with' : 'signin_with', locale: 'ar', width: Math.max(200, Math.min(320, el.clientWidth || 300)) });
}
async function publicInfo() { if (!S.pub) { try { S.pub = await (await fetch('/api/public')).json(); } catch { S.pub = {}; } } return S.pub; }

// ---------- إنشاء حساب جديد ----------
function showSignup(preset) { siteEvent('signup'); siteEntryState('#signup');
  assistRemove(); let kind = APP || (KIND_NAMES[preset] ? preset : 'client'); const v = { agent: AGENT_REF.get(), contact: '' }; const err = h('div', { class: 'err' });
  const inp = (k, attrs) => { const i = h('input', Object.assign({ value: v[k] || '', oninput: (e) => { v[k] = e.target.value; } }, attrs || {})); return i; };
  const fld = (l, w, hint) => h('div', { class: 'field' }, h('label', {}, l), w, hint ? h('small', { class: 'muted' }, hint) : null);
  const go = async () => { err.textContent = tr('');
    if ((v.password || '').length < 8) { err.textContent = tr('كلمة المرور 8 أحرف على الأقل'); return; } if (v.password !== v.password2) { err.textContent = tr('كلمتين المرور مش زي بعض'); return; }
    try { await api('signup', { method: 'POST', body: { kind, name: v.name, phone: v.phone, password: v.password, contact: kind === 'agent' ? (v.contact || AG_TRACKS[0]) : v.contact, address: v.address, trucks_count: v.trucks_count, note: v.note, agent: kind === 'driver' || kind === 'supplier' ? v.agent : undefined, website: v.website } }); AGENT_REF.set(''); S.tmpPw = null; await boot(); } catch (e) { err.textContent = tr(e.message); } };
  const draw = () => {
    const biz = kind === 'client' || kind === 'supplier';
    mount(entryWrap(h('div', { class: 'login wide' }, SITE ? null : prefsBar('compact login-prefs'), h('img', { class: 'app-ic', src: SITE ? '/icons/site-192.png' : `/icons/${kind}-192.png`, alt: '' }), h('h1', {}, 'إنشاء حساب جديد'), h('p', {}, 'سجّل بياناتك، وبعدها ارفع مستنداتك. الإدارة هتراجعها وتفعّل حسابك.'),
      APP ? null : fld('نوع الحساب', h('select', { onchange: (e) => { kind = e.target.value; draw(); } }, Object.entries(KIND_NAMES).map(([k, l]) => h('option', { value: k, selected: k === kind }, l)))),
      fld(APPS[kind].name + ' *', inp('name', { autocomplete: 'name' })), fld('رقم الموبايل *', inp('phone', { type: 'tel', inputmode: 'tel', dir: 'ltr', placeholder: '01012345678', autocomplete: 'tel' }), 'هو اسم المستخدم اللي هتدخل بيه'),
      fld('كلمة المرور * (8 أحرف على الأقل)', inp('password', { type: 'password', autocomplete: 'new-password' })), fld('أعد كتابة كلمة المرور *', inp('password2', { type: 'password', autocomplete: 'new-password' })),
      biz ? fld('الشخص المسؤول', inp('contact')) : null, fld(kind === 'agent' ? 'المحافظة والمنطقة اللي هتشتغل فيها *' : 'العنوان / المنطقة', inp('address')), kind === 'supplier' ? fld('عدد الشاحنات عندك', inp('trucks_count', { type: 'number', inputmode: 'numeric', min: 1 })) : null,
      kind === 'agent' ? [fld('مجال الوكالة', h('select', { onchange: (e) => { v.contact = e.target.value; } }, AG_TRACKS.map(x => h('option', { value: x, selected: x === v.contact }, x)))), fld('عدد السائقين والملاك اللي تقدر تسجّلهم', inp('trucks_count', { type: 'number', inputmode: 'numeric', min: 1 })), fld('خبرتك في النقل (اختياري)', inp('note'))] : null,
      kind === 'driver' || kind === 'supplier' ? fld('كود الوكيل (اختياري)', inp('agent', { dir: 'ltr', placeholder: 'AG-001' }), 'لو وكيل ديزل هو اللي عرّفك علينا اكتب الكود بتاعه') : null,
      h('div', { class: 'hp', 'aria-hidden': 'true' }, inp('website', { tabindex: -1, autocomplete: 'off' })),
      err, h('button', { class: 'btn', onclick: go }, 'إنشاء الحساب'), h('div', { id: 'gbtn', class: 'gbtn' }), h('button', { class: 'btn ghost', onclick: () => showLogin() }, 'عندي حساب، تسجيل الدخول'))), true);
    publicInfo().then(p => googleButton($('#gbtn'), p.google_client_id, () => kind));
  };
  draw();
}

// ---------- حساب تحت المراجعة: المتقدّم يرفع مستنداته وينتظر اعتماد الإدارة ----------
const APPL = { timer: null, last: '', busy: false };
const DOC_BADGE = { 'مطلوب': '#F8CBAD', 'مرفوع': '#FFE699', 'معتمد': '#C6EFCE', 'مرفوض': '#F8CBAD' };
const DOC_TEXT = { 'مطلوب': 'مطلوب رفعه', 'مرفوع': 'تم الرفع — بانتظار المراجعة', 'معتمد': 'معتمد', 'مرفوض': 'مرفوض — ارفعه تاني' };
// تصغير صور الموبايل قبل الرفع (أسرع وأخف على الباقة). الـ PDF يترفع زي ما هو.
function fileToUpload(f) {
  const raw = () => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok({ name: f.name, data: String(r.result).split(',')[1] || '' }); r.onerror = () => no(new Error('تعذرت قراءة الملف')); r.readAsDataURL(f); });
  if (!/^image\/(jpeg|png|webp)$/.test(f.type) || f.size < 600 * 1024) return raw();
  return new Promise((ok) => { const img = new Image(); const url = URL.createObjectURL(f);
    img.onload = () => { try { const k = Math.min(1, 1900 / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); ok({ name: f.name.replace(/\.[^.]+$/, '') + '.jpg', data: c.toDataURL('image/jpeg', 0.85).split(',')[1] }); } catch { raw().then(ok); } };
    img.onerror = () => { URL.revokeObjectURL(url); raw().then(ok); }; img.src = url; });
}
async function applicantApp() {
  clearInterval(APPL.timer); const m = S.meta;
  const fetchIt = async () => { try { return await api('me/onboarding'); } catch (e) { if (e.message !== 'سجّل الدخول') { try { await boot(); } catch { showEntry(); } } return null; } };   // 403 = الحساب اتفعّل، ندخل على التطبيق الفعلي
  let d = await fetchIt(); if (!d) return;
  const editData = () => { const s = d.signup; const biz = s.kind === 'client' || s.kind === 'supplier'; const nm = h('input', { value: s.name }), ph = h('input', { value: s.phone, type: 'tel', dir: 'ltr' }), ct = h('input', { value: s.contact }), ad = h('input', { value: s.address }), nt = h('textarea', { rows: 2 }, s.note), err = h('div', { class: 'err' });
    modal('تعديل بياناتي', h('div', { class: 'grid' }, h('div', { class: 'field' }, h('label', {}, APPS[s.kind].name), nm), h('div', { class: 'field' }, h('label', {}, 'رقم الموبايل'), ph), biz ? h('div', { class: 'field' }, h('label', {}, 'الشخص المسؤول'), ct) : null, h('div', { class: 'field' }, h('label', {}, 'العنوان / المنطقة'), ad), h('div', { class: 'field full' }, h('label', {}, 'ملاحظات للإدارة'), nt), err),
      [h('button', { class: 'btn', onclick: async () => { try { const b = { name: nm.value, address: ad.value, note: nt.value }; if (biz) b.contact = ct.value; if (ph.value !== s.phone) b.phone = ph.value; await api('me/onboarding', { method: 'PUT', body: b }); closeModal(); toast('تم الحفظ'); refresh(true); } catch (e) { err.textContent = tr(e.message); } } }, 'حفظ')], 620); };
  const upload = async (doc, input, msg) => { const f = input.files[0]; if (!f) return; if (f.size > (/^image\/(jpeg|png|webp)$/.test(f.type) ? 20 : 8) * 1024 * 1024) { msg.textContent = tr('الملف أكبر من المسموح (8 ميجا للـ PDF، والصور بتتصغّر لوحدها)'); return; } APPL.busy = true; msg.textContent = tr('جاري الرفع…');
    try { const u = await fileToUpload(f); await api('me/docs/' + doc.id, { method: 'POST', body: u }); toast('تم رفع ' + doc.title); await refresh(true); } catch (e) { msg.textContent = tr(e.message); } finally { APPL.busy = false; input.value = ''; } };
  const draw = () => {
    const s = d.signup, docs = d.docs; const up = docs.filter(x => x.status !== 'مطلوب' && x.status !== 'مرفوض').length, okN = docs.filter(x => x.status === 'معتمد').length; const stage = !docs.length ? 2 : up < docs.length ? 1 : okN < docs.length ? 2 : 3;
    const step = (i, t, sub) => h('div', { class: 'step' + (i < stage ? ' done' : i === stage ? ' now' : '') }, h('i', {}, i < stage ? '✓' : String(i + 1)), h('span', {}, t), sub ? h('small', {}, sub) : null);
    const phoneBox = d.needs_phone ? (() => { const ph = h('input', { type: 'tel', dir: 'ltr', placeholder: '01012345678' }), er = h('div', { class: 'err' }); return h('div', { class: 'panel' }, h('h4', {}, 'اكتب رقم موبايلك'), h('p', { class: 'muted', style: 'margin-top:0' }, 'الإدارة محتاجة رقمك عشان تتواصل معاك وتفعّل الحساب.'), h('div', { class: 'bar' }, ph, h('button', { class: 'btn', onclick: async () => { try { await api('me/onboarding', { method: 'PUT', body: { phone: ph.value } }); toast('تم الحفظ'); refresh(true); } catch (e) { er.textContent = tr(e.message); } } }, 'حفظ')), er); })() : null;
    mount(h('div', { class: 'portal' },
      h('header', { class: 'dz-top' }, brandLogo('#/', () => { window.scrollTo({ top: 0, behavior: 'smooth' }); }), h('div', { class: 'dz-sub' }, s.name, h('small', {}, `حساب ${s.kind_name}`)), h('span', { class: 'sp' }), prefsBar(), h('button', { class: 'btn ghost sm', onclick: logout }, 'خروج')),
      h('main', { class: 'p-main' },
        h('div', { class: 'panel' }, h('h3', { style: 'margin:0 0 4px' }, 'حسابك تحت المراجعة'), h('div', { class: 'muted' }, 'ارفع المستندات المطلوبة. لما الإدارة تعتمدها حسابك هيتفعّل والصفحة دي هتتحول للتطبيق لوحدها.'),
          h('div', { class: 'steps' }, step(0, 'إنشاء الحساب'), step(1, 'رفع المستندات', docs.length ? `${up} من ${docs.length}` : ''), step(2, 'مراجعة الإدارة', docs.length ? `${okN} معتمد` : ''), step(3, 'تفعيل الحساب'))),
        phoneBox,
        s.kind === 'agent' ? h('div', { class: 'panel' }, h('h4', {}, 'بعد التفعيل'), h('div', { class: 'muted' }, 'هنتواصل معاك نتفق على عقد الوكالة. وأول ما حسابك يتفعّل هتاخد كود ورابط خاص بيك تسجّل بيه السائقين والملاك، وتتابع نقلاتهم وعمولتك من هنا.')) : null,
        h('div', { class: 'panel' }, h('h4', {}, 'المستندات المطلوبة'), docs.length ? docs.map(x => { const input = h('input', { type: 'file', accept: 'image/*,.pdf', hidden: true }), msg = h('small', { class: 'err' }); input.addEventListener('change', () => upload(x, input, msg));
          return h('div', { class: 'doc' }, h('div', { class: 'doc-h' }, h('b', {}, x.title), h('span', { class: 'badge', style: 'background:' + DOC_BADGE[x.status] }, DOC_TEXT[x.status])),
            x.note ? h('div', { class: x.status === 'مرفوض' ? 'err' : 'muted' }, (x.status === 'مرفوض' ? 'سبب الرفض: ' : '') + x.note) : null,
            h('div', { class: 'doc-a' }, x.status !== 'معتمد' ? h('button', { class: 'btn sm' + (x.has_file ? ' ghost' : ''), onclick: () => input.click() }, icon(IC.upload, 16), h('span', {}, x.has_file ? 'رفع ملف آخر' : 'رفع صورة أو PDF')) : null, x.has_file ? h('a', { class: 'btn ghost sm', href: `/api/me/docs/${x.id}/file`, target: '_blank', rel: 'noopener' }, 'عرض الملف') : null, input, msg)); }) : h('div', { class: 'muted' }, 'الإدارة لسه ما طلبتش مستندات. هتظهر هنا أول ما تتطلب.'),
          h('small', { class: 'muted' }, 'صورة واضحة من الموبايل أو ملف PDF.')),
        s.kind === 'client' ? h('div', { class: 'panel' }, h('h4', {}, 'جرّب دلوقتي: اطلب نقلة'), h('p', { class: 'muted', style: 'margin:0 0 10px' }, 'ابعت طلبك من غير ما تستنى. هيتراجع ويتسعّر أول ما حسابك يتفعّل، ومفيش تنفيذ قبل موافقة الإدارة.'),
          d.can_request && d.requests.length < d.max_requests ? h('button', { class: 'btn gold', onclick: () => portalForm('طلب نقل جديد', 'me/requests', [['from_place', 'مكان التحميل *'], ['to_place', 'مكان التسليم *'], ['cargo', 'نوع البضاعة'], ['tons', 'الحمولة (طن)', 'number'], ['trucks_needed', 'عدد الشاحنات', 'number'], ['notes', 'ملاحظات (ميعاد التحميل، تفاصيل…)', 'textarea']], 'تم حفظ الطلب، وهيتراجع بعد تفعيل حسابك', () => refresh(true)) }, icon(IC.plus, 18), h('span', {}, 'طلب نقل جديد')) : h('small', { class: 'muted' }, `وصلت للحد (${d.max_requests} طلبات) قبل التفعيل.`),
          d.requests.length ? h('div', { class: 'p-list', style: 'margin-top:12px' }, d.requests.map(r => h('div', { class: 'ship', style: 'cursor:default' }, h('div', { class: 'ship-h' }, h('b', {}, `${r.from_place} ← ${r.to_place}`), h('span', { class: 'badge', style: 'background:#FFE699' }, 'مستني تفعيل حسابك'), h('span', { class: 'sp' }), h('button', { class: 'btn ghost sm', onclick: async () => { if (!await askConfirm('إلغاء الطلب ده؟')) return; try { await api('me/requests/' + r.id, { method: 'DELETE' }); refresh(true); } catch (e) { fail(e); } } }, 'إلغاء')),
            h('div', { class: 'muted' }, [fmtDate(r.created_at), r.cargo, r.tons ? r.tons + ' طن' : '', r.trucks_needed ? r.trucks_needed + ' شاحنة' : '', r.notes].filter(Boolean).join(' • '))))) : null) : null,
        h('div', { class: 'panel' }, h('h4', {}, 'بياناتي ', h('button', { class: 'btn ghost sm', style: 'margin-inline-start:8px', onclick: editData }, 'تعديل')), h('div', { class: 'info' }, [['الاسم', s.name], ['الموبايل', s.phone || '—'], [s.kind === 'agent' ? 'مجال الوكالة' : 'الشخص المسؤول', s.contact], [s.kind === 'agent' ? 'منطقة الشغل' : 'العنوان', s.address], [s.kind === 'agent' ? 'عدد السائقين والملاك المتوقع' : 'عدد الشاحنات', s.trucks_count], ['ملاحظات', s.note]].filter(x => x[1] != null && x[1] !== '').map(([l, val]) => h('div', {}, h('span', {}, l), String(val))))),
        d.whatsapp ? h('div', { class: 'p-sos' }, waButton(d.whatsapp, 'استفسار؟ كلّمنا على واتساب', `استفسار عن تسجيل ${s.name} (${s.phone || ''}): `)) : null)));
  };
  async function refresh(force) { if (!force && (APPL.busy || modalEl)) return; const x = await fetchIt(); if (!x) { clearInterval(APPL.timer); return; } const sig = JSON.stringify(x); if (force || sig !== APPL.last) { d = x; APPL.last = sig; draw(); } }
  APPL.last = JSON.stringify(d); draw(); APPL.timer = setInterval(() => { if (!S.meta || !S.meta.applicant) { clearInterval(APPL.timer); return; } refresh(false); }, 25000);
}

// ---------- تطبيق السائق ----------
const DRV = { timer: null, home: null, watch: null, tick: null, wake: null, latest: null, queue: [], lastSent: 0, sharing: false, every: 20, busy: false, code: null };
const drvMem = { get: () => { try { return localStorage.getItem('drv-share') || ''; } catch { return ''; } }, set: (v) => { try { v ? localStorage.setItem('drv-share', v) : localStorage.removeItem('drv-share'); } catch {} } };
function drvState(cls, txt, last) { const el = $('#drv-state'); if (!el) return; el.className = 'drv-state ' + cls; $('#drv-stxt').textContent = tr(txt); if (last != null) $('#drv-last').textContent = tr(last); }
async function drvLock() { try { if ('wakeLock' in navigator && document.visibilityState === 'visible') { DRV.wake = await navigator.wakeLock.request('screen'); DRV.wake.addEventListener('release', () => { DRV.wake = null; }); } } catch {} }
function drvStart() {
  if (DRV.sharing || !DRV.home || !DRV.home.current) return; if (!('geolocation' in navigator)) { toast('الموبايل ده مش بيدعم تحديد الموقع من المتصفح', true); return; }
  DRV.sharing = true; DRV.code = DRV.home.current.code; drvMem.set(DRV.code); drawDriver(); drvState('warn', 'جاري تحديد موقعك…');
  DRV.watch = navigator.geolocation.watchPosition((p) => { const c = p.coords; DRV.latest = { lat: c.latitude, lng: c.longitude, acc: c.accuracy, speed: c.speed, t: Date.now() }; drvFlush(); },
    (e) => { if (e.code === 1) { drvStop(false); toast('الموقع مش مسموح للتطبيق. اسمح بالموقع من إعدادات الموبايل وجرّب تاني.', true); } else if (e.code === 2) drvState('bad', 'الموقع (GPS) مقفول. شغّله من إعدادات الموبايل.'); else drvState('warn', 'جاري البحث عن إشارة الموقع…'); },
    { enableHighAccuracy: true, maximumAge: 10000, timeout: 60000 });
  DRV.tick = setInterval(drvFlush, 5000); drvLock();
}
function drvStop(keepFlag) {
  DRV.sharing = false; if (DRV.watch != null) { navigator.geolocation.clearWatch(DRV.watch); DRV.watch = null; } clearInterval(DRV.tick); DRV.tick = null; if (DRV.wake) { try { DRV.wake.release(); } catch {} DRV.wake = null; }
  DRV.queue = []; DRV.latest = null; if (!keepFlag) drvMem.set(''); if (S.meta && S.meta.driver && DRV.home) drawDriver();
}
async function drvFlush() {
  if (!DRV.sharing || DRV.busy) return; const now = Date.now(); const q = DRV.queue;
  if (DRV.latest && now - (q.length ? q[q.length - 1].t : DRV.lastSent) >= DRV.every * 1000 - 500) { q.push(DRV.latest); DRV.latest = null; if (q.length > 40) DRV.queue = q.slice(-40); }
  if (!DRV.queue.length) { if (DRV.lastSent && now - DRV.lastSent > DRV.every * 4000) drvState('warn', 'مفيش إشارة موقع جديدة'); return; }
  DRV.busy = true; const batch = DRV.queue.slice();
  try { const r = await api('driver/points', { method: 'POST', body: { points: batch } }); DRV.queue = DRV.queue.slice(batch.length); if (r.ended) { drvStop(false); driverApp(); return; }
    DRV.lastSent = Date.now(); DRV.every = r.every || DRV.every; const a = batch[batch.length - 1].acc; drvState('on', 'جاري مشاركة موقعك', 'آخر إرسال: ' + new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }) + (a ? ' • الدقة ' + Math.round(a) + ' متر' : ''));
  } catch (e) { if (S.meta) drvState('warn', 'النت ضعيف، هنبعت أول ما يرجع'); } finally { DRV.busy = false; }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && DRV.sharing) { drvLock(); drvFlush(); } });
window.addEventListener('online', () => { if (DRV.sharing) drvFlush(); });
// زر رفع صورة إثبات التسليم (إيصال الاستلام الموقّع) من تطبيق السائق
function podButton(x) {
  const inp = h('input', { type: 'file', accept: 'image/*,.pdf', hidden: true }), msg = h('small', { class: 'muted' });
  inp.onchange = async () => { const f = inp.files[0]; if (!f) return; if (f.size > 20 * 1024 * 1024) { msg.textContent = tr('الملف كبير جداً'); return; } msg.textContent = tr('جاري الرفع…');
    try { const up = await fileToUpload(f); await api('driver/pod', { method: 'POST', body: { code: x.code, name: up.name, data: up.data } }); toast('تم رفع إثبات التسليم'); driverApp(); } catch (e) { msg.textContent = tr(e.message); } finally { inp.value = ''; } };
  return h('div', { class: 'drv-pod' }, h('button', { class: 'btn ' + (x.pod ? 'ghost sm' : 'gold'), onclick: () => inp.click() }, x.pod ? 'إضافة صورة تانية' : 'ارفع صورة إثبات التسليم'), inp, x.pod ? null : h('small', { class: 'muted' }, 'صوّر إيصال الاستلام الموقّع من العميل. من غيره مستحق الرحلة مش بيتصرف.'), msg);
}
const DRV_NEXT = { 'تم التحميل': ['تم التحميل', 'تأكيد: الشاحنة اتحمّلت؟'], 'في الطريق': ['اتحركت — في الطريق', 'تأكيد: اتحركت بالحمولة؟'], 'تم التسليم': ['وصلت وسلّمت الحمولة', 'تأكيد: وصلت وسلّمت الحمولة؟ الرحلة هتتقفل ومشاركة الموقع هتقف.'] };
function drawDriver() {
  const d = DRV.home, m = S.meta, t = d.current; const tripLine = (x) => h('div', { class: 'ship', style: 'cursor:default' }, h('div', { class: 'ship-h' }, h('b', {}, tripTitle(x)), h('span', { class: 'badge', style: 'background:' + (PSTATUS[x.cancelled ? 'ملغاة' : x.status] || '#eee') }, x.cancelled ? 'ملغاة' : x.status), x.pod ? h('span', { class: 'badge', style: 'background:#C6EFCE' }, 'إثبات التسليم مرفوع') : null), h('div', { class: 'muted' }, [x.code, fmtDate(x.start_date), x.plate ? 'شاحنة ' + x.plate : '', x.cargo].filter(Boolean).join(' • ')), x.can_pod ? podButton(x) : null);
  const nx = t && t.next ? DRV_NEXT[t.next] : null;
  mount(h('div', { class: 'portal' },
    h('header', { class: 'dz-top' }, brandLogo('#/', () => { window.scrollTo({ top: 0, behavior: 'smooth' }); }), h('div', { class: 'dz-sub' }, d.driver.name, h('small', {}, 'سائق')), h('span', { class: 'sp' }), prefsBar('compact'), h('button', { class: 'btn ghost sm', onclick: changePw }, 'كلمة المرور'), h('button', { class: 'btn ghost sm', onclick: logout }, 'خروج')),
    h('main', { class: 'p-main' },
      t ? h('div', { class: 'panel drv-trip' }, h('small', { class: 'muted' }, 'رحلتك الحالية'), h('h3', {}, tripTitle(t)), h('div', { class: 'muted' }, [t.plate ? 'الشاحنة ' + t.plate : '', t.cargo, t.tons ? t.tons + ' طن' : '', 'رحلة ' + t.code].filter(Boolean).join(' • ')), stepper(t, P_STAGES), t.calc ? calcChip(t.calc.terms) : null, t.det ? h('div', {}, detParty(t.det), t.det.status ? h('div', { class: 'det-line' }, h('span', {}, `أيام الانتظار في التحميل: ${fmtNum(t.det.load_days || 0)}`), h('span', {}, `أيام الانتظار في التعتيق: ${fmtNum(t.det.unload_days || 0)}`), h('span', { class: 'badge', style: 'background:' + (DET_BG[t.det.status] || '#eee') }, t.det.status)) : h('small', { class: 'muted' }, 'لو السيارة اتعطلت في التحميل أو التعتيق بلّغ الشركة عشان تتسجل.')) : null,
          DRV.sharing ? h('div', { class: 'drv-share' }, h('div', { id: 'drv-state', class: 'drv-state warn' }, h('span', { class: 'dot' }), h('b', { id: 'drv-stxt' }, 'جاري تحديد موقعك…')), h('div', { class: 'muted', id: 'drv-last' }, 'لم يُرسل موقع بعد'), h('div', { class: 'asst-chk warn' }, 'سيب التطبيق مفتوح والشاشة شغالة طول الرحلة. لو قفلته المشاركة بتقف لحد ما ترجع له.'), h('button', { class: 'btn ghost', onclick: () => drvStop(false) }, 'إيقاف المشاركة مؤقتاً'))
            : h('div', { class: 'drv-share' }, h('button', { class: 'btn big go', onclick: drvStart }, icon(IC.pin, 24), h('span', {}, 'ابدأ مشاركة الموقع')), h('small', { class: 'muted' }, 'الشركة والعميل هيتابعوا مكان الشاحنة في الرحلة دي بس.')),
          t.waiting_client ? h('div', { class: 'asst-chk warn' }, 'الرحلة مستنية موافقة العميل على السيارة. هتقدر تبدأ أول ما يوافق.') : nx ? h('button', { class: 'btn big gold', onclick: async () => { if (!await askConfirm(nx[1])) return; try { await api('driver/status', { method: 'POST', body: { to: t.next } }); toast('تم التحديث'); if (t.next === 'تم التسليم') drvStop(false); driverApp(); } catch (e) { fail(e); driverApp(); } } }, nx[0]) : null,
          t.to_place ? h('a', { class: 'btn ghost', href: 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(t.to_place), target: '_blank', rel: 'noopener' }, 'افتح الوجهة في خرائط جوجل') : null)
        : h('div', { class: 'panel', style: 'text-align:center' }, h('h3', { style: 'margin:6px 0' }, 'مفيش رحلة جارية دلوقتي'), h('div', { class: 'muted' }, 'أول ما الشركة تسجّل لك رحلة وتعتمدها هتظهر هنا.'), h('button', { class: 'btn ghost', style: 'margin-top:10px', onclick: () => driverApp() }, 'تحديث')),
      h('div', { class: 'cards' }, h('div', { class: 'card' }, h('div', { class: 'n' }, d.stats.month), h('div', { class: 'l' }, 'رحلات سلّمتها هذا الشهر')), h('div', { class: 'card' }, h('div', { class: 'n' }, d.stats.total), h('div', { class: 'l' }, 'إجمالي رحلاتك'))),
      d.history.length ? h('div', {}, h('h4', { style: 'margin:4px 0 8px;color:var(--navy)' }, 'رحلاتك السابقة'), h('div', { class: 'p-list' }, d.history.map(tripLine))) : null,
      d.whatsapp ? h('div', { class: 'p-sos' }, waButton(d.whatsapp, 'للطوارئ: واتساب الشركة', `طوارئ - السائق ${d.driver.name}${t ? ' - رحلة ' + t.code : ''}: `)) : null)));
  if (DRV.sharing) drvState(DRV.lastSent ? 'on' : 'warn', DRV.lastSent ? 'جاري مشاركة موقعك' : 'جاري تحديد موقعك…');
}
async function driverApp() {
  clearInterval(DRV.timer); let d; try { d = await api('driver/home'); } catch (e) { if (e.data && e.data.must_change) { S.meta.user.must_change = true; return forcePw(); } if (e.message !== 'سجّل الدخول') mount(h('div', { class: 'login' }, h('p', { class: 'err' }, e.message), h('button', { class: 'btn', onclick: logout }, 'خروج'))); return; }
  DRV.home = d; DRV.every = d.every || 20;
  if (DRV.sharing && (!d.current || d.current.code !== DRV.code)) drvStop(false); else drawDriver();
  // لو السائق كان بيشارك موقعه في نفس الرحلة وقفل التطبيق، نكمّل لوحدنا لو الإذن موجود
  if (!DRV.sharing && d.current && drvMem.get() === d.current.code && navigator.permissions && navigator.permissions.query) { try { const p = await navigator.permissions.query({ name: 'geolocation' }); if (p.state === 'granted') drvStart(); } catch {} }
  DRV.timer = setInterval(async () => { if (!S.meta || !S.meta.driver) { clearInterval(DRV.timer); return; } if (modalEl) return; try { const x = await api('driver/home'); const ch = JSON.stringify([x.current && [x.current.code, x.current.status], x.history.length]) !== JSON.stringify([DRV.home.current && [DRV.home.current.code, DRV.home.current.status], DRV.home.history.length]); DRV.home = x; if (DRV.sharing && (!x.current || x.current.code !== DRV.code)) drvStop(false); else if (ch) drawDriver(); } catch {} }, 60000);
}

// ---------- وكيل ديزل: تطبيق الوكيل + صفحة الوكلاء للإدارة ----------
const AG_BADGE = { 'نشط': '#C6EFCE', 'موقوف': '#D9D9D9' };
const agMoney = (v) => v == null ? '—' : fmtNum(v) + ' ج';
const agTbl = (cols, rows, empty) => h('div', { class: 'tbl' }, h('table', {}, h('thead', {}, h('tr', {}, cols.map(c => h('th', {}, c)))), h('tbody', {}, rows.length ? rows : h('tr', {}, h('td', { colspan: cols.length, class: 'muted' }, empty)))));
const agTrips = (trips) => agTbl(['التاريخ', 'النقلة', 'الخط', 'الشاحنة', 'السائق', 'قيمة النقلة', 'عمولتك'], trips.map(t => h('tr', {}, h('td', {}, fmtDate(t.date)), h('td', {}, t.code), h('td', { style: 'white-space:normal' }, [t.from_place, t.to_place].filter(Boolean).join(' ← ')), h('td', {}, t.plate), h('td', {}, t.driver_name), h('td', {}, t.value == null ? h('small', { class: 'muted' }, t.note) : agMoney(t.value)), h('td', {}, h('b', {}, agMoney(t.commission))))), 'لسه مفيش نقلات متسلّمة');
const agRecruits = (rs, extra) => agTbl(['الكود', 'الاسم', 'النوع', 'الموبايل', 'النقلات', 'الحالة', ...(extra ? [''] : [])], rs.map(r => h('tr', {}, h('td', {}, r.code), h('td', {}, r.name), h('td', {}, r.kind), h('td', { dir: 'ltr' }, r.phone), h('td', {}, r.trips), h('td', {}, h('span', { class: 'badge', style: 'background:' + (r.active ? '#C6EFCE' : r.approval !== 'معتمد' ? '#FFE699' : '#D9D9D9') }, r.active ? 'شغال — عمولة التسجيل اتحسبت' : r.approval !== 'معتمد' ? 'مستني اعتماد الإدارة' : 'لسه ما نفّذش أول نقلة')), extra ? h('td', {}, extra(r)) : null)), 'لسه ما سجّلتش حد');
const agSums = (x, a, mgr) => h('div', { class: 'cards' },
  h('div', { class: 'card' }, h('div', { class: 'n' }, agMoney(x.balance)), h('div', { class: 'l' }, mgr ? 'المستحق للوكيل ولسه ما اتصرفش' : 'المستحق ولسه ما اتصرفش')),
  h('div', { class: 'card' }, h('div', { class: 'n' }, agMoney(x.earned)), h('div', { class: 'l' }, `إجمالي العمولة: تسجيل ${agMoney(x.reg_earned)} + نقلات ${agMoney(x.trip_earned)}`)),
  h('div', { class: 'card' }, h('div', { class: 'n' }, `${x.activated} / ${x.recruits}`), h('div', { class: 'l' }, mgr ? `شغالين من اللي سجّلهم (${fmtNum(a.reg_fee)} ج لكل واحد)` : `شغالين من اللي سجّلتهم (${fmtNum(a.reg_fee)} ج لكل واحد)`)),
  h('div', { class: 'card' }, h('div', { class: 'n' }, x.month_trips), h('div', { class: 'l' }, `نقلات الشهر ده — عمولتها ${agMoney(x.month_commission)} (${a.trip_pct}%)`)),
  h('div', { class: 'card' }, h('div', { class: 'n' }, agMoney(x.paid)), h('div', { class: 'l' }, mgr ? 'اتصرف للوكيل لحد دلوقتي' : 'اتصرف لك لحد دلوقتي')));
async function agentApp() {
  let d; try { d = await api('agent/home'); } catch (e) { if (e.data && e.data.must_change) { S.meta.user.must_change = true; return forcePw(); } if (e.message !== 'سجّل الدخول') mount(h('div', { class: 'login' }, h('p', { class: 'err' }, e.message), h('button', { class: 'btn', onclick: logout }, 'خروج'))); return; }
  const a = d.agent, x = d.sum;
  const invite = (k, l, who) => { const url = `${location.origin}/${k}/?agent=${encodeURIComponent(a.code)}`; const msg = `السلام عليكم، سجّل ${who} على ${d.company} من الرابط ده:\n${url}\nولو طلب منك كود الوكيل اكتب: ${a.code}`;
    return h('div', { class: 'doc' }, h('div', { class: 'doc-h' }, h('b', {}, l)), h('div', { dir: 'ltr', class: 'muted', style: 'word-break:break-all' }, url), h('div', { class: 'doc-a' }, h('button', { class: 'btn ghost sm', onclick: () => copyText(url) }, 'نسخ الرابط'), h('a', { class: 'btn wa sm', href: 'https://wa.me/?text=' + encodeURIComponent(msg), target: '_blank', rel: 'noopener' }, 'ابعته على واتساب'))); };
  mount(h('div', { class: 'portal' },
    h('header', { class: 'dz-top' }, brandLogo('#/', () => { window.scrollTo({ top: 0, behavior: 'smooth' }); }), h('div', { class: 'dz-sub' }, a.name, h('small', {}, 'وكيل ديزل — ' + a.code)), h('span', { class: 'sp' }), prefsBar('compact'), h('button', { class: 'btn ghost sm', onclick: changePw }, 'كلمة المرور'), h('button', { class: 'btn ghost sm', onclick: logout }, 'خروج')),
    h('main', { class: 'p-main' },
      a.status !== 'نشط' ? h('div', { class: 'asst-chk warn' }, 'حساب الوكالة موقوف حالياً. تواصل مع الشركة.') : null,
      h('div', { class: 'panel' }, h('h3', { style: 'margin:0 0 4px' }, `أهلاً ${a.name}`), h('div', { class: 'muted' }, [a.area, a.track, `عمولة التسجيل ${fmtNum(a.reg_fee)} ج لكل سائق أو مالك يشتغل، و${a.trip_pct}% من قيمة نقلاتهم`].filter(Boolean).join(' • '))),
      agSums(x, a),
      h('div', { class: 'panel' }, h('h4', {}, 'سجّل سائقين وملاك باسمك'), h('p', { class: 'muted', style: 'margin-top:0' }, `ابعت الرابط ده للسائق أو صاحب السيارات. أي حد يسجّل منه بيتحسب لك تلقائياً، أو يكتب كود الوكيل ${a.code} وهو بيسجّل.`), invite('driver', 'رابط تسجيل السائقين', 'كسائق'), invite('supplier', 'رابط تسجيل الموردين وملاك السيارات', 'كمورد أو صاحب سيارات')),
      d.signups.length ? h('div', { class: 'panel' }, h('h4', {}, `طلبات تسجيل عن طريقك (${d.signups.length})`), agTbl(['الاسم', 'النوع', 'التاريخ', 'الحالة'], d.signups.map(s => h('tr', {}, h('td', {}, s.name), h('td', {}, s.kind), h('td', {}, fmtDate(s.created_at)), h('td', {}, h('span', { class: 'badge', style: 'background:' + ({ 'بانتظار المراجعة': '#FFE699', 'معتمد': '#C6EFCE', 'مرفوض': '#F8CBAD' }[s.status] || '#eee') }, s.status)))), ''), h('small', { class: 'muted' }, 'ساعدهم يرفعوا مستنداتهم عشان يتفعّلوا بسرعة.')) : null,
      h('div', { class: 'panel' }, h('h4', {}, `السائقين والملاك بتوعك (${x.recruits})`), agRecruits(d.recruits)),
      h('div', { class: 'panel' }, h('h4', {}, `نقلاتهم المتسلّمة (${x.trips})`), agTrips(d.trips)),
      h('div', { class: 'panel' }, h('h4', {}, 'المدفوع لك'), agTbl(['التاريخ', 'المبلغ', 'ملاحظة'], d.payouts.map(p => h('tr', {}, h('td', {}, fmtDate(p.date)), h('td', {}, agMoney(p.amount)), h('td', {}, p.note))), 'لسه مفيش مدفوعات')),
      d.whatsapp ? h('div', { class: 'p-sos' }, waButton(d.whatsapp, 'استفسار؟ كلّمنا على واتساب', `وكيل ديزل ${a.name} (${a.code}): `)) : null)));
}
async function pageAgents(main) {
  const rows = await api('agents'); const mgr = !!S.meta.user.manager;
  const setDefaults = async () => { const s = await api('agents/settings'); const fee = h('input', { type: 'number', min: 0, value: s.reg_fee }), pct = h('input', { type: 'number', min: 0, max: 50, step: 0.1, value: s.trip_pct }), er = h('div', { class: 'err' });
    modal('عمولة الوكلاء الافتراضية', h('div', {}, h('p', { class: 'muted' }, 'بتتطبق على الوكلاء الجداد وبتظهر في صفحة "اصبح وكيل ديزل". كل وكيل تقدر تغيّر عمولته لوحده من صفحته.'), h('div', { class: 'grid' }, h('div', { class: 'field' }, h('label', {}, 'عمولة التسجيل (جنيه لكل سائق أو مالك يشتغل)'), fee), h('div', { class: 'field' }, h('label', {}, 'نسبة النقلات %'), pct)), er),
      [h('button', { class: 'btn', onclick: async () => { try { await api('agents/settings', { method: 'PUT', body: { reg_fee: fee.value, trip_pct: pct.value } }); closeModal(); toast('تم الحفظ'); } catch (e) { er.textContent = tr(e.message); } } }, 'حفظ')], 560); };
  main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'وكلاء ديزل'), h('span', { class: 'sp' }), mgr ? h('button', { class: 'btn ghost', onclick: setDefaults }, 'العمولة الافتراضية') : null, h('a', { class: 'btn ghost', href: '/become-agent', target: '_blank', rel: 'noopener' }, 'صفحة الانضمام'), h('button', { class: 'btn ghost', onclick: () => route() }, 'تحديث')),
    h('p', { class: 'muted', style: 'margin-top:-6px' }, 'طلبات الوكالة الجديدة بتظهر في الموافقات زي أي حساب جديد، وبعد التفعيل الوكيل بيظهر هنا. العمولة: مبلغ ثابت لكل سائق أو مالك سجّله واشتغل أول نقلة + نسبة من قيمة نقلاتهم المتسلّمة.'),
    agTbl(['الكود', 'الوكيل', 'المنطقة', 'الحالة', 'سجّلهم / شغالين', 'نقلات', 'العمولة', 'المدفوع', 'المستحق', 'طلبات معلّقة'], rows.map(r => h('tr', { onclick: () => agentReview(r.code) }, h('td', {}, r.code), h('td', {}, r.name, h('br'), h('small', { class: 'muted', dir: 'ltr' }, r.phone)), h('td', { style: 'white-space:normal' }, r.area), h('td', {}, h('span', { class: 'badge', style: 'background:' + (AG_BADGE[r.status] || '#eee') }, r.status)), h('td', {}, `${r.recruits} / ${r.activated}`), h('td', {}, r.trips), h('td', {}, agMoney(r.earned)), h('td', {}, agMoney(r.paid)), h('td', {}, h('b', {}, agMoney(r.balance))), h('td', {}, r.pending_signups || ''))), 'لسه مفيش وكلاء متفعّلين. شارك صفحة "اصبح وكيل ديزل" عشان الطلبات توصل.'));
}
async function agentReview(code) {
  let a; try { a = await api('agents/' + encodeURIComponent(code)); } catch (e) { fail(e); return; }
  const again = () => { agentReview(code); if (location.hash.startsWith('#/agents')) route(); }; const fld = (l, w) => h('div', { class: 'field' }, h('label', {}, l), w);
  const call = async (path, method, body, done) => { try { await api(`agents/${encodeURIComponent(code)}${path}`, { method, body }); if (done) toast(done); again(); } catch (e) { fail(e); } };
  let edit = null;
  if (a.can_edit) { const fee = h('input', { type: 'number', min: 0, value: a.reg_fee }), pct = h('input', { type: 'number', min: 0, max: 50, step: 0.1, value: a.trip_pct }), st = h('select', {}, ['نشط', 'موقوف'].map(x => h('option', { value: x, selected: x === a.status }, x))), ar = h('input', { value: a.area }), nt = h('input', { value: a.notes });
    edit = [h('h4', { style: 'margin:14px 0 6px' }, 'العمولة والحالة'), h('div', { class: 'grid' }, fld('عمولة التسجيل (جنيه)', fee), fld('نسبة النقلات %', pct), fld('الحالة', st), fld('المنطقة', ar), fld('ملاحظات', nt)),
      h('div', { class: 'bar' }, h('button', { class: 'btn', onclick: async () => { if (st.value === 'موقوف' && a.status !== 'موقوف' && !await askConfirm('إيقاف الوكيل؟ مش هيقدر يدخل حسابه لحد ما ترجّعه نشط.')) return; call('', 'PUT', { reg_fee: fee.value, trip_pct: pct.value, status: st.value, area: ar.value, notes: nt.value }, 'تم الحفظ'); } }, 'حفظ')),
      h('small', { class: 'muted' }, 'تغيير النسبة بيعيد حساب كل العمولة بالنسبة الجديدة، فسجّل المدفوع الأول لو اتفقت على نسبة مختلفة من تاريخ معين.')]; }
  let link = null;
  if (a.can_edit || S.meta.user.role === 'data') { const [DRV_, PAR] = await Promise.all([load('drivers').catch(() => []), load('parties').catch(() => [])]); const mine = new Set(a.recruits.map(r => r.entity + '|' + r.code));
    const opts = [['', '— اختر —']].concat(DRV_.filter(x => !mine.has('drivers|' + x.code)).map(x => ['drivers|' + x.code, `سائق ${x.code} — ${x.name}`]), PAR.filter(x => ['مورد', 'مالك فرد'].includes(x.type) && !mine.has('parties|' + x.code)).map(x => ['parties|' + x.code, `${x.type} ${x.code} — ${x.name}`]));
    const sl = h('select', {}, opts.map(([v, l]) => h('option', { value: v }, l)));
    link = h('div', { class: 'bar nowrap', style: 'margin-top:8px' }, sl, h('button', { class: 'btn ghost', onclick: () => { if (!sl.value) return; const [entity, c] = sl.value.split('|'); call('/link', 'POST', { entity, code: c }, 'تم الربط'); } }, 'ربط بالوكيل')); }
  let pay = null;
  if (a.can_pay) { const am = h('input', { type: 'number', min: 0, placeholder: 'المبلغ' }), dt = h('input', { type: 'date', value: new Date().toISOString().slice(0, 10) }), nt = h('input', { placeholder: 'ملاحظة (طريقة الدفع، الفترة…)' });
    pay = h('div', { class: 'bar', style: 'margin-top:8px' }, am, dt, nt, h('button', { class: 'btn gold', onclick: () => { if (!(+am.value > 0)) { toast('اكتب المبلغ', true); return; } call('/payouts', 'POST', { amount: am.value, date: dt.value, note: nt.value }, 'تم تسجيل الدفعة'); } }, 'تسجيل دفعة للوكيل')); }
  modal(`الوكيل ${a.code} — ${a.name}`, h('div', {},
    h('div', { class: 'info' }, [['الحالة', h('span', { class: 'badge', style: 'background:' + (AG_BADGE[a.status] || '#eee') }, a.status)], ['الموبايل', a.phone], ['اسم الدخول', a.username], ['آخر دخول', a.last_login ? fmtDate(a.last_login) : 'لم يدخل بعد'], ['المنطقة', a.area], ['مجال الوكالة', a.track], ['تاريخ الانضمام', fmtDate(a.join_date)], ['العمولة', `${fmtNum(a.reg_fee)} ج لكل تسجيل يشتغل + ${a.trip_pct}% من النقلات`], ['ملاحظات', a.notes]].filter(x => x[1] != null && x[1] !== '').map(([l, v]) => h('div', {}, h('span', {}, l), v))),
    agSums(a.sum, a, true), edit,
    h('h4', { style: 'margin:14px 0 6px' }, `السائقين والملاك (${a.recruits.length})`), agRecruits(a.recruits, a.can_edit || S.meta.user.role === 'data' ? (r) => h('button', { class: 'btn ghost sm', onclick: async (e) => { e.stopPropagation(); if (await askConfirm(`فك ربط ${r.name} من الوكيل؟ عمولته هتتشال.`)) call('/link', 'DELETE', { entity: r.entity, code: r.code }, 'تم فك الربط'); } }, 'فك الربط') : null), link,
    a.signups.length ? [h('h4', { style: 'margin:14px 0 6px' }, 'طلبات تسجيل عن طريقه'), agTbl(['#', 'الاسم', 'النوع', 'الحالة'], a.signups.map(s => h('tr', { onclick: () => signupReview(s.id) }, h('td', {}, s.id), h('td', {}, s.name), h('td', {}, s.kind), h('td', {}, s.status))), '')] : null,
    h('h4', { style: 'margin:14px 0 6px' }, `النقلات المتسلّمة (${a.trips.length})`), agTrips(a.trips),
    h('h4', { style: 'margin:14px 0 6px' }, 'المدفوع للوكيل'), agTbl(['التاريخ', 'المبلغ', 'ملاحظة', 'بواسطة', ''], a.payouts.map(p => h('tr', {}, h('td', {}, fmtDate(p.date)), h('td', {}, agMoney(p.amount)), h('td', {}, p.note || ''), h('td', {}, p.by_name || ''), h('td', {}, a.can_edit ? h('button', { class: 'btn ghost sm', onclick: async () => { if (await askConfirm('حذف الدفعة دي؟')) call('/payouts/' + p.id, 'DELETE', undefined, 'تم الحذف'); } }, 'حذف') : null))), 'لسه مفيش مدفوعات'), pay),
    [waButton(a.phone, 'واتساب الوكيل', `السلام عليكم ${a.name}، `, 'btn ghost')], 980);
}

// ---------- الموافقات (للإدارة) ----------
async function pageApprovals(main) {
  const d = await api('approvals'); const E = await load('employees').catch(() => []);
  const decide = async (r, action, body, done) => { try { await api(`approvals/${r.entity}/${encodeURIComponent(r.code)}/${action}`, { method: 'POST', body: body || {} }); toast(done); closeModal(); invalidate(); route(); } catch (e) { fail(e); } };
  const approve = async (r) => {
    const role = r.entity === 'trucks' ? 'أوبريشن' : r.is_client ? 'سيلز' : null; if (!role) { if (await askConfirm(`اعتماد ${r.kind} ${r.code} — ${r.label}؟`)) decide(r, 'approve', {}, 'تم الاعتماد'); return; }
    const sel = h('select', {}, h('option', { value: '' }, '— بدون —'), E.filter(x => x.role === role && x.status !== 'غير نشط').map(x => h('option', { value: x.code }, `${x.code} — ${x.name}`)));
    modal(`اعتماد ${r.kind} ${r.code}`, h('div', {}, h('p', {}, h('b', {}, r.label), h('br'), h('span', { class: 'muted' }, r.sub)), h('div', { class: 'field' }, h('label', {}, role === 'سيلز' ? 'موظف السيلز المسؤول (اختياري)' : 'موظف الأوبريشن للمتابعة (اختياري)'), sel)),
      [h('button', { class: 'btn', onclick: () => decide(r, 'approve', role === 'سيلز' ? { sales_emp: sel.value } : { ops_emp: sel.value }, 'تم الاعتماد') }, 'اعتماد')], 520);
  };
  const reject = async (r) => { const note = await askText(`سبب رفض ${r.kind} ${r.code}:`, ''); if (note === null) return; if (!note.trim()) { toast('لازم تكتب السبب', true); return; } decide(r, 'reject', { note }, 'تم الرفض'); };
  const LINK = { parties: 'party', trucks: 'trucks', drivers: 'drivers', offers: 'offers', operations: 'operations' };
  main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'الموافقات'), h('span', { class: 'sp' }), h('button', { class: 'btn ghost', onclick: () => route() }, 'تحديث'), h('a', { class: 'btn ghost', href: '#/signups' }, 'سجل طلبات التسجيل')),
    h('p', { class: 'muted', style: 'margin-top:-6px' }, 'أي حساب جديد، وأي عميل أو مورد أو شاحنة أو سائق أو طلب أو عملية يضيفها غير الإدارة، بتستنى قرارك هنا. المعلّق لا يدخل في أي عملية.'),
    h('h3', { class: 'sec' }, `طلبات إنشاء الحسابات (${d.signups.length})`),
    d.signups.length ? h('div', { class: 'sg-list' }, d.signups.map(s => h('button', { class: 'sg', onclick: () => signupReview(s.id) }, h('img', { src: `/icons/${s.kind}-192.png`, alt: '' }), h('div', {}, h('b', {}, s.name), h('small', {}, `${s.kind_name} • ${s.phone || 'بدون موبايل'} • ${fmtDate(s.created_at)}`),
      h('span', { class: 'badge', style: 'background:' + (s.docs_total && s.docs_approved === s.docs_total ? '#C6EFCE' : s.docs_waiting ? '#FFE699' : '#E3E6EE') }, s.docs_total ? (s.docs_approved === s.docs_total ? 'المستندات معتمدة — جاهز للتفعيل' : s.docs_waiting ? `${s.docs_waiting} مستند مستني مراجعتك` : `رفع ${s.docs_uploaded} من ${s.docs_total} مستند`) : 'لم تُطلب مستندات'))))) : h('div', { class: 'panel muted' }, 'لا توجد طلبات تسجيل جديدة.'),
    (d.team || []).length ? h('h3', { class: 'sec' }, `موظفو العملاء والموردين (${d.team.length})`) : null,
    (d.team || []).length ? h('div', { class: 'tbl' }, h('table', {}, h('thead', {}, h('tr', {}, ['الحساب', 'اسم الموظف', 'المؤسسة', 'أضافه', 'التاريخ', ''].map(x => h('th', {}, x)))), h('tbody', {}, d.team.map(t => h('tr', { style: 'cursor:default' }, h('td', { dir: 'ltr' }, t.username), h('td', {}, h('b', {}, t.name)), h('td', {}, h('a', { href: '#/party/' + t.party }, `${t.party} — ${t.party_name}`)), h('td', { dir: 'ltr' }, t.by), h('td', {}, fmtDate(t.at)),
      h('td', {}, h('button', { class: 'btn sm', onclick: async () => { if (!await askConfirm(`اعتماد حساب ${t.name} التابع لـ ${t.party_name}؟ هيقدر يدخل بالصلاحيات اللي حددها المفوَّض.`)) return; try { await api('portal-accounts/' + t.id, { method: 'PUT', body: { approve: true } }); toast('تم اعتماد الحساب'); route(); } catch (e) { fail(e); } } }, 'موافقة'), ' ',
        h('button', { class: 'btn danger sm', onclick: async () => { const note = await askText(`سبب رفض حساب ${t.name}:`, '', { required: true }); if (note === null) return; try { await api('portal-accounts/' + t.id, { method: 'PUT', body: { approve: false, note } }); toast('تم الرفض'); route(); } catch (e) { fail(e); } } }, 'رفض'))))))) : null,
    (d.duplicates || []).length ? h('h3', { class: 'sec' }, `بيانات متكررة اتسجلت قبل منع التكرار (${d.duplicates.length})`) : null,
    (d.duplicates || []).length ? h('div', { class: 'panel dupes' }, h('p', { class: 'muted', style: 'margin-top:0' }, 'من دلوقتي النظام مش بيقبل أي تكرار. دي حاجات كانت متسجلة قبل كده: راجعها وعدّل أو احذف المكرر.'), d.duplicates.map(g => h('div', { class: 'dup-g' }, h('b', {}, g.what), h('span', { class: 'muted' }, ` (${g.rows[0].value})`), h('div', { class: 'dup-r' }, g.rows.map(r => h('a', { href: g.entity === 'parties' ? `#/party/${r.code}` : `#/${g.entity}/${r.code}` }, `${r.code} — ${r.label}`)))))) : null,
    h('h3', { class: 'sec' }, `سجلات تنتظر الموافقة (${d.records.length})`),
    d.records.length ? h('div', { class: 'tbl' }, h('table', {}, h('thead', {}, h('tr', {}, ['النوع', 'الكود', 'البيان', 'التفاصيل', 'أضافه', 'المصدر', 'التاريخ', ''].map(x => h('th', {}, x)))),
      h('tbody', {}, d.records.map(r => h('tr', { style: 'cursor:default' }, h('td', {}, h('span', { class: 'badge' }, r.kind)), h('td', {}, h('a', { href: `#/${LINK[r.entity]}/${r.code}` }, r.code)), h('td', { style: 'white-space:normal' }, h('b', {}, r.label)), h('td', { style: 'white-space:normal' }, r.sub, r.blocked ? h('div', { class: 'err' }, r.blocked) : null), h('td', {}, r.by), h('td', {}, h('span', { class: 'badge', style: 'background:' + (r.source === 'تطبيق' ? '#BDD7EE' : '#EDEDED') }, r.source)), h('td', {}, fmtDate(r.at)),
        h('td', {}, h('button', { class: 'btn sm', disabled: !!r.blocked, onclick: () => approve(r) }, 'موافقة'), ' ', h('button', { class: 'btn danger sm', onclick: () => reject(r) }, 'رفض'))))))) : h('div', { class: 'panel muted' }, 'لا توجد سجلات معلّقة.'));
}
async function pageSignups(main) {
  const rows = await api('signups?status=all'); const BG = { 'بانتظار المراجعة': '#FFE699', 'معتمد': '#C6EFCE', 'مرفوض': '#F8CBAD' };
  main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'سجل طلبات التسجيل'), h('span', { class: 'sp' }), h('a', { class: 'btn ghost', href: '#/approvals' }, '→ الموافقات')),
    h('div', { class: 'tbl' }, h('table', {}, h('thead', {}, h('tr', {}, ['#', 'الاسم', 'النوع', 'الموبايل', 'التاريخ', 'الحالة', 'القرار', 'النتيجة'].map(x => h('th', {}, x)))), h('tbody', {}, rows.length ? rows.map(s => h('tr', { onclick: () => signupReview(s.id) }, h('td', {}, s.id), h('td', {}, s.name), h('td', {}, s.kind_name), h('td', { dir: 'ltr' }, s.phone), h('td', {}, fmtDate(s.created_at)), h('td', {}, h('span', { class: 'badge', style: 'background:' + BG[s.status] }, s.status)), h('td', {}, s.decided_by ? `${s.decided_by} ${fmtDate(s.decided_at)}` : ''), h('td', { style: 'white-space:normal' }, s.ref || s.reason || ''))) : h('tr', {}, h('td', { colspan: 8, class: 'muted' }, 'لا توجد طلبات'))))));
}
async function signupReview(id) {
  let s; try { s = await api('signups/' + id); } catch (e) { fail(e); return; }
  const [E, P, DR_] = await Promise.all([load('employees').catch(() => []), load('parties').catch(() => []), s.kind === 'driver' ? load('drivers').catch(() => []) : []]);
  const open = s.status === 'بانتظار المراجعة'; const again = () => signupReview(id); const act = async (path, method, body, done) => { try { await api(`signups/${id}/${path}`, { method, body }); if (done) toast(done); again(); } catch (e) { fail(e); } };
  const sel = (opts, cur) => h('select', {}, opts.map(([v, l]) => h('option', { value: v, selected: v === cur }, l))); const fld = (l, w, hint) => h('div', { class: 'field' }, h('label', {}, l), w, hint ? h('small', { class: 'muted' }, hint) : null);
  let form = null, read = () => ({});
  // ربط الحساب بطرف مسجّل من قبل بدل ما يتكرر (الاقتراح الأول: الطرف اللي ليه نفس الموبايل)
  const linkSel = (types) => sel([['', '— طرف جديد —'], ...P.filter(x => types.includes(x.type) && x.approval !== 'مرفوض').map(x => [x.code, `${x.code} — ${x.name}${x.phone ? ' (' + x.phone + ')' : ''}`])], s.same_party[0] && types.includes(s.same_party[0].type) ? s.same_party[0].code : '');
  const linkHint = s.same_party.length ? `نفس رقم الموبايل مسجّل للطرف ${s.same_party[0].code}. اربطه بيه عشان ما يتكررش.` : 'لو الطرف مسجّل قبل كده اختاره، وإلا سيبها "طرف جديد".';
  if (s.kind === 'client') { const ty = sel([['عميل مباشر', 'عميل مباشر'], ['عميل باطن', 'عميل باطن']]), se = sel([['', '— بدون —'], ...E.filter(x => x.role === 'سيلز').map(x => [x.code, `${x.code} — ${x.name}`])]), lk = linkSel(['عميل مباشر', 'عميل باطن']); form = [fld('ربط بطرف مسجّل', lk, linkHint), fld('نوع العميل (للطرف الجديد)', ty), fld('موظف السيلز (اختياري)', se)]; read = () => (lk.value ? { party: lk.value } : { type: ty.value, sales_emp: se.value }); }
  else if (s.kind === 'supplier') { const ty = sel([['مورد', 'مورد'], ['مالك فرد', 'مالك فرد'], ['بروكر', 'بروكر']]), lk = linkSel(['مورد', 'مالك فرد', 'بروكر']); form = [fld('ربط بطرف مسجّل', lk, linkHint), fld('نوع الطرف (للطرف الجديد)', ty)]; read = () => (lk.value ? { party: lk.value, type: (P.find(x => x.code === lk.value) || {}).type } : { type: ty.value }); }
  else if (s.kind === 'driver') { const free = DR_.filter(x => x.approval !== 'مرفوض'); const dv = sel([['', '— سائق جديد —'], ...free.map(x => [x.code, `${x.code} — ${x.name}${x.phone ? ' (' + x.phone + ')' : ''}`])], s.same_driver[0] ? s.same_driver[0].code : '');
    form = [fld('ربط بسائق مسجّل', dv, s.same_driver.length ? `نفس رقم الموبايل مسجّل للسائق ${s.same_driver[0].code}` : 'لو السائق مسجّل قبل كده اختاره، وإلا سيبها "سائق جديد". السائق سجل مستقل ومش تابع لمورد.')]; read = () => (dv.value ? { driver: dv.value } : {}); }
  else if (s.kind === 'agent') { const df = s.agent_defaults || {}; const fee = h('input', { type: 'number', min: 0, value: df.reg_fee ?? '' }), pct = h('input', { type: 'number', min: 0, max: 50, step: 0.1, value: df.trip_pct ?? '' });
    form = [fld('عمولة التسجيل (جنيه لكل سائق أو مالك يشتغل)', fee), fld('نسبة النقلات %', pct, 'الافتراضي من صفحة الوكلاء. اتفق مع الوكيل ووقّع العقد قبل التفعيل.')]; read = () => ({ reg_fee: fee.value, trip_pct: pct.value }); }
  else if (S.meta.user.role !== 'admin') { form = [h('div', { class: 'asst-chk warn' }, 'تحويل طلب موظف إلى حساب على النظام لمدير النظام فقط. تقدر تراجع المستندات، والاعتماد النهائي عنده.')]; read = () => ({}); }
  else { const rl = sel([['', '— اختر الدور —'], ...Object.entries(s.roles).map(([k, l]) => [k, l])]), em = sel([['', '— غير مرتبط —'], ...E.map(x => [x.code, `${x.code} — ${x.name} (${x.role})`])]); form = [fld('دور الموظف في النظام', rl, 'الدور يحدد يشوف إيه ويعدّل إيه'), fld('الموظف المرتبط', em)]; read = () => ({ role: rl.value, employee: em.value }); }
  const left = s.docs.filter(x => x.status !== 'معتمد').length; const nt = h('input', { placeholder: 'اسم مستند إضافي، مثال: توكيل' });
  const BG = { 'بانتظار المراجعة': '#FFE699', 'معتمد': '#C6EFCE', 'مرفوض': '#F8CBAD' };
  modal(`طلب تسجيل ${s.kind_name} — ${s.name}`, h('div', {},
    h('div', { class: 'info' }, [['الحالة', h('span', { class: 'badge', style: 'background:' + BG[s.status] }, s.status)], ['الموبايل', s.phone || 'لم يُكتب بعد'], ['سجّل عن طريق', s.via + (s.email ? ' — ' + s.email : '')], ['تاريخ الطلب', fmtDate(s.created_at)], [s.kind === 'agent' ? 'مجال الوكالة' : 'الشخص المسؤول', s.contact], [s.kind === 'agent' ? 'منطقة الشغل' : 'العنوان', s.address], [s.kind === 'agent' ? 'عدد السائقين والملاك المتوقع' : 'عدد الشاحنات', s.trucks_count], ['ملاحظاته', s.note], ['عن طريق الوكيل', s.agent ? `${s.agent} — ${s.agent_name}` : ''], ['النتيجة', s.ref], ['سبب الرفض', s.reason]].filter(x => x[1] != null && x[1] !== '').map(([l, v]) => h('div', {}, h('span', {}, l), v))),
    s.same_party.length ? h('div', { class: 'asst-chk warn' }, `تنبيه: نفس رقم الموبايل مسجّل للطرف ${s.same_party.map(x => `${x.code} (${x.name})`).join('، ')}`) : null,
    h('h4', { style: 'margin:12px 0 6px' }, 'المستندات'),
    s.docs.length ? s.docs.map(x => h('div', { class: 'doc' }, h('div', { class: 'doc-h' }, h('b', {}, x.title), h('span', { class: 'badge', style: 'background:' + DOC_BADGE[x.status] }, x.status === 'مرفوع' ? 'مرفوع — راجعه' : x.status), x.name ? h('small', { class: 'muted' }, `${x.name}${x.size ? ' • ' + fmtSize(x.size) : ''}`) : null), x.note ? h('div', { class: 'muted' }, x.note) : null,
      h('div', { class: 'doc-a' }, x.has_file ? h('a', { class: 'btn ghost sm', href: `/api/signups/${id}/docs/${x.id}/file`, target: '_blank', rel: 'noopener' }, 'فتح الملف') : h('span', { class: 'muted' }, 'لسه ما اترفعش'),
        open && x.has_file && x.status !== 'معتمد' ? h('button', { class: 'btn sm', onclick: () => act(`docs/${x.id}/approve`, 'POST', {}, 'تم اعتماد المستند') }, 'اعتماد') : null,
        open && x.has_file && x.status !== 'مرفوض' ? h('button', { class: 'btn danger sm', onclick: async () => { const n = await askText('سبب رفض المستند (هيظهر للمتقدّم):', ''); if (n === null) return; if (!n.trim()) { toast('لازم تكتب السبب', true); return; } act(`docs/${x.id}/reject`, 'POST', { note: n }, 'تم رفض المستند'); } }, 'رفض') : null,
        open && !x.has_file ? h('button', { class: 'btn ghost sm', onclick: async () => { if (await askConfirm(`إلغاء طلب "${x.title}"؟`)) act(`docs/${x.id}`, 'DELETE', undefined, 'تم إلغاء الطلب'); } }, 'مش مطلوب') : null))) : h('div', { class: 'muted' }, 'لم تُطلب مستندات.'),
    s.requests && s.requests.length ? [h('h4', { style: 'margin:12px 0 6px' }, `طلبات نقل بعتها للتجربة (${s.requests.length})`), h('div', { class: 'muted', style: 'margin-bottom:6px' }, 'بعد تفعيل الحساب بتتحول لطلبات في صفحة الموافقات، ومفيش حاجة منها بتتنفذ قبل موافقتك.'), s.requests.map(r => h('div', { class: 'doc' }, h('b', {}, `${r.from_place} ← ${r.to_place}`), h('div', { class: 'muted' }, [fmtDate(r.created_at), r.cargo, r.tons ? r.tons + ' طن' : '', r.trucks_needed ? r.trucks_needed + ' شاحنة' : '', r.notes, r.offer ? 'تحوّل إلى ' + r.offer : ''].filter(Boolean).join(' • '))))] : null,
    open ? h('div', { class: 'bar nowrap', style: 'margin-top:8px' }, nt, h('button', { class: 'btn ghost', onclick: () => { if (nt.value.trim()) act('docs', 'POST', { title: nt.value }, 'تم طلب المستند'); } }, 'طلب مستند إضافي')) : null,
    open ? [h('h4', { style: 'margin:14px 0 6px' }, 'تفعيل الحساب'), left ? h('div', { class: 'asst-chk warn' }, s.docs.length ? `باقي ${left} مستند لازم يتعتمد قبل التفعيل.` : 'اطلب مستنداً واحداً على الأقل واعتمده قبل التفعيل.') : null, h('div', { class: 'grid' }, form)] : null),
    open ? [h('button', { class: 'btn', disabled: !!left || !s.docs.length, onclick: async () => { try { const r = await api(`signups/${id}/approve`, { method: 'POST', body: read() }); invalidate(); const msg = `السلام عليكم ${s.contact || s.name}، تم تفعيل حسابك على ${S.meta.settings.company_name}. ادخل برقم موبايلك وكلمة المرور من هنا:\n${location.origin}/${s.kind}/`;
          modal('تم تفعيل الحساب', h('div', {}, h('p', {}, `تم تفعيل حساب ${s.name}${r.ref ? ' — ' + r.ref : ''}. حسابه اتحوّل للتطبيق لوحده.`), h('p', { class: 'muted' }, 'تقدر تبلّغه على الواتساب:')), [waButton(s.phone, 'بلّغه على واتساب', msg)], 520); if (location.hash.startsWith('#/approvals') || location.hash.startsWith('#/signups')) route(); } catch (e) { fail(e); } } }, 'تفعيل الحساب'),
      h('button', { class: 'btn danger', onclick: async () => { const n = await askText('سبب رفض الطلب (هيظهر للمتقدّم لما يحاول يدخل):', ''); if (n === null) return; if (!n.trim()) { toast('لازم تكتب السبب', true); return; } api(`signups/${id}/reject`, { method: 'POST', body: { note: n } }).then(() => { toast('تم رفض الطلب'); closeModal(); route(); }).catch(fail); } }, 'رفض الطلب'), waButton(s.phone, 'واتساب', `السلام عليكم ${s.contact || s.name}، بخصوص طلب التسجيل على ${S.meta.settings.company_name}: `, 'btn ghost')] : [], 860);
}
// حساب تطبيق السائق (داخل بطاقة السائق)
function driverAccountBox(row) {
  const box = h('div', { class: 'tl' }), body = h('div', {});
  const creds = (c, isNew) => { const msg = `السلام عليكم ${row.name}،\nده حسابك على تطبيق السائقين - ${S.meta.settings.company_name}:\n${location.origin}/driver/\nاسم المستخدم: ${c.username}\nكلمة المرور المؤقتة: ${c.password}\nهيطلب منك تغيّرها أول ما تدخل.`;
    modal(isNew ? 'تم إنشاء حساب السائق' : 'كلمة مرور مؤقتة جديدة', h('div', {}, h('p', { class: 'asst-chk warn' }, 'كلمة المرور المؤقتة بتظهر مرة واحدة بس. ابعتها للسائق دلوقتي.'), h('div', { class: 'info' }, h('div', {}, h('span', {}, 'رابط التطبيق'), h('b', { dir: 'ltr' }, location.origin + '/driver/')), h('div', {}, h('span', {}, 'اسم المستخدم'), h('b', { dir: 'ltr', id: 'da-user' }, c.username)), h('div', {}, h('span', {}, 'كلمة المرور المؤقتة'), h('b', { dir: 'ltr', id: 'da-pass' }, c.password)))),
      [waButton(row.phone, 'إرسال للسائق على واتساب', msg), h('button', { class: 'btn ghost', onclick: () => copyText(msg) }, 'نسخ البيانات')], 600); };
  const put = async (a, b, done) => { try { const r = await api('driver-accounts/' + a.id, { method: 'PUT', body: b }); if (done) toast(done); if (r.password) creds(r, false); else refresh(); } catch (e) { fail(e); } };
  async function refresh() { let d; try { d = await api('driver-accounts?driver=' + encodeURIComponent(row.code)); } catch (e) { body.replaceChildren(h('div', { class: 'err' }, e.message)); return; }
    body.replaceChildren(...(d.accounts.length ? d.accounts.map(a => h('div', { class: 'pa-h' }, h('b', { dir: 'ltr' }, a.username), h('span', { class: 'badge', style: 'background:' + (a.active ? '#C6EFCE' : '#D9D9D9') }, a.active ? 'نشط' : 'معطّل'), h('small', { class: 'muted' }, a.last_login ? 'آخر دخول ' + fmtDate(a.last_login) : 'لم يدخل بعد'), h('span', { class: 'sp' }),
      h('button', { class: 'btn ghost sm', onclick: async () => { if (await askConfirm('إصدار كلمة مرور مؤقتة جديدة؟ القديمة هتتلغي.')) put(a, { reset: true }); } }, 'كلمة مرور جديدة'), h('button', { class: 'btn sm ' + (a.active ? 'danger' : 'gold'), onclick: () => put(a, { active: !a.active }, a.active ? 'تم تعطيل الحساب' : 'تم تفعيل الحساب') }, a.active ? 'تعطيل' : 'تفعيل')))
      : [h('div', { class: 'muted' }, 'السائق مالوش حساب على التطبيق. ', h('button', { class: 'btn sm', onclick: async () => { try { const c = await api('driver-accounts', { method: 'POST', body: { driver: row.code } }); creds(c, true); } catch (e) { fail(e); } } }, 'إنشاء حساب للسائق'))])); }
  box.append(h('h4', {}, 'حساب تطبيق السائق'), body); refresh(); return box;
}

// ---------- موقع ديزل: الواجهة العامة قبل الدخول + الشكل الموحّد بعد الدخول ----------
const SITE = !APP;   // الرابط الرئيسي (/) هو الموقع. /client /supplier /driver /staff هي التطبيقات.
const brand = () => (S.meta && S.meta.settings.brand_name) || (S.pub && S.pub.brand_name) || 'ديزل';
// الشعار: صورة لوجو ديزل في الموقع وتطبيقات الموبايل (نسخة فاتحة للخلفيات الغامقة)، والاسم مكتوب في تطبيق الموظفين أو لو البراند اتغيّر
function brandLogo(href, onclick) { const dz = brand() === 'ديزل'; const kids = [h('b', {}, brand()), h('i', {}), dz ? h('small', {}, 'Diziel') : null, dz ? h('img', { class: 'lg-l', src: '/img/logo.png', alt: 'Diziel - ديزل', width: 312, height: 89 }) : null, dz ? h('img', { class: 'lg-d', src: '/img/logo-light.png', alt: 'Diziel - ديزل', width: 312, height: 89 }) : null]; return href || onclick ? h('a', { class: 'dz-logo', href: href || '/', onclick: onclick ? (e) => { e.preventDefault(); onclick(); } : null, 'aria-label': brand() }, kids) : h('span', { class: 'dz-logo' }, kids); }
// lx = هوية ديزل (ألوان اللوجو والتطبيق) على كل الشاشات: الموقع وتطبيقات الموبايل ونظام التشغيل (ops)
function hideSplash() { const s = document.getElementById('splash'); if (!s) return; s.classList.add('out'); setTimeout(() => s.remove(), 320); }
function mount(node, top) { document.body.classList.add('brand', 'lx'); themeApply(); hideSplash(); $('#app').replaceChildren(node); if (top) window.scrollTo(0, 0); }
function svgEl(markup) { const d = document.createElement('div'); d.innerHTML = markup; return d.firstElementChild; }   // رسومات ثابتة فقط
const truckSvg = (w) => svgEl(`<svg viewBox="0 0 420 130" width="${+w}" aria-hidden="true"><rect x="118" y="8" width="296" height="84" rx="6" fill="#f2f4f8"/><path d="M118 22h-58a12 12 0 0 0-11 7L30 66H16a10 10 0 0 0-10 10v16h112z" fill="#4AB3CB"/><path d="M64 31h40v31H44z" fill="#0B2240"/><rect x="6" y="92" width="408" height="9" rx="3" fill="#05090f" opacity=".55"/><g fill="#05090f"><circle cx="58" cy="104" r="19"/><circle cx="292" cy="104" r="19"/><circle cx="338" cy="104" r="19"/><circle cx="384" cy="104" r="19"/></g><g fill="#cfd6e2"><circle cx="58" cy="104" r="7"/><circle cx="292" cy="104" r="7"/><circle cx="338" cy="104" r="7"/><circle cx="384" cy="104" r="7"/></g></svg>`);
Object.assign(IC, { doc: ['M6 2h8l4 4v16H6z', 'M14 2v4h4', 'M9 13h6', 'M9 17h6'], req: ['M3 7h11v9H3z', 'M14 10h4l3 3v3h-7z', 'M7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z', 'M17.5 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z'], list: ['M3 6h18v4H3z', 'M3 14h18v4H3z', 'M7 8h.01', 'M7 16h.01'], acct: ['M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2z', 'M9 8h6', 'M9 12h6'],
  wheel: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M3.5 11c5-2.5 12-2.5 17 0', 'M10.5 14.5 8 20', 'M13.5 14.5 16 20', 'M12 14.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4z'], user: ['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M4 21a8 8 0 0 1 16 0'], phone: ['M5 4h4l2 5-3 2a12 12 0 0 0 5 5l2-3 5 2v4a2 2 0 0 1-2 2A17 17 0 0 1 3 6a2 2 0 0 1 2-2z'], app: ['M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z', 'M11 18h2'] });

const SITE_NAV = [['top', 'الرئيسية'], ['calc', 'احسب شحنتك'], ['track', 'تتبع شحنة'], ['services', 'خدماتنا'], ['intl', 'النقل الدولي'], ['fleet', 'أسطولنا'], ['steps', 'خطوات التسجيل'], ['about', 'التطبيقات'], ['contact', 'تواصل معنا']];
function siteGo(id) { if (SITE && /^#(signup|login)$/.test(location.hash)) history.replaceState(null, '', location.pathname); if (id === 'calc' || id === 'track') { const k = id; id = 'tools'; const open = () => siteTool(k, true); if (document.getElementById('tools')) open(); else siteHome().then(open); }
  const go = () => { const el = document.getElementById(id); if (el) el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); }; if (document.getElementById(id)) go(); else siteHome().then(go); }
Object.assign(IC, { clock: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M12 7v5l3 2'], chat: ['M4 5h16v11H9l-5 4z', 'M8 10h8'], check: ['M5 12l5 5L20 7'], arrow: ['M19 12H5', 'M11 6l-6 6 6 6'], route: ['M6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z', 'M18 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4z', 'M6 15V9a4 4 0 0 1 4-4h6', 'M18 9v6a4 4 0 0 1-4 4H8'],
  shield: ['M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z', 'M9 12l2 2 4-4'], box: ['M3 7l9-4 9 4-9 4z', 'M3 7v10l9 4 9-4V7', 'M12 11v10'], snow: ['M12 2v20', 'M4 7l16 10', 'M20 7L4 17'], weight: ['M6 8h12l2 13H4z', 'M9 8a3 3 0 1 1 6 0'] });
const eyebrow = (t) => h('span', { class: 'lx-eb' }, t);   // سطر برتقالي صغير فوق عنوان كل قسم
function siteTop(pub = S.pub || {}) {
  // الهيدر: الشعار على بلوك فاتح بحافة مايلة (الواتساب في الشريط السفلي والفوتر بس)
  return h('div', { class: 'lx-head' }, h('header', { class: 'dz-top' }, brandLogo('/', () => siteGo('top')), h('nav', { class: 'dz-nav' }, SITE_NAV.map(([id, l]) => h('button', { onclick: () => siteGo(id) }, l))), h('span', { class: 'sp' }),
    prefsBar('compact'),
    ...(S.account ? [h('button', { class: 'btn gold lx-acct', onclick: openAccount }, icon(IC.user, 18), h('span', {}, 'حسابي'))] : [h('button', { class: 'btn line', onclick: () => showLogin() }, 'دخول'), h('button', { class: 'btn gold', onclick: () => showSignup() }, 'إنشاء حساب')])));
}
function siteFoot(pub) {
  pub = pub || {}; const L = (href, t) => h('a', { href }, t); const year = new Date().getFullYear();
  return h('footer', { class: 'dz-foot lx-foot' }, h('div', { class: 'lx-foot-in' },
    h('div', { class: 'lx-fc lx-fabout' }, brandLogo('/', () => siteGo('top')), h('p', {}, 'نقل بري للبضائع بين كل محافظات مصر، بسعر واضح وتتبع مباشر للشاحنة لحد التسليم.'),
      pub.company_address || pub.emergency_whatsapp || pub.company_hours ? h('ul', { class: 'dz-nap' }, pub.company_address ? h('li', {}, icon(IC.pin, 16), h('span', {}, pub.company_address)) : null, pub.emergency_whatsapp ? h('li', { class: 'lx-fwa' }, waIcon(pub.emergency_whatsapp), h('a', { href: waLink(pub.emergency_whatsapp, `استفسار من موقع ${brand()}: `), target: '_blank', rel: 'noopener' }, 'كلّمنا على واتساب')) : null, pub.company_hours ? h('li', {}, icon(IC.clock, 16), h('span', {}, pub.company_hours)) : null) : null),
    h('nav', { class: 'lx-fc', 'aria-label': 'خدماتنا' }, h('h4', {}, 'خدماتنا'), L('/heavy-transport-egypt', 'النقل الثقيل'), L('/international', 'النقل الدولي'), L('/road-freight-egypt', 'النقل البري للبضائع'), L('/heavy-loads', 'الحمولات الثقيلة'), L('/cargo', 'أنواع الحمولات'), L('/trucks', 'أنواع الشاحنات')),
    h('nav', { class: 'lx-fc', 'aria-label': 'روابط مهمة' }, h('h4', {}, 'روابط مهمة'), L('/prices', 'أسعار النقل'), L('/routes', 'خطوط النقل'), L('/faq', 'أسئلة شائعة'), L('/become-agent', 'اصبح وكيل ديزل')),
    h('div', { class: 'lx-fc' }, h('h4', {}, 'تطبيقات الموبايل'), h('p', {}, 'حمّل تطبيق ديزل من جوجل بلاي: للعملاء وأصحاب الشاحنات.'), playBtn(),
      pub.emergency_whatsapp ? waButton(pub.emergency_whatsapp, 'واتساب الشركة', `استفسار من موقع ${brand()}: `, 'btn gold') : null)),
    h('div', { class: 'lx-copy' }, h('span', {}, `© ${year} ${brand()}. كل الحقوق محفوظة.`), pub.company_name ? h('span', {}, pub.company_name) : null,
      h('small', { class: 'lx-credits', dir: 'ltr' }, 'Fleet photos via Wikimedia Commons: Rab Lawrence (CC BY 2.0), Irvin calicut (CC BY 3.0), Er Kebabbaro (CC BY-SA 4.0)')));
}
// أيقونة واتساب (دايرة خضرا) بدل "كلّمنا": بتفتح محادثة مع رقم الشركة
const WA_SVG = '<svg viewBox="0 0 32 32" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M16 3C8.8 3 3 8.7 3 15.8c0 2.5.7 4.9 2 7L3 29l6.4-2c2 1.1 4.3 1.7 6.6 1.7 7.2 0 13-5.7 13-12.8S23.2 3 16 3zm0 23.4c-2.1 0-4.1-.6-5.9-1.7l-.4-.2-3.8 1.2 1.2-3.7-.3-.4c-1.2-1.8-1.9-3.9-1.9-6 0-5.9 4.9-10.6 11-10.6s11 4.8 11 10.6-4.9 10.8-10.9 10.8zm6-7.9c-.3-.2-2-1-2.3-1.1-.3-.1-.5-.2-.8.2-.2.3-.9 1.1-1.1 1.3-.2.2-.4.3-.7.1-.3-.2-1.4-.5-2.7-1.7-1-.9-1.7-2-1.9-2.3-.2-.3 0-.5.1-.7l.5-.6c.2-.2.2-.3.3-.6.1-.2 0-.4 0-.6l-1-2.5c-.3-.7-.6-.6-.8-.6h-.7c-.2 0-.6.1-.9.4-.3.3-1.2 1.2-1.2 2.9s1.2 3.4 1.4 3.6c.2.2 2.4 3.7 5.9 5.1 2.9 1.1 3.5.9 4.1.9.6-.1 2-.8 2.3-1.6.3-.8.3-1.5.2-1.6-.1-.2-.3-.3-.7-.5z"/></svg>';
function waIcon(num, cls) { const href = num ? waLink(num, `استفسار من موقع ${brand()}: `) : ''; return href ? h('a', { class: 'lx-wa' + (cls ? ' ' + cls : ''), href, target: '_blank', rel: 'noopener', 'aria-label': 'كلّمنا على واتساب', title: 'كلّمنا على واتساب' }, svgEl(WA_SVG)) : null; }
// تطبيق ديزل على جوجل بلاي (للبراند الأساسي بس)
const PLAY_URL = 'https://play.google.com/store/apps/details?id=com.diziel.app';
function playBtn(cls) { if (brand() !== 'ديزل') return null; return h('a', { class: 'lx-play' + (cls ? ' ' + cls : ''), href: PLAY_URL, target: '_blank', rel: 'noopener' }, svgEl('<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path d="M4 2.8v18.4c0 .5.5.8 1 .6l15.6-9.2c.4-.3.4-.9 0-1.2L5 2.2c-.5-.3-1 0-1 .6z" fill="currentColor"/></svg>'), h('span', {}, h('small', {}, 'حمّله من'), h('b', {}, 'Google Play'))); }
// شريط الأزرار تحت الشاشة على الموبايل: أهم 4 حاجات في متناول الصباع
function siteDock(pub) {
  const it = (ic, t, fn) => h('button', { type: 'button', onclick: fn }, icon(ic, 22), h('span', {}, t));
  const wa = pub && pub.emergency_whatsapp ? waLink(pub.emergency_whatsapp, `استفسار من موقع ${brand()}: `) : '';
  return h('nav', { class: 'lx-dock', 'aria-label': 'اختصارات' }, it(NAV_IC.pricing, 'احسب السعر', () => siteGo('calc')), it(IC.pin, 'تتبع شحنة', () => siteGo('track')),
    wa ? h('a', { href: wa, target: '_blank', rel: 'noopener' }, icon(IC.chat, 22), h('span', {}, 'واتساب')) : null, S.account ? it(IC.user, 'حسابي', openAccount) : it(IC.user, 'دخول', () => showLogin()));
}
// شاشات الدخول والتسجيل: داخل إطار الموقع على الرابط الرئيسي، ومستقلة داخل التطبيقات
function siteEntryState(hash) { if (SITE && !S.meta && location.hash !== hash) history.pushState({ entry: hash }, '', location.pathname + hash); }
function siteBackHome() { if (history.state && history.state.entry) history.back(); else { history.replaceState(null, '', location.pathname); siteHome(); } }
// زرار الرجوع في المتصفح جوه الموقع: من التسجيل/الدخول للرئيسية والعكس
if (SITE) window.addEventListener('popstate', () => { if (S.meta) return; const hs = location.hash; if (hs === '#signup') showSignup(); else if (hs === '#login') showLogin(); else if (!/^#\//.test(hs)) siteHome().then(() => window.scrollTo(0, 0)); });
function entryWrap(card) { return SITE ? h('div', { class: 'dz site sb lx-site' }, siteTop(), h('main', { class: 'dz-entry' }, h('div', { class: 'lx-entry' }, h('button', { class: 'lx-backbtn', type: 'button', onclick: siteBackHome }, '→ ', 'رجوع للرئيسية'), card)), siteFoot(S.pub)) : card; }
function showEntry() { if (SITE && !S.after) siteHome(); else if (AGENT_URL && (APP === 'driver' || APP === 'supplier')) showSignup(APP); else showLogin(); }
function trackGo(v) {
  const code = String(v || '').trim().toUpperCase().replace(/\s+/g, ''); if (!code) { toast('اكتب رقم الرحلة الأول', true); return; }
  if (!/^[A-Z0-9-]{3,24}$/.test(code)) { toast('رقم الرحلة بيتكتب بالشكل ده: OP-2026-014', true); return; }
  siteEvent('track'); S.after = code; showLogin(`سجّل دخولك عشان تتابع الرحلة ${code}`);
}
// خطوات التسجيل لكل نوع حساب (المستندات المطلوبة بتيجي من إعداد النظام نفسه)
function signupSteps(pub) {
  const docs = (pub && pub.signup_docs) || {}; const need = (k) => (docs[k] || []).join('، ') || 'المستندات اللي الشركة تطلبها';
  const T = { client: ['عميل', 'client', ['افتح الموقع أو تطبيق العملاء واضغط (إنشاء حساب) واختار: عميل.', 'سجّل برقم موبايلك وكلمة مرور، أو بحساب جوجل.', 'اكتب اسم الشركة واسم المسؤول والعنوان.', `ارفع المستندات المطلوبة: ${need('client')}.`, 'الشركة بتراجع المستندات وتعتمد الحساب، وهتلاقي حالة كل مستند عندك.', 'بعد الاعتماد: اطلب نقلة، وافق على السيارة المرشّحة، وتابع شحنتك وحسابك.']],
    supplier: ['مورد (صاحب شاحنات)', 'supplier', ['افتح الموقع أو تطبيق الموردين واضغط (إنشاء حساب) واختار: مورد.', 'سجّل برقم موبايلك وكلمة مرور، أو بحساب جوجل.', 'اكتب اسم المؤسسة وعدد الشاحنات.', `ارفع المستندات المطلوبة: ${need('supplier')}.`, 'الشركة بتراجع المستندات وتعتمد الحساب.', 'بعد الاعتماد: ضيف شاحناتك وسائقيك (كل واحدة بتتراجع وتتعتمد)، وتابع رحلاتك ومستحقاتك.']],
    driver: ['سائق', 'driver', ['افتح تطبيق السائقين واضغط (إنشاء حساب).', 'سجّل برقم موبايلك وكلمة مرور.', 'اكتب اسمك الرباعي.', `ارفع المستندات المطلوبة: ${need('driver')}.`, 'الشركة بتراجع المستندات وتربط حسابك بالمورد اللي بتشتغل معاه.', 'بعد الاعتماد: هتلاقي رحلتك في التطبيق، تبدأها وتشارك موقعك وترفع إثبات التسليم.']],
    staff: ['موظف في الشركة', 'staff', ['افتح تطبيق الموظفين واضغط (إنشاء حساب).', 'سجّل برقم موبايلك وكلمة مرور.', 'اكتب اسمك.', `ارفع المستندات المطلوبة: ${need('staff')}.`, 'مدير النظام بيراجع ويحدد وظيفتك وصلاحياتك.', 'بعد الاعتماد: ادخل من تطبيق الموظفين وهتلاقي الأقسام اللي تخص شغلك بس.']] };
  const list = h('ol', {}), chips = h('div', { class: 'st-chips pick', role: 'tablist' }), cta = h('div', { class: 'st-cta' }); let cur = 'client';
  const draw = () => { const [, kind, steps] = T[cur]; list.replaceChildren(...steps.map(x => h('li', {}, x)));
    chips.replaceChildren(...Object.entries(T).map(([k, [l]]) => h('button', { class: k === cur ? 'on' : '', role: 'tab', 'aria-selected': k === cur ? 'true' : 'false', onclick: () => { cur = k; draw(); } }, l)));
    cta.replaceChildren(kind === 'client' || kind === 'supplier' ? h('button', { class: 'btn gold', onclick: () => showSignup(kind) }, 'ابدأ التسجيل') : h('a', { class: 'btn gold', href: `/${kind}/` }, 'افتح التطبيق')); };
  draw();
  return h('section', { class: 'st-steps', id: 'steps' }, h('div', {}, eyebrow('حسابك'), h('h2', {}, 'خطوات التسجيل'), h('p', {}, 'اختار نوع حسابك وشوف الخطوات والمستندات المطلوبة.'), chips, h('p', { class: 'st-note' }, 'موظفو العميل أو المورد: الشخص المفوَّض بيضيفهم من صفحة (حسابي) ويحدد صلاحيات كل واحد، والحساب بيتفعّل بعد موافقة الشركة.')), h('div', { class: 'st-stepbox' }, list, cta));
}
// خانة المكان (من / إلى): لما تدوس على خانة فيها مكان متختار، بتفضى عشان القائمة كلها تظهر وتختار غيره،
// ولو سبتها من غير ما تختار، المكان القديم بيرجع. وزرار × يمسحها.
function pickPlace(inp) {
  const opts = () => inp.list ? [...inp.list.options].map(o => o.value) : [];
  const ph = inp.getAttribute('placeholder') || '';
  const open = () => { if (inp.value && opts().includes(inp.value.trim())) { inp.dataset.prev = inp.value; inp.placeholder = inp.value; inp.value = ''; } };
  inp.addEventListener('pointerdown', open);
  inp.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown') open(); });
  inp.addEventListener('blur', () => { if (!inp.value.trim() && inp.dataset.prev) inp.value = inp.dataset.prev; inp.placeholder = ph; delete inp.dataset.prev; });
  inp.addEventListener('change', () => { delete inp.dataset.prev; inp.placeholder = ph; });
  const x = h('button', { type: 'button', class: 'pp-x', 'aria-label': 'امسح المكان', title: 'امسح', onclick: () => { inp.value = ''; delete inp.dataset.prev; inp.placeholder = ph; inp.focus(); inp.dispatchEvent(new Event('input')); } }, '×');
  return h('span', { class: 'pp' }, inp, x);
}
// زرار التسعير وزرار التتبع في الموقع: يفتح قائمته ويقفل التانية. force = فتح من غير تبديل (من روابط القائمة)
// بوكس "احجز نقلتك": الحاسبة ظاهرة على طول (من، إلى، الوزن) والسعر بيطلع تحتها مع زرار واتساب برسالة جاهزة فيها الخط والسعر
function bookBox(pr, pub, code) {
  const on = !!pr.enabled; const tab = (k, t, ic) => h('button', { class: 'lx-tab', type: 'button', role: 'tab', 'data-k': k, 'aria-selected': 'false', 'aria-controls': 'tool-' + k, onclick: () => siteTool(k) }, icon(ic, 18), h('span', {}, t));
  const panes = [];
  if (on) {
    const dl = 'qc-places'; const from = h('input', { id: 'qc-from', list: dl, placeholder: 'مثال: العاشر من رمضان', autocomplete: 'off' }), to = h('input', { id: 'qc-to', list: dl, placeholder: 'مثال: أسيوط', autocomplete: 'off' }), tons = h('input', { id: 'qc-tons', inputmode: 'decimal', value: String(pr.base_tons || 30) });
    const out = h('div', { class: 'lx-qc-out', 'aria-live': 'polite' }, h('small', { class: 'muted' }, 'سعر استرشادي في ثواني، من غير تسجيل.'));
    const choices = Object.fromEntries((pr.asks || []).map(a => [a.id, 0]));
    const go = async () => { const a = from.value.trim(), b = to.value.trim(), w = arDigits(String(tons.value)).replace(/[,٬\s]/g, '').replace(/٫/g, '.');
      if (!a || !b) { out.replaceChildren(h('div', { class: 'err' }, 'اكتب مدينة التحميل ومدينة التسليم')); return; } if (a === b) { out.replaceChildren(h('div', { class: 'err' }, 'مكان التسليم لازم يكون غير مكان التحميل')); return; }
      out.replaceChildren(h('small', { class: 'muted' }, 'بنحسب السعر…'));
      try { const q = await api('pricing/quote', { method: 'POST', body: { from: a, to: b, tons: w, choices } }); siteEvent('calc');
        const price = q.low !== undefined && q.low !== q.high ? `${pcMoney(q.low)} – ${pcMoney(q.high)}` : pcMoney(q.price);
        const msg = `عايز نقلة من ${a} إلى ${b}، ${pcMoney(q.tons)} طن. السعر الاسترشادي من الموقع: ${price} جنيه.`;
        out.replaceChildren(h('div', { class: 'lx-qc-price' }, h('small', {}, 'السعر الاسترشادي للتريلا'), h('b', {}, price, ' ', h('span', {}, 'جنيه')), h('small', {}, `${a} ← ${b} · ${pcMoney(q.km)} كم تقريباً · ${pcMoney(q.tons)} طن`)),
          h('div', { class: 'lx-qc-acts' }, pub.emergency_whatsapp ? waButton(pub.emergency_whatsapp, 'اطلب النقلة دي على واتساب', msg, 'btn gold') : null, h('button', { class: 'btn line', type: 'button', onclick: () => showSignup('client') }, 'افتح حساب واطلب'),
            h('button', { class: 'btn ghost sm', type: 'button', onclick: () => out.replaceChildren(priceWizard(pr, { cta: () => h('button', { class: 'btn big', onclick: () => showSignup('client') }, 'اطلب النقلة دي') })) }, 'غيّر التفاصيل')));
      } catch (e) { out.replaceChildren(h('div', { class: 'err' }, e.message)); } };
    for (const i of [from, to, tons]) i.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    panes.push(h('div', { class: 'lx-pane', id: 'tool-calc', role: 'tabpanel' }, h('datalist', { id: dl }, (pr.places || []).map(x => h('option', { value: x }))),
      h('div', { class: 'lx-qc' }, h('label', {}, h('span', {}, 'من'), pickPlace(from)), h('label', {}, h('span', {}, 'إلى'), pickPlace(to)), h('label', { class: 'w' }, h('span', {}, 'الوزن (طن)'), tons), h('button', { class: 'btn gold', type: 'button', onclick: go }, 'احسب السعر')), out));
  }
  panes.push(h('div', { class: 'lx-pane', id: 'tool-track', role: 'tabpanel', hidden: on }, h('div', { class: 'st-trackin' }, code, h('button', { class: 'btn gold', type: 'button', onclick: () => trackGo(code.value) }, 'تتبع')), h('small', { class: 'muted' }, 'رقم الرحلة موجود في رسالة التأكيد أو مع السائق، مثال: OP-2026-014')));
  const box = h('div', { class: 'st-tools lx-book', id: 'tools' }, h('div', { class: 'lx-book-h' }, h('b', {}, 'احجز نقلتك أو تابعها'), h('div', { class: 'lx-tabs', role: 'tablist' }, on ? tab('calc', 'احسب السعر', NAV_IC.pricing) : null, tab('track', 'تتبع شحنة', IC.pin))), ...panes);
  box.querySelector('.lx-tab').setAttribute('aria-selected', 'true'); return box;
}
function siteTool(k, force) {
  if (document.querySelector('.lx-tab')) { const pane = document.getElementById('tool-' + k); if (!pane) return; for (const b of document.querySelectorAll('.lx-tab')) b.setAttribute('aria-selected', b.dataset.k === k ? 'true' : 'false');
    for (const pn of document.querySelectorAll('.lx-pane')) pn.hidden = pn !== pane; const f = pane.querySelector('input'); if (f && (force || true)) setTimeout(() => f.focus({ preventScroll: true }), 30); return; }
  const btn = document.querySelector(`.st-tool[data-k="${k}"]`), pane = document.getElementById('tool-' + k); if (!btn || !pane) return; const open = force || pane.hidden;
  for (const b of document.querySelectorAll('.st-tool')) { const on = open && b === btn; b.classList.toggle('on', on); b.setAttribute('aria-expanded', on ? 'true' : 'false'); }
  for (const p of document.querySelectorAll('.st-panel')) p.hidden = !(open && p === pane);
  if (open) { const f = pane.querySelector('input'); if (f) setTimeout(() => f.focus({ preventScroll: true }), 30); }
}
// عدّاد استخدام الموقع: بيبعت اسم الحدث بس (من غير أي بيانات)، والزيارة مرة واحدة لكل جلسة
function siteEvent(e) { if (!SITE) return; try { if (e === 'visit') { if (sessionStorage.getItem('dz-v')) return; sessionStorage.setItem('dz-v', '1'); } } catch {}
  fetch('/api/site-event', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'app' }, body: JSON.stringify({ e }), keepalive: true }).catch(() => {}); }
if (SITE) document.addEventListener('click', (ev) => { const a = ev.target.closest && ev.target.closest('a'); const href = a ? a.getAttribute('href') || '' : ''; if (/wa\.me\//.test(href)) siteEvent('wa'); else if (/play\.google\.com/.test(href)) siteEvent('play'); }, true);
// ---------- خريطة مصر الحية في أول الموقع: شاحنات بتمشي بين المدن (رحلات توضيحية) ----------
// الماوس: تقف على شاحنة = تقف وتظهر بيانات رحلتها، تدوس على مدينة = تنوّر رحلاتها، والخريطة بتميل مع الماوس.
// الخريطة واسعة شوية عشان تبان ليبيا والسودان والسعودية (رحلات دولية من مصر)
const LM = { P: (lon, lat) => [(lon - 19) * 29, (33 - lat) * 29],
  EG: [[25,31.6],[27.2,31.4],[29.9,31.2],[30.4,31.48],[31.8,31.52],[32.3,31.28],[34.22,31.32],[34.9,29.5],[34.25,27.73],[33.6,28.3],[32.9,29.4],[32.55,29.95],[32.65,29.3],[33.2,28.3],[33.8,27.2],[34.27,26.1],[34.9,25.07],[35.5,23.9],[35.65,23.1],[36.9,22.0],[25,22],[25,29.4]],
  NB: { 'ليبيا': [[[19,30.3],[20,31],[20.1,32.1],[21.5,32.9],[22.6,32.8],[23.9,32.1],[25,31.6],[25,22],[24,20],[24,19.5],[19,19.5]], [21.6, 26.5]],
    'السودان': [[[25,22],[36.9,22],[37.3,21],[37.4,18.6],[38.6,18],[36.5,15],[22.5,15],[24,19.5],[24,20]], [29.5, 17.6]],
    'السعودية': [[[34.95,29.35],[35.6,27.4],[36.5,26],[37.3,24.8],[38.1,23.8],[39.1,22.2],[39.2,21.5],[40,20.2],[41.2,18.8],[41.2,31.8],[37,31.8],[36.1,29.9]], [39.6, 25.6]] },
  NILE: [[31.25,30.05],[31.05,29.3],[30.85,28.6],[30.75,28.1],[31.18,27.18],[31.7,26.56],[32.3,26.1],[32.64,25.69],[32.9,24.09],[32.9,22.6],[31.4,21.8],[30.6,19.8],[31.9,18.2],[32.53,15.6]],
  CITY: { 'القاهرة': [31.24, 30.04], 'الإسكندرية': [29.92, 31.2], 'العاشر من رمضان': [31.74, 30.29], 'السويس': [32.55, 29.97], 'بورسعيد': [32.3, 31.26], 'المنيا': [30.75, 28.11], 'أسيوط': [31.18, 27.18], 'سوهاج': [31.7, 26.56], 'الأقصر': [32.64, 25.69], 'أسوان': [32.9, 24.09], 'الغردقة': [33.81, 27.26], 'مرسى مطروح': [27.24, 31.35],
    'بنغازي': [20.07, 32.12], 'الخرطوم': [32.53, 15.6], 'جدة': [39.17, 21.54], 'تبوك': [36.57, 28.38] },
  TRIPS: [['العاشر من رمضان', 'أسيوط', 7000], ['الإسكندرية', 'أسوان', 9500], ['السويس', 'المنيا', 6000], ['بورسعيد', 'الغردقة', 8000], ['القاهرة', 'الأقصر', 8800],
    ['مرسى مطروح', 'بنغازي', 9000], ['أسوان', 'الخرطوم', 9500], ['السويس', 'جدة', 10000], ['العاشر من رمضان', 'تبوك', 8500]] };
function lmKm(a, b) { const [x1, y1] = LM.CITY[a], [x2, y2] = LM.CITY[b], r = Math.PI / 180; const q = Math.sin((y2 - y1) * r / 2) ** 2 + Math.cos(y1 * r) * Math.cos(y2 * r) * Math.sin((x2 - x1) * r / 2) ** 2; return Math.round(2 * 6371 * Math.asin(Math.sqrt(q)) * 1.25); }
// الخطوط اللي اتنفذ عليها رحلات فعلاً (من /api/public/stats) بتاخد مكان الأمثلة جوه مصر، والرحلات الدولية فاضلة
function lmTrips(st) {
  const intl = LM.TRIPS.slice(5); const keys = Object.keys(LM.CITY); const nm = (s) => String(s || '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
  const find = (s) => keys.find(k => nm(s).includes(nm(k)));
  const real = []; for (const r of (st && st.routes) || []) { const a = find(r.a), b = find(r.b); if (a && b && a !== b && !real.some(x => x[0] === a && x[1] === b)) real.push([a, b, 6000 + Math.min(4000, lmKm(a, b) * 6), r.c]); if (real.length >= 6) break; }
  return (real.length >= 3 ? real : LM.TRIPS.slice(0, 5)).concat(intl);
}
function liveMap(st) {
  const NS = 'http://www.w3.org/2000/svg', reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const el = (tag, a, parent) => { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, a[k]); if (parent) parent.appendChild(e); return e; };
  const svg = el('svg', { viewBox: '0 0 640 520', class: 'lx-map', role: 'img', 'aria-label': tr('خريطة مصر وعليها شاحنات بتتحرك بين المدن') });
  const tilt = el('g', {}, svg);
  const grid = el('g', { class: 'grid' }, tilt); for (let x = 0; x <= 640; x += 40) el('line', { x1: x, y1: 0, x2: x, y2: 520 }, grid); for (let y = 0; y <= 520; y += 40) el('line', { x1: 0, y1: y, x2: 640, y2: y }, grid);
  for (const [n, [poly, at]] of Object.entries(LM.NB)) { el('path', { d: 'M' + poly.map(p => LM.P(...p).join(',')).join('L') + 'Z', class: 'nb' }, tilt); const [x, y] = LM.P(...at); el('text', { x, y, class: 'nb-t', 'text-anchor': 'middle' }, tilt).textContent = tr(n); }
  el('path', { d: 'M' + LM.EG.map(p => LM.P(...p).join(',')).join('L') + 'Z', class: 'land' }, tilt);
  el('path', { d: 'M' + LM.NILE.map(p => LM.P(...p).join(',')).join('L'), class: 'nile' }, tilt);
  const gR = el('g', {}, tilt), gT = el('g', {}, tilt), gC = el('g', {}, tilt), gK = el('g', {}, tilt);
  const feed = h('div', { class: 'lx-feed', 'aria-live': 'polite' }), tip = h('div', { class: 'lx-tip', hidden: true });
  const card = h('div', { class: 'lx-mapcard' }, svg, feed, tip);
  const trucks = []; let sel = null;
  const curve = (a, b) => { const [x1, y1] = LM.P(...LM.CITY[a]), [x2, y2] = LM.P(...LM.CITY[b]); const k = .18; return `M${x1},${y1} Q${(x1 + x2) / 2 - (y2 - y1) * k},${(y1 + y2) / 2 + (x2 - x1) * k} ${x2},${y2}`; };
  // نافذة صغيرة فوق الشاحنة أو المدينة بمكانها على الشاشة
  const place = (x, y) => { const m = svg.getScreenCTM(), r = card.getBoundingClientRect(); if (!m) return; tip.style.left = (m.a * x + m.e - r.left) + 'px'; tip.style.top = (m.d * y + m.f - r.top) + 'px'; };
  const showTrip = (t) => { const pc = Math.round(t.f * 100), km = lmKm(t.a, t.b), left = Math.max(1, Math.round(km * (1 - t.f) / 60));
    tip.replaceChildren(h('b', {}, `${tr(t.a)} ← ${tr(t.b)}`), t.cnt ? h('small', { class: 'lx-tip-real' }, `${fmtNum(t.cnt)} ${tr('رحلة اتسلّمت على الخط ده')}`) : null, h('div', { class: 'lx-tip-bar' }, h('i', { style: `width:${pc}%` })), h('small', {}, t.f >= 1 ? tr('وصلت · إثبات التسليم اترفع') : `${pc}% · ${tr('باقي حوالي')} ${left} ${tr('ساعة')} · ${km.toLocaleString('en-US')} ${tr('كم')}`)); tip.hidden = false; place(t.x, t.y - 10); };
  for (const [n, c] of Object.entries(LM.CITY)) { const [x, y] = LM.P(...c); const cg = el('g', { class: 'city', tabindex: 0, role: 'button', 'aria-label': tr(n) }, gC); el('circle', { cx: x, cy: y, r: 9, class: 'hit' }, cg); el('circle', { cx: x, cy: y, r: 4 }, cg); el('text', { x: x + 8, y: y + 4 }, cg).textContent = tr(n);
    const pick = () => { sel = sel === n ? null : n; for (const t of trucks) t.route.classList.toggle('hl', sel === t.a || sel === t.b); gC.querySelectorAll('.city').forEach(g => g.classList.toggle('on', g === cg && !!sel));
      const mine = trucks.filter(t => t.a === n || t.b === n); if (!sel) { tip.hidden = true; return; } tip.replaceChildren(h('b', {}, tr(n)), h('small', {}, mine.length ? `${tr(tripsWord(mine.length))} ${tr('من وإلى المدينة دي')}` : tr('اطلب أول نقلة من هنا'))); tip.hidden = false; place(x, y - 8); };
    cg.addEventListener('click', pick); cg.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } }); }
  function truckIcon() { const g = el('g', { class: 'trk', tabindex: 0, role: 'button' }, gK); el('circle', { r: 14, class: 'hit' }, g); el('rect', { x: -13, y: -5, width: 18, height: 10, rx: 2, fill: '#F4F7F8' }, g); el('path', { d: 'M5 -5h5l4 5v5H5z', fill: '#4AB3CB' }, g); el('circle', { cx: -8, cy: 6, r: 2.4, fill: '#071833' }, g); el('circle', { cx: 9, cy: 6, r: 2.4, fill: '#071833' }, g); return g; }
  function ping(x, y) { if (reduce) return; const c = el('circle', { cx: x, cy: y, r: 4, class: 'ping' }, tilt); let r = 4; const id = setInterval(() => { r += 1.2; c.setAttribute('r', r); c.style.opacity = Math.max(0, 1 - (r - 4) / 22); if (r > 26) { clearInterval(id); c.remove(); } }, 30); }
  function note(t) { const it = h('div', { class: 'lx-fi' }, h('i', {}, icon(IC.check, 14)), h('span', {}, h('b', {}, `${tr(t.a)} ← ${tr(t.b)}`), h('small', {}, tr('اتسلّمت · إثبات التسليم اترفع')))); feed.prepend(it); while (feed.children.length > 2) feed.lastChild.remove(); }
  lmTrips(st).forEach(([a, b, dur, cnt], i) => { const d = curve(a, b); const route = el('path', { d, class: 'route' }, gR), trail = el('path', { d, class: 'trail' }, gT), len = route.getTotalLength();
    trail.style.strokeDasharray = len; const g = truckIcon(); g.setAttribute('aria-label', `${tr(a)} ← ${tr(b)}`);
    const t = { a, b, dur, cnt, route, trail, len, g, f: reduce ? .35 + i * .1 : 0, t: -i * 700, hold: 0, x: 0, y: 0, paused: false };
    const enter = () => { t.paused = true; g.classList.add('on'); showTrip(t); }, leave = () => { t.paused = false; g.classList.remove('on'); tip.hidden = true; };
    g.addEventListener('mouseenter', enter); g.addEventListener('mouseleave', leave); g.addEventListener('focus', enter); g.addEventListener('blur', leave);
    g.addEventListener('click', (e) => { e.stopPropagation(); if (t.paused) leave(); else enter(); });
    trucks.push(t); });
  const draw = (t) => { const e = t.f < .5 ? 2 * t.f * t.f : 1 - Math.pow(-2 * t.f + 2, 2) / 2, l = Math.min(t.len, e * t.len), p = t.route.getPointAtLength(l), q = t.route.getPointAtLength(Math.min(t.len, l + 1));
    t.x = p.x; t.y = p.y; t.g.setAttribute('transform', `translate(${p.x},${p.y}) rotate(${Math.atan2(q.y - p.y, q.x - p.x) * 180 / Math.PI})`); t.trail.style.strokeDashoffset = t.len - l; };
  trucks.forEach(draw);
  // الحركة بتشتغل بس والخريطة ظاهرة على الشاشة، وبتقف لما الصفحة تتقفل
  let last = 0, visible = true; const io = 'IntersectionObserver' in window ? new IntersectionObserver(([en]) => { visible = en.isIntersecting; }) : null; if (io) io.observe(svg);
  function frame(ts) { if (!svg.isConnected) { if (io) io.disconnect(); return; } const dt = last ? Math.min(80, ts - last) : 0; last = ts;
    if (visible) for (const t of trucks) { if (t.paused) { if (!tip.hidden && t.g.classList.contains('on')) showTrip(t); continue; }
      if (t.t < 0) { t.t += dt; continue; } if (t.f >= 1) { t.hold += dt; if (t.hold > 1600) { t.f = 0; t.hold = 0; } else continue; }
      t.f = Math.min(1, t.f + dt / t.dur); draw(t); if (t.f >= 1) { const [x, y] = LM.P(...LM.CITY[t.b]); ping(x, y); note(t); } }
    requestAnimationFrame(frame); }
  if (!reduce) requestAnimationFrame(frame); else note(trucks[2]);
  // الخريطة بتميل شوية مع حركة الماوس (كمبيوتر بس)
  if (!reduce && matchMedia('(hover: hover)').matches) { card.addEventListener('mousemove', (e) => { const r = card.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5; svg.style.transform = `perspective(900px) rotateY(${x * 6}deg) rotateX(${-y * 6}deg)`; });
    card.addEventListener('mouseleave', () => { svg.style.transform = ''; }); }
  card.addEventListener('click', (e) => { if (e.target === svg || e.target.closest('.land, .grid')) { tip.hidden = true; sel = null; trucks.forEach(t => { t.route.classList.remove('hl'); if (t.paused) { t.paused = false; t.g.classList.remove('on'); } }); gC.querySelectorAll('.city').forEach(g => g.classList.remove('on')); } });
  return card;
}
// كارت "مثال لرحلة": الشريط بيتملى والخطوات بتنوّر
function tripCard() {
  const bar = h('i', {}), pc = h('span', {}, '0%'), bd = h('span', { class: 'lx-badge2' }, tr('في الطريق')); const steps = ['اتأكد السعر والشاحنة', 'اتحمّلت', 'في الطريق', 'اتسلّمت وإثبات التسليم اترفع'].map((s, i) => h('li', {}, h('i', {}, i < 2 ? '✓' : String(i + 1)), tr(s)));
  const card = h('div', { class: 'lx-trip', 'aria-label': tr('مثال توضيحي لمتابعة رحلة') }, h('div', { class: 'lx-trip-h' }, h('small', {}, tr('مثال لرحلة')), bd), h('b', { class: 'lx-trip-r' }, `${tr('السويس')} ← ${tr('المنيا')}`),
    h('div', {}, h('div', { class: 'lx-bar' }, bar), h('div', { class: 'lx-trip-m' }, h('span', {}, tr('غادرت 08:30')), pc, h('span', {}, tr('الوصول المتوقع 14:10')))), h('ol', { class: 'lx-tl' }, steps));
  const set = (x) => { bar.style.width = (x * 100) + '%'; pc.textContent = Math.round(x * 100) + '%'; const n = x < 1 ? 3 : 4; steps.forEach((l, i) => l.classList.toggle('on', i < n)); bd.textContent = tr(x < 1 ? 'في الطريق' : 'وصلت'); };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) set(.62); else { let t0 = null; const f = (ts) => { if (!card.isConnected && t0) return; if (!t0) t0 = ts; const x = Math.min(1, (ts - t0) / 8000); set(x); if (x < 1) requestAnimationFrame(f); else setTimeout(() => { t0 = null; requestAnimationFrame(f); }, 2200); }; requestAnimationFrame(f); }
  return card;
}
// شاحنة صغيرة بتعدّي على خطوات "إزاي بنشتغل" بالترتيب (كمبيوتر)
function stepsRoad(list) {
  const NS = 'http://www.w3.org/2000/svg'; const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 1000 60'); s.setAttribute('class', 'lx-road'); s.setAttribute('aria-hidden', 'true');
  s.innerHTML = '<line x1="125" y1="30" x2="875" y2="30" class="lane"/><g class="t"><rect x="-16" y="-8" width="22" height="14" rx="2" fill="#F4F7F8"/><path d="M-16 -8h-7l-5 6v8h12z" fill="#4AB3CB"/><circle cx="-20" cy="8" r="3" fill="#071833"/><circle cx="2" cy="8" r="3" fill="#071833"/></g>';
  const tk = s.querySelector('.t'), rtl = document.documentElement.dir !== 'ltr', xs = [875, 625, 375, 125];
  const set = (x) => { const px = rtl ? 875 - x * 750 : 125 + x * 750; tk.setAttribute('transform', `translate(${px},28)${rtl ? '' : ' scale(-1,1)'}`); [...list.children].forEach((l, i) => l.classList.toggle('on', rtl ? px <= xs[i] + 20 : px >= 1000 - xs[i] - 20)); };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) set(.4); else { let t0 = null; const f = (ts) => { if (!s.isConnected && t0) return; if (!t0) t0 = ts; const x = Math.min(1, (ts - t0) / 8000); set(x); if (x < 1) requestAnimationFrame(f); else setTimeout(() => { t0 = null; requestAnimationFrame(f); }, 1500); }; requestAnimationFrame(f); }
  return s;
}
async function siteHome() {
  assistRemove(); const pub = await publicInfo(); if (S.meta) return;
  let pr = { enabled: false }; try { pr = await (await fetch('/api/pricing/options', { cache: 'no-store' })).json(); } catch {}
  const calc = !!pr.enabled;
  let st = null; try { st = await (await fetch('/api/public/stats', { cache: 'no-store' })).json(); } catch {}
  siteEvent('visit');
  document.title = tr(brand() === 'ديزل' ? 'Diziel - ديزل | نقل بري ونقل ثقيل' : `${brand()} — نقل بري بتتبع مباشر`);
  const code = h('input', { placeholder: 'اكتب رقم الرحلة، مثال: OP-2026-014', dir: 'rtl', 'aria-label': 'رقم الرحلة', autocomplete: 'off' }); code.addEventListener('keydown', (e) => { if (e.key === 'Enter') trackGo(code.value); });
  const types = (pub.truck_types && pub.truck_types.length ? pub.truck_types : ['تريلا ستارة', 'تريلا جوانب', 'تريلا فرش', 'تريلا قلاب', 'تريلا مبردة', 'تريلا حاويات']).filter(x => x !== 'أخرى').slice(0, 14);
  const who = (t, p, l, fn, first) => h('div', { class: 'st-w' + (first ? ' first' : '') }, h('b', {}, t), h('p', {}, p), typeof fn === 'string' ? h('a', { class: 'btn ' + (first ? 'gold' : 'line'), href: fn }, l) : h('button', { class: 'btn ' + (first ? 'gold' : 'line'), onclick: fn }, l));
  const svc = (ic, t, p, href) => h('a', { class: 'lx-svc', href }, h('i', {}, icon(ic, 28)), h('h3', {}, t), h('p', {}, p), h('span', { class: 'lx-more' }, 'اعرف أكتر', icon(IC.arrow, 16)));
  const phone = (n, alt, cls) => h('figure', { class: 'lx-phone' + (cls ? ' ' + cls : '') }, h('img', { src: `/img/app-${n}.webp`, alt, width: 540, height: 1080, loading: n === 1 ? 'eager' : 'lazy', decoding: 'async' }));
  const SHOTS = [[1, 'الرئيسية', 'لوحة التطبيق الرئيسية: العروض والتتبع والأسطول وزرار طلب جديد'], [2, 'الشحنات والطلبات', 'شحنة نشطة بنسبة الوصول، وقائمة الطلبات بأسعارها'], [3, 'المركز المالي', 'المركز المالي: رصيد المحفظة والحركات وتصدير كشف الحساب']];
  const WHY = ['أسعار بشرائح معلنة للكل', 'إنت بتوافق على الشاحنة والسائق', 'تتبع مباشر على الخريطة', 'إثبات تسليم مرفوع بالصورة', 'كل طرف متراجع بمستنداته', 'كشف حساب واضح بعد كل حركة'];
  const LOADS = [['خفيفة', 'أقل من 3 طن'], ['متوسطة', '3 إلى 10 طن'], ['ثقيلة', '10 إلى 40 طن'], ['ثقيلة جداً', '40 إلى 60 طن'], ['حمولات خاصة', '60 طن فأكثر']];
  mount(h('div', { class: 'dz site sb lx-site' }, siteTop(pub),
    // الهيرو: كحلي بملمس نقط، عنوان كبير، وصور التطبيق الحقيقية في إطار موبايل
    h('section', { class: 'st-hero lx-hero', id: 'top' }, h('div', { class: 'lx-hero-in' },
      h('div', { class: 'st-say' }, h('span', { class: 'lx-pill' }, h('i', { class: 'lx-live', 'aria-hidden': 'true' }), 'تتبع مباشر لكل شحنة'),
        h('h1', {}, 'كل شحنة ليها ', h('em', {}, 'طريق واضح'), ' من التحميل للتسليم.'),
        h('p', {}, calc ? 'احسب سعر شحنتك في ثواني من غير تسجيل، وبعد التأكيد تابع شاحنتك على الخريطة من موبايلك.' : 'اطلب نقلتك، وبعد التأكيد تابع شاحنتك على الخريطة من موبايلك لحد التسليم.'),
        h('div', { class: 'lx-hero-acts' }, h('button', { class: 'btn gold', onclick: () => siteGo(calc ? 'calc' : 'track') }, calc ? 'احسب سعر شحنتك' : 'تتبع شحنتك', icon(IC.arrow, 18)), playBtn())),
      liveMap(st))),
    // التسعير والتتبع: بوكس أبيض فوق آخر الهيرو، والحاسبة ظاهرة فيه على طول
    bookBox(pr, pub, code),
    h('div', { class: 'lx-stats' }, ...(() => { const T = []; const add = (n, l) => T.push(h('div', {}, h('b', {}, n), h('span', {}, l)));
      if (st && st.delivered >= 20) add('+' + fmtNum(st.delivered), 'رحلة اتسلّمت'); if (st && st.trucks >= 10) add(fmtNum(st.trucks), 'شاحنة معتمدة'); if (st && st.drivers >= 10 && T.length < 2) add(fmtNum(st.drivers), 'سائق معتمد');
      add('27', 'محافظة بنوصلها'); add('3', 'دول جوار: السعودية وليبيا والسودان'); add('20 ث', 'تحديث موقع الشاحنة'); add(String(types.length), 'أنواع تريلات'); return T.slice(0, 4); })()),
    // ليه ديزل: كارت رحلة بيتحرك + قائمة مميزات بعلامات صح
    h('section', { class: 'lx-sec lx-about', id: 'why' },
      tripCard(),
      h('div', { class: 'lx-about-say' }, eyebrow('ليه ديزل'), h('h2', {}, 'السعر قدامك، والشاحنة على الخريطة، والحساب واضح'), h('p', {}, 'من أول طلب لحد إثبات التسليم، كل خطوة ظاهرة لك في التطبيق.'),
        h('ul', { class: 'lx-checks' }, WHY.map(t => h('li', {}, h('i', {}, icon(IC.check, 14)), t))),
        h('div', { class: 'lx-acts' }, h('button', { class: 'btn', onclick: () => showSignup('client') }, 'افتح حساب عميل'), h('button', { class: 'btn line', onclick: () => showSignup('supplier') }, 'سجّل كمورد')))),
    // الخدمات: شريط فاتح بكروت، كل كارت بيودّي لصفحته
    h('section', { class: 'lx-band lx-soft', id: 'services' }, h('div', { class: 'lx-in' },
      h('div', { class: 'lx-head2' }, h('div', {}, eyebrow('خدماتنا'), h('h2', {}, 'كل اللي محتاجه عشان الشحنة توصل')), h('p', {}, 'نقل بري للبضائع بين كل المحافظات، بشاحنات متراجعة وسائقين معتمدين.')),
      h('div', { class: 'lx-svcs' },
        svc(IC.req, 'النقل الثقيل', 'تريلات لحمولات من 10 لحد 60 طن بين كل محافظات مصر.', '/heavy-transport-egypt'),
        svc(IC.route, 'النقل البري للبضائع', 'نقلات بين المدن والموانئ والمصانع بسعر استرشادي معلن.', '/road-freight-egypt'),
        svc(IC.weight, 'الحمولات الثقيلة والخاصة', 'معدات تقيلة وحمولات فوق 60 طن على لوبد بتخطيط خاص.', '/heavy-loads'),
        svc(IC.box, 'كل أنواع الحمولات', 'حديد وأسمنت ومواد بناء ومنتجات صناعية وزراعية.', '/cargo'),
        svc(IC.snow, 'تريلات مبردة وحاويات', 'شاحنات مبردة وحاملات حاويات حسب نوع شحنتك.', '/trucks'),
        svc(IC.route, 'النقل الدولي', 'من مصر للسعودية وليبيا والسودان بالتريلا: المنافذ والمستندات وعرض سعر.', '/international')))),
    // النقل الدولي: كارت لكل دولة بالمنفذ والمدن، وكل كارت بيفتح صفحته
    h('section', { class: 'lx-sec lx-intl', id: 'intl' }, h('div', { class: 'lx-head2' }, h('div', {}, eyebrow('النقل الدولي'), h('h2', {}, 'من مصر للسعودية وليبيا والسودان')), h('p', {}, 'تريلات من أي محافظة في مصر لدول الجوار: بنرتب الطريق والمنفذ والمستندات، وبنتابع الشحنة لحد التسليم.')),
      h('div', { class: 'lx-ics' }, [['saudi-arabia', 'السعودية', 'بالعبّارة من سفاجا ونويبع', 'جدة · الرياض · الدمام · تبوك'], ['libya', 'ليبيا', 'بري من منفذ السلوم', 'طبرق · بنغازي · مصراتة · طرابلس'], ['sudan', 'السودان', 'بري من منفذ أرقين أو قسطل', 'وادي حلفا · دنقلا · الخرطوم']].map(([s, n, way, cities]) =>
        h('a', { class: 'lx-ic', href: '/international/' + s }, h('div', { class: 'lx-ic-route', 'aria-hidden': 'true' }, h('span', {}, 'مصر'), h('i', {}, icon(IC.req, 18)), h('span', {}, n)), h('h3', {}, n), h('p', {}, way), h('small', {}, cities), h('span', { class: 'lx-more' }, 'الطريق والمستندات وعرض سعر', icon(IC.arrow, 16))))),
      h('div', { class: 'lx-acts', style: 'margin-top:18px' }, h('a', { class: 'btn gold', href: '/international#book' }, 'احسب سعر النقل الدولي واحجز'), h('a', { class: 'btn line', href: '/international' }, 'كل تفاصيل النقل الدولي'))),
    // إزاي بنشتغل: 4 خطوات بأرقام على شريط كحلي
    h('section', { class: 'lx-band lx-dark', id: 'how' }, h('div', { class: 'lx-in' }, h('div', { class: 'lx-head2 c' }, h('div', {}, eyebrow('إزاي بنشتغل'), h('h2', {}, 'أربع خطوات من الطلب للتسليم'))),
      (() => { const ol = h('ol', { class: 'lx-steps' }, [[IC.req, 'اطلب', 'من فين لفين ونوع الحمولة ووزنها.'], [IC.doc, 'نأكّد', 'نراجع الطلب ونبعتلك السعر والشاحنة المقترحة.'], [IC.shield, 'نحمّل', 'شاحنة وسائق متراجعين، وإنت بتوافق عليهم.'], [IC.pin, 'تابع', 'الشاحنة على الخريطة لحد التسليم وإثباته.']]
        .map(([ic, t, p], i) => h('li', {}, h('div', { class: 'lx-step-ic' }, icon(ic, 32), h('b', {}, String(i + 1))), h('h3', {}, t), h('p', {}, p)))); return h('div', {}, stepsRoad(ol), ol); })())),
    pr.enabled && pr.tariff ? h('section', { class: 'st-tariff', id: 'tariff' }, h('div', {}, eyebrow('الأسعار'), h('h2', {}, 'السعر بيتحسب قدامك'), h('p', {}, 'شرائح معلنة للكل. كل ما المسافة تزيد، سعر الكيلو بينزل.'), h('a', { href: '/prices' }, 'طريقة الحساب وأسعار الخطوط')), tariffView(pr.tariff)) : null,
    // الأسطول: صور شاحنات فرش حقيقية (ويكيميديا كومنز، الأسامي والنمر متغطية) + كروت الحمولة
    h('section', { class: 'lx-sec lx-fleet', id: 'fleet' }, h('div', {}, eyebrow('أسطولنا'), h('h2', {}, 'اختار الشاحنة حسب الحمولة'), h('p', { class: 'lx-lead' }, 'من أقل من 3 طن لحد الحمولات الخاصة فوق 60 طن.'),
      h('div', { class: 'st-chips' }, types.map(t => h('span', {}, t))),
      h('div', { class: 'lx-loads' }, LOADS.map(([c, w]) => h('div', {}, icon(IC.weight, 18), h('span', {}, h('b', {}, c), h('small', {}, w))))), h('a', { class: 'sb-more', href: '/trucks' }, 'دليل أنواع الشاحنات')),
      h('div', { class: 'lx-gal' }, [['truck-flatbed-1', 1280, 853, 'رأس مرسيدس أكتروس MP4 بتريلا فرش محمّلة مواسير', 'تريلا فرش', 'مواسير وحديد ومعدات · حتى 40 طن', 'Rab Lawrence · CC BY 2.0'],
        ['truck-flatbed-2', 1100, 584, 'مرسيدس أكتروس بتريلا فرش طويلة في الصحرا', 'فرش طويل', '3 محاور', 'Irvin calicut · CC BY 3.0'],
        ['truck-flatbed-3', 1100, 509, 'شاحنات نقل ثقيل على طريق سريع بحمولة ماسورة كبيرة', 'حمولات خاصة', 'مقاسات كبيرة', 'Er Kebabbaro · CC BY-SA 4.0']].map(([f, w, hh, alt, t1, t2, cr]) =>
        h('figure', {}, h('img', { src: `/img/${f}.webp`, alt, width: w, height: hh, loading: 'lazy', decoding: 'async' }), h('figcaption', {}, h('b', {}, t1), h('span', {}, t2)))))),
    // التطبيق: صور الشاشات الحقيقية + رابط جوجل بلاي + نوع الحساب
    h('section', { class: 'sb-apps lx-apps', id: 'about' }, h('div', { class: 'sb-apps-in' },
      h('div', { class: 'sb-apps-say' }, eyebrow('تطبيق ديزل'), h('h2', {}, 'شغلك كله من موبايلك'), h('p', {}, 'حمّل تطبيق ديزل من جوجل بلاي. عميل أو صاحب شاحنات أو سائق، كل واحد بيلاقي اللي يخصه.'),
        h('div', { class: 'lx-store' }, playBtn('big')),
        h('div', { class: 'st-who' }, who('عميل', 'اطلب نقلة، وتابع شحناتك وحسابك.', 'افتح حساب عميل', () => showSignup('client'), true), who('صاحب شاحنات', 'سجّل شاحناتك وسائقيك واشتغل معانا.', 'سجّل كمورد', () => showSignup('supplier')), who('سائق', 'رحلتك ومشاركة موقعك من تطبيقك.', 'تطبيق السائقين', PLAY_URL))),
      h('div', { class: 'lx-shots', role: 'list', 'aria-label': 'صور من تطبيق ديزل' }, SHOTS.map(([n, cap, alt]) => h('div', { role: 'listitem' }, phone(n, alt), h('small', {}, cap)))))),
    SSR_FAQ && L10N.lang === 'ar' ? h('section', { class: 'st-faq' }, eyebrow('عندك سؤال؟'), SSR_FAQ.cloneNode(true)) : null,
    h('section', { class: 'st-contact lx-cta', id: 'contact' }, h('div', {}, h('h2', {}, 'عندك شحنة؟ كلّمنا'), h('p', {}, pub.emergency_whatsapp ? 'عندك استفسار أو عايز عرض سعر؟ كلّمنا على الواتساب.' : 'افتح حسابك، وفريقنا هيتواصل معاك بعد مراجعة بياناتك.')),
      h('div', { class: 'st-cta' }, pub.emergency_whatsapp ? waButton(pub.emergency_whatsapp, 'كلّمنا على واتساب', `استفسار من موقع ${brand()}: `, 'btn') : h('button', { class: 'btn', onclick: () => showSignup() }, 'إنشاء حساب'), pub.company_phone ? h('a', { class: 'btn line', href: 'tel:' + pub.company_phone }, 'اتصل بينا') : playBtn())),
    siteFoot(pub), siteDock(pub)), true);
  if (location.hash === '#calc' || location.hash === '#track') siteGo(location.hash.slice(1));
  else if (location.hash === '#signup') showSignup(); else if (location.hash === '#login') showLogin();   // روابط "احسب السعر" من صفحات الأسعار والخطوط
}
// ---------- الإطار الموحّد بعد الدخول: شريط علوي + قائمة جانبية (شريط سفلي على الموبايل) ----------
const KIND_LBL = { client: 'حساب عميل', supplier: 'حساب مورد', owner: 'حساب مالك', broker: 'حساب بروكر' };
const tripsWord = (n) => n === 1 ? 'رحلة واحدة' : n === 2 ? 'رحلتين' : n >= 3 && n <= 10 ? `${n} رحلات` : `${n} رحلة`;
function portalNav() {
  const hm = PORTAL.home; const items = [['home', hm && hm.kind === 'client' ? 'شحناتي' : 'رحلاتي', 'doc', hm ? hm.summary.active : 0]];
  if (hm && hm.requests) items.push(...(hm.perms.request ? [['request', 'طلب نقل', 'req']] : []), ['requests', 'طلباتي', 'list', hm.summary.offers_open]);
  if (hm && hm.quotes) items.push(['quotes', 'عروض الأسعار', 'list', hm.summary.quotes_open]);
  if (hm && hm.trucks) items.push(['trucks', 'الشاحنات', 'req']); if (hm && hm.drivers) items.push(['drivers', 'السائقين', 'wheel']);
  if (hm && hm.perms.accounts) items.push(['account', 'كشف الحساب', 'acct']); return items;
}
function portalShell(cur, ...body) {
  const m = S.meta, hm = PORTAL.home, items = portalNav(), wa = m.settings.emergency_whatsapp; const name = hm ? hm.party.name : m.user.name;
  const on = (k) => cur === k || (k === 'home' && cur === 'shipment');
  const link = ([k, l, ic, n]) => h('a', { href: '#/' + k, class: on(k) ? 'on' : '' }, icon(IC[ic], 21), h('span', {}, l), n ? h('span', { class: 'n' }, n) : null);
  document.title = tr(brand());
  mount(h('div', { class: 'dz' },
    h('header', { class: 'dz-top' }, brandLogo('#/home'), h('span', { class: 'sp' }), ntfBell(), prefsBar('compact'), h('a', { class: 'dz-me', href: '#/me', title: 'حسابي' }, h('span', {}, name, h('small', {}, hm ? `${KIND_LBL[hm.kind]} • ${hm.party.code}` : '')), h('u', {}, String(name || '?').trim().charAt(0)))),
    h('div', { class: 'dz-wrap' },
      h('aside', { class: 'dz-rail' }, items.map(link), h('hr'), brand() === 'ديزل' ? h('a', { href: PLAY_URL, target: '_blank', rel: 'noopener' }, icon(IC.app, 21), h('span', {}, 'تطبيق الموبايل')) : null, wa ? h('a', { href: waLink(wa, `استفسار - ${name}${hm ? ' (' + hm.party.code + ')' : ''}: `), target: '_blank', rel: 'noopener' }, icon(IC.phone, 21), h('span', {}, 'واتساب الشركة')) : null, link(['me', 'حسابي وخروج', 'user'])),
      h('main', { class: 'dz-main p-main', id: 'pmain' }, body)),
    h('nav', { class: 'dz-tabs' }, [...items.slice(0, 4), ['me', 'حسابي', 'user']].map(link))));
}
function portalMe() {
  const m = S.meta, hm = PORTAL.home, wa = m.settings.emergency_whatsapp;
  portalShell('me', h('h1', { class: 'dz-h1' }, 'حسابي'),
    h('div', { class: 'panel' }, h('div', { class: 'info' }, [['المؤسسة', hm.party.name], ['الكود', hm.party.code], ['نوع الحساب', KIND_LBL[hm.kind]], ['صاحب الحساب', m.user.name], ['الصفة', hm.perms.member ? 'موظف في المؤسسة' : hm.perms.owner ? 'الشخص المفوَّض' : 'حساب'], ['اسم المستخدم', m.user.username]].map(([l, v]) => h('div', {}, h('span', {}, l), v)))),
    h('div', { class: 'dz-acts' }, h('button', { class: 'btn ghost', onclick: changePw }, 'تغيير كلمة المرور'), brand() === 'ديزل' ? h('a', { class: 'btn ghost', href: PLAY_URL, target: '_blank', rel: 'noopener' }, 'حمّل التطبيق من جوجل بلاي') : null,
      wa ? waButton(wa, 'للطوارئ: واتساب الشركة', `طوارئ - ${hm.party.name} (${hm.party.code}): `) : null, h('button', { class: 'btn danger', onclick: logout }, 'خروج')),
    hm.perms.owner ? portalTeamBox() : hm.perms.member ? h('div', { class: 'panel muted' }, 'حسابك تابع لمؤسستك، وصلاحياتك بيحددها الشخص المفوَّض عنها.') : null);
}
// موظفو المؤسسة: الشخص المفوَّض يضيفهم ويحدد صلاحياتهم. الحساب يشتغل بعد موافقة الشركة.
function portalTeamBox() {
  const box = h('div', { class: 'panel team' }), body = h('div', {}); let labels = {};
  const boxes = (cur, onchange) => Object.keys(labels).map(k => h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: !!cur[k], 'data-k': k, onchange }), ' ' + labels[k]));
  const read = (root) => { const o = {}; root.querySelectorAll('input[data-k]').forEach(i => { o[i.getAttribute('data-k')] = i.checked; }); return o; };
  const creds = (c, isNew) => { const msg = `ده حسابك على ${brand()}:\n${location.origin}\nاسم المستخدم: ${c.username}\nكلمة المرور المؤقتة: ${c.password}\nهيطلب منك تغيّرها أول ما تدخل.`;
    modal(isNew ? 'تم إنشاء حساب الموظف' : 'كلمة مرور مؤقتة جديدة', h('div', {}, h('p', { class: 'asst-chk warn' }, isNew ? 'الحساب هيشتغل بعد موافقة الشركة. كلمة المرور المؤقتة بتظهر مرة واحدة بس، ابعتها للموظف دلوقتي.' : 'كلمة المرور المؤقتة بتظهر مرة واحدة بس.'),
      h('div', { class: 'info' }, h('div', {}, h('span', {}, 'اسم المستخدم'), h('b', { dir: 'ltr', id: 'tm-user' }, c.username)), h('div', {}, h('span', {}, 'كلمة المرور المؤقتة'), h('b', { dir: 'ltr', id: 'tm-pass' }, c.password)))),
      [h('button', { class: 'btn', onclick: () => copyText(msg) }, 'نسخ البيانات'), h('a', { class: 'btn wa', href: 'https://wa.me/?text=' + encodeURIComponent(msg), target: '_blank', rel: 'noopener' }, 'إرسال على واتساب')], 560); };
  const put = async (m, b, done) => { try { const r = await api('portal/team/' + m.id, { method: 'PUT', body: b }); if (done) toast(done); if (r.password) creds(r, false); refresh(); } catch (e) { fail(e); refresh(); } };
  const add = () => { const nm = h('input', { placeholder: 'اسم الموظف', autocomplete: 'off' }), err = h('div', { class: 'err' }), pr = h('div', { class: 'chks' }, boxes({}));
    modal('إضافة موظف من مؤسستك', h('div', {}, h('p', { class: 'muted' }, 'الموظف هيدخل بحساب تابع لمؤسستك، ويشوف ويعمل اللي تحدده له هنا بس. الحساب بيتفعّل بعد موافقة الشركة.'), h('div', { class: 'field' }, h('label', {}, 'اسم الموظف'), nm), h('div', { class: 'field' }, h('label', {}, 'الصلاحيات'), pr), err),
      [h('button', { class: 'btn', onclick: async () => { try { const c = await api('portal/team', { method: 'POST', body: { name: nm.value, perms: read(pr) } }); refresh(); creds(c, true); } catch (e) { err.textContent = tr(e.message); } } }, 'إنشاء الحساب')], 560); };
  async function refresh() {
    let d; try { d = await api('portal/team'); } catch (e) { body.replaceChildren(h('div', { class: 'err' }, e.message)); return; } labels = d.labels;
    body.replaceChildren(...(d.members.length ? d.members.map(m => { const st = m.pending ? ['بانتظار موافقة الشركة', '#FFE699'] : m.rejected ? ['مرفوض من الشركة', '#F8CBAD'] : m.active ? ['نشط', '#C6EFCE'] : ['معطّل', '#D9D9D9']; const row = h('div', { class: 'pa' + (m.active ? '' : ' off') });
      row.append(h('div', { class: 'pa-h' }, h('b', {}, m.name), h('span', { dir: 'ltr', class: 'muted' }, m.username), h('span', { class: 'badge', style: 'background:' + st[1] }, st[0]), h('span', { class: 'sp' }),
        m.rejected ? null : h('button', { class: 'btn ghost sm', onclick: async () => { if (await askConfirm(`كلمة مرور مؤقتة جديدة للحساب ${m.username}؟ القديمة هتتلغي.`)) put(m, { reset: true }); } }, 'كلمة مرور جديدة'),
        m.pending || m.rejected ? null : h('button', { class: 'btn sm ' + (m.active ? 'danger' : 'gold'), onclick: async () => { if (!m.active || await askConfirm(`تعطيل حساب ${m.name}؟ مش هيقدر يدخل.`)) put(m, { active: !m.active }, m.active ? 'تم تعطيل الحساب' : 'تم تفعيل الحساب'); } }, m.active ? 'تعطيل' : 'تفعيل')),
        h('div', { class: 'chks' }, boxes(m.perms, () => put(m, { perms: read(row) }, 'تم حفظ الصلاحيات'))));
      return row; }) : [h('div', { class: 'muted' }, 'لسه ما ضفتش موظفين. انت الشخص المفوَّض عن المؤسسة، وتقدر تضيف موظفيك وتحدد لكل واحد صلاحياته.')]));
  }
  box.append(h('h4', {}, 'موظفو المؤسسة ', h('button', { class: 'btn sm', style: 'margin-inline-start:8px', onclick: add }, '+ موظف')), body); refresh(); return box;
}
// خريطة الرحلات الجارية في الصفحة الأولى
async function portalLiveMap(el, note) {
  let map; const pins = new Map();
  const paint = (hm) => { const live = hm.shipments.filter(x => x.live); const seen = new Set();
    for (const x of live) { seen.add(x.code); const ll = [x.live.lat, x.live.lng]; const ic = pinIcon(x.live.state, x.plate || x.code); let p = pins.get(x.code); if (!p) { p = L.marker(ll, { icon: ic }).addTo(map).on('click', () => { location.hash = '#/shipment/' + x.code; }); pins.set(x.code, p); } else { p.setLatLng(ll); p.setIcon(ic); } }
    for (const [c, p] of pins) if (!seen.has(c)) { p.remove(); pins.delete(c); }
    note.textContent = tr(live.length ? `${tripsWord(live.length)} على الخريطة. اضغط على الشاحنة للتفاصيل.` : 'مفيش شاحنات بتشارك موقعها دلوقتي.'); return live; };
  try { await loadLeaflet(); if (!document.body.contains(el)) return; map = makeMap(el); const live = paint(PORTAL.home); if (live.length === 1) map.setView([live[0].live.lat, live[0].live.lng], 11); else if (live.length) map.fitBounds(L.latLngBounds(live.map(x => [x.live.lat, x.live.lng])).pad(0.3), { maxZoom: 12 }); }
  catch { el.replaceWith(h('p', { class: 'muted', style: 'padding:14px' }, 'تعذر تحميل الخريطة.')); return; }
  const myT = PORTAL.timer = setInterval(async () => { if (!document.body.contains(el)) { clearInterval(myT); return; } try { const x = await api('portal/home'); PORTAL.home = x; paint(x); } catch {} }, 30000);
}

// ---------- حاسبة السعر الاسترشادي بالشرائح (الموقع قبل الدخول + صفحة التسعير للموظفين) ----------
const pcMoney = (v) => fmtNum(v, Number.isInteger(+v) ? 0 : 2);
function priceCalc(opt, o = {}) {   // opt: خيارات الحاسبة (الأماكن والاختيارات). o.staff: تفاصيل كاملة. o.draft(): شرائح غير محفوظة تجرّبها الإدارة. o.cta(q): زر بعد النتيجة
  const dl = 'dl_pl_' + (o.staff ? 's' : 'p'); const from = h('input', { list: dl, placeholder: 'مثال: السويس', autocomplete: 'off' }), to = h('input', { list: dl, placeholder: 'مثال: أسيوط', autocomplete: 'off' });
  const km = h('input', { class: 'numin', inputmode: 'decimal', placeholder: 'اختياري', autocomplete: 'off' }), tons = h('input', { class: 'numin', inputmode: 'decimal', placeholder: `مثال: ${opt.base_tons || 30}`, autocomplete: 'off' });
  const sels = (opt.asks || []).map(a => [a, h('select', {}, a.options.map((x, i) => h('option', { value: i }, x)))]);
  const out = h('div', { class: 'pc-out', 'aria-live': 'polite' }); const err = h('div', { class: 'err' }); const num = (el) => arDigits(el.value).replace(/٫/g, '.').replace(/[,٬\s]/g, '');
  const run = async () => { err.textContent = tr(''); const body = { tons: num(tons), choices: Object.fromEntries(sels.map(([a, sl]) => [a.id, +sl.value])) }; const k = num(km); if (k) body.km = k; else { body.from = from.value.trim(); body.to = to.value.trim(); }
    if (!k && (!body.from || !body.to)) { err.textContent = tr('اختر مكان التحميل ومكان التسليم من القائمة، أو اكتب المسافة بالكيلومتر'); (body.from ? to : from).focus(); return; } if (!body.tons) { err.textContent = tr('اكتب الوزن بالطن'); tons.focus(); return; }
    if (o.draft) { const d = o.draft(); if (d) body.draft = d; }
    try { const q = await api('pricing/quote', { method: 'POST', body }); out.replaceChildren(priceResult(q, o)); } catch (e) { out.replaceChildren(); err.textContent = tr(e.message); } };
  for (const el of [from, to, km, tons]) el.addEventListener('keydown', (e) => { if (e.key === 'Enter') btn.click(); });
  const fld = (l, w, hint) => h('div', { class: 'field' }, h('label', {}, l), w, hint ? h('small', { class: 'muted' }, hint) : null); const btn = h('button', { class: 'btn gold big', onclick: run }, 'احسب السعر');
  return h('div', { class: 'pc' }, h('datalist', { id: dl }, (opt.places || []).map(x => h('option', { value: x }))),
    h('div', { class: 'pc-grid' }, fld('التحميل من', pickPlace(from)), fld('التسليم في', pickPlace(to)), fld('الوزن بالطن', tons), fld('المسافة بالكيلومتر', km, 'سيبها فاضية ونحسبها من المكانين'), sels.map(([a, sl]) => fld(a.name, sl))), err, btn, out);
}
function priceResult(q, o = {}) {
  const head = q.low !== undefined && q.low !== q.high ? h('div', { class: 'pc-price' }, h('span', {}, 'من'), h('b', {}, pcMoney(q.low)), h('span', {}, 'إلى'), h('b', {}, pcMoney(q.high)), h('span', {}, 'جنيه')) : h('div', { class: 'pc-price' }, h('b', {}, pcMoney(q.price)), h('span', {}, 'جنيه'));
  const meta = [`${pcMoney(q.per_ton)} جنيه للطن`, `المسافة ${pcMoney(q.km)} كم${q.km_auto && !q.km_exact ? ' تقريباً' : ''}`, q.km_charged > q.km ? `أقل مسافة محاسبة ${pcMoney(q.km_charged)} كم` : null, q.tons_charged > q.tons ? `أقل وزن محاسب ${pcMoney(q.tons_charged)} طن` : null].filter(Boolean);
  const det = q.lines ? h('details', { class: 'pc-det' }, h('summary', {}, 'السعر اتحسب إزاي'), h('div', { class: 'tblin' }, h('table', { class: 'mini pc-tbl' }, h('thead', {}, h('tr', {}, ['شريحة المسافة', 'الحساب', 'جنيه للطن'].map(x => h('th', {}, x)))),
    h('tbody', {}, (q.slabs || []).map(sl => h('tr', {}, h('td', {}, `من ${pcMoney(sl.from)} إلى ${pcMoney(sl.to)} كم`), h('td', { class: 'num' }, `${pcMoney(sl.km)} كم × ${sl.rate}`), h('td', { class: 'num' }, pcMoney(sl.amount)))),
      q.lines.map(l => h('tr', { class: 'sum' }, h('td', {}, l.label), h('td', { class: 'num' }, l.detail || ''), h('td', { class: 'num' }, pcMoney(l.value)))),
      o.staff && q.exact_price !== undefined && q.exact_price !== q.price ? h('tr', {}, h('td', {}, 'السعر قبل التقريب'), h('td', {}, ''), h('td', { class: 'num' }, pcMoney(q.exact_price))) : null)))) : null;
  return h('div', { class: 'pc-res' }, h('small', { class: 'pc-cap' }, 'السعر الاسترشادي للرحلة'), head, h('div', { class: 'pc-meta' }, meta.map(x => h('span', {}, x))),
    q.km_auto && !q.km_exact ? h('p', { class: 'muted pc-hint' }, 'المسافة محسوبة تقريبياً بين المدينتين. لو تعرف المسافة الفعلية اكتبها في خانة المسافة.') : null, det, q.note ? h('p', { class: 'muted pc-note' }, q.note) : null, o.cta ? o.cta(q) : null);
}
// رسم الشرائح: عرض كل عمود على قد مسافة الشريحة، وارتفاعه على قد سعرها (السعر بينزل كل ما المسافة تزيد)
function tariffView(t) {
  const tiers = (t.tiers || []).filter(x => Number.isFinite(+x.rate)); if (!tiers.length) return h('div', {}); const max = Math.max(...tiers.map(x => +x.rate), 0.0001); let prev = 0;
  const cols = tiers.map((x) => { const from = prev; const to = x.upto == null || x.upto === '' ? null : +x.upto; const span = to == null ? Math.max(100, from * 0.3) : Math.max(1, to - from); if (to != null) prev = to;
    return h('div', { class: 'tf-s', style: `flex:${Math.sqrt(span).toFixed(2)} 1 0` }, h('div', { class: 'tf-bar' }, h('b', { style: `height:${Math.max(6, +x.rate / max * 100).toFixed(1)}%` }, h('span', {}, String(+x.rate)))), h('small', {}, to == null ? `فوق ${pcMoney(from)}` : `${pcMoney(from)} – ${pcMoney(to)}`)); });
  const wt = (t.weight_tiers || []).filter(x => +x.pct > 0); let wp = +t.base_tons || 0;
  const wtxt = wt.map(x => { const from = wp; const to = x.upto == null || x.upto === '' ? null : +x.upto; if (to != null) wp = to; return `${to == null ? `فوق ${pcMoney(from)} طن` : `من ${pcMoney(from)} إلى ${pcMoney(to)} طن`}: كل طن زيادة يزوّد السعر ${+(x.pct * 100).toFixed(3)}%`; });
  return h('div', { class: 'tf' }, h('div', { class: 'tf-chart', role: 'img', 'aria-label': 'شرائح سعر الطن لكل كيلومتر حسب المسافة' }, cols), h('div', { class: 'tf-ax' }, h('span', {}, 'المسافة بالكيلومتر'), h('span', {}, 'الرقم فوق كل عمود: سعر الطن لكل كم بالجنيه')),
    h('ul', { class: 'tf-notes' }, h('li', {}, `كل جزء من المسافة بيتحاسب بسعر شريحته، زي شرائح الكهرباء.`), h('li', {}, `الوزن الأساسي ${pcMoney(t.base_tons)} طن. الحمولة الأقل بتتحاسب كرحلة كاملة.`), wtxt.map(x => h('li', {}, x)), t.fuel_on ? h('li', {}, 'السعر بيتعدّل مع تغيّر سعر السولار.') : null));
}

// الحاسبة العامة خطوة بخطوة: سؤال واحد في المرة، يكتب أو يختار ثم (التالي)، وفي الآخر السعر الاسترشادي
function priceWizard(opt, o = {}) {
  const dl = 'dl_pl_w'; const ans = { from: '', to: '', tons: '', km: '', choices: {} }; let i = 0; const box = h('div', { class: 'pw' });
  const steps = [{ k: 'from', q: 'هتحمّل منين؟', ph: 'اكتب أو اختار المدينة، مثال: السويس', place: true }, { k: 'to', q: 'وهتسلّم فين؟', ph: 'اكتب أو اختار المدينة، مثال: أسيوط', place: true }, { k: 'tons', q: 'الحمولة كام طن؟', ph: `مثال: ${opt.base_tons || 30}`, num: true },
    ...(opt.asks || []).map(a => ({ k: 'ask:' + a.id, q: a.name, ask: a }))];
  const num = (v) => arDigits(v).replace(/٫/g, '.').replace(/[,٬\s]/g, '');
  const result = async () => { const body = { from: ans.from, to: ans.to, tons: num(ans.tons), choices: ans.choices }; const k = num(ans.km); if (k) { body.km = k; }
    box.replaceChildren(h('p', { class: 'muted' }, 'بنحسب السعر…'));
    try { const q = await api('pricing/quote', { method: 'POST', body }); const kmIn = h('input', { class: 'numin', inputmode: 'decimal', value: ans.km || '', placeholder: String(q.km), 'aria-label': 'المسافة بالكيلومتر' });
      box.replaceChildren(h('div', { class: 'pw-sum' }, `${ans.from} ← ${ans.to} • ${pcMoney(q.tons)} طن`), priceResult(q, o),
        h('div', { class: 'pw-km' }, h('label', {}, 'تعرف المسافة الفعلية؟'), kmIn, h('button', { class: 'btn ghost sm', onclick: () => { ans.km = kmIn.value; result(); } }, 'احسب تاني')),
        h('div', { class: 'pw-nav' }, h('button', { class: 'btn ghost', onclick: () => { i = 0; ans.km = ''; draw(); } }, 'احسب شحنة تانية')));
    } catch (e) { box.replaceChildren(h('div', { class: 'err' }, e.message), h('div', { class: 'pw-nav' }, h('button', { class: 'btn ghost', onclick: () => { i = /الوزن/.test(e.message) ? 2 : 0; draw(); } }, 'عدّل الإجابات'))); } };
  const draw = () => { const st = steps[i]; const err = h('div', { class: 'err' }); let read;
    const next = () => { const v = read(); if (v === null) return; if (i === steps.length - 1) return result(); i++; draw(); };
    let ctl;
    if (st.ask) { const cur = ans.choices[st.ask.id] ?? 0; ans.choices[st.ask.id] = cur; ctl = h('div', { class: 'pw-opts', role: 'radiogroup', 'aria-label': st.q }, st.ask.options.map((x, j) => h('button', { class: 'pw-opt' + (j === cur ? ' on' : ''), role: 'radio', 'aria-checked': j === cur ? 'true' : 'false', onclick: (e) => { ans.choices[st.ask.id] = j; for (const b of e.currentTarget.parentNode.children) { const on = b === e.currentTarget; b.classList.toggle('on', on); b.setAttribute('aria-checked', on ? 'true' : 'false'); } } }, x))); read = () => true; }
    else { const inp = h('input', { list: st.place ? dl : null, class: st.num ? 'numin' : '', inputmode: st.num ? 'decimal' : null, placeholder: st.ph, value: ans[st.k] || '', autocomplete: 'off', 'aria-label': st.q }); inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') next(); }); ctl = st.place ? pickPlace(inp) : inp; setTimeout(() => { if (document.activeElement === document.body || box.contains(document.activeElement)) inp.focus({ preventScroll: true }); }, 30);
      read = () => { const v = inp.value.trim(); if (!v) { err.textContent = tr(st.num ? 'اكتب الوزن بالطن' : 'اكتب اسم المدينة أو اختارها من القائمة'); inp.focus(); return null; }
        if (st.num && !(+num(v) > 0)) { err.textContent = tr('اكتب رقم أكبر من صفر'); inp.focus(); return null; } if (st.k === 'to' && v === ans.from) { err.textContent = tr('مكان التسليم لازم يكون غير مكان التحميل'); return null; } ans[st.k] = v; return true; }; }
    box.replaceChildren(h('div', { class: 'pw-prog', 'aria-hidden': 'true' }, steps.map((_, j) => h('i', { class: j < i ? 'done' : j === i ? 'now' : '' }))), h('small', { class: 'muted' }, `سؤال ${i + 1} من ${steps.length}`), h('h3', { class: 'pw-q' }, st.q), ctl, err,
      h('div', { class: 'pw-nav' }, h('button', { class: 'btn gold', onclick: next }, i === steps.length - 1 ? 'موافق، احسب السعر' : 'التالي'), i > 0 ? h('button', { class: 'btn ghost', onclick: () => { i--; draw(); } }, 'رجوع') : null)); };
  draw(); return h('div', { class: 'st-calc' }, h('datalist', { id: dl }, (opt.places || []).map(x => h('option', { value: x }))), box);
}
// زر (سعر استرشادي) في نموذج العرض: يحسب من الحاسبة ويكتب السعر في خانة سعر العميل
async function offerPriceHelp(inputs) {
  let d; try { d = await api('pricing'); } catch (e) { return fail(e); } const cfg = d.config; const val = (k) => inputs[k] ? String(inputs[k].value || '').trim() : '';
  const opt = { places: d.places, base_tons: cfg.base_tons, asks: cfg.factors.filter(f => f.ask && f.options.length > 1).map(f => ({ id: f.id, name: f.name, options: f.options.map(x => x.label) })) };
  await dialog((fin) => { const calc = priceCalc(opt, { staff: true, cta: (q) => h('button', { class: 'btn', onclick: () => { inputs.price.value = q.price; inputs.price.dispatchEvent(new Event('input', { bubbles: true })); toast('اتكتب السعر الاسترشادي في خانة السعر. راجعه واحفظ.'); fin(true); } }, `استخدم ${pcMoney(q.price)} جنيه كسعر العرض`) });
    const ins = calc.querySelectorAll('.pc-grid input'); if (ins[0]) ins[0].value = val('from_place'); if (ins[1]) ins[1].value = val('to_place'); if (ins[2]) ins[2].value = val('tons');
    return h('div', { class: 'modal dlg-box wide', role: 'dialog', 'aria-modal': 'true' }, h('h3', { class: 'dlg-msg' }, 'سعر استرشادي من حاسبة التسعير'), h('p', { class: 'muted', style: 'margin:0' }, 'السعر للرحلة الواحدة (الشاحنة). الوزن الأقل من الأساسي بيتحاسب كرحلة كاملة.'), calc, h('div', { class: 'actions' }, h('button', { class: 'btn ghost', onclick: () => fin(null) }, 'إغلاق'))); });
}

// ---------- صفحة التسعير: الحاسبة + إعداد الشرائح والعوامل (التعديل للإدارة) ----------
async function pagePricing(main, preset) {
  const d = await api('pricing'); const cfg = preset || JSON.parse(JSON.stringify(d.config)); const can = !!d.can_edit; let dirty = !!preset;
  const optOf = () => ({ places: d.places, base_tons: cfg.base_tons, asks: cfg.factors.filter(f => f.ask && f.options.length > 1).map(f => ({ id: f.id, name: f.name, options: f.options.map(o => o.label) })) });
  const calcBox = h('div', {}), viz = h('div', {}), saveNote = h('span', { class: 'muted' });
  const drawCalc = () => calcBox.replaceChildren(priceCalc(optOf(), { staff: true, draft: can ? () => (dirty ? cfg : null) : null }));
  const drawViz = () => viz.replaceChildren(tariffView(cfg));
  const touch = () => { dirty = true; saveNote.textContent = tr('فيه تعديلات لسه ما اتحفظتش. الحاسبة بتحسب بيها دلوقتي عشان تجرّب.'); drawViz(); };
  const inp = (obj, k, o = {}) => { const el = h('input', { class: o.text ? '' : 'numin', inputmode: o.text ? null : 'decimal', value: obj[k] == null ? '' : (o.pct ? +(obj[k] * 100).toFixed(4) : obj[k]), placeholder: o.ph || '', disabled: !can, 'aria-label': o.label || null, autocomplete: 'off' });
    el.addEventListener('input', () => { if (o.text) obj[k] = el.value; else { const raw = arDigits(el.value).replace(/٫/g, '.').replace(/[,٬\s%]/g, ''); obj[k] = raw === '' ? (o.nullable ? null : '') : (o.pct && Number.isFinite(+raw) ? +(+raw / 100).toFixed(8) : raw); } touch(); });
    if (o.redraw) el.addEventListener('change', o.redraw); return el; };
  const chk = (obj, k, label, redraw) => { const el = h('input', { type: 'checkbox', disabled: !can }); el.checked = !!obj[k]; el.addEventListener('change', () => { obj[k] = el.checked; touch(); if (redraw) redraw(); }); return h('label', { class: 'chk' }, el, label); };
  const rm = (arr, i, redraw, label) => can ? h('button', { class: 'btn ghost sm ed-x', 'aria-label': label || 'حذف', title: label || 'حذف', onclick: () => { arr.splice(i, 1); touch(); redraw(); } }, '✕') : null;
  const add = (label, fn) => can ? h('button', { class: 'btn ghost sm', onclick: fn }, '+ ' + label) : null;
  const tbl = (heads, rows) => h('div', { class: 'tblin' }, h('table', { class: 'mini ed' }, h('thead', {}, h('tr', {}, heads.map(x => h('th', {}, x)))), h('tbody', {}, rows)));
  const panel = (title, hint, ...kids) => h('section', { class: 'panel ed-p' }, h('h4', {}, title), hint ? h('p', { class: 'muted ed-h' }, hint) : null, kids);
  const fld = (l, w, hint) => h('div', { class: 'field' }, h('label', {}, l), w, hint ? h('small', { class: 'muted' }, hint) : null);
  // شرائح المسافة
  const tiersBox = h('div', {}); const drawTiers = () => { let prev = 0; tiersBox.replaceChildren(tbl(['من (كم)', 'حتى (كم)', 'سعر الطن لكل كم (جنيه)', ''], cfg.tiers.map((t, i) => { const from = prev; if (t.upto != null && t.upto !== '' && Number.isFinite(+t.upto)) prev = +t.upto;
    return h('tr', {}, h('td', { class: 'num' }, pcMoney(from)), h('td', {}, inp(t, 'upto', { nullable: true, ph: i === cfg.tiers.length - 1 ? 'بدون حد' : '', redraw: () => { drawTiers(); drawCalc(); }, label: `نهاية الشريحة ${i + 1}` })), h('td', {}, inp(t, 'rate', { label: `سعر الشريحة ${i + 1}` })), h('td', {}, cfg.tiers.length > 1 ? rm(cfg.tiers, i, drawTiers, 'حذف الشريحة') : null)); })),
    add('شريحة مسافة', () => { const last = cfg.tiers[cfg.tiers.length - 1]; const before = +(cfg.tiers[cfg.tiers.length - 2] || {}).upto || 0; if (last.upto == null || last.upto === '') last.upto = before + 100; cfg.tiers.push({ upto: +last.upto + 200, rate: last.rate }); touch(); drawTiers(); })); };
  // شرائح الوزن
  const wBox = h('div', {}); const drawW = () => { let prev = +cfg.base_tons || 0; wBox.replaceChildren(tbl(['من (طن)', 'حتى (طن)', 'زيادة السعر لكل طن %', ''], cfg.weight_tiers.map((t, i) => { const from = prev; if (t.upto != null && t.upto !== '' && Number.isFinite(+t.upto)) prev = +t.upto;
    return h('tr', {}, h('td', { class: 'num' }, pcMoney(from)), h('td', {}, inp(t, 'upto', { nullable: true, ph: i === cfg.weight_tiers.length - 1 ? 'بدون حد' : '', redraw: drawW, label: `نهاية شريحة الوزن ${i + 1}` })), h('td', {}, inp(t, 'pct', { pct: true, label: `زيادة شريحة الوزن ${i + 1}` })), h('td', {}, rm(cfg.weight_tiers, i, drawW, 'حذف الشريحة'))); })),
    add('شريحة وزن', () => { const last = cfg.weight_tiers[cfg.weight_tiers.length - 1]; if (last && (last.upto == null || last.upto === '')) { const before = +(cfg.weight_tiers[cfg.weight_tiers.length - 2] || {}).upto || +cfg.base_tons || 30; last.upto = before + 20; } cfg.weight_tiers.push({ upto: null, pct: last ? last.pct : 0.0075 }); touch(); drawW(); })); };
  // السولار
  const fuelBox = h('div', {}); const fuelTxt = h('p', { class: 'muted' }); const drawFuelTxt = () => { const f = cfg.fuel; const ok = f.on && +f.base > 0 && +f.current > 0; fuelTxt.textContent = tr(!f.on ? 'التعديل واقف: السعر لا يتأثر بسعر السولار.' : ok ? `المعامل الحالي × ${+(1 + (+f.share || 0) * (+f.current / +f.base - 1)).toFixed(4)}` : 'اكتب السعر المرجعي والسعر الحالي.'); };
  const drawFuel = () => { fuelBox.replaceChildren(chk(cfg.fuel, 'on', 'تعديل السعر مع سعر السولار', () => { drawFuel(); }), h('div', { class: 'grid' }, fld('سعر لتر السولار المرجعي (جنيه)', inp(cfg.fuel, 'base'), 'السعر اللي الشرائح اتحسبت عليه'), fld('سعر لتر السولار الحالي (جنيه)', inp(cfg.fuel, 'current')), fld('نسبة السولار من تكلفة الرحلة %', inp(cfg.fuel, 'share', { pct: true }), 'مثال: 35')), fuelTxt); fuelBox.addEventListener('input', drawFuelTxt); drawFuelTxt(); };
  // العوامل المفتوحة
  const facBox = h('div', {}); const drawFac = () => { facBox.replaceChildren(cfg.factors.map((f, i) => { const one = h('div', { class: 'ed-f' });
      const drawOne = () => one.replaceChildren(h('div', { class: 'ed-fh' }, fld('اسم العامل', inp(f, 'name', { text: true, redraw: drawCalc })), chk(f, 'ask', 'العميل يختار منه في الحاسبة', drawCalc), h('span', { class: 'sp' }), rm(cfg.factors, i, () => { drawFac(); drawCalc(); }, 'حذف العامل')),
        tbl(['الاختيار', 'معامل ×', 'إضافة ثابتة (جنيه)', ''], f.options.map((op, j) => h('tr', {}, h('td', {}, inp(op, 'label', { text: true, redraw: drawCalc, label: 'اسم الاختيار' })), h('td', {}, inp(op, 'mult', { label: 'المعامل' })), h('td', {}, inp(op, 'add', { label: 'الإضافة' })), h('td', {}, f.options.length > 1 ? rm(f.options, j, () => { drawOne(); drawCalc(); }, 'حذف الاختيار') : null)))),
        add('اختيار', () => { f.options.push({ label: 'اختيار جديد', mult: 1, add: 0 }); touch(); drawOne(); drawCalc(); }), h('small', { class: 'muted' }, f.ask ? ' العميل بيختار واحد، وأول اختيار هو الافتراضي.' : ' أول اختيار بيتطبّق على كل الأسعار.'));
      drawOne(); return one; }),
    add('عامل جديد', () => { cfg.factors.push({ id: '', name: 'عامل جديد', ask: false, options: [{ label: 'عادي', mult: 1, add: 0 }] }); touch(); drawFac(); })); };
  // المسافات المسجلة
  const rtBox = h('div', {}); const drawRt = () => rtBox.replaceChildren(cfg.routes.length ? tbl(['من', 'إلى', 'المسافة (كم)', ''], cfg.routes.map((r, i) => h('tr', {}, h('td', {}, inp(r, 'from', { text: true, label: 'من' })), h('td', {}, inp(r, 'to', { text: true, label: 'إلى' })), h('td', {}, inp(r, 'km', { label: 'كم' })), h('td', {}, rm(cfg.routes, i, drawRt, 'حذف المسار'))))) : h('p', { class: 'muted' }, 'لا توجد مسافات مسجلة. المسافة بتتحسب تقريبياً بين المدينتين.'),
    add('مسافة مسار', () => { cfg.routes.push({ from: '', to: '', km: '' }); touch(); drawRt(); }));
  const rsel = h('select', { disabled: !can }, d.round_steps.map(x => h('option', { value: x, selected: +cfg.round_to === x }, x === 0 ? 'بدون تقريب' : `لأقرب ${x} جنيه`))); rsel.addEventListener('change', () => { cfg.round_to = +rsel.value; touch(); });
  const note = h('textarea', { rows: 2, disabled: !can }, cfg.note || ''); note.addEventListener('input', () => { cfg.note = note.value; touch(); }); const err = h('div', { class: 'err' });
  const baseIn = inp(cfg, 'base_tons', { redraw: () => { drawW(); drawCalc(); } });
  const drawAll = () => { drawTiers(); drawW(); drawFuel(); drawFac(); drawRt(); drawViz(); drawCalc(); };
  const save = async () => { err.textContent = tr(''); try { await api('pricing', { method: 'PUT', body: cfg }); toast('تم حفظ التسعير'); dirty = false; route(); } catch (e) { err.textContent = tr(e.message); err.scrollIntoView({ block: 'center' }); } };
  const reset = async () => { if (!await askConfirm('ترجيع كل الشرائح والعوامل للقيم الأصلية؟ التغيير مش هيتثبت غير لما تضغط حفظ.', 'رجّع القيم الأصلية')) return; try { const c = (await api('pricing/reset', { method: 'POST', body: {} })).config; toast('رجعنا للقيم الأصلية. راجعها واضغط حفظ.'); await pagePricing(main, c); } catch (e) { fail(e); } };
  main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'التسعير'), h('span', { class: 'sp' }), S.meta.user.finance ? h('a', { class: 'btn gold', href: '#/pricing/analysis' }, 'تحليل الأسعار والأرباح') : null, can ? h('button', { class: 'btn ghost', onclick: reset }, 'القيم الأصلية') : null, can ? h('button', { class: 'btn', onclick: save }, 'حفظ التسعير') : null),
    h('p', { class: 'muted ed-lead' }, can ? 'سعر استرشادي بشرائح المسافة والوزن ونوع السيارة والسولار. أي رقم هنا بيتغيّر من غير مبرمج، والحاسبة على الموقع بتحسب بنفس الأرقام.' : 'سعر استرشادي بشرائح المسافة والوزن. تعديل الشرائح للإدارة.'),
    h('div', { class: 'ed-wrap' },
      h('div', { class: 'ed-side' }, h('section', { class: 'panel ed-p ed-calc' }, h('h4', {}, 'جرّب الحاسبة'), calcBox, saveNote), h('section', { class: 'panel ed-p' }, h('h4', {}, 'شكل الشرائح'), viz)),
      h('div', { class: 'ed-main' },
        panel('شرائح المسافة', 'كل شريحة ليها سعر للطن عن كل كيلومتر. أول 50 كم بسعر، واللي بعدها بسعر أقل، وهكذا.', tiersBox, h('div', { class: 'grid', style: 'margin-top:10px' }, fld('أقل مسافة محاسبة (كم)', inp(cfg, 'min_km'), 'الرحلة الأقصر بتتحاسب على المسافة دي'))),
        panel('الوزن', 'السعر الأساسي محسوب على الوزن الأساسي. كل طن فوقه بيزوّد السعر بنسبة شريحته.', h('div', { class: 'grid' }, fld('الوزن الأساسي (طن)', baseIn, 'الحمولة الأقل بتتحاسب كرحلة كاملة')), wBox),
        panel('السولار', 'لما سعر السولار يتغيّر، غيّر السعر الحالي هنا بس والأسعار كلها تتعدّل.', fuelBox),
        panel('عوامل أخرى', 'نوع السيارة، حالة الطريق، حالة السوق، نوع النقل، التأمين، أو أي عامل جديد. كل اختيار ليه معامل ضرب وإضافة ثابتة.', facBox),
        panel('السعر النهائي', null, h('div', { class: 'grid' }, fld('أقل سعر للرحلة (جنيه)', inp(cfg, 'min_price')), fld('التقريب', rsel), fld('نطاق السعر ± %', inp(cfg, 'spread', { pct: true }), 'صفر = رقم واحد. 5 = من −5% إلى +5%'), fld('معامل الطريق للمسافة التقريبية', inp(cfg, 'road_factor'), 'المسافة على الخريطة × المعامل'))),
        panel('مسافات مسجلة', 'المسافة الفعلية لمسار معيّن. بتتقدّم على المسافة التقريبية في الاتجاهين.', rtBox),
        panel('النشر', null, h('div', { class: 'chks' }, chk(cfg, 'public_on', 'إظهار الحاسبة على الموقع قبل الدخول'), chk(cfg, 'show_tariff', 'إظهار جدول الشرائح وطريقة الحساب للزوار')), fld('ملاحظة تظهر تحت السعر', note)),
        err, can ? h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: save }, 'حفظ التسعير')) : null)));
  drawAll(); if (dirty) saveNote.textContent = tr('القيم دي لسه ما اتحفظتش. الحاسبة بتحسب بيها دلوقتي عشان تجرّب.');
}
// الرابط الرئيسي (/) بيعرض الموقع دايماً، حتى لو الشخص مسجّل دخول: بيلاقي زرار "حسابي" يدخّله النظام لما يحب.
// روابط النظام نفسه (#/...) بتفتح النظام زي الأول.
async function siteAccount() { try { const r = await fetch('/api/meta', { headers: { 'X-Requested-With': 'app' }, credentials: 'same-origin' }); if (!r.ok) return null; const m = await r.json(); return m && m.user ? m : null; } catch { return null; } }
function openAccount() { if (!/^#\//.test(location.hash)) history.replaceState(null, '', location.pathname); boot().catch(() => showLogin()); }
(async () => { await L10N.ready;
  if (SITE && !/^#\//.test(location.hash)) { S.account = await siteAccount(); return siteHome(); }
  try { await boot(); } catch { if (!S.meta && !document.querySelector('.login, .site')) showEntry(); } })();
