<?php

namespace App\Http\Controllers\Admin;

use App\Helpers\ApiResponse;
use App\Http\Controllers\Controller;
use App\Services\Statistics\StatisticsService;
use Illuminate\Http\JsonResponse;
use OpenApi\Attributes as OA;

class StatisticsController extends Controller
{
    public function __construct(
        private readonly StatisticsService $statisticsService
    ) {}

    #[OA\Get(
        path: '/admin/statistics',
        summary: 'Get all system statistics',
        description: 'Retrieve comprehensive system statistics including users, drivers, trips, vehicles, transactions, notifications, complaints, ratings, coupons, and revenue. This endpoint provides all data needed for the dashboard statistics page. Only SuperAdmins can access this endpoint.',
        tags: ['Statistics'],
        security: [['sanctum' => []]],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Statistics retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Statistics retrieved successfully'),
                        new OA\Property(
                            property: 'data',
                            type: 'object',
                            description: 'Complete system statistics',
                            properties: [
                                new OA\Property(
                                    property: 'users',
                                    type: 'object',
                                    properties: [
                                        new OA\Property(property: 'total', type: 'integer', example: 1000),
                                        new OA\Property(
                                            property: 'by_type',
                                            type: 'object',
                                            properties: [
                                                new OA\Property(property: 'users', type: 'integer', example: 800),
                                                new OA\Property(property: 'drivers', type: 'integer', example: 150),
                                                new OA\Property(property: 'super_admins', type: 'integer', example: 50),
                                            ]
                                        ),
                                        new OA\Property(property: 'new_today', type: 'integer', example: 5),
                                        new OA\Property(property: 'new_this_month', type: 'integer', example: 120),
                                        new OA\Property(property: 'with_fcm_token', type: 'integer', example: 850),
                                    ]
                                ),
                                new OA\Property(
                                    property: 'drivers',
                                    type: 'object',
                                    properties: [
                                        new OA\Property(property: 'total', type: 'integer', example: 150),
                                        new OA\Property(
                                            property: 'by_status',
                                            type: 'object',
                                            properties: [
                                                new OA\Property(property: 'pending', type: 'integer', example: 20),
                                                new OA\Property(property: 'verified', type: 'integer', example: 120),
                                                new OA\Property(property: 'rejected', type: 'integer', example: 5),
                                                new OA\Property(property: 'suspended', type: 'integer', example: 5),
                                            ]
                                        ),
                                        new OA\Property(
                                            property: 'by_availability',
                                            type: 'object',
                                            properties: [
                                                new OA\Property(property: 'available', type: 'integer', example: 80),
                                                new OA\Property(property: 'busy', type: 'integer', example: 20),
                                                new OA\Property(property: 'offline', type: 'integer', example: 50),
                                            ]
                                        ),
                                        new OA\Property(property: 'online', type: 'integer', example: 100),
                                        new OA\Property(property: 'total_rides', type: 'integer', example: 5000),
                                        new OA\Property(property: 'completed_rides', type: 'integer', example: 4800),
                                        new OA\Property(property: 'cancelled_rides', type: 'integer', example: 200),
                                        new OA\Property(property: 'total_earnings', type: 'number', format: 'float', example: 125000.50),
                                        new OA\Property(property: 'average_rating', type: 'number', format: 'float', example: 4.5),
                                    ]
                                ),
                                new OA\Property(
                                    property: 'trips',
                                    type: 'object',
                                    properties: [
                                        new OA\Property(property: 'total', type: 'integer', example: 5000),
                                        new OA\Property(
                                            property: 'by_status',
                                            type: 'object',
                                            properties: [
                                                new OA\Property(property: 'pending', type: 'integer', example: 50),
                                                new OA\Property(property: 'accepted', type: 'integer', example: 30),
                                                new OA\Property(property: 'started', type: 'integer', example: 20),
                                                new OA\Property(property: 'completed', type: 'integer', example: 4800),
                                                new OA\Property(property: 'cancelled', type: 'integer', example: 100),
                                            ]
                                        ),
                                        new OA\Property(
                                            property: 'today',
                                            type: 'object',
                                            properties: [
                                                new OA\Property(property: 'total', type: 'integer', example: 25),
                                                new OA\Property(property: 'completed', type: 'integer', example: 20),
                                            ]
                                        ),
                                        new OA\Property(
                                            property: 'this_month',
                                            type: 'object',
                                            properties: [
                                                new OA\Property(property: 'total', type: 'integer', example: 500),
                                                new OA\Property(property: 'completed', type: 'integer', example: 450),
                                            ]
                                        ),
                                        new OA\Property(property: 'total_base_price', type: 'number', format: 'float', example: 150000.00),
                                    ]
                                ),
                                new OA\Property(
                                    property: 'vehicles',
                                    type: 'object',
                                    properties: [
                                        new OA\Property(property: 'total', type: 'integer', example: 200),
                                        new OA\Property(
                                            property: 'by_status',
                                            type: 'object',
                                            properties: [
                                                new OA\Property(property: 'active', type: 'integer', example: 150),
                                                new OA\Property(property: 'inactive', type: 'integer', example: 30),
                                                new OA\Property(property: 'maintenance', type: 'integer', example: 15),
                                                new OA\Property(property: 'suspended', type: 'integer', example: 5),
                                            ]
                                        ),
                                        new OA\Property(property: 'verified', type: 'integer', example: 180),
                                        new OA\Property(property: 'pending_verification', type: 'integer', example: 20),
                                        new OA\Property(property: 'primary_vehicles', type: 'integer', example: 150),
                                    ]
                                ),
                                new OA\Property(
                                    property: 'transactions',
                                    type: 'object',
                                    properties: [
                                        new OA\Property(property: 'total', type: 'integer', example: 4800),
                                        new OA\Property(
                                            property: 'by_status',
                                            type: 'object',
                                            properties: [
                                                new OA\Property(property: 'pending', type: 'integer', example: 10),
                                                new OA\Property(property: 'processing', type: 'integer', example: 5),
                                                new OA\Property(property: 'completed', type: 'integer', example: 4700),
                                                new OA\Property(property: 'failed', type: 'integer', example: 50),
                                                new OA\Property(property: 'cancelled', type: 'integer', example: 30),
                                                new OA\Property(property: 'refunded', type: 'integer', example: 5),
                                            ]
                                        ),
                                        new OA\Property(
                                            property: 'by_type',
                                            type: 'object',
                                            properties: [
                                                new OA\Property(property: 'payment', type: 'integer', example: 4700),
                                                new OA\Property(property: 'refund', type: 'integer', example: 50),
                                                new OA\Property(property: 'withdrawal', type: 'integer', example: 30),
                                                new OA\Property(property: 'deposit', type: 'integer', example: 15),
                                                new OA\Property(property: 'commission', type: 'integer', example: 5),
                                            ]
                                        ),
                                        new OA\Property(
                                            property: 'today',
                                            type: 'object',
                                            properties: [
                                                new OA\Property(property: 'total', type: 'integer', example: 25),
                                                new OA\Property(property: 'completed', type: 'integer', example: 20),
                                            ]
                                        ),
                                        new OA\Property(
                                            property: 'this_month',
                                            type: 'object',
                                            properties: [
                                                new OA\Property(property: 'total', type: 'integer', example: 500),
                                                new OA\Property(property: 'completed', type: 'integer', example: 480),
                                            ]
                                        ),
                                    ]
                                ),
                                new OA\Property(
                                    property: 'notifications',
                                    type: 'object',
                                    properties: [
                                        new OA\Property(property: 'total_notifications', type: 'integer', example: 500),
                                        new OA\Property(property: 'total_sent', type: 'integer', example: 4800),
                                        new OA\Property(property: 'total_recipients', type: 'integer', example: 5000),
                                        new OA\Property(property: 'success_rate', type: 'number', format: 'float', example: 96.0),
                                        new OA\Property(property: 'failed_count', type: 'integer', example: 200),
                                        new OA\Property(
                                            property: 'by_target_type',
                                            type: 'object',
                                            properties: [
                                                new OA\Property(property: 'user', type: 'integer', example: 100),
                                                new OA\Property(property: 'driver', type: 'integer', example: 50),
                                                new OA\Property(property: 'all_users', type: 'integer', example: 200),
                                                new OA\Property(property: 'all_drivers', type: 'integer', example: 150),
                                            ]
                                        ),
                                    ]
                                ),
                                new OA\Property(
                                    property: 'complaints',
                                    type: 'object',
                                    properties: [
                                        new OA\Property(property: 'total', type: 'integer', example: 50),
                                        new OA\Property(property: 'pending', type: 'integer', example: 20),
                                        new OA\Property(property: 'resolved', type: 'integer', example: 30),
                                        new OA\Property(
                                            property: 'by_type',
                                            type: 'object',
                                            properties: [
                                                new OA\Property(property: 'trip', type: 'integer', example: 30),
                                                new OA\Property(property: 'driver', type: 'integer', example: 10),
                                                new OA\Property(property: 'user', type: 'integer', example: 5),
                                                new OA\Property(property: 'general', type: 'integer', example: 5),
                                            ]
                                        ),
                                    ]
                                ),
                                new OA\Property(
                                    property: 'ratings',
                                    type: 'object',
                                    properties: [
                                        new OA\Property(property: 'total_ratings', type: 'integer', example: 4500),
                                        new OA\Property(property: 'average_overall_rating', type: 'number', format: 'float', example: 4.5),
                                        new OA\Property(property: 'average_punctuality', type: 'number', format: 'float', example: 4.3),
                                        new OA\Property(property: 'average_service', type: 'number', format: 'float', example: 4.6),
                                        new OA\Property(property: 'average_cleanliness', type: 'number', format: 'float', example: 4.4),
                                        new OA\Property(property: 'average_communication', type: 'number', format: 'float', example: 4.5),
                                        new OA\Property(property: 'average_safety', type: 'number', format: 'float', example: 4.7),
                                        new OA\Property(property: 'average_courtesy', type: 'number', format: 'float', example: 4.5),
                                        new OA\Property(property: 'with_reviews', type: 'integer', example: 3000),
                                    ]
                                ),
                                new OA\Property(
                                    property: 'coupons',
                                    type: 'object',
                                    properties: [
                                        new OA\Property(property: 'total', type: 'integer', example: 50),
                                        new OA\Property(property: 'active', type: 'integer', example: 30),
                                        new OA\Property(property: 'inactive', type: 'integer', example: 20),
                                        new OA\Property(property: 'total_used', type: 'integer', example: 500),
                                        new OA\Property(property: 'total_discount_amount', type: 'number', format: 'float', example: 5000.00),
                                    ]
                                ),
                                new OA\Property(
                                    property: 'revenue',
                                    type: 'object',
                                    properties: [
                                        new OA\Property(property: 'total_revenue', type: 'number', format: 'float', example: 150000.00),
                                        new OA\Property(property: 'total_platform_fees', type: 'number', format: 'float', example: 15000.00),
                                        new OA\Property(property: 'total_driver_earnings', type: 'number', format: 'float', example: 135000.00),
                                        new OA\Property(property: 'total_discounts', type: 'number', format: 'float', example: 5000.00),
                                        new OA\Property(
                                            property: 'today',
                                            type: 'object',
                                            properties: [
                                                new OA\Property(property: 'revenue', type: 'number', format: 'float', example: 1500.00),
                                                new OA\Property(property: 'transactions', type: 'integer', example: 20),
                                            ]
                                        ),
                                        new OA\Property(
                                            property: 'this_month',
                                            type: 'object',
                                            properties: [
                                                new OA\Property(property: 'revenue', type: 'number', format: 'float', example: 15000.00),
                                                new OA\Property(property: 'transactions', type: 'integer', example: 480),
                                            ]
                                        ),
                                        new OA\Property(
                                            property: 'last_month',
                                            type: 'object',
                                            properties: [
                                                new OA\Property(property: 'revenue', type: 'number', format: 'float', example: 14000.00),
                                                new OA\Property(property: 'transactions', type: 'integer', example: 450),
                                            ]
                                        ),
                                    ]
                                ),
                            ]
                        ),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden - Only super admins can access'),
        ]
    )]
    public function index(): JsonResponse
    {
        $user = request()->user();
        $organizationId = $user?->organizationScopeId();

        $statistics = $this->statisticsService->getAllStatistics($organizationId);

        return ApiResponse::success($statistics, 'Statistics retrieved successfully');
    }
}
