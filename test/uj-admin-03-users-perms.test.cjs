'use strict';
// UJ-ADMIN-03 — «المستخدمون والصلاحيات» من شاشة الأدمن.
// بيمسك المسار الحقيقي POST/GET/PUT /api/users (server.js:3612) مش grep.
const H = require('./_evharness').boot('ujadmin03');
const D = require('../db');
const fs = require('fs');
const path = require('path');

(async () => {
  let pass = 0, fail = 0;
  const ok = (name, cond, extra) => { if (cond) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name + (extra === undefined ? '' : ' — ' + JSON.stringify(extra))); } };
  const PW = 'Adm1n-Test-Pass-2026!';           // سياسة الستاف = ١٦ حرف
  const APW = 'pw-adm_ad03';                    // كلمة مرور حساب الأدمن اللي بيعمل الإجراءات (reauth)

  const admin = H.user('adm_ad03', 'admin');
  const ck = H.sess(admin);
  const sales = H.user('sal_ad03', 'sales');
  const ckS = H.sess(sales);

  // ١) القايمة للأدمن
  const g1 = await H.call('GET', '/api/users', { cookie: ck });
  ok('قايمة المستخدمين للأدمن = ٢٠٠ وفيه حسابات', g1.status === 200 && Array.isArray(JSON.parse(g1.body)) && JSON.parse(g1.body).length > 0, g1.status + ' ' + String(g1.body).slice(0, 120));

  // ٢) غير الأدمن
  const g2 = await H.call('GET', '/api/users', { cookie: ckS });
  ok('غير الأدمن مايشوفش قايمة المستخدمين = ٤٠٣', g2.status === 403, g2.status);

  // ٣) إنشاء حساب موظف
  const c1 = await H.call('POST', '/api/users', { cookie: ck, body: { account_password: APW, username: 'ad03_staff', name: 'موظف تجريبي', role: 'operations', password: PW, phone: '01011112222', email: 'ad03_staff@example.test' } });
  let c1b = {}; try { c1b = JSON.parse(c1.body); } catch (e) {}
  ok('إنشاء حساب موظف = ٢٠٠', c1.status === 200 && c1b.ok === true, c1.status + ' ' + String(c1.body).slice(0, 160));
  const row = D.db.prepare("SELECT * FROM users WHERE username='ad03_staff'").get();
  ok('الحساب اتزرع ومعاه سجل موظف مربوط', !!(row && row.employee), row && { id: row.id, employee: row.employee, role: row.role });

  // ٤) إيميل ناقص
  const c2 = await H.call('POST', '/api/users', { cookie: ck, body: { account_password: APW, username: 'ad03_no_mail', name: 'بلا إيميل', role: 'operations', password: PW, phone: '01011113333' } });
  ok('إنشاء حساب من غير إيميل = ٤٠٠', c2.status === 400, c2.status + ' ' + String(c2.body).slice(0, 120));

  // ٥) موبايل مكرر
  const c3 = await H.call('POST', '/api/users', { cookie: ck, body: { account_password: APW, username: 'ad03_dup_phone', name: 'رقم مكرر', role: 'operations', password: PW, phone: '01011112222', email: 'ad03_dup@example.test' } });
  ok('إنشاء حساب برقم موبايل مستخدم = ٤٠٠', c3.status === 400, c3.status + ' ' + String(c3.body).slice(0, 140));

  // ٦) تعديل الدور + سطر التدقيق من/إلى
  const p1 = await H.call('PUT', '/api/users/' + row.id, { cookie: ck, body: { account_password: APW, role: 'accountant' } });
  const afterRole = D.db.prepare('SELECT role FROM users WHERE id=?').get(row.id);
  const aud = D.db.prepare("SELECT * FROM audit WHERE entity='users' AND code='ad03_staff' AND action='update' ORDER BY at DESC").get();
  let ad = {}; try { ad = JSON.parse(aud.detail); } catch (e) {}
  ok('تعديل الدور = ٢٠٠ والدور اتغير والتدقيق فيه من/إلى', p1.status === 200 && afterRole.role === 'accountant' && ad.from && ad.from.role === 'operations' && ad.to && ad.to.role === 'accountant', { status: p1.status, role: afterRole.role, from: ad.from && ad.from.role, to: ad.to && ad.to.role });

  // ٧) الصلاحيات (perms) بتتقرا تاني في القايمة — عشان الأدمن يشوف اللي حفظه
  const p2 = await H.call('PUT', '/api/users/' + row.id, { cookie: ck, body: { account_password: APW, perms: { pricing: true, reports: false } } });
  const g3 = await H.call('GET', '/api/users', { cookie: ck });
  let g3b = []; try { g3b = JSON.parse(g3.body); } catch (e) {}
  const me = (g3b || []).find((x) => Number(x.id) === Number(row.id)) || {};
  let mePerms = null; try { mePerms = typeof me.perms === 'string' ? JSON.parse(me.perms) : me.perms; } catch (e) {}
  ok('صلاحيات الحساب بترجع في القايمة (الأدمن يشوفها)', p2.status === 200 && !!mePerms && mePerms.pricing === true, { put: p2.status, perms: me.perms === undefined ? 'مش موجودة في الرد' : mePerms });

  // ٨) تعديل رقم الموبايل من شاشة المستخدمين
  const p3 = await H.call('PUT', '/api/users/' + row.id, { cookie: ck, body: { account_password: APW, phone: '01011114444' } });
  const afterPhone = D.db.prepare('SELECT phone FROM users WHERE id=?').get(row.id);
  ok('تعديل رقم الموبايل = ٢٠٠ والرقم اتغير', p3.status === 200 && afterPhone.phone === '01011114444', { status: p3.status, phone: afterPhone.phone, body: String(p3.body).slice(0, 120) });

  // ٩) موبايل مكرر عند التعديل — رقم حد تاني شغال على النظام
  const c4 = await H.call('POST', '/api/users', { cookie: ck, body: { account_password: APW, username: 'ad03_other', name: 'حساب تاني', role: 'operations', password: PW, phone: '01011119999', email: 'ad03_other@example.test' } });
  const p4 = await H.call('PUT', '/api/users/' + row.id, { cookie: ck, body: { account_password: APW, phone: '01011119999' } });
  ok('تعديل لرقم موبايل مستخدم = ٤٠٠', c4.status === 200 && p4.status === 400, { created: c4.status, put: p4.status, body: String(p4.body).slice(0, 140) });

  // ١٠) التعطيل بيقفل الجلسة الشغالة
  const ckStaff = H.sess(row.id);
  const live1 = await H.call('GET', '/api/meta', { cookie: ckStaff });
  const p5 = await H.call('PUT', '/api/users/' + row.id, { cookie: ck, body: { account_password: APW, active: 0 } });
  const live2 = await H.call('GET', '/api/meta', { cookie: ckStaff });
  ok('تعطيل الحساب = ٢٠٠ وجلسته الشغالة اتقفلت (٤٠١)', live1.status === 200 && p5.status === 200 && live2.status === 401, { before: live1.status, put: p5.status, after: live2.status });

  // ١١) الأدمن مايعطّلش نفسه
  const p6 = await H.call('PUT', '/api/users/' + admin, { cookie: ck, body: { account_password: APW, active: 0 } });
  ok('الأدمن مايعطّلش نفسه = ٤٠٠', p6.status === 400, p6.status + ' ' + String(p6.body).slice(0, 120));

  // ١٢) بلاطة الشاشة لازم تطابق حارس المسار (المستخدمون للأدمن بس)
  const appjs = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  const tile = /if \(isAdmin \|\| exec\) tiles\.push\(\['#\/users'/.test(appjs);
  const route = /k === 'users' && S\.meta\.user\.role === 'admin'/.test(appjs);
  ok('بلاطة «المستخدمون» في الرئيسية تطابق حارس المسار (مفيش بلاطة بتوصل لشاشة فاضية)', route && !tile, { tile_shown_for_exec: tile, route_admin_only: route });

  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  H.done(null, { pass: pass, fail: fail });
})().catch((e) => { console.log('✗ الفحص وقع — ' + String((e && e.stack) || e)); H.done(null, { pass: 0, fail: 1 }); });
