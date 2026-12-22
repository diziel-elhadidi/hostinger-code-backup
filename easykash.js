'use strict';
// EasyKash Direct Payment adapter — Diziel staging module.
// Docs: https://easykash.gitbook.io/easykash-apis-documentation
// No external dependencies. Node 18+ (global fetch), injectable fetch for tests.

const crypto = require('node:crypto');

const BASE_URL = 'https://back.easykash.net';
const PAY_PATH = '/api/directpayv1/pay';
const INQUIRE_PATH = '/api/cash-api/inquire';
const HOSTED_PREFIX = 'https://www.easykash.net/DirectPayV1/';

// Payment option ids as documented by EasyKash (Pay API).
const PAYMENT_OPTIONS = Object.freeze({
  aman_cash: 1,
  card: 2,
  qassatly: 3,
  wallet: 4,
  fawry: 5,
  meeza: 6,
  nbe_6: 8,
  nbe_12: 9,
  nbe_18: 10,
  valu: 17,
  banque_misr_6: 18,
  banque_misr_12: 19,
  banque_misr_18: 20,
  aman_installments: 21,
  souhoula: 22,
  contact: 23,
  mogo: 24,
  blnk: 25,
  banks_6: 26,
  banks_12: 27,
  banks_18: 28,
  halan: 29,
  apple_pay: 31,
  tru: 32,
  klivvr: 33,
  forsa: 34,
  pay_by_card: 35,
});

// The three collection milestones Diziel already uses on every BOL.
const MILESTONES = Object.freeze({
  deposit: 'الدفعة الأولى',
  half: 'الدفعة الثانية',
  balance: 'السداد النهائي',
});

function fail(code, message) {
  const err = new Error(message || code);
  err.code = code;
  return err;
}

const round2 = (n) => Math.round(Number(n) * 100) / 100;

// customerReference is the join key: bol-<id>-<milestone>
function milestoneRef(bolId, milestone) {
  const id = Number(bolId);
  if (!Number.isInteger(id) || id <= 0) throw fail('BAD_BOL_ID', 'رقم البوليصة غير صحيح');
  if (!Object.prototype.hasOwnProperty.call(MILESTONES, milestone)) throw fail('BAD_MILESTONE', 'مرحلة غير معروفة: ' + milestone);
  return `bol-${id}-${milestone}`;
}

function parseRef(ref) {
  const m = /^bol-(\d+)-([a-z]+)$/.exec(String(ref == null ? '' : ref));
  if (!m) return null;
  const milestone = m[2];
  if (!Object.prototype.hasOwnProperty.call(MILESTONES, milestone)) return null;
  return { bolId: Number(m[1]), milestone };
}

// Builds the exact request the Pay API expects. Kept separate from the network call so it is testable.
function buildPayRequest(input) {
  const {
    apiKey,
    amount,
    currency = 'EGP',
    paymentOptions,
    cashExpiryHours = 3,
    name,
    email,
    mobile,
    redirectUrl,
    customerReference,
  } = input || {};

  if (!apiKey) throw fail('NO_API_KEY', 'apiKey مطلوب');
  const value = round2(amount);
  if (!(value > 0)) throw fail('BAD_AMOUNT', 'المبلغ لازم يكون أكبر من صفر');
  if (!name || !email || !mobile) throw fail('MISSING_BUYER', 'اسم وإيميل وموبايل العميل مطلوبين');
  if (!redirectUrl) throw fail('NO_REDIRECT', 'redirectUrl مطلوب');
  if (!customerReference) throw fail('NO_REFERENCE', 'customerReference مطلوب');

  const body = {
    amount: value,
    currency,
    name,
    email,
    mobile,
    redirectUrl,
    customerReference,
    cashExpiry: Number(cashExpiryHours),
  };
  const options = Array.isArray(paymentOptions) && paymentOptions.length ? paymentOptions.slice() : paymentOptionsFor({ amount: value });
  if (options.length) body.paymentOptions = options;

  return {
    url: BASE_URL + PAY_PATH,
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: apiKey },
    body,
  };
}

async function createPayLink(input) {
  const req = buildPayRequest(input);
  const doFetch = (input && input.fetchImpl) || globalThis.fetch;
  if (typeof doFetch !== 'function') throw fail('NO_FETCH', 'لا يوجد fetch متاح');

  const res = await doFetch(req.url, {
    method: req.method,
    headers: req.headers,
    body: JSON.stringify(req.body),
  });
  const text = await res.text();

  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = null;
  }
  if (!res.ok) throw fail('PAY_API_ERROR', `EasyKash رفض الطلب (${res.status}): ${text.slice(0, 300)}`);

  // Documented success body is {"redirectUrl": "..."} but the docs' own sample shows a malformed
  // "key"="value" string, so accept the URL from a few shapes before giving up.
  let link = null;
  if (data && typeof data === 'object') link = data.redirectUrl || data.RedirectUrl || data.url || null;
  if (!link && typeof data === 'string') link = data;
  if (!link) {
    const m = /https?:\/\/(?:www\.)?easykash\.net\/+DirectPayV1\/+[A-Za-z0-9_-]+/i.exec(text);
    if (m) link = m[0];
  }
  if (!link) throw fail('NO_LINK', 'الرد مفيهوش لينك دفع: ' + text.slice(0, 300));

  const productCode = productCodeOf(link);
  return { redirectUrl: link, productCode, request: req.body };
}

// Order is fixed by EasyKash's docs: ProductCode, Amount, ProductType, PaymentMethod, status,
// easykashRef, customerReference — concatenated with no separators, values exactly as received.
// كود المنتج عند إيزي كاش = آخر جزء في لينك الدفع، مهما كان شكل الدومين:
// https://www.easykash.net/DirectPayV1/BFE5045 و https://easykash.net//DirectPayV1/BFE5045
// وأي شكل تاني (بروتوكول/شرطة زيادة/من غير www) لازم يطلعوا نفس الكود BFE5045
function productCodeOf(link) {
  const s = String(link == null ? '' : link);
  const m = /\/DirectPayV1\/+([A-Za-z0-9_-]+)/i.exec(s);
  if (m) return m[1];
  const tail = s.replace(/[?#].*$/, '').replace(/\/+$/, '').split('/').pop() || '';
  return /^[A-Za-z0-9_-]+$/.test(tail) ? tail : '';
}

// سماحية فرق بسيط بين المدفوع والمستحق: يُسجَّل كرسم مزود لا كخطأ
const FEE_TOLERANCE_PCT = 0.02, FEE_TOLERANCE_MIN = 2;
function feeTolerance(expected) { const e = Number(expected); if (!Number.isFinite(e) || e <= 0) return 0; return Math.max(Math.round(e * FEE_TOLERANCE_PCT * 100) / 100, FEE_TOLERANCE_MIN); }

function callbackBaseString(payload, overrides) {
  const p = payload || {};
  const pick = (key) => {
    if (overrides && Object.prototype.hasOwnProperty.call(overrides, key)) return String(overrides[key]);
    const raw = p[key];
    return raw == null ? '' : String(raw);
  };
  return [
    pick('ProductCode'),
    pick('Amount'),
    pick('ProductType'),
    pick('PaymentMethod'),
    pick('status'),
    pick('easykashRef'),
    pick('customerReference'),
  ].join('');
}

// Amount is signed as a string ("11.00"). If the callback delivers it as a JSON number the
// digits lose their trailing zeros, so try the documented renderings of the same value.
// Every candidate is still a full HMAC over all seven fields, so this widens formatting
// tolerance only, never trust.
function amountVariants(amount) {
  const raw = amount == null ? '' : String(amount);
  const out = [raw];
  const n = Number(raw);
  if (raw !== '' && Number.isFinite(n)) {
    for (const candidate of [n.toFixed(2), n.toFixed(1), String(n)]) {
      if (!out.includes(candidate)) out.push(candidate);
    }
  }
  return out;
}

function hmacHex(base, secret) {
  return crypto.createHmac('sha512', secret).update(base, 'utf8').digest('hex');
}

function timingEqual(a, b) {
  const bufA = Buffer.from(String(a), 'utf8');
  const bufB = Buffer.from(String(b), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function verifyCallback(payload, secret, { onVariant } = {}) {
  if (!secret) throw fail('NO_SECRET', 'HMAC secret مطلوب');
  const received = String((payload && payload.signatureHash) || '').toLowerCase();
  if (!received) return false;

  const asSent = payload && payload.Amount == null ? '' : String(payload && payload.Amount);
  for (const amount of amountVariants(payload && payload.Amount)) {
    const expected = hmacHex(callbackBaseString(payload, { Amount: amount }), secret);
    if (timingEqual(received, expected)) {
      if (onVariant && amount !== asSent) onVariant({ amount });
      return true;
    }
  }
  return false;
}

// Turns a verified callback into the row Diziel's bol_payments already stores.
// store: { has(ref): boolean, insert(row): void } — the caller wires it to the live table.
function applyCallback({ payload, secret, expectedAmount, channelId = null, store, now = () => new Date(), mismatchPolicy = 'reject' }) {
  if (!store || typeof store.has !== 'function' || typeof store.insert !== 'function') {
    throw fail('NO_STORE', 'store مطلوب (has/insert)');
  }
  if (!verifyCallback(payload, secret)) throw fail('BAD_SIGNATURE', 'توقيع الـ callback غلط');
  if (String(payload.status) !== 'PAID') throw fail('NOT_PAID', 'الـ callback غير مدفوع: ' + payload.status);

  const ref = parseRef(payload.customerReference);
  if (!ref) throw fail('BAD_REF', 'customerReference ليس على شكل bol-<id>-<milestone>');

  const amount = Number(payload.Amount);
  if (!(amount > 0)) throw fail('BAD_AMOUNT', 'مبلغ غير صحيح في الـ callback');

  // mismatchPolicy 'reject' stops the write (default). 'flag' writes the row but leaves it
  // "معلقة" for a human, so a real payment is never lost and never auto-marked as settled.
  // فرق صغير (لغاية 2% أو 2 جنيه، الأكبر فيهم) بيتقبل كرسم مزود: البوليصة بتتسجل بالمستحق
  //   والفرق يُسجَّل في عمود fee منفصل ليظهر في التقارير.
  let flag = null, base = amount, fee = 0, shortfall = 0;
  if (expectedAmount == null) {
    // 2026-12-09: لا مستحق معروف = لا دليل على أن هذه الدفعة سداد كامل — تُسجل معلقة دائمًا مهما كانت السياسة
    flag = 'المبلغ المستحق غير معروف';
  } else {
    const exp = Math.round(Number(expectedAmount) * 100) / 100;
    const diff = Math.round((amount - exp) * 100) / 100;
    const tol = feeTolerance(exp);
    if (Math.abs(diff) <= 0.009) { base = exp; }
    else if (diff > 0 && diff <= tol) { base = exp; fee = diff; }
    else if (diff < 0 && -diff <= tol) { base = amount; shortfall = Math.round(-diff * 100) / 100; }
    else if (mismatchPolicy !== 'flag') {
      // الرسالة لازم تقول الفرق كام والمسموح كام — «غير مطابق» لوحدها مش بتقول للموظف يعمل إيه
      throw fail('AMOUNT_MISMATCH', `المبلغ في الـ callback ${amount} غير مطابق للمستحق ${expectedAmount}` +
        ` — الفرق ${diff > 0 ? '+' : ''}${diff} والمسموح ${tol} (${FEE_TOLERANCE_PCT * 100}٪ أو ${FEE_TOLERANCE_MIN} ج على الأقل)`);
    } else { flag = `مبلغ مختلف عن المستحق (${expectedAmount})`; }
  }

  const easykashRef = String(payload.easykashRef || '');
  if (!easykashRef) throw fail('NO_EASY_KASH_REF', 'لا يوجد easykashRef');

  // Idempotency: EasyKash retries the callback, and a retry must never write a second payment.
  if (store.has(easykashRef)) return { applied: false, duplicate: true, easykashRef };

  const row = {
    bol_id: ref.bolId,
    operation: ref.milestone,
    amount: base,
    fee,
    cur: 'EGP',
    paid_at: now().toISOString(),
    ref: easykashRef,
    status: flag ? 'معلقة' : 'مدفوعة',
    payer: payload.BuyerName || null,
    in_channel_id: channelId,
    out_channel_id: null,
    note: ['EasyKash', payload.PaymentMethod, payload.ProductCode, flag,
      fee > 0 ? 'رسم مزود ' + fee.toFixed(2) : null,
      shortfall > 0 ? 'أقل من المستحق بـ ' + shortfall.toFixed(2) : null].filter(Boolean).join(' · '),
    created_by: 'easykash',
  };
  store.insert(row);
  // FEE-KNOWN-AT-PAYMENT-IS-NOT-A-LINE-BEFORE (قرار main ٢٢ ديسمبر): الرسم بيتحدد وقت الدفع،
  // فمابيتحطش بند على الفاتورة قبل الدفع. الفاتورة بتفضل بالمستحق، والدفعة بتتقسم:
  // base على الفاتورة + fee بند منفصل. base بيرجع في الرد عشان أي شاشة تعرف الرسم اتحسب على إيه.
  return { applied: true, duplicate: false, easykashRef, flagged: Boolean(flag), base, fee, shortfall, row };
}

async function inquire({ apiKey, customerReference, fetchImpl }) {
  if (!apiKey) throw fail('NO_API_KEY', 'apiKey مطلوب');
  if (!customerReference) throw fail('NO_REFERENCE', 'customerReference مطلوب');
  const doFetch = fetchImpl || globalThis.fetch;
  const res = await doFetch(BASE_URL + INQUIRE_PATH, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: apiKey },
    body: JSON.stringify({ customerReference }),
  });
  const text = await res.text();
  if (!res.ok) throw fail('INQUIRE_ERROR', `الاستعلام رجع ${res.status}: ${text.slice(0, 300)}`);
  try {
    return JSON.parse(text);
  } catch {
    throw fail('INQUIRE_BAD_BODY', 'رد الاستعلام ليس JSON: ' + text.slice(0, 300));
  }
}


// ---------------------------------------------------------------------------
// Payment options actually enabled on Diziel's merchant account
// (Settings > Integration Settings). Fawry (5) is NOT enabled: cash is Aman only.
// ---------------------------------------------------------------------------
const ACCOUNT_ENABLED_OPTIONS = Object.freeze([1, 2, 4, 6, 8, 9, 10, 17, 21, 22, 31, 33, 34, 35]);
const INSTALLMENT_OPTIONS = Object.freeze([3, 8, 9, 10, 17, 18, 19, 20, 21, 22, 24, 26, 27, 28]);
const MIN_INSTALLMENTS_AMOUNT = 2000;

// Installments cost the merchant 6% / 11% / 15% (contract table for NBE), so they stay
// off small links unless the price already covers the fee.
function paymentOptionsFor({ amount, installmentsMinAmount = MIN_INSTALLMENTS_AMOUNT, enabled = ACCOUNT_ENABLED_OPTIONS } = {}) {
  const value = Number(amount);
  return enabled.filter((id) => !INSTALLMENT_OPTIONS.includes(id) || value >= installmentsMinAmount);
}


// ---------------------------------------------------------------------------
// Settlement clock, straight from the contract:
//   5 business days from each successful payment, then the next transfer window
//   (Sunday or Wednesday, request before 23:59 on the transfer day), min 500 EGP.
// Egyptian business week is Sunday to Thursday; Friday and Saturday are off.
// ---------------------------------------------------------------------------
const CAIRO_TZ = 'Africa/Cairo';
const cairoFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: CAIRO_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

function cairoParts(instant) {
  const when = instant instanceof Date ? instant : new Date(instant);
  const out = {};
  for (const part of cairoFmt.formatToParts(when)) {
    if (part.type !== 'literal') out[part.type] = part.value;
  }
  const y = Number(out.year);
  const m = Number(out.month);
  const d = Number(out.day);
  return { y, m, d, hour: Number(out.hour) % 24, minute: Number(out.minute), weekday: weekdayOf({ y, m, d }) };
}

function weekdayOf({ y, m, d }) {
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function addDays({ y, m, d }, n) {
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}

const isWorkDay = (date) => {
  const w = weekdayOf(date);
  return w !== 5 && w !== 6;
};

function addBusinessDays(date, n) {
  let cur = { y: date.y, m: date.m, d: date.d };
  let left = Number(n);
  while (left > 0) {
    cur = addDays(cur, 1);
    if (isWorkDay(cur)) left -= 1;
  }
  return cur;
}

const TRANSFER_WEEKDAYS = Object.freeze([0, 3]); // الأحد والأربعاء
const isTransferDay = (date) => TRANSFER_WEEKDAYS.includes(weekdayOf(date));

function nextTransferDay(date, time = { hour: 0, minute: 0 }) {
  const minutes = Number(time.hour) * 60 + Number(time.minute);
  if (isTransferDay(date) && minutes < 23 * 60 + 59) return { y: date.y, m: date.m, d: date.d };
  let cur = addDays(date, 1);
  while (!isTransferDay(cur)) cur = addDays(cur, 1);
  return cur;
}

const isoDate = ({ y, m, d }) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

// paidAt -> when the money is claimable, and the transfer window it can catch.
function settlementEta(paidAt, { businessDays = 5 } = {}) {
  const paid = cairoParts(paidAt);
  const claimable = addBusinessDays(paid, businessDays);
  const transfer = nextTransferDay(claimable);
  return {
    paidOn: isoDate(paid),
    claimableOn: isoDate(claimable),
    transferOn: isoDate(transfer),
    days: Math.round((Date.UTC(transfer.y, transfer.m - 1, transfer.d) - Date.UTC(paid.y, paid.m - 1, paid.d)) / 86400000),
  };
}


// ---------------------------------------------------------------------------
// المستحق لكل مرحلة، من إجمالي البوليصة والمدفوع عليها.
// 2026-12-15 (قرار main): مصدر واحد للنسب — paysched (١٠/٦٠/٣٠). لا رقم مكتوب هنا.
// ---------------------------------------------------------------------------
function pctMap() {
  let a = 10, b = 60;
  try { const p = require('./paysched').pcts(); if (p && p.length === 3) { a = +p[0]; b = +p[1]; } } catch (e) {}
  return { deposit: a / 100, half: (a + b) / 100, balance: 1 };
}

function milestoneDue({ total, paidTotal = 0, milestone, cumulativePct = pctMap() } = {}) {
  const sum = Number(total);
  if (!Number.isFinite(sum) || sum <= 0) return null; // إجمالي البوليصة غير معروف: نتركها للمراجعة
  const pct = cumulativePct[milestone];
  if (pct == null) return null;
  const due = round2(pct * sum - Number(paidTotal || 0));
  return due > 0 ? due : 0;
}


// 2026-12-07: توزيع مبلغ دفعة على المراحل بالترتيب (الأولى أولًا). cum = الذي دُفع قبل ذلك. partial = المبلغ توقف داخل مرحلة قبل أن تُسدد.
function allocate({ total, paidBefore = 0, amount, cumulativePct = pctMap() } = {}) {
  const T = Number(total); let rem = round2(amount); let cum = round2(paidBefore); const out = [];
  if (!(T > 0) || !(rem > 0)) return out;
  for (const k of ['deposit', 'half', 'balance']) {
    const need = Math.max(0, round2(cumulativePct[k] * T - cum)); if (need <= 0) continue;
    const take = Math.min(rem, need); if (take <= 0) break;
    out.push({ k, label: MILESTONES[k], amount: round2(take), need, partial: take < need - 0.009 });
    cum = round2(cum + take); rem = round2(rem - take); if (rem <= 0) break;
  }
  if (rem > 0.009) out.push({ k: 'over', label: 'زيادة عن المتبقي', amount: rem, need: 0, partial: false });
  return out;
}

module.exports = {
  BASE_URL,
  PAY_PATH,
  INQUIRE_PATH,
  HOSTED_PREFIX,
  PAYMENT_OPTIONS,
  ACCOUNT_ENABLED_OPTIONS,
  INSTALLMENT_OPTIONS,
  MIN_INSTALLMENTS_AMOUNT,
  paymentOptionsFor,
  milestoneDue,
  allocate,

  settlementEta,
  nextTransferDay,
  addBusinessDays,
  isTransferDay,
  isoDate,
  MILESTONES,
  milestoneRef,
  parseRef,
  buildPayRequest,
  createPayLink,
  productCodeOf,
  feeTolerance,
  FEE_TOLERANCE_PCT,
  FEE_TOLERANCE_MIN,
  callbackBaseString,
  amountVariants,
  verifyCallback,
  applyCallback,
  inquire,
};
