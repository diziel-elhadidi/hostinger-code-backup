'use strict';
// PERM-MATRIX — /api/permissions (شاشة «مصفوفة الصلاحيات» في public/adv.js).
// العيب: الشاشة كانت بتندي GET /api/permissions وPUT /api/permissions وPOST /api/permissions/reset
// وولا واحد منهم موجود على السيرفر ⇒ ٤٠٤ وكل شاشة الصلاحيات واقفة (نفس نوع DEF-133).
// الإصلاح: الراوت فوق **نفس الجداول** — القراءة من caps والكتابة عبر perms.grant/revoke. مفيش نموذج تالت.
const path = require('node:path');
const N = require('./_named')('PERM-MATRIX');
const H = require('./_evharness').boot('permmatrix');

// المالك في الفحص
const bxPath = require.resolve(path.join(__dirname, '..', 'backupx'));
const bxReal = require(bxPath);
require.cache[bxPath] = { id: bxPath, filename: bxPath, loaded: true, exports: Object.assign({}, bxReal, { ownerNames: () => ['qa-perm-owner'] }) };

(async () => {
  const P = require('../perms');
  const ck = H.sess(H.user('qa-perm-owner', 'admin', { email_verified: 1 }));
  const OTHER = H.user('qa-perm-user', 'executive', { email_verified: 1 });

  // ١) GET — بترجّع مصفوفة من نفس الجداول
  const g = await H.call('GET', '/api/permissions', { cookie: ck });
  N.ok(g.status === 200, '١) GET /api/permissions بيرد ٢٠٠ (كان ٤٠٤)', g.status + ' ' + String((g.json && g.json.error) || '').slice(0, 120));
  const m = g.json || {};
  N.ok(Array.isArray(m.roles) && m.roles.length > 0, '٢) بيرجّع الحسابات (المنح في النظام لحساب مش لدور)', (m.roles || []).length);
  N.ok(Array.isArray(m.actions) && m.actions.some((a) => a.key === 'view'), '٣) بيرجّع أنواع الصلاحية (عرض/تعديل/اعتماد/حذف)', JSON.stringify((m.actions || []).map((a) => a.key)));
  N.ok(Array.isArray(m.entities) && m.entities.length > 5, '٤) بيرجّع الشاشات من meta.entities', (m.entities || []).length);
  N.ok(m.can_edit === true, '٥) المالك بيقدر يعدّل', m.can_edit);
  const ent = (m.entities || []).find((e) => e.actions && e.actions.view);
  N.ok(!!ent, '٦) كل شاشة ليها خريطة أفعال', ent && ent.key);

  // ٢) PUT — بيمنح من نفس مسار perms.grant
  const put = await H.call('PUT', '/api/permissions', { cookie: ck, body: { entity: ent.key, action: 'view', roles: ['qa-perm-user'] } });
  N.ok(put.status === 200 && put.json && put.json.granted >= 1, '٧) PUT بيمنح الصلاحية (من نفس دالة grant)', put.status + ' ' + JSON.stringify(put.json || {}).slice(0, 140));
  const capsRow = H.db.prepare("SELECT COUNT(*) c FROM caps WHERE subject='qa-perm-user' AND cap=?").get('screen:' + ent.key + ':view').c;
  N.ok(capsRow >= 1, '٨) المنح اتكتب في جدول caps (نفس مصدر can())', capsRow);
  const canNow = P.can({ username: 'qa-perm-user', role: 'executive' }, ent.key, 'view');
  N.ok(canNow === true, '٩) can() بقى بيقول أيوه لنفس الحساب على نفس الشاشة', canNow);

  // ٣) GET تاني — بيقرا المنح الفعلية
  const g2 = await H.call('GET', '/api/permissions', { cookie: ck });
  const e2 = ((g2.json || {}).entities || []).find((e) => e.key === ent.key);
  N.ok(!!e2 && (e2.actions.view.roles || []).includes('qa-perm-user'), '١٠) القراءة التانية بتوري المنح الفعلي', JSON.stringify(e2 && e2.actions.view.roles));

  // ٤) PUT بقايمة فاضية — بيسحب
  const put2 = await H.call('PUT', '/api/permissions', { cookie: ck, body: { entity: ent.key, action: 'view', roles: [] } });
  N.ok(put2.status === 200 && put2.json && put2.json.revoked >= 1, '١١) PUT بقايمة فاضية بيسحب الصلاحية', JSON.stringify(put2.json || {}).slice(0, 140));

  // ٥) reset — بيرجّع للافتراضي (بيسحب منح الشاشة)
  await H.call('PUT', '/api/permissions', { cookie: ck, body: { entity: ent.key, action: 'edit', roles: ['qa-perm-user'] } });
  const rs = await H.call('POST', '/api/permissions/reset', { cookie: ck, body: { entity: ent.key } });
  N.ok(rs.status === 200 && rs.json && rs.json.revoked >= 1, '١٢) reset بيرجّع الشاشة للافتراضي', rs.status + ' ' + JSON.stringify(rs.json || {}).slice(0, 140));
  const left = H.db.prepare("SELECT COUNT(*) c FROM caps WHERE cap LIKE ? AND revoked_at IS NULL").get('screen:' + ent.key + ':%').c;
  N.ok(left === 0, '١٣) مفيش منح شغال متبقي على الشاشة بعد الـreset', left);

  // ٦) الحذف ما بيتوسّعش + غير المالك ممنوع
  const del = await H.call('PUT', '/api/permissions', { cookie: ck, body: { entity: ent.key, action: 'del', roles: ['qa-perm-user'] } });
  N.ok(del.status === 400, '١٤) الحذف ما بيتوسّعش من الشاشة', del.status);
  const other = H.sess(OTHER);
  const deny = await H.call('PUT', '/api/permissions', { cookie: other, body: { entity: ent.key, action: 'view', roles: ['qa-perm-user'] } });
  N.ok(deny.status === 403 || deny.status === 400, '١٥) غير المالك مايعدّلش المصفوفة', deny.status);

  N.done();
})().catch((e) => { console.error((e && e.stack) || e); process.exit(1); });
