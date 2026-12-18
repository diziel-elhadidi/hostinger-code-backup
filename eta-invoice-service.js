'use strict';
/**
 * Diziel — ETA e-Invoice service (standalone module).
 *
 * حدود الموديول: كل حاجة ليها علاقة بمصلحة الضرائب (ETA) بتعدّي من هنا.
 * مفيش أي استدعاء مباشر من باقي الكود للـ API — server.js بينادي الدوال اللي تحت بس.
 *
 * الأوضاع (mode):
 *   off      — مفيش إرسال ولا تسجيل. الدالة بترجع {skipped:true}.
 *   sandbox  — بيبني الفاتورة ويتحقق منها، وبيرجع رد محاكاة من غير شبكة.
 *   live     — بيجيب توكن ويبعت للمصلحة فعلاً.
 *
 * الاعتماديات: Node 18+ (fetch عالمي). مفيش مكتبات خارجية.
 */

const crypto = require('node:crypto');

const DEFAULTS = {
  mode: 'off',
  tokenUrl: {
    sandbox: 'https://id.preprod.eta.gov.eg/connect/token',
    live: 'https://id.eta.gov.eg/connect/token',
  },
  apiBase: {
    sandbox: 'https://api.preprod.invoicing.eta.gov.eg',
    live: 'https://api.invoicing.eta.gov.eg',
  },
  scope: 'InvoicingAPI',
  timeoutMs: 20000,
};

class EtaError extends Error {
  constructor(code, message, detail) {
    super(message);
    this.name = 'EtaError';
    this.code = code;
    this.detail = detail;
  }
}

function round5(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100000) / 100000;
}

/** بيقرأ الإعدادات من كائن (settings/env) ويتحقق منها. مفيش سر مكتوب في الكود. */
function resolveConfig(raw = {}) {
  const mode = String(raw.ETA_MODE || DEFAULTS.mode).toLowerCase();
  if (!['off', 'sandbox', 'live'].includes(mode)) {
    throw new EtaError('BAD_MODE', 'وضع ETA غير معروف: ' + mode);
  }
  const cfg = {
    mode,
    clientId: raw.ETA_CLIENT_ID || '',
    clientSecret: (function () { try { return require('./secrets').get('ETA_CLIENT_SECRET', { actor: 'system', why: 'eta client secret' }) || ''; } catch (e) { return raw.ETA_CLIENT_SECRET || ''; } })(), // من الخزنة (secrets.js)
    tokenUrl: raw.ETA_TOKEN_URL || DEFAULTS.tokenUrl[mode],
    apiBase: raw.ETA_API_BASE || DEFAULTS.apiBase[mode],
    scope: raw.ETA_SCOPE || DEFAULTS.scope,
    timeoutMs: Number(raw.ETA_TIMEOUT_MS || DEFAULTS.timeoutMs),
    seller: {
      trn: raw.ETA_SELLER_TRN || '',
      name: raw.ETA_SELLER_NAME || '',
      branchId: raw.ETA_SELLER_BRANCH_ID || '0',
      activityCode: raw.ETA_ACTIVITY_CODE || '',
      address: raw.ETA_SELLER_ADDRESS || {},
    },
    signing: {
      // التوقيع بيتم بره الموديول ده (خدمة توقيع أو شهادة الختم الإلكتروني).
      enabled: Boolean(raw.ETA_SIGNING_ENABLED),
      signer: raw.ETA_SIGNER || null, // دالة async (documentJson) => signatures[]
      // 2026-12-12: مكان توكن الختم الإلكتروني — كله من الإعدادات، ومفيش سر في الكود.
      certPath: raw.ETA_CERT_PATH || null,       // مسار ملف الشهادة (PKCS#12/PEM) لو التوقيع بالملف
      certSerial: raw.ETA_CERT_SERIAL || null,   // سيريال الشهادة لاختيارها من التوكن
      pkcs11Lib: raw.ETA_PKCS11_LIB || null,     // مكتبة التوكن لو التوقيع عبر PKCS#11
      pin: (function () { try { return require('./secrets').get('ETA_CERT_PIN', { actor: 'system', why: 'eta e-seal pin' }) || ''; } catch (e) { return ''; } })(),
    },
  };
  if (mode === 'live') {
    for (const k of ['clientId', 'clientSecret']) {
      if (!cfg[k]) throw new EtaError('MISSING_CONFIG', 'إعداد ناقص للوضع الحي: ' + k);
    }
    if (!cfg.seller.trn || !cfg.seller.activityCode) {
      throw new EtaError('MISSING_CONFIG', 'رقم التسجيل الضريبي أو كود النشاط ناقص');
    }
  }
  return cfg;
}

/** توكن OAuth مع كاش لحد انتهاء صلاحيته. */
function createTokenCache() {
  let cached = null; // {token, expiresAt}
  return {
    async get(cfg, fetchImpl) {
      if (cached && cached.expiresAt > Date.now() + 60000) return cached.token;
      const basic = Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`).toString('base64');
      const body = new URLSearchParams({ grant_type: 'client_credentials', scope: cfg.scope });
      const res = await fetchImpl(cfg.tokenUrl, {
        method: 'POST',
        headers: {
          Authorization: 'Basic ' + basic,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body,
        signal: AbortSignal.timeout(cfg.timeoutMs),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.access_token) {
        throw new EtaError('TOKEN_FAILED', 'فشل جلب التوكن: ' + (json.error || res.status), json);
      }
      cached = {
        token: json.access_token,
        expiresAt: Date.now() + Math.max(60, Number(json.expires_in || 3600) - 120) * 1000,
      };
      return cached.token;
    },
    clear() {
      cached = null;
    },
  };
}

/** بيبني مستند الفاتورة بالشكل اللي ETA بتطلبه (invoice v1.0). */
function buildInvoice(input) {
  const {
    internalId,
    issuedAt, // Date أو ISO string — يتحول UTC
    seller,
    buyer,
    lines,
    currency = 'EGP',
    serviceDeliveryDate,
    purchaseOrderReference,
  } = input;

  if (!internalId) throw new EtaError('BAD_INPUT', 'رقم الفاتورة الداخلي مطلوب');
  if (!seller || !seller.trn) throw new EtaError('BAD_INPUT', 'رقم تسجيل البائع مطلوب');
  if (!Array.isArray(lines) || lines.length === 0) {
    throw new EtaError('BAD_INPUT', 'الفاتورة يجب أن يكون فيها بند واحد على الأقل');
  }

  const issued = new Date(issuedAt || Date.now());
  if (Number.isNaN(issued.getTime())) throw new EtaError('BAD_INPUT', 'تاريخ الإصدار غير صالح');
  if (issued.getTime() > Date.now() + 60000) {
    throw new EtaError('BAD_INPUT', 'تاريخ الإصدار لا يكون في المستقبل');
  }

  let totalSales = 0;
  let totalDiscount = 0;
  let totalTax = 0;

  const invoiceLines = lines.map((l, idx) => {
    const qty = Number(l.quantity);
    const price = Number(l.unitPrice);
    if (!(qty > 0) || !(price >= 0)) {
      throw new EtaError('BAD_LINE', 'كمية أو سعر غير صالح في البند ' + (idx + 1));
    }
    const salesTotal = round5(qty * price);
    const discount = round5(Number(l.discount || 0));
    const net = round5(salesTotal - discount);
    const rate = Number(l.taxRate == null ? 0 : l.taxRate);
    const tax = round5(net * rate);
    totalSales = round5(totalSales + salesTotal);
    totalDiscount = round5(totalDiscount + discount);
    totalTax = round5(totalTax + tax);

    const line = {
      description: String(l.description || '').slice(0, 500),
      itemType: l.itemType || 'EGS',
      itemCode: l.itemCode,
      unitType: l.unitType || 'EA',
      quantity: qty,
      unitPrice: price,
      salesTotal,
      total: net,
      netTotal: net,
      discount: { amount: discount, rate: salesTotal ? round5((discount / salesTotal) * 100) : 0 },
      taxesTotal: tax,
      totalTaxAmount: tax,
      taxRate: rate,
      taxType: l.taxType || 'T1',
    };
    if (!line.itemCode) throw new EtaError('BAD_LINE', 'كود الصنف/الخدمة مطلوب في البند ' + (idx + 1));
    return line;
  });

  const netAmount = round5(totalSales - totalDiscount);
  const totalAmount = round5(netAmount + totalTax);

  const receiver = {
    type: buyer && buyer.type ? buyer.type : 'B',
    id: buyer && buyer.id ? String(buyer.id) : undefined,
    name: buyer && buyer.name ? buyer.name : undefined,
  };
  if (buyer && buyer.address) receiver.address = buyer.address;

  return {
    issuer: {
      type: 'B',
      id: seller.trn,
      name: seller.name,
      address: Object.assign({ country: 'EG', branchId: seller.branchId || '0' }, seller.address || {}),
    },
    receiver,
    documentType: 'i',
    documentTypeVersion: '1.0',
    dateTimeIssued: issued.toISOString().replace(/\.\d{3}Z$/, 'Z'),
    taxpayerActivityCode: seller.activityCode,
    internalId: String(internalId),
    ...(purchaseOrderReference ? { purchaseOrderReference } : {}),
    ...(serviceDeliveryDate
      ? { serviceDeliveryDate: new Date(serviceDeliveryDate).toISOString().slice(0, 10) }
      : {}),
    invoiceLines,
    totalSalesAmount: totalSales,
    totalDiscountAmount: totalDiscount,
    netAmount,
    taxTotals: totalTax > 0 ? [{ taxType: 'T1', amount: totalTax }] : [],
    totalAmount,
    signatures: [],
    currency,
  };
}

function sha256(obj) {
  return crypto.createHash('sha256').update(JSON.stringify(obj)).digest('hex');
}

function createService(rawConfig, deps = {}) {
  const cfg = resolveConfig(rawConfig);
  const fetchImpl = deps.fetch || globalThis.fetch;
  const tokens = createTokenCache();
  const log = deps.log || (() => {});

  async function submit(document) {
    if (cfg.mode === 'off') return { skipped: true, reason: 'ETA_MODE=off' };

    const docHash = sha256(document);

    if (cfg.mode === 'sandbox') {
      // محاكاة: نفس شكل الرد الحقيقي، من غير شبكة.
      return {
        mode: 'sandbox',
        submissionId: 'SBX-' + docHash.slice(0, 12).toUpperCase(),
        acceptedDocuments: [{ uuid: crypto.randomUUID(), internalId: document.internalId }],
        rejectedDocuments: [],
        documentHash: docHash,
      };
    }

    // live
    if (!cfg.signing.enabled || typeof cfg.signing.signer !== 'function') {
      throw new EtaError('SIGNING_REQUIRED', 'الفاتورة محتاجة توقيع رقمي (CADES-BES) قبل الإرسال');
    }
    const signatures = await cfg.signing.signer(document);
    if (!Array.isArray(signatures) || signatures.length === 0) {
      throw new EtaError('SIGNING_REQUIRED', 'رجعت خدمة التوقيع بلا توقيع');
    }
    const signed = Object.assign({}, document, { signatures });

    const token = await tokens.get(cfg, fetchImpl);
    const res = await fetchImpl(cfg.apiBase + '/api/v1.0/documentsubmissions/', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ documents: [signed] }),
      signal: AbortSignal.timeout(cfg.timeoutMs),
    });
    const json = await res.json().catch(() => ({}));
    if (res.status === 401) {
      tokens.clear();
      throw new EtaError('UNAUTHORIZED', 'التوكن مرفوض — بيتجدد في المحاولة الجاية', json);
    }
    if (res.status === 429) {
      throw new EtaError('RATE_LIMITED', 'تجاوز حد الطلبات على المصلحة', json);
    }
    if (!res.ok && res.status !== 202) {
      throw new EtaError('SUBMIT_FAILED', 'فشل إرسال الفاتورة: ' + res.status, json);
    }
    log('eta.submitted', { internalId: document.internalId, submissionId: json.submissionId });
    return Object.assign({ mode: 'live', documentHash: docHash }, json);
  }

  return { cfg, submit, buildInvoice, _tokens: tokens };
}

// 2026-12-12: حالة توكن الختم الإلكتروني — وجود/غياب بس، من غير أي قيمة.
function signingStatus(raw) {
  let cfg = null, err = null;
  try { cfg = resolveConfig(raw || {}); } catch (e) { err = e.message; }
  if (!cfg) return { ok: false, error: err };
  const s = cfg.signing || {};
  return {
    ok: true,
    mode: cfg.mode,
    enabled: !!s.enabled,
    signer_fn: typeof s.signer === 'function',
    cert_path: !!s.certPath,
    cert_serial: !!s.certSerial,
    pkcs11_lib: !!s.pkcs11Lib,
    pin_present: !!s.pin,
    ready: !!(s.enabled && (typeof s.signer === 'function' || s.certPath || s.pkcs11Lib) && s.pin),
    note: 'التوقيع CADES-BES على هاش SHA-256 للنسخة القانونية من المستند — والتوقيع نفسه يتم خارج هذا الموديول.'
  };
}
module.exports = { createService, buildInvoice, resolveConfig, EtaError, signingStatus };

/* ------------------------- self test (node eta-invoice-service.js) ------------------------- */
if (require.main === module) {
  const assert = require('node:assert');
  const seller = {
    trn: '10201020102',
    name: 'الشبكة العنكبوتية للنقل البري، وتعمل باسم ديزل',
    branchId: '0',
    activityCode: '4923',
    address: { governate: 'القاهرة', regionCity: 'المعادي', street: 'شارع ١', buildingNumber: '١' },
  };
  const lines = [
    { description: 'نقل شحنة بالشاحنة القاهرة ← أسيوط', itemType: 'EGS', itemCode: 'EG-4923-001', unitType: 'EA', quantity: 1, unitPrice: 30000, taxRate: 0.14 },
  ];

  const doc = buildInvoice({ internalId: 'INV-1001', issuedAt: '2026-12-06T01:00:00Z', seller, buyer: { type: 'B', id: '20020020020', name: 'شركة العميل' }, lines });
  assert.equal(doc.documentType, 'i');
  assert.equal(doc.totalSalesAmount, 30000);
  assert.equal(doc.netAmount, 30000);
  assert.equal(doc.totalAmount, 34200);
  assert.equal(doc.taxTotals[0].amount, 4200);
  assert.equal(doc.dateTimeIssued, '2026-12-06T01:00:00Z');

  // وضع off
  const off = createService({ ETA_MODE: 'off' });
  off.submit(doc).then((r) => assert.equal(r.skipped, true));

  // وضع sandbox
  const sbx = createService({ ETA_MODE: 'sandbox' });
  sbx.submit(doc).then((r) => {
    assert.equal(r.mode, 'sandbox');
    assert.ok(r.submissionId.startsWith('SBX-'));
    assert.equal(r.acceptedDocuments[0].internalId, 'INV-1001');

    // live من غير توقيع = مرفوض
    const live = createService({ ETA_MODE: 'live', ETA_CLIENT_ID: 'x', ETA_CLIENT_SECRET: 'y', ETA_SELLER_TRN: '10201020102', ETA_ACTIVITY_CODE: '4923' });
    return live.submit(doc).catch((e) => {
      assert.equal(e.code, 'SIGNING_REQUIRED');
      console.log('ETA self-test: OK');
    });
  }).catch((e) => {
    console.error('ETA self-test failed:', e);
    process.exitCode = 1;
  });
}
