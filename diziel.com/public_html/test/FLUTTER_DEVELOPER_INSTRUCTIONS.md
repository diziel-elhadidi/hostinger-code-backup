# تعليمات لمبرمج Flutter - تنفيذ الشات المباشر (Real-time Chat)

## 📋 المعلومات المطلوبة

### بيانات Pusher:
```dart
String pusherKey = "5df556bdc27b6a0cd285";
String pusherCluster = "eu";
```

### API Base URL:
```
https://your-api-domain.com/api/v1
```

### نقطة نهاية المصادقة:
```
POST /api/v1/broadcasting/auth
```

### القناة المستخدمة:
```
private-trip.{trip_id}
```
مثال: للرحلة رقم 1 → `private-trip.1`

### اسم الحدث:
```
message.sent
```

---

## 🔧 خطوات التنفيذ

### 1. إضافة الحزمة المطلوبة

في ملف `pubspec.yaml`:

```yaml
dependencies:
  pusher_channels_flutter: ^2.2.0
  http: ^1.1.0  # إذا لم تكن موجودة
```

ثم شغل:
```bash
flutter pub get
```

---

### 2. إنشاء ملف خدمة الشات (Chat Service)

أنشئ ملف جديد: `lib/services/chat_service.dart`

```dart
import 'dart:convert';
import 'package:http/http.dart' as http;
import 'package:pusher_channels_flutter/pusher_channels_flutter.dart';

class ChatService {
  static final ChatService _instance = ChatService._internal();
  factory ChatService() => _instance;
  ChatService._internal();

  late PusherChannelsFlutter pusher;
  String? authToken;
  String apiBaseUrl = 'https://your-api-domain.com/api/v1'; // غير هذا بالرابط الصحيح
  
  // بيانات Pusher
  final String pusherKey = "5df556bdc27b6a0cd285";
  final String pusherCluster = "eu";

  /// تهيئة Pusher
  Future<void> initializePusher(String token) async {
    authToken = token;
    
    pusher = PusherChannelsFlutter.getInstance();
    
    await pusher.init(
      apiKey: pusherKey,
      cluster: pusherCluster,
      onConnectionStateChange: onConnectionStateChange,
      onError: onError,
      onSubscriptionSucceeded: onSubscriptionSucceeded,
      onEvent: onEvent,
      onSubscriptionError: onSubscriptionError,
      onDecryptionFailure: onDecryptionFailure,
      onMemberAdded: onMemberAdded,
      onMemberRemoved: onMemberRemoved,
      // مهم: للقنوات الخاصة نحتاج المصادقة
      onAuthorizer: onAuthorizer,
    );
    
    await pusher.connect();
  }

  /// الاتصال بقناة رحلة معينة
  Future<void> subscribeToTripChat(int tripId) async {
    final channelName = "private-trip.$tripId";
    await pusher.subscribe(channelName: channelName);
  }

  /// قطع الاتصال بقناة رحلة معينة
  Future<void> unsubscribeFromTripChat(int tripId) async {
    final channelName = "private-trip.$tripId";
    await pusher.unsubscribe(channelName: channelName);
  }

  /// معالجة الأحداث الواردة
  void onEvent(PusherEvent event) {
    print("Event received: ${event.eventName}");
    print("Data: ${event.data}");
    
    if (event.eventName == "message.sent") {
      try {
        final messageData = jsonDecode(event.data);
        // استدعي callback أو استخدم Stream/Notifier لإرسال البيانات للـ UI
        _onNewMessageReceived(messageData);
      } catch (e) {
        print("Error parsing message: $e");
      }
    }
  }

  /// Callback للرسائل الجديدة - يمكنك استبداله بـ Stream أو Notifier
  Function(Map<String, dynamic>)? onNewMessage;

  void _onNewMessageReceived(Map<String, dynamic> messageData) {
    if (onNewMessage != null) {
      onNewMessage!(messageData);
    }
  }

  /// المصادقة على القنوات الخاصة (مطلوب!)
  /// 
  /// ⚠️ مهم: هذه الدالة يتم استدعاؤها تلقائياً من Pusher
  /// Pusher يمرر لك:
  /// - socketId: يتم توليده تلقائياً من Pusher عند الاتصال (لا تحتاج لإنشائه)
  /// - channelName: اسم القناة التي تريد الاشتراك بها (مثل: "private-trip.1")
  /// 
  /// أنت فقط تحتاج لإرسالهما للـ Backend للحصول على token المصادقة
  Future<String> onAuthorizer(
    String channelName,  // ✅ يأتي تلقائياً من Pusher (مثل: "private-trip.1")
    String socketId,      // ✅ يأتي تلقائياً من Pusher (مثل: "12345.67890")
    dynamic options,
  ) async {
    print("🔐 Requesting auth for channel: $channelName");
    print("🔐 Socket ID: $socketId");
    
    try {
      final response = await http.post(
        Uri.parse('$apiBaseUrl/broadcasting/auth'),
        headers: {
          'Authorization': 'Bearer $authToken',
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: jsonEncode({
          'socket_id': socketId,        // ✅ Pusher يعطيك هذا تلقائياً
          'channel_name': channelName,  // ✅ Pusher يعطيك هذا تلقائياً
        }),
      );

      if (response.statusCode == 200) {
        print("✅ Auth successful");
        return response.body;
      } else {
        print("❌ Auth error: ${response.statusCode} - ${response.body}");
        throw Exception('Failed to authenticate channel');
      }
    } catch (e) {
      print("❌ Authorization error: $e");
      rethrow;
    }
  }

  /// Callbacks أخرى (يمكنك إضافة منطق إضافي)
  void onConnectionStateChange(dynamic currentState, dynamic previousState) {
    print("Connection state changed: $previousState -> $currentState");
  }

  void onError(PusherError error) {
    print("Pusher error: ${error.message}");
  }

  void onSubscriptionSucceeded(String channelName, dynamic data) {
    print("Subscribed to channel: $channelName");
  }

  void onSubscriptionError(String message, dynamic e) {
    print("Subscription error: $message");
  }

  void onDecryptionFailure(String event, String reason) {
    print("Decryption failure: $event - $reason");
  }

  void onMemberAdded(String channelName, PusherMember member) {
    print("Member added to $channelName: ${member.userId}");
  }

  void onMemberRemoved(String channelName, PusherMember member) {
    print("Member removed from $channelName: ${member.userId}");
  }

  /// قطع الاتصال
  Future<void> disconnect() async {
    await pusher.disconnect();
  }
}
```

---

### 3. استخدام الخدمة في صفحة الشات

مثال على استخدام الخدمة في صفحة الشات:

```dart
import 'package:flutter/material.dart';
import 'package:your_app/services/chat_service.dart';

class ChatScreen extends StatefulWidget {
  final int tripId;
  final String authToken;

  const ChatScreen({
    Key? key,
    required this.tripId,
    required this.authToken,
  }) : super(key: key);

  @override
  State<ChatScreen> createState() => _ChatScreenState();
}

class _ChatScreenState extends State<ChatScreen> {
  final ChatService _chatService = ChatService();
  final List<Map<String, dynamic>> _messages = [];
  final TextEditingController _messageController = TextEditingController();

  @override
  void initState() {
    super.initState();
    _initializeChat();
  }

  Future<void> _initializeChat() async {
    try {
      // تهيئة Pusher
      await _chatService.initializePusher(widget.authToken);
      
      // الاتصال بقناة الرحلة
      await _chatService.subscribeToTripChat(widget.tripId);
      
      // استقبال الرسائل الجديدة
      _chatService.onNewMessage = (messageData) {
        setState(() {
          _messages.add(messageData);
        });
      };
      
      // تحميل الرسائل القديمة من API
      await _loadMessages();
    } catch (e) {
      print("Error initializing chat: $e");
      // عرض رسالة خطأ للمستخدم
    }
  }

  Future<void> _loadMessages() async {
    // استدعي API لتحميل الرسائل القديمة
    // GET /api/v1/trips/{tripId}/messages
    // ثم أضفها للقائمة _messages
  }

  Future<void> _sendMessage() async {
    if (_messageController.text.trim().isEmpty) return;
    
    // أرسل الرسالة عبر API
    // POST /api/v1/trips/{tripId}/messages
    // body: { "message": _messageController.text }
    
    // بعد الإرسال الناجح، امسح حقل النص
    _messageController.clear();
    
    // ملاحظة: الرسالة ستظهر تلقائياً عبر Pusher عند استقبالها
  }

  @override
  void dispose() {
    _chatService.unsubscribeFromTripChat(widget.tripId);
    _chatService.disconnect();
    _messageController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text('شات الرحلة'),
      ),
      body: Column(
        children: [
          // قائمة الرسائل
          Expanded(
            child: ListView.builder(
              itemCount: _messages.length,
              itemBuilder: (context, index) {
                final message = _messages[index];
                return MessageBubble(message: message);
              },
            ),
          ),
          // حقل إدخال الرسالة
          Padding(
            padding: EdgeInsets.all(8.0),
            child: Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _messageController,
                    decoration: InputDecoration(
                      hintText: 'اكتب رسالة...',
                      border: OutlineInputBorder(),
                    ),
                  ),
                ),
                IconButton(
                  icon: Icon(Icons.send),
                  onPressed: _sendMessage,
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

// Widget لعرض الرسالة
class MessageBubble extends StatelessWidget {
  final Map<String, dynamic> message;

  const MessageBubble({Key? key, required this.message}) : super(key: key);

  @override
  Widget build(BuildContext context) {
    return ListTile(
      title: Text(message['message'] ?? ''),
      subtitle: Text(
        message['sender']?['name'] ?? 'Unknown',
        style: TextStyle(fontSize: 12),
      ),
      trailing: Text(
        _formatDate(message['created_at']),
        style: TextStyle(fontSize: 10),
      ),
    );
  }

  String _formatDate(String? dateString) {
    if (dateString == null) return '';
    // معالجة التاريخ
    return dateString;
  }
}
```

---

## 📝 ملاحظات مهمة:

1. **المصادقة مطلوبة**: يجب إرسال `Authorization: Bearer {token}` في طلب المصادقة
2. **القناة خاصة**: استخدم `private-trip.{tripId}` وليس `trip.{tripId}`
3. **اسم الحدث**: استخدم `.message.sent` (مع النقطة في البداية) أو `message.sent`
4. **إدارة الاتصال**: تأكد من قطع الاتصال عند إغلاق الصفحة
5. **معالجة الأخطاء**: أضف معالجة للأخطاء وعرض رسائل للمستخدم

---

## 🧪 اختبار:

1. افتح شات رحلة معينة
2. أرسل رسالة من تطبيق آخر أو من Postman
3. يجب أن تظهر الرسالة فوراً في التطبيق بدون تحديث

---

## 📞 في حالة وجود مشاكل:

- تحقق من أن `authToken` صحيح
- تحقق من أن `apiBaseUrl` صحيح
- تحقق من أن Pusher متصل (راجع console logs)
- تحقق من أن المصادقة تعمل (راجع response من `/broadcasting/auth`)

---

**بالتوفيق! 🚀**

