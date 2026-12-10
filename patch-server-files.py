#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""باتش مطابقة كمية التحميل مع التفريغ — compute.js + meta.js
   آمن: بياخد نسخة احتياطية .bak-weighmatch-<stamp> قبل أي كتابة، وبيمنع التطبيق مرتين.
"""
import sys, os, shutil, time, re

root = sys.argv[1] if len(sys.argv) > 1 else '.'
stamp = time.strftime('%Y%m%d-%H%M%S')
ok = True

def patch(fname, pairs):
    global ok
    p = os.path.join(root, fname)
    s = open(p, encoding='utf-8').read()
    orig = s
    for anchor, add, tag in pairs:
        if tag in s:
            print(f'  = {fname}: {tag} موجود بالفعل — اتخطى')
            continue
        if anchor not in s:
            print(f'  ! {fname}: مش لاقي مكان الإدخال ({tag}) — اتخطى')
            ok = False
            continue
        s = s.replace(anchor, anchor + add, 1)
        print(f'  + {fname}: {tag} اتضاف')
    if s != orig:
        shutil.copy2(p, p + '.bak-weighmatch-' + stamp)
        open(p, 'w', encoding='utf-8').write(s)
        print(f'  ~ {fname}: اتكتب (نسخة احتياطية .bak-weighmatch-{stamp})')

# ---------- compute.js ----------
WEIGHT_DIFF = "    o.weight_diff = !blank(o.load_weight) && !blank(o.unload_weight) && isFinite(N(o.load_weight)) && isFinite(N(o.unload_weight)) ? round2(N(o.load_weight) - N(o.unload_weight)) : null;   // قيمة مش رقم (تاريخ/نص) = مش متسجل، مفيش عجز\n"
WEIGH_FLAGS = (
    "    // مطابقة كمية التحميل مع التفريغ (قرار محمد ٩ ديسمبر ٢٠٢٦): الحالة دي بتمنع قفل النقلة وإصدار الفاتورة لحد ما التأكيد والموافقة يتحسموا\n"
    "    o.weigh_state = o.weigh_state || ''; o._weigh_wait = ['بانتظار تأكيد العميل', 'مرفوضة من العميل', 'بانتظار موافقة التشغيل', 'مرفوضة من التشغيل'].indexOf(o.weigh_state) >= 0;\n"
)
QTY_RULE = "  { key: 'qty', when: (o) => !!o._qty_wait, label: 'الكمية الفعلية بعد التحميل', who: 'اعتماد مدير التشغيل أو الحسابات' },\n"
WEIGH_RULE = "  { key: 'weigh', when: (o) => !!o._weigh_wait, label: 'مطابقة كمية التحميل والتفريغ', who: 'تأكيد العميل وموافقة التشغيل' },   // قرار محمد ٩ ديسمبر ٢٠٢٦: الفرق خارج السماح بيمنع القفل والفاتورة لحد موافقة التشغيل بسبب\n"

patch('compute.js', [
    (WEIGHT_DIFF, WEIGH_FLAGS, 'weigh_flags'),
    (QTY_RULE, WEIGH_RULE, 'weigh_pending_rule'),
])

# ---------- meta.js ----------
OPS_ANCHOR = "F('qty_review_note','سبب رفض الكمية','text',{noform:true,nosheet:true}),\n"
OPS_ADD = (
    "      C('weigh_state','مطابقة كمية التحميل والتفريغ','text',{filter:'select'}), "
    "F('weigh_tol','نسبة السماح في مطابقة الكميات (كسر)','number',{group:'docs',edit:['operations','accountant','admin','executive'],hint:'0.003 = ٠٫٣٪ = ٩٠ كيلو على ٣٠ طن. بتتنسخ من طلب العميل، وتعديلها بعد بدء النقلة للتشغيل أو الإدارة بسبب مسجل.'}), "
    "C('weigh_client','تأكيد العميل على الكميات','text',{filter:'select'}), "
    "F('weigh_client_at','وقت تأكيد العميل','text',{noform:true,hidden:true}), F('weigh_client_by','أكّد الكميات','text',{noform:true,nosheet:true}), F('weigh_client_note','ملاحظة العميل على الكميات','text',{noform:true,nosheet:true}), "
    "C('weigh_ops','قرار التشغيل على فرق الكميات','text',{filter:'select'}), "
    "F('weigh_ops_at','وقت قرار التشغيل','text',{noform:true,hidden:true}), F('weigh_ops_by','قرر فرق الكميات','text',{noform:true,nosheet:true}), F('weigh_ops_note','سبب قرار التشغيل','text',{noform:true,nosheet:true}), "
    "F('weigh_requested_at','وقت طلب تأكيد العميل','text',{noform:true,hidden:true}), F('weigh_auto_at','وقت القفل التلقائي','text',{noform:true,hidden:true}),\n"
)
OFFERS_ANCHOR = "      F('trucks_needed','عدد الشاحنات المطلوبة','int',{def:1}),\n"
OFFERS_ADD = "      F('weigh_tol','نسبة السماح في مطابقة كمية التحميل والتفريغ (كسر)','number',{hint:'إجبارية على كل طلب: 0.003 = ٠٫٣٪ = ٩٠ كيلو على ٣٠ طن. العميل يعدّلها لحد ما النقلة تبدأ، وبعدها التعديل للتشغيل أو الإدارة بسبب مسجل.'}),\n"

patch('meta.js', [
    (OPS_ANCHOR, OPS_ADD, 'ops_weigh_fields'),
    (OFFERS_ANCHOR, OFFERS_ADD, 'offers_weigh_tol'),
])

print('النتيجة:', 'تمام' if ok else 'فيه أنكور مش موجود — راجع')
sys.exit(0 if ok else 1)
