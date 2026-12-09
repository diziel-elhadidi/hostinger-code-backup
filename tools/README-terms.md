# مولّد صفحات الشروط (`/terms/` و`/terms/en/`)

`tools/mkterms.py` بيبني الصفحتين من ملفات الشروط النهائية (JSON، variant: public).

    python3 tools/mkterms.py --lang both     # عربي + إنجليزي
    python3 tools/mkterms.py --lang ar       # /downloads/terms.html
    python3 tools/mkterms.py --lang en       # /downloads/terms-en.html

المصادر الافتراضية:
- عربي: `/downloads/terms-1.0-web-final-8fa40fd8.json`
- إنجليزي: `/downloads/terms-1.0-web-final-en-1030e899.json`

`--src` و`--out` للتبديل اليدوي. `--base` (افتراضي `https://diziel.com`) هو الهوست اللي بيتكتب في `hreflang` والـ`canonical`؛ على تيست بيتساب على ديزيل.كوم لأنه العنوان النهائي للصفحة.

القواعد المطبّقة (من البريف المعتمد):
- `internal_note` **مش بيتقرا أصلاً** — مش مجرد إنه مخفي. نفس الكلام على `rendering` (تعليمات تحرير بس).
- أي `{{token}}` بيتستبدل من `placeholders`؛ لو الملف فيه token من غير قيمة هيطلع في الصفحة عريان (اتأكد قبل النشر).
- مفيش عنوان شركة ولا placeholder ولا كلمة «مسودة»/draft بتتضاف من عندنا.
- العربي `lang="ar" dir="rtl"` بخط عربي، الإنجليزي `lang="en" dir="ltr"` بخط لاتيني.
- `precedence_note` من الملف بيظهر في بوكس تحت الهيدر (تحذير إن العربي هو المرجع).
- مبدّل لغة في الاتجاهين: العربي → `/terms/en/`، الإنجليزي → `/terms/`.
- `hreflang` تلاتة: `ar`، `en`، `x-default` (بيروح للعربي) + `canonical` لكل صفحة.
- الهوية: خلفية `#F1EEE6`، حبر `#0B0F13`، أكسنت `#48AFC7`. **صفر ليموني (`#C8F03A`).**
- الـ`h1` بـ`class="sr-only"`: القارئ الصوتي بيقراه، والزائر مش شايفه.
- مفيش `meta robots` inline: التيست مقفول من `X-Robots-Tag` في `.htaccess` + `robots.txt`، والنسخة اللي على برود المفروض تتأرشف.

النشر (ستاتيك، مش جوه التطبيق):
- عربي: `public_html/terms/index.html`
- إنجليزي: `public_html/terms/en/index.html`

استثناء القفل: `.htaccess` بيستثني `^(/api/|/terms(/|$))` من الـBasic Auth، فالصفحتين عامتين على تيست.

فحص سريع بعد النشر:

    curl -sS https://test.diziel.app/terms/    | grep -c '<section id='      # 18
    curl -sS https://test.diziel.app/terms/en/ | grep -c '<section id='      # 18
    curl -sS https://test.diziel.app/terms/    | grep -ci c8f03a             # 0
