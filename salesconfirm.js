'use strict';

/**
 * salesconfirm.js — بوابة تأكيد العميل (بيانات + سعر)
 *
 * بند ٤٠٨: مفيش عرض سعر يتبعت لعميل قبل سجل تأكيد بيانات من العميل نفسه.
 * بند ١٦٨: مفيش تفعيل طلب ولا بدء رحلة قبل سجل تأكيد السعر النهائي كتابةً،
 *          مع وقت التأكيد وهوية اللي أكّد.
 *
 * الموديول مستقل: مفيش قاعدة ولا سيرفر ولا require لأي حاجة من المشروع.
 * التخزين بحقن تبعية (store) وبس: store.load(orderId) و store.save(state).
 * الساعة والهاش بيتحقنوا كمان، عشان الاختبار يبقى حتمي.
 */

const crypto = require('crypto');

const REASONS = {
  DATA_NOT_CONFIRMED: 'بيانات العميل مش مؤكدة',
  PRICE_NOT_CONFIRMED: 'السعر النهائي مش مؤكد كتابةً من العميل',
  STAFF_CANNOT_CONFIRM: 'التأكيد لازم يكون من العميل نفسه، مش من الستاف',
  PRICE_CONFIRMATION_STALE: 'التأكيد على نسخة سعر قديمة',
  SNAPSHOT_CHANGED: 'البيانات اتغيرت بعد التأكيد، لازم تأكيد جديد',
  MISSING_INPUT: 'بيانات ناقصة للتأكيد',
  NOT_CONFIRMED_YET: 'مفيش تأكيد مسجل للطلب'
};

class ConfirmError extends Error {
  constructor(code, detail) {
    const base = REASONS[code] || code;
    super(detail ? base + ' — ' + detail : base);
    this.name = 'ConfirmError';
    this.code = code;
    this.detail = detail || null;
  }
}

function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(stableStringify).join(',') + ']';
  const keys = Object.keys(value).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + stableStringify(value[k])).join(',') + '}';
}

function defaultDigest(value) {
  return crypto.createHash('sha256').update(stableStringify(value)).digest('hex');
}

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function emptyState(orderId) {
  return { orderId: orderId, data: null, price: null, history: [] };
}

function createSalesConfirm(deps) {
  if (!deps || !deps.store) throw new Error('salesconfirm: محتاج store فيه load و save');
  const store = deps.store;
  const now = deps.now || (() => new Date());
  const digest = deps.digest || defaultDigest;

  function load(orderId) {
    const saved = store.load(orderId);
    if (!saved) return emptyState(orderId);
    return {
      orderId: orderId,
      data: saved.data || null,
      price: saved.price || null,
      history: Array.isArray(saved.history) ? saved.history.slice() : []
    };
  }

  function save(state) {
    store.save(state.orderId, state);
    return state;
  }

  // سجل التأكيدات: مدخل واحد لكل تأكيد، وحالته بتتغير لما يتلغي أو يتبدل
  function markStatus(state, kind, hash, status, extra) {
    for (let i = state.history.length - 1; i >= 0; i--) {
      const h = state.history[i];
      if (h.kind === kind && h.hash === hash) {
        Object.assign(h, { status: status }, extra || {});
        return true;
      }
    }
    return false;
  }

  function stamp() {
    const d = now();
    const date = d instanceof Date ? d : new Date(d);
    if (Number.isNaN(date.getTime())) throw new ConfirmError('MISSING_INPUT', 'وقت غير صالح');
    return date.toISOString();
  }

  function customerActor(actor) {
    if (!isPlainObject(actor) || !actor.type) {
      throw new ConfirmError('MISSING_INPUT', 'هوية اللي أكّد (actor.type)');
    }
    const type = String(actor.type).toLowerCase();
    if (type !== 'customer') {
      throw new ConfirmError('STAFF_CANNOT_CONFIRM', String(actor.id || type));
    }
    return { type: 'customer', id: actor.id == null ? null : String(actor.id), phone: actor.phone || null };
  }

  function baseRecord(kind, input, actor) {
    return {
      kind: kind,
      at: stamp(),
      actor: actor,
      channel: String(input.channel || '').trim() || 'unknown',
      ip: input.ip || null,
      userAgent: input.userAgent || null,
      status: 'active'
    };
  }

  /** تأكيد بيانات العميل — البوابة ١ (بند ٤٠٨) */
  function confirmData(input) {
    if (!isPlainObject(input)) throw new ConfirmError('MISSING_INPUT', 'مفيش مدخلات');
    const orderId = input.orderId;
    if (!orderId) throw new ConfirmError('MISSING_INPUT', 'orderId');
    if (!isPlainObject(input.snapshot) || Object.keys(input.snapshot).length === 0) {
      throw new ConfirmError('MISSING_INPUT', 'نسخة البيانات اللي العميل بيأكدها');
    }

    const state = load(orderId);
    const hash = digest(input.snapshot);
    const actor = customerActor(input.actor);

    // نفس التأكيد تاني = idempotent، مش سجل جديد
    if (state.data && state.data.hash === hash && state.data.actor.id === actor.id) {
      return { record: state.data, created: false, state: state };
    }

    const record = Object.assign(baseRecord('data', input, actor), { hash: hash, snapshot: input.snapshot });
    if (state.data) {
      markStatus(state, 'data', state.data.hash, 'superseded', { supersededAt: record.at });
    }
    state.data = record;
    state.history.push(record);
    save(state);
    return { record: record, created: true, state: state };
  }

  /** تأكيد السعر النهائي — البوابة ٢ (بند ١٦٨) */
  function confirmPrice(input) {
    if (!isPlainObject(input)) throw new ConfirmError('MISSING_INPUT', 'مفيش مدخلات');
    const orderId = input.orderId;
    if (!orderId) throw new ConfirmError('MISSING_INPUT', 'orderId');
    const quote = input.quote;
    if (!isPlainObject(quote)) throw new ConfirmError('MISSING_INPUT', 'عرض السعر');
    const number = quote.number == null ? '' : String(quote.number).trim();
    const version = quote.version == null ? '' : String(quote.version).trim();
    if (!number) throw new ConfirmError('MISSING_INPUT', 'رقم عرض السعر');
    // النسخة اختيارية: على برود مفيش نسخة على نفس الرقم — التعديل بيعمل عرض جديد برقم جديد.
    // لو اتـمرّرت نسخة بتتحفظ وبتتقارن، ولو ما اتـمرّرتش التأكيد بيتعلّق بالرقم بس.
    if (typeof quote.total !== 'number' || !Number.isFinite(quote.total) || quote.total < 0) {
      throw new ConfirmError('MISSING_INPUT', 'إجمالي السعر النهائي');
    }
    if (!isPlainObject(input.snapshot) || Object.keys(input.snapshot).length === 0) {
      throw new ConfirmError('MISSING_INPUT', 'نسخة السعر اللي العميل بيأكدها');
    }

    const state = load(orderId);
    const hash = digest({ quote: { number: number, version: version, total: quote.total, currency: quote.currency || null }, snapshot: input.snapshot });
    const actor = customerActor(input.actor);

    if (state.price && state.price.hash === hash) {
      return { record: state.price, created: false, state: state };
    }

    const record = Object.assign(baseRecord('price', input, actor), {
      hash: hash,
      quoteNumber: number,
      quoteVersion: version || null,
      total: quote.total,
      currency: quote.currency || null,
      snapshot: input.snapshot
    });
    if (state.price) {
      markStatus(state, 'price', state.price.hash, 'superseded', { supersededAt: record.at });
    }
    state.price = record;
    state.history.push(record);
    save(state);
    return { record: record, created: true, state: state };
  }

  /** إلغاء تأكيد قائم — بيتنادى لما البيانات أو السعر يتغيروا */
  function invalidate(orderId, kind, reason) {
    if (!orderId) throw new ConfirmError('MISSING_INPUT', 'orderId');
    if (kind !== 'data' && kind !== 'price') throw new ConfirmError('MISSING_INPUT', 'نوع التأكيد (data أو price)');
    const state = load(orderId);
    const current = state[kind];
    if (!current) return { invalidated: false, state: state };
    const at = stamp();
    markStatus(state, kind, current.hash, 'invalidated', { invalidatedAt: at, invalidReason: reason || null });
    state[kind] = null;
    save(state);
    return { invalidated: true, at: at, state: state };
  }

  function verdict(ok, code, extra) {
    if (ok) return { allowed: true, code: null, missing: null, detail: null };
    return Object.assign({ allowed: false, code: code, missing: REASONS[code] || code, detail: null }, extra || {});
  }

  /** هل ينفع نطلع عرض سعر للعميل؟ */
  function canQuote(orderId, opts) {
    const options = opts || {};
    const state = load(orderId);
    if (!state.data) return verdict(false, 'DATA_NOT_CONFIRMED');
    if (options.snapshotHash && options.snapshotHash !== state.data.hash) {
      return verdict(false, 'SNAPSHOT_CHANGED');
    }
    return verdict(true);
  }

  /** هل ينفع نفعّل الطلب أو نبدأ رحلة؟ */
  function canActivate(orderId, opts) {
    const options = opts || {};
    const state = load(orderId);
    if (!state.price) return verdict(false, 'PRICE_NOT_CONFIRMED');
    const p = state.price;
    if (options.quoteNumber != null && String(options.quoteNumber) !== p.quoteNumber) {
      return verdict(false, 'PRICE_CONFIRMATION_STALE', { confirmedQuoteNumber: p.quoteNumber });
    }
    if (options.quoteVersion != null && p.quoteVersion && String(options.quoteVersion) !== p.quoteVersion) {
      return verdict(false, 'PRICE_CONFIRMATION_STALE', { confirmedQuoteVersion: p.quoteVersion });
    }
    if (typeof options.priceTotal === 'number' && options.priceTotal !== p.total) {
      return verdict(false, 'PRICE_CONFIRMATION_STALE', { confirmedTotal: p.total });
    }
    if (options.snapshotHash && options.snapshotHash !== p.hash) {
      return verdict(false, 'SNAPSHOT_CHANGED');
    }
    return verdict(true);
  }

  function assertCanQuote(orderId, opts) {
    const v = canQuote(orderId, opts);
    if (!v.allowed) throw new ConfirmError(v.code, v.detail);
    return v;
  }

  function assertCanActivate(orderId, opts) {
    const v = canActivate(orderId, opts);
    if (!v.allowed) throw new ConfirmError(v.code, v.detail);
    return v;
  }

  /** حالة الطلب للستاف: شارة «بيانات مؤكدة / مش مؤكدة» وتأكيد السعر */
  function stateOf(orderId) {
    const state = load(orderId);
    return {
      orderId: orderId,
      dataConfirmed: !!state.data,
      dataConfirmedAt: state.data ? state.data.at : null,
      dataConfirmedBy: state.data ? state.data.actor : null,
      priceConfirmed: !!state.price,
      priceConfirmedAt: state.price ? state.price.at : null,
      priceConfirmedBy: state.price ? state.price.actor : null,
      quoteNumber: state.price ? state.price.quoteNumber : null,
      quoteVersion: state.price ? state.price.quoteVersion : null,
      total: state.price ? state.price.total : null,
      history: state.history.slice()
    };
  }

  return {
    confirmData: confirmData,
    confirmPrice: confirmPrice,
    invalidate: invalidate,
    canQuote: canQuote,
    canActivate: canActivate,
    assertCanQuote: assertCanQuote,
    assertCanActivate: assertCanActivate,
    stateOf: stateOf
  };
}

module.exports = { createSalesConfirm, ConfirmError, REASONS, defaultDigest, stableStringify };
