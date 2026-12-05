# رسالة لمبرمج Flutter - ميزة صور البوليصة للرحلات

## 📋 الميزة الجديدة

تم إضافة ميزة تصوير البوليصة للرحلات. البوليصة **إلزامية** ولا يمكن إتمام الرحلة بدونها.

### أنواع الصور:
- **policy_before** (إلزامي): صورة البوليصة قبل التحميل
- **policy_after** (إلزامي): صورة البوليصة بعد التوقيع
- **additional_1** إلى **additional_6** (اختياري): صور إضافية

---

## 🔌 APIs المتاحة

### 1. رفع صورة
```
POST /api/v1/trips/{trip_id}/photos
Content-Type: multipart/form-data

Form Data:
- photo: File (required)
- photo_type: string (required) - 'policy_before' | 'policy_after' | 'additional_1' | ... | 'additional_6'
- description: string (optional)
```

**Response:**
```json
{
  "success": true,
  "message": "Photo uploaded successfully",
  "data": {
    "id": 1,
    "trip_id": 123,
    "photo_type": "policy_before",
    "photo_url": "storage/trips/123/uuid_policy_before.jpg",
    "uploaded_at": "2026-02-10T16:30:00Z"
  }
}
```

### 2. عرض جميع الصور
```
GET /api/v1/trips/{trip_id}/photos
```

**Response:**
```json
{
  "success": true,
  "message": "Photos retrieved successfully",
  "data": [
    {
      "id": 1,
      "photo_type": "policy_before",
      "photo_url": "storage/trips/123/uuid_policy_before.jpg",
      "description": "صورة البوليصة قبل التحميل",
      "uploaded_at": "2026-02-10T16:30:00Z"
    }
  ]
}
```

### 3. حذف صورة
```
DELETE /api/v1/trips/{trip_id}/photos/{photo_id}
```

**ملاحظة:** لا يمكن حذف الصور الإلزامية (policy_before, policy_after)

---

## 💻 أمثلة على الكود Flutter/Dart

### 1. Models

```dart
// trip_photo.dart
class TripPhoto {
  final int id;
  final int tripId;
  final String photoType;
  final String photoUrl;
  final String? description;
  final DateTime uploadedAt;

  TripPhoto({
    required this.id,
    required this.tripId,
    required this.photoType,
    required this.photoUrl,
    this.description,
    required this.uploadedAt,
  });

  factory TripPhoto.fromJson(Map<String, dynamic> json) {
    return TripPhoto(
      id: json['id'],
      tripId: json['trip_id'],
      photoType: json['photo_type'],
      photoUrl: json['photo_url'],
      description: json['description'],
      uploadedAt: DateTime.parse(json['uploaded_at']),
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'trip_id': tripId,
      'photo_type': photoType,
      'photo_url': photoUrl,
      'description': description,
      'uploaded_at': uploadedAt.toIso8601String(),
    };
  }
}

// Photo Types Enum
enum PhotoType {
  policyBefore('policy_before'),
  policyAfter('policy_after'),
  additional1('additional_1'),
  additional2('additional_2'),
  additional3('additional_3'),
  additional4('additional_4'),
  additional5('additional_5'),
  additional6('additional_6');

  final String value;
  const PhotoType(this.value);

  static List<String> get mandatoryTypes => [
    policyBefore.value,
    policyAfter.value,
  ];

  bool get isMandatory => mandatoryTypes.contains(value);
}
```

### 2. API Service

```dart
// trip_photo_service.dart
import 'dart:io';
import 'package:http/http.dart' as http;
import 'package:path/path.dart' as path;
import 'dart:convert';
import 'trip_photo.dart';

class TripPhotoService {
  final String baseUrl;
  final String? authToken;

  TripPhotoService({
    required this.baseUrl,
    this.authToken,
  });

  // Upload Photo
  Future<TripPhoto> uploadPhoto({
    required int tripId,
    required File photoFile,
    required PhotoType photoType,
    String? description,
  }) async {
    final uri = Uri.parse('$baseUrl/api/v1/trips/$tripId/photos');
    
    var request = http.MultipartRequest('POST', uri);
    
    // Add headers
    if (authToken != null) {
      request.headers['Authorization'] = 'Bearer $authToken';
    }

    // Add photo file
    request.files.add(
      await http.MultipartFile.fromPath(
        'photo',
        photoFile.path,
        filename: path.basename(photoFile.path),
      ),
    );

    // Add photo type
    request.fields['photo_type'] = photoType.value;
    
    // Add description if provided
    if (description != null && description.isNotEmpty) {
      request.fields['description'] = description;
    }

    try {
      final streamedResponse = await request.send();
      final response = await http.Response.fromStream(streamedResponse);

      if (response.statusCode == 201) {
        final jsonData = json.decode(response.body);
        return TripPhoto.fromJson(jsonData['data']);
      } else {
        final errorData = json.decode(response.body);
        throw Exception(errorData['message'] ?? 'Failed to upload photo');
      }
    } catch (e) {
      throw Exception('Error uploading photo: $e');
    }
  }

  // Get All Photos
  Future<List<TripPhoto>> getTripPhotos(int tripId) async {
    final uri = Uri.parse('$baseUrl/api/v1/trips/$tripId/photos');
    
    final response = await http.get(
      uri,
      headers: {
        'Authorization': 'Bearer $authToken',
        'Content-Type': 'application/json',
      },
    );

    if (response.statusCode == 200) {
      final jsonData = json.decode(response.body);
      final List<dynamic> photosList = jsonData['data'];
      return photosList.map((json) => TripPhoto.fromJson(json)).toList();
    } else {
      throw Exception('Failed to load photos');
    }
  }

  // Delete Photo
  Future<void> deletePhoto({
    required int tripId,
    required int photoId,
  }) async {
    final uri = Uri.parse('$baseUrl/api/v1/trips/$tripId/photos/$photoId');
    
    final response = await http.delete(
      uri,
      headers: {
        'Authorization': 'Bearer $authToken',
        'Content-Type': 'application/json',
      },
    );

    if (response.statusCode != 200) {
      final errorData = json.decode(response.body);
      throw Exception(errorData['message'] ?? 'Failed to delete photo');
    }
  }

  // Check if mandatory photos exist
  Future<bool> hasMandatoryPhotos(int tripId) async {
    final photos = await getTripPhotos(tripId);
    final mandatoryTypes = PhotoType.mandatoryTypes;
    
    final uploadedTypes = photos.map((p) => p.photoType).toList();
    
    return mandatoryTypes.every((type) => uploadedTypes.contains(type));
  }
}
```

### 3. UI Widget Example

```dart
// trip_photos_widget.dart
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'trip_photo.dart';
import 'trip_photo_service.dart';

class TripPhotosWidget extends StatefulWidget {
  final int tripId;
  final TripPhotoService photoService;

  const TripPhotosWidget({
    Key? key,
    required this.tripId,
    required this.photoService,
  }) : super(key: key);

  @override
  State<TripPhotosWidget> createState() => _TripPhotosWidgetState();
}

class _TripPhotosWidgetState extends State<TripPhotosWidget> {
  List<TripPhoto> photos = [];
  bool isLoading = false;
  bool isUploading = false;

  @override
  void initState() {
    super.initState();
    loadPhotos();
  }

  Future<void> loadPhotos() async {
    setState(() => isLoading = true);
    try {
      final tripPhotos = await widget.photoService.getTripPhotos(widget.tripId);
      setState(() => photos = tripPhotos);
    } catch (e) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('فشل تحميل الصور: $e')),
      );
    } finally {
      setState(() => isLoading = false);
    }
  }

  Future<void> pickAndUploadPhoto(PhotoType photoType) async {
    final ImagePicker picker = ImagePicker();
    final XFile? image = await picker.pickImage(
      source: ImageSource.camera, // or ImageSource.gallery
      maxWidth: 1920,
      maxHeight: 1080,
      imageQuality: 85,
    );

    if (image == null) return;

    setState(() => isUploading = true);
    try {
      await widget.photoService.uploadPhoto(
        tripId: widget.tripId,
        photoFile: File(image.path),
        photoType: photoType,
      );
      
      await loadPhotos();
      
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('تم رفع الصورة بنجاح')),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('فشل رفع الصورة: $e')),
        );
      }
    } finally {
      setState(() => isUploading = false);
    }
  }

  Future<void> deletePhoto(int photoId) async {
    try {
      await widget.photoService.deletePhoto(
        tripId: widget.tripId,
        photoId: photoId,
      );
      await loadPhotos();
      
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('تم حذف الصورة')),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('فشل حذف الصورة: $e')),
        );
      }
    }
  }

  TripPhoto? getPhotoByType(String photoType) {
    try {
      return photos.firstWhere((p) => p.photoType == photoType);
    } catch (e) {
      return null;
    }
  }

  @override
  Widget build(BuildContext context) {
    if (isLoading) {
      return const Center(child: CircularProgressIndicator());
    }

    final policyBefore = getPhotoByType(PhotoType.policyBefore.value);
    final policyAfter = getPhotoByType(PhotoType.policyAfter.value);

    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'صور البوليصة',
            style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 20),

          // Policy Before - Mandatory
          _buildPhotoSection(
            title: 'صورة البوليصة قبل التحميل (إلزامي)',
            photo: policyBefore,
            photoType: PhotoType.policyBefore,
            isMandatory: true,
          ),

          const SizedBox(height: 20),

          // Policy After - Mandatory
          _buildPhotoSection(
            title: 'صورة البوليصة بعد التوقيع (إلزامي)',
            photo: policyAfter,
            photoType: PhotoType.policyAfter,
            isMandatory: true,
          ),

          const SizedBox(height: 20),

          // Additional Photos - Optional
          const Text(
            'صور إضافية (اختياري)',
            style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 10),

          ...List.generate(6, (index) {
            final photoType = PhotoType.values.firstWhere(
              (e) => e.value == 'additional_${index + 1}',
            );
            final photo = getPhotoByType(photoType.value);

            return Padding(
              padding: const EdgeInsets.only(bottom: 16),
              child: _buildPhotoSection(
                title: 'صورة إضافية ${index + 1}',
                photo: photo,
                photoType: photoType,
                isMandatory: false,
              ),
            );
          }),
        ],
      ),
    );
  }

  Widget _buildPhotoSection({
    required String title,
    TripPhoto? photo,
    required PhotoType photoType,
    required bool isMandatory,
  }) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Text(
                  title,
                  style: const TextStyle(fontWeight: FontWeight.bold),
                ),
                if (isMandatory)
                  const Text(
                    ' *',
                    style: TextStyle(color: Colors.red),
                  ),
              ],
            ),
            const SizedBox(height: 12),
            if (photo != null)
              Column(
                children: [
                  ClipRRect(
                    borderRadius: BorderRadius.circular(8),
                    child: Image.network(
                      photo.photoUrl,
                      width: double.infinity,
                      height: 200,
                      fit: BoxFit.cover,
                      errorBuilder: (context, error, stackTrace) {
                        return Container(
                          width: double.infinity,
                          height: 200,
                          color: Colors.grey[300],
                          child: const Icon(Icons.error),
                        );
                      },
                    ),
                  ),
                  const SizedBox(height: 8),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Row(
                        children: [
                          Icon(Icons.check_circle, color: Colors.green),
                          SizedBox(width: 4),
                          Text('تم رفع الصورة'),
                        ],
                      ),
                      if (!isMandatory)
                        IconButton(
                          icon: const Icon(Icons.delete, color: Colors.red),
                          onPressed: isUploading
                              ? null
                              : () => deletePhoto(photo.id),
                        ),
                    ],
                  ),
                ],
              )
            else
              ElevatedButton.icon(
                onPressed: isUploading
                    ? null
                    : () => pickAndUploadPhoto(photoType),
                icon: const Icon(Icons.camera_alt),
                label: const Text('رفع صورة'),
                style: ElevatedButton.styleFrom(
                  backgroundColor: isMandatory ? Colors.orange : Colors.blue,
                  minimumSize: const Size(double.infinity, 48),
                ),
              ),
            if (isUploading)
              const Padding(
                padding: EdgeInsets.only(top: 8),
                child: LinearProgressIndicator(),
              ),
          ],
        ),
      ),
    );
  }
}
```

### 4. Complete Trip with Validation

```dart
// trip_completion_widget.dart
Future<void> completeTrip(int tripId) async {
  // First, check if mandatory photos exist
  final hasMandatoryPhotos = await photoService.hasMandatoryPhotos(tripId);
  
  if (!hasMandatoryPhotos) {
    if (mounted) {
      showDialog(
        context: context,
        builder: (context) => AlertDialog(
          title: const Text('تنبيه'),
          content: const Text(
            'يجب رفع صور البوليصة الإلزامية (قبل التحميل وبعد التوقيع) قبل إتمام الرحلة',
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('حسناً'),
            ),
          ],
        ),
      );
    }
    return;
  }

  // Proceed with trip completion
  try {
    final response = await http.post(
      Uri.parse('$baseUrl/api/v1/trips/$tripId/complete'),
      headers: {
        'Authorization': 'Bearer $authToken',
        'Content-Type': 'application/json',
      },
    );

    if (response.statusCode == 200) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('تم إتمام الرحلة بنجاح')),
        );
        Navigator.pop(context, true); // Return success
      }
    } else {
      final errorData = json.decode(response.body);
      final errorMessage = errorData['message'] ?? 'فشل إتمام الرحلة';
      
      if (errorMessage.contains('mandatory_policy_photos')) {
        if (mounted) {
          showDialog(
            context: context,
            builder: (context) => AlertDialog(
              title: const Text('خطأ'),
              content: const Text(
                'يجب رفع صور البوليصة الإلزامية قبل إتمام الرحلة',
              ),
              actions: [
                TextButton(
                  onPressed: () => Navigator.pop(context),
                  child: const Text('حسناً'),
                ),
              ],
            ),
          );
        }
      } else {
        throw Exception(errorMessage);
      }
    }
  } catch (e) {
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('خطأ: $e')),
      );
    }
  }
}
```

---

## 📦 Dependencies المطلوبة

أضف هذه الـ packages في `pubspec.yaml`:

```yaml
dependencies:
  http: ^1.1.0
  image_picker: ^1.0.4
  path: ^1.8.3
```

ثم قم بتشغيل:
```bash
flutter pub get
```

---

## ⚠️ ملاحظات مهمة

### 1. الصلاحيات:
- **السواق المقبول فقط** يمكنه رفع/حذف الصور
- تأكد من إرسال `Authorization` header مع كل request

### 2. حجم الصور:
- الحد الأقصى: **10MB**
- استخدم `imageQuality` في `ImagePicker` للتحكم في الحجم

### 3. عرض الصور:
- استخدم `Image.network()` لعرض الصور من URL
- أضف `errorBuilder` للتعامل مع الأخطاء

### 4. التحقق قبل الإتمام:
- **يجب** التحقق من وجود الصور الإلزامية قبل السماح بإتمام الرحلة
- يمكن استخدام `hasMandatoryPhotos()` method

### 5. UI/UX:
- اعرض حالة واضحة للصور الإلزامية (مرفوعة/غير مرفوعة)
- عطّل زر "إتمام الرحلة" إذا لم تكن الصور الإلزامية مرفوعة
- استخدم `CircularProgressIndicator` أثناء التحميل

---

## 🎨 UI Recommendations

1. **صفحة رفع الصور:**
   - قسم منفصل للصور الإلزامية (أعلى الصفحة)
   - قسم للصور الاختيارية (أسفل الصفحة)
   - ألوان مختلفة للصور الإلزامية (مثلاً برتقالي)

2. **معاينة الصور:**
   - عرض الصور المرفوعة في Grid أو List
   - إمكانية التكبير (Zoom)
   - زر حذف للصور الاختيارية فقط

3. **حالة التحميل:**
   - Loading indicator أثناء رفع الصور
   - تعطيل الأزرار أثناء الرفع

4. **رسائل الخطأ:**
   - رسائل واضحة بالعربية
   - توضيح سبب الفشل

---

## 📞 للاستفسارات
إذا كان لديك أي استفسار، لا تتردد في التواصل!
