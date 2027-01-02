'use strict';

/**
 * customerowner.js — ملكية العميل (بند ٣٨٥)
 *
 * البند مش «تنظيف ١٠٣ صف»: جدول parties مفيهوش عمود مالك أصلًا. فالمطلوب
 * ملكية على مستوى السجل، وإسناد، ومنع عميل جديد من غير مالك.
 *
 * الموديول مستقل: مفيش قاعدة ولا سيرفر. التخزين والساعة بحقن تبعيات.
 * الـstore محتاج load(customerId) و save(customerId, record).
 */

const REASONS = {
  MISSING_INPUT: 'مدخلات ناقصة',
  NO_OWNER: 'العميل من غير مسؤول',
  UNKNOWN_CUSTOMER: 'مفيش عميل بالرقم ده'
};

class CustomerOwnerError extends Error {
  constructor(code, detail) {
    const base = REASONS[code] || code;
    super(detail ? base + ' — ' + detail : base);
    this.name = 'CustomerOwnerError';
    this.code = code;
    this.detail = detail || null;
  }
}

function key(value, label) {
  if (value === null || value === undefined) throw new CustomerOwnerError('MISSING_INPUT', label);
  const s = String(value).trim();
  if (!s) throw new CustomerOwnerError('MISSING_INPUT', label);
  return s;
}

function createCustomerOwner(deps) {
  if (!deps || !deps.store) throw new Error('customerowner: محتاج store فيه load و save');
  const store = deps.store;
  const now = deps.now || (() => new Date());

  function stamp() {
    const d = now();
    const date = d instanceof Date ? d : new Date(d);
    if (Number.isNaN(date.getTime())) throw new CustomerOwnerError('MISSING_INPUT', 'وقت غير صالح');
    return date.toISOString();
  }

  function read(customerId) {
    return store.load(customerId) || { customerId: customerId, ownerId: null, at: null, history: [] };
  }

  function write(record) {
    store.save(record.customerId, record);
    return record;
  }

  /** إسناد أو إعادة إسناد — التاريخ بيحتفظ بالقديم */
  function assign(customerId, ownerId, opts) {
    const cid = key(customerId, 'رقم العميل');
    const oid = key(ownerId, 'المسؤول');
    const options = opts || {};
    const rec = read(cid);
    const at = stamp();

    if (rec.ownerId === oid) {
      return { customerId: cid, ownerId: oid, changed: false, at: rec.at, record: rec };
    }

    rec.history.push({
      action: rec.ownerId ? 'reassign' : 'assign',
      from: rec.ownerId,
      to: oid,
      at: at,
      by: options.by ? String(options.by) : null,
      reason: options.reason ? String(options.reason) : null
    });
    rec.ownerId = oid;
    rec.at = at;
    write(rec);
    return { customerId: cid, ownerId: oid, changed: true, at: at, record: rec };
  }

  function unassign(customerId, opts) {
    const cid = key(customerId, 'رقم العميل');
    const options = opts || {};
    const rec = read(cid);
    if (!rec.ownerId) return { customerId: cid, ownerId: null, changed: false };
    const at = stamp();
    rec.history.push({
      action: 'unassign',
      from: rec.ownerId,
      to: null,
      at: at,
      by: options.by ? String(options.by) : null,
      reason: options.reason ? String(options.reason) : null
    });
    rec.ownerId = null;
    rec.at = at;
    write(rec);
    return { customerId: cid, ownerId: null, changed: true, at: at };
  }

  function ownerOf(customerId) {
    const cid = key(customerId, 'رقم العميل');
    const rec = store.load(cid);
    return rec ? rec.ownerId || null : null;
  }

  /** بيرمي NO_OWNER لو العميل من غير مسؤول — ده اللي بيتنادى قبل أي إسناد شغل */
  function requireOwner(customerId) {
    const cid = key(customerId, 'رقم العميل');
    const owner = ownerOf(cid);
    if (!owner) throw new CustomerOwnerError('NO_OWNER', cid);
    return owner;
  }

  /** منع إنشاء عميل من غير مسؤول */
  function assertCanCreateCustomer(input) {
    const ownerId = input && input.ownerId;
    if (!ownerId || !String(ownerId).trim()) {
      throw new CustomerOwnerError('NO_OWNER', 'عميل جديد من غير مسؤول');
    }
    return String(ownerId).trim();
  }

  /** العملاء اللي من غير مسؤول من قايمة عملاء جاية من القاعدة */
  function unowned(customers) {
    if (!Array.isArray(customers)) throw new CustomerOwnerError('MISSING_INPUT', 'قايمة العملاء');
    const out = [];
    for (const c of customers) {
      const cid = c && c.id != null ? c.id : c;
      if (cid == null) continue;
      if (!ownerOf(cid)) out.push(String(cid));
    }
    return out;
  }

  /** دفعة إسناد — لتنظيف العملاء الحاليين */
  function bulkAssign(rows, opts) {
    if (!Array.isArray(rows)) throw new CustomerOwnerError('MISSING_INPUT', 'صفوف الإسناد');
    const result = { assigned: 0, unchanged: 0, failed: [] };
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i] || {};
      try {
        const r = assign(row.customerId, row.ownerId, opts);
        if (r.changed) result.assigned += 1;
        else result.unchanged += 1;
      } catch (err) {
        result.failed.push({ index: i, customerId: row.customerId == null ? null : String(row.customerId), code: err.code || 'ERROR', detail: err.detail || null });
      }
    }
    return result;
  }

  function history(customerId) {
    const cid = key(customerId, 'رقم العميل');
    const rec = store.load(cid);
    return rec && Array.isArray(rec.history) ? rec.history.slice() : [];
  }

  return {
    assign: assign,
    unassign: unassign,
    ownerOf: ownerOf,
    requireOwner: requireOwner,
    assertCanCreateCustomer: assertCanCreateCustomer,
    unowned: unowned,
    bulkAssign: bulkAssign,
    history: history
  };
}

// 2026-12-21 (قرار main): التخزين على جدول مستقل مرتبط بـparties — parties مافيهاش عمود مالك،
// والجدول ده بيحفظ الملكية بتاريخها ومن غيّرها، من غير ما نلمس سكيما الجدول الأساسي.
function partiesStore(D) {
  const tbl = () => D.db.exec("CREATE TABLE IF NOT EXISTS dz_customer_owner (customer TEXT PRIMARY KEY, owner TEXT NOT NULL, at TEXT, by TEXT)");
  return {
    load: (cid) => { tbl(); const r = D.db.prepare('SELECT owner, at, by FROM dz_customer_owner WHERE customer=?').get(String(cid)); return r ? { ownerId: r.owner, at: r.at, by: r.by } : null; },
    save: (cid, rec) => { tbl(); D.db.prepare('INSERT INTO dz_customer_owner(customer,owner,at,by) VALUES(?,?,?,?) ON CONFLICT(customer) DO UPDATE SET owner=excluded.owner, at=excluded.at, by=excluded.by').run(String(cid), String(rec.ownerId == null ? '' : rec.ownerId), String(rec.at || ''), String(rec.by || '')); },
    remove: (cid) => { tbl(); D.db.prepare('DELETE FROM dz_customer_owner WHERE customer=?').run(String(cid)); },
  };
}
async function route(ctx) {
  const { req, res, p, method, u, send, readBody, forbid, nf } = ctx;
  if (p[0] !== 'customer-owner') return false;
  if (!u || !require('./roles').roleIn(u, ['admin', 'executive', 'ops_mgr', 'operations', 'sales_mgr'])) throw forbid('ملكية العميل للإدارة والتشغيل');
  const D = require('./db');
  const CO = createCustomerOwner({ store: partiesStore(D) });
  if (method === 'GET' && p[1] === 'unowned') return send(res, 200, { unowned: CO.unowned(D.db.prepare("SELECT code FROM parties WHERE type LIKE '%عميل%'" + D.noTest('parties') + " ORDER BY code LIMIT 500").all().map((r) => r.code)) }), true;
  if (method === 'GET' && p[1]) return send(res, 200, { customer: String(p[1]), owner: CO.ownerOf(p[1]), history: CO.history(p[1]) }), true;
  if (method === 'POST' && p[1]) {
    const b = await readBody(req, 4096);
    if (b && b.ownerId) { const r = CO.assign(String(p[1]), String(b.ownerId), { by: u.username }); try { D.audit(u.username, 'customer_owner_set', 'parties', String(p[1]), { owner: String(b.ownerId), changed: !!r.changed }); } catch (e) { } return send(res, 200, r), true; }
    const r = CO.unassign(String(p[1]), { by: u.username }); try { D.audit(u.username, 'customer_owner_unset', 'parties', String(p[1]), {}); } catch (e) { } return send(res, 200, r), true;
  }
  throw nf();
}
module.exports = { createCustomerOwner, CustomerOwnerError, REASONS, partiesStore, route };
