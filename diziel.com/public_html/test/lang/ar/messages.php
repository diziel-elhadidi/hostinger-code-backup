<?php

return [
    /*
    |--------------------------------------------------------------------------
    | رسائل عامة
    | General Messages
    |--------------------------------------------------------------------------
    */

    'success' => 'نجاح',
    'error' => 'خطأ',
    'created_successfully' => 'تم الإنشاء بنجاح',
    'updated_successfully' => 'تم التحديث بنجاح',
    'deleted_successfully' => 'تم الحذف بنجاح',
    'retrieved_successfully' => 'تم الاسترجاع بنجاح',
    'not_found' => 'غير موجود',
    'route_not_found' => 'لم يتم العثور على المسار المطلوب.',
    'unauthorized' => 'غير مصرح',
    'forbidden' => 'ممنوع',
    'validation_failed' => 'فشل التحقق',

    /*
    |--------------------------------------------------------------------------
    | رسائل المصادقة
    | Authentication Messages
    |--------------------------------------------------------------------------
    */

    'registration_successful' => 'تم التسجيل بنجاح',
    'login_successful' => 'تم تسجيل الدخول بنجاح',
    'logout_successful' => 'تم تسجيل الخروج بنجاح',
    'driver_registration_successful' => 'تم تسجيل السائق بنجاح',
    'password_reset_link_sent' => 'تم إرسال رابط إعادة تعيين كلمة المرور',
    'password_reset_successful' => 'تم إعادة تعيين كلمة المرور بنجاح',
    'credentials_incorrect' => 'بيانات الاعتماد المقدمة غير صحيحة.',
    'not_driver_account' => 'هذا الحساب ليس حساب سائق.',
    'driver_not_found' => 'لا يمكننا العثور على حساب سائق بهذا البريد الإلكتروني.',

    /*
    |--------------------------------------------------------------------------
    | رسائل إدارة المستخدمين
    | User Management Messages
    |--------------------------------------------------------------------------
    */

    'users_retrieved_successfully' => 'تم استرجاع المستخدمين بنجاح',
    'user_created_successfully' => 'تم إنشاء المستخدم بنجاح',
    'user_retrieved_successfully' => 'تم استرجاع المستخدم بنجاح',
    'user_updated_successfully' => 'تم تحديث المستخدم بنجاح',
    'user_roles_updated_successfully' => 'تم تحديث أدوار المستخدم بنجاح',
    'cannot_delete_super_admin' => 'لا يمكن حذف مستخدم المدير العام.',
    'cannot_delete_super_admin_role' => 'لا يمكن حذف دور المدير العام.',
    'cannot_remove_super_admin_role' => 'لا يمكن إزالة دور المدير العام من مستخدم المدير العام.',
    'cannot_assign_inactive_roles' => 'لا يمكن تعيين أدوار غير نشطة: :roles',

    /*
    |--------------------------------------------------------------------------
    | رسائل إدارة السائقين
    | Driver Management Messages
    |--------------------------------------------------------------------------
    */

    'drivers_retrieved_successfully' => 'تم استرجاع السائقين بنجاح',
    'driver_created_successfully' => 'تم إنشاء السائق بنجاح',
    'driver_retrieved_successfully' => 'تم استرجاع السائق بنجاح',
    'driver_updated_successfully' => 'تم تحديث السائق بنجاح',
    'driver_verification_requires_all_documents_verified' => 'لا يمكن التحقق من السائق. يجب التحقق من جميع المستندات أولاً. المستندات غير الم verified: :documents.',
    'user_not_driver' => 'المستخدم ليس سائقاً.',
    'driver_resource_user_required' => 'يتطلب مورد السائق تحميل علاقة المستخدم.',

    /*
    |--------------------------------------------------------------------------
    | رسائل مستندات السائقين
    | Driver Document Messages
    |--------------------------------------------------------------------------
    */

    'documents_retrieved_successfully' => 'تم استرجاع المستندات بنجاح',
    'document_uploaded_successfully' => 'تم رفع المستند بنجاح',
    'document_retrieved_successfully' => 'تم استرجاع المستند بنجاح',
    'document_updated_successfully' => 'تم تحديث المستند بنجاح',
    'document_deleted_successfully' => 'تم حذف المستند بنجاح',
    'document_verification_updated_successfully' => 'تم تحديث التحقق من المستند بنجاح',
    'document_file_not_found' => 'ملف المستند غير موجود',
    'document_file_store_failed' => 'فشل في تخزين ملف المستند',

    /*
    |--------------------------------------------------------------------------
    | رسائل إدارة المركبات
    | Vehicle Management Messages
    |--------------------------------------------------------------------------
    */

    'vehicles_retrieved_successfully' => 'تم استرجاع المركبات بنجاح',
    'head_vehicles_retrieved_successfully' => 'تم استرجاع المركبات الرأسية بنجاح',
    'trailer_vehicles_retrieved_successfully' => 'تم استرجاع المركبات الذيلية بنجاح',
    'vehicle_created_successfully' => 'تم إنشاء المركبة بنجاح',
    'vehicle_retrieved_successfully' => 'تم استرجاع المركبة بنجاح',
    'vehicle_updated_successfully' => 'تم تحديث المركبة بنجاح',
    'vehicle_deleted_successfully' => 'تم حذف المركبة بنجاح',
    'vehicle_verified_successfully' => 'تم التحقق من المركبة بنجاح',
    'vehicle_rejected_successfully' => 'تم رفض المركبة بنجاح',
    'photo_upload_failed' => 'فشل رفع صورة المركبة',
    'vehicle_set_primary_successfully' => 'تم تعيين المركبة كمركبة أساسية بنجاح',
    'vehicles_created_successfully' => 'تم إنشاء المركبات بنجاح',
    'composite_vehicle_updated_successfully' => 'تم تحديث المركبة المركبة بنجاح',
    'composite_vehicle_deleted_successfully' => 'تم حذف المركبة المركبة بنجاح',
    'vehicle_not_head' => 'المركبة المحددة ليست مركبة رأس',
    'head_has_no_trailer' => 'مركبة الرأس لا تحتوي على مقطورة مرتبطة',

    /*
    |--------------------------------------------------------------------------
    | رسائل إدارة الرحلات
    | Trip Management Messages
    |--------------------------------------------------------------------------
    */

    'trips_retrieved_successfully' => 'تم استرجاع الرحلات بنجاح',
    'trip_created_successfully' => 'تم إنشاء الرحلة بنجاح',
    'trip_retrieved_successfully' => 'تم استرجاع الرحلة بنجاح',
    'trip_updated_successfully' => 'تم تحديث الرحلة بنجاح',
    'trip_deleted_successfully' => 'تم حذف الرحلة بنجاح',
    'trip_started_successfully' => 'تم بدء الرحلة بنجاح',
    'trip_moved_to_loading_successfully' => 'تم نقل الرحلة إلى حالة التحميل بنجاح',
    'trip_moved_to_aging_successfully' => 'تم نقل الرحلة إلى حالة الشيخوخة بنجاح',
    'trip_completed_successfully' => 'تم إكمال الرحلة بنجاح',
    'segment_started_successfully' => 'تم بدء الجزء بنجاح',
    'segment_moved_to_loading_successfully' => 'تم نقل الجزء إلى حالة التحميل بنجاح',
    'segment_moved_to_aging_successfully' => 'تم نقل الجزء إلى حالة الشيخوخة بنجاح',
    'segment_completed_successfully' => 'تم إكمال الجزء بنجاح',
    'trip_cancelled_successfully' => 'تم إلغاء الرحلة بنجاح',
    'trip_cannot_be_started' => 'لا يمكن بدء الرحلة. يجب أن تكون في حالة مقبولة. للدفع عبر الإنترنت، يجب أن يكون الدفع قد اكتمل. للدفع النقدي، يمكن أن يكون الدفع معلقاً (سيتم إكماله عند إكمال الرحلة).',
    'trip_cannot_be_completed' => 'لا يمكن إكمال الرحلة. يجب أن تكون في حالة بدأت.',
    'trip_cannot_be_cancelled' => 'لا يمكن إلغاء الرحلة في حالتها الحالية.',
    'only_pending_trips_cancelled' => 'يمكن إلغاء الرحلات المعلقة فقط',
    'only_owner_cancel_trip' => 'يمكنك إلغاء رحلاتك فقط',
    'not_authorized_start_trip' => 'أنت غير مخول لبدء هذه الرحلة',
    'only_driver_complete_trip' => 'يمكن للسائق المقبول فقط إكمال الرحلة',
    'driver_debt_limit_exceeded' => 'لا يمكن قبول رحلة جديدة. لقد تجاوزت الحد الأقصى المسموح به للديون. يرجى سداد ديونك أولاً.',

    /*
    |--------------------------------------------------------------------------
    | رسائل عروض الرحلات
    | Trip Offer Messages
    |--------------------------------------------------------------------------
    */

    'offer_created_successfully' => 'تم إنشاء العرض بنجاح',
    'offer_updated_successfully' => 'تم تحديث العرض بنجاح',
    'offer_withdrawn_successfully' => 'تم سحب العرض بنجاح',
    'offer_retrieved_successfully' => 'تم استرجاع العرض بنجاح',
    'offers_retrieved_successfully' => 'تم استرجاع العروض بنجاح',
    'offer_not_belong_trip' => 'العرض لا ينتمي لهذه الرحلة',
    'already_pending_offer' => 'لديك بالفعل عرض معلق لهذه الرحلة',
    'unable_to_withdraw_offer' => 'غير قادر على سحب العرض',
    'offer_accepted_successfully' => 'تم قبول العرض بنجاح',
    'offer_approved_base_price' => 'تم قبول العرض بالسعر الأساسي للمستخدم',
    'unable_to_accept_offer' => 'تعذر قبول العرض. قد لا تكون الرحلة معلقة أو قد يكون العرض غير صالح.',
    'not_authorized_view_offers' => 'أنت غير مخول لعرض العروض لهذه الرحلة',
    'only_update_own_offers' => 'يمكنك تحديث عروضك فقط',
    'only_pending_offers_updated' => 'يمكن تحديث العروض المعلقة فقط',
    'only_withdraw_own_offers' => 'يمكنك سحب عروضك فقط',
    'only_pending_offers_withdrawn' => 'يمكن سحب العروض المعلقة فقط',
    'unable_to_withdraw_offer' => 'تعذر سحب العرض',

    /*
    |--------------------------------------------------------------------------
    | رسائل إدارة أنواع المركبات
    | Vehicle Type Management Messages
    |--------------------------------------------------------------------------
    */

    'vehicle_type_created_successfully' => 'تم إنشاء نوع المركبة بنجاح',
    'vehicle_type_updated_successfully' => 'تم تحديث نوع المركبة بنجاح',
    'vehicle_type_deleted_successfully' => 'تم حذف نوع المركبة بنجاح',
    'vehicle_type_not_found' => 'نوع المركبة غير موجود',
    'vehicle_types_retrieved_successfully' => 'تم استرجاع أنواع المركبات بنجاح',
    'active_vehicle_types_retrieved_successfully' => 'تم استرجاع أنواع المركبات النشطة بنجاح',
    'weight_units_retrieved_successfully' => 'تم استرجاع وحدات الوزن بنجاح',
    'active_weight_units_retrieved_successfully' => 'تم استرجاع وحدات الوزن النشطة بنجاح',

    /*
    |--------------------------------------------------------------------------
    | رسائل إدارة الكوبونات
    | Coupon Management Messages
    |--------------------------------------------------------------------------
    */

    'coupons_retrieved_successfully' => 'تم استرجاع الكوبونات بنجاح',

    /*
    |--------------------------------------------------------------------------
    | رسائل إدارة الإعلانات
    | Ad Management Messages
    |--------------------------------------------------------------------------
    */

    'ads_retrieved_successfully' => 'تم استرجاع الإعلانات بنجاح',
    'ad_created_successfully' => 'تم إنشاء الإعلان بنجاح',
    'ad_updated_successfully' => 'تم تحديث الإعلان بنجاح',
    'ad_deleted_successfully' => 'تم حذف الإعلان بنجاح',
    'ad_retrieved_successfully' => 'تم استرجاع الإعلان بنجاح',
    'ad_image_upload_failed' => 'فشل تحميل صورة الإعلان',
    'ad_not_found' => 'الإعلان غير موجود',

    /*
    |--------------------------------------------------------------------------
    | رسائل المتجر (المنتجات والطلبات)
    | Store (Products & Orders) Messages
    |--------------------------------------------------------------------------
    */

    'product_not_found' => 'المنتج غير موجود',
    'product_image_upload_failed' => 'فشل رفع صورة المنتج',
    'product_out_of_stock' => 'المنتج :name غير متوفر',
    'products_retrieved_successfully' => 'تم استرجاع المنتجات بنجاح',
    'product_created_successfully' => 'تم إنشاء المنتج بنجاح',
    'product_updated_successfully' => 'تم تحديث المنتج بنجاح',
    'product_deleted_successfully' => 'تم حذف المنتج بنجاح',
    'product_retrieved_successfully' => 'تم استرجاع المنتج بنجاح',

    'order_not_found' => 'الطلب غير موجود',
    'order_items_required' => 'يجب إضافة منتج واحد على الأقل للطلب',
    'order_cannot_be_cancelled' => 'لا يمكن إلغاء الطلب في حالته الحالية',
    'orders_retrieved_successfully' => 'تم استرجاع الطلبات بنجاح',
    'order_created_successfully' => 'تم إنشاء الطلب بنجاح',
    'order_retrieved_successfully' => 'تم استرجاع الطلب بنجاح',
    'order_status_updated_successfully' => 'تم تحديث حالة الطلب بنجاح',
    'order_cancelled_successfully' => 'تم إلغاء الطلب بنجاح',

    /*
    |--------------------------------------------------------------------------
    | رسائل الدفع والمعاملات
    | Payment & Transaction Messages
    |--------------------------------------------------------------------------
    */

    'coupon_not_found' => 'الكوبون غير موجود',
    'coupon_expired' => 'انتهت صلاحية الكوبون',
    'coupon_not_active' => 'هذا الكوبون غير نشط',
    'coupon_expired_or_not_valid' => 'انتهت صلاحية الكوبون أو أنه غير صالح بعد',
    'coupon_usage_limit_reached' => 'تم الوصول إلى حد استخدام الكوبون',
    'coupon_user_limit_reached' => 'لقد وصلت إلى حد الاستخدام لهذا الكوبون',
    'coupon_minimum_amount_not_met' => 'مبلغ الرحلة لا يلبي الحد الأدنى لمتطلبات الطلب لهذا الكوبون',
    'coupon_minimum_amount_required' => 'الحد الأدنى لمبلغ الطلب :amount مطلوب لهذا الكوبون',
    'coupon_not_applicable' => 'الكوبون غير قابل للتطبيق على هذه الرحلة',
    'coupon_not_applicable_vehicle_type' => 'هذا الكوبون غير قابل للتطبيق على نوع المركبة المحدد',
    'coupon_usage_limit_exceeded' => 'تم تجاوز حد استخدام الكوبون',
    'transaction_not_found' => 'المعاملة غير موجودة',
    'wallet_not_found' => 'المحفظة غير موجودة',
    'insufficient_wallet_balance' => 'رصيد المحفظة غير كاف',
    'insufficient_balance_details' => 'الرصيد غير كاف. المتاح: :available، المطلوب: :required',
    'payment_processing_failed' => 'فشل معالجة الدفع',
    'unsupported_payment_gateway' => 'بوابة الدفع غير مدعومة: :gateway',
    'qicard_terminal_not_configured' => 'معرف محطة QiCard غير مُكوّن',
    'payment_amount_must_be_positive' => 'يجب أن يكون مبلغ الدفع أكبر من الصفر',
    'amount_required' => 'المبلغ مطلوب',
    'amount_must_be_numeric' => 'المبلغ يجب أن يكون رقماً',
    'amount_must_be_positive' => 'المبلغ يجب أن يكون أكبر من صفر',
    'payment_creation_failed' => 'فشل إنشاء الدفع: :error',
    'payment_gateway_error' => 'خطأ في بوابة الدفع: :error',
    'payment_gateway_connection_error' => 'خطأ في الاتصال ببوابة الدفع: :error',
    'payment_status_failed' => 'فشل الحصول على حالة الدفع: :error',
    'payment_status_error' => 'فشل الحصول على حالة الدفع: :error',
    'payment_cancel_failed' => 'فشل إلغاء الدفع: :error',
    'payment_cancel_error' => 'فشل إلغاء الدفع: :error',
    'payment_refund_failed' => 'فشل استرداد الدفع: :error',
    'payment_refund_error' => 'فشل استرداد الدفع: :error',
    'refund_not_allowed' => 'الاسترداد غير مسموح لهذه المعاملة',
    'only_completed_transactions_refundable' => 'يمكن استرداد المعاملات المكتملة فقط',
    'refund_amount_exceeds_original' => 'لا يمكن أن يتجاوز مبلغ الاسترداد مبلغ المعاملة الأصلي',
    'webhook_signature_decode_failed' => 'توقيع webhook غير صالح: فشل فك تشفير Base64',
    'webhook_signature_verification_failed' => 'فشل التحقق من توقيع webhook',
    'webhook_signature_verification_error' => 'خطأ في التحقق من توقيع webhook: :error',
    'unknown_error' => 'خطأ غير معروف',

    /*
    |--------------------------------------------------------------------------
    | رسائل استثناءات الرحلات
    | Trip Exception Messages
    |--------------------------------------------------------------------------
    */

    'trip_not_found' => 'الرحلة غير موجودة',
    'offer_not_found' => 'العرض غير موجود',
    'invalid_offer_state' => 'حالة العرض غير صالحة لهذه العملية',
    'invalid_trip_state' => 'حالة الرحلة غير صالحة لهذه العملية',
    'unauthorized_trip_action' => 'أنت غير مخول لتنفيذ هذا الإجراء على هذه الرحلة',

    /*
    |--------------------------------------------------------------------------
    | رسائل أخطاء قاعدة البيانات
    | Database Error Messages
    |--------------------------------------------------------------------------
    */

    'database_error' => 'حدث خطأ في قاعدة البيانات. يرجى المحاولة مرة أخرى لاحقاً.',
    'database_column_error' => 'حدث خطأ في عمود قاعدة البيانات.',
    'column_not_found' => 'العمود ":column" غير موجود في قاعدة البيانات.',
    'data_too_long' => 'البيانات المقدمة طويلة جداً لحقل قاعدة البيانات.',
    'data_too_long_for_column' => 'البيانات المقدمة لـ :column طويلة جداً.',
    'duplicate_entry' => 'هذا السجل موجود بالفعل في قاعدة البيانات.',
    'integrity_constraint_violation' => 'العملية تنتهك قيود قاعدة البيانات.',

    /*
    |--------------------------------------------------------------------------
    | Rating Messages
    |--------------------------------------------------------------------------
    */

    'rating_submitted_successfully' => 'تم إرسال التقييم بنجاح',
    'ratings_retrieved_successfully' => 'تم استرجاع التقييمات بنجاح',
    'can_rate_status_retrieved' => 'تم استرجاع حالة إمكانية التقييم',
    'trip_must_be_completed_to_rate' => 'يجب إكمال الرحلة قبل التقييم',
    'already_rated_this_trip' => 'لقد قمت بتقييم هذه الرحلة بالفعل',
    'already_rated_this_driver' => 'لقد قمت بتقييم هذا السائق لهذه الرحلة بالفعل',
    'user_not_found' => 'المستخدم غير موجود',
    'only_trip_participants_can_rate' => 'يمكن فقط لمشاركي الرحلة (المنشئ أو السائق في الرحلة/الجزء) التقييم',
    'no_driver_to_rate' => 'لا يوجد سائق معين لهذه الرحلة للتقييم',
    'rated_driver_id_required_for_split' => 'بالنسبة للرحلات المجزأة، rated_driver_id مطلوب لتحديد السائق الذي تقيمه',
    'driver_not_in_trip_segments' => 'السائق المحدد غير معين في أي جزء من هذه الرحلة',
];
