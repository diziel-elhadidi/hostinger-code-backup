# دليل تنفيذ الشات المباشر (Real-time Chat)

تم تحديث نظام الشات ليدعم البث المباشر (Real-time) باستخدام Laravel Broadcasting.

## ما تم تنفيذه

### 1. تحديث حدث MessageSent
- تم تحديث `app/Events/Trip/MessageSent.php` ليدعم البث المباشر
- الحدث الآن يبث الرسائل تلقائياً عند إرسالها
- القناة: `private-trip.{trip_id}`

### 2. إنشاء قنوات البث
- تم إنشاء `routes/channels.php` لتحديد من يمكنه الاستماع للقنوات
- فقط مالك الرحلة والسائق المقبول يمكنهم الوصول للشات

### 3. إعدادات البث
- تم إضافة إعدادات البث في ملف `.env`

## خطوات التثبيت والإعداد

### الخيار 1: استخدام Pusher (موصى به للإنتاج)

#### 1. تثبيت حزمة Pusher
```bash
composer require pusher/pusher-php-server
```

#### 2. الحصول على بيانات Pusher
1. سجل في [Pusher](https://pusher.com)
2. أنشئ تطبيق جديد
3. احصل على:
   - App ID
   - App Key
   - App Secret
   - Cluster (مثل: mt1, eu, us2)

#### 3. تحديث ملف `.env`
```env
BROADCAST_DRIVER=pusher
PUSHER_APP_ID=your_pusher_app_id
PUSHER_APP_KEY=your_pusher_app_key
PUSHER_APP_SECRET=your_pusher_app_secret
PUSHER_APP_CLUSTER=mt1
```

### الخيار 2: استخدام Reverb (Laravel WebSocket Server)

Reverb هو خادم WebSocket مدمج في Laravel 12.

#### 1. تثبيت Reverb
```bash
composer require laravel/reverb
php artisan reverb:install
```

#### 2. تشغيل Reverb
```bash
php artisan reverb:start
```

#### 3. تحديث ملف `.env`
```env
BROADCAST_DRIVER=reverb
REVERB_APP_ID=your_reverb_app_id
REVERB_APP_KEY=your_reverb_app_key
REVERB_APP_SECRET=your_reverb_app_secret
REVERB_HOST=localhost
REVERB_PORT=8080
REVERB_SCHEME=http
```

## تنفيذ الواجهة الأمامية (Frontend)

### للـ Flutter/Mobile Apps

#### 1. تثبيت حزمة WebSocket
```yaml
dependencies:
  pusher_channels_flutter: ^2.2.0
  # أو
  socket_io_client: ^2.0.3
```

#### 2. مثال على الكود

```dart
import 'package:pusher_channels_flutter/pusher_channels_flutter.dart';

class ChatService {
  late PusherChannelsFlutter pusher;
  
  void initializePusher(String token) {
    pusher = PusherChannelsFlutter.getInstance();
    
    pusher.init(
      apiKey: "YOUR_PUSHER_KEY",
      cluster: "mt1",
      onConnectionStateChange: onConnectionStateChange,
      onError: onError,
      onSubscriptionSucceeded: onSubscriptionSucceeded,
      onEvent: onEvent,
      onSubscriptionError: onSubscriptionError,
      onDecryptionFailure: onDecryptionFailure,
      onMemberAdded: onMemberAdded,
      onMemberRemoved: onMemberRemoved,
      // private channels require authentication
      onAuthorizer: onAuthorizer,
    );
    
    pusher.connect();
  }
  
  void subscribeToTripChat(int tripId) {
    pusher.subscribe(channelName: "private-trip.$tripId");
  }
  
  void onEvent(PusherEvent event) {
    if (event.eventName == "message.sent") {
      // معالجة الرسالة الجديدة
      final messageData = jsonDecode(event.data);
      // أضف الرسالة للقائمة
      _addMessageToChat(messageData);
    }
  }
  
  Future<String> onAuthorizer(
    String channelName,
    String socketId,
    dynamic options,
  ) async {
    // إرسال طلب للمصادقة
    final response = await http.post(
      Uri.parse('${API_BASE_URL}/broadcasting/auth'),
      headers: {
        'Authorization': 'Bearer $token',
        'Content-Type': 'application/json',
      },
      body: jsonEncode({
        'socket_id': socketId,
        'channel_name': channelName,
      }),
    );
    
    return response.body;
  }
  
  void disconnect() {
    pusher.disconnect();
  }
}
```

### للـ React/Web Apps

#### 1. تثبيت Laravel Echo و Pusher
```bash
npm install --save laravel-echo pusher-js
```

#### 2. مثال على الكود

```javascript
import Echo from 'laravel-echo';
import Pusher from 'pusher-js';

window.Pusher = Pusher;

window.Echo = new Echo({
    broadcaster: 'pusher',
    key: process.env.REACT_APP_PUSHER_APP_KEY,
    cluster: process.env.REACT_APP_PUSHER_APP_CLUSTER,
    encrypted: true,
    authEndpoint: '/broadcasting/auth',
    auth: {
        headers: {
            Authorization: `Bearer ${token}`,
        },
    },
});

// الاستماع للرسائل
const tripId = 1;
Echo.private(`trip.${tripId}`)
    .listen('.message.sent', (e) => {
        console.log('رسالة جديدة:', e);
        // أضف الرسالة للقائمة
        addMessageToChat(e);
    });
```

## إضافة نقطة نهاية للمصادقة (Authentication Endpoint)

للبث على القنوات الخاصة، نحتاج إلى نقطة نهاية للمصادقة.

### تحديث `routes/api/v1/routes.php`

```php
use Illuminate\Support\Facades\Broadcast;

// إضافة هذا في ملف routes
Broadcast::routes(['middleware' => ['auth:sanctum']]);
```

أو إذا كنت تستخدم نظام مصادقة مخصص:

```php
// في routes/api/v1/routes.php أو routes/web.php
Route::post('/broadcasting/auth', function (Request $request) {
    return Broadcast::auth($request);
})->middleware('auth:sanctum'); // أو middleware الخاص بك
```

## اختبار البث المباشر

### 1. اختبار من Terminal
```bash
php artisan tinker
```

```php
use App\Models\Trip;
use App\Models\TripMessage;
use App\Models\User;
use App\Events\Trip\MessageSent;

$trip = Trip::first();
$user = User::first();
$message = TripMessage::create([
    'trip_id' => $trip->id,
    'sender_id' => $user->id,
    'message' => 'Test message',
]);

event(new MessageSent($message, $trip, $user));
```

### 2. التحقق من البث
- افتح تطبيقك/موقعك
- افتح شات الرحلة
- أرسل رسالة من تطبيق آخر أو من API
- يجب أن تظهر الرسالة فوراً بدون تحديث الصفحة

## استكشاف الأخطاء

### المشكلة: الرسائل لا تظهر مباشرة
1. تأكد من تشغيل خادم البث (Pusher أو Reverb)
2. تحقق من إعدادات `.env`
3. تأكد من أن الواجهة الأمامية متصلة بالقناة الصحيحة
4. تحقق من المصادقة على القناة الخاصة

### المشكلة: خطأ في المصادقة
- تأكد من إضافة نقطة نهاية المصادقة
- تحقق من أن المستخدم مصادق عليه
- تأكد من أن المستخدم لديه صلاحية الوصول للرحلة

### المشكلة: Reverb لا يعمل
```bash
# تحقق من أن Reverb مثبت
composer show laravel/reverb

# أعد تثبيت Reverb
php artisan reverb:install --force
```

## ملاحظات مهمة

1. **الأمان**: القنوات خاصة ومحمية، فقط المستخدمون المصرح لهم يمكنهم الاستماع
2. **الأداء**: Pusher مناسب للإنتاج، Reverb مناسب للتطوير والاختبار
3. **التكلفة**: Pusher له خطة مجانية محدودة، Reverb مجاني تماماً
4. **النسخ الاحتياطي**: الرسائل محفوظة في قاعدة البيانات حتى لو فشل البث

## الخطوات التالية

1. اختر بين Pusher أو Reverb
2. ثبت الحزم المطلوبة
3. حدث ملف `.env`
4. أضف نقطة نهاية المصادقة
5. نفذ الكود في الواجهة الأمامية
6. اختبر البث المباشر

## الدعم

إذا واجهت أي مشاكل، تحقق من:
- [Laravel Broadcasting Documentation](https://laravel.com/docs/broadcasting)
- [Pusher Documentation](https://pusher.com/docs)
- [Laravel Reverb Documentation](https://laravel.com/docs/reverb)


