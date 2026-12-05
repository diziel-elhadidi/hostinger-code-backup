<?php

namespace App\Http\Controllers;

use OpenApi\Attributes as OA;

/**
 * Base Controller Class
 *
 * This file contains global OpenAPI configuration:
 * - API Information
 * - Server configuration
 * - Security schemes
 * - API tags
 *
 * @see \App\Http\OpenApi\SwaggerSchemas for schema definitions
 */
#[OA\Info(
    version: '1.0.0',
    title: 'Jeeteak API Documentation',
    description: 'API documentation for Jeeteak application. All API responses support localization. Set language using Accept-Language header (e.g., "en" or "ar") or locale query parameter (e.g., ?locale=en or ?locale=ar). Supported languages: English (en), Arabic (ar).',
    contact: new OA\Contact(
        email: 'support@jeeteak.com'
    ),
    license: new OA\License(
        name: 'MIT',
        url: 'https://opensource.org/licenses/MIT'
    )
)]
#[OA\Server(
    url: '/api/v1',
    description: 'API v1 Server'
)]
#[OA\SecurityScheme(
    securityScheme: 'session',
    type: 'apiKey',
    in: 'cookie',
    name: 'laravel_session',
    description: 'Session-based authentication. Login first to get a session cookie.'
)]
#[OA\Tag(
    name: 'Authentication',
    description: 'User authentication endpoints'
)]
#[OA\Tag(
    name: 'Users',
    description: 'User management endpoints'
)]
#[OA\Tag(
    name: 'Drivers',
    description: 'Driver management endpoints'
)]
#[OA\Tag(
    name: 'Driver Documents',
    description: 'Driver document management endpoints for uploading, verifying, and managing driver documents'
)]
#[OA\Tag(
    name: 'Vehicles',
    description: 'Vehicle management endpoints for creating, updating, and managing driver vehicles'
)]
#[OA\Tag(
    name: 'Vehicle Types',
    description: 'Vehicle type reference data for vehicles and trips'
)]
#[OA\Tag(
    name: 'Weight Units',
    description: 'Weight units (ton, kg, lb) - reference data for trip creation'
)]
#[OA\Tag(
    name: 'Trips',
    description: 'Trip management endpoints for creating, updating, and managing user trips'
)]
#[OA\Tag(
    name: 'Trip Photos',
    description: 'Trip policy photos (صور البوليصة) - upload/list/delete. For split trips, segment_id required. Each segment has its own policy.'
)]
#[OA\Tag(
    name: 'Admin Trip Photos',
    description: 'Admin: upload/list/delete trip policy photos. Supports segment_id for split trips (كل segment له بوليصته).'
)]
#[OA\Tag(
    name: 'Trip Offers',
    description: 'Trip offer management endpoints for drivers to create, update, and manage trip offers'
)]
#[OA\Tag(
    name: 'Payments',
    description: 'Payment processing endpoints for initiating payments, checking status, and handling callbacks'
)]
#[OA\Tag(
    name: 'Ads',
    description: 'Ad management endpoints for creating, updating, and managing advertisements'
)]
#[OA\Tag(
    name: 'Products',
    description: 'Store product management - list products (public), CRUD (admin)'
)]
#[OA\Tag(
    name: 'Orders',
    description: 'Store order management - place order (user), list/update status (admin)'
)]
#[OA\Tag(
    name: 'Coupons',
    description: 'Coupon management endpoints for validating, applying, and managing discount coupons'
)]
#[OA\Tag(
    name: 'Notifications',
    description: 'Notification management endpoints for sending FCM push notifications to users and drivers'
)]
#[OA\Tag(
    name: 'Statistics',
    description: 'System statistics endpoints for dashboard analytics and reporting'
)]
#[OA\Tag(
    name: 'Transactions',
    description: 'Transaction management endpoints for viewing payment and refund transactions'
)]
#[OA\Tag(
    name: 'Wallet',
    description: 'Driver wallet management endpoints for viewing balance, transactions, and requesting withdrawals'
)]
#[OA\Tag(
    name: 'Permissions',
    description: 'Permission management endpoints for creating, updating, and managing system permissions'
)]
#[OA\Tag(
    name: 'Roles',
    description: 'Role management endpoints for creating, updating, and managing user roles'
)]
#[OA\Tag(
    name: 'Swimmers',
    description: 'Swimmer management endpoints for importing swimmers from Excel files'
)]
class Controller
{
    //
}
