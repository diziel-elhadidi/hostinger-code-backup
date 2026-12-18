#!/usr/bin/env python3
"""
i18n-measure.py — قياس تغطية الترجمة في public/app.js + تطابق العناصر النائبة.

بيشتغل على الشجرة الحالية (مش على نسخة محفوظة): بيقرا الملفات من مكانه الحالي،
فالرقم اللي بيطلعه هو رقم الشجرة اللي هو واقف عليها.

التشغيل (من جذر الريبو):
    python3 i18n-measure.py                # ملخص + أهم الشاشات
    python3 i18n-measure.py --keys out.json  # يحفظ قايمة المفاتيح الناقصة كاملة

اللي بيقيسه:
  1) نصوص مواضع العرض في public/app.js — أي نص جوه استدعاء h() أو toast() أو tr()
     أو confirm() أو prompt() أو alert(). دي النصوص اللي بتعدي على tr() وقت الرندر.
     (التعليقات مستبعدة. ${...} بتتحول لـ {} لأن دي صيغة المفاتيح في القاموس.)
  2) التغطية: كل نص منهم ليه مدخل في i18n/catalog.json ولا لأ.
  3) تطابق عدد {} بين العربي والإنجليزي في كل مفاتيح القاموس.
  4) توزيع الناقص على دوال app.js (أعلى ١٢).

ملحوظة مهمة: ده مقياس تغطية (اللي "مستحق" على مواضع العرض)، مش مقياس متصفح.
window.__l10nMiss في app.js بيقيس اللي ظهر فعلًا على شاشة أثناء الاستخدام.
"""
import json
import re
import sys
import collections

APP = 'public/app.js'
CAT = 'i18n/catalog.json'

AR = re.compile(r'[\u0600-\u06FF]')
CALL = re.compile(r'(?<![\w$.])(h|toast|tr|confirm|prompt|alert)\(')
LIT = re.compile(r"'(?:[^'\\\n]|\\.)*'|\"(?:[^\"\\\n]|\\.)*\"|`(?:[^`\\]|\\.)*`", re.S)
TAG = re.compile(r'<[^>]+>')


def strip_comments(src):
    out = []
    i = 0
    n = len(src)
    st = None
    while i < n:
        c = src[i]
        if st:
            out.append(c)
            if c == '\\':
                if i + 1 < n:
                    out.append(src[i + 1])
                    i += 2
                    continue
            elif c == st:
                st = None
            i += 1
            continue
        if c in '"\'`':
            st = c
            out.append(c)
            i += 1
            continue
        if c == '/' and i + 1 < n and src[i + 1] == '/':
            while i < n and src[i] != '\n':
                i += 1
            continue
        if c == '/' and i + 1 < n and src[i + 1] == '*':
            i += 2
            while i + 1 < n and not (src[i] == '*' and src[i + 1] == '/'):
                i += 1
            i += 2
            continue
        out.append(c)
        i += 1
    return ''.join(out)


def drop_expr(s):
    """${...} -> {} (متوازن، بيتعامل مع التداخل)"""
    out = []
    i = 0
    n = len(s)
    while i < n:
        if s[i] == '$' and i + 1 < n and s[i + 1] == '{':
            depth = 1
            i += 2
            while i < n and depth:
                if s[i] == '{':
                    depth += 1
                elif s[i] == '}':
                    depth -= 1
                i += 1
            out.append('{}')
            continue
        out.append(s[i])
        i += 1
    return ''.join(out)


def skip_string(src, i):
    n = len(src)
    q = src[i]
    i += 1
    while i < n:
        c = src[i]
        if c == '\\':
            i += 2
            continue
        if q == '`' and c == '$' and i + 1 < n and src[i + 1] == '{':
            depth = 1
            i += 2
            while i < n and depth:
                if src[i] == '{':
                    depth += 1
                elif src[i] == '}':
                    depth -= 1
                i += 1
            continue
        if c == q:
            return i + 1
        i += 1
    return i


def span_args(src, start):
    n = len(src)
    depth = 1
    i = start
    while i < n:
        c = src[i]
        if c in '"\'`':
            i = skip_string(src, i)
            continue
        if c == '/' and i + 1 < n and src[i + 1] == '/':
            while i < n and src[i] != '\n':
                i += 1
            continue
        if c == '/' and i + 1 < n and src[i + 1] == '*':
            i += 2
            while i + 1 < n and not (src[i] == '*' and src[i + 1] == '/'):
                i += 1
            i += 2
            continue
        if c == '(':
            depth += 1
        elif c == ')':
            depth -= 1
            if depth == 0:
                return start, i
        i += 1
    return start, n


def main():
    raw = open(APP, encoding='utf-8').read()
    src = strip_comments(raw)
    cat = json.load(open(CAT, encoding='utf-8'))
    entries = cat.get('entries') or cat
    known = {e['ar'] for e in entries.values() if e.get('ar')}

    # 1) نصوص مواضع العرض
    counts = collections.Counter()
    spans = 0
    for m in CALL.finditer(src):
        spans += 1
        a, b = span_args(src, m.end())
        for lm in LIT.finditer(src[a:b]):
            lit = drop_expr(lm.group(0)[1:-1])
            if not AR.search(lit):
                continue
            for part in TAG.split(lit):
                k = part.strip()
                if k and AR.search(k):
                    counts[k] += 1

    # استبعاد الضوضاء: حروف مفردة، رموز، وتقسيم كود
    def _junk(k):
        t = k.strip()
        if len(t) <= 1:
            return 1
        if len(t) == 2 and not re.search(r'[\u0600-\u06FF]{2}', t):
            return 1
        if ' ' not in t and not re.search(r'[\u0600-\u06FF]{2}', t):
            return 2
        if re.search(r'[=;{}]', t) or ('(' in t and ')' not in t) or (')' in t and '(' not in t):
            return 3
        if re.fullmatch(r'[\u0660-\u06690-9\s.,:/\-\u2013]+', t) or len(set(t)) == 1 or '\\n' in t:
            return 4
        if t.startswith(", '") or "', '" in t or t.startswith("'") or t.endswith("',"):
            return 5
        if t[0] in ']"[:' or "', " in t:
            return 3
        return 0
    dropped = {1: 0, 2: 0, 3: 0, 4: 0, 5: 0}
    for k in list(counts):
        r = _junk(k)
        if r:
            dropped[r] += 1
            del counts[k]
    print('dropped_1char     %d' % dropped[1])
    print('dropped_symbols   %d' % dropped[2])
    print('dropped_codefrag  %d' % dropped[3])
    print('dropped_noise4    %d' % dropped[4])
    print('dropped_quotes5   %d' % dropped[5])

    def _norm(x):
        y = re.sub(r'\s+', ' ', x).strip()
        return re.sub(r'[.:؛،!؟]+$', '', y).strip()
    known_norm = {_norm(k) for k in known}
    missing = {k: v for k, v in counts.items()
               if k not in known and '{' not in k and '}' not in k and _norm(k) not in known_norm}
    total = len(counts)
    print('call_spans        %d' % spans)
    print('keys_uniq         %d' % total)
    print('covered           %d' % (total - len(missing)))
    print('missing           %d' % len(missing))

    # 2) تطابق العناصر النائبة
    bad = [i for i, e in entries.items()
           if (e.get('ar') or '').count('{}') != (e.get('en') or '').count('{}')]
    print('catalog_entries   %d' % len(entries))
    print('placeholder_diff  %d' % len(bad))

    # 3) توزيع الناقص على الدوال
    lines = raw.split('\n')
    fns = [(i, m.group(1)) for i, l in enumerate(lines)
           for m in [re.match(r'^(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(', l)] if m]
    mset = set(missing)
    per = collections.Counter()
    for idx, (ln, name) in enumerate(fns):
        end = fns[idx + 1][0] if idx + 1 < len(fns) else len(lines)
        seg = '\n'.join(lines[ln:end])
        for lm in LIT.finditer(seg):
            lit = drop_expr(lm.group(0)[1:-1])
            if not AR.search(lit):
                continue
            for part in TAG.split(lit):
                k = part.strip()
                if k in mset:
                    per[name] += 1
    print('functions_with_missing %d' % len(per))
    print('--- top 12 ---')
    for name, c in per.most_common(12):
        print('%6d  %s' % (c, name))

    if '--keys' in sys.argv:
        out = sys.argv[sys.argv.index('--keys') + 1]
        json.dump(sorted(missing.items(), key=lambda kv: (-kv[1], -len(kv[0]))),
                  open(out, 'w'), ensure_ascii=False)
        print('missing keys -> %s' % out)


if __name__ == '__main__':
    main()
