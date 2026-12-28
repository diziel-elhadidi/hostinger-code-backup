#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
apply-address-egypt.py — قرار محمد ٢٨ ديسمبر ٢٠٢٦: العنوان في كل المستندات «مصر» بس.

بيشتغل من جذر ريبو hostinger-code-backup:
    python3 docs/legal/apply-address-egypt.py            # تنفيذ
    python3 docs/legal/apply-address-egypt.py --check    # فحص بس، من غير كتابة

القواعد:
  • القوالب العربية (privacy/terms/account-deletion) بتستخدم __ADDR__ وبتتغذى من
    إعداد company_address — مفيش تعديل ملف عليها. التغيير الحقيقي = قيمة الإعداد «مصر».
  • الصفحات الإنجليزية الثابتة ونسخ المعاينة فيها العنوان مطبوع — دي اللي السكربت بيصلحها.
  • AGR-P-v1.md: سطر العنوان بس. السجل التجاري والرقم الضريبي ما بيتلمسوش (وبيتأكد بعد التعديل).
  • بيفشل بصوت عالي لو نص متوقع مش موجود — عشان ما يعديش بصمت.
"""
import sys, os, re

ROOT = os.getcwd()
CHECK = '--check' in sys.argv

ADDR_VARIANTS = [
    '66 Gameat El Dowal El Arabia St, Mohandessin, Giza, Egypt',
    '66 Gameat El Dewal El Arabeya St., Mohandessin, Giza, Egypt',
    '66 Gameat Al Dewal Al Arabeya St., Mohandessin, Giza, Egypt',
]
FOOTER_FIXES = [
    ('. 66 Gameat El Dewal El Arabeya St., Mohandessin, Giza, Egypt.</footer>', '.</footer>'),
    ('. 66 Gameat Al Dewal Al Arabeya St., Mohandessin, Giza, Egypt.</footer>', '.</footer>'),
    ('. 66 Gameat El Dowal El Arabia St, Mohandessin, Giza, Egypt.</footer>', '.</footer>'),
]
AR_OLD = 'العنوان: ٦٦ شارع جامعة الدول العربية، الدور العاشر، المهندسين، الجيزة'
AR_NEW = 'العنوان: مصر'

HTML_TARGETS = [
    'public/en/privacy.html',
    'public/account-deletion-en.html',
    'public/site-preview/privacy/en/index.html',
    'public/site-preview-v1/privacy/en/index.html',
    'public/site-preview/account-deletion/en/index.html',
    'public/site-preview-v1/account-deletion/en/index.html',
    'templates/legal/preview/site-preview/privacy/index.html',
    'templates/legal/preview/site-preview-v1/privacy/index.html',
]
CONTRACT = 'docs/contracts/AGR-P-v1.md'
REG_NO = '٢٣١٤٥٠'
TAX_NO = '٧٦٢-٦٩٢-٩٠١'

problems = []
report = []


def fix_html(rel):
    p = os.path.join(ROOT, rel)
    if not os.path.exists(p):
        problems.append(f'مش موجود: {rel}')
        return 0
    t = open(p, encoding='utf-8').read()
    orig = t
    n = 0
    for old, new in FOOTER_FIXES:
        c = t.count(old)
        if c:
            t = t.replace(old, new)
            n += c
    for addr in ADDR_VARIANTS:
        c = t.count(addr)
        if c:
            t = t.replace(addr, 'Egypt')
            n += c
    if n and not CHECK:
        open(p, 'w', encoding='utf-8').write(t)
    report.append((rel, n))
    return n


def fix_contract():
    p = os.path.join(ROOT, CONTRACT)
    if not os.path.exists(p):
        problems.append(f'مش موجود: {CONTRACT}')
        return 0
    t = open(p, encoding='utf-8').read()
    n = t.count(AR_OLD)
    if n:
        t = t.replace(AR_OLD, AR_NEW)
        if not CHECK:
            open(p, 'w', encoding='utf-8').write(t)
    # تأكيد إن السجل التجاري والرقم الضريبي ما اتلمسوش
    if REG_NO not in t:
        problems.append(f'{CONTRACT}: السجل التجاري مش موجود بعد التعديل!')
    if TAX_NO not in t:
        problems.append(f'{CONTRACT}: الرقم الضريبي مش موجود بعد التعديل!')
    report.append((CONTRACT, n))
    return n


total = 0
for rel in HTML_TARGETS:
    total += fix_html(rel)
total += fix_contract()

print(('فحص' if CHECK else 'تنفيذ') + f' — {total} استبدال')
for rel, n in report:
    print(f'  {n:>3}  {rel}')

# فحص نهائي: مفيش أثر للعنوان القديم في الملفات المستهدفة
leftovers = []
for rel in HTML_TARGETS + [CONTRACT]:
    p = os.path.join(ROOT, rel)
    if not os.path.exists(p):
        continue
    t = open(p, encoding='utf-8').read()
    for bad in ['Gameat', 'Mohandessin', 'جامعة الدول', 'المهندسين']:
        if bad in t:
            leftovers.append(f'{rel}: {bad}')

if leftovers:
    print('\n⚠️ لسه فيه أثر:')
    for x in leftovers:
        print('  ' + x)
if problems:
    print('\n✗ مشاكل:')
    for x in problems:
        print('  ' + x)

print("""
بعد التنفيذ:
  1) node test/prod-address-phone-data.test.js
  2) node scripts/check-legal-pages.js --local
  3) على الحي: settings.company_address = «مصر»   (company_phone يفضل فاضي)
  4) ملحوظة: التيست الحالي بيفحص النص العربي 'جامعة الدول' بس — يستحسن نوسّعه
     لقايمة فيها Gameat/Mohandessin عشان الصفحات الإنجليزية ما تعديش تاني.
""")
sys.exit(1 if (problems or leftovers) else 0)
