'use strict';
// المساعد الداخلي (بدون ذكاء اصطناعي خارجي، والبيانات لا تخرج من الخادم):
//   1) بحث شامل في كل السجلات   2) أسئلة جاهزة تُحسب من البيانات   3) دليل خطوات (ماذا أريد أن أفعل؟)
// كل شيء يُفلتر حسب دور المستخدم بنفس قواعد باقي النظام.
const M = require('./meta'); const K = require('./compute'); const EX = require('./extras'); const D = require('./db');
const PLC = require('./places');   // h49: الأماكن
const addDays = (iso, n) => new Date(Date.parse(iso) + n * 86400000).toISOString().slice(0, 10);   // p54h47

// ---------- تطبيع النص العربي للمطابقة ----------
const DIG = { '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9' };
function norm(s) {
  return String(s == null ? '' : s).toLowerCase().replace(/[٠-٩]/g, d => DIG[d]).replace(/[ً-ْـ]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/[؟?!.,،:;"'()\[\]]/g, ' ').replace(/\s+/g, ' ').trim();
}
const tight = (s) => norm(s).replace(/[\s\-_/]/g, '');
const money = (v) => (Math.round((+v || 0) * 100) / 100).toLocaleString('en-US');
const dmy = (v) => v ? String(v).slice(0, 10).split('-').reverse().join('/') : '';
const ACTIVE = ['جاري التنفيذ', 'تم التحميل', 'في الطريق'];
const linkOf = (e, code) => (e === 'parties' ? '#/party/' : `#/${e}/`) + encodeURIComponent(code);

function ctxOf(u, h) {
  const c = K.computeAll(); const can = (e, a = 'read') => !!M.entities[e] && M.entities[e][a].includes(u.role);
  const rows = (e) => can(e) ? c.R[e].filter(r => EX.canSeeRow(e, r, u)) : [];
  return { c, u, can, rows, fin: h.canSeeFin(u), finance: EX.isFin(u), mgr: EX.isMgr(u), today: c.today, mineSales: (p) => u.role !== 'sales' || !u.employee || p.sales_emp === u.employee };
}

// ---------- 1) البحث الشامل ----------
const SEARCH = {
  parties: { f: ['code', 'name', 'phone', 'phone2', 'national_id', 'contact'], label: (r) => r.name, sub: (r) => [r.type, r.phone].filter(Boolean).join(' • ') },
  leads: { f: ['code', 'name', 'phone', 'contact'], label: (r) => r.name, sub: (r) => ['عميل محتمل', r.stage, r.phone].filter(Boolean).join(' • ') },
  trailers: { f: ['code', 'plate', 'chassis'], label: (r) => r.plate, sub: (r) => ['مقطورة', r.type, r.truck_plate ? 'مع ' + r.truck_plate : 'غير مربوطة', r.supplier_name].filter(Boolean).join(' • ') },
  trucks: { f: ['code', 'head_plate', 'trailer_plate', 'chassis', 'gps_no'], label: (r) => r.head_plate, sub: (r) => [r.type, r.status, r.supplier_name].filter(Boolean).join(' • ') },
  drivers: { f: ['code', 'name', 'phone', 'national_id', 'license_no'], label: (r) => r.name, sub: (r) => ['سائق', r.status, r.last_plate ? 'آخر شاحنة: ' + r.last_plate : ''].filter(Boolean).join(' • ') },
  operations: { f: ['code', 'client_name', 'plate', 'driver_name', 'from_place', 'to_place'], label: (r) => `${r.client_name || ''}: ${r.from_place || ''} ← ${r.to_place || ''}`, sub: (r) => [r.status, dmy(r.start_date), r.plate].filter(Boolean).join(' • ') },
  offers: { f: ['code', 'client_name', 'from_place', 'to_place', 'cargo'], label: (r) => `${r.client_name || ''}: ${r.from_place || ''} ← ${r.to_place || ''}`, sub: (r) => ['عرض', r.status, dmy(r.date)].filter(Boolean).join(' • ') },
  employees: { f: ['code', 'name', 'phone'], label: (r) => r.name, sub: (r) => ['موظف', r.role].filter(Boolean).join(' • ') },
  tasks: { f: ['code', 'title', 'related'], label: (r) => r.title, sub: (r) => ['مهمة', r.status, r.assignee_name].filter(Boolean).join(' • ') },
  expenses: { f: ['code', 'payee', 'details'], label: (r) => `${r.category}: ${r.details || ''}`.slice(0, 80), sub: (r) => ['مصروف', r.status, dmy(r.date)].filter(Boolean).join(' • ') },
  ledger: { f: ['code', 'doc_no', 'ref_no', 'party_name'], label: (r) => `${r.type} — ${r.party_name || ''}`, sub: (r) => [dmy(r.date), r.doc_no].filter(Boolean).join(' • ') },
};
function search(x, q) {
  const n = norm(q), t = tight(q); if (n.length < 2) return [];
  const out = [];
  for (const [e, def] of Object.entries(SEARCH)) {
    let hits = 0;
    for (const r of x.rows(e)) {
      let score = 0;
      for (const k of def.f) { const v = r[k]; if (v == null || v === '') continue; const nv = norm(v), tv = tight(v);
        if (tv === t) score = Math.max(score, k === 'code' ? 100 : 80); else if (nv.startsWith(n) || tv.startsWith(t)) score = Math.max(score, 60); else if (nv.includes(n) || (t.length >= 3 && tv.includes(t))) score = Math.max(score, 40); }
      if (score) { out.push({ entity: e, kind: M.entities[e].title.split(' (')[0], code: r.code, label: def.label(r) || r.code, sub: def.sub(r), link: linkOf(e, r.code), score }); if (++hits >= 40) break; }
    }
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 25);
}

// ---------- 2) الأسئلة الجاهزة ----------
// كل سؤال: need(x) من يراه، kw كلمات تلتقطه من سؤال مكتوب، run(x) يرجّع { columns, rows:[{cells, link}], note?, more? }
const row = (cells, link) => ({ cells: cells.map(v => v == null ? '' : String(v)), link: link || null });
const Q = [
  { id: 'ops_active', g: 'العمليات', q: 'العمليات الجارية الآن', kw: ['عمليات جاريه', 'جاريه', 'شغاله', 'رحلات', 'في الطريق', 'عمليه', 'العمليات'], need: (x) => x.can('operations'),
    run: (x) => ({ columns: ['العملية', 'العميل', 'من ← إلى', 'الشاحنة', 'السائق', 'الحالة', 'البدء'], rows: x.rows('operations').filter(o => ACTIVE.includes(o.status)).map(o => row([o.code, o.client_name, `${o.from_place || ''} ← ${o.to_place || ''}`, o.plate, o.driver_name, o.status, dmy(o.start_date)], linkOf('operations', o.code))), empty: 'لا توجد عمليات جارية الآن', more: '#/operations' }) },
  // ---- p54h47: أرقام تشغيلية حقيقية (v1 من غير ذكاء اصطناعي) — ممنوع أي رقم غير محسوب من البيانات ----
  { id: 'ops_today', g: 'العمليات', q: 'كام شحنة النهاردة؟', kw: ['النهارده', 'اليوم', 'شحنات النهارده', 'كام شحنه النهارده'], need: (x) => x.can('operations'),
    run: (x) => { const L = x.rows('operations').filter(o => String(o.start_date || '').slice(0, 10) === x.today); return { columns: ['العملية', 'العميل', 'من ← إلى', 'الحالة'], rows: L.map(o => row([o.code, o.client_name, `${o.from_place || ''} ← ${o.to_place || ''}`, o.status], linkOf('operations', o.code))), empty: 'لا شحنات بدأت اليوم', more: '#/operations', note: `النهاردة ${dmy(x.today)} — العدد ${L.length}` }; } },
  { id: 'ops_late_today', g: 'العمليات', q: 'ما الشحنات التي تأخرت اليوم؟', kw: ['اتاخرت', 'متاخره', 'متاخر', 'تاخير'], need: (x) => x.can('operations'),
    run: (x) => { const L = x.rows('operations').filter(o => ACTIVE.includes(o.status) && o.delivery_date && String(o.delivery_date).slice(0, 10) < x.today); return { columns: ['العملية', 'العميل', 'كان المفروض التسليم', 'الحالة', 'الشاحنة'], rows: L.map(o => row([o.code, o.client_name, dmy(o.delivery_date), o.status, o.plate], linkOf('operations', o.code))), empty: 'لا توجد شحنات متأخرة اليوم', more: '#/operations', note: `العدد ${L.length}` }; } },
  { id: 'ops_delivered_week', g: 'العمليات', q: 'كام شحنة اتسلمت الأسبوع ده؟', kw: ['اتسلمت', 'تسليم', 'الاسبوع', 'مسلمه'], need: (x) => x.can('operations'),
    run: (x) => { const from = addDays(x.today, -6); const L = x.rows('operations').filter(o => o.delivery_date && String(o.delivery_date).slice(0, 10) >= from && String(o.delivery_date).slice(0, 10) <= x.today); return { columns: ['العملية', 'العميل', 'تاريخ التسليم', 'الحالة'], rows: L.map(o => row([o.code, o.client_name, dmy(o.delivery_date), o.status], linkOf('operations', o.code))), empty: 'لا توجد شحنات سُلِّمت في آخر ٧ أيام', more: '#/operations', note: `آخر 7 أيام — العدد ${L.length}` }; } },
  { id: 'trucks_free', g: 'الأسطول', q: 'كام شاحنة فاضية؟', kw: ['فاضيه', 'فاضية', 'متاحه', 'متاحة'], need: (x) => x.can('trucks'),
    run: (x) => { const busy = new Set(x.rows('operations').filter(o => ACTIVE.includes(o.status)).map(o => o.truck)); const L = x.rows('trucks').filter(t => !busy.has(t.code)); return { columns: ['الشاحنة', 'اللوحة', 'المورد'], rows: L.map(t => row([t.code, t.head_plate, t.supplier_name], linkOf('trucks', t.code))), empty: 'لا توجد شاحنات فارغة', more: '#/trucks', note: `العدد ${L.length}` }; } },
  { id: 'trucks_busy', g: 'الأسطول', q: 'كام شاحنة مشغولة؟', kw: ['مشغوله', 'مشغولة', 'على رحلة', 'شغاله'], need: (x) => x.can('trucks'),
    run: (x) => { const busy = new Set(x.rows('operations').filter(o => ACTIVE.includes(o.status)).map(o => o.truck)); const L = x.rows('trucks').filter(t => busy.has(t.code)); return { columns: ['الشاحنة', 'اللوحة', 'المورد'], rows: L.map(t => row([t.code, t.head_plate, t.supplier_name], linkOf('trucks', t.code))), empty: 'لا توجد شاحنات مشغولة', more: '#/trucks', note: `العدد ${L.length}` }; } },
  { id: 'trucks_idle_long', g: 'الأسطول', q: 'ما الشاحنات التي توقفت أكثر من يوم؟', kw: ['واقفه', 'واقفة', 'من أكثر من يوم', 'لا تعمل'], need: (x) => x.can('trucks'),
    run: (x) => { const busy = new Set(x.rows('operations').filter(o => ACTIVE.includes(o.status)).map(o => o.truck));
      const last = new Map(); for (const o of x.rows('operations')) { const d = String(o.delivery_date || o.start_date || '').slice(0, 10); if (!d || !o.truck) continue; if (!last.has(o.truck) || d > last.get(o.truck)) last.set(o.truck, d); }
      const yest = addDays(x.today, -1);
      const L = x.rows('trucks').filter(t => !busy.has(t.code) && (!last.get(t.code) || last.get(t.code) < yest));
      return { columns: ['الشاحنة', 'اللوحة', 'آخر شحنة', 'المورد'], rows: L.map(t => row([t.code, t.head_plate, last.get(t.code) ? dmy(last.get(t.code)) : 'لا توجد شحنة', t.supplier_name], linkOf('trucks', t.code))), empty: 'لا توجد شاحنات متوقفة أكثر من يوم', more: '#/trucks', note: `العدد ${L.length}` }; } },
  { id: 'places_count', g: 'الأماكن', q: 'كام مكان مسجل؟', kw: ['كام مكان', 'الاماكن', 'عدد الاماكن'], need: (x) => ['admin', 'executive', 'operations', 'data', 'accountant'].includes(x.u.role),   // p54h49
    run: (x) => { let L = []; try { L = D.db.prepare('SELECT code, name, kind, active FROM places WHERE 1=1' + D.noTest('places') + ' ORDER BY code').all(); } catch { L = []; }
      return { columns: ['الكود', 'الاسم', 'النوع'], rows: L.map(p => row([p.code, p.name, p.kind || ''])), empty: 'لا أماكن مسجلة بعد', more: '#/places', note: `عدد الأماكن المسجلة ${L.length}` }; } },
  { id: 'places_docs_expired', g: 'الأماكن', q: 'هل توجد مستندات أماكن منتهية؟', kw: ['مستندات اماكن', 'تصاريح منتهيه', 'منتهي في المكان'], need: (x) => ['admin', 'executive', 'operations', 'data', 'accountant'].includes(x.u.role),   // p54h49
    run: (x) => { const t = require('./dzday').today(); let L = []; try { L = D.db.prepare('SELECT * FROM places WHERE 1=1' + D.noTest('places')).all(); } catch {}
      const bad = []; for (const p of L) for (const d of PLC.docsOf(p.code, t)) if (d.state === 'منتهي' || d.state === 'ينتهي قريباً') bad.push([p, d]);
      return { columns: ['المكان', 'المستند', 'ينتهي', 'الحالة'], rows: bad.map(([p, d]) => row([p.name || p.code, (d.kind || '') + (d.number ? ' ' + d.number : ''), dmy(d.expires_at), d.state])), empty: 'لا مستندات أماكن منتهية أو قاربت على الانتهاء', more: '#/places', note: bad.length ? `عدد المستندات ${bad.length}` : 'كله سليم' }; } },
  { id: 'drivers_free', g: 'السائقين', q: 'كام سائق من غير شحنة؟', kw: ['سواقين من غير شحنه', 'سائق بدون شحنه', 'فاضيين'], need: (x) => x.can('drivers'),
    run: (x) => { const busy = new Set(x.rows('operations').filter(o => ACTIVE.includes(o.status)).map(o => o.driver)); const L = x.rows('drivers').filter(d => !busy.has(d.code)); return { columns: ['السائق', 'الموبايل', 'الحالة'], rows: L.map(d => row([d.name, d.phone, d.status], linkOf('drivers', d.code))), empty: 'كل السواقين على شحنات', more: '#/drivers', note: `العدد ${L.length}` }; } },
  { id: 'drivers_docs', g: 'السائقين', q: 'كم سائقًا مستنداته غير مراجَعة؟', kw: ['مستندات', 'مش مراجعه', 'رخصه'], need: (x) => x.can('drivers'),
    run: (x) => { const L = x.rows('drivers').filter(d => /اعتماد ذاتي|مش مراجع/.test(String(d.approval_note || '')) || d.license_status === 'غير مسجل'); return { columns: ['السائق', 'الحالة', 'ملاحظة'], rows: L.map(d => row([d.name, d.status, d.approval_note || d.license_status || ''], linkOf('drivers', d.code))), empty: 'لا سواقين بمستندات ناقصة', more: '#/drivers', note: `العدد ${L.length}` }; } },
  { id: 'links_pending', g: 'السائقين', q: 'كام طلب ربط أو فك مستني؟', kw: ['طلب ربط', 'طلبات الربط', 'فك ربط', 'مستني موافقه'], need: (x) => x.can('drivers'),
    run: (x) => { let L = []; try { L = D.db.prepare("SELECT id,driver,truck,status FROM driver_links WHERE status='pending' ORDER BY id DESC").all(); } catch {}
      let U = []; try { U = D.db.prepare("SELECT id,link,admin_needed,status FROM driver_unlinks WHERE status IN ('pending','admin_pending') ORDER BY id DESC").all(); } catch {}
      return { columns: ['النوع', 'السائق', 'الشاحنة', 'الحالة'], rows: [...L.map(r => row(['طلب ربط', r.driver, r.truck, r.status], '#/drivers')), ...U.map(r => row(['طلب فك', '', '', r.admin_needed ? 'مستني الأدمن' : 'مستني الطرف التاني'], '#/drivers'))], empty: 'لا توجد طلبات ربط أو فك في الانتظار', more: '#/drivers', note: `الطلبات ${L.length + U.length}` }; } },
  { id: 'tasks_late', g: 'المهام والمصروفات', q: 'كام مهمة متأخرة؟', kw: ['مهام متاخره', 'متاخر'], need: (x) => x.can('tasks'),
    run: (x) => { const L = x.rows('tasks').filter(t => t.due && String(t.due).slice(0, 10) < x.today && !['منتهية', 'ملغاة', 'مقفلة'].includes(t.status)); return { columns: ['المهمة', 'الموعد', 'الحالة', 'المكلّف'], rows: L.map(t => row([t.title, dmy(t.due), t.status, t.assignee_name], linkOf('tasks', t.code))), empty: 'لا مهام متأخرة', more: '#/tasks', note: `العدد ${L.length}` }; } },
  { id: 'ops_flagged', g: 'العمليات', q: 'عمليات فيها تنبيه أو مشكلة', kw: ['تنبيه', 'مشكله', 'مشاكل', 'تحذير', 'غلط'], need: (x) => x.can('operations'),
    run: (x) => ({ columns: ['العملية', 'العميل', 'الحالة', 'التنبيه'], rows: x.rows('operations').filter(o => o.flag !== 'سليم' && o.status !== 'ملغاة').map(o => row([o.code, o.client_name, o.status, o.flag], linkOf('operations', o.code))), empty: 'كل العمليات سليمة', more: '#/operations' }) },
  { id: 'ops_not_invoiced', g: 'العمليات', q: 'نقلات اتسلّمت ولسه من غير نولون', kw: ['ماتفوترتش', 'لم تفوتر', 'فوتره', 'فاتوره ناقصه', 'اتسلمت'], need: (x) => x.finance,
    run: (x) => ({ columns: ['العملية', 'العميل', 'تاريخ التسليم', 'الإجمالي للعميل'], rows: x.rows('operations').filter(o => o._fin && o.c_rate == null).map(o => row([o.code, o.client_name, dmy(o.delivery_date), money(o.client_price)], linkOf('operations', o.code))), empty: 'كل العمليات المسلّمة تمت فوترتها', more: '#/ledger' }) },
  { id: 'trucks_available', g: 'الشاحنات والسائقين', q: 'الشاحنات المتاحة الآن', kw: ['شاحنات متاحه', 'متاحه', 'فاضيه', 'عربيات', 'عربيه', 'شاحنه', 'تريلا'], need: (x) => x.can('trucks'),
    run: (x) => { const busy = new Set(x.c.R.operations.filter(o => ACTIVE.includes(o.status)).map(o => o.truck)); return { columns: ['الكود', 'اللوحة', 'النوع', 'الحمولة', 'المورد', 'التراخيص'], rows: x.rows('trucks').filter(t => t.status === 'متاحة' && !busy.has(t.code) && t.license_status !== 'منتهي').map(t => row([t.code, t.head_plate, t.type, t.tons ? t.tons + ' طن' : '', t.supplier_name, t.license_status], linkOf('trucks', t.code))), empty: 'لا توجد شاحنات متاحة الآن', note: 'المتاحة = حالتها "متاحة"، وليست في عملية جارية، وترخيصها غير منتهي.', more: '#/trucks' }; } },
  { id: 'licenses', g: 'الشاحنات والسائقين', q: 'التراخيص التي انتهت أو قاربت على الانتهاء', kw: ['ترخيص', 'تراخيص', 'رخصه', 'رخص', 'هتنتهي', 'تنتهي', 'منتهي', 'تجديد', 'تامين'], need: (x) => x.can('trucks') || x.can('drivers'),
    run: (x) => ({ columns: ['النوع', 'الكود', 'البيان', 'الحالة', 'تاريخ الانتهاء', 'المتبقي'], rows: [
      ...x.rows('trucks').filter(t => ['منتهي', 'ينتهي قريباً'].includes(t.license_status)).sort((a, b) => a.days_left - b.days_left).map(t => row(['شاحنة', t.code, t.head_plate, t.license_status, dmy(t.nearest_exp), t.days_left < 0 ? `انتهى منذ ${-t.days_left} يوم` : `${t.days_left} يوم`], linkOf('trucks', t.code))),
      ...x.rows('drivers').filter(d => ['منتهية', 'تنتهي قريباً'].includes(d.license_status)).map(d => row(['سائق', d.code, d.name, d.license_status, dmy(d.license_exp), ''], linkOf('drivers', d.code)))],
      empty: 'لا توجد تراخيص منتهية أو قريبة الانتهاء', note: `"قريبة" = خلال ${x.c.S.alert_days} يوم (تتغير من الإعدادات).` }) },
  { id: 'incomplete', g: 'الشاحنات والسائقين', q: 'شاحنات وسائقين بياناتهم ناقصة', kw: ['ناقصه', 'نواقص', 'بيانات ناقصه', 'غير مكتمل', 'اكتمال'], need: (x) => x.can('trucks'),
    run: (x) => ({ columns: ['النوع', 'الكود', 'البيان', 'عدد النواقص'], rows: [...x.rows('trucks').filter(t => t.missing > 0).map(t => row(['شاحنة', t.code, t.head_plate, t.missing], linkOf('trucks', t.code))), ...x.rows('drivers').filter(d => d.missing > 0).map(d => row(['سائق', d.code, d.name, d.missing], linkOf('drivers', d.code)))], empty: 'كل البيانات مكتملة' }) },
  { id: 'overdue_clients', g: 'الحسابات', q: 'مين عليه فلوس متأخرة؟', kw: ['فلوس متاخره', 'متاخرات', 'متاخر', 'مديون', 'مديونيه', 'عليه فلوس', 'تحصيل', 'مستحقات'], need: (x) => x.fin && x.can('parties'),
    run: (x) => ({ columns: ['العميل', 'الاسم', 'المتأخر', 'إجمالي الرصيد', 'حالة الائتمان', 'التليفون', 'السيلز'], rows: x.rows('parties').filter(p => p.type.startsWith('عميل') && p.overdue > 0 && x.mineSales(p)).sort((a, b) => b.overdue - a.overdue).map(p => row([p.code, p.name, money(p.overdue), money(p.balance), p.credit_status, p.phone, p.sales_name], linkOf('parties', p.code))), empty: 'لا توجد مبالغ متأخرة على العملاء' }) },
  { id: 'balances', g: 'الحسابات', q: 'أرصدة العملاء المستحقة', kw: ['رصيد', 'ارصده', 'مستحق عليّ', 'عليهم كام', 'مدينين'], need: (x) => x.fin && x.can('parties'),
    run: (x) => ({ columns: ['العميل', 'الاسم', 'الرصيد (جنيه)', 'منه متأخر', 'أرصدة بعملات أخرى', 'حالة الائتمان'], rows: x.rows('parties').filter(p => p.type.startsWith('عميل') && (p.balance > 0 || p.fx_balance) && x.mineSales(p)).sort((a, b) => b.balance - a.balance).map(p => row([p.code, p.name, money(p.balance), money(p.overdue), p.fx_balance || '', p.credit_status], linkOf('parties', p.code))), empty: 'لا توجد أرصدة مستحقة على العملاء' }) },
  { id: 'payables', g: 'الحسابات', q: 'علينا كام للموردين والملاك؟', kw: ['علينا', 'للموردين', 'مورد', 'ملاك', 'سداد', 'ندفع', 'مستحق لل'], need: (x) => x.finance,
    run: (x) => ({ columns: ['الطرف', 'الاسم', 'النوع', 'المستحق له (جنيه)', 'منه متأخر', 'أرصدة بعملات أخرى'], rows: x.rows('parties').filter(p => !p.type.startsWith('عميل') && (p.balance > 0 || p.fx_balance)).sort((a, b) => b.balance - a.balance).map(p => row([p.code, p.name, p.type, money(p.balance), money(p.overdue), p.fx_balance || ''], linkOf('parties', p.code))), empty: 'لا توجد مستحقات للموردين أو الملاك' }) },
  { id: 'month', g: 'الحسابات', q: 'ملخص هذا الشهر', kw: ['ملخص', 'الشهر', 'ربح', 'ارباح', 'مبيعات', 'كسبنا', 'صافي'], need: (x) => x.finance,
    run: (x) => { const m = x.today.slice(0, 7); const ops = x.c.R.operations.filter(o => o._due && (o.start_date || '').startsWith(m)); const B = M.BASE_CUR; const s = (f) => ops.reduce((a, o) => a + ((f === 'client_price' ? o.c_cur === B : f === 'supplier_price' ? o.s_cur === B : o.c_cur === B && o.s_cur === B) ? (+o[f] || 0) : 0), 0); const fxN = ops.filter(o => o._fx).length; const ex = x.c.R.expenses.filter(e => e.status === 'معتمد' && (e.date || '').startsWith(m)).reduce((a, e) => a + (+e.amount || 0), 0);
      return { columns: ['البند', 'القيمة'], rows: [row(['عدد العمليات', ops.length]), row(['مبيعات العملاء', money(s('client_price'))]), row(['تكلفة الموردين', money(s('supplier_price'))]), row(['ربح العمليات المتوقع', money(s('margin'))]), row(['مصروفات عامة معتمدة', money(ex)]), row(['الصافي بعد المصروفات', money(s('margin') - ex)])], note: `شهر ${m.split('-').reverse().join('/')} — العمليات محسوبة بتاريخ بدء التشغيل.` + (fxN ? ` الأرقام بالجنيه فقط: ${fxN} نقلة بعملات أخرى خارج الملخص (شوفها في لوحة التحكم).` : ''), more: '#/dashboard' }; } },
  { id: 'followups', g: 'العملاء', q: 'متابعات النهارده والمتأخرة', kw: ['متابعات', 'متابعه', 'اتصل', 'اكلم', 'النهارده', 'مواعيد'], need: (x) => ['admin', 'executive', 'sales'].includes(x.u.role),
    run: (x) => ({ columns: ['النوع', 'الكود', 'الاسم', 'الموعد', 'الإجراء', 'الحالة', 'التليفون'], rows: [...x.rows('parties').filter(p => ['متأخرة', 'اليوم'].includes(p.followup_status) && x.mineSales(p)).map(p => row(['عميل', p.code, p.name, dmy(p.next_followup), p.next_action, p.followup_status, p.phone], linkOf('parties', p.code))), ...x.rows('leads').filter(l => ['متأخرة', 'اليوم'].includes(l.followup_status) && x.mineSales(l)).map(l => row(['عميل محتمل', l.code, l.name, dmy(l.next_followup), l.next_action, l.followup_status, l.phone], linkOf('leads', l.code)))], empty: 'لا توجد متابعات اليوم ولا متأخرة' }) },
  { id: 'idle_clients', g: 'العملاء', q: 'عملاء من غير متابعة', kw: ['خامل', 'خاملين', 'من غير متابعه', 'بلا متابعه', 'مهملين', 'نسيناهم'], need: (x) => ['admin', 'executive', 'sales'].includes(x.u.role),
    run: (x) => ({ columns: ['العميل', 'الاسم', 'الحالة', 'آخر تواصل', 'السيلز'], rows: x.rows('parties').filter(p => ['خامل', 'لم يتم التواصل'].includes(p.followup_status) && x.mineSales(p)).map(p => row([p.code, p.name, p.followup_status, p.last_contact ? dmy(p.last_contact) : 'لا يوجد', p.sales_name], linkOf('parties', p.code))), empty: 'كل العملاء عليهم متابعة', note: `"خامل" = لا تواصل منذ أكثر من ${x.c.S.idle_days} يوم.` }) },
  { id: 'leads_open', g: 'العملاء', q: 'العملاء المحتملين المفتوحين', kw: ['محتمل', 'محتملين', 'فرص', 'تفاوض', 'ليدز'], need: (x) => x.can('leads'),
    run: (x) => ({ columns: ['الكود', 'الاسم', 'المرحلة', 'السيلز', 'شاحنات متوقعة', 'المتابعة'], rows: x.rows('leads').filter(l => M.isOpenLead(l) && x.mineSales(l)).map(l => row([l.code, l.name, l.stage, l.sales_name, l.expected_trucks, l.followup_status], linkOf('leads', l.code))), empty: 'لا يوجد عملاء محتملون مفتوحون', more: '#/leads' }) },
  { id: 'offers_open', g: 'العروض', q: 'العروض المفتوحة', kw: ['عروض', 'عرض سعر', 'عرض', 'تسعير'], need: (x) => x.can('offers'),
    run: (x) => ({ columns: ['العرض', 'العميل', 'من ← إلى', 'شاحنات', 'الحالة', 'التاريخ'], rows: x.rows('offers').filter(o => ['جديد', 'قيد التسعير', 'مرسل للعميل', 'تفاوض'].includes(o.status)).map(o => row([o.code, o.client_name, `${o.from_place || ''} ← ${o.to_place || ''}`, o.trucks_needed, o.status, dmy(o.date)], linkOf('offers', o.code))), empty: 'لا توجد عروض مفتوحة', more: '#/offers' }) },
  { id: 'offers_ready', g: 'العروض', q: 'عروض اتفقنا عليها ولسه محتاجة عمليات', kw: ['تم الاتفاق', 'اتفقنا', 'محتاجه تنفيذ', 'جاهزه للتنفيذ', 'لم تُنفَّذ بعد'], need: (x) => x.can('offers'),
    run: (x) => ({ columns: ['العرض', 'العميل', 'من ← إلى', 'المطلوب', 'المنفذ'], rows: x.rows('offers').filter(o => o.status === 'تم الاتفاق' && o.ops_count < (+o.trucks_needed || 1)).map(o => row([o.code, o.client_name, `${o.from_place || ''} ← ${o.to_place || ''}`, `${o.trucks_needed || 1} شاحنة`, o.ops_count], x.can('operations', 'create') ? `#/operations/new?offer=${encodeURIComponent(o.code)}` : linkOf('offers', o.code))), empty: 'كل العروض المتفق عليها اتفتحت عملياتها', note: x.can('operations', 'create') ? 'اضغط على العرض لفتح عملية تنفيذ عليه مباشرة.' : '' }) },
  { id: 'my_tasks', g: 'المهام والمصروفات', q: 'مهامي المفتوحة', kw: ['مهامي', 'مهمه', 'مهام', 'مطلوب مني', 'اعمل ايه النهارده', 'تكليف'], need: (x) => x.can('tasks'),
    run: (x) => ({ columns: ['الرقم', 'المهمة', 'الموعد', 'حالة الموعد', 'الأولوية', 'الحالة', 'كلّف بها'], rows: x.rows('tasks').filter(t => x.u.employee && t.assignee === x.u.employee && ['جديدة', 'قيد التنفيذ'].includes(t.status)).map(t => row([t.code, t.title, dmy(t.due), t.due_status, t.priority, t.status, t.requested_by], linkOf('tasks', t.code))), empty: x.u.employee ? 'لا توجد مهام مفتوحة عليك' : 'حسابك غير مرتبط بموظف، فلا تظهر لك مهام. اطلب من مدير النظام ربط حسابك من صفحة المستخدمين.', more: '#/tasks' }) },
  { id: 'tasks_to_approve', g: 'المهام والمصروفات', q: 'مهام مستنية اعتمادي', kw: ['اعتماد', 'مستنيه اعتماد', 'اوافق', 'اعتمد'], need: (x) => x.can('tasks'),
    run: (x) => ({ columns: ['الرقم', 'المهمة', 'المكلّف', 'تاريخ الإنهاء', 'ما تم'], rows: x.rows('tasks').filter(t => t.status === 'بانتظار الاعتماد' && (x.mgr || (t.created_by === x.u.username && t.assignee !== x.u.employee))).map(t => row([t.code, t.title, t.assignee_name, dmy(t.done_at), t.result], linkOf('tasks', t.code))), empty: 'لا توجد مهام بانتظار اعتمادك' }) },
  { id: 'expenses_pending', g: 'المهام والمصروفات', q: 'مصروفات مستنية اعتماد', kw: ['مصروفات', 'مصروف', 'مصاريف'], need: (x) => x.can('expenses'),
    run: (x) => ({ columns: ['الرقم', 'التاريخ', 'البند', 'المبلغ', 'البيان', 'طلبه'], rows: x.rows('expenses').filter(e => e.status === 'بانتظار الاعتماد').map(e => row([e.code, dmy(e.date), e.category, money(e.amount), e.details, e.requested_by], linkOf('expenses', e.code))), empty: 'لا توجد مصروفات بانتظار الاعتماد', note: x.mgr ? '' : 'تظهر لك مصروفاتك أنت فقط.', more: '#/expenses' }) },
  { id: 'requests', g: 'المهام والمصروفات', q: 'طلبات تغيير مورد مستنية قرار', kw: ['تغيير مورد', 'طلبات', 'طلب تغيير'], need: (x) => x.mgr,
    run: (x) => ({ columns: ['الطلب', 'الشاحنة', 'من', 'إلى', 'السبب', 'طلبه'], rows: x.rows('supplier_change_requests').filter(r => r.status === 'قيد المراجعة').map(r => row([r.code, `${r.truck} (${r.plate})`, r.old_name, r.new_name, r.reason, r.requested_by], '#/supplier_change_requests')), empty: 'لا توجد طلبات معلّقة' }) },
];

// ---------- 3) دليل الخطوات (ماذا أريد أن أفعل؟) ----------
// need(x) من يظهر له، steps(x) الخطوات، checks(x) تحذيرات أو متطلبات ناقصة من البيانات الحالية، go الزر الذي يفتح النموذج.
const clients = (x) => x.c.R.parties.filter(p => p.type.startsWith('عميل') && p.status !== 'غير نشط').length;
const ofType = (x, t) => x.c.R.parties.filter(p => p.type === t).length;
const G = [
  { id: 'new_lead', g: 'العملاء', t: 'أسجّل عميلًا محتملًا (ما زلنا نتفاوض معه)', kw: ['عميل محتمل', 'محتمل', 'تفاوض', 'فرصه'], need: (x) => x.can('leads', 'create'),
    steps: () => ['افتح صفحة "العملاء المحتملون" واضغط "+ جديد".', 'اكتب الاسم والتليفون واختر موظف السيلز المسؤول (إجباري).', 'اختر المصدر وعدد الشاحنات المتوقع شهرياً لو معروف.', 'بعد الحفظ، سجّل كل مكالمة أو زيارة بزر "تسجيل تواصل" من داخل بطاقته وحدد موعد المتابعة القادم.', 'غيّر "المرحلة" كل ما التفاوض يتقدم. لما يبقى عميل فعلي اضغط "تحويل إلى عميل".'],
    checks: (x) => x.c.R.employees.some(e => e.role === 'سيلز') ? [] : [{ warn: 'لا يوجد موظف وظيفته "سيلز" بعد، وهو مطلوب لتسجيل عميل محتمل.', link: '#/employees/new?role=' + encodeURIComponent('سيلز'), label: 'إضافة موظف سيلز' }], go: { label: 'فتح نموذج عميل محتمل جديد', link: '#/leads/new' } },
  { id: 'new_client', g: 'العملاء', t: 'أسجّل عميل فعلي', kw: ['عميل جديد', 'عميل', 'اسجل عميل', 'اضيف عميل'], need: (x) => x.can('parties', 'create'),
    steps: () => ['لو العميل مسجّل كعميل محتمل: افتح بطاقته من "العملاء المحتملون" واضغط "تحويل إلى عميل" (بياناته وسجل تواصله بيتنقلوا).', 'إذا كان عميلاً جديداً تماماً: افتح "العملاء" من قسم المبيعات واضغط "+ جديد".', 'اختر النوع: "عميل مباشر" أو "عميل باطن". النوع لا يتغير بعد الحفظ، والكود يُولَّد تلقائياً (CD أو CS).', 'اختر موظف المبيعات، وهو الذي سيظهر على كل عروض العميل وعملياته.', 'حد الائتمان ومدة السداد يحددهم المحاسب أو الإدارة.'],
    checks: () => [], go: { label: 'فتح نموذج عميل مباشر جديد', link: '#/clients/new?type=' + encodeURIComponent('عميل مباشر') } },
  { id: 'convert_lead', g: 'العملاء', t: 'أحوّل عميل محتمل لعميل فعلي', kw: ['تحويل', 'احول', 'يترحل', 'ترحيل'], need: (x) => x.can('leads', 'update') && x.can('parties', 'create'),
    steps: () => ['افتح "العملاء المحتملون" واضغط على العميل.', 'اضغط زر "تحويل إلى عميل" أسفل البطاقة.', 'اختر "عميل مباشر" أو "عميل باطن" واضغط "تحويل".', 'هياخد كود عميل جديد، وسجل تواصله كله يتنقل معاه، ومرحلته تبقى "تم الفوز".'],
    checks: (x) => { const open = x.rows('leads').filter(l => !M.CLOSED_STAGES.includes(l.stage)); return open.length ? open.slice(0, 5).map(l => ({ info: `${l.code} — ${l.name} (${l.stage})`, link: linkOf('leads', l.code), label: 'فتح' })) : [{ warn: 'لا يوجد عملاء محتملون مفتوحون حالياً.' }]; }, go: { label: 'فتح العملاء المحتملين', link: '#/leads' } },
  { id: 'log_contact', g: 'العملاء', t: 'أسجّل مكالمة أو متابعة مع عميل', kw: ['تواصل', 'مكالمه', 'متابعه', 'زياره', 'اتصلت', 'كلمت'], need: (x) => x.can('interactions', 'create'),
    steps: () => ['افتح العميل من "العملاء" (أو العميل المحتمل من صفحته).', 'اضغط "تسجيل تواصل".', 'اختر طريقة التواصل والموضوع والنتيجة، واكتب ملخص ما حدث (إلزامي).', 'حدّد «موعد المتابعة القادم» بالأزرار: غدًا، بعد ٣ أيام، بعد أسبوع. وهذا ما يجعل العميل يظهر في متابعات اليوم.'],
    checks: () => [], go: { label: 'فتح العملاء', link: '#/clients' } },
  { id: 'new_offer', g: 'العروض والعمليات', t: 'أعمل عرض سعر لعميل', kw: ['عرض سعر', 'عرض', 'تسعير', 'اسعر'], need: (x) => x.can('offers', 'create'),
    steps: () => ['افتح "العروض" واضغط "+ جديد".', 'اختر العميل (يجب أن يكون مسجَّلًا كعميل فعلي، لا محتملًا).', 'اكتب من وإلى، نوع البضاعة، الحمولة، وعدد الشاحنات المطلوبة.', 'اختار طريقة الحساب: بالوزن أو بالعدد أو إيجار يومي أو شهري أو مبلغ مقطوع للنقلة. في الحساب بالكمية اكتب الكمية المتفق عليها وسعر الوحدة، وسعر الشاحنة بيتحسب لوحده.', 'في المبلغ المقطوع اكتب سعر العميل للشاحنة، والإجمالي بيتحسب لوحده.', 'الحالة تبدأ "جديد". غيّرها مع التقدم: قيد التسعير ← مرسل للعميل ← تفاوض ← تم الاتفاق.'],
    checks: (x) => clients(x) ? [] : [{ warn: 'لا يوجد عملاء مسجّلون بعد. سجّل العميل أولاً.', link: '#/clients/new?type=' + encodeURIComponent('عميل مباشر'), label: 'تسجيل عميل' }], go: { label: 'فتح نموذج عرض جديد', link: '#/offers/new' } },
  { id: 'new_operation', g: 'العروض والعمليات', t: 'أفتح عملية تنفيذ (رحلة)', kw: ['عمليه', 'رحله', 'تنفيذ', 'افتح عمليه', 'تشغيل', 'احمل'], need: (x) => x.can('operations', 'create'),
    steps: () => ['يجب أن تُفتح العملية على عرض حالته «تم الاتفاق». فإن كان العرض في حالة أخرى فغيّر حالته أولًا.', 'افتح "أوامر الشغل" واضغط "إضافة سيارة وسائق" على أمر الشغل. بيانات الشحنة (الصنف، طريقة الحساب، الكمية المتفق عليها، العطلات) بتنزل على النقلة لوحدها.', 'اختر السائق أولًا (معتمد، ورخصته سارية، وليس في رحلة جارية). والسائق غير تابع لمورد ويُطلق مع أي شاحنة.', 'اختر الشاحنة: كل شاحنة بتظهر بالقاطرة والمقطورة المربوطة بيها (يجب أن يكون ترخيصها ساري ومش في عملية جارية تانية).', 'بعد التحميل سجّل الكمية الفعلية من صفحة النقلة. بتدخل الفاتورة بعد اعتماد مدير التشغيل أو مدير الحسابات.', 'سعر العميل وسعر المورد والمصاريف يدخلهم السيلز أو المحاسب.', 'عدد العمليات على العرض الواحد لا يزيد على عدد الشاحنات المطلوبة فيه.'],
    checks: (x) => { const out = []; const ready = x.rows('offers').filter(o => o.status === 'تم الاتفاق' && o.ops_count < (+o.trucks_needed || 1));
      if (!ready.length) out.push({ warn: 'لا يوجد عرض "تم الاتفاق" ينتظر تنفيذ. اعتمد العرض أولاً.', link: '#/offers', label: 'فتح العروض' }); else for (const o of ready.slice(0, 5)) out.push({ info: `${o.code} — ${o.client_name}: ${o.from_place || ''} ← ${o.to_place || ''} (منفّذ ${o.ops_count} من ${o.trucks_needed || 1})`, link: `#/operations/new?offer=${encodeURIComponent(o.code)}`, label: 'فتح عملية عليه' });
      const busy = new Set(x.c.R.operations.filter(o => ACTIVE.includes(o.status)).map(o => o.truck)); const free = x.c.R.trucks.filter(t => t.status === 'متاحة' && !busy.has(t.code) && t.license_status !== 'منتهي').length;
      if (!free) out.push({ warn: 'لا توجد شاحنة متاحة بترخيص ساري الآن.', link: '#/trucks', label: 'فتح الشاحنات' }); else out.push({ info: `شاحنات متاحة الآن: ${free}` });
      return out; }, go: { label: 'فتح نموذج عملية جديدة', link: '#/operations/new' } },
  { id: 'update_operation', g: 'العروض والعمليات', t: 'أحدّث حالة عملية أو أسجّل التسليم', kw: ['تسليم', 'اتسلمت', 'حاله العمليه', 'وصلت', 'تم التحميل', 'في الطريق'], need: (x) => x.can('operations', 'update'),
    steps: () => ['افتح "العمليات المنفذة" واضغط على العملية.', 'غيّر "حالة العملية": جاري التنفيذ ← تم التحميل ← في الطريق ← تم التسليم.', 'عند "تم التسليم" تاريخ التسليم بيتسجل لوحده لو سبته فاضي.', 'حدّد «تمت في الموعد؟» (نعم أو لا). وهذا ما يحتسب نسبة الالتزام للعميل والمورد.', 'بعد التسليم المحاسب يسجّل فاتورة العميل وفاتورة المورد على نفس العملية.'],
    checks: (x) => { const a = x.rows('operations').filter(o => ACTIVE.includes(o.status)); return a.length ? a.slice(0, 6).map(o => ({ info: `${o.code} — ${o.client_name} (${o.status})`, link: linkOf('operations', o.code), label: 'فتح' })) : [{ info: 'لا توجد عمليات جارية الآن.' }]; }, go: { label: 'فتح العمليات', link: '#/operations' } },
  { id: 'new_truck', g: 'الشاحنات والسائقين', t: 'أسجّل شاحنة', kw: ['شاحنه جديده', 'اسجل شاحنه', 'عربيه جديده', 'تريلا', 'اضيف شاحنه'], need: (x) => x.can('trucks', 'create'),
    steps: () => ['المورد يجب أن يكون مسجّل في "الموردين والملاك" الأول (نوع "مورد")، والمالك لو غير المورد (نوع "مالك فرد").', 'افتح "الشاحنات" واضغط "+ جديد" واختار نوع التسجيل: قاطرة فقط، شاحنة كاملة (قاطرة + مقطورة)، أو مقطورة فقط.', 'اكتب لوحة الرأس (لا تتكرر) والنوع. في الشاحنة الكاملة اضغط "إضافة مقطورة" واكتب لوحتها: بتاخد كود مقطورة تلقائي وتتربط بنفس القاطرة، وتقدر تفصلها بعدين.', 'إن كانت المقطورة مسجَّلة من قبل فاكتب كودها أو رقم لوحتها في خانة «المقطورة المرتبطة».', 'اختر المورد والمالك. المورد بعد الحفظ لا يتغير إلا بطلب توافق عليه الإدارة.', 'اختر موظف الأوبريشن المسؤول، وسجّل تواريخ انتهاء ترخيص الرأس والمقطورة والتأمين.', 'بعد الحفظ ارفع صور التراخيص من قسم "المرفقات" داخل الشاحنة.'],
    checks: (x) => { const out = []; if (!ofType(x, 'مورد')) out.push({ warn: 'لا يوجد مورد مسجّل.', link: '#/suppliers/new?type=' + encodeURIComponent('مورد'), label: 'تسجيل مورد' }); if (!x.c.R.employees.some(e => e.role === 'أوبريشن')) out.push({ warn: 'لا يوجد موظف وظيفته "أوبريشن".', link: '#/employees/new?role=' + encodeURIComponent('أوبريشن'), label: 'إضافة موظف' }); return out; }, go: { label: 'فتح نموذج شاحنة جديدة', link: '#/trucks/new' } },
  { id: 'new_driver', g: 'الشاحنات والسائقين', t: 'أسجّل سائق', kw: ['سائق', 'سواق', 'اسجل سائق', 'اضيف سائق'], need: (x) => x.can('drivers', 'create'),
    steps: () => ['افتح "السائقين" واضغط "+ جديد".', 'اكتب الاسم الرباعي والرقم القومي (١٤ رقمًا) والهاتف.', 'السائق سجل مستقل: لا يرتبط بمورد، ويُطلق مع أي شاحنة. والمركبات وحدها هي التي لها مورد.', 'سجّل رقم رخصة القيادة ودرجتها وتاريخ انتهائها.', 'ارفع صورة الرخصة والبطاقة من "المرفقات" داخل بطاقة السائق.'],
    checks: () => [], go: { label: 'فتح نموذج سائق جديد', link: '#/drivers/new' } },
  { id: 'new_supplier', g: 'الشاحنات والسائقين', t: 'أسجّل مورد أو مالك أو بروكر', kw: ['مورد', 'مالك', 'بروكر', 'سمسار', 'اسجل مورد'], need: (x) => x.can('parties', 'create'),
    steps: () => ['افتح "الموردين والملاك" واضغط "+ جديد".', 'اختر النوع: "مورد" أو "مالك فرد" أو "بروكر". الكود بيتولد حسب النوع (SP / OW / BR).', 'اكتب الاسم والتليفون والرقم القومي أو السجل التجاري.', 'للموردين: «تقييم التحمل والصبر» من ١ إلى ٥ يحدده من يتعامل معهم.'],
    checks: () => [], go: { label: 'فتح نموذج مورد جديد', link: '#/suppliers/new?type=' + encodeURIComponent('مورد') } },
  { id: 'change_supplier', g: 'الشاحنات والسائقين', t: 'أغيّر مورد شاحنة', kw: ['تغيير مورد', 'اغير مورد', 'غير مورد', 'اغير المورد', 'تغير مورد', 'نقل شاحنه'], need: (x) => x.can('supplier_change_requests', 'create'),
    steps: () => ['مورد الشاحنة لا يتغير مباشرة. يجب أن توافق الإدارة على الطلب.', 'افتح الشاحنة واضغط "طلب تغيير المورد"، أو من صفحة "طلبات تغيير المورد" اضغط "+ طلب جديد".', 'اختر المورد الجديد واكتب السبب.', 'مدير النظام أو المدير التنفيذي يوافق أو يرفض من نفس الصفحة.', 'الموافقة لا تتم والشاحنة في عملية جارية.'], checks: () => [], go: { label: 'فتح طلبات تغيير المورد', link: '#/supplier_change_requests' } },
  { id: 'invoice_client', g: 'الحسابات', t: 'أسجّل حساب نقلة (نولون وخصومات)', kw: ['فاتوره عميل', 'فاتوره', 'افوتر', 'فوتره', 'نولون', 'حساب نقله', 'عهده', 'عجز', 'خصم مكتب', 'بياتات', 'اكراميه', 'عموله'], need: (x) => x.can('operations', 'update') && x.fin,
    steps: () => ['يُحتسب مستحق النقلة تلقائيًا من بياناتها. ولا توجد فاتورة منفصلة.', 'افتح العملية من "العمليات المنفذة" واكتب "الوزن / العدد".', 'حساب العميل: نولون العميل، بياتات، رسوم طريق، عمولة ديزل. الإجمالي = الوزن × النولون + الباقي.', 'حساب المورد: نولون المورد، بياتات، رسوم طريق، إكرامية.', 'الخصومات لكل طرف لوحده: عهدة، خصم مكتب، عجز. القيمة النهائية = الإجمالي − الخصومات.', 'العمولة: للمقاول والمكتب فقط، مبلغ أو نسبة من النولون. الشركة والفرد عمولتهم من ضمن النولون.', 'الضريبة: الأسعار دائماً قبل الضريبة لكل العملاء. الحسابات تأكد إضافتها بعد الفاتورة النهائية من صندوق "ضريبة القيمة المضافة" في تبويب الحسابات، وبتتحسب على إجمالي الفاتورة.', 'تصنيف العميل ونسبة الضريبة بيتثبتوا على النقلة وقت إنشائها. تغيير تصنيف العميل بعدين يسري على النقلات الجديدة فقط.', 'ربحية النقلة = إجمالي العميل − إجمالي المورد − المصاريف الأخرى.'],
    checks: (x) => { const n = x.c.R.operations.filter(o => o._fin && o.c_rate == null).length; return n ? [{ warn: `نقلات اتسلّمت ولسه من غير نولون عميل: ${n}`, link: '#/operations', label: 'فتح العمليات' }] : []; }, go: { label: 'فتح العمليات', link: '#/operations' } },
  { id: 'collect', g: 'الحسابات', t: 'أسجّل تحصيل من عميل', kw: ['تحصيل', 'حصلت', 'حصلت فلوس', 'فلوس من عميل', 'دفع العميل', 'العميل دفع', 'استلمت فلوس', 'قبض'], need: (x) => x.can('ledger', 'create'),
    steps: () => ['افتح "الحسابات" واضغط "+ جديد" واختر النوع "تحصيل من عميل".', 'اختر العميل والعملية (لو التحصيل عن رحلة معينة).', 'اكتب المبلغ واختر طريقة الدفع (إجباري) واكتب مرجع التحويل أو رقم الشيك.', 'الرصيد والمتأخر وحالة الائتمان بيتحدثوا لوحدهم بعد الحفظ.'], checks: () => [], go: { label: 'فتح نموذج تحصيل', link: '#/ledger/new?type=' + encodeURIComponent('تحصيل من عميل') } },
  { id: 'pay_supplier', g: 'الحسابات', t: 'أسجّل دفعة لمورد', kw: ['سداد', 'دفعنا', 'فاتوره مورد', 'ادفع للمورد', 'سداد مورد', 'دفعه مورد', 'تسويه', 'اعتماد تسويه', 'صرف مورد'], need: (x) => x.can('ledger', 'create'),
    steps: () => ['لا يصبح المورد مستحقًا للصرف على النقلة إلا بعد ثلاثة أمور: تسليم الرحلة، ورفع إثبات التسليم، واعتماد التسوية من الحسابات.', 'الأوبريشن (أو السائق من تطبيقه) يرفع إثبات التسليم من مرفقات العملية، النوع "إثبات تسليم (POD)".', 'الحسابات تفتح العملية وتضغط "اعتماد تسوية المورد". بعدها حساب المورد على النقلة يتقفل.', 'لتسجيل الدفعة: افتح "الحسابات" واضغط "+ جديد" واختر "سداد لمورد"، واكتب المبلغ وطريقة الدفع (إجباري).', 'اختر العملية لو الدفعة خاصة بنقلة معينة، أو سيبها فاضية لو دفعة عامة على الحساب (بتتوزع على الأقدم).', 'المقدَّم الذي أخذه المورد قبل التسليم يُكتب في خانة «عهدة المورد» على النقلة، لا كدفعة.'],
    checks: (x) => { const R = x.c.R.operations; const rd = R.filter(o => o.settle_status === 'جاهز للتسوية').length, np = R.filter(o => o.settle_status === 'ناقص إثبات التسليم').length; return [rd ? { warn: `نقلات جاهزة لاعتماد التسوية: ${rd}`, link: '#/operations', label: 'فتح العمليات' } : null, np ? { warn: `نقلات اتسلّمت وناقصها إثبات التسليم: ${np}`, link: '#/operations', label: 'فتح العمليات' } : null].filter(Boolean); }, go: { label: 'تسجيل دفعة لمورد', link: '#/ledger/new?type=' + encodeURIComponent('سداد لمورد') } },
  { id: 'vat_tax', g: 'الحسابات', t: 'أأكد الضريبة على فاتورة وأسجّل سدادها', kw: ['ضريبه', 'الضريبه', 'ضرايب', 'الضرايب', 'قيمه مضافه', 'القيمه المضافه', 'سداد ضريبه', 'حساب الضريبه', 'اقرار ضريبي', 'تاكيد الضريبه'], need: (x) => x.finance,
    steps: () => ['الأسعار دائماً قبل الضريبة لكل العملاء. الضريبة اختيارية على كل فاتورة، وما بتدخلش أي حساب إلا بتأكيد الحسابات.', 'بعد الفاتورة النهائية (النقلة اتسلّمت والكمية الفعلية معتمدة): افتح النقلة، تبويب "الحسابات"، واضغط "تأكيد إضافة الضريبة" أو "بدون ضريبة".', 'الإيجار بفاتورة كل شهر: الضريبة بتتأكد على كل فاتورة إيجار لوحدها من صندوق "فواتير الإيجار".', 'الضريبة بتتحسب على إجمالي الفاتورة وتدخل كشف حساب العميل وحساب الضريبة من تاريخ التأكيد.', 'افتح «الضرائب» من قائمة الحسابات: الضريبة المؤكدة، والمسدَّد للمصلحة، والرصيد المستحق، والفواتير التي لم تُحدَّد بعد.', 'للسداد للمصلحة اضغط "+ سداد ضريبة": اختار الشهر واكتب المبلغ وطريقة الدفع ورقم الإقرار. السداد الغلط يلغيه مدير الحسابات بسبب.'],
    checks: (x) => { const d = require('./tax').account(); return [d.open.length ? { warn: `فواتير نهائية لم تتأكد ضريبتها: ${d.open.length}`, link: '#/tax', label: 'فتح الضرايب' } : null, d.totals.balance > 0 ? { warn: `ضريبة مستحقة للمصلحة: ${d.totals.balance} جنيه`, link: '#/tax', label: 'فتح الضرايب' } : null].filter(Boolean); }, go: { label: 'فتح الضرايب', link: '#/tax' } },
  { id: 'wht_tax', g: 'الحسابات', t: 'أسجّل ضريبة الخصم والتحصيل (من عميل أو على مورد)', kw: ['خصم وتحصيل', 'خصم ضريبي', 'خصم من المنبع', 'ضريبه الخصم', 'نموذج ٤١', 'شهاده خصم', 'توريد ضريبه', 'تحت حساب الضريبه'], need: (x) => x.finance,
    steps: () => ['افتح «الضرائب» من قائمة الحسابات. وفيها ٣ تبويبات: القيمة المضافة، وخصم وتحصيل من الموردين، وخصم العملاء من فواتيرنا.', 'العميل دفع الفاتورة ناقصة ضريبة الخصم: تبويب "خصم العملاء من فواتيرنا" ثم "+ تسجيل خصم ضريبي". اختار العميل والنقلة واكتب قيمة الفاتورة والنسبة ورقم شهادة الخصم.', 'المبلغ بينزل من رصيد العميل زي التحصيل، ويبقى رصيد لنا عند المصلحة لحد ما يتسوّى في الإقرار ("+ تسوية").', 'خصمنا ضريبة من مورد وقت السداد: تبويب "خصم وتحصيل من الموردين" ثم "+ تسجيل خصم ضريبي". المبلغ بينزل من رصيد المورد ويبقى مستحق علينا للمصلحة.', 'لما نورّد للمصلحة (كل ربع سنة): "+ توريد للمصلحة"، اختار الربع واكتب المبلغ وطريقة الدفع ورقم النموذج.', 'الخصم الضريبي قيد غير نقدي: لا يدخل الخزينة ولا طرق الدفع. والقيد الخطأ يُلغى بسبب من الصفحة نفسها.', 'النسب الافتراضية بتتحدد من الإعدادات حسب المحاسب القانوني، وتتغير على كل قيد.'],
    checks: (x) => { const d = require('./tax').account(); return d.wht_out.totals.balance > 0 ? [{ warn: `ضريبة خصم وتحصيل مستحقة التوريد للمصلحة: ${d.wht_out.totals.balance} جنيه`, link: '#/tax', label: 'فتح الضرايب' }] : []; }, go: { label: 'فتح الضرايب', link: '#/tax' } },
  { id: 'currency', g: 'الحسابات', t: 'أسجّل عملًا بعملة غير الجنيه (دولار، ريال...)', kw: ['عمله', 'عملات', 'دولار', 'ريال', 'يورو', 'درهم', 'عمله العموله', 'سعر الصرف'], need: (x) => x.fin && x.can('offers'),
    steps: () => ['في عرض السعر افتح "العملة (لو الحساب بغير الجنيه)" واختار عملة حساب العميل، وعملة حساب المورد لو مختلفة، وعملة العمولة لو مختلفة. سيبها فاضية لو الشغل بالجنيه.', 'تأخذ النقلة العملات من العرض. ويمكن للحسابات تغييرها من تبويب «الحسابات» في النقلة ما دام لا توجد عليها دفعات.', 'كل عملة رصيدها لوحدها من غير تحويل: كشف الحساب ودفتر اليومية والضرايب فيهم اختيار العملة فوق.', 'الدفعة على نقلة بتتسجل بعملة حسابها لوحدها. الدفعة على الحساب: اختار عملتها من خانة العملة.', 'العمولة التي بعملة غير عملة النقلة تُكتب مبلغًا (لا نسبة) ولها سطر وحده في كشف عملتها.', 'إن كان العميل بعملة والمورد بعملة أخرى: لا تُحتسب ربحية النقلة، لأن النظام لا يحمل سعر صرف.', 'لوحة التحكم أرقامها بالجنيه، وتحتها جدول "شغل بعملات أخرى". العملات نفسها بتتعدل من الإعدادات.'],
    checks: () => [], go: { label: 'فتح عرض سعر جديد', link: '#/offers/new' } },
  { id: 'void_entry', g: 'الحسابات', t: 'أصحّح أو ألغي قيدًا سُجّل بالخطأ', kw: ['الغاء قيد', 'الغي قيد', 'امسح قيد', 'حذف قيد', 'احذف دفعه', 'قيد غلط', 'تصحيح قيد', 'امسح دفعه', 'حذف فاتوره'], need: (x) => x.can('ledger', 'update'),
    steps: () => ['القيود المالية لا تُحذف ولا يتعدل مبلغها أو طرفها أو تاريخها بعد التسجيل.', 'إن كان هناك خطأ: افتح القيد من «الحسابات» واضغط «إلغاء القيد» واكتب السبب.', 'القيد الملغى يفضل ظاهر في السجل بحالة "ملغى" ومعاه السبب ومين لغاه، لكنه يخرج من كل الأرصدة.', 'بعدها سجّل قيد جديد بالبيانات الصح.', 'نفس الفكرة في المصروف المعتمد (زر "إلغاء المصروف") وفي العملية (الحالة "ملغاة" مع سبب الإلغاء).'], checks: () => [], go: { label: 'فتح الحسابات', link: '#/ledger' } },
  { id: 'negotiate', g: 'العملاء', t: 'أسجّل تفاوض على سعر عرض', kw: ['تفاوض', 'سعر العرض', 'تعديل السعر', 'العميل طلب تخفيض', 'تخفيض', 'عرض سعر', 'سجل التفاوض'], need: (x) => x.can('offers', 'update') && x.fin,
    steps: () => ['افتح العرض من "الطلبات والعروض".', 'لتغيير سعرنا: عدّل خانة "سعر العميل للشاحنة" واكتب "سبب تعديل السعر" واختر وسيلة التواصل، ثم احفظ.', 'إن رد العميل بسعر آخر: سجّله من «سجل التفاوض على السعر» أسفل النافذة نفسها (زر «تسجيل رد العميل»). وهذا لا يغيّر سعرنا.', 'كل سعر بيتسجل كنسخة مستقلة: مين، إمتى، السعر، السبب، وسيلة التواصل. ولا سعر بيتمسح.', 'لما الحالة تبقى "تم الاتفاق" السعر بيتعلّم "نهائي"، وبعدها تعديله للإدارة فقط.'], checks: () => [], go: { label: 'فتح الطلبات والعروض', link: '#/offers' } },
  { id: 'statement', g: 'الحسابات', t: 'أطلّع كشف حساب لطرف', kw: ['كشف حساب', 'كشف', 'حساب العميل', 'اطبع كشف'], need: (x) => x.finance || x.u.role === 'sales',
    steps: () => ['افتح "كشف حساب" واكتب كود الطرف أو اسمه.', 'هيظهر كل الفواتير والدفعات والرصيد بعد كل حركة وتواريخ الاستحقاق.', 'اضغط "طباعة / PDF" لحفظه أو إرساله للعميل.', 'يمكنك الوصول إليه أيضًا من زر «كشف الحساب» في صفحة الطرف.'], checks: () => [], go: { label: 'فتح كشف حساب', link: '#/statement' } },
  { id: 'new_expense', g: 'المهام والمصروفات', t: 'أسجّل مصروف عام', kw: ['مصروف', 'مصاريف', 'صرفت', 'ايجار', 'صيانه', 'وقود'], need: (x) => x.can('expenses', 'create'),
    steps: () => ['افتح "المصروفات العامة" واضغط "+ جديد".', 'اختر البند (إيجار، صيانة، وقود…) واكتب المبلغ والبيان.', 'لو المصروف صيانة لشاحنة معينة اختر الشاحنة.', 'بعد الحفظ ارفع صورة الإيصال من "المرفقات" داخل المصروف.', 'المصروف يفضل "بانتظار الاعتماد" لحد ما مدير النظام أو المدير التنفيذي يعتمده. المعتمد فقط بيتخصم من الربح.'], checks: () => [], go: { label: 'فتح نموذج مصروف جديد', link: '#/expenses/new' } },
  { id: 'approve_expense', g: 'المهام والمصروفات', t: 'أعتمد أو أرفض مصروف', kw: ['اعتمد مصروف', 'اعتماد مصروف', 'ارفض مصروف'], need: (x) => x.mgr,
    steps: () => ['افتح "المصروفات العامة". الرقم بجوار اسم الصفحة في القائمة هو عدد المصروفات المنتظرة.', 'اضغط على المصروف وراجع البيان والمرفقات.', 'اضغط "اعتماد المصروف"، أو "رفض" واكتب السبب.', 'بعد القرار المصروف لا يتعدل.'],
    checks: (x) => { const p = x.rows('expenses').filter(e => e.status === 'بانتظار الاعتماد'); return p.length ? p.slice(0, 6).map(e => ({ info: `${e.code} — ${e.category}: ${money(e.amount)} جنيه (${e.requested_by || ''})`, link: linkOf('expenses', e.code), label: 'فتح' })) : [{ info: 'لا توجد مصروفات بانتظار الاعتماد.' }]; }, go: { label: 'فتح المصروفات', link: '#/expenses' } },
  { id: 'new_task', g: 'المهام والمصروفات', t: 'أكلّف موظف بمهمة', kw: ['مهمه', 'اكلف', 'تكليف', 'مهمه جديده'], need: (x) => x.can('tasks', 'create'),
    steps: () => ['افتح "المهام" واضغط "+ جديد".', 'اكتب المهمة واختر الموظف المكلّف والموعد والأولوية.', 'إن أردت مراجعة العمل قبل إقفاله فاختر "تحتاج اعتماد بعد الإنهاء؟ = نعم".', 'في "كود مرتبط" اكتب كود العميل أو الشاحنة أو العملية، فتظهر المهمة في صفحة العميل.', 'الموظف هيشوفها في صفحة "المهام" عنده. يجب أن يكون حسابه مربوط بموظف من صفحة المستخدمين.'], checks: () => [], go: { label: 'فتح نموذج مهمة جديدة', link: '#/tasks/new' } },
  { id: 'finish_task', g: 'المهام والمصروفات', t: 'أنهي مهمة مطلوبة مني', kw: ['انهي', 'خلصت', 'انهاء مهمه', 'خلصت المهمه'], need: (x) => x.can('tasks'),
    steps: () => ['افتح "المهام" واضغط على المهمة.', 'اضغط "بدء التنفيذ" لما تبدأ.', 'وعندما تنتهي اضغط «إنهاء المهمة» واكتب ما تم.', 'لو المهمة محتاجة اعتماد هتروح لمن كلّفك، ولو رفضها هترجعلك بسبب الرفض.', 'تقدر ترفع إثبات (صورة أو ملف) من "المرفقات" داخل المهمة.'],
    checks: (x) => x.u.employee ? x.rows('tasks').filter(t => t.assignee === x.u.employee && ['جديدة', 'قيد التنفيذ'].includes(t.status)).slice(0, 6).map(t => ({ info: `${t.code} — ${t.title}${t.due ? ' (الموعد ' + dmy(t.due) + ')' : ''}`, link: linkOf('tasks', t.code), label: 'فتح' })) : [{ warn: 'حسابك غير مرتبط بموظف، فلا تظهر لك المهام المكلَّف بها. اطلب الربط من مدير النظام.' }], go: { label: 'فتح المهام', link: '#/tasks' } },
  { id: 'track', g: 'العروض والعمليات', t: 'أتابع شاحنة على الخريطة (تتبع مباشر)', kw: ['خريطه', 'خرائط', 'تتبع', 'موقع', 'لوكيشن', 'أين الشاحنة', 'gps', 'مكان الشاحنه'], need: (x) => x.can('operations', 'read'),
    steps: (x) => ['افتح "خريطة التتبع" من القائمة واختر الرحلة.', ...(x.can('operations', 'create') ? ['اضغط "إنشاء رابط للسائق" ثم "إرسال للسائق على واتساب".'] : ['رابط السائق بيبعته موظف الأوبريشن أو الإدارة.']), 'السائق يفتح الرابط على موبايله ويضغط "ابدأ مشاركة الموقع" ويسمح بالموقع، ويسيب الصفحة مفتوحة طول الرحلة.', 'تظهر الشاحنة على الخريطة عندك وعند العميل (إن كان مسموحًا له)، ويتحدّث الموقع كل ٢٠ ثانية.', 'لو ظهر "آخر موقع منذ…" يبقى السائق قفل الصفحة أو النت مقطوع: كلّمه يفتح الرابط آخر.', 'المشاركة تتوقف تلقائياً عندما تصبح حالة العملية "تم التسليم".'],
    checks: (x) => { const n = x.c.R.operations.filter(o => ['جاري التنفيذ', 'تم التحميل', 'في الطريق'].includes(o.status)).length; return [n ? { info: `يوجد ${n} رحلة جارية الآن.` } : { warn: 'لا توجد رحلات جارية الآن. والتتبع للرحلات الجارية فقط.' }]; }, go: { label: 'فتح خريطة التتبع', link: '#/tracking' } },
  { id: 'portal_account', g: 'العملاء', t: 'أعمل حساب دخول لعميل أو مورد (يتابع رحلاته بنفسه)', kw: ['حساب دخول', 'بوابه', 'دخول العميل', 'يدخل العميل', 'يتابع العميل', 'حساب عميل', 'حساب مورد'], need: (x) => x.mgr,
    steps: () => ['افتح "العملاء" (قسم المبيعات) أو "الموردين والملاك" واضغط على الطرف ثم "الصفحة الكاملة".', 'انزل لقسم "حسابات دخول الطرف (البوابة)" واضغط "+ حساب دخول".', 'اختر الصلاحيات: رؤية الحسابات والأسعار، تليفون السائق، وموقع الشاحنة على الخريطة.', 'هيظهر اسم المستخدم وكلمة مرور مؤقتة مرة واحدة: ابعتهم له بزر الواتساب.', 'الطرف يدخل من نفس رابط النظام، ويختار كلمة مرور خاصة بيه أول مرة.', 'كل طرف يرى رحلاته وبياناته وحدها. يمكنك تعطيل الحساب أو تغيير صلاحياته في أي وقت من المكان نفسه.'], checks: () => [], go: { label: 'فتح العملاء', link: '#/clients' } },
  { id: 'approvals', g: 'عام', t: 'أوافق على حساب جديد أو سجل معلّق', kw: ['موافقه', 'موافقات', 'اعتماد حساب', 'تفعيل حساب', 'معلق', 'طلب تسجيل', 'مستندات'], need: (x) => x.mgr,
    steps: () => ['افتح «الموافقات» من القائمة. والرقم بجوارها هو عدد من ينتظر قرارك.', 'طلبات إنشاء الحسابات: اضغط على الطلب، وافتح كل مستند، واضغط «اعتماد» أو «رفض» (مع السبب ليصلحه صاحبه).', 'يمكنك طلب مستند إضافي، أو إلغاء مستند لا تحتاجه.', 'لما كل المستندات تتعتمد، اختار النوع (والسيلز أو المورد أو الدور) واضغط "تفعيل الحساب". حسابه بيتحول للتطبيق لوحده.', 'السجلات المعلّقة (عميل، شاحنة، سائق، طلب، عملية): اضغط "موافقة" أو "رفض" من نفس الصفحة أو من داخل السجل.', 'أي أمر معلَّق لا يدخل في أي طلب أو عملية أو حساب حتى توافق.'], checks: () => [], go: { label: 'فتح الموافقات', link: '#/approvals' } },
  { id: 'why_pending', g: 'عام', t: 'لماذا السجل الذي أضفته مكتوب عليه بانتظار الموافقة؟', kw: ['بانتظار الموافقه', 'مستني موافقه', 'غير معتمد', 'لماذا معلّق', 'لا يتحرك'], need: (x) => !x.mgr,
    steps: () => ['أي عميل أو مورد أو شاحنة أو سائق أو طلب أو عملية بتضيفها بتروح للإدارة تراجعها الأول.', 'حتى توافق الإدارة: لن يُقبل السجل في أي طلب أو عملية، ولن تتحرك العملية من حالتها.', 'هتلاقي حالته في عمود "حالة الموافقة". لو اترفض هتلاقي السبب جوه السجل.', 'لو الموضوع مستعجل كلّم المدير يفتح صفحة "الموافقات".'], checks: () => [], go: null },
  { id: 'driver_account', g: 'الشاحنات والسائقين', t: 'أعمل حساب للسائق على تطبيق السائقين', kw: ['حساب سائق', 'تطبيق السائق', 'تطبيق السواق', 'باسورد السائق'], need: (x) => x.mgr || x.u.role === 'operations',
    steps: () => ['سجّل رقم موبايل السائق في بطاقته (وهو اسم المستخدم).', 'افتح بطاقة السائق من "السائقين" وانزل لقسم "حساب تطبيق السائق".', 'اضغط "إنشاء حساب للسائق". كلمة المرور المؤقتة بتظهر مرة واحدة: ابعتها له بزر الواتساب.', 'السائق يفتح تطبيق السائقين، يدخل برقمه، ويغيّر كلمة المرور.', 'في التطبيق هيشوف رحلته الحالية، يشارك موقعه، ويحدّث مراحل الرحلة بنفسه.', 'يستطيع السائق أيضًا إنشاء حسابه بنفسه من التطبيق، وأنت تربطه ببطاقته من «الموافقات».'], checks: () => [], go: { label: 'فتح السائقين', link: '#/drivers' } },
  { id: 'attach', g: 'عام', t: 'أرفع مستند (ترخيص، عقد، بوليصة، إيصال)', kw: ['مرفق', 'ارفع', 'مستند', 'صوره', 'ملف', 'بوليصه', 'عقد'], need: () => true,
    steps: () => ['افتح السجل الذي يخصه المستند: شاحنة، أو سائق، أو طرف، أو عملية، أو عرض، أو مصروف، أو مهمة.', 'انزل لقسم "المرفقات" أسفل البطاقة.', 'اختر نوع المستند، ثم "Choose File" واختر الملف، واضغط "رفع".', 'المسموح: PDF وصور وWord وExcel، حتى ٨ ميجابايت للملف.', 'اضغط على اسم الملف لفتحه، و"تنزيل" لحفظه.'], checks: () => [], go: null },
  { id: 'add_user', g: 'عام', t: 'أضيف مستخدم جديد للنظام', kw: ['مستخدم', 'يوزر', 'حساب جديد', 'صلاحيه', 'باسورد'], need: (x) => x.u.role === 'admin',
    steps: () => ['سجّل الشخص موظفًا أولًا من صفحة «الموظفين» (إن لم يكن مسجَّلًا).', 'افتح "المستخدمين" واضغط "+ مستخدم".', 'اكتب اسم المستخدم بالإنجليزية، واختر الدور (مبيعات، تشغيل، محاسب، مسؤول بيانات…). والدور هو الذي يحدد ما يراه وما يعدّله.', 'اكتب كلمة مرور مؤقتة (٨ أحرف على الأقل) واطلب منه تغييرها بعد أول دخول.', 'اختر «الموظف المرتبط» لتظهر مهامه في حسابه.'], checks: () => [], go: { label: 'فتح المستخدمين', link: '#/users' } },
  { id: 'sheet', g: 'عام', t: 'أحدّث جوجل شيت بآخر بيانات', kw: ['شيت', 'جوجل', 'اكسل', 'sheet'], need: () => true,
    steps: () => ['يتحدّث الشيت تلقائيًا من النظام كل ١٠ دقائق.', 'للتحديث فوراً: افتح الشيت ومن القائمة أعلاه اختر "نظام العمليات" ثم "تحديث الآن".', 'لا تكتب في تبويبات البيانات بالشيت. الإدخال من النظام فقط، وأي كتابة يدوية هناك تُستبدل.', 'الحسابات والأسعار والمهام والمصروفات لا تنزل في الشيت.'], checks: () => [], go: null },
];

// ---------- مطابقة سؤال مكتوب بالأسئلة والأدلة ----------
function score(item, n, title) {
  let s = 0, words = 0; const nt = norm(title).split(' ');
  for (const k of item.kw) { const nk = norm(k); if (n.includes(nk)) s += 10 + nk.length; }
  for (const w of n.split(' ')) if (w.length >= 4 && nt.includes(w)) { s += 4; words++; }
  return s >= 10 || words >= 2 ? Math.max(s, 10) : 0;   // لازم كلمة مفتاحية أو كلمتان كاملتان من العنوان، حتى لا تظهر مطابقات بعيدة
}
const HOWTO = ['كيف', 'ازاى', 'كيف', 'اعمل', 'اسجل', 'اضيف', 'افتح', 'اكلف', 'ارفع', 'اغير', 'احول', 'اطلع', 'أريد', 'عاوز', 'يحتاج', 'طريقه', 'خطوات'];

// ---------- p54h48: أسئلة تطبيق السائق وبوابة العملاء/الموردين (نفس المحرك، وبيانات صاحب الحساب بس) ----------
const drvOf = (u) => { try { return D.db.prepare('SELECT * FROM drivers WHERE code=?').get(String(u.party || '')) || null; } catch { return null; } };
const myOps = (code) => { try { return D.db.prepare('SELECT * FROM operations WHERE driver=?' + D.noTest('operations') + ' ORDER BY id DESC LIMIT 100').all(String(code || '')); } catch { return []; } };
const partyOps = (code) => { try { return D.db.prepare('SELECT * FROM operations WHERE (offer IN (SELECT code FROM offers WHERE client=?) OR truck IN (SELECT code FROM trucks WHERE supplier=?) OR COALESCE(supplier_snap,\'\')=?)' + D.noTest('operations') + ' ORDER BY id DESC LIMIT 100').all(String(code || ''), String(code || '')); } catch { return []; } };
const QD = [
  { id: 'd_ops_today', g: 'شغلي النهاردة', q: 'كام شحنة ليا النهاردة؟', kw: ['كام شحنه ليا', 'شحناتي النهارده', 'شغلي النهارده', 'رحلاتي'], need: (x) => x.u.role === 'driver',
    run: (x) => { const d = drvOf(x.u); if (!d) return { columns: [], rows: [], empty: 'لا يوجد سجل سائق مرتبط بحسابك — تواصل مع الإدارة لتربطه.' };
      const t = require('./dzday').today(); const L = myOps(d.code).filter(o => String(o.start_date || '').slice(0, 10) === t);
      return { columns: ['النقلة', 'العميل', 'من ← إلى', 'الحالة'], rows: L.map(o => row([o.code, o.client_name, `${o.from_place || ''} ← ${o.to_place || ''}`, o.status])), empty: 'لا شحنات لك اليوم', note: `عدد شحنات النهاردة ${L.length}` }; } },
  { id: 'd_docs', g: 'شغلي النهاردة', q: 'إيه المستندات الناقصة عندي؟', kw: ['مستندات ناقصه', 'ناقص عندي', 'مستنداتي', 'ورقي'], need: (x) => x.u.role === 'driver',
    run: (x) => { const d = drvOf(x.u); if (!d) return { columns: [], rows: [], empty: 'لا يوجد سجل سائق مرتبط بحسابك.' };
      const miss = [!/^\d{14}$/.test(String(d.national_id || '').trim()) && 'الرقم القومي (14 رقم)', !String(d.license_no || '').trim() && 'رقم رخصة القيادة', !d.license_exp && 'تاريخ انتهاء الرخصة'].filter(Boolean);
      let have = []; try { have = D.db.prepare("SELECT kind FROM attachments WHERE entity='drivers' AND ref_code=?").all(d.code).map(r => r.kind); } catch {}
      return { columns: ['المطلوب', 'الحالة'], rows: [...miss.map(k => row([k, 'ناقص'])), ...have.map(k => row([k, 'مرفوع']))], empty: 'لا نواقص في بياناتك ومستنداتك', note: miss.length ? `ناقص ${miss.length} — ارفعهم من «مستنداتي»` : `المرفوع ${have.length} مستند` }; } },
  { id: 'd_next', g: 'شغلي النهاردة', q: 'ما الخطوة التالية في الرحلة؟', kw: ['الخطوه اللي بعدها', 'ما الذي أفعله بعد ذلك', 'الخطوه الجايه', 'الخطوة التالية'], need: (x) => x.u.role === 'driver',
    run: (x) => { const d = drvOf(x.u); if (!d) return { columns: [], rows: [], empty: 'لا يوجد سجل سائق مرتبط بحسابك.' };
      const o = myOps(d.code).find(o => ACTIVE.includes(o.status)); if (!o) return { columns: [], rows: [], empty: 'لا توجد رحلة جارية الآن' };
      const step = o.status === 'جاري التنفيذ' ? 'اضغط «تم التحميل» لما تشيل الحمولة' : o.status === 'تم التحميل' ? 'اضغط «في الطريق» لما تتحرك' : 'ارفع إثبات التسليم (صورة) واضغط «تم التسليم»';
      return { columns: ['النقلة', 'الحالة', 'الخطوة التالية'], rows: [row([o.code, o.status, step])], empty: '' }; } },
  { id: 'd_client', g: 'شغلي النهاردة', q: 'رقم العميل إيه؟', kw: ['رقم العميل', 'تليفون العميل', 'كلم مين', 'نمره العميل'], need: (x) => x.u.role === 'driver',
    run: (x) => { const d = drvOf(x.u); const o = d ? myOps(d.code).find(o => ACTIVE.includes(o.status)) : null; if (!o) return { columns: [], rows: [], empty: 'لا توجد رحلة جارية لأستخرج منها بيانات العميل' };
      let p = null; try { p = D.db.prepare('SELECT name, phone, phone2 FROM parties WHERE 1=1' + D.noTest('parties') + ' AND code=?').get(String(o.client || '')); } catch {}
      return p ? { columns: ['العميل', 'الموبايل', 'موبايل تاني'], rows: [row([p.name, p.phone, p.phone2 || ''])], empty: '' }
               : { columns: [], rows: [], empty: 'لا توجد بيانات هاتف مسجَّلة لهذا العميل — تواصل مع التشغيل' }; } },
  { id: 'd_place_docs', g: 'شغلي النهاردة', q: 'إيه التصاريح المطلوبة لمكان التحميل بتاعي؟', kw: ['التصاريح', 'تصاريح المكان', 'مستندات المكان', 'مكان التحميل'], need: (x) => x.u.role === 'driver',   // p54h49
    run: (x) => { const d = drvOf(x.u); const o = d ? myOps(d.code).find(o => ACTIVE.includes(o.status)) : null;
      const code = o && o.from_place_id ? String(o.from_place_id) : ''; if (!code) return { columns: [], rows: [], empty: 'لا مكان تحميل مسجل على رحلتك الحالية' };
      const p = PLC.placeOf(code); if (!p) return { columns: [], rows: [], empty: 'المكان غير مسجَّل في الأماكن' };
      const docs = PLC.docsOf(code);
      return { columns: ['المستند', 'الرقم', 'ينتهي', 'الحالة'], rows: docs.map(dd => row([dd.kind || '', dd.number || '', dmy(dd.expires_at), dd.state])), empty: 'المكان مفيهوش مستندات مسجلة — كلّم المكتب', note: p.name || code }; } },
  { id: 'd_license', g: 'شغلي النهاردة', q: 'كام يوم باقي على الترخيص؟', kw: ['الترخيص', 'الرخصه', 'باقي كام يوم', 'انتهاء الرخصه'], need: (x) => x.u.role === 'driver',
    run: (x) => { const d = drvOf(x.u); if (!d || !d.license_exp) return { columns: [], rows: [], empty: 'لا يوجد تاريخ انتهاء رخصة مسجَّل — تواصل مع الإدارة.' };
      const days = Math.round((Date.parse(String(d.license_exp).slice(0, 10)) - Date.parse(require('./cairoday').todayISO())) / 86400000);
      return { columns: ['انتهاء الرخصة', 'الباقي'], rows: [row([dmy(d.license_exp), days >= 0 ? `${days} يوم` : `منتهية من ${Math.abs(days)} يوم`])], empty: '', note: days < 0 ? 'الرخصة منتهية — لازم تجديد قبل أي رحلة' : null }; } },
];
const QP = [
  { id: 'p_shipment', g: 'شحناتي', q: 'شحنتي فين دلوقتي؟', kw: ['شحنتي فين', 'فين الشحنه', 'وصلت فين', 'شحنتى'], need: (x) => x.u.role === 'portal',
    run: (x) => { const L = partyOps(x.u.party); const act = L.filter(o => ACTIVE.includes(o.status)); const pick = act.length ? act : L.slice(0, 5);
      return { columns: ['النقلة', 'من ← إلى', 'الحالة', 'آخر تحديث'], rows: pick.map(o => row([o.code, `${o.from_place || ''} ← ${o.to_place || ''}`, o.status, dmy(String(o.updated_at || o.created_at || '').slice(0, 10))], '#/shipment/' + encodeURIComponent(o.code))), empty: 'لا شحنات على حسابك' }; } },
  { id: 'p_lastupd', g: 'شحناتي', q: 'إمتى آخر تحديث للشحنة؟', kw: ['اخر تحديث', 'آخر حركة', 'اتحدثت امتي'], need: (x) => x.u.role === 'portal',
    run: (x) => { const L = partyOps(x.u.party); const o = L.find(o => ACTIVE.includes(o.status)); if (!o) return { columns: [], rows: [], empty: 'لا توجد شحنة جارية على حسابك الآن' };
      return { columns: ['النقلة', 'الحالة', 'آخر تحديث'], rows: [row([o.code, o.status, dmy(String(o.updated_at || o.created_at || '').slice(0, 10))], '#/shipment/' + encodeURIComponent(o.code))], empty: '' }; } },
  { id: 'p_invoices', g: 'حسابي', q: 'كام فاتورة عليّ؟', kw: ['فاتوره', 'فواتير', 'مستحقات', 'عليا كام'], need: (x) => x.u.role === 'portal',
    run: (x) => { const L = partyOps(x.u.party).filter(o => o.approval === 'معتمد' && o.settled !== 'نعم');
      return { columns: ['النقلة', 'الحالة', 'القيمة'], rows: L.map(o => row([o.code, o.status, money(o.c_total)], '#/shipment/' + encodeURIComponent(o.code))), empty: 'لا توجد فواتير مفتوحة على حسابك', note: L.length ? `عدد الفواتير المفتوحة ${L.length} — التفاصيل في شاشة حسابي` : null }; } },
  { id: 'p_docs', g: 'حسابي', q: 'إيه المستندات الناقصة مني؟', kw: ['مستندات ناقصه', 'ناقص مني', 'مستنداتي', 'ورقي'], need: (x) => x.u.role === 'portal',
    run: (x) => { let have = []; try { have = D.db.prepare("SELECT DISTINCT kind FROM attachments WHERE entity='parties' AND ref_code=?").all(String(x.u.party || '')).map(r => r.kind); } catch {}
      return { columns: ['المستند', 'الحالة'], rows: have.map(k => row([k, 'مرفوع'])), empty: 'لا مستندات مرفوعة على حسابك — ارفعها من شاشة حسابي', note: `المرفوع ${have.length} مستند` }; } },
];
const GD = [
  { id: 'd_share', g: 'شغلي النهاردة', t: 'أشارك موقعي في الرحلة', kw: ['شارك موقعي', 'مشاركه الموقع', 'اللوكيشن'], need: (x) => x.u.role === 'driver',
    steps: () => ['افتح الرحلة الجارية من الشاشة الرئيسية.', 'اضغط «ابدأ مشاركة الموقع» ووافق على إذن الموقع.', 'سيب الصفحة مفتوحة طول الرحلة — لو قفلتها المشاركة بتقف.', 'المشاركة بتقف لوحدها لما الرحلة تتسلم.'], checks: () => [], go: { label: 'فتح رحلتي', link: '#/home' } },
  { id: 'd_pod', g: 'شغلي النهاردة', t: 'أرفع إثبات التسليم', kw: ['اثبات التسليم', 'pod', 'صورة التسليم', 'استلام'], need: (x) => x.u.role === 'driver',
    steps: () => ['افتح الرحلة من الشاشة الرئيسية.', 'اضغط «رفع إثبات التسليم» وصوّر الورقة الموقّعة.', 'بعد الرفع اضغط «تم التسليم».', 'إن كانت الصورة غير واضحة فسيرفضها التشغيل وترفع غيرها.'], checks: () => [], go: { label: 'فتح رحلتي', link: '#/home' } },
];
const GP = [
  { id: 'p_track', g: 'شحناتي', t: 'أتابع شحنتي على الخريطة', kw: ['اتابع', 'الخريطه', 'أين الشاحنة', 'تتبع'], need: (x) => x.u.role === 'portal',
    steps: () => ['افتح «شحناتي» واختار الشحنة.', 'اضغط «تتبع» لو الشركة مفعّلة مشاركة الموقع ليك.', 'الموقع بيتحدّث كل دقيقة تقريبًا.'], checks: () => [], go: { label: 'فتح شحناتي', link: '#/home' } },
];
const allQs = (x) => [...Q, ...(x.u.role === 'driver' ? QD : []), ...(x.u.role === 'portal' ? QP : [])];
const allGs = (x) => [...G, ...(x.u.role === 'driver' ? GD : []), ...(x.u.role === 'portal' ? GP : [])];
function menu(x) {
  const qs = allQs(x), gs = allGs(x);   // p54h48
  return { questions: qs.filter(q => q.need(x)).map(q => ({ id: q.id, q: q.q, group: q.g })), guides: gs.filter(g => g.need(x)).map(g => ({ id: g.id, title: g.t, group: g.g })) };
}
function answer(x, id) {
  const q = allQs(x).find(i => i.id === id); if (!q || !q.need(x)) return null;   // p54h48: البحث في أسئلة الدور
  const r = q.run(x); const total = r.rows.length;
  return { id: q.id, title: q.q, columns: r.columns, rows: r.rows.slice(0, 60), total, empty: r.empty || 'لا يوجد', note: r.note || '', more: r.more || null };
}
function guide(x, id) {
  const g = allGs(x).find(i => i.id === id); if (!g || !g.need(x)) return null;   // p54h48: البحث في أدلة الدور
  return { id: g.id, title: g.t, steps: g.steps(x), checks: g.checks(x), go: g.go };
}
function ask(x, text) {
  const n = norm(text); if (!n) return { questions: [], guides: [], results: [] };
  const how = HOWTO.some(w => n.split(' ').some(t => t === w || t.startsWith(w)));
  const rank = (list, title, bonus) => list.filter(i => i.need(x)).map(i => ({ i, s: score(i, n, title(i)) + (bonus && score(i, n, title(i)) ? bonus : 0) })).filter(r => r.s >= 10).sort((a, b) => b.s - a.s).slice(0, 4);
  const qs = rank(allQs(x), i => i.q, how ? 0 : 6), gs = rank(allGs(x), i => i.t, how ? 12 : 0);   // p54h48
  const questions = qs.map(r => ({ id: r.i.id, q: r.i.q, score: r.s })), guides = gs.map(r => ({ id: r.i.id, title: r.i.t, score: r.s })), results = search(x, text);
  const unknown = !questions.length && !guides.length && !results.length;   // p54h47: لم يُفهم → أقرب 3 أسئلة متاحة له
  return { how, unknown, questions: unknown ? allQs(x).filter(q => q.need(x)).slice(0, 3).map(q => ({ id: q.id, q: q.q })) : questions, guides, results };
}

async function route(ctx) {
  // UJ-AI-4 · 5 · 6.1 · 7 · 8: كل مسارات /api/assist بقت في assist2.js فوق نفس المحرك ده —
  // إجراءات بمعاينة وتأكيد، تقرير لكل دور، حدود أسئلة/إجراءات، سجل محادثات، ومصدر لكل إجابة.
  if (!ctx.p || ctx.p[0] !== 'assist') return false;
  const x = ctxOf(ctx.u, ctx);
  const api = { menu: () => menu(x), ask: (t) => ask(x, t), answer: (id) => answer(x, id), guide: (id) => guide(x, id), questions: () => allQs(x) };
  return require('./assist2').route(Object.assign({}, ctx, { x, api }));
}
module.exports = { route, norm, search, ask, menu, answer, guide, ctxOf };
