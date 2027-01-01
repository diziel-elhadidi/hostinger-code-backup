'use strict';
// ============================================================================
// vendorportal.js — VENDOR-SELF-ACCESS-DEAD-BRANCH (٣١ ديسمبر ٢٠٢٦)
//
// المشكلة اللي بيحلها: مساحة /api/vendor-admin/* مقفولة على حسابات الموظفين بحارس عام
// قبل ما الطلب يوصل للموديول — فالفرع اللي كان بيسمح للمزود يقرا مستنداته بنفسه
// (vendordocs.js:129) كان **كود ميت**. وكل وصول المزود لبياناته محتاج مساحة تانية.
//
// الحل (ب): مساحة رقيقة /api/portal/vendor/* لحساب المزود بس، بتنادي نفس دوال الموديولات
// الموجودة بعد ما تحدد طرفه من الجلسة. **الطرف بييجي من الجلسة مش من الـquery** —
// فأي محاولة يقرا بيانات طرف تاني بتتجاهل، والفلتر بالطرف في مكان واحد.
//
//   GET /api/portal/vendor/me          طرف المزود + نوعه + الإيقاف
//   GET /api/portal/vendor/docs        مستندات طرف المزود
//   GET /api/portal/vendor/roles       أدوار حسابه وصلاحيات كل دور
//   GET /api/portal/vendor/credits     حد الائتمان وملخصه
//   GET /api/portal/vendor/settlements تسويات آخر الشهر لطرفه
//   GET /api/portal/vendor/purchases · POST /api/portal/vendor/purchases/decide  طلبات الشراء بتاعته (قرار المزود)
//
// مساحة الموظف (vendor-admin) مابتتوسّعش: كل مسار هنا بيتحقق من طرف الجلسة الأول.
// ============================================================================
const D = require('./db');
const RL = require('./vendorreadlog');   // سجل قراءة: مين قرا بيانات مين (مفاتيح بس)

const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };

// طرف المزود من الجلسة — نقطة واحدة، مفيش باراميتر طرف من العميل
function partyOf(u) {
  if (!u || u.role !== 'portal') throw forbid('المساحة دي لحساب المزود (بوابة) بس');
  const code = String(u.party || '').trim();
  if (!code) throw forbid('حسابك مش مربوط بمزود — كلّم مسؤول الحساب');
  const row = D.db.prepare('SELECT code,name,type,status,approval FROM parties WHERE code=?').get(code);
  if (!row) throw nf('المزود مش موجود');
  return row;
}

function summary(row) {
  const VS = require('./vendorsuspend');
  let suspended = false, reason = null;
  try { suspended = !!VS.isSuspended(row.code); } catch (e) { }
  try { const a = VS.activeOf && VS.activeOf(row.code); if (a && a.reason) reason = a.reason; } catch (e) { }
  return { party: row.code, name: row.name, status: row.status, approval: row.approval, suspended, suspended_reason: reason };
}

async function route(ctx) {
  const { p, method, u, send } = ctx;
  if (!p || p[0] !== 'portal' || p[1] !== 'vendor') return false;
  if (!u) throw forbid('محتاج تسجيل دخول');
  const row = partyOf(u);                       // ٤٠٣ لو مش حساب مزود، ٤٠٤ لو طرفه مش موجود
  const what = p[2] || 'me';
  // سجل القراءة: الحساب · الطرف · الكيان · المسار — من غير أي قيم بيانات، والفشل مايمنعش القراءة
  const _log = (entity) => RL.note({ user_id: u.id, username: u.username, party: row.code, entity, entity_id: row.code, path: 'portal/vendor/' + what });
  // المزود بيعدّل كتالوجه هو (البند/السعر/المخزون) — الطرف من الجلسة، والسعر بيمر على تدقيق الموظف
  if (what === 'catalog' && method === 'POST') {
    const VC = require('./vendorcatalog');
    const b = await ctx.readBody(ctx.req);
    _log('vendor_catalog');
    send(ctx.res, 200, VC.upsert(Object.assign({}, b || {}, { party: row.code }), u));
    return true;
  }
  // VENDOR-PURCHASE-SELF (١ يناير ٢٠٢٧): طلبات الشراء من مساحة المزود. الطرف بييجي من الجلسة
  // (partyOf فوق + partyOf جوه vendorpurchase)، ومفيش أي party من العميل. القرار على طلب مش بتاعه ⇒ ٤٠٣
  // من vendorpurchase.decide نفسها (بتقارن row.party بالطرف اللي في الجلسة).
  if (what === 'purchases' && method === 'POST' && p[3] === 'decide') {
    const VP = require('./vendorpurchase');
    const b = await ctx.readBody(ctx.req);
    _log('vendor_purchase');
    send(ctx.res, 200, VP.decide(b || {}, u));
    return true;
  }
  if (method !== 'GET') throw forbid('المساحة دي للقراءة بس — التعديل من مساحة الموظف');

  if (what === 'purchases') {
    const VP = require('./vendorpurchase');
    const q = (ctx.url && ctx.url.searchParams) || new URLSearchParams('');
    _log('vendor_purchase');
    send(ctx.res, 200, Object.assign({ party: row.code }, VP.list({ truck: q.get('truck'), status: q.get('status') }, u)));
    return true;
  }

  if (what === 'me') { _log('party'); send(ctx.res, 200, summary(row)); return true; }

  // UJ-GAP-04: فواتير المزود — قراءة بس، والطرف من الجلسة (مسار البوابة، لأن بوابة الصلاحيات
  // العامة بتمنع دور portal على vendor-admin/* قبل ما الموديول يتنادى — نفس عيلة VENDOR-SELF-ACCESS)
  if (what === 'invoices') {
    _log('invoices');
    const VI = require('./vendorinvoice');
    send(ctx.res, 200, VI.mine(u, ctx.url && ctx.url.searchParams));
    return true;
  }

  if (what === 'docs') {
    _log('vendor_docs');
    const VD = require('./vendordocs');
    send(ctx.res, 200, Object.assign(summary(row), { docs: VD.list(row.code) }));
    return true;
  }

  if (what === 'catalog') {
    const VC = require('./vendorcatalog');
    _log('vendor_catalog');
    send(ctx.res, 200, { party: row.code, rows: VC.catalogOf(row.code) });
    return true;
  }

  if (what === 'roles') {
    _log('account_roles');
    const VR = require('./vendorroles');
    const links = D.db.prepare('SELECT party,role,set_by,at FROM account_role_links WHERE user_id=? ORDER BY id').all(Number(u.id));
    let perms = []; try { perms = VR.permsOfUser(Number(u.id)) || []; } catch (e) { perms = []; }
    send(ctx.res, 200, { user_id: Number(u.id), party: row.code, roles: links, perms });
    return true;
  }

  if (what === 'credits') {
    _log('vendor_credit_limits');
    const row2 = D.db.prepare('SELECT * FROM vendor_credit_limits WHERE party=?').get(row.code) || null;
    send(ctx.res, 200, { party: row.code, credit: row2 });
    return true;
  }

  if (what === 'settlements') {
    _log('vendor_settlements');
    const rows = D.db.prepare('SELECT * FROM vendor_settlements WHERE party=? ORDER BY period DESC, id DESC LIMIT 24').all(row.code);
    send(ctx.res, 200, { party: row.code, settlements: rows });
    return true;
  }

  throw nf('مسار غير معروف في مساحة المزود');
}

module.exports = { route, partyOf, summary };
