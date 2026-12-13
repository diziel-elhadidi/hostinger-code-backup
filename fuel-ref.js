'use strict';
// fuel-ref.js — الرقم الوحيد لمرجع السولار اللي القوايم التسعة اتبنت عليه.
// FUEL_REF = السعر اللي القوايم اتبنت عليه (مش السعر الحالي — الحالي في الإعدادات pricing.fuel.price)
// المعامل = السعر الحالي ÷ FUEL_REF.
const FUEL_REF = 20.5;
const FUEL_REF_DATE = '2026-12-10';   // تاريخ سعر اليوم المؤكد (مش تاريخ المرجع)
const FUEL_REF_NOTE = 'المرجع اللي القوايم التسعة اتبنت عليه — لسه محتاج تأكيد محمد. سعر اليوم (٢٢.٥) مؤكد ١٠ ديسمبر ومكانه settings.pricing.fuel.price';
const FUEL_PRICE_DATE = '2026-12-10';
module.exports = { FUEL_REF, FUEL_REF_DATE, FUEL_REF_NOTE, FUEL_PRICE_DATE };
