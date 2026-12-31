'use strict';
// ============================================================================
// test/partner-approve-price-grant.test.js — PRICE-APPROVE-GRANT
//   العيب (٣١ ديسمبر ٢٠٢٦): priceapprove.js:14 بينادي `partnergrants.approves(u,'approve_price')`
//   وهي **مش موجودة**، والمفتاح مش معرّف في SECTIONS ⇒ isPartnerApprover بترجّع false دايمًا،
//   والشريك مايقدرش يوافق على سعر أبدًا — عطل مبلوع في try/catch.
//   الفحص: منحة «إدارة» على المفتاح ⇒ الشريك يوافق · «مشاهدة» ⇒ لأ · مفتاح غير معرّف ⇒ false + سطر تدقيق.
//   node test/partner-approve-price-grant.test.js
// ============================================================================
const N = require('./_named')('PARTNER-APPROVE-PRICE-GRANT');
const D = N.boot();
const PG = require('../partnergrants');
const PA = require('../priceapprove');
const now = D.now();

const mkPartner = (name) => {
  D.db.prepare("INSERT OR REPLACE INTO users(username,name,role,active,must_change,salt,hash) VALUES(?,?,?,1,0,'s','h')").run(name, name, 'partner_owner');
  return D.db.prepare('SELECT id, username, role FROM users WHERE username=?').get(name);
};
const grant = (uid, sections) => D.db.prepare('INSERT OR REPLACE INTO partner_grants(user_id,sections,sensitive,fin_manage,expires_at,suspended,granted_by,updated_at) VALUES(?,?,?,?,?,?,?,?)')
  .run(+uid, JSON.stringify(sections), JSON.stringify({}), 0, Date.now() + 86400000, 0, 'owner', now);

N.ok(!!PG.SECTIONS.approve_price, '١) المفتاح approve_price معرّف في SECTIONS', Object.keys(PG.SECTIONS).length);
N.ok(typeof PG.approves === 'function', '٢) الدالة approves موجودة (كانت ناقصة والنداء بيقع في try/catch)');

const u1 = mkPartner('pg_partner_ok'); grant(u1.id, { approve_price: 'manage', dashboard: 'view' });
N.ok(PG.approves(u1, 'approve_price') === true, '٣) منحة «إدارة» على approve_price ⇒ الشريك معتمد', PG.approves(u1, 'approve_price'));
N.ok(PA.isPartnerApprover && PA.isPartnerApprover(u1) === true, '٤) priceapprove.isPartnerApprover بقت true للشريك الممنوح');

const u2 = mkPartner('pg_partner_view'); grant(u2.id, { approve_price: 'view' });
N.ok(PG.approves(u2, 'approve_price') === false, '٥) «مشاهدة» مش اعتماد', PG.approves(u2, 'approve_price'));
N.ok(PA.isPartnerApprover(u2) === false, '٦) والمشاهدة مش بتفتح الاعتماد');

const u3 = mkPartner('pg_partner_none'); grant(u3.id, {});
N.ok(PG.approves(u3, 'approve_price') === false, '٧) من غير منحة ⇒ ممنوع');

const before = (() => { try { return D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='partner_grant_unknown_key'").get().c; } catch (e) { return -1; } })();
N.ok(PG.approves(u1, 'key_mish_ma3roof') === false, '٨) مفتاح غير معرّف ⇒ false');
const after = (() => { try { return D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='partner_grant_unknown_key'").get().c; } catch (e) { return -1; } })();
N.ok(after > before, '٩) والمفتاح غير المعرّف بيتقال بصوت في سجل التدقيق (مش سكوت)', { before, after });

const u4 = mkPartner('pg_partner_exp'); grant(u4.id, { approve_price: 'manage' });
D.db.prepare('UPDATE partner_grants SET expires_at=? WHERE user_id=?').run(Date.now() - 1000, +u4.id);
N.ok(PG.approves(u4, 'approve_price') === false, '١٠) منحة منتهية ⇒ ممنوع');

N.done();
