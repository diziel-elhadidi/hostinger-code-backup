# خادم الترحيل (TURN) لديزل

المكالمة الصوتية داخل محادثة الرحلة بتحتاج خادم ترحيل لما الاتصال المباشر بين الطرفين يفشل (شبكات الشركات والـNAT المتماثل).
الإعداد هنا لـ`coturn`، وكل الأسرار بتيجي من متغيرات بيئة — مفيش أي سر في الريبو.

## المتغيرات المطلوبة (ملف `/etc/coturn/diziel-turn.env`)

```
TURN_PUBLIC_IP=203.0.113.10
TURN_REALM=diziel.app
TURN_STATIC_AUTH_SECRET=<سر عشوائي ٣٢ بايت على الأقل — يتولد على السيرفر وميتحطش في الريبو>
TURN_TLS_CERT=/etc/letsencrypt/live/turn.diziel.app/fullchain.pem
TURN_TLS_KEY=/etc/letsencrypt/live/turn.diziel.app/privkey.pem
```

## الخطوات

1. `apt install coturn` (أو من مستودع التوزيعة).
2. انسخ `turnserver.conf.example` إلى `/etc/coturn/turnserver.conf` واستبدل `${...}` من ملف البيئة.
3. انسخ `diziel-turn.service` إلى `/etc/systemd/system/` ثم:
   `systemctl daemon-reload && systemctl enable --now diziel-turn`
4. افتح في الجدار الناري: `3478/udp` · `3478/tcp` · `5349/tcp` · `49160-49200/udp`.
5. شهادة TLS: `certbot certonly --standalone -d turn.diziel.app` ثم أعد التشغيل.
6. تحقق: `turnutils_uclient -u test -w test -t $TURN_PUBLIC_IP` أو من متصفح عبر `https://icetest.info`.

## على السيرفر (التطبيق)

- `TURN_HOST` (أو `TURN_URLS` بقايمة مفصولة بفواصل) · `TURN_STATIC_AUTH_SECRET` · `TURN_TTL_SECONDS` (افتراضي ٦٠٠).
- `GET /api/ice-servers` (لازم تسجيل دخول) يرجّع:
  `{ ttl, iceServers: [ {urls:[stun...]}, {urls:[turn...], username, credential} ] }`
- الاعتماد مؤقت: `username = "<expiry>:<userId>"` و`credential = base64(HMAC-SHA1(secret, username))` — نفس مخطط TURN REST API، فـcoturn بيتحقق منه من غير ما نشارك السر مع العميل.

## ملاحظات أمنية

- `no-cli` مقفول، و`no-multicast-peers` مفعّل.
- `user-quota=12` و`total-quota=1200` و`max-bps=1000000` كحدود جلسات.
- السجلات بلا محتوى مكالمات.
