#!/usr/bin/env python3
"""ops/termsguard.py - يمنع نص قانوني طويل مكتوب جوه الكود بدل ما ييجي من القاعدة.

قواعد:
1) نص عربي >= 80 حرف داخل ملف كود/قالب ومش من القاعدة  -> فشل
2) نفس النص الطويل في أكتر من ملف                        -> تقرير
3) bol.js بيبني الشروط من كتالوج ثابت أو مش بيقرا terms_fixed -> فشل
الاستخدام: python3 ops/termsguard.py <tree>   (exit 1 = النشر يقف)
"""
import re, os, io, sys, hashlib

root = sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AR = re.compile(r'[\u0600-\u06FF]')
QUOTED = re.compile(r'"([^"\\\n]{40,})"|\'([^\'\\\n]{40,})\'|`([^`\\\n]{40,})`')
SKIP_DIR = ('node_modules', '.git', 'backups', 'data', 'ops-data', 'app-private')
CATALOG = re.compile(r'i18n', re.I)


def arabic_ratio(t):
    letters = [c for c in t if c.isalpha() or AR.match(c)]
    if not letters:
        return 0.0
    return sum(1 for c in letters if AR.match(c)) / float(len(letters))


long_in_code, dup, fallback = [], [], []
seen = {}
files = 0
for base, dirs, fs in os.walk(root):
    dirs[:] = [d for d in dirs if d not in SKIP_DIR]
    for f in fs:
        if not f.endswith(('.js', '.html', '.css')):
            continue
        p = os.path.join(base, f)
        rel = os.path.relpath(p, root)
        files += 1
        try:
            lines = io.open(p, encoding='utf-8', errors='replace').read().split('\n')
        except Exception:
            continue
        is_cat = bool(CATALOG.search(f))
        for i, ln in enumerate(lines, 1):
            for m in QUOTED.finditer(ln):
                txt = m.group(1) or m.group(2) or m.group(3) or ''
                if len(txt) < 80 or arabic_ratio(txt) < 0.5:
                    continue
                h = hashlib.sha256(txt.encode('utf-8')).hexdigest()[:16]
                seen.setdefault(h, []).append((rel, i, txt[:60]))
                if not is_cat:
                    long_in_code.append((rel, i, txt[:70]))

for h, occ in seen.items():
    fl = sorted(set(o[0] for o in occ))
    if len(fl) > 1:
        dup.append((h, fl, occ[0][2]))

bol = os.path.join(root, 'bol.js')
if os.path.exists(bol):
    s = io.open(bol, encoding='utf-8', errors='replace').read()
    m = re.search(r'const\s+TERMS\s*=\s*\{', s)
    if m:
        fallback.append(('bol.js', s[:m.start()].count('\n') + 1, 'hardcoded TERMS catalog'))
    if 'terms_fixed' not in s:
        fallback.append(('bol.js', 0, 'bol.js does not read terms_fixed'))

out = os.path.join(root, 'ops', 'termsguard-report.txt')
try:
    w = io.open(out, 'w', encoding='utf-8')
except Exception:
    w = io.open('/tmp/termsguard-report.txt', 'w', encoding='utf-8')
w.write('RULE | FILE | LINE | TEXT\n')
for r, l, t in long_in_code:
    w.write('long_in_code | %s | %d | %s\n' % (r, l, t))
for h, fl, t in dup:
    w.write('dup | %s | - | %s :: %s\n' % (','.join(fl), h, t))
for r, l, t in fallback:
    w.write('fallback | %s | %d | %s\n' % (r, l, t))
w.close()

print('TERMSGUARD files=%d long_in_code=%d dup=%d fallback=%d' % (files, len(long_in_code), len(dup), len(fallback)))
sys.exit(1 if (long_in_code or fallback) else 0)
