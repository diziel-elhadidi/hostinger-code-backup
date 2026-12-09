# مولّد صفحة الشروط (/terms)

`tools/mkterms.py` بيبني صفحة `/terms` من ملف الشروط النهائي (JSON، variant: public).

    python3 tools/mkterms.py           # بيقرا /downloads/terms-1.0-web-final-c293c53c.json ويكتب /downloads/terms.html

القواعد المطبّقة (من البريف المعتمد):
- `internal_note` **مش بيتقرا أصلاً** — مش مجرد إنه مخفي.
- أي `{{token}}` بيتستبدل من `placeholders`؛ لو الملف فيه token من غير قيمة هيطلع في الصفحة عريان (اتأكد قبل النشر).
- مفيش عنوان شركة ولا أي placeholder ولا كلمة «مسودة» بتتضاف من عندنا.
- الـ`h1` بـ`class="sr-only"`: القارئ الصوتي بيقراه، والزائر مش شايفه.
- النشر: `public_html/terms/index.html` على السيرفر (ستاتيك، مش جوه التطبيق).
