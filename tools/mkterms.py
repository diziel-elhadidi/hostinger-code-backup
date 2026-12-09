#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# يبني صفحة /terms من ملف الشروط النهائي (variant public) — من غير أي internal_note
import json, html, sys

SRC = '/downloads/terms-1.0-web-final-c293c53c.json'
OUT = '/downloads/terms.html'

d = json.load(open(SRC, encoding='utf-8'))
sections = d['sections']
placeholders = d.get('placeholders') or {}

def clean(t):
    t = str(t or '')
    for k, v in placeholders.items():
        t = t.replace('{{%s}}' % k, str(v))
    return t.strip()

def esc(t):
    return html.escape(clean(t), quote=False)

parts = []
for s in sections:
    sid = str(s.get('id', '')).strip()
    title = esc(s.get('title_ar'))
    parts.append('<section id="s%s"><h2>%s%s</h2>' % (esc(sid), ('<span class="n">%s</span>' % esc(sid)) if sid else '', title))
    for b in s.get('blocks', []):
        # internal_note مقصود عدم رندره — مش بنقراه أصلاً
        num = str(b.get('number') or '').strip()
        ar = b.get('ar')
        if not ar:
            continue
        if b.get('term_ar'):
            parts.append('<p class="def"><b>%s</b> — %s</p>' % (esc(b.get('term_ar')), esc(ar)))
        else:
            parts.append('<p>%s%s</p>' % (('<span class="cn">%s</span>' % esc(num)) if num else '', esc(ar)))
    parts.append('</section>')

body = '\n'.join(parts)
ver = esc(d.get('version'))
vdate = esc(d.get('version_date'))

page = """<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow, noarchive">
<title>شروط الاستخدام — ديزل</title>
<style>
:root{--bg:#F5F2EB;--ink:#12161C;--mut:#4A525C;--line:#DCD6C9;--acc:#48AFC7;--card:#FFFFFF}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.9 "Segoe UI",Tahoma,Arial,sans-serif}
.wrap{max-width:820px;margin:0 auto;padding:28px 18px 64px}
.brand{display:flex;align-items:center;gap:10px;margin:0 0 18px}
.dot{width:14px;height:14px;border-radius:50%;background:var(--acc)}
.meta{color:var(--mut);font-size:13.5px;margin:0 0 26px}
section{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:16px 18px;margin:0 0 14px}
h2{font-size:17.5px;margin:0 0 10px;padding:0 0 8px;border-bottom:1px solid var(--line);display:flex;gap:8px;align-items:baseline}
h2 .n{color:var(--acc);font-weight:700;font-size:14px}
p{margin:0 0 10px}
p:last-child{margin-bottom:0}
.cn{color:var(--acc);font-weight:700;margin-inline-end:6px;font-size:14px}
.def b{color:var(--ink)}
.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
@media (max-width:520px){body{font-size:15px;line-height:1.85}.wrap{padding:18px 12px 48px}section{padding:13px 14px}}
</style>
</head>
<body>
<h1 class="sr-only" aria-label="شروط الاستخدام — ديزل">شروط الاستخدام — ديزل</h1>
<div class="wrap">
<div class="brand"><span class="dot"></span><b>ديزل</b></div>
<p class="meta">شروط الاستخدام · الإصدار __VER__ · __VDATE__</p>
__BODY__
</div>
</body>
</html>
"""
page = page.replace("__VER__", ver).replace("__VDATE__", vdate).replace("__BODY__", body)

open(OUT, 'w', encoding='utf-8').write(page)
print('WROTE', OUT, len(page), 'bytes;', len(sections), 'sections')
