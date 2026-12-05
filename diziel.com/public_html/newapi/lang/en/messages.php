<?php

return [
    /*
    |--------------------------------------------------------------------------
    | General Messages
    |--------------------------------------------------------------------------
    |
    | General success and error messages used across the application.
    |
    */

    'success' => 'Success',
    'error' => 'Error',
    'created_successfully' => 'Created successfully',
    'updated_successfully' => 'Updated successfully',
    'deleted_successfully' => 'Deleted successfully',
    'retrieved_successfully' => 'Retrieved successfully',
    'not_found' => 'Not found',
    'route_not_found' => 'The requested route could not be found.',
    'unauthorized' => 'Unauthorized',
    'forbidden' => 'Forbidden',
    'validation_failed' => 'Validation failed',

    /*
    |--------------------------------------------------------------------------
    | Authentication Messages
    |--------------------------------------------------------------------------
    |
    | Messages for user and driver authentication flows including:
    | - Registration
    | - Login/Logout
    | - Password reset
    |
    */

    'registration_successful' => 'Registration successful',
    'registration_pending_verification' => 'Registration successful. Your account is pending identity verification. You can log in after an administrator approves your ID.',
    'login_identity_not_verified' => 'You cannot log in until your national ID has been verified. If you have not uploaded your ID yet, use the upload endpoint from the app.',
    'national_id_already_verified' => 'Your identity is already verified.',
    'governorate_country_mismatch' => 'The selected governorate does not belong to the selected country.',
    'login_successful' => 'Login successful',
    'logout_successful' => 'Logout successful',
    'driver_registration_successful' => 'Driver registration successful',
    'driver_email_already_used' => 'This email address is already registered to another account.',
    'driver_phone_already_used' => 'This phone number is already registered to another account.',
    'driver_national_id_already_used' => 'This national ID number is already registered to another driver.',
    'driver_already_registered' => 'This phone number is already registered as a driver.',
    'password_reset_link_sent' => 'Password reset link sent',
    'password_reset_successful' => 'Password reset successful',
    'credentials_incorrect' => 'The provided credentials are incorrect.',
    'unauthenticated' => 'You must be logged in to access this resource.',
    'login_email_not_found' => 'No account found for this email address.',
    'login_phone_not_found' => 'No account found for this phone number.',
    'login_password_incorrect' => 'The password you entered is incorrect.',
    'login_password_not_set' => 'This account has no password set. Use OTP login or reset your password.',
    'driver_login_phone_not_found' => 'No driver account found for this phone number.',
    'driver_profile_not_found' => 'Driver profile is missing for this account.',
    'not_driver_account' => 'This account is not a driver account.',
    'driver_not_found' => 'We can\'t find a driver account with that email address.',

    /*
    |--------------------------------------------------------------------------
    | User Management Messages
    |--------------------------------------------------------------------------
    |
    | Messages for user CRUD operations and role management.
    |
    */

    'users_retrieved_successfully' => 'Users retrieved successfully',
    'user_created_successfully' => 'User created successfully',
    'user_retrieved_successfully' => 'User retrieved successfully',
    'user_updated_successfully' => 'User updated successfully',
    'user_roles_updated_successfully' => 'User roles updated successfully',
    'organization_admins_retrieved_successfully' => 'Organization admins retrieved successfully.',
    'organization_admin_blocked_successfully' => 'Organization admin blocked successfully.',
    'organization_admin_restored_successfully' => 'Organization admin unblocked successfully.',
    'organization_admin_already_blocked' => 'This organization admin is already blocked.',
    'organization_admin_not_blocked' => 'This organization admin is not blocked.',
    'cannot_delete_super_admin' => 'Cannot delete super admin user.',
    'cannot_delete_super_admin_role' => 'Cannot delete super admin role.',
    'cannot_remove_super_admin_role' => 'Cannot remove super admin role from super admin user.',
    'cannot_assign_inactive_roles' => 'Cannot assign inactive roles: :roles',
    'user_already_blocked' => 'This user is already blocked.',
    'user_not_blocked' => 'This user is not blocked.',
    'cannot_unblock_blocked_by_superadmin' => 'Cannot unblock. This user was blocked by a platform Super Admin. Only a Super Admin can unblock them.',
    'driver_blocked_successfully' => 'Driver blocked successfully.',
    'driver_unblocked_successfully' => 'Driver unblocked successfully.',
    'user_id_verification_required' => 'National ID verification is required before using this feature. Upload your ID in the app and wait for admin approval.',
    'national_id_status_retrieved' => 'National ID status retrieved successfully',
    'national_id_uploaded_successfully' => 'National ID images uploaded successfully. Your request is pending review.',
    'national_id_verification_updated' => 'National ID verification updated successfully',
    'national_id_not_uploaded' => 'This user has not uploaded national ID images yet.',
    'national_id_upload_failed' => 'National ID upload failed.',
    'national_id_file_not_found' => 'National ID file not found.',

    /*
    |--------------------------------------------------------------------------
    | Driver Management Messages
    |--------------------------------------------------------------------------
    |
    | Messages for driver profile operations.
    |
    */

    'drivers_retrieved_successfully' => 'Drivers retrieved successfully',
    'driver_created_successfully' => 'Driver created successfully',
    'driver_retrieved_successfully' => 'Driver retrieved successfully',
    'driver_updated_successfully' => 'Driver updated successfully',
    'driver_verification_requires_all_documents_verified' => 'Cannot verify driver. All documents must be verified first. Unverified documents: :documents.',
    'user_not_driver' => 'User is not a driver.',
    'driver_resource_user_required' => 'Driver resource requires user relationship to be loaded.',

    /*
    |--------------------------------------------------------------------------
    | Driver Document Messages
    |--------------------------------------------------------------------------
    |
    | Messages for driver document upload, verification, and management.
    |
    */

    'documents_retrieved_successfully' => 'Documents retrieved successfully',
    'document_uploaded_successfully' => 'Document uploaded successfully',
    'document_retrieved_successfully' => 'Document retrieved successfully',
    'document_updated_successfully' => 'Document updated successfully',
    'document_deleted_successfully' => 'Document deleted successfully',
    'document_verification_updated_successfully' => 'Document verification updated successfully',
    'document_file_not_found' => 'Document file not found',
    'document_file_store_failed' => 'Failed to store document file',

    /*
    |--------------------------------------------------------------------------
    | Vehicle Management Messages
    |--------------------------------------------------------------------------
    |
    | Messages for vehicle CRUD operations and verification.
    |
    */

    'vehicles_retrieved_successfully' => 'Vehicles retrieved successfully',
    'head_vehicles_retrieved_successfully' => 'Head vehicles retrieved successfully',
    'trailer_vehicles_retrieved_successfully' => 'Trailer vehicles retrieved successfully',
    'vehicle_created_successfully' => 'Vehicle created successfully',
    'vehicle_retrieved_successfully' => 'Vehicle retrieved successfully',
    'vehicle_updated_successfully' => 'Vehicle updated successfully',
    'vehicle_deleted_successfully' => 'Vehicle deleted successfully',
    'vehicle_verified_successfully' => 'Vehicle verified successfully',
    'vehicle_rejected_successfully' => 'Vehicle rejected successfully',
    'photo_upload_failed' => 'Failed to upload vehicle photo',
    'vehicle_set_primary_successfully' => 'Vehicle set as primary successfully',
    'vehicles_created_successfully' => 'Vehicles created successfully',
    'composite_vehicle_updated_successfully' => 'Composite vehicle updated successfully',
    'composite_vehicle_deleted_successfully' => 'Composite vehicle deleted successfully',
    'vehicle_not_head' => 'The specified vehicle is not a head vehicle',
    'head_has_no_trailer' => 'The head vehicle has no associated trailer',

    /*
    |--------------------------------------------------------------------------
    | Trip Management Messages
    |--------------------------------------------------------------------------
    |
    | Messages for trip lifecycle including:
    | - Creation, update, deletion
    | - Status transitions (start, complete, cancel)
    | - Authorization and validation
    |
    */

    'trips_retrieved_successfully' => 'Trips retrieved successfully',
    'trip_created_successfully' => 'Trip created successfully',
    'trip_retrieved_successfully' => 'Trip retrieved successfully',
    'trip_updated_successfully' => 'Trip updated successfully',
    'trip_deleted_successfully' => 'Trip deleted successfully',
    'trip_started_successfully' => 'Trip started successfully',
    'trip_moved_to_loading_successfully' => 'Trip moved to loading successfully',
    'trip_moved_to_aging_successfully' => 'Trip moved to aging successfully',
    'trip_completed_successfully' => 'Trip completed successfully',
    'trip_cancelled_successfully' => 'Trip cancelled successfully',
    'segment_started_successfully' => 'Segment started successfully',
    'segment_moved_to_loading_successfully' => 'Segment moved to loading successfully',
    'segment_moved_to_aging_successfully' => 'Segment moved to aging successfully',
    'segment_completed_successfully' => 'Segment completed successfully',
    'segment_start_order_required' => 'Previous segment(s) must be started first. Start segments in order (first driver, then second, then third).',
    'trip_cannot_be_started' => 'Trip cannot be started. It must be in accepted status. For online payments, payment must be completed. For cash payments, payment can be pending (will be completed when trip is completed).',
    'trip_cannot_be_completed' => 'Trip cannot be completed. It must be in started status.',
    'trip_cannot_be_cancelled' => 'Trip cannot be cancelled in its current status.',
    'only_pending_trips_cancelled' => 'Only pending trips can be cancelled',
    'only_owner_cancel_trip' => 'You can only cancel your own trips',
    'not_authorized_start_trip' => 'You are not authorized to start this trip',
    'only_driver_complete_trip' => 'Only the accepted driver can complete the trip',
    'driver_debt_limit_exceeded' => 'Cannot accept new trip. You have exceeded the maximum allowed debt limit. Please settle your debt first.',

    /*
    |--------------------------------------------------------------------------
    | Trip Offer Messages
    |--------------------------------------------------------------------------
    |
    | Messages for driver trip offers including:
    | - Creation, update, withdrawal
    | - Acceptance
    | - Authorization and validation
    |
    */

    'offers_retrieved_successfully' => 'Offers retrieved successfully',
    'offer_created_successfully' => 'Offer created successfully',
    'offer_retrieved_successfully' => 'Offer retrieved successfully',
    'offer_updated_successfully' => 'Offer updated successfully',
    'offer_withdrawn_successfully' => 'Offer withdrawn successfully',
    'offer_accepted_successfully' => 'Offer accepted successfully',
    'offer_approved_base_price' => 'Offer approved at base price',
    'trip_round_trip_fixed_pricing_only' => 'Round-trip listings require fixed pricing (not per-unit).',
    'trip_round_trip_single_slot_only' => 'Round-trip listings cannot use multiple required slots.',
    'trip_round_trip_price_not_below_one_way' => 'Round-trip bundle price cannot be less than the one-way price.',
    'trip_offer_fare_type_invalid' => 'This fare type is not available for this trip.',
    'unable_to_accept_offer' => 'Unable to accept offer. Trip may not be pending or offer may be invalid.',
    'trip_exclusive_window_denied' => 'This trip is still reserved for company drivers during the priority period. Try again after the window ends.',
    'trip_accept_direct_requires_fixed_price' => 'This trip accepts price offers from drivers. Create an offer with POST /trips/{trip}/offers instead of accept-direct.',
    'trip_accept_direct_not_pending' => 'This trip is no longer available to accept (not in pending status).',
    'trip_accept_direct_drivers_only' => 'Only driver accounts can accept trips this way.',
    'trip_accept_direct_driver_not_verified' => 'Your driver profile must be verified before you can accept trips.',
    'trip_company_no_offers' => 'Company trips do not use driver price offers. Drivers accept at the listed price (accept-direct).',
    'driver_consumer_trips_disabled' => 'Your organization has not enabled access to consumer (non-company) trips for your account.',
    'not_authorized_view_offers' => 'You are not authorized to view offers for this trip',
    'already_pending_offer' => 'You already have a pending offer for this trip. Update or withdraw it first.',
    'offer_not_belong_trip' => 'Offer does not belong to this trip',
    'only_update_own_offers' => 'You can only update your own offers',
    'only_pending_offers_updated' => 'Only pending offers can be updated',
    'only_withdraw_own_offers' => 'You can only withdraw your own offers',
    'only_pending_offers_withdrawn' => 'Only pending offers can be withdrawn',
    'unable_to_withdraw_offer' => 'Unable to withdraw offer',

    /*
    |--------------------------------------------------------------------------
    | Vehicle Type Management Messages
    |--------------------------------------------------------------------------
    */

    'vehicle_type_created_successfully' => 'Vehicle type created successfully',
    'vehicle_type_updated_successfully' => 'Vehicle type updated successfully',
    'vehicle_type_deleted_successfully' => 'Vehicle type deleted successfully',
    'vehicle_type_not_found' => 'Vehicle type not found',
    'vehicle_types_retrieved_successfully' => 'Vehicle types retrieved successfully',
    'active_vehicle_types_retrieved_successfully' => 'Active vehicle types retrieved successfully',
    'weight_units_retrieved_successfully' => 'Weight units retrieved successfully',
    'active_weight_units_retrieved_successfully' => 'Active weight units retrieved successfully',

    /*
    |--------------------------------------------------------------------------
    | Coupon Management Messages
    |--------------------------------------------------------------------------
    */

    'coupons_retrieved_successfully' => 'Coupons retrieved successfully',

    /*
    |--------------------------------------------------------------------------
    | Ad Management Messages
    |--------------------------------------------------------------------------
    */

    'ads_retrieved_successfully' => 'Ads retrieved successfully',
    'ad_created_successfully' => 'Ad created successfully',
    'ad_updated_successfully' => 'Ad updated successfully',
    'ad_deleted_successfully' => 'Ad deleted successfully',
    'ad_retrieved_successfully' => 'Ad retrieved successfully',
    'ad_image_upload_failed' => 'Failed to upload ad image',
    'ad_not_found' => 'Ad not found',

    /*
    |--------------------------------------------------------------------------
    | Organization Management Messages
    |--------------------------------------------------------------------------
    */

    'organizations_retrieved_successfully' => 'Organizations retrieved successfully',
    'organization_created_successfully' => 'Organization created successfully',
    'organization_retrieved_successfully' => 'Organization retrieved successfully',
    'organization_updated_successfully' => 'Organization updated successfully',
    'organization_deleted_successfully' => 'Organization deleted successfully',
    'organization_not_found' => 'Organization not found',

    /*
    |--------------------------------------------------------------------------
    | Store (Products & Orders) Messages
    |--------------------------------------------------------------------------
    */

    'product_not_found' => 'Product not found',
    'product_image_upload_failed' => 'Failed to upload product image',
    'product_out_of_stock' => 'Product :name is out of stock',
    'products_retrieved_successfully' => 'Products retrieved successfully',
    'product_created_successfully' => 'Product created successfully',
    'product_updated_successfully' => 'Product updated successfully',
    'product_deleted_successfully' => 'Product deleted successfully',
    'product_retrieved_successfully' => 'Product retrieved successfully',

    'order_not_found' => 'Order not found',
    'order_items_required' => 'At least one product is required to place an order',
    'order_cannot_be_cancelled' => 'Order cannot be cancelled in its current status',
    'orders_retrieved_successfully' => 'Orders retrieved successfully',
    'order_created_successfully' => 'Order placed successfully',
    'order_retrieved_successfully' => 'Order retrieved successfully',
    'order_status_updated_successfully' => 'Order status updated successfully',
    'order_cancelled_successfully' => 'Order cancelled successfully',

    'cart_empty' => 'Your cart is empty',
    'cart_quantity_invalid' => 'Quantity must be at least 1',
    'cart_retrieved_successfully' => 'Cart retrieved successfully',
    'cart_item_added' => 'Product added to cart',
    'cart_updated' => 'Cart updated',
    'cart_item_removed' => 'Item removed from cart',
    'cart_coupon_applied' => 'Discount code applied to cart',
    'cart_coupon_removed' => 'Discount code removed from cart',

    /*
    |--------------------------------------------------------------------------
    | Payment & Transaction Messages
    |--------------------------------------------------------------------------
    */

    'coupon_not_found' => 'Coupon not found',
    'coupon_expired' => 'Coupon has expired',
    'coupon_not_active' => 'This coupon is not active',
    'coupon_expired_or_not_valid' => 'Coupon has expired or is not yet valid',
    'coupon_usage_limit_reached' => 'Coupon usage limit has been reached',
    'coupon_user_limit_reached' => 'You have reached the usage limit for this coupon',
    'coupon_minimum_amount_not_met' => 'Trip amount does not meet the minimum order requirement for this coupon',
    'coupon_minimum_amount_required' => 'Minimum order amount of :amount is required for this coupon',
    'coupon_not_applicable' => 'Coupon is not applicable to this trip',
    'coupon_not_applicable_vehicle_type' => 'This coupon is not applicable to the selected vehicle type',
    'coupon_not_applicable_trips' => 'This coupon is for the store only and cannot be used on trips',
    'coupon_not_applicable_store' => 'This coupon is for trips only and cannot be used in the store',
    'coupon_usage_limit_exceeded' => 'Coupon usage limit exceeded',
    'transaction_not_found' => 'Transaction not found',
    'wallet_not_found' => 'Wallet not found',
    'insufficient_wallet_balance' => 'Insufficient wallet balance',
    'insufficient_balance_details' => 'Insufficient balance. Available: :available, Required: :required',
    'payment_processing_failed' => 'Payment processing failed',
    'unsupported_payment_gateway' => 'Unsupported payment gateway: :gateway',
    'qicard_terminal_not_configured' => 'QiCard terminal ID is not configured',
    'payment_amount_must_be_positive' => 'Payment amount must be greater than zero',
    'amount_required' => 'Amount is required',
    'amount_must_be_numeric' => 'Amount must be numeric',
    'amount_must_be_positive' => 'Amount must be greater than zero',
    'payment_creation_failed' => 'Failed to create payment: :error',
    'payment_gateway_error' => 'Payment gateway error: :error',
    'payment_gateway_connection_error' => 'Payment gateway connection error: :error',
    'payment_status_failed' => 'Failed to get payment status: :error',
    'payment_status_error' => 'Failed to get payment status: :error',
    'payment_cancel_failed' => 'Failed to cancel payment: :error',
    'payment_cancel_error' => 'Failed to cancel payment: :error',
    'payment_refund_failed' => 'Failed to refund payment: :error',
    'payment_refund_error' => 'Failed to refund payment: :error',
    'refund_not_allowed' => 'Refund is not allowed for this transaction',
    'only_completed_transactions_refundable' => 'Only completed transactions can be refunded',
    'refund_amount_exceeds_original' => 'Refund amount cannot exceed the original transaction amount',
    'webhook_signature_decode_failed' => 'Invalid webhook signature: Base64 decode failed',
    'webhook_signature_verification_failed' => 'Webhook signature verification failed',
    'webhook_signature_verification_error' => 'Webhook signature verification error: :error',
    'unknown_error' => 'Unknown error',

    /*
    |--------------------------------------------------------------------------
    | Trip Exception Messages
    |--------------------------------------------------------------------------
    */

    'trip_not_found' => 'Trip not found',
    'offer_not_found' => 'Offer not found',
    'invalid_offer_state' => 'Invalid offer state for this operation',
    'invalid_trip_state' => 'Invalid trip state for this operation',
    'unauthorized_trip_action' => 'You are not authorized to perform this action on this trip',

    /*
    |--------------------------------------------------------------------------
    | Database Error Messages
    |--------------------------------------------------------------------------
    |
    | Messages for database-level errors and constraint violations.
    |
    */

    'database_error' => 'A database error occurred. Please try again later.',
    'database_column_error' => 'A database column error occurred.',
    'column_not_found' => 'The column ":column" does not exist in the database.',
    'data_too_long' => 'The provided data is too long for the database field.',
    'data_too_long_for_column' => 'The data provided for :column is too long.',
    'duplicate_entry' => 'This record already exists in the database.',
    'integrity_constraint_violation' => 'The operation violates database constraints.',

    /*
    |--------------------------------------------------------------------------
    | Rating Messages
    |--------------------------------------------------------------------------
    */

    'rating_submitted_successfully' => 'Rating submitted successfully',
    'ratings_retrieved_successfully' => 'Ratings retrieved successfully',
    'can_rate_status_retrieved' => 'Can rate status retrieved',
    'trip_must_be_completed_to_rate' => 'Trip must be completed before rating',
    'already_rated_this_trip' => 'You have already rated this trip',
    'already_rated_this_driver' => 'You have already rated this driver for this trip',
    'user_not_found' => 'User not found',
    'only_trip_participants_can_rate' => 'Only trip participants (creator or driver in trip/segment) can rate',
    'no_driver_to_rate' => 'No driver assigned to this trip to rate',
    'rated_driver_id_required_for_split' => 'For split trips, rated_driver_id is required to specify which driver you are rating',
    'driver_not_in_trip_segments' => 'The specified driver is not assigned to any segment of this trip',

    'countries_retrieved_successfully' => 'Countries retrieved successfully',
    'governorates_retrieved_successfully' => 'Governorates retrieved successfully',
    'country_not_found' => 'Country not found',

    /*
    |--------------------------------------------------------------------------
    | Complaints
    |--------------------------------------------------------------------------
    */

    'complaint_platform_resolve_after_org_window' => 'This complaint is not tied to an organization. The platform may resolve it only 24 hours after it was created.',
    'complaint_cannot_be_resolved' => 'This complaint cannot be resolved with the current account or state.',
];
