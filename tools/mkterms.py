#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""يبني صفحة الشروط من ملف الشروط النهائي.
  ar -> /terms/      (RTL)
  en -> /terms/en/   (LTR)
الـinternal_note والـrendering والـplaceholders مش بيترندروا خالص.
"""
import json, html, argparse

SRC = {'ar': '/downloads/terms-1.0-web-final-8fa40fd8.json',
       'en': '/downloads/terms-1.0-web-final-en-1030e899.json'}
OUT = {'ar': '/downloads/terms.html',
       'en': '/downloads/terms-en.html'}

CSS = """:root{--bg:#0B0F13;--ink:#F1EEE6;--mut:#A9B0BA;--line:#27303A;--acc:#48AFC7;--card:#141A21;--raised:#1A222B}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.9 __FONT__}
.wrap{max-width:820px;margin:0 auto;padding:28px 18px 64px}
.brand{display:flex;align-items:center;gap:10px;margin:0 0 10px}
.dot{width:14px;height:14px;border-radius:50%;background:var(--acc);flex:0 0 auto}
.brand b{font-size:18px}
.switch{margin-inline-start:auto;font-size:13.5px}
.switch a{color:var(--acc);text-decoration:none;border:1px solid var(--acc);border-radius:999px;padding:4px 12px;white-space:nowrap}
.switch a:hover{background:var(--acc);color:#04222B}
.meta{color:var(--mut);font-size:13.5px;margin:0 0 14px}
.note{background:var(--raised);border:1px solid var(--line);border-inline-start:4px solid var(--acc);border-radius:10px;padding:12px 14px;margin:0 0 22px;color:var(--ink);font-size:14.5px;line-height:1.75}
section{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:16px 18px;margin:0 0 14px}
h2{font-size:17.5px;margin:0 0 10px;padding:0 0 8px;border-bottom:1px solid var(--line);display:flex;gap:8px;align-items:baseline}
h2 .n{color:var(--acc);font-weight:700;font-size:14px}
p{margin:0 0 10px}
p:last-child{margin-bottom:0}
.cn{color:var(--acc);font-weight:700;margin-inline-end:6px;font-size:14px}
.def b{color:var(--ink)}
.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
@media (max-width:520px){body{font-size:15px;line-height:1.85}.wrap{padding:18px 12px 48px}section{padding:13px 14px}}"""

TPL = """<!doctype html>
<html lang="__LANG__" dir="__DIR__">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>__TITLE__</title>
<link rel="alternate" hreflang="ar" href="__BASE__/terms/">
<link rel="alternate" hreflang="en" href="__BASE__/terms/en/">
<link rel="alternate" hreflang="x-default" href="__BASE__/terms/">
<link rel="canonical" href="__BASE____PATH__">
<style>
__CSS__
</style>
</head>
<body>
<h1 class="sr-only">__TITLE__</h1>
<div class="wrap">
<div class="brand"><span class="dot"></span><b>__BRAND__</b><span class="switch"><a href="__LINK__" hreflang="__OLANG__" lang="__OLANG__">__OLABEL__</a></span></div>
<p class="meta">__META__</p>
<p class="note">__NOTE__</p>
__BODY__
</div>
</body>
</html>
"""

TXT = {
    'ar': dict(dir='rtl', lang='ar', font='"Segoe UI",Tahoma,Arial,sans-serif',
               title='شروط الاستخدام — ديزل', brand='ديزل',
               meta='شروط الاستخدام · الإصدار {ver} · {vdate}',
               path='/terms/', olink='/terms/en/', olang='en', olabel='English',
               sec_title='title_ar', sec_term='term_ar', sec_text='ar'),
    'en': dict(dir='ltr', lang='en', font='-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif',
               title='Terms of Use — Diziel', brand='Diziel',
               meta='Terms of Use · version {ver} · {vdate}',
               path='/terms/en/', olink='/terms/', olang='ar', olabel='العربية',
               sec_title='title', sec_term='term', sec_text='text'),
}


def build(lang, src, out, base):
    t = TXT[lang]
    d = json.load(open(src, encoding='utf-8'))
    sections = d['sections']
    placeholders = d.get('placeholders') or {}

    def clean(x):
        s = str(x or '')
        for k, v in placeholders.items():
            s = s.replace('{{%s}}' % k, str(v))
        return s.strip()

    def esc(x):
        return html.escape(clean(x), quote=False)

    # الإصدار والتاريخ في <bdi> عشان الاتجاه في العربي ميقلبش ترتيب التاريخ
    META = (esc(t['meta'].format(ver='\x01', vdate='\x02'))
            .replace('\x01', '<bdi>%s</bdi>' % esc(d.get('version', '')))
            .replace('\x02', '<bdi>%s</bdi>' % esc(d.get('version_date', ''))))

    parts = []
    for s in sections:
        sid = str(s.get('id', '')).strip()
        title = esc(s.get(t['sec_title']))
        num = ('<span class="n">%s</span>' % esc(sid)) if sid else ''
        parts.append('<section id="s%s"><h2>%s%s</h2>' % (esc(sid), num, title))
        for b in s.get('blocks', []):
            txt = b.get(t['sec_text'])
            if not txt:
                continue
            term = b.get(t['sec_term'])
            bn = str(b.get('number') or '').strip()
            if term:
                parts.append('<p class="def"><b>%s</b> — %s</p>' % (esc(term), esc(txt)))
            else:
                cn = ('<span class="cn">%s</span>' % esc(bn)) if bn else ''
                parts.append('<p>%s%s</p>' % (cn, esc(txt)))
        parts.append('</section>')

    page = (TPL
            .replace('__CSS__', CSS.replace('__FONT__', t['font']))
            .replace('__LANG__', t['lang'])
            .replace('__DIR__', t['dir'])
            .replace('__TITLE__', html.escape(t['title'], quote=False))
            .replace('__BASE__', base.rstrip('/'))
            .replace('__PATH__', t['path'])
            .replace('__BRAND__', html.escape(t['brand'], quote=False))
            .replace('__LINK__', t['olink'])
            .replace('__OLANG__', t['olang'])
            .replace('__OLABEL__', t['olabel'])
            .replace('__META__', META)
            .replace('__NOTE__', esc(d.get('precedence_note')))
            .replace('__BODY__', '\n'.join(parts)))
    open(out, 'w', encoding='utf-8').write(page)
    print('WROTE', out, len(page.encode('utf-8')), 'bytes;', len(sections), 'sections;', lang)


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--lang', default='both', choices=['ar', 'en', 'both'])
    ap.add_argument('--base', default='https://diziel.com')
    ap.add_argument('--src')
    ap.add_argument('--out')
    a = ap.parse_args()
    langs = ['ar', 'en'] if a.lang == 'both' else [a.lang]
    for lg in langs:
        build(lg, a.src or SRC[lg], a.out or OUT[lg], a.base)
