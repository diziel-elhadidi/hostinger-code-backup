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

// CLIENT-DOCS-GATE (أمر-٢٦٧): بوابة أوراق العميل — بقت تعرف نوع العميل.
//   فرد  = بطاقة الرقم القومي (أو النوع المدمج 'بطاقة / سجل تجاري')
//   شركة = السجل التجاري **و** البطاقة — الاتنين، مش واحد بدل التاني
//   نوع مش مسجّل ⇒ رفض برسالة بتقول المطلوب
// DOC-UPLOAD-MISSING-15 (١ يناير ٢٠٢٧): شاشة «مستنداتي» في تطبيق العميل بتحفظ المستند بالنوع الرسمي من
//   docreqs.TYPES = «بطاقة الرقم القومي للمسؤول»، والبوابة كانت بتقبل «بطاقة الرقم القومي» بس ⇒ العميل يرفع
//   ومستنده يتخزن، والبوابة تفضل تقول «ناقص» — يعني مفيش أول طلب حقيقي يقدر يعدي. البوابة بتقبل كل الأسماء
//   اللي docreqs بيعرّفها لنفس النوع (ALIASES) عشان المصدر يفضل واحد والمطابقة تشتغل بالاسمين.
const ID_KINDS = ['بطاقة الرقم القومي', 'بطاقة الرقم القومي للمسؤول', 'الرقم القومي', 'بطاقة / سجل تجاري'];
const REG_KINDS = ['السجل التجاري', 'سجل تجاري'];
const TAX_KINDS = ['البطاقة الضريبية', 'بطاقة ضريبية'];
const DOC_APPROVED = 'معتمد';

function clientClass(code) {
  // العمود مش موجود في بعض القواعد الحية (في schema.sql بس محتاج ترقية) — الغياب = «مش مسجّل» ⇒ رفض
  let has = false;
  try { has = D.db.prepare('PRAGMA table_info(parties)').all().some((c) => c.name === 'client_class'); } catch (e) { has = false; }
  const cols = has ? 'client_class, type, name' : 'type, name';
  const r = D.db.prepare('SELECT ' + cols + ' FROM parties WHERE code=?').get(String(code));
  if (!r) return { kind: null, why: 'العميل مش موجود' };
  if (!has) return { kind: null, why: 'حقل نوع العميل (فرد/شركة) لسه مش متسجل في قاعدة البيانات' };
  const cls = String(r.client_class || '').trim();
  if (!cls) return { kind: null, why: 'نوع العميل (فرد/شركة) مش مسجّل على حسابه' };
  if (/شرك|مؤسس|مصنع|مقاول|مكتب|JSC/i.test(cls)) return { kind: 'company', why: '' };
  if (/فرد|شخص/i.test(cls)) return { kind: 'person', why: '' };
  return { kind: null, why: 'نوع العميل «' + cls + '» مش معروف — لازم يتحدد فرد أو شركة' };
}

function clientDocs(code) {
  const rows = D.db.prepare("SELECT id, kind, COALESCE(review,'') AS review FROM attachments WHERE entity='parties' AND ref_code=?").all(String(code));
  // DOC-KIND-MISMATCH (٢ يناير ٢٠٢٧): المقارنة بالتطبيع (attachkinds — مصدر واحد) بدل المطابقة الحرفية.
  const _AK = require('./attachkinds'); const _ck = (x) => _AK.canonKind(x, null) || String(x || '');
  const _hit = (kinds, r) => kinds.some((k) => _ck(k) === _ck(r.kind));
  const has = (kinds) => rows.some((r) => _hit(kinds, r));
  const approved = (kinds) => rows.some((r) => _hit(kinds, r) && String(r.review) === DOC_APPROVED);
  const cc = clientClass(code);
  // ٢٦ ديسمبر ٢٠٢٦ (قرار محمد): قايمة المطلوب من مصدر واحد — idverify.requirements — مش قايمة تالتة هنا.
  //   فرد = بطاقة الرقم القومي · شركة = السجل التجاري + البطاقة الضريبية (زي meta.js وidverify).
  const IV = require('./idverify');
  const need = cc.kind ? IV.requirements('client', cc.kind === 'company' ? 'شركة' : 'فرد') : [];
  const matchOf = (k) => (k === IV.NID ? ID_KINDS : (k === IV.CR ? REG_KINDS : (k === IV.TAX ? TAX_KINDS : [k])));
  const missing = need.filter((n) => !has(matchOf(n)));
  const unapproved = need.filter((n) => has(matchOf(n)) && !approved(matchOf(n)));
  return { kind: cc.kind, why: cc.why, need, missing, unapproved, ok: cc.kind !== null && missing.length === 0 };
}

// ORDER-SUBMIT-BLOCKED-BY-DOCS (٣١ ديسمبر ٢٠٢٦، أمر main): الرسالة كانت بتوقف عند أول ناقص —
// نوع الحساب لو مش مسجّل بيحجب كل حاجة بعده، فالعميل يعرف ناقص واحد كل مرة ويسيب الطلب.
// دلوقتي الرسالة بتجمّع **كل** اللي ناقص مرة واحدة: نوع الحساب + المستندات الناقصة + المرفوعة اللي لسه
// مش معتمدة + المطلوب في الحالتين لو النوع نفسه مش معروف.
function msgMissing(code, d) {
  const IV = (() => { try { return require('./idverify'); } catch (e) { return null; } })();
  const parts = [];
  if (!d.kind) parts.push('نوع الحساب (فرد أو شركة) مش متسجل على بياناتك' + (d.why ? ' — ' + d.why : ''));
  if (d.missing && d.missing.length) parts.push('مستندات ناقصة: ' + d.missing.join('، '));
  if (d.unapproved && d.unapproved.length) parts.push('مستندات مرفوعة ولسه مش معتمدة: ' + d.unapproved.join('، '));
  if (!d.kind && IV && IV.requirements) {
    const forP = IV.requirements('client', 'فرد') || [], forC = IV.requirements('client', 'شركة') || [];
    parts.push('المطلوب حسب نوعك: فرد = ' + forP.join(' + ') + ' · شركة = ' + forC.join(' + '));
  }
  if (!parts.length) return 'قبل أي طلب نقل لازم تكون أوراقك مرفوعة ومكتملة.';
  // CLIENT-DOCS-GATE-NEEDS-APPROVAL-MESSAGE (٢ يناير ٢٠٢٧): لما الورق مكتمل والفرق بس إنه **مستني اعتماد**،
  //   الرسالة القديمة كانت تقول «ارفعها… وأعد المحاولة» — والعميل يرفع تاني وهو رافع أصلًا. بقى يقول
  //   إن التمام مش كفاية، وإن الاعتماد من موظف المكتب (المستندات أو التشغيل) وبعده بيكمل لوحده.
  const _needsApproval = !!(d.unapproved && d.unapproved.length);
  const _tail = _needsApproval
    ? ' الورق مكتمل — الناقص هو اعتماد موظف المكتب للمستندات (موظف المستندات أو التشغيل). بعد الاعتماد الطلب بيكمل من غير ما ترفع حاجة تانية.'
    : ' ارفعها من صفحة المستندات وحدّد نوع الحساب لو ناقص، ثم أعد المحاولة.';
  return 'قبل أي طلب نقل لازم تكتمل كل دي مرة واحدة: ' + parts.join(' · ') + '.' + _tail;
}

function assertClientDocs(x, bad) {
  const d = clientDocs(x.p.code);
  if (!d.ok) throw bad(msgMissing(x.p.code, d));
}

// بوابة الإسناد: مفيش إسناد عربية/سواق قبل ما موظف يعتمد الورق
function assertClientDocsApproved(code, bad) {
  const d = clientDocs(code);
  if (!d.ok) throw bad(msgMissing(code, d));
  if (d.unapproved.length) {
    throw bad('أوراق العميل مستنية اعتماد موظف التشغيل: ' + d.unapproved.join('، ') + '. مفيش إسناد عربية أو سواق قبل الاعتماد.');
  }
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
  if (x.kind !== 'client') throw forbid('طلبات العروض للعملاء فقط');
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
    require('./createguard').guard(code, u, b || {}, { value: Number(row.price) || 0, where: 'reqquote.order' });   // CREATE-GUARD-PATHS: العرض المسعّر ده بيبقى ملزم
    const offer = D.insert('offers', {
      date: today(), client: code, from_place: row.from_place, to_place: row.to_place,
      cargo: row.cargo || null, truck_type: row.truck_type || null,
      tons: Number(b && b.tons) > 0 ? Number(b.tons) : null,
      trucks_needed: Math.max(1, Number(b && b.trucks_needed) || 1),
      status: 'جديد', source: 'تطبيق',
      notes: 'من عرض سعر #' + row.id + ' — سعر معروض ' + row.price + ' ' + (row.price_cur || 'EGP')
    }, u.username);
    try { require('./orgteam').stampRole(offer, 'client', code); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'reqquote.js:stampRole' }); } catch (e2) {} }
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

module.exports = { serve, listOf, view, clientDocs, clientClass, assertClientDocs, assertClientDocsApproved, msgMissing };   // msgMissing: عشان نص الرسالة يتحاكم بتيست
