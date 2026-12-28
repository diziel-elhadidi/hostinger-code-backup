'use strict';
// ============================================================================
// wallet-http.js — مسارات المحفظة (بنود ٢٥٠٦–٢٥٢٤)
//   بيتنادى من server.js بسطر واحد:
//     if (await require('./wallet-http').route({ req, res, p, method, u, send, readBody, bad, forbid, nf })) return;
//
//   الملكية: حساب الطرف بيشوف محفظته بس. الموظف المالي/التشغيلي بيشوف الكل.
//   الاعتماد (شحن/سحب) للمالية بس — صاحب المحفظة مايعتمدش لنفسه.
//   ٢٨/١٢ (أمر المحفظة · المرحلة ٢ — واجهة العميل): شحن · خصم على النقلة · استرداد · بوابة ٤٠٩.
// ============================================================================
// البنود المقابلة للمسارات (تفصيل في wallet.js):
//   ٢٥٠٦ CLIENT-WALLET: GET /wallet · ٢٥٠٨ CLIENT-WALLET-TOPUP: POST /wallet/topup + /orders
//   ٢٥٠٩ CLIENT-WALLET-PAY-TRIP: POST /wallet/pay-trip · ٢٥١٠ CLIENT-WALLET-REFUND: POST /wallet/refund
//   ٢٥١١ CLIENT-WALLET-ACCOUNTING: GET /wallet/statement · عكس الحركة: /wallet/movements/:no/reverse + /wallet/reversals
const W = require('./wallet');

// قرار محمد ٢٨/١٢ (رسالة 281881107): صلاحيات اعتماد المحفظة زي ما هي —
//   أدمن · تنفيذي · محاسب · مدير حسابات · المالك (is_owner)، وصاحب المحفظة ممنوع يعتمد لنفسه.
const FIN = ['admin', 'executive', 'accountant', 'acc_mgr'];
const NON_STAFF = ['portal', 'driver', 'agent', 'applicant'];
const isFin = (u) => !!u && (FIN.includes(String(u.role || '')) || u.is_owner === 1 || u.is_owner === true);
const isStaff = (u) => !!u && !NON_STAFF.includes(String(u.role || ''));

// نوع الطرف من نوع الحساب — نفس قاعدة portal.js:531 (kindOf)
function partyTypeOf(u) {
  const role = String((u && u.role) || '');
  if (role === 'driver') return 'driver';
  if (role === 'agent') return 'agent';
  let t = '';
  try { const r = require('./db').db.prepare('SELECT type FROM parties WHERE code=?').get(String(u.party || '')); t = String((r && r.type) || ''); } catch (e) { t = ''; }
  if (t.startsWith('عميل')) return 'client';
  if (t.startsWith('مالك')) return 'owner';
  if (t === 'مورد') return 'agent';
  return t ? 'agent' : 'client';
}

function route(ctx) {
  const { req, res, p, method, u, send, readBody, bad, forbid, nf } = ctx;
  if (!p || p[0] !== 'wallet') return false;
  if (!u) throw forbid('سجّل الدخول — مسارات المحفظة لحساب مسجّل بس');   // ٢٨/١٢: كان بيكسر ٥٠٠ على u=null
  const q = Object.fromEntries(new URL(req.url, 'http://x').searchParams);
  // ٢٨/١٢: كود الحالة بيتنقل من الخطأ — ٤٠٩ للرصيد الناقص، ٤٠٣ للملكية، ٤٠٤ للمش موجود.
  //   قبل كده كل الأخطاء كانت بتتحوّل ٤٠٠، والبوابة ما كانتش تقدر تفرّق «رصيد مش كفاية» عن «مدخلات غلط».
  const httpErr = (status, message, code, extra) => { const e = new Error(message || String(status)); e.status = status; e.code = code || null; if (extra) { e.extra = extra; Object.assign(e, extra); } return e; };
  const wrap = (fn) => {
    try { return fn(); }
    catch (e) {
      if (e && e.http) {
        const extra = (e.available_minor != null || e.required_minor != null)
          ? { available_minor: e.available_minor, required_minor: e.required_minor, available: e.available_minor != null ? e.available_minor / W.MINOR : null, required: e.required_minor != null ? e.required_minor / W.MINOR : null }
          : null;
        if (e.http === 403) throw httpErr(403, e.message, e.code);   // ٢٨/١٢: كود الخطأ بيتنقل (FOUR_EYES …) مش رسالة بس
        if (e.http === 404) throw nf(e.message);
        throw httpErr(e.http, e.message, e.code, extra);
      }
      throw e;
    }
  };
  // الطرف المستهدف: الموظف بيحدده، وصاحب الحساب هو نفسه دايمًا
  const target = () => {
    if (isStaff(u)) return { party_code: String(q.party || u.party || ''), party_type: q.party_type || null };
    if (!u.party) throw forbid('الحساب مش مربوط بطرف');
    return { party_code: String(u.party), party_type: partyTypeOf(u) };
  };
  const own = (acct) => {
    if (!acct) throw nf('المحفظة مش موجودة');
    if (isStaff(u)) return acct;
    if (String(acct.party_code || '') !== String(u.party || '')) throw forbid('المحفظة مش بتاعتك');
    return acct;
  };
  const amountOf = (b) => Math.round(Number(b && b.amount || 0) * W.MINOR);

  // GET /wallet — أرصدة الطرف (أو ?party= للموظف)
  if (method === 'GET' && !p[1]) {
    return wrap(() => {
      const t = target();
      if (!t.party_code) throw bad('حدد الطرف (?party=)');
      const rows = W.partyBalances(t.party_code, t.party_type || null, q.currency || null);
      const accounts = rows.map((r) => ({
        account_id: r.account_id, channel: r.channel, truck_code: r.truck_code, currency: r.currency,
        balance: W.r2(r.balance_minor / W.MINOR), balance_minor: r.balance_minor,
      }));
      const total = accounts.filter((a) => a.channel === 'main' && !a.truck_code).reduce((s, a) => s + a.balance_minor, 0);
      return send(res, 200, { party_code: t.party_code, accounts, main_total: W.r2(total / W.MINOR), channels: W.channels(), methods: W.methods() });
    });
  }

  // GET /wallet/statement?account_id=&from=&to=
  if (method === 'GET' && p[1] === 'statement') {
    return wrap(() => {
      const id = Number(q.account_id);
      if (!id) throw bad('account_id مطلوب');
      const d = require('./db');
      const acct = own(d.db.prepare('SELECT * FROM wallet_accounts WHERE id=?').get(id));
      const st = W.statement(acct.id, { from: q.from, to: q.to });
      return send(res, 200, {
        account: st.account, opening: W.r2(st.opening_minor / W.MINOR), closing: W.r2(st.closing_minor / W.MINOR),
        lines: st.lines.map((l) => ({
          movement_no: l.movement_no, at: l.occurred_at, kind: l.kind, amount: W.r2(l.amount_minor / W.MINOR),
          balance: W.r2(l.balance_minor / W.MINOR), invoice_ref: l.invoice_ref, source: l.source_id, method: l.method_code, memo: l.memo,
        })),
      });
    });
  }

  // GET /wallet/orders — طلبات الطرف، أو المعلّقة للمالية
  if (method === 'GET' && p[1] === 'orders') {
    return wrap(() => {
      const d = require('./db');
      const t = target();
      const rows = isFin(u) && !q.party
        ? d.db.prepare("SELECT * FROM wallet_orders WHERE status='pending' ORDER BY id DESC LIMIT 200").all()
        : d.db.prepare('SELECT o.* FROM wallet_orders o JOIN wallet_accounts a ON a.id=o.account_id WHERE a.party_code=? ORDER BY o.id DESC LIMIT 200').all(t.party_code);
      return send(res, 200, { orders: rows.map((o) => ({ order_no: o.order_no, kind: o.kind, status: o.status, amount: W.r2(o.amount_minor / W.MINOR), currency: o.currency, invoice_ref: o.invoice_ref, ordered_by: o.ordered_by, ordered_at: o.ordered_at, reject_reason: o.reject_reason })) });
    });
  }

  // POST /wallet/orders — طلب شحن أو سحب لسداد خدمة أو استرداد
  if (method === 'POST' && p[1] === 'orders' && !p[2]) {
    return (async () => {
      const b = (await readBody(req)) || {};
      return wrap(() => {
        const t = target();
        const r = W.createOrder({
          kind: b.kind, party_type: t.party_type, party_code: t.party_code, channel: b.channel || 'main',
          truck_code: b.truck_code || null, amount_minor: amountOf(b),
          currency: b.currency || 'EGP', invoice_ref: b.invoice_ref || null,
          beneficiary_type: b.beneficiary_type || null, beneficiary_id: b.beneficiary_id || null,
          purpose: b.purpose || null, method_code: b.method_code || null, method_ref: b.method_ref || null,
          ordered_by: u.party || u.username,
        });
        return send(res, 200, { order_no: r.order_no, status: r.status, balance: W.r2(r.balance_minor / W.MINOR) });
      });
    })();
  }

  // POST /wallet/topup — شحن رصيد: طلب بإثبات تحويل، والرصيد مايزيدش قبل اعتماد المالية (بند ٢٥٠٨)
  if (method === 'POST' && p[1] === 'topup') {
    return (async () => {
      const b = (await readBody(req)) || {};
      return wrap(() => {
        const t = target();
        if (!(amountOf(b) > 0)) throw bad('المبلغ لازم يكون أكبر من صفر');
        const r = W.createOrder({
          kind: 'topup', party_type: t.party_type, party_code: t.party_code, channel: b.channel || 'main',
          amount_minor: amountOf(b), currency: b.currency || 'EGP',
          method_code: b.method_code || null, method_ref: b.method_ref || b.proof || null,
          purpose: b.purpose || 'شحن رصيد', ordered_by: u.party || u.username,
        });
        return send(res, 200, { order_no: r.order_no, status: r.status, balance: W.r2(r.balance_minor / W.MINOR), pending: true });
      });
    })();
  }

  // POST /wallet/refund — استرداد: طلب ⇒ اعتماد ⇒ رد على نفس القناة (بند ٢٥١٠). أكتر من الرصيد ⇒ ٤٠٩.
  if (method === 'POST' && p[1] === 'refund') {
    return (async () => {
      const b = (await readBody(req)) || {};
      return wrap(() => {
        const t = target();
        if (!(amountOf(b) > 0)) throw bad('المبلغ لازم يكون أكبر من صفر');
        const r = W.createOrder({
          kind: 'refund', party_type: t.party_type, party_code: t.party_code, channel: b.channel || 'main',
          amount_minor: amountOf(b), currency: b.currency || 'EGP',
          // قرار ٢٨/١٢: الوسيلة بتتحدد من آخر شحن — مش من الطلب
          method_code: null, method_ref: b.method_ref || null,
          purpose: b.purpose || 'استرداد رصيد', ordered_by: u.party || u.username,
        });
        return send(res, 200, { order_no: r.order_no, status: r.status, balance: W.r2(r.balance_minor / W.MINOR), pending: true });
      });
    })();
  }

  // POST /wallet/gate — بوابة الرصيد قبل أي دفع: رصيد ناقص ⇒ ٤٠٩ بالمتاح والمطلوب (بند PAYLINK-WALLET-GATE-409)
  if (method === 'POST' && p[1] === 'gate') {
    return (async () => {
      const b = (await readBody(req)) || {};
      return wrap(() => {
        const t = target();
        const g = W.gate({ party_type: t.party_type, party_code: t.party_code, channel: b.channel || 'main', amount_minor: amountOf(b), currency: b.currency || 'EGP' });
        return send(res, 200, {
          ok: true, account_id: g.account_id,
          available: W.r2(g.available_minor / W.MINOR), required: W.r2(g.required_minor / W.MINOR),
          balance_after: W.r2(g.balance_after_minor / W.MINOR),
        });
      });
    })();
  }

  // POST /wallet/pay-trip — خصم قيمة النقلة/العربون من محفظة العميل (بند ٢٥٠٩). مرة واحدة لكل نقلة. ٤٠٩ لو الرصيد ناقص.
  if (method === 'POST' && p[1] === 'pay-trip') {
    return (async () => {
      const b = (await readBody(req)) || {};
      return wrap(() => {
        const t = target();
        if (!t.party_code) throw bad('حدد الطرف (?party=)');
        const key = String(b.invoice_ref || b.bol_no || b.source_id || '').trim();
        if (!key) throw bad('مرجع الفاتورة أو النقلة مطلوب (invoice_ref أو bol_no)');
        if (!(amountOf(b) > 0)) throw bad('المبلغ لازم يكون أكبر من صفر');
        const mv = W.payInvoice({
          party_code: t.party_code, amount_minor: amountOf(b), currency: b.currency || 'EGP',
          invoice_ref: b.invoice_ref || null, bol_no: b.bol_no || null, source_id: key,
          ordered_by: u.party || u.username, created_by: u.username || 'system',
          memo: b.memo || null,
        });
        const acct = W.partyAccount(t.party_type || partyTypeOf(u), t.party_code, 'main', null, b.currency || 'EGP');
        // قرار ٢٨/١٢: السقف = المتبقي على الفاتورة — الرد بيقول اتخصم كام وفضل كام على الفاتورة وكام في المحفظة
        return send(res, 200, {
          movement_no: mv.movement_no, amount: W.r2((mv.amount_minor || 0) / W.MINOR), duplicate: !!mv.duplicate,
          requested: W.r2((mv.requested_minor || mv.amount_minor || 0) / W.MINOR),
          applied: W.r2((mv.applied_minor != null ? mv.applied_minor : mv.amount_minor || 0) / W.MINOR),
          capped: !!mv.capped, skipped: !!mv.skipped,
          invoice_remaining: mv.invoice_remaining_minor != null ? W.r2(mv.invoice_remaining_minor / W.MINOR) : null,
          balance: W.r2(W.balance(acct.id) / W.MINOR), invoice_ref: b.invoice_ref || null, bol_no: b.bol_no || null,
        });
      });
    })();
  }

  // POST /wallet/orders/:no/approve|reject — المالية بس
  if (method === 'POST' && p[1] === 'orders' && p[2] && (p[3] === 'approve' || p[3] === 'reject')) {
    return (async () => {
      const b = (await readBody(req)) || {};
      return wrap(() => {
        if (!isFin(u)) throw forbid('اعتماد طلبات المحفظة للمالية فقط');
        const r = W.decideOrder({ order_no: p[2], approve: p[3] === 'approve', by: u.username, reason: b.reason || null, counter_gl: b.counter_gl || null });
        return send(res, 200, { order_no: r.order_no, status: r.status, balance: W.r2(r.balance_minor / W.MINOR) });
      });
    })();
  }

  // POST /wallet/movements/:no/reverse — طلب عكس حركة (المالية · سبب مكتوب). مفيش تنفيذ فوري:
  //   الطلب يفضل معلّق لحد ما شخص تاني يعتمده (أربع عيون) — قرار محمد ٢٨/١٢ (281920301).
  if (method === 'POST' && p[1] === 'movements' && p[2] && p[3] === 'reverse') {
    return (async () => {
      const b = (await readBody(req)) || {};
      return wrap(() => {
        if (!isFin(u)) throw forbid('طلب عكس حركة محفظة اعتماد مالي — للمالية فقط');
        const r = W.requestReversal({ movement_no: decodeURIComponent(p[2]), by: u.username, reason: b.reason || '' });
        return send(res, 200, { request_id: r.request_id, movement_no: r.movement_no, status: r.status, needs_approval: true });
      });
    })();
  }

  // GET /wallet/reversals — طلبات العكس المعلّقة (المالية)
  if (method === 'GET' && p[1] === 'reversals') {
    return wrap(() => {
      if (!isFin(u)) throw forbid('طلبات عكس المحفظة للمالية فقط');
      return send(res, 200, { requests: W.reversalRequests({ status: q.status || 'معلق' }) });
    });
  }

  // POST /wallet/reversals/:id/approve|reject — قرار على طلب العكس (شخص غير اللي طلب)
  if (method === 'POST' && p[1] === 'reversals' && p[2] && (p[3] === 'approve' || p[3] === 'reject')) {
    return (async () => {
      const b = (await readBody(req)) || {};
      return wrap(() => {
        if (!isFin(u)) throw forbid('اعتماد عكس المحفظة للمالية فقط');
        const r = W.decideReversal({ request_id: Number(p[2]), approve: p[3] === 'approve', by: u.username, note: b.note || null });
        return send(res, 200, {
          request_id: r.request_id, movement_no: r.movement_no, status: r.status, changed: !!r.changed,
          reversal_movement_no: r.reversal_movement_no || null, voided_invoice_payments: r.voided_invoice_payments || 0,
        });
      });
    })();
  }

  // POST /wallet/transfer — المالك بيوزّع من محفظته على قناة أو عربية
  if (method === 'POST' && p[1] === 'transfer') {
    return (async () => {
      const b = (await readBody(req)) || {};
      return wrap(() => {
        if (!u.party) throw forbid('التحويل من محفظة طرف بس');
        const r = W.transfer({
          from_type: partyTypeOf(u), from_code: String(u.party), from_channel: b.from_channel || 'main',
          to_type: partyTypeOf(u), to_code: String(u.party), to_channel: b.to_channel || 'main',
          to_truck: b.to_truck || null, amount_minor: amountOf(b),
          currency: b.currency || 'EGP', created_by: u.username, memo: b.memo || null,
        });
        return send(res, 200, { movement_no: r.movement_no, amount: W.r2(r.amount_minor / W.MINOR) });
      });
    })();
  }

  throw nf();
}

module.exports = { route, isFin, isStaff, partyTypeOf, FIN, NON_STAFF };
