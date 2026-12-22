'use strict';
// pricevis.js — UJ-RC-PRICE: متى يظهر سعر العرض للعميل، ومتى يُمنع إرساله أصلًا
// قرار محمد ٢٢ ديسمبر ٢٠٢٦: «سعر مش معتمد: مايظهرش للعميل».
// القاعدة كانت مكتوبة مرتين (portal.js:543 وquotes.js:339) ومفيش حاجة بتمنع إرسال عرض
// غير معتمد للعميل من الأساس — العميل كان بياخد «تم إرسال عرض السعر» من غير رقم،
// والطلب بيوصله قبل ما حد يعتمده. الموديول ده مصدر واحد للقاعدتين.
const AS = require('./approvalstate');

// الحالات اللي يحق فيها للعميل يشوف سعر — بعد الاعتماد بس
const VISIBLE_STATUSES = ['مرسل للعميل', 'تفاوض', 'تم الاتفاق'];
// الحالات اللي بتعرض العرض على العميل — ممنوعة قبل الاعتماد
const SEND_STATUSES = ['مرسل للعميل', 'تفاوض'];

const isApproved = AS.isApproved;

// سعر العرض في رد بوابة العميل (portal.js — requestView)
function visibleToClient(offer) {
  if (!offer) return false;
  if (!isApproved(offer)) return false;
  return VISIBLE_STATUSES.includes(String(offer.status || '').trim());
}

// سوق عروض الموردين بسعر العميل (quotes.forClient)
function marketVisible(offer) {
  return !!offer && String(offer.market || '').trim() === 'نعم' && isApproved(offer);
}

// التحويل لـ«مرسل للعميل»/«تفاوض» قبل الاعتماد
function sendBlocked(offer, nextStatus) {
  const st = String(nextStatus || '').trim();
  if (!SEND_STATUSES.includes(st)) return { blocked: false };
  if (isApproved(offer)) return { blocked: false };
  const rejected = String((offer && offer.approval) || '').trim() === AS.NO;
  return {
    blocked: true,
    why: rejected ? 'OFFER_REJECTED' : 'OFFER_PENDING',
    message: rejected
      ? 'العرض مرفوض من الإدارة — مايتعرضش على العميل. عدّل السعر واعمله عرض جديد.'
      : 'العرض لسه بانتظار موافقة الإدارة — مايتعرضش على العميل قبل الاعتماد، عشان العميل مايستلمش عرض سعر من غير رقم معتمد.',
  };
}

module.exports = { VISIBLE_STATUSES, SEND_STATUSES, isApproved, visibleToClient, marketVisible, sendBlocked };
