'use strict';
// fuel-ref.js — الرقم الوحيد لمرجع السولار الذي بُنيت عليه القوائم التسعة.
// FUEL_REF = السعر الذي بُنيت عليه القوائم (لا السعر الحالي — الحالي في الإعدادات pricing.fuel.price)
// المعامل = السعر الحالي ÷ FUEL_REF.
const FUEL_REF = 20.5;
const FUEL_REF_DATE = '2026-12-10';   // تاريخ سعر اليوم المؤكد (لا تاريخ المرجع)
const FUEL_REF_NOTE = 'المرجع الذي بُنيت عليه القوائم التسعة — لا يزال يحتاج تأكيد محمد. سعر اليوم (٢٢.٥) مؤكد ١٠ ديسمبر ومكانه settings.pricing.fuel.price';
const FUEL_PRICE_DATE = '2026-12-10';
module.exports = { FUEL_REF, FUEL_REF_DATE, FUEL_REF_NOTE, FUEL_PRICE_DATE };
