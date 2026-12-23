// reqquote.js — «طلب عرض» (غير ملزم) — موديول مستقل، لا داخل portal.js
// قرار محمد 2026-12-10 (88092791 عبر Main): تلات أنواع طلب —
//   نقلة واحدة (موجود) · طلب عرض (جديد: العميل لا يعرف السعر، العرض له مدة صلاحية ولا يلزمه) · عقد مفتوح (التزام بكمية/مدة)
// التخزين: نفس جدول client_contracts بكنوع kind='quote' — حتى تراه شاشة تسعير العقود الخاصة بالعمليات وتسعّره من غير عمل جديد.
const D = require('./db');
const K = require('./compute');

try { D.db.exec('ALTER TABLE client_contracts ADD COLUMN valid_until TEXT'); } catch (e) {}
try { D.db.exec('ALTER TABLE client_contracts ADD COLUMN decided_at TEXT'); } catch (e) {}

const COLS = 'id,from_place,to_place,cargo,quantities,trucks_count,truck_type,notes,status,price,price_cur,price_note,price_by,price_at,valid_until,decided_at,created_at';
const today = () => (K.todayISO ? K.todayISO() : require('./dzday').today());

// CLIENT-DOCS-GATE — أمر-٢٥٣ (قرار محمد): أوراق العميل إجبارية قبل أي طلب نقل.
// نفس نوع docs.js — نوع واحد بيغطي الفرد والشركة: 'بطاقة / سجل تجاري'.
const CLIENT_DOC_KINDS = ['بطاقة / سجل تجاري', 'بطاقة الرقم القومي', 'السجل التجاري'];
const CLIENT_DOC_MSG = 'قبل أي طلب نقل لازم تكون أوراقك مرفوعة على حسابك: بطاقة الرقم القومي للأفراد أو السجل التجاري للشركات. ارفعها من صفحة المستندات ثم أعد المحاولة.';
function hasClientDoc(code) {
  const ph = CLIENT_DOC_KINDS.map(() => '?').join(',');
  const r = D.db.prepare(`SELECT id FROM attachments WHERE entity='parties' AND ref_code=? AND kind IN (${ph}) ORDER BY id DESC LIMIT 1`).get(String(code), ...CLIENT_DOC_KINDS);
  return !!r;
}
function assertClientDocs(x, bad) {
  if (!hasClientDoc(x.p.code)) throw bad(CLIENT_DOC_MSG);
}


function view(r) {
  const expired = !!(r.valid_until && String(r.valid_until) < today());
  return {
    id: r.id, from_place: r.from_place || '', to_place: r.to_place || '', cargo: r.cargo || '',
    quantities: r.quantities || '', trucks_count: r.trucks_count || null, truck_type: r.truck_type || '',
    notes: r.notes || '', status: r.status || '', price: r.price ?? null, price_cur: r.price_cur || 'EGP',
    price_note: r.price_note || '', price_by: r.price_by || '', price_at: r.price_at || null,
    valid_until: r.valid_until || null, decided_at: r.decided_at || null, created_at: r.created_at,
    priced: r.price != null, expired, binding: false, can_order: r.price != null && !expired && !r.decided_at
  };
}

function listOf(code) {
  try { return D.db.prepare(`SELECT ${COLS} FROM client_contracts WHERE party_code=? AND kind='quote' ORDER BY id DESC LIMIT 50`).all(String(code)).map(view); } catch (e) { return []; }
}

function serve(p, method, c) {
  const { u, b, send, bad, nf, forbid, context } = c;
  if (p[1] !== 'quote-req') return false;
  const x = context(u); if (!x) throw nf('الطرف المرتبط بالحساب غير موجود');
  if (x.kind !== 'client') throw forbid('طلبات العروض للعملاء بس');
  const code = x.p.code;

  if (method === 'GET' && !p[2]) return send(c.res, 200, { quotes: listOf(code) }), true;

  if (method === 'POST' && p[2] && p[3] === 'cancel') {
    const row = D.db.prepare("SELECT * FROM client_contracts WHERE id=? AND party_code=? AND kind='quote'").get(+p[2], code);
    if (!row) throw nf('طلب العرض غير موجود');
    if (row.decided_at) throw bad('طلب العرض نُفّذ بالفعل — ولا يُلغى');
    D.db.prepare("UPDATE client_contracts SET status='ملغي', decided_at=? WHERE id=?").run(D.now(), row.id);
    D.audit(u.username, 'quote_req_cancel', 'client_contracts', String(row.id));
    return send(c.res, 200, { ok: true, quotes: listOf(code) }), true;
  }

  if (method === 'POST' && p[2] && p[3] === 'order') {   // تحويل العرض لطلب نقل بالسعر المعروض (هنا بس بيبقى ملزم)
    const row = D.db.prepare("SELECT * FROM client_contracts WHERE id=? AND party_code=? AND kind='quote'").get(+p[2], code);
    if (!row) throw nf('طلب العرض غير موجود');
    if (row.price == null) throw bad('العرض لم يُسعَّر بعد — انتظر تسعير العمليات');
    if (row.valid_until && String(row.valid_until) < today()) throw bad('مدة صلاحية العرض خلصت. اطلب عرض جديد.');
    if (row.decided_at) throw bad('طلب العرض نُفّذ بالفعل');
    if (!x.perms.request) throw forbid('حسابك لا يملك صلاحية طلب نقل. تواصل مع الشخص المفوَّض في مؤسستك.');
    assertClientDocs(x, bad);   // CLIENT-DOCS-GATE: مفيش تحويل لعرض من غير أوراق
    const offer = D.insert('offers', {
      date: today(), client: code, from_place: row.from_place, to_place: row.to_place,
      cargo: row.cargo || null, truck_type: row.truck_type || null,
      tons: Number(b && b.tons) > 0 ? Number(b.tons) : null,
      trucks_needed: Math.max(1, Number(b && b.trucks_needed) || 1),
      status: 'جديد', source: 'تطبيق',
      notes: 'من عرض سعر #' + row.id + ' — سعر معروض ' + row.price + ' ' + (row.price_cur || 'EGP')
    }, u.username);
    D.db.prepare('UPDATE client_contracts SET decided_at=? WHERE id=?').run(D.now(), row.id);
    D.audit(u.username, 'quote_req_order', 'client_contracts', String(row.id), { offer });
    return send(c.res, 200, { ok: true, code: offer, quotes: listOf(code) }), true;
  }

  if (method === 'POST' && !p[2]) {   // إنشاء طلب عرض جديد
    if (!x.perms.request) throw forbid('حسابك لا يملك صلاحية طلب نقل. تواصل مع الشخص المفوَّض في مؤسستك.');
    assertClientDocs(x, bad);   // CLIENT-DOCS-GATE: مفيش طلب عرض من غير أوراق
    const cl = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 200);
    const from = cl(b.from_place, 120), to = cl(b.to_place, 120);
    if (!from || !to) throw bad('اكتب المسار: مكان التحميل ومكان التسليم');
    const cargo = cl(b.cargo, 120);
    const tons = Number(b.tons) > 0 ? Number(b.tons) : null;
    const trucks = Math.max(1, Number(b.trucks_needed) || 1);
    const qty = cl(b.quantities, 80) || (tons ? tons + ' طن' : '');
    if (listOf(code).filter(q => !q.decided_at && q.status !== 'ملغي').length >= 10) throw bad('عندك ١٠ طلبات عروض مفتوحة. استنى الردود الأول.');
    require('./clienttrucktypes').assertClientTruckType(b.truck_type, bad);   // CLIENT-TRUCK-TYPES-SERVER-GUARD — طلب عرض جديد برضه
    const info = D.db.prepare("INSERT INTO client_contracts (party_code,kind,from_place,to_place,cargo,quantities,trucks_count,truck_type,notes,status,price,price_cur,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,NULL,NULL,?)")
      .run(code, 'quote', from, to, cargo, qty, trucks, cl(b.truck_type, 60), cl(b.notes, 300), 'قيد التسعير', D.now());
    D.audit(u.username, 'quote_req_create', 'client_contracts', String(info.lastInsertRowid), { from, to });
    return send(c.res, 200, { ok: true, id: Number(info.lastInsertRowid), quotes: listOf(code) }), true;
  }
  return false;
}

module.exports = { serve, listOf, view, hasClientDoc, assertClientDocs };
