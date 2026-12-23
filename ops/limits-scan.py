#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""ops/limits-scan.py — مسح «حد الواجهة ≠ حد السيرفر» (بند TEXT-LIMITS-SWEEP).

بيستخرج:
  • من public/app.js: كل حقل له maxlength، مع اسم المتغير ورقمه.
  • من ملفات السيرفر: كل قصّ على قيمة قادمة من الجسم (b.KEY ... slice(0, N)).
وبيطابقهم بالاسم ويطلع جدول + حكم.

الاستخدام:
  python3 ops/limits-scan.py            # تقرير
  python3 ops/limits-scan.py --strict   # يخرج بـ1 لو فيه تعارض حقيقي (السيرفر بيقطع أقصر من الواجهة)

ملاحظة: المطابقة بالاسم. لو اسم المتغير في الواجهة مختلف عن مفتاح الجسم (زي `ds` ← `addr_desc`)،
الأداة مابتلاقيهوش — دول بيتكمّلوا يدوي. القسم اللي اتقاس يدوي وقتي:
  دفتر عناوين العميل (portal.js:1656-1660) · أنواع البضاعة (cargo.js:102-106) · الأماكن (places.js:231-247)
  — كلهم متوافقين.
"""
import re
import sys
import glob
import os
import collections

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP = os.path.join(ROOT, 'public', 'app.js')

UI_FIELD = re.compile(r"const\s+([A-Za-z_$][\w$]*)\s*=\s*h\('(?:input|textarea|select)'")
MAXLEN = re.compile(r'maxlength:\s*(\d+)')
# أسماء عامة بتتكرر في عشرات الفورمات (note · why · name …) — المطابقة بالاسم عليها بتطلع
# تعارضات وهمية: `note` في شاشة قرار ≠ `note` في طلب حذف الحساب. دول بيتطابقوا يدوي.
GENERIC = {'note', 'notes', 'name', 'why', 'text', 'title', 'desc', 'descr', 'code', 'ref', 'label',
           'details', 'reason', 'city', 'addr', 'line', 'kind', 'date', 'owner', 'dept', 'method', 'url'}

SRV_PATTERNS = [
    re.compile(r"\bb\.([a-z_][a-z0-9_]{1,30})\b[^\n]{0,80}?\.slice\(0,\s*(\d+)\)"),
    re.compile(r"String\(\s*b\.([a-z_][a-z0-9_]{1,30})[^\n]{0,60}?\.slice\(0,\s*(\d+)\)"),
]


def ui_limits():
    out = collections.defaultdict(list)
    with open(APP, encoding='utf-8') as fh:
        for i, line in enumerate(fh, 1):
            m = UI_FIELD.search(line)
            if not m:
                continue
            n = MAXLEN.search(line)
            if not n:
                continue
            out[m.group(1)].append((i, int(n.group(1))))
    return out


def server_limits():
    out = collections.defaultdict(list)
    for path in sorted(glob.glob(os.path.join(ROOT, '*.js'))):
        base = os.path.basename(path)
        if base.startswith('_'):
            continue
        try:
            with open(path, encoding='utf-8') as fh:
                lines = fh.read().split('\n')
        except Exception:
            continue
        for i, line in enumerate(lines, 1):
            for pat in SRV_PATTERNS:
                for m in pat.finditer(line):
                    out[m.group(1)].append((base, i, int(m.group(2))))
    return out


def main():
    strict = '--strict' in sys.argv
    ui = ui_limits()
    srv = server_limits()
    rows, bad = [], 0
    for key, hits in sorted(ui.items()):
        uin = hits[0][1]
        s = srv.get(key, [])
        if key in GENERIC:
            rows.append((key, uin, (' · '.join('%s:%d=%d' % x for x in s[:2]) if s else '—'), 'اسم عام — مطابقة يدوية'))
            continue
        if not s:
            rows.append((key, uin, '—', 'مش مقيس (اسم مختلف أو مفيش قص)'))
            continue
        smallest = min(x[2] for x in s)
        where = ' · '.join('%s:%d=%d' % x for x in s[:2])
        if smallest < uin:
            verdict = '⛔ السيرفر بيقطع أقصر'
            bad += 1
        elif smallest == uin:
            verdict = '✅ متوافق'
        else:
            verdict = 'سماحية (السيرفر أوسع)'
        rows.append((key, uin, where, verdict))

    print('%-16s %-7s %-44s %s' % ('حقل الواجهة', 'الواجهة', 'السيرفر (ملف:سطر=رقم)', 'الحكم'))
    print('-' * 104)
    for key, uin, where, verdict in rows:
        print('%-16s %-7d %-44s %s' % (key, uin, where[:44], verdict))
    print()
    print('حقول متعارضة: %d · حقول مقيسة: %d · حقول مش مقيسة: %d' % (
        bad, sum(1 for r in rows if r[3] not in ('مش مقيس (اسم مختلف أو مفيش قص)', 'اسم عام — مطابقة يدوية')),
        sum(1 for r in rows if r[3] in ('مش مقيس (اسم مختلف أو مفيش قص)', 'اسم عام — مطابقة يدوية'))))
    return 1 if (strict and bad) else 0


if __name__ == '__main__':
    sys.exit(main())
