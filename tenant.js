'use strict';
// tenant.js — طبقة الشركة الواحدة (تحضير التأجير لشركات تانية / multi-tenant)
//
// الغرض: مصدر واحد لكل ما يخص «الشركة الحالية»: العلامة، الدومينات، مسارات البيانات،
// والقيم الافتراضية للإعدادات عند أول تشغيل لشركة جديدة.
//
// قواعد ثابتة في الملف ده (مش قابلة للتفاوض):
//   ١) مفيش أي رقم فلوس هنا. العمولة والضريبة والتأمين ورسوم البوليصة تفضل مفاتيح
//      في جدول settings زي ما هي — الطبقة دي مابتعرّفش قيم مالية ولا بتغيّرها.
//   ٢) مفيش أي استعلام قاعدة بيانات هنا. الطبقة بتقرا ملفات JSON بس، فتقدر تُقرا
//      قبل ما القاعدة تفتح (envguard/hostinger) من غير أي أثر جانبي.
//   ٣) الشركة الحالية = process.env.TENANT، ولو مش موجودة = الدومين، والافتراضي «diziel».
//      الافتراضي مقصود: السلوك الحالي لازم يفضل زي ما هو لو مفيش أي إعداد جديد.
//
// مفيش أي ملف قائم بيقرا من الطبقة دي في المرحلة الحالية — التحضير مضاف مش موصّل،
// فمفيش أي تغيير في السلوك. التيست: test/TENANT-PARITY.test.js

const fs = require('node:fs');
const path = require('node:path');

const DIR = process.env.DZ_TENANTS_DIR || path.join(__dirname, 'tenants');
const DEFAULT_ID = 'diziel';
const _cache = new Map();

function normHost(host) {
  return String(host || '').trim().toLowerCase().replace(/:\d+$/, '').replace(/^www\./, '');
}

function listTenants() {
  let files = [];
  try { files = fs.readdirSync(DIR).filter((f) => f.endsWith('.json')); } catch (e) { return []; }
  return files.map((f) => f.replace(/\.json$/, '')).sort();
}

function load(id) {
  const key = String(id || '').trim().toLowerCase();
  if (!key) return null;
  if (_cache.has(key)) return _cache.get(key);
  let t = null;
  try {
    t = JSON.parse(fs.readFileSync(path.join(DIR, key + '.json'), 'utf8'));
  } catch (e) {
    t = null;
  }
  if (t) {
    // تثبيت الشكل: أي ملف شركة ناقص حقل أساسي يبقى غير صالح، مش «شبه صالح»
    const okShape = t && t.id === key && t.brand && t.brand.name_ar && t.brand.name_en && Array.isArray(t.brand.domains);
    if (!okShape) t = null;
  }
  _cache.set(key, t);
  return t;
}

function idFromHost(host) {
  const h = normHost(host);
  if (!h) return null;
  for (const id of listTenants()) {
    const t = load(id);
    if (!t) continue;
    if ((t.brand.domains || []).some((d) => normHost(d) === h)) return id;
  }
  return null;
}

// resolve({host, env}) → {id, source, tenant} — source يوضّح القرار: env | host | default
function resolve(opts) {
  const o = opts || {};
  const envId = String(o.env != null ? o.env : (process.env.TENANT || '')).trim().toLowerCase();
  if (envId) {
    const t = load(envId);
    if (!t) return { id: null, source: 'env-unknown', tenant: null };
    return { id: t.id, source: 'env', tenant: t };
  }
  // ٢٠٢٦-١٢-٣١ (قاعدة محمد): دومين معلن لشركة ⇒ شركته. دومين مش معلن ⇒ **مفيش شركة**،
  // مش رجوع لديزل — عشان دومين حد تاني مايتلبّسش هوية ديزل. الافتراضي للحالات اللي
  // مفيهاش دومين أصلاً (نداء داخلي/سكربت) بس.
  const hasHost = String(o.host == null ? '' : o.host).trim() !== '';
  if (hasHost) {
    const hostId = idFromHost(o.host);
    if (hostId) return { id: hostId, source: 'host', tenant: load(hostId) };
    return { id: null, source: 'host-unknown', tenant: null };
  }
  return { id: DEFAULT_ID, source: 'default', tenant: load(DEFAULT_ID) };
}

function current(opts) {
  return resolve(opts).tenant;
}

function brand(opts) {
  const t = current(opts);
  return t ? t.brand : null;
}

function settingsDefaults(opts) {
  const t = current(opts);
  return (t && t.settings_defaults) || {};
}

function paths(opts) {
  const t = current(opts);
  return (t && t.paths) || {};
}


// حالة الترخيص: المالك (ديزل) مابينتهيش، والمستأجر بيقف عند expires_at.
// fail-closed: ترخيص ناقص أو تاريخ مش مفهوم = موقوف، مش مفتوح.
function licenceState(opts) {
  const o = opts || {};
  const t = o.tenant || current(o);
  if (!t) return { ok: false, reason: 'no-tenant', expires_at: null };
  const L = t.licence || {};
  if (L.type === 'owner') return { ok: true, reason: 'owner', expires_at: null };
  const at = L.expires_at ? Date.parse(L.expires_at) : NaN;
  if (!Number.isFinite(at)) return { ok: false, reason: 'no-expiry', expires_at: L.expires_at || null };
  const now = o.now ? Date.parse(o.now) : Date.now();
  return { ok: at > now, reason: at > now ? 'active' : 'expired', expires_at: L.expires_at };
}

// الشركة الحالية لو ترخيصها ساري، وإلا null — بتتستخدم عند الدخول مش عند العرض.
function activeTenant(opts) {
  const t = (opts && opts.tenant) || current(opts);
  if (!t) return null;
  return licenceState(Object.assign({}, opts, { tenant: t })).ok ? t : null;
}


// هل الدومين ده مسموح يعرض علامة شركة؟ نداء داخلي (مفيش دومين) = أيوه، ودومين معلن = أيوه،
// وأي دومين تاني = لأ (قاعدة محمد: مايتلبّسش هوية ديزل).
function brandingAllowed(host) {
  const h = String(host == null ? '' : host).trim();
  if (!h) return true;
  return !!idFromHost(h);
}


// الهارنس/التطوير المحلي: دومين محلي مش تهديد انتحال — مابيتقفلش.
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '::1', '0.0.0.0'];
function isLocalHost(host) {
  let h = String(host || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  // شيل البورت بس لو مش IPv6 — '::1' فيه أكتر من نقطتين، وشيل ':1' منها بيكسرها
  if ((h.match(/:/g) || []).length === 1) h = h.replace(/:\d+$/, '');
  return LOCAL_HOSTS.includes(h);
}

// هل الدومين ده ممنوع يعرض صفحات HTML عامة؟ (قاعدة محمد ٣١/١٢)
// دومين معلن أو محلي أو نداء داخلي = مسموح · أي دومين تاني = ممنوع (404 عند التقديم).
function hostBlocked(host) {
  const h = String(host == null ? '' : host).trim();
  if (!h) return false;
  if (isLocalHost(h)) return false;
  return !idFromHost(h);
}

module.exports = {
  DIR, DEFAULT_ID,
  listTenants, load, resolve, current, brand, settingsDefaults, paths,
  idFromHost, normHost, licenceState, activeTenant, brandingAllowed, isLocalHost, hostBlocked,
};
