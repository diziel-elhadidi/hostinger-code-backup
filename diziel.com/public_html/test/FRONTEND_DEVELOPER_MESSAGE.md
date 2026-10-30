# رسالة لمبرمج Frontend - ميزة صور البوليصة للرحلات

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
    },
    {
      "id": 2,
      "photo_type": "policy_after",
      "photo_url": "storage/trips/123/uuid_policy_after.jpg",
      "description": "صورة البوليصة بعد التوقيع",
      "uploaded_at": "2026-02-10T17:45:00Z"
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

## 💻 أمثلة على الكود

### React/TypeScript Example:

```typescript
// Types
interface TripPhoto {
  id: number;
  photo_type: string;
  photo_url: string;
  description?: string;
  uploaded_at: string;
}

interface UploadPhotoResponse {
  success: boolean;
  message: string;
  data: TripPhoto;
}

// Upload Photo Function
async function uploadTripPhoto(
  tripId: number,
  photo: File,
  photoType: 'policy_before' | 'policy_after' | 'additional_1' | 'additional_2' | 'additional_3' | 'additional_4' | 'additional_5' | 'additional_6',
  description?: string
): Promise<UploadPhotoResponse> {
  const formData = new FormData();
  formData.append('photo', photo);
  formData.append('photo_type', photoType);
  if (description) {
    formData.append('description', description);
  }

  const response = await fetch(`/api/v1/trips/${tripId}/photos`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${getAuthToken()}`,
      // Don't set Content-Type header, browser will set it automatically with boundary
    },
    body: formData,
  });

  if (!response.ok) {
    throw new Error('Failed to upload photo');
  }

  return response.json();
}

// Get All Photos Function
async function getTripPhotos(tripId: number): Promise<TripPhoto[]> {
  const response = await fetch(`/api/v1/trips/${tripId}/photos`, {
    headers: {
      'Authorization': `Bearer ${getAuthToken()}`,
    },
  });

  if (!response.ok) {
    throw new Error('Failed to fetch photos');
  }

  const result = await response.json();
  return result.data;
}

// Delete Photo Function
async function deleteTripPhoto(tripId: number, photoId: number): Promise<void> {
  const response = await fetch(`/api/v1/trips/${tripId}/photos/${photoId}`, {
    method: 'DELETE',
    headers: {
      'Authorization': `Bearer ${getAuthToken()}`,
    },
  });

  if (!response.ok) {
    throw new Error('Failed to delete photo');
  }
}

// React Component Example
function TripPhotosUpload({ tripId }: { tripId: number }) {
  const [photos, setPhotos] = useState<TripPhoto[]>([]);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    loadPhotos();
  }, [tripId]);

  const loadPhotos = async () => {
    try {
      const tripPhotos = await getTripPhotos(tripId);
      setPhotos(tripPhotos);
    } catch (error) {
      console.error('Error loading photos:', error);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, photoType: string) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    try {
      await uploadTripPhoto(tripId, file, photoType as any);
      await loadPhotos(); // Reload photos
      alert('تم رفع الصورة بنجاح');
    } catch (error) {
      console.error('Error uploading photo:', error);
      alert('فشل رفع الصورة');
    } finally {
      setUploading(false);
    }
  };

  const hasPolicyBefore = photos.some(p => p.photo_type === 'policy_before');
  const hasPolicyAfter = photos.some(p => p.photo_type === 'policy_after');

  return (
    <div className="trip-photos">
      <h3>صور البوليصة</h3>
      
      {/* Policy Before - Mandatory */}
      <div className="photo-section">
        <label>صورة البوليصة قبل التحميل (إلزامي)</label>
        {hasPolicyBefore ? (
          <div>
            <img src={photos.find(p => p.photo_type === 'policy_before')?.photo_url} alt="Policy Before" />
            <p>✅ تم رفع الصورة</p>
          </div>
        ) : (
          <input
            type="file"
            accept="image/*"
            onChange={(e) => handleFileUpload(e, 'policy_before')}
            disabled={uploading}
          />
        )}
      </div>

      {/* Policy After - Mandatory */}
      <div className="photo-section">
        <label>صورة البوليصة بعد التوقيع (إلزامي)</label>
        {hasPolicyAfter ? (
          <div>
            <img src={photos.find(p => p.photo_type === 'policy_after')?.photo_url} alt="Policy After" />
            <p>✅ تم رفع الصورة</p>
          </div>
        ) : (
          <input
            type="file"
            accept="image/*"
            onChange={(e) => handleFileUpload(e, 'policy_after')}
            disabled={uploading}
          />
        )}
      </div>

      {/* Additional Photos - Optional */}
      {[1, 2, 3, 4, 5, 6].map(num => {
        const photo = photos.find(p => p.photo_type === `additional_${num}`);
        return (
          <div key={num} className="photo-section">
            <label>صورة إضافية {num} (اختياري)</label>
            {photo ? (
              <div>
                <img src={photo.photo_url} alt={`Additional ${num}`} />
                <button onClick={() => deleteTripPhoto(tripId, photo.id)}>حذف</button>
              </div>
            ) : (
              <input
                type="file"
                accept="image/*"
                onChange={(e) => handleFileUpload(e, `additional_${num}`)}
                disabled={uploading}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
```

### Vue.js Example:

```vue
<template>
  <div class="trip-photos">
    <h3>صور البوليصة</h3>
    
    <!-- Policy Before -->
    <div class="photo-section">
      <label>صورة البوليصة قبل التحميل (إلزامي)</label>
      <div v-if="hasPolicyBefore">
        <img :src="policyBeforePhoto?.photo_url" alt="Policy Before" />
        <p>✅ تم رفع الصورة</p>
      </div>
      <input
        v-else
        type="file"
        accept="image/*"
        @change="handleUpload($event, 'policy_before')"
        :disabled="uploading"
      />
    </div>

    <!-- Policy After -->
    <div class="photo-section">
      <label>صورة البوليصة بعد التوقيع (إلزامي)</label>
      <div v-if="hasPolicyAfter">
        <img :src="policyAfterPhoto?.photo_url" alt="Policy After" />
        <p>✅ تم رفع الصورة</p>
      </div>
      <input
        v-else
        type="file"
        accept="image/*"
        @change="handleUpload($event, 'policy_after')"
        :disabled="uploading"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';

const props = defineProps<{
  tripId: number;
}>();

const photos = ref([]);
const uploading = ref(false);

const hasPolicyBefore = computed(() => 
  photos.value.some((p: any) => p.photo_type === 'policy_before')
);

const hasPolicyAfter = computed(() => 
  photos.value.some((p: any) => p.photo_type === 'policy_after')
);

const policyBeforePhoto = computed(() => 
  photos.value.find((p: any) => p.photo_type === 'policy_before')
);

const policyAfterPhoto = computed(() => 
  photos.value.find((p: any) => p.photo_type === 'policy_after')
);

async function loadPhotos() {
  try {
    const response = await fetch(`/api/v1/trips/${props.tripId}/photos`, {
      headers: {
        'Authorization': `Bearer ${getAuthToken()}`,
      },
    });
    const result = await response.json();
    photos.value = result.data;
  } catch (error) {
    console.error('Error loading photos:', error);
  }
}

async function handleUpload(event: Event, photoType: string) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;

  uploading.value = true;
  const formData = new FormData();
  formData.append('photo', file);
  formData.append('photo_type', photoType);

  try {
    const response = await fetch(`/api/v1/trips/${props.tripId}/photos`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${getAuthToken()}`,
      },
      body: formData,
    });

    if (!response.ok) throw new Error('Upload failed');
    
    await loadPhotos();
    alert('تم رفع الصورة بنجاح');
  } catch (error) {
    console.error('Error uploading photo:', error);
    alert('فشل رفع الصورة');
  } finally {
    uploading.value = false;
  }
}

onMounted(() => {
  loadPhotos();
});
</script>
```

---

## ⚠️ ملاحظات مهمة

### 1. التحقق من الصور قبل إتمام الرحلة:
عند محاولة إتمام الرحلة، يجب التحقق من وجود الصور الإلزامية:

```typescript
async function completeTrip(tripId: number) {
  // First, check if mandatory photos exist
  const photos = await getTripPhotos(tripId);
  const hasPolicyBefore = photos.some(p => p.photo_type === 'policy_before');
  const hasPolicyAfter = photos.some(p => p.photo_type === 'policy_after');

  if (!hasPolicyBefore || !hasPolicyAfter) {
    alert('يجب رفع صور البوليصة الإلزامية قبل إتمام الرحلة');
    return;
  }

  // Then proceed with trip completion
  try {
    const response = await fetch(`/api/v1/trips/${tripId}/complete`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${getAuthToken()}`,
      },
    });

    if (!response.ok) {
      const error = await response.json();
      if (error.message?.includes('mandatory_policy_photos')) {
        alert('يجب رفع صور البوليصة الإلزامية قبل إتمام الرحلة');
      }
      throw new Error('Failed to complete trip');
    }

    alert('تم إتمام الرحلة بنجاح');
  } catch (error) {
    console.error('Error completing trip:', error);
  }
}
```

### 2. عرض الصور في Dashboard:
الصور تظهر تلقائياً في استجابة `GET /api/v1/trips/{trip_id}` في حقل `photos`:

```typescript
interface Trip {
  id: number;
  // ... other fields
  photos?: TripPhoto[];
}

// When fetching trip details
const trip = await fetchTripDetails(tripId);
// trip.photos contains all photos if loaded
```

### 3. الصلاحيات:
- **السواق المقبول فقط** يمكنه رفع/حذف الصور
- **العميل والسواق وAdmin** يمكنهم رؤية الصور

### 4. حجم الصور:
- الحد الأقصى: **10MB**
- الصيغ المدعومة: **JPEG, JPG, PNG**

### 5. عرض الصور:
- الصور تُرجع كـ URLs نسبية أو كاملة حسب التخزين
- استخدم `photo_url` مباشرة في `<img src={photo.photo_url} />`

---

## 🎨 UI/UX Recommendations

1. **عرض حالة الصور الإلزامية:**
   - ✅ إذا كانت مرفوعة: عرض الصورة مع علامة صح
   - ❌ إذا لم تكن مرفوعة: زر رفع مع تنبيه أنها إلزامية

2. **منع إتمام الرحلة:**
   - تعطيل زر "إتمام الرحلة" إذا لم تكن الصور الإلزامية مرفوعة
   - عرض رسالة توضيحية

3. **معاينة الصور:**
   - عرض معاينة للصور المرفوعة
   - إمكانية حذف الصور الاختيارية فقط

4. **Loading States:**
   - عرض حالة التحميل أثناء رفع الصور
   - تعطيل الأزرار أثناء الرفع

---

## 📞 للاستفسارات
إذا كان لديك أي استفسار، لا تتردد في التواصل!
