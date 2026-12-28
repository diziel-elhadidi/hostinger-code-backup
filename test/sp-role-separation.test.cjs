'use strict';
// test/sp-role-separation.test.cjs — ٢٨ ديسمبر ٢٠٢٦
// فصل «مزود الخدمة» (parties.supplier_class='خدمة') كدور مستقل بدل ما يورث صف «المورد» كامل.
//
// العيب اللي التست ده بيقيس إغلاقه (كوميت برود 21fcb1c5):
//   ١) partyroles.js:21 — مزود الخدمة كان بيرث مصفوفة المورد: quote · fleet · fuel_wallet ·
//      approve_shipment · accountant · finance_read (مزود قطع غيار يوافق على شحنة ويشوف ماليات).
//   ٢) quotes.js:161/298 — okSupplier وjoinMarket ما كانوش بيستثنوه، فسوق النقل بيوصّله طلبات.
//   ٣) portal.js — شاشات العربية مبنية على t.supplier === party.code، فمزود الخدمة مالوش عربيات
//      (الملكية عنده في جدول ربط provider_truck_links).
//
// التيست بيشتغل من غير قاعدة بيانات: بيحط db وlinking وهميين في require.cache، فبيختبر
// partyroles.js وproviderscope.js الحقيقيين.   node test/sp-role-separation.test.cjs
const path = require('node:path');

// ---- قاعدة وهمية: نفس الواجهة الصغيرة اللي providerscope وpartyroles بيستخدموها ----
const links = [];   // صفوف provider_truck_links
const fakeDb = {
  exec() {},
  prepare(sql) {
    const q = String(sql);
    if (q.indexOf('provider_truck_links') >= 0) {
      return {
        all: (p) => links.filter((r) => r.provider_party === p && r.status === 'مربوط').map((r) => ({ truck: r.truck })),
        get: (truck, p) => links.find((r) => r.truck === truck && r.provider_party === p && r.status === 'مربوط') || null,
        run: () => ({ lastInsertRowid: 1 }),
      };
    }
    return { all: () => [], get: () => null, run: () => ({ lastInsertRowid: 1 }) };
  },
};
const DB_PATH = require.resolve('../db');
const LINK_PATH = require.resolve('../linking');
require.cache[DB_PATH] = { id: DB_PATH, filename: DB_PATH, loaded: true, exports: { db: fakeDb, now: () => '2026-12-28T00:00:00.000Z', audit: () => {}, bump: () => {}, getRow: () => null } };
// المالك: العربية TRK-OWN بتاعة OWN-1 بس (نفس عقد linking.ownsTruck)
require.cache[LINK_PATH] = { id: LINK_PATH, filename: LINK_PATH, loaded: true, exports: { ownsTruck: (truck, owner) => String(truck) === 'TRK-OWN' && String(owner) === 'OWN-1' } };

const PR = require('../partyroles');
const SP = require('../providerscope');

let pass = 0, fail = 0;
const ok = (cond, name, extra) => { if (cond) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name + (extra === undefined ? '' : ' — ' + JSON.stringify(extra))); } };

// ================= ١) مصفوفة صلاحيات مزود الخدمة =================
const prov = PR.permsFor('service_provider', {});
ok(prov.approve_shipment === false, 'مزود الخدمة: ممنوع من approve_shipment', prov);
ok(prov.finance_read === false, 'مزود الخدمة: ممنوع من finance_read (قراءة الماليات)', prov);
ok(prov.accountant === false, 'مزود الخدمة: ممنوع من accountant', prov);
ok(prov.quote === false, 'مزود الخدمة: ممنوع من quote (سوق النقل)', prov);
ok(prov.fleet === false, 'مزود الخدمة: ممنوع من الأسطول الواسع', prov);
ok(prov.fuel_wallet === false, 'مزود الخدمة: ممنوع من محفظة الوقود', prov);
ok(prov.accounts === false, 'مزود الخدمة: الفلوس صريحة — من غير منحة = ممنوع (زي المورد)', prov);
ok(PR.permsFor('service_provider', { accounts: true }).accounts === true, 'مزود الخدمة بمنحة صريحة بيشوف كشفه هو بس');
ok(prov.map === true, 'مزود الخدمة: عنده الخريطة (يشوف عربيته المربوطة)', prov);

// الملف مايفتحش صلاحيات برّه الدور حتى لو كتبها صريح
const provAll = PR.permsFor('service_provider', { quote: true, fleet: true, fuel_wallet: true, approve_shipment: true, accountant: true, finance_read: true, request: true });
ok(provAll.quote === false && provAll.fleet === false && provAll.approve_shipment === false && provAll.accountant === false && provAll.finance_read === false && provAll.fuel_wallet === false && provAll.request === false,
  'مزود الخدمة: منح صريح في ملف الحساب مايفتحش الصلاحيات الممنوعة عليه', provAll);
ok(PR.permsFor('service_provider', { member: true, quote: true, approve_shipment: true }).quote === false, 'عضو فريق مزود الخدمة ماياخدش صلاحية برّه الدور');

// ================= ٢) توافق للخلف: المورد الناقل زي ما هو =================
const sup = PR.permsFor('supplier', {});
ok(sup.quote === true && sup.approve_shipment === true && sup.accountant === true && sup.finance_read === true && sup.fuel_wallet === true,
  'المورد الناقل: صلاحياته زي ما هي (quote · approve_shipment · accountant · finance_read · fuel_wallet)', sup);
ok(sup.fleet === false && sup.request === true, 'المورد الناقل: الأسطول منحة صريحة والطلب مسموح — زي 21fcb1c5', sup);
ok(PR.permsFor('supplier', { fleet: true }).fleet === true, 'المورد الناقل بمنحة أسطول صريحة بياخدها');
// ================= ٣) توافق للخلف: المالك زي ما هو =================
const own = PR.permsFor('owner', {});
ok(own.request === true && own.approve_shipment === true && own.accountant === true && own.finance_read === true && own.fuel_wallet === true && own.approve_truck === false,
  'المالك: نفس صف 21fcb1c5 (طلب · اعتماد شحنة · محاسب · مراجع)', own);
ok(PR.permsFor('owner', { fleet: true }).fleet === true, 'المالك بمنحة أسطول صريحة بياخدها');

// ================= ٤) تمييز الدور من صف الطرف =================
ok(PR.kindOfParty('مورد', 'خدمة') === 'service_provider', "مورد + supplier_class='خدمة' = service_provider");
ok(PR.kindOfParty('مورد', 'عام') === 'supplier', "مورد + 'عام' = supplier (ناقل)");
ok(PR.kindOfParty('مورد') === 'supplier', 'مورد بلا تصنيف = supplier (توافق للخلف)');
ok(PR.kindOfParty('مالك فرد') === 'owner', 'مالك فرد = owner');
ok(PR.kindOfParty('عميل شركة') === 'client', 'عميل = client');
ok(PR.partyRoleOf({ code: 'SP-1', type: 'مورد', supplier_class: 'خدمة' }) === 'service_provider', 'partyRoleOf: مزود الخدمة دور مستقل');
ok(PR.partyRoleOf({ code: 'SUP-1', type: 'مورد', supplier_class: 'عام' }) === 'supplier', 'partyRoleOf: المورد الناقل فضل supplier');
ok(SP.isServiceProvider({ supplier_class: 'خدمة' }) === true && SP.isCarrierSupplier({ type: 'مورد', supplier_class: 'خدمة' }) === false, 'isCarrierSupplier: مزود الخدمة مش ناقل');
ok(SP.isCarrierSupplier({ type: 'مورد', supplier_class: 'عام' }) === true && SP.isCarrierSupplier({ type: 'مورد' }) === true, 'isCarrierSupplier: المورد الناقل (بتصنيف أو بدونه) ناقل');

// ================= ٥) نطاق العربيات =================
links.push({ provider_party: 'SP-1', truck: 'TRK-1', status: 'مربوط' });
links.push({ provider_party: 'SP-1', truck: 'TRK-OLD', status: 'منتهي' });   // ربط منتهي مايتحسبش

const spSet = SP.providerTruckSet('SP-1');
ok(spSet.size === 1 && spSet.has('TRK-1'), 'مزود الخدمة: بيشوف عربيته المربوطة بس (الربط المنتهي مش محسوب)', [...spSet]);
ok(SP.providerOwnsTruck('TRK-1', 'SP-1') === true, 'providerOwnsTruck: العربية المربوطة = بتاعته');
ok(SP.providerOwnsTruck('TRK-2', 'SP-1') === false, 'providerOwnsTruck: عربية مش مربوطة = مش بتاعته');

// ★ العيب الأصلي: كود المزود ممكن يكون مكتوب في trucks.supplier — مايصحّش يفتحله العربية
const truckOwnedBySupplierCol = { code: 'TRK-2', supplier: 'SP-1' };
ok(SP.truckInScope('service_provider', { code: 'SP-1' }, truckOwnedBySupplierCol) === false,
  '★ مزود الخدمة مايشوفش عربية مكتوبة في trucks.supplier — نطاقه جدول الربط بس', truckOwnedBySupplierCol);
ok(SP.truckInScope('service_provider', { code: 'SP-1' }, { code: 'TRK-1', supplier: 'SUP-1' }) === true,
  'مزود الخدمة بيشوف العربية المربوطة له حتى لو مسجل عليها مورد تاني');

// المورد الناقل: زي 21fcb1c5 بالحرف — عمود trucks.supplier
ok(SP.truckInScope('supplier', { code: 'SUP-1' }, { code: 'TRK-3', supplier: 'SUP-1' }) === true, 'المورد الناقل: عربيته بعمود supplier بتتفتح');
ok(SP.truckInScope('supplier', { code: 'SUP-1' }, { code: 'TRK-1', supplier: 'SUP-9' }) === false, 'المورد الناقل: عربية مورد تاني مايتفتحش');
ok(SP.truckInScope('supplier', { code: 'SP-1' }, { code: 'TRK-1' }) === false, 'المورد الناقل: عربية بلا مورد مسجل مش بتاعته');

// المالك: نفس linking.ownsTruck
ok(SP.truckInScope('owner', { code: 'OWN-1' }, { code: 'TRK-OWN' }) === true, 'المالك: عربيته بتتفتح من linking.ownsTruck');
ok(SP.truckInScope('owner', { code: 'OWN-1' }, { code: 'TRK-1' }) === false, 'المالك: عربية مش بتاعته مايتفتحش');
const ownSet = new Set(['TRK-OWN']);
ok(SP.truckInScope('owner', { code: 'OWN-1' }, { code: 'TRK-OWN' }, ownSet) === true, 'المالك: ownerTruckSet المحسوب مسبقًا بيشتغل');
ok(SP.truckInScope('broker', { code: 'B-1' }, { code: 'TRK-1' }) === false, 'أي دور تاني: مفيش نطاق عربيات');

// قايمة العربيات كاملة
const c = { R: { trucks: [{ code: 'TRK-1', supplier: 'SUP-1' }, { code: 'TRK-2', supplier: 'SP-1' }, { code: 'TRK-OWN', owner1: 'OWN-1' }] } };
ok(SP.trucksInScope(c, 'service_provider', { code: 'SP-1' }).length === 1 && SP.trucksInScope(c, 'service_provider', { code: 'SP-1' })[0].code === 'TRK-1',
  'trucksInScope: مزود الخدمة بياخد عربيته المربوطة بس', SP.trucksInScope(c, 'service_provider', { code: 'SP-1' }));
ok(SP.trucksInScope(c, 'supplier', { code: 'SUP-1' }).map((t) => t.code).join(',') === 'TRK-1', 'trucksInScope: المورد الناقل بياخد عربياته');
ok(SP.trucksInScope(c, 'owner', { code: 'OWN-1' }).map((t) => t.code).join(',') === 'TRK-OWN', 'trucksInScope: المالك بياخد عربياته');

console.log('\nنجح ' + pass + ' · فشل ' + fail);
process.exit(fail ? 1 : 0);
