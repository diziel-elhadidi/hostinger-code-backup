'use strict';
// عروض الأسعار للعملاء (قسم المبيعات): عرض فيه خطوط كثيرة (من ← إلى، نوع العربية، سعر النقلة) يخرج للعميل ملف بتصميم البراند (SNT حاليًا).
//   كل خط يقترح سعره من سجل أسعار السوق: أحدث سعر عُرض على عميل على نفس الخط ونفس العربية، ولو لا فمن حاسبة التسعير.
//   لما العرض يطلع (مرسل) كل سعر فيه بيتسجّل في سجل أسعار السوق، فيبقى هو أحدث سعر المرة الجاية. ولو العميل وافق بيتسجّل تاني كسعر نهائي (✓).
//   المسودة تُعدّل وتُمسح. العرض الذي خرج لا يُعدّل: يُعمل منه نسخة جديدة، أو يرجعه الأدمن مسودة.
//   GET  /api/sales-quotes                         القايمة
//   GET  /api/sales-quotes/meta                    الأماكن وأنواع العربيات والشروط الجاهزة والبراندات
//   GET  /api/sales-quotes/lookup?from=&to=&truck= أسعار الخط (الأحدث أولاً) + آخر تكلفة مورد للإدارة والحسابات + سعر الحاسبة
//   GET  /api/sales-quotes/<code>                  عرض واحد
//   POST /api/sales-quotes                         مسودة جديدة
//   POST /api/sales-quotes/<code>                  حفظ المسودة
//   POST /api/sales-quotes/<code>/issue|decide|copy|delete|link|reopen   (reopen: الأدمن يرجّع العرض الصادر مسودة؛ link: { client, lead } ربط العرض بعميل أو فرصة في أي وقت، من غير ما الأسعار تتغير)
//   GET  /api/sales-quotes?client=|lead=          عروض عميل أو فرصة (لصفحتهم في الـCRM)
//   POST /api/sales-quotes/<code>/convert          العرض المقبول ← طلب (RQ) لكل خط، والعرض يبقى «محوَّل للعمليات». لمن يعتمد الطلبات (الإدارة ومدير المبيعات)
//   POST /api/sales-quotes/<code>/archive { on }   أرشفة / استرجاع (الأدمن والمديرين). المؤرشف بيختفي من القايمة، ويتشاف بـ ?arch=1
//   POST /api/sales-quotes/places                  { name, kind: 'place'|'truck' } إضافة مكان أو نوع عربية للقايمة
const M = require('./meta'); const D = require('./db'); const PR = require('./pricing'); const PL = require('./pricelog'); const PLL = require('./pricelayer');
const curOf = (v) => v || M.BASE_CUR;   // الفاضي = جنيه

const ST = { draft: 'مسودة', sent: 'مرسل', won: 'مقبول', lost: 'مرفوض', conv: 'محوَّل للعمليات', review: 'مراجعة يدوية' };
const KIND = 'عرض سعر للعميل', KIND_OK = 'عرض سعر مقبول';
const WRITE = ['admin', 'executive', 'sales'];
const READ = [...WRITE];   // 2026-12-07 (إجابة محمد): المحاسب لا يرى عروض أسعار العملاء
const BRANDS = {
  SNT: { prefix: 'SNT-Q', label: 'SNT', name: 'الشبكة العنكبوتية للنقل البري', short: 'SNT', en: 'Spider Network Transport', phone: '010 0019 2313', slogan: 'بأمان .. نوصل لأبعد نقطة' },
  DZ: { prefix: 'DZ-Q', label: 'ديزل', name: 'ديزل', short: 'Diziel', en: 'Diziel Land Transport', phone: '', slogan: 'نقل بري ونقل ثقيل' },
};
// بيانات البراند وقت العرض: ديزل يأخذ الاسم والتليفون من إعدادات الشركة
const brandInfo = (k) => { const b = Object.assign({ key: BRANDS[k] ? k : 'SNT' }, BRANDS[k] || BRANDS.SNT); if (b.key === 'DZ') { const st = D.getSettings(); b.name = st.brand_name || 'ديزل'; b.phone = String(st.company_phone || '').replace(/^(\d{3})(\d{4})(\d{4})$/, '$1 $2 $3'); } return b; };
const TERMS = [
  'الأسعار الواردة بالجدول **بالجنيه المصري للنقلة الواحدة** من مكان التحميل إلى مكان التفريغ المذكور.',
  'العرض **ساري لمدة {validity}** من تاريخه، ويجوز مراجعة الأسعار بعد ذلك في حال تغيّر أسعار الوقود.',
  'الأسعار **لا تشمل مصروفات الطريق** و**لا تشمل ضريبة القيمة المضافة**.',
  'المحاسبة **آخر الشهر**، مع إمكانية طلب دفعات تحت الحساب على مدار الشهر.',
  'التحميل والتعتيق بمعرفة العميل وعلى مسؤوليته، ما لم يُتفق على غير ذلك كتابيًا.',
  'يتم الحجز قبل موعد التحميل بـ **24 ساعة** على الأقل لضمان توفر نوع السيارة المطلوب.',
  'ساعات الانتظار الإضافية أو المبيت (البيات) أو أي نقاط تحميل/تسليم إضافية تُحسب بالاتفاق.',
  'يتم تحديد نوع السيارة المناسبة حسب وزن وأبعاد الشحنة، والحمولات الخاصة تُسعَّر بعد المعاينة.',
  'المقطورة المبرّدة مجهزة بوحدة تبريد، ويحدد العميل درجة الحرارة المطلوبة قبل التحميل.',
  'طريقة وموعد السداد حسب الاتفاق المبرم بين الطرفين.',
];
const DEF_TERMS = [0, 1, 4, 5, 6, 9];
const LETTER = ' أن نتقدم لسيادتكم بعرض أسعارنا لخدمات نقل منتجاتكم، وفق جدول الأسعار المرفق. هدفنا أن نكون شريك النقل الذي تعتمدون عليه في كل رحلة: التزام بالموعد، وأمان للبضاعة، ووضوح في التعامل.';
// أنواع عربيات مستخدمة في عروض المبيعات زيادة على قايمة أنواع الشاحنات في الإعدادات
const EXTRA_TRUCKS = ['دبابة', 'جامبو 4 م', 'جامبو 6 م'];

const norm = (s) => String(s || '').trim().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, ' ');
const who = (u) => u.name || u.username;
const r2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;
const cleanTxt = (v, max) => String(v ?? '').trim().slice(0, max);
const isLead = (u) => u.role !== 'sales' || !!u.lead;
const today = () => require('./dzday').today();   // 2026-12-18: يوم القاهرة (dzday)

function init() {
  D.db.exec(`CREATE TABLE IF NOT EXISTS sales_quotes (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, no TEXT UNIQUE, brand TEXT NOT NULL, status TEXT NOT NULL, client TEXT, client_name TEXT NOT NULL, client_en TEXT, attn TEXT, date TEXT, validity INTEGER, cover1 TEXT, cover2 TEXT, lead_text TEXT, letter TEXT, terms TEXT, note TEXT, subtitle TEXT, lines TEXT NOT NULL, reason TEXT,
      created_at TEXT, created_by TEXT, created_name TEXT, updated_at TEXT, issued_at TEXT, issued_by TEXT, decided_at TEXT, decided_by TEXT);
    CREATE TABLE IF NOT EXISTS sales_places (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, name TEXT NOT NULL, created_at TEXT, created_by TEXT, UNIQUE(kind, name));`);
  if (!D.db.prepare('PRAGMA table_info(sales_quotes)').all().some(r => r.name === 'lead')) D.db.exec('ALTER TABLE sales_quotes ADD COLUMN lead TEXT');   // العرض لعميل محتمل (فرصة) قبل ما يبقى عميل
  if (!D.db.prepare('PRAGMA table_info(sales_quotes)').all().some(r => r.name === 'info')) D.db.exec('ALTER TABLE sales_quotes ADD COLUMN info TEXT');   // تفاصيل الشحنة والعطلة ووسيلة الإرسال (JSON)
  { const have = new Set(D.db.prepare('PRAGMA table_info(sales_quotes)').all().map(r => r.name));   // التحويل للعمليات والأرشفة: أعمدة جديدة بس
    for (const c of ['offers', 'converted_at', 'converted_by', 'archived_at', 'archived_by', 'contracts']) if (!have.has(c)) D.db.exec('ALTER TABLE sales_quotes ADD COLUMN ' + c + ' TEXT'); }   // contracts: العقود اللي اتفتحت من العرض (UJ-SLS-10)
  if (!D.db.prepare('PRAGMA table_info(price_log)').all().some(r => r.name === 'truck')) D.db.exec('ALTER TABLE price_log ADD COLUMN truck TEXT');   // نوع العربية (عروض المبيعات)
  if (!D.db.prepare("SELECT 1 FROM settings WHERE k='sales_quotes_seed_done'").get()) {
    D.tx(() => { for (const q of require('./salesquotes-seed')) seedOne(q); });
    D.db.prepare('INSERT OR REPLACE INTO settings(k,v) VALUES(?,?)').run('sales_quotes_seed_done', '1');
    try { D.bump(); } catch (e) { /* الكاش مايوقفش الكتابة */ }   // SETTINGS-RAW-WRITES-11 (١ يناير ٢٠٢٧): كتابة خام لازم تلغي كاش الإعدادات، وإلا القيمة تفضل مخفية عن كل الشاشات
  }
}
// العروض التي عُملت على جوجل درايف قبل النظام: تدخل كعروض خرجت، وأسعارها في سجل أسعار السوق بتاريخها
function seedOne(q) {
  if (D.db.prepare('SELECT 1 FROM sales_quotes WHERE no=?').get(q.no)) return;
  const p = findParty(q.client_name, q.client_en); const at = q.date + 'T09:00:00.000Z';
  const code = nextCode();
  D.db.prepare(`INSERT INTO sales_quotes(code,no,brand,status,client,client_name,client_en,attn,date,validity,cover1,cover2,lead_text,letter,terms,note,subtitle,lines,created_at,created_by,created_name,updated_at,issued_at,issued_by)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(code, q.no, 'SNT', ST.sent, p ? p.code : null, q.client_name, q.client_en || null, q.attn || null, q.date, q.validity || 15, q.cover1, q.cover2, q.lead_text, q.letter, JSON.stringify(q.terms), q.note || null, q.subtitle || null, JSON.stringify(q.lines), at, 'system', 'من جوجل درايف', at, at, 'من جوجل درايف');
  for (const l of q.lines) logLine(l, { party: p ? p.code : null, party_name: q.client_name, ref: q.no, at, by: 'من جوجل درايف', kind: KIND, final: 0 });
}
function findParty(...names) {
  const all = D.db.prepare("SELECT code, name FROM parties WHERE 1=1" + D.noTest('parties') + " AND type LIKE 'عميل%'").all();
  for (const n of names.filter(Boolean)) { const k = norm(n).replace(/^شركه /, ''); const hit = all.find(r => { const v = norm(r.name).replace(/^شركه /, ''); return v === k || (k.length > 4 && (v.includes(k) || k.includes(v))); }); if (hit) return hit; }
  return null;
}
const nextCode = () => { const r = D.db.prepare("SELECT code FROM sales_quotes WHERE code LIKE 'SQ%' ORDER BY id DESC LIMIT 1").get(); const n = r ? (+String(r.code).replace(/\D/g, '') || 0) + 1 : 1; return 'SQ' + String(n).padStart(4, '0'); };
// رقم العرض: البادئة-السنة-الشهرواليوم-تسلسل يومي من رقمين (01 لأول عرض في اليوم، وبيتصفّر كل يوم جديد). قرار المالك 3 ديسمبر 2026
// الأرقام القديمة لا تتغير: الرقم من غير لاحقة يُحسب 1، و«-2» يُحسب 2، فالجديد يكمل بعد أكبر رقم في نفس اليوم ونفس البادئة
function nextNo(brand, date) {
  const base = `${BRANDS[brand].prefix}-${date.slice(0, 4)}-${date.slice(5, 7)}${date.slice(8, 10)}`;
  let max = 0; for (const r of D.db.prepare("SELECT no FROM sales_quotes WHERE no = ? OR no LIKE ? || '-%'").all(base, base)) { const t = r.no.slice(base.length); const n = t === '' ? 1 : /^-[0-9]+$/.test(t) ? +t.slice(1) : 0; if (n > max) max = n; }
  for (let i = max + 1; ; i++) { const no = `${base}-${String(i).padStart(2, '0')}`; if (!D.db.prepare('SELECT 1 FROM sales_quotes WHERE no=?').get(no)) return no; }
}
function logLine(l, x) {
  D.db.prepare('INSERT INTO price_log(at,side,kind,party,party_name,offer,ref,from_place,to_place,cargo,tons,trucks,price,basis,per_truck,per_ton,via,by,final,truck,currency) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(x.at, PL.CLI, x.kind, x.party || null, x.party_name || null, null, x.ref, l.from, l.to, x.cargo || null, null, null, +l.price, x.basis || 'للنقلة', (x.basis === 'للبالتة' ? null : (x.basis === 'للطن' ? null : +l.price)), (x.basis === 'للبالتة' ? null : (x.basis === 'للطن' ? +l.price : null)), 'عرض سعر', x.by, x.final ? 1 : 0, l.truck || null, curOf(l.currency) === M.BASE_CUR ? null : l.currency);
}

// ---------- القوائم: الأماكن وأنواع العربيات ----------
function lists() {
  const extra = (k) => D.db.prepare('SELECT name FROM sales_places WHERE kind=? ORDER BY name').all(k).map(r => r.name);
  const uniq = (a) => { const seen = new Set(); return a.filter(x => { const k = norm(x); if (!x || seen.has(k)) return false; seen.add(k); return true; }); };
  const used = (col) => D.db.prepare(`SELECT DISTINCT ${col} v FROM price_log WHERE side=? AND kind IN (?,?) AND ${col} IS NOT NULL`).all(PL.CLI, KIND, KIND_OK).map(r => r.v);
  const places = uniq([...PR.PLACES.map(p => p[0]), ...extra('place'), ...used('from_place'), ...used('to_place')]).sort((a, b) => a.localeCompare(b, 'ar'));
  const trucks = uniq([...((D.getSettings().lists.pricing_truck_types && D.getSettings().lists.pricing_truck_types.length) ? D.getSettings().lists.pricing_truck_types : (D.getSettings().lists.truck_types || [])).filter(t => t !== 'أخرى'), ...EXTRA_TRUCKS, ...extra('truck'), ...used('truck')]);
  return { places, trucks };
}

// ---------- أسعار الخط ----------
function lookup(u, from, to, truck, currency, basis, client, dry, margin, size) {
  const nf = norm(from), nt = norm(to), nk = norm(truck), cur = curOf(currency), bs = BASES.includes(basis) ? basis : BASES[0];
  if (!nf || !nt) return { same: [], other: [], calc: null, supplier: null };
  const rows = D.db.prepare('SELECT * FROM price_log WHERE side=? ORDER BY at DESC, id DESC').all(PL.CLI).filter(r => norm(r.from_place) === nf && norm(r.to_place) === nt);
  const ok = new Set(rows.filter(r => r.kind === KIND_OK).map(r => [r.ref, norm(r.truck), r.price].join('|')));
  const SC = require('./scope'); const seeAll = isLead(u) || u.id == null;
  const out = rows.filter(r => r.kind !== KIND_OK).map(r => ({ at: r.at, basis: r.basis === 'للطن' ? 'للطن' : (r.basis === 'للبالتة' ? 'للبالتة' : 'للنقلة'), price: r.basis === 'للطن' && bs === 'للطن' ? r.price : r.per_truck != null ? r.per_truck : r.price, truck: r.truck || null, ref: r.ref || r.offer || null, kind: r.kind, final: !!r.final || ok.has([r.ref, norm(r.truck), r.price].join('|')),
    party_name: !r.party || seeAll || SC.seeCode('parties', r.party, u) ? (r.party_name || r.party || '') : 'عميل آخر', currency: r.currency || M.BASE_CUR }));
  //   المقترح: نفس المركبة ونفس العملة. والباقي (مركبات أخرى أو عملات أخرى) يظهر في كل الأسعار
  const hit = (r) => nk && norm(r.truck) === nk && r.currency === cur && r.basis === bs;   // نفس العربية والعملة وطريقة الحساب (للنقلة / للطن)
  const same = out.filter(hit), other = out.filter(r => !hit(r));
  let supplier = null;
  if (M.FINANCE.includes(u.role)) { const s = D.db.prepare('SELECT * FROM price_log WHERE side=? ORDER BY at DESC, id DESC').all(PL.SUP).find(r => norm(r.from_place) === nf && norm(r.to_place) === nt && r.per_truck != null); if (s && curOf(s.currency) === cur) supplier = { price: s.per_truck, at: s.at, party_name: s.party_name || s.party || '', currency: s.currency || M.BASE_CUR }; }
  let calc = null;
  if (cur === M.BASE_CUR && bs === 'للنقلة') try { const cfg = PR.get(); if (cfg.enabled !== false) { const q = PR.quote(cfg, { from, to, tons: cfg.base_tons }, (m) => new Error(m)); if (q && q.price > 0) calc = { price: q.price, km: q.km }; } } catch {}
  let floor = null;   // قاع قائمة الأسعار للخط ده (لو موجود)
  try { const Q = PLL.quotePrice({ to_place: to, origin: from, price: null, client_id: client || null, currency: cur, dry: dry === '1' || dry === 'true', intl_margin_usd: +margin > 0 ? +margin : null, size: size || null, basis: bs });
    if (!Q.skipped && Q.matched && !Q.ambiguous) floor = { list: Q.list, type: Q.type, unit: Q.unit, currency: Q.currency, origin: Q.origin, client_type: Q.client_type || null, floor_price: Q.floor_price, quoted_price: Q.quoted_price, code: Q.code || 'OK', official: Q.official != null ? Q.official : null, dry: Q.dry === true, truck_deduction: Q.truck_deduction || 0, margin_usd: Q.margin_usd != null ? Q.margin_usd : null, margin_local: Q.margin_local != null ? Q.margin_local : null, reason: Q.reason || null, sizes: Q.sizes || null };
    else if (!Q.skipped && Q.matched) floor = { list: Q.list || null, code: Q.code, lists: Q.lists || null, origins: Q.origins || null, sizes: Q.sizes || null, reason: Q.reason || null };
  } catch (e) { require('./moneyfail').throwMoney('salesquotes.js:125', e, { from: from, to: to }); }   // كان floor = null: العرض يطلع تحت قاع القايمة
  return { same, other, calc, supplier, floor };
}

// ---------- القراءة والصلاحيات ----------
const parse = (r) => { if (!r) return r; const o = Object.assign({}, r); for (const k of ['lines', 'terms']) { try { o[k] = JSON.parse(r[k] || '[]') || []; } catch { o[k] = []; } } try { o.info = JSON.parse(r.info || '{}') || {}; } catch { o.info = {}; } return o; };
const BASES = ['للنقلة', 'للطن', 'للبالتة'];
const offersOf = (r) => { try { return JSON.parse(r.offers || '[]') || []; } catch { return []; } };
const contractsOf = (r) => { try { return JSON.parse(r.contracts || '[]') || []; } catch { return []; } };
const basisOf = (q) => BASES.includes(q && q.info && q.info.basis) ? q.info.basis : BASES[0];
function canSee(u, r) {
  if (isLead(u)) return true; if (r.created_by === u.username) return true; const SC = require('./scope');
  return (!!r.client && SC.seeCode('parties', r.client, u)) || (!!r.lead && SC.seeCode('leads', r.lead, u));
}
const canArchive = (u) => M.MANAGERS.includes(u.role);   // زي أرشيف باقي السجلات: الأدمن والمديرين
const canEdit = (u, r) => WRITE.includes(u.role) && (isLead(u) || r.created_by === u.username);
function summary(r) {
  const q = parse(r); const ls = q.lines; const prices = ls.map(l => +l.price).filter(x => x > 0);
  return { code: q.code, no: q.no, brand: q.brand, status: q.status, client: q.client, lead: q.lead || null, client_name: q.client_name, date: q.date, lines: ls.length, routes: [...new Set(ls.map(l => l.from + ' ← ' + l.to))].slice(0, 3), min: prices.length ? Math.min(...prices) : null, max: prices.length ? Math.max(...prices) : null, created_name: q.created_name, updated_at: q.updated_at, issued_at: q.issued_at, offers: offersOf(r), archived: !!r.archived_at };
}

// ---------- الحفظ ----------
function clean(b, bad) {
  const brand = BRANDS[b.brand] ? b.brand : 'SNT';
  const client_name = cleanTxt(b.client_name, 120); if (!client_name) throw bad('اسم العميل مطلوب');
  let client = cleanTxt(b.client, 40) || null; if (client && !D.getRow('parties', client)) client = null;
  let lead = cleanTxt(b.lead, 40) || null; if (lead && !D.getRow('leads', lead)) lead = null;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(b.date || '')) ? b.date : today();
  const validity = Math.round(+b.validity); if (!(validity >= 1 && validity <= 180)) throw bad('صلاحية العرض من 1 إلى 180 يوماً');
  const L = Array.isArray(b.lines) ? b.lines : []; if (L.length > 200) throw bad('الحد الأقصى 200 خط في العرض الواحد');
  const lines = L.map((l, i) => {
    const from = cleanTxt(l.from, 80), to = cleanTxt(l.to, 80), truck = cleanTxt(l.truck, 60) || null, size = cleanTxt(l.size, 40) || null, note = cleanTxt(l.note, 160) || null; const price = l.price === '' || l.price == null ? null : +l.price;
    if (price != null && !(Number.isFinite(price) && price > 0 && price < 1e8)) throw bad(`الخط ${i + 1}: السعر يجب أن يكون رقماً أكبر من صفر`);
    const curs = D.getSettings().lists.currencies || [M.BASE_CUR]; const currency = l.currency && l.currency !== M.BASE_CUR ? String(l.currency) : null; if (currency && !curs.includes(currency)) throw bad(`الخط ${i + 1}: العملة غير موجودة في قائمة العملات`);
    const dry = l.dry === true || l.dry === '1' || l.dry === 1;
    const im = Number.isFinite(+l.intl_margin_usd) && +l.intl_margin_usd > 0 ? +l.intl_margin_usd : null;
    return { from, to, truck, size, currency, price: price == null ? null : r2(price), note, dry, intl_margin_usd: im, sug: Number.isFinite(+l.sug) && +l.sug > 0 ? +l.sug : null, src: ['log', 'calc', 'manual'].includes(l.src) ? l.src : null };
  });
  const terms = (Array.isArray(b.terms) ? b.terms : []).map(t => cleanTxt(t, 400)).filter(Boolean).slice(0, 20);
  //   تفاصيل الشحنة والعطلة (اختيارية): نفس ما كان في نموذج الطلب القديم
  const I = b.info && typeof b.info === 'object' ? b.info : {}; const numIn = (v, l, min, max) => { if (v === '' || v == null) return null; const n = +v; if (!Number.isFinite(n) || n < min || n > max) throw bad(`${l}: أدخل رقماً من ${min} إلى ${max}`); return n; };
  const chans = M.FIXED.contact_types || []; const channel = cleanTxt(I.channel, 40) || null; if (channel && !chans.includes(channel)) throw bad('وسيلة الإرسال غير موجودة في القائمة');
  const info = { cargo: cleanTxt(I.cargo, 80) || null, tons: cleanTxt(I.tons, 20) || null, basis: BASES.includes(I.basis) ? I.basis : BASES[0],
    det_load: numIn(I.det_load, 'أيام السماح في التحميل', 0, 30), det_unload: numIn(I.det_unload, 'أيام السماح في التعتيق', 0, 30), det_rate: numIn(I.det_rate, 'سعر يوم العطلة', 0, 1e7), channel, notes: cleanTxt(I.notes, 1000) || null,
    dem_exception: cleanTxt(I.dem_exception, 300) || null, dem_amount: numIn(I.dem_amount, 'مبلغ استثناء العطلة', 0, 1e7) };   // 2026-12-07 (قواعد محمد): استثناء العطلة المكتوب على العرض
  // 2026-12-07 (قواعد محمد): بند العطلة يُوضع أول شروط العرض — الافتراضي من جدول التسعير، ولو فيه استثناء على العرض يطغى عليه
  try { const PRc = require('./pricing'); const base = PRc.get();
    const line = info.dem_amount != null ? PRc.demurrageTerms(base, { exception_text: info.dem_exception || '', exception_amount: info.dem_amount }) : PRc.demurrageDefaultsText(base);
    for (let i = terms.length - 1; i >= 0; i--) if (/^العطلة/.test(terms[i])) terms.splice(i, 1);
    if (line) { terms.unshift(line); if (terms.length > 20) terms.length = 20; }
  } catch (e) { /* لو جدول التسعير مش متاح، العرض يطلع زي ما هو */ }
  return { brand, client, lead, info: JSON.stringify(info), client_name, client_en: cleanTxt(b.client_en, 120) || null, attn: cleanTxt(b.attn, 160) || null, date, validity, cover1: cleanTxt(b.cover1, 40) || 'خدمات النقل', cover2: cleanTxt(b.cover2, 40) || 'الثقيل لمنتجاتكم', lead_text: cleanTxt(b.lead_text, 300) || null, letter: cleanTxt(b.letter, 1200) || LETTER, terms: JSON.stringify(terms), note: cleanTxt(b.note, 300) || null, subtitle: cleanTxt(b.subtitle, 160) || null, lines: JSON.stringify(lines) };
}
// ---------- بوابة القاع (قوائم الأسعار) ----------
// resolve → quotePrice → assertPriceAllowed على كل خط قبل ما العرض يطلع للعميل.
// أي سعر تحت القاع = مرفوض. لو لا قائمة تغطي الخط، أو العملة/طريقة الحساب مختلفة، يخرج الخط بتحذير مسجّل.
const UNIT_BASIS = { trip: 'للنقلة', ton: 'للطن', pallet: 'للبالتة' };
function gateCheck(q) {
  const bs = basisOf(q);
  const lines = [], warnings = [], blocks = [];
  const L3 = PLL.layer();
  const adminOn = L3.enabled === true && L3.final_price !== false;   // النسب بتتحقق لما طبقة البيع شغالة بس
  const adminAll = L3.admin_applies_to !== 'direct';
  let ct3 = null; try { ct3 = PLL.clientTypeOf(q); } catch (e) { ct3 = null; }
  q.lines.forEach((l, i) => {
    const n = i + 1, cur = curOf(l.currency);
    // قاعدة الـ٣٪: السعر النهائي لازم يغطي تكلفة المورد + المصاريف الإدارية
    try {
      if (adminOn && (adminAll || (ct3 && ct3.type === 'عميل مباشر'))) {
        const C = PLL.supplierCost({ to_place: l.to, origin: l.from, truck: l.truck, basis: bs });
        const A = PLL.assertNetAllowed(l.price, C ? C.cost : null);
        if (A.code === 'BELOW_ADMIN') blocks.push({ line: n, code: 'BELOW_ADMIN', price: l.price, cost: C.cost, min_price: A.min_price, gap: A.gap, admin_pct: A.admin_pct, message: A.message });
        else if (!A.ok) warnings.push({ line: n, code: A.code, reason: A.message });
      }
    } catch (e) { warnings.push({ line: n, code: 'NET_ERROR', reason: String((e && e.message) || e) }); }
    let Q;
    try { Q = PLL.quotePrice({ to_place: l.to, origin: l.from, price: l.price, client_id: q.client, currency: cur, dry: l.dry, intl_margin_usd: l.intl_margin_usd, size: l.size || null, basis: bs }); }
    catch (e) { warnings.push({ line: n, code: 'GATE_ERROR', reason: String((e && e.message) || e) }); return; }
    // سياسة السعر (بنود UJ-RT-4 · UJ-RT-5 · UJ-RT-8 — pricepolicy.js):
    //   الحد الأدنى للخط بيمنع البيع تحته مهما كان المرجع.
    //   والبيع تحت المرجع (قايمة أو سعر خاص للعميل) محتاج موافقة مسجّلة على نفس السطر ونفس السعر.
    //   الموافقة مربوطة برقم العرض، فلو العرض لسه من غير رقم (إنشاء طلب مباشر) يبقى تنبيه والبوابة القديمة هي اللي بتمنع.
    try {
      const PP = require('./pricepolicy');
      const qc = q && q.code ? String(q.code) : null;
      const G = PP.gate({ quote: qc, line: n, price: l.price, from: l.from, to: l.to, truck: l.truck, currency: cur, client: q.client, reference: (Q && Q.quoted_price != null ? Q.quoted_price : null), floor: (Q && Q.floor_price != null ? Q.floor_price : null) });
      if (G.code === 'BELOW_MIN') blocks.push({ line: n, code: 'BELOW_MIN', list: Q.list || null, price: l.price, min_price: G.min_price, unit: G.unit || null, message: G.message });
      else if (G.code === 'BELOW_REF') {
        if (qc) blocks.push({ line: n, code: 'BELOW_REF', list: Q.list || null, price: l.price, reference: G.reference, special: !!G.special, discount: G.discount, discount_pct: G.discount_pct, message: G.message });
        else warnings.push({ line: n, code: 'BELOW_REF_NO_QUOTE', reference: G.reference, special: !!G.special, reason: G.message });
      } else if (G.code === 'BELOW_REF_APPROVED' || G.code === 'AT_SPECIAL') {
        warnings.push({ line: n, code: G.code, reference: G.reference || null, special: !!G.special, approved_by: G.approved_by || null });
      }
    } catch (e) { warnings.push({ line: n, code: 'PRICE_POLICY_ERROR', reason: String((e && e.message) || e) }); }
    if (Q.skipped) { warnings.push({ line: n, code: 'GATE_OFF', reason: 'طبقة البيع مقفولة' }); return; }
    if (!Q.matched) { warnings.push({ line: n, code: 'NO_FLOOR', reason: 'لا قائمة أسعار تغطي هذا الخط — لا قاع للمقارنة' }); return; }
    if (Q.code === 'BASIS_MISMATCH') {   // قاعدة الوحدة: القايمة بوحدة والسطر بوحدة تانية — ممنوع أي مقارنة أو رقم
      blocks.push({ line: n, code: 'BASIS_MISMATCH', list: Q.list, unit: Q.unit, list_basis: Q.list_basis || null, basis: Q.basis || bs, price: l.price,
        message: Q.reason || ('القايمة ' + Q.list + ' ' + (Q.list_basis || '') + ' والسطر ' + bs + ' — لا مقارنة بين وحدتين مختلفتين') }); return;
    }
    if (Q.code === 'NEEDS_LIST' || Q.code === 'NEEDS_ORIGIN' || Q.code === 'NO_TYPE') {
      warnings.push({ line: n, code: Q.code, reason: Q.reason || '', lists: Q.lists || null, origins: Q.origins || null }); return;
    }
    //     قرار Main 2026-12-10: عرض بدون مقاس = مرفوض (بلوك) لا تحذير — حتى لا يُسعَّر 12م بسعر 2م
    if (Q.code === 'NEEDS_SIZE' || Q.code === 'SIZE_UNKNOWN') {
      blocks.push({ line: n, code: Q.code, list: Q.list || null, sizes: Q.sizes || null, price: l.price,
        message: Q.reason || 'حدّد المقاس الأول' }); return;
    }
    const want = UNIT_BASIS[Q.unit] || null;
    if (want && want !== bs) { blocks.push({ line: n, code: 'BASIS_MISMATCH', list: Q.list, unit: Q.unit, basis: bs, price: l.price, message: 'القائمة ' + Q.list + ' ' + want + ' والعرض ' + bs + ' — اختار قائمة/وحدة مطابقة، أو ابعت العرض لمراجعة يدوية' }); return; }
    if (cur !== curOf(Q.currency)) { warnings.push({ line: n, code: 'CURRENCY_MISMATCH', list: Q.list, currency: curOf(Q.currency), reason: 'القائمة ' + Q.list + ' بـ' + curOf(Q.currency) + ' والخط بـ' + cur + ' — لا مقارنة' }); return; }
    const A = PLL.assertPriceAllowed(l.price, Q);
    // بند 492 (١٨ ديسمبر ٢٠٢٦): سقف الخصم — الخصم بيتقاس عن سعر القايمة (quoted_price)، والسقف إعداد من الشاشة.
    // مفيش رقم مدفون في الكود: pct وegp بصفر = السقف مش مفعّل لحد ما محمد يحدد الرقم.
    try {
      const cap = (D.getSettings() || {}).discount_cap || {};
      const capPct = +cap.pct || 0, capEgp = +cap.egp || 0;
      if (cap.on !== false && (capPct > 0 || capEgp > 0) && Q.quoted_price != null && +Q.quoted_price > 0 && +l.price < +Q.quoted_price) {
        const disc = r2(+Q.quoted_price - +l.price), pct = disc / +Q.quoted_price;
        const over = (capPct > 0 && pct > capPct + 1e-9) || (capEgp > 0 && disc > capEgp + 0.005);
        if (over) {
          const info = { line: n, code: 'DISCOUNT_CAP', list: Q.list || null, quoted_price: r2(Q.quoted_price), price: r2(l.price), discount: disc,
            discount_pct: +(pct * 100).toFixed(2), cap_pct: capPct, cap_egp: capEgp,
            message: `الخصم ${+(pct * 100).toFixed(2)}% (${disc} جنيه) أكبر من سقف الخصم${capPct > 0 ? ` ${+(capPct * 100).toFixed(2)}%` : ''}${capEgp > 0 ? ` / ${capEgp} جنيه` : ''}` };
          if (String(cap.mode) === 'warn') warnings.push(info); else blocks.push(info);
        }
      }
    } catch (e) { warnings.push({ line: n, code: 'DISCOUNT_CAP_ERROR', reason: String((e && e.message) || e) }); }
    if (!A.ok) {
      blocks.push({ line: n, code: A.code, list: Q.list, type: Q.type, price: l.price, floor_price: Q.floor_price, quoted_price: Q.quoted_price,
        message: A.message || ('السعر ' + l.price + ' أقل من القاع ' + Q.floor_price) });
      return;
    }
    lines.push({ line: n, list: Q.list, type: Q.type, unit: Q.unit, min: Q.min != null ? Q.min : null, floor_price: Q.floor_price,
      quoted_price: Q.quoted_price, price: l.price, code: A.code, discount: A.discount || 0, client_type: Q.client_type || null,
      currency: Q.currency || cur, official: Q.official != null ? Q.official : null, dry: Q.dry === true, truck_deduction: Q.truck_deduction || 0,
      margin_usd: Q.margin_usd != null ? Q.margin_usd : null, margin_local: Q.margin_local != null ? Q.margin_local : null });
  });
  return { lines, warnings, blocks };
}

// بوابة الإصدار: أي بلوك = ممنوع الإصدار. allow_basis: الأدمن بس، لعرض اتطلب له مراجعة يدوية.
function priceGate(q, bad, opts) {
  const g = gateCheck(q);
  const soft = (opts && opts.allow_basis) ? g.blocks.filter(x => x.code === 'BASIS_MISMATCH') : [];
  const hard = g.blocks.filter(x => soft.indexOf(x) < 0);
  if (hard.length) {
    const t = hard.slice(0, 5).map(x => 'الخط ' + x.line + ': ' + x.message).join(' · ');
    throw bad('العرض ما اطلعش. ' + t + (hard.length > 5 ? ' (و' + (hard.length - 5) + ' خط كمان)' : ''));
  }
  return { ok: true, checked: g.lines.length, lines: g.lines, warnings: g.warnings.concat(soft.map(x => ({ line: x.line, code: 'BASIS_MISMATCH_OVERRIDE', list: x.list, unit: x.unit, basis: x.basis, overridden: true }))), override: soft.length ? soft : null };
}

function readyToIssue(q, bad) {
  if (!q.lines.length) throw bad('أضف خطاً واحداً على الأقل');
  q.lines.forEach((l, i) => { if (!l.from || !l.to) throw bad(`الخط ${i + 1}: حدد مكان التحميل ومكان التفريغ`); if (!(l.price > 0)) throw bad(`الخط ${i + 1}: أدخل السعر`); });
  const seen = new Set(); q.lines.forEach((l, i) => { const k = [norm(l.from), norm(l.to), norm(l.truck), curOf(l.currency)].join('|'); if (seen.has(k)) throw bad(`الخط ${i + 1} مكرر (نفس الخط ونوع السيارة والعملة)`); seen.add(k); });
}

async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, bad, forbid, nf } = ctx; if (p[0] !== 'sales-quotes') return false;
  if (!READ.includes(u.role)) throw forbid('عروض الأسعار متاحة للمبيعات والإدارة والحسابات فقط');
  const W = () => { if (!WRITE.includes(u.role)) throw forbid('إعداد عروض الأسعار وتعديلها للمبيعات والإدارة فقط'); };
  const one = (code) => { const r = D.db.prepare('SELECT * FROM sales_quotes WHERE code=?').get(code); if (!r || !canSee(u, r)) throw nf('العرض غير موجود'); return r; };
  if (method === 'GET') {
    if (!p[1]) { const fc = url.searchParams.get('client'), fl = url.searchParams.get('lead'), arch = url.searchParams.get('arch') === '1';
      const all = D.db.prepare('SELECT * FROM sales_quotes ORDER BY id DESC').all().filter(r => (!fc || r.client === fc) && (!fl || r.lead === fl) && canSee(u, r));
      return send(res, 200, { rows: all.filter(r => !!r.archived_at === arch).map(summary), archived: all.filter(r => r.archived_at).length, can_write: WRITE.includes(u.role), can_archive: canArchive(u) }), true; }
    if (p[1] === 'meta') return send(res, 200, Object.assign(lists(), { currencies: D.getSettings().lists.currencies || [M.BASE_CUR], base_cur: M.BASE_CUR, channels: M.FIXED.contact_types || [], bases: BASES, terms: TERMS, def_terms: DEF_TERMS, letter: LETTER, brands: Object.fromEntries(Object.keys(BRANDS).map(k => [k, brandInfo(k)])), statuses: ST, sees_cost: M.FINANCE.includes(u.role), can_write: WRITE.includes(u.role) })), true;
    if (p[1] === 'lookup') { const q = url.searchParams; return send(res, 200, lookup(u, q.get('from'), q.get('to'), q.get('truck'), q.get('currency'), q.get('basis'), q.get('client'), q.get('dry'), q.get('margin'), q.get('size'))), true; }
    const r = parse(one(p[1])); r.can_edit = canEdit(u, r); r.can_reopen = u.role === 'admin' && r.status !== ST.draft && r.status !== ST.conv; r.can_convert = r.status === ST.won && canConvert(u); r.can_contract = r.status === ST.won && canMakeContract(u) && !contractsOf(r).length; r.contracts = contractsOf(r); r.can_archive = canArchive(u) && r.status !== ST.draft; r.offers = offersOf(r); r.archived = !!r.archived_at; r.brand_info = brandInfo(r.brand); return send(res, 200, r), true;
  }
  if (method !== 'POST') throw nf();
  W(); const b = await readBody(req).catch(() => ({})) || {};
  if (p[1] === 'places') {
    const kind = b.kind === 'truck' ? 'truck' : 'place'; const name = cleanTxt(b.name, kind === 'truck' ? 60 : 80); if (!name) throw bad('الاسم مطلوب');
    const cur = lists()[kind === 'truck' ? 'trucks' : 'places']; const hit = cur.find(x => norm(x) === norm(name)); if (hit) return send(res, 200, { name: hit, existed: true }), true;
    D.db.prepare('INSERT OR IGNORE INTO sales_places(kind,name,created_at,created_by) VALUES(?,?,?,?)').run(kind, name, D.now(), u.username); D.audit(u.username, 'add', 'sales_places', name, { kind }); D.bump();
    return send(res, 200, { name }), true;
  }
  if (!p[1]) {
    const x = clean(b, bad); const code = nextCode(); const now = D.now();
    D.db.prepare(`INSERT INTO sales_quotes(code,brand,status,client,client_name,client_en,attn,date,validity,cover1,cover2,lead_text,letter,terms,note,subtitle,lines,created_at,created_by,created_name,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(code, x.brand, ST.draft, x.client, x.client_name, x.client_en, x.attn, x.date, x.validity, x.cover1, x.cover2, x.lead_text, x.letter, x.terms, x.note, x.subtitle, x.lines, now, u.username, who(u), now);
    D.db.prepare('UPDATE sales_quotes SET lead=?, info=? WHERE code=?').run(x.lead, x.info, code);
    D.audit(u.username, 'create', 'sales_quotes', code, {}); D.bump(); return send(res, 200, { code }), true;
  }
  const r = one(p[1]); const act = p[2] || '';
  if (act === 'archive') {   // الأرشفة: العرض بيختفي من القايمة ويرجع بالاسترجاع. حالته ما بتتغيرش
    if (!canArchive(u)) throw forbid('الأرشفة لمدير النظام والمديرين بس');
    if (r.status === ST.draft) throw bad('المسودة تُمسح، لا تُؤرشف');
    const on = b.on !== false; if (on === !!r.archived_at) return send(res, 200, { ok: true }), true;
    D.db.prepare('UPDATE sales_quotes SET archived_at=?, archived_by=?, updated_at=? WHERE code=?').run(on ? D.now() : null, on ? who(u) : null, D.now(), r.code);
    D.audit(u.username, on ? 'archive' : 'unarchive', 'sales_quotes', r.code, { no: r.no }); D.bump(); return send(res, 200, { ok: true }), true;
  }
  if (act === 'convert') return convert(ctx, u, r, b), true;
  if (act === 'contract') return toContracts(ctx, u, r, b), true;
  if (r.archived_at) throw bad('العرض مؤرشف. استرجعه الأول.');
  if (!canEdit(u, r)) throw forbid('هذا العرض خاص بزميل آخر. يمكن لمدير المبيعات تعديله، أو أنشئ نسخة منه.');
  if (act === 'review') {   // مراجعة يدوية: خطوط ليها قائمة بوحدة مختلفة — تتحوّل لمحمد
    if (r.status !== ST.draft) throw bad('طلب المراجعة بيتعمل على مسودة');
    const q = parse(r); readyToIssue(q, bad);
    const g = gateCheck(q);
    const mis = g.blocks.filter(x => x.code === 'BASIS_MISMATCH');
    if (!mis.length) throw bad('لا خط يحتاج مراجعة — كل الخطوط لها قائمة بنفس الوحدة. جرّب الإصدار.');
    const reason = cleanTxt(b.reason, 400) || null;
    const info = q.info || {};
    info.review = { at: D.now(), by: who(u), reason, lines: mis.map(x => ({ line: x.line, list: x.list, unit: x.unit, basis: x.basis, price: x.price })) };
    D.tx(() => {
      D.db.prepare('UPDATE sales_quotes SET status=?, info=?, updated_at=? WHERE code=?').run(ST.review, JSON.stringify(info), D.now(), r.code);
      D.audit(u.username, 'review_request', 'sales_quotes', r.code, { lines: mis.length, reason: reason || undefined });
    });
    try { const NT = require('./notify'); NT.safe(() => NT.notify(NT.staff([...M.MANAGERS]), { title: 'عرض سعر محتاج مراجعة يدوية', body: (q.client_name || '') + ': ' + mis.length + ' خط لا قائمة له بنفس الوحدة.' + (reason ? ' ' + reason : ''), url: '/staff/#/squotes/' + encodeURIComponent(r.code), tag: 'sqrev-' + r.code , type: 'offers'}), { module: 'salesquotes', ref: 'sqrev-' + r.code }); } catch (e) { require('./notifyfail').record({ module: 'salesquotes', ref: 'sqrev-' + r.code }, e); }
    D.bump(); return send(res, 200, { ok: true, status: ST.review, lines: mis.length }), true;
  }
  if (act === '') {
    if (![ST.draft, ST.review].includes(r.status)) throw bad('لا يمكن تعديل عرض صادر. أنشئ نسخة جديدة منه.');
    const x = clean(b, bad);
    const keepRev = (parse(r).info || {}).review; if (keepRev) { try { const o = JSON.parse(x.info); o.review = keepRev; x.info = JSON.stringify(o); } catch (e) {} } D.db.prepare('UPDATE sales_quotes SET brand=?,client=?,client_name=?,client_en=?,attn=?,date=?,validity=?,cover1=?,cover2=?,lead_text=?,letter=?,terms=?,note=?,subtitle=?,lines=?,updated_at=? WHERE code=?')
      .run(x.brand, x.client, x.client_name, x.client_en, x.attn, x.date, x.validity, x.cover1, x.cover2, x.lead_text, x.letter, x.terms, x.note, x.subtitle, x.lines, D.now(), r.code);
    D.db.prepare('UPDATE sales_quotes SET lead=?, info=? WHERE code=?').run(x.lead, x.info, r.code);
    D.bump(); return send(res, 200, { ok: true }), true;
  }
  if (act === 'issue') {
    if (![ST.draft, ST.review].includes(r.status)) throw bad('تم إصدار هذا العرض من قبل');
    const inReview = r.status === ST.review;
    if (inReview && u.role !== 'admin') throw forbid('العرض في مراجعة يدوية — الإصدار لمدير النظام بعد المراجعة');
    const q = parse(r); readyToIssue(q, bad);
    // بند 543 (قرار محمد ١٨ ديسمبر ٢٠٢٦): كل عرض بيتقرّب لأقرب ٥٠٠ جنيه عند الإصدار — والفرق بيتسجل في التدقيق.
    const _rstep = (() => { try { const v = D.getSettings().round_quotes_to; return v == null ? 500 : +v; } catch (e) { return 500; } })();
    const _rchg = []; for (const l of q.lines) { const _nv = require('./pricing').roundMoney(l.price, _rstep); if (+_nv !== +l.price) { _rchg.push({ from: l.from, to: l.to, before: +l.price, after: +_nv }); l.price = _nv; } }
    if (_rchg.length) D.db.prepare('UPDATE sales_quotes SET lines=? WHERE code=?').run(JSON.stringify(q.lines), r.code);
    const gate = priceGate(q, bad, { allow_basis: inReview }); const now = D.now(); const no = r.no && r.no.startsWith(BRANDS[q.brand].prefix + '-') ? r.no : nextNo(q.brand, q.date);   // العرض اللي الأدمن رجّعه مسودة بيطلع بنفس رقمه
    D.tx(() => {
      D.db.prepare('UPDATE sales_quotes SET status=?, no=?, issued_at=?, issued_by=?, updated_at=? WHERE code=?').run(ST.sent, no, now, who(u), now, r.code);
      for (const l of q.lines) logLine(l, { party: q.client, party_name: q.client_name, ref: no, at: now, by: who(u), kind: KIND, final: 0, basis: basisOf(q), cargo: q.info.cargo });
      //       الفرصة التي لا تزال في أول مراحلها تنتقل إلى (تم إرسال العرض)، مثل نموذج الطلب القديم
      const ld = q.lead && D.getRow('leads', q.lead); const stages = D.getSettings().lists.lead_stages || M.FIXED.lead_stages || []; const sent = 'تم إرسال العرض';
      if (ld && stages.includes(sent) && stages.indexOf(ld.stage) > -1 && stages.indexOf(ld.stage) < stages.indexOf(sent)) D.update('leads', ld.code, { stage: sent }, u.username);
    });
    D.audit(u.username, 'issue', 'sales_quotes', r.code, { no, lines: q.lines.length, round_543: _rchg.length ? _rchg : undefined, gate_warnings: gate.warnings.length ? gate.warnings : undefined, review_override: gate.override ? gate.override : undefined, review: inReview ? ((q.info || {}).review || true) : undefined });     // UJ-NOTIF-08: العميل بيتبلغ إن عرض السعر طلع — والعميل هو client العرض/الطلب، مش أي حد تاني.
    //   لو مفيش عميل محدد: مفيش إشعار خالص، وبنسجل إنه اتخطى (السكوت أأمن من إشعار لطرف غلط).
    try {
      const NT = require('./notify');
      const cli = String(r.client || q.client || '').trim();
      const ids = cli ? NT.party(cli) : [];
      if (!cli || !ids.length) { try { D.audit(u.username, 'notify_skipped_no_client', 'sales_quotes', r.code, { no, client: cli || null, reason: cli ? 'no_portal_user' : 'no_client' }); } catch (e) { } }
      else NT.safe(() => NT.notify(ids, { title: 'وصل عرض سعرك', title_en: 'Your quote is ready', body: 'عرض السعر ' + no + ' جاهز. افتحه من حسابك للتفاصيل.', body_en: 'Quote ' + no + ' is ready. Open it from your account.', url: '/client/#/quotes/' + encodeURIComponent(String(no || r.code)), type: 'offers', kind: 'quote_sent', ref_type: 'sales_quotes', ref_code: r.code }));
    } catch (e) { }
    D.bump(); return send(res, 200, { ok: true, no, price_gate: gate }), true;
  }
  if (act === 'decide') {
    if (r.status === ST.conv) throw bad('العرض اتحوّل للعمليات. أي تغيير بيبقى على الطلبات نفسها.');
    if (![ST.sent, ST.won, ST.lost].includes(r.status)) throw bad('يجب إصدار العرض أولاً');
    const to = b.status === ST.won ? ST.won : b.status === ST.lost ? ST.lost : b.status === ST.sent ? ST.sent : null; if (!to) throw bad('اختر: مقبول أو مرفوض');
    const reason = cleanTxt(b.reason, 400) || null; if (to === ST.lost && !reason) throw bad('سبب الرفض مطلوب');
    const q = parse(r); const now = D.now();
    D.tx(() => {
      D.db.prepare('UPDATE sales_quotes SET status=?, reason=?, decided_at=?, decided_by=?, updated_at=? WHERE code=?').run(to, reason, now, who(u), now, r.code);
      if (to === ST.won && r.status !== ST.won) for (const l of q.lines) logLine(l, { party: q.client, party_name: q.client_name, ref: q.no, at: now, by: who(u), kind: KIND_OK, final: 1, basis: basisOf(q), cargo: q.info.cargo });
    });
    D.audit(u.username, 'decide', 'sales_quotes', r.code, { status: to, reason }); D.bump(); return send(res, 200, { ok: true }), true;
  }
  if (act === 'copy') {
    const q = parse(r); const code = nextCode(); const now = D.now();
    const lines = q.lines.map(l => ({ from: l.from, to: l.to, truck: l.truck, currency: l.currency || null, price: null, note: l.note }));   // الأسعار بتتملي من جديد بأحدث سعر
    D.db.prepare(`INSERT INTO sales_quotes(code,brand,status,client,client_name,client_en,attn,date,validity,cover1,cover2,lead_text,letter,terms,note,subtitle,lines,created_at,created_by,created_name,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(code, q.brand, ST.draft, q.client, q.client_name, q.client_en, q.attn, today(), q.validity, q.cover1, q.cover2, q.lead_text, q.letter, JSON.stringify(q.terms), q.note, q.subtitle, JSON.stringify(lines), now, u.username, who(u), now);
    D.db.prepare('UPDATE sales_quotes SET lead=?, info=? WHERE code=?').run(q.lead || null, JSON.stringify(q.info || {}), code);
    D.audit(u.username, 'copy', 'sales_quotes', code, { from: r.code }); D.bump(); return send(res, 200, { code }), true;
  }
  if (act === 'reopen') {   // الأدمن فقط: يرجّع العرض الصادر مسودة حتى يُعدّل. سجل الأسعار إضافة فقط، فأسعاره القديمة تبقى تاريخًا والجديدة تُسجل كأحدث سعر لما يخرج ثانيًا بنفس رقمه
    if (u.role !== 'admin') throw forbid('تعديل عرض صادر متاح لمدير النظام فقط');
    if (r.status === ST.draft) throw bad('العرض مسودة بالفعل');
    if (r.status === ST.review) { D.db.prepare('UPDATE sales_quotes SET status=?, updated_at=? WHERE code=?').run(ST.draft, D.now(), r.code); D.audit(u.username, 'review_back_to_draft', 'sales_quotes', r.code, {}); D.bump(); return send(res, 200, { ok: true }), true; }
    if (r.status === ST.conv) throw bad('العرض تحوّل للعمليات، فلا يمكن إرجاعه مسودة. أي تعديل يكون على الطلبات نفسها.');
    D.db.prepare('UPDATE sales_quotes SET status=?, reason=NULL, issued_at=NULL, issued_by=NULL, decided_at=NULL, decided_by=NULL, updated_at=? WHERE code=?').run(ST.draft, D.now(), r.code);
    D.audit(u.username, 'reopen', 'sales_quotes', r.code, { no: r.no, status: r.status }); D.bump(); return send(res, 200, { ok: true }), true;
  }
  if (act === 'link') {   // ربط العرض (حتى لو صادر) بعميل أو فرصة في الـCRM. الأسعار والملف ما بيتغيروش
    const client = b.client ? String(b.client) : null, lead = b.lead ? String(b.lead) : null;
    if (client && !D.getRow('parties', client)) throw bad('العميل غير موجود'); if (lead && !D.getRow('leads', lead)) throw bad('العميل المحتمل غير موجود');
    D.db.prepare('UPDATE sales_quotes SET client=?, lead=?, updated_at=? WHERE code=?').run(client, lead, D.now(), r.code);
    D.audit(u.username, 'link', 'sales_quotes', r.code, { client, lead }); D.bump(); return send(res, 200, { ok: true }), true;
  }
  if (act === 'delete') {
    if (![ST.draft, ST.review].includes(r.status)) throw bad('لا يمكن حذف عرض صادر، سجّل رفض العميل بدلاً من ذلك');
    D.db.prepare('DELETE FROM sales_quotes WHERE code=?').run(r.code); D.audit(u.username, 'delete', 'sales_quotes', r.code, {}); D.bump(); return send(res, 200, { ok: true }), true;
  }
  throw nf();
}
// ---------- التحويل للعمليات ----------
// العرض المقبول يتحول لطلب (RQ) لكل خط، بحالة «تم الاتفاق». كل طلب يعدي على نفس التحقق والاعتماد الخاص بالطلب العادي (createOffer من server.js)،
// والكل في معاملة واحدة: لو خط واحد رُفض، لا طلب واحد يُعمل والعرض يبقى «مقبول». العملية نفسها تُفتح بعد ذلك من الطلب (للتشغيل والإدارة)
const canConvert = (u) => require('./scope').canApprove(u, 'offers', null);
// ---------- عرض السعر كعقد (UJ-SLS-10) ----------
// العرض المقبول بيتحوّل لعقد عميل بسعره وشروطه وصلاحيته — العقد بيدخل على نفس مسار التوقيع (CT-03).
// مفيش سعر جديد بيتحسب هنا: السعر من سطور العرض المقبول نفسه، والقرار المالي فضل في العرض.
const canMakeContract = (u) => WRITE.includes(u.role);
// الأعمدة اللي بنكتبها على العقد: تتأكد إنها موجودة قبل الكتابة (قاعدة جديدة = نفس الشكل، مش انهيار)
function ensureContractCols() {
  const COLS = [['price_basis', 'TEXT'], ['total_price', 'REAL'], ['valid_until', 'TEXT'], ['ops_terms', 'TEXT'], ['contract_no', 'TEXT'], ['ins_type', 'TEXT'], ['cargo_value', 'REAL'], ['ins_rate', 'REAL'], ['ins_premium', 'REAL']];
  let have = [];
  try { have = D.db.prepare('PRAGMA table_info(client_contracts)').all().map((r) => r.name); } catch (e) { return false; }
  for (const [c, t] of COLS) { if (!have.includes(c)) { try { D.db.exec('ALTER TABLE client_contracts ADD COLUMN ' + c + ' ' + t); } catch (e) { console.error('salesquotes ensure col ' + c + ':', e && e.message); } } }
  return true;
}
function toContracts(ctx, u, r, b) {
  const { res, send, bad, forbid } = ctx;
  if (!canMakeContract(u)) throw forbid('تحويل العرض لعقد للمبيعات والإدارة');
  if (r.archived_at) throw bad('العرض مؤرشف. استرجعه الأول.');
  if (r.status !== ST.won) throw bad('تحويل العرض لعقد للعرض المقبول بس');
  const had = contractsOf(r);
  if (had.length) throw bad('العرض اتحوّل لعقد قبل كده: ' + had.map((x) => x.contract_no || ('#' + x.id)).join('، '));
  const q = parse(r);
  const client = q.client || null;
  if (!client) throw bad('العرض على عميل محتمل — حوّله لعميل الأول، وبعدين اعمله عقد.');
  const party = D.getRow('parties', client);
  if (!party) throw bad('العميل ' + client + ' مش موجود في الأطراف');
  const lines = (q.lines || []).filter((l) => +l.price > 0);
  if (!lines.length) throw bad('مفيش سطر فيه سعر — مينفعش يتحوّل لعقد من غير سعر');
  const validity = +q.validity > 0 ? Math.round(+q.validity) : null;
  const baseDate = /^\d{4}-\d{2}-\d{2}$/.test(String(q.date || '')) ? String(q.date) : today();
  const validUntil = validity ? require('./dzday').addDays(baseDate, validity) : null;
  const terms = Array.isArray(q.terms) ? q.terms.join('\n') : (typeof q.terms === 'string' ? q.terms : '');
  ensureContractCols();
  const now = D.now();
  const made = [];
  D.tx(() => {
    for (const [i, l] of lines.entries()) {
      const price = +l.price;
      const cur = String(l.currency || M.BASE_CUR);
      const basis = basisOf(q) === 'للطن' ? 'ton' : 'trip';
      const note = 'من عرض السعر ' + q.no + ' (خط ' + (i + 1) + ')' + (l.note ? ' • ' + l.note : '');
      const ins = D.db.prepare(`INSERT INTO client_contracts(party_code,kind,from_place,to_place,cargo,company,notes,status,price,price_cur,price_basis,total_price,valid_until,ops_terms,price_by,price_at,created_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(client, 'long', l.from || null, l.to || null, (q.info && q.info.cargo) || null, party.name || q.client_name || null, note, 'بانتظار العميل',
          price, cur, basis, price, validUntil, terms || null, u.username, now, now);
      const id = Number(ins.lastInsertRowid);
      const no = 'CTR-' + baseDate.slice(0, 4) + '-' + String(id).padStart(4, '0');
      D.db.prepare('UPDATE client_contracts SET contract_no=? WHERE id=?').run(no, id);
      made.push({ id, contract_no: no, line: i + 1, from: l.from || null, to: l.to || null, price, cur, basis, valid_until: validUntil });
    }
    D.db.prepare('UPDATE sales_quotes SET contracts=?, updated_at=? WHERE code=?').run(JSON.stringify(made), now, r.code);
  });
  D.audit(u.username, 'quote_to_contract', 'sales_quotes', r.code, { no: q.no, contracts: made.map((x) => x.contract_no) });
  D.bump();
  return send(res, 200, { ok: true, contracts: made, note: 'العقد اتفتح «بانتظار العميل» — التوقيع من شاشة توقيع العقد، وأي تعديل بعده محتاج ملحق.' }), true;
}
function convert(ctx, u, r, b) {
  const { res, send, bad, forbid } = ctx;
  if (!canConvert(u)) throw forbid('التحويل للعمليات للإدارة ومدير المبيعات (بيعتمد الطلبات)');
  if (typeof ctx.createOffer !== 'function') throw bad('التحويل للعمليات غير متاح في هذه النسخة');
  if (r.archived_at) throw bad('العرض مؤرشف. استرجعه الأول.');
  if (r.status === ST.conv) throw bad('العرض حُوّل للعمليات من قبل: ' + offersOf(r).map(x => x.offer).join('، '));
  if (r.status !== ST.won) throw bad('التحويل للعمليات للعرض المقبول بس');
  const q = parse(r); const ld = q.lead ? D.getRow('leads', q.lead) : null; const client = q.client || (ld && ld.client) || null;
  if (!client) throw bad('العرض لا يزال على عميل محتمل. حوّله إلى عميل أولًا، واربط العرض به.');
  const per = basisOf(q) === 'للطن', tons = +q.info.tons > 0 ? +q.info.tons : null; if (per && !tons) throw bad('العرض بالطن: اكتب الحمولة بالطن في تفاصيل الشحنة قبل التحويل.');
  const det = q.info.det_load != null || q.info.det_unload != null || q.info.det_rate != null; const now = D.now(); const made = [];
  D.tx(() => {
    q.lines.forEach((l, i) => {
      const body = { date: today(), client, from_place: l.from, to_place: l.to, truck_type: l.truck || null, cargo: q.info.cargo || null, tons, trucks_needed: 1,
        // 2026-12-25 (قرار محمد ٦:٤٥ م): العرض بيتعمل ويتحفظ عادي — بس **مش اتفاق ملزم**.
        // مكان البوابة = الانتقال لـ«تم الاتفاق»، فالعروض المولّدة من عرض سعر مكسب بتبدأ «جديد».
        currency: l.currency || M.BASE_CUR, status: 'جديد', notes: 'من عرض السعر ' + q.no + ' (خط ' + (i + 1) + ')' + (l.note ? ' • ' + l.note : '') };
      if (per) Object.assign(body, { calc: M.CALCS[0], qty_plan: tons, unit_price: l.price }); else body.price = l.price;
      if (det) Object.assign(body, { det_on: M.DET_PLACES ? M.DET_PLACES[0] : 'التحميل والتعتيق', det_free_load: q.info.det_load, det_free_unload: q.info.det_unload, det_rate: q.info.det_rate });
      let code; try { code = ctx.createOffer(body); } catch (e) { e.message = 'الخط ' + (i + 1) + ' (' + l.from + ' ← ' + l.to + '): ' + e.message; throw e; }
      D.db.prepare('UPDATE offers SET sales_quote=? WHERE code=?').run(r.code, code); made.push({ line: i + 1, offer: code });
    });
    D.db.prepare('UPDATE sales_quotes SET status=?, offers=?, converted_at=?, converted_by=?, updated_at=? WHERE code=?').run(ST.conv, JSON.stringify(made), now, who(u), now, r.code);
  });
  D.audit(u.username, 'convert', 'sales_quotes', r.code, { no: q.no, offers: made.map(x => x.offer) }); D.bump();
  return send(res, 200, { ok: true, offers: made });
}
const caps = (u) => READ.includes(u.role) ? { write: WRITE.includes(u.role) } : null;
// بند 492 (2026-12-17): حارس السعر اليدوي — ممنوع خصم تحت القاع إلا للتنفيذي أو المالك، وبسبب مكتوب بيتسجل في التدقيق
const OVERRIDE_ROLES = ['executive'];
function manualPriceGuard(q, price, u, reason) {
  // ٢٢ ديسمبر ٢٠٢٦: كان catch → {ok:true} — يعني أي بياع يسعّر تحت القاع لما البوابة تقع.
  // fail-closed: الفشل = رفض صريح، مش استثناء صامت.
  let r; try { r = gateCheck(q); } catch (e) { return { ok: false, code: 'GATE_ERROR', floor: null, message: 'بوابة السعر وقعت (' + String((e && e.message) || e).slice(0, 160) + ') — السعر مرفوض لحد ما تتراجع. مفيش حفظ من غير فحص القاع.' }; }
  const b = ((r && r.blocks) || []).filter((x) => ['BELOW_FLOOR', 'BELOW_FINAL', 'BELOW_ADMIN'].includes(x.code));
  if (!b.length) return { ok: true };
  const m = b[0];
  const floor = m.floor_price != null ? m.floor_price : (m.min_price != null ? m.min_price : null);
  const isOwner = (() => { try { return require('./backupx').ownerNames().includes(String((u && u.username) || '').toLowerCase()); } catch (e) { return false; } })();
  if (!(isOwner || OVERRIDE_ROLES.includes(String((u && u.role) || '')))) {
    return { ok: false, code: m.code, floor, message: 'السعر ' + price + ' تحت القاع ' + floor + (m.code === 'BELOW_FINAL' ? ' (قائمة نهائية — ممنوع خصم)' : '') + '. الخصم تحت القاع للتنفيذي أو المالك بس، وبسبب مكتوب.' };
  }
  if (String(reason || '').trim().length < 10) return { ok: false, code: 'REASON_REQUIRED', floor, message: 'خصم تحت القاع محتاج سبب مكتوب (10 أحرف على الأقل) يتسجل في التدقيق.' };
  return { ok: true, override: true, code: m.code, floor };
}
module.exports = { init, route, caps, lookup, priceGate, gateCheck, manualPriceGuard, BRANDS, ST, nextNo, nextCode, toContracts };   // toContracts: للاختبار المباشر لتحويل العرض لعقد (UJ-SLS-10)   // nextNo/nextCode: للاختبار المباشر لترقيم العرض (بند ١٨١)
