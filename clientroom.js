'use strict';
/* ============================================================================
   clientroom.js — شاشة العميل (بند محمد 2026-12-08 عبر Main)
   ----------------------------------------------------------------------------
   كل حاجة للعميل في شاشة واحدة: نقلاته، بوليصة كل نقلة، مدفوعاته، ومستنداته.
   البيانات من الجداول الحقيقية: operations (المعتمدة وبس)، bols، ledger،
   ومستودع المستندات (docs.listFor بنفس صلاحيات البوابة).

   API
     GET /api/portal/client-room           → { at, party, money, summary, trips, payments, docs }
     GET /api/portal/client-room/bol/:no   → بوليصة واحدة بمحتواها (بدون أي رقم داخلي)

   القاعدة: العميل يشوف بياناته هو بس — الطرف بيتأخد من الجلسة مش من الطلب.
   أسعار المورد والهامش ما بتخرجش من هنا أبدًا.
   ============================================================================ */
const D = require('./db');
const K = require('./compute');

const ACTIVE = ['جاري التنفيذ', 'تم التحميل', 'في الطريق'];
const DONE = ['تم التسليم', 'مقفلة مالياً'];
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const safe = (sql, ...args) => { try { return D.db.prepare(sql).all(...args); } catch (e) { return []; } };

// ٢٢ ديسمبر ٢٠٢٦: فشل فحص الاعتماد = النقلة متظهرش. «غير معتمدة» معناها مش جاهزة تتقري،
// والفشل مش دليل اعتماد. (كان catch → true.)
const approvedFilter = (o) => { try { return require('./approve').isApproved(o); } catch (e) { return false; } };
function scope(u) {
  if (!u || u.role !== 'portal' || !u.party) return null;
  const c = K.computeAll();
  const PT = require('./portal');
  const p = c.maps.par.get(u.party);
  if (!p) return null;
  const kind = PT.kindOf(p);
  if (kind !== 'client') return null;
  let perms = { accounts: false };
  try { perms = PT.permsOf(u) || perms; } catch (e) { perms = { accounts: false }; }
  const AP = require('./approve');
  const ops = c.R.operations
    .filter(approvedFilter)
    .filter((o) => o.client === p.code)
    .sort((a, b) => String(b.start_date || '').localeCompare(String(a.start_date || '')) || b.id - a.id);
  return { c, p, kind, perms, ops };
}

function staffFromReq(req) {
  try {
    const ck = {}; String((req && req.headers && req.headers.cookie) || '').split(';').forEach((x) => { const i = x.indexOf('='); if (i > 0) ck[x.slice(0, i).trim()] = decodeURIComponent(x.slice(i + 1).trim()); });
    const t = ck.sid; if (!t) return null;
    const r = D.db.prepare('SELECT u.id,u.username,u.role,u.active,s.expires FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token IN (?,?)').get(D.th(t), t);
    if (!r || !r.active) return null;
    { const exp = typeof r.expires === 'number' ? r.expires : Date.parse(r.expires); if (!(exp > Date.now())) return null; }   /* 2026-12-11: نفس عيب sessUser */
    return r;
  } catch (e) { return null; }
}

function scopeFor(code) {
  const c = K.computeAll();
  const PT = require('./portal');
  const p = (c.maps.par.get(code) && String(c.maps.par.get(code).code || '') === code)
    ? c.maps.par.get(code)
    : (c.R.parties || []).find((r) => String(r.code || '').toUpperCase() === code);
  if (!p) return null;
  if (PT.kindOf(p) !== 'client') return null;
  const AP = require('./approve');
  const ops = c.R.operations
    .filter(approvedFilter)
    .filter((o) => o.client === p.code)
    .sort((a, b) => String(b.start_date || '').localeCompare(String(a.start_date || '')) || b.id - a.id);
  return { c, p, kind: 'client', perms: { accounts: true }, ops };
}

function bolMap() {
  const m = new Map();
  for (const b of safe("SELECT bol_no,op_code,verify_code,version,status,issued_at,lawyer_draft FROM bols WHERE 1=1" + D.noTest('bols') + " AND status='valid' ORDER BY id DESC")) if (!m.has(b.op_code)) m.set(b.op_code, b);
  return m;
}

function tripRows(x, money, bols) {
  return x.ops.slice(0, 150).map((o) => {
    const b = bols.get(o.code);
    return {
      code: o.code, date: o.start_date || '', delivery_date: o.delivery_date || '',
      from: o.from_place || '', to: o.to_place || '', cargo: o.cargo || '', tons: o.tons == null ? null : o.tons,
      status: o.status || '', plate: o.plate || '', driver: o.driver_name || '',
      bol: b ? { no: b.bol_no, verify: b.verify_code, version: b.version, at: b.issued_at, draft: !!b.lawyer_draft } : null,
      total: money && o.client_price != null ? r2(o.client_price) : null,
      currency: money ? (o.c_cur || K.BASE) : null,
      settled: o._settled ? true : false,
    };
  });
}

function paymentRows(code, money) {
  if (!money) return [];
  return safe("SELECT code,date,type,net,currency,method,ref_no,operation,review FROM ledger WHERE 1=1" + D.noTest('ledger') + " AND party=? AND COALESCE(void,'')='' ORDER BY date DESC, id DESC LIMIT 200", code)
    .map((r) => ({ code: r.code, date: r.date || '', type: r.type || '', net: r.net == null ? null : r2(r.net), currency: r.currency || '', method: r.method || '', ref_no: r.ref_no || '', operation: r.operation || '', review: r.review || '' }));
}

function archivedBols(code) {   // بوالص نقلات مؤرشفة — بتتعرض موسومة إنها أرشيف
  return safe("SELECT b.bol_no, b.op_code, b.issued_at, b.verify_code, b.version FROM bols b JOIN operations o ON o.code=b.op_code JOIN offers f ON f.code=o.offer WHERE 1=1" + D.noTest('bols','b') + " AND UPPER(f.client)=UPPER(?) AND b.status='valid' AND COALESCE(o.is_archived,0)=1 ORDER BY b.issued_at DESC LIMIT 20", code)
    .map((r) => ({ no: r.bol_no, op: r.op_code, at: r.issued_at, verify: r.verify_code, version: r.version }));
}

function docRows(code) {
  let list = [];
  try { list = require('./docs').listFor({ kind: 'client', code }) || []; } catch (e) { list = []; }
  return list.slice(0, 200).map((d) => ({ id: d.id, group: d.group || '', kind: d.kind || '', name: d.name || '', at: d.at || '', size: d.size || null, url: '/api/portal/docs/' + d.id + '/file' }));
}

async function route(ctx) {
  const { res, p, method, u, send, forbid, nf } = ctx;
  // UI-012 + UI-172 (2026-12-23): تطبيق العميل وتطبيق الشريك المنشورين بينادوا
  // `GET portal/referral`، والمسار الموجود `portal/client-room/referral`.
  // alias بيرد نفس الرد بالحرف — المسار الأصلي زي ما هو.
  if (p[0] === 'portal' && p[1] === 'referral' && !p[2]) {
    if (method !== 'GET') throw forbid('شاشة العميل للقراءة بس');
    if (!u) throw forbid('سجّل الدخول الأول');
    const host = String(((ctx && ctx.req && ctx.req.headers) || {}).host || 'test.diziel.app');
    return send(res, 200, require('./referral').myView(u.id, 'https://' + host)), true;
  }
  if (p[0] !== 'portal' || p[1] !== 'client-room') return false;
  if (method !== 'GET') throw forbid('شاشة العميل للقراءة بس');
  // 2026-12-11 (EX-000041): كود الإحالة الخاص بالحساب — لأي حساب داخل (عميل/وكيل/مالك/سائق)
  if (p[2] === 'referral') { if (!u) throw forbid('سجّل الدخول الأول'); const host = String(((ctx && ctx.req && ctx.req.headers) || {}).host || 'test.diziel.app'); return send(res, 200, require('./referral').myView(u.id, 'https://' + host)), true; }
  let x = scope(u);
  let preview = false;
  let asCode = '';
  // CLIENTROOM-PREVIEW-AS (٣١ ديسمبر ٢٠٢٦): `req` و`url` كانوا أسماء حرة هنا (مش في نطاق route)
  // ⇒ ReferenceError بيتبلع في catch ⇒ المعاينة `?as=CODE` عمرها ما اشتغلت. المصدر الصح: ctx.req.
  const _rq = (ctx && ctx.req) || null;
  try { asCode = (new URL(String((_rq && _rq.url) || ''), 'http://x')).searchParams.get('as') || ''; } catch (e) { asCode = ''; }
  if (asCode) {
    const st = staffFromReq(_rq);
    if (process.env.DZ_ROOM_PREVIEW !== '1' || !st || (st.role !== 'admin' && st.role !== 'owner')) throw forbid('هذه المعاينة للأدمن على بيئة التيست فقط');
    x = scopeFor(String(asCode).trim().toUpperCase());
    preview = !!x;
    if (!x) throw forbid('لا يوجد عميل بهذا الكود');
  }
  if (!x) throw forbid('هذه الشاشة لحساب عميل');
  const money = !!x.perms.accounts;

  // بوليصة واحدة: المحتوى بس، ومن غير أي رقم مورد أو هامش
  if (p[2] === 'bol' && p[3]) {
    const no = decodeURIComponent(String(p[3]));
    const b = safe('SELECT bol_no,op_code,version,status,issued_at,lawyer_draft,snapshot FROM bols WHERE bol_no=? ORDER BY version DESC LIMIT 1', no)[0];
    if (!b) throw nf('البوليصة غير موجودة على حسابك');
    // ملكية البوليصة: النقلة بتاعة العميل ده (سواء النقلة حية أو في الأرشيف)
    const own = safe('SELECT f.client, o.is_archived FROM operations o LEFT JOIN offers f ON f.code=o.offer WHERE o.code=?' + D.noTest('operations', 'o'), b.op_code)[0];
    if (!own || String(own.client || '').toUpperCase() !== String(x.p.code || '').toUpperCase()) throw nf('البوليصة غير موجودة على حسابك');
    const isArch = !!(own && +own.is_archived === 1);
    let s = {}; try { s = JSON.parse(b.snapshot || '{}') || {}; } catch (e) { s = {}; }
    const mo = s.money || {};
    const out = {
      no: b.bol_no, op: b.op_code, version: b.version, status: b.status, at: b.issued_at, draft: !!b.lawyer_draft, archived: isArch,
      parties: s.parties || {}, route: s.route || {}, cargo: s.cargo || {},
      truck: (() => { const t = s.truck || {}; return { type: t.type || '', plate: t.plate || '', trailer: t.trailer || '', driver: { name: (t.driver || {}).name || '' } }; })(),
      detention: s.detention || {},
      delivery: s.delivery || {},
      money: money ? { currency: mo.currency || '', nawlon: mo.nawlon ?? null, overnight: mo.overnight ?? null, permits: mo.permits ?? null, client_prevat: mo.client_prevat ?? null, vat_rate: mo.vat_rate ?? null, vat: mo.vat ?? null, client_total: mo.client_total ?? null } : null,
      missing: Array.isArray(s.missing) ? s.missing.filter((m) => !/money\.(supplier|margin)/.test(String(m))) : [],
    };
    return send(res, 200, { at: D.now(), money, bol: out }), true;
  }

  const bols = bolMap();
  const trips = tripRows(x, money, bols);
  const payments = paymentRows(x.p.code, money);
  const docs = docRows(x.p.code);
  const active = trips.filter((t) => ACTIVE.includes(t.status)).length;
  const delivered = trips.filter((t) => DONE.includes(t.status)).length;
  const due = money ? r2(trips.reduce((t, r) => t + (DONE.includes(r.status) && r.total != null ? r.total : 0), 0)) : null;
  const paid = money ? r2(payments.reduce((t, r) => t + (+r.net || 0), 0)) : null;
  return send(res, 200, {
    at: D.now(), money, preview,
    party: { code: x.p.code, name: x.p.name, name_en: (x.p.name_en || x.p.name || ''), type: x.p.type || '' },
    summary: {
      trips: trips.length, active, delivered, bols: trips.filter((t) => t.bol).length, docs: docs.length,
      payments: payments.length, invoiced: due, paid, balance: money ? r2((due || 0) - (paid || 0)) : null,
    },
    trips, payments, docs, archived_bols: archivedBols(x.p.code),
  }), true;
}

module.exports = { approvedFilter, route, staffFromReq };
