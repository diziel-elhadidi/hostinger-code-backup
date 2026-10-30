<?php

namespace App\Services\Statistics;

use App\Enums\Complaint\Status as ComplaintStatus;
use App\Enums\Driver\AvailabilityStatus;
use App\Enums\Driver\Status as DriverStatus;
use App\Enums\Transaction\Status as TransactionStatus;
use App\Enums\Transaction\Type as TransactionType;
use App\Enums\Trip\Status as TripStatus;
use App\Enums\UserType;
use App\Enums\Vehicle\Status as VehicleStatus;
use App\Enums\Vehicle\VerificationStatus;
use App\Enums\Order\Status as OrderStatus;
use App\Models\Complaint;
use App\Models\Coupon;
use App\Models\Driver;
use App\Models\Notification;
use App\Models\Order;
use App\Models\Product;
use App\Models\Transaction;
use App\Models\Trip;
use App\Models\TripRating;
use App\Models\User;
use App\Models\Vehicle;
use Carbon\Carbon;

class StatisticsService
{
    /**
     * Get all system statistics.
     *
     * @param  int|null  $organizationId  When set (TenantAdmin), scope statistics to this organization
     * @return array<string, mixed>
     */
    public function getAllStatistics(?int $organizationId = null): array
    {
        return [
            'users' => $this->getUserStatistics($organizationId),
            'drivers' => $this->getDriverStatistics($organizationId),
            'trips' => $this->getTripStatistics($organizationId),
            'vehicles' => $this->getVehicleStatistics($organizationId),
            'transactions' => $this->getTransactionStatistics($organizationId),
            'notifications' => $this->getNotificationStatistics($organizationId),
            'complaints' => $this->getComplaintStatistics($organizationId),
            'ratings' => $this->getRatingStatistics($organizationId),
            'coupons' => $this->getCouponStatistics($organizationId),
            'revenue' => $this->getRevenueStatistics($organizationId),
            'store' => $this->getStoreStatistics($organizationId),
        ];
    }

    /**
     * Get user statistics.
     *
     * Counts only regular app customers ({@see UserType::User}), not drivers (drivers are under `drivers` stats).
     * When {@see $organizationId} is set, only users belonging to that organization are included.
     *
     * @return array<string, mixed>
     */
    private function getUserStatistics(?int $organizationId = null): array
    {
        $today = Carbon::today();
        $thisMonth = Carbon::now()->startOfMonth();

        $customerQuery = User::query()->where('type', UserType::User);
        if ($organizationId !== null) {
            $customerQuery->forOrganization($organizationId);
        }

        $baseQuery = clone $customerQuery;
        $totalCustomers = (clone $baseQuery)->count();

        $superAdminCount = 0;
        if ($organizationId === null) {
            $superAdminCount = User::query()->where('type', UserType::SuperAdmin)->count();
        }

        return [
            'total' => $totalCustomers,
            'by_type' => [
                'users' => $totalCustomers,
                'drivers' => 0,
                'super_admins' => $superAdminCount,
            ],
            'new_today' => (clone $baseQuery)->whereDate('created_at', $today)->count(),
            'new_this_month' => (clone $baseQuery)->where('created_at', '>=', $thisMonth)->count(),
            'with_fcm_token' => (clone $baseQuery)->whereNotNull('fcm_token')->count(),
        ];
    }

    /**
     * Get driver statistics.
     *
     * @return array<string, mixed>
     */
    private function getDriverStatistics(?int $organizationId = null): array
    {
        $driverQuery = Driver::query();
        if ($organizationId !== null) {
            $driverQuery->forOrganization($organizationId);
        }
        $baseQuery = clone $driverQuery;

        return [
            'total' => $driverQuery->count(),
            'by_status' => [
                'pending' => (clone $baseQuery)->where('status', DriverStatus::Pending)->count(),
                'verified' => (clone $baseQuery)->where('status', DriverStatus::Verified)->count(),
                'rejected' => (clone $baseQuery)->where('status', DriverStatus::Rejected)->count(),
                'suspended' => (clone $baseQuery)->where('status', DriverStatus::Suspended)->count(),
            ],
            'by_availability' => [
                'available' => (clone $baseQuery)->where('availability_status', AvailabilityStatus::Available)->count(),
                'busy' => (clone $baseQuery)->where('availability_status', AvailabilityStatus::Busy)->count(),
                'offline' => (clone $baseQuery)->where('availability_status', AvailabilityStatus::Offline)->count(),
            ],
            'online' => (clone $baseQuery)->whereIn('availability_status', [
                AvailabilityStatus::Available,
                AvailabilityStatus::Busy,
            ])->count(),
            'total_rides' => (float) (clone $baseQuery)->sum('total_rides'),
            'completed_rides' => (float) (clone $baseQuery)->sum('completed_rides'),
            'cancelled_rides' => (float) (clone $baseQuery)->sum('cancelled_rides'),
            'total_earnings' => (float) (clone $baseQuery)->sum('total_earnings'),
            'average_rating' => (float) ((clone $baseQuery)->avg('rating') ?? 0),
        ];
    }

    /**
     * Get trip statistics.
     *
     * @return array<string, mixed>
     */
    private function getTripStatistics(?int $organizationId = null): array
    {
        $today = Carbon::today();
        $thisMonth = Carbon::now()->startOfMonth();

        $tripQuery = Trip::query();
        if ($organizationId !== null) {
            $tripQuery->forOrganization($organizationId);
        }
        $baseQuery = clone $tripQuery;

        return [
            'total' => $tripQuery->count(),
            'by_status' => [
                'pending' => (clone $baseQuery)->where('status', TripStatus::Pending)->count(),
                'accepted' => (clone $baseQuery)->where('status', TripStatus::Accepted)->count(),
                'started' => (clone $baseQuery)->where('status', TripStatus::Started)->count(),
                'completed' => (clone $baseQuery)->where('status', TripStatus::Completed)->count(),
                'cancelled' => (clone $baseQuery)->where('status', TripStatus::Cancelled)->count(),
            ],
            'today' => [
                'total' => (clone $baseQuery)->whereDate('created_at', $today)->count(),
                'completed' => (clone $baseQuery)->where('status', TripStatus::Completed)
                    ->whereDate('completed_at', $today)->count(),
            ],
            'this_month' => [
                'total' => (clone $baseQuery)->where('created_at', '>=', $thisMonth)->count(),
                'completed' => (clone $baseQuery)->where('status', TripStatus::Completed)
                    ->where('completed_at', '>=', $thisMonth)->count(),
            ],
            'total_base_price' => (float) (clone $baseQuery)->sum('base_price'),
        ];
    }

    /**
     * Get vehicle statistics.
     *
     * @return array<string, mixed>
     */
    private function getVehicleStatistics(?int $organizationId = null): array
    {
        $vehicleQuery = Vehicle::query();
        if ($organizationId !== null) {
            $vehicleQuery->whereHas('driver', function ($driverQuery) use ($organizationId) {
                $driverQuery->forOrganization($organizationId);
            });
        }
        $baseQuery = clone $vehicleQuery;

        return [
            'total' => $vehicleQuery->count(),
            'by_status' => [
                'active' => (clone $baseQuery)->where('status', VehicleStatus::Active)->count(),
                'inactive' => (clone $baseQuery)->where('status', VehicleStatus::Inactive)->count(),
                'maintenance' => (clone $baseQuery)->where('status', VehicleStatus::Maintenance)->count(),
                'suspended' => (clone $baseQuery)->where('status', VehicleStatus::Suspended)->count(),
            ],
            'verified' => (clone $baseQuery)->where('verification_status', VerificationStatus::Verified->value)->count(),
            'pending_verification' => (clone $baseQuery)->where('verification_status', VerificationStatus::Pending->value)->count(),
            'primary_vehicles' => (clone $baseQuery)->where('is_primary', true)->count(),
        ];
    }

    /**
     * Get transaction statistics.
     *
     * @return array<string, mixed>
     */
    private function getTransactionStatistics(?int $organizationId = null): array
    {
        $today = Carbon::today();
        $thisMonth = Carbon::now()->startOfMonth();

        $transactionQuery = Transaction::query();
        if ($organizationId !== null) {
            // Scope transactions by organization through related trip or driver
            $transactionQuery->where(function ($q) use ($organizationId) {
                $q->whereHas('trip', function ($tripQuery) use ($organizationId) {
                    $tripQuery->forOrganization($organizationId);
                })->orWhereHas('driver', function ($driverQuery) use ($organizationId) {
                    $driverQuery->forOrganization($organizationId);
                });
            });
        }
        $baseQuery = clone $transactionQuery;

        return [
            'total' => $transactionQuery->count(),
            'by_status' => [
                'pending' => (clone $baseQuery)->where('status', TransactionStatus::Pending)->count(),
                'processing' => (clone $baseQuery)->where('status', TransactionStatus::Processing)->count(),
                'completed' => (clone $baseQuery)->where('status', TransactionStatus::Completed)->count(),
                'failed' => (clone $baseQuery)->where('status', TransactionStatus::Failed)->count(),
                'cancelled' => (clone $baseQuery)->where('status', TransactionStatus::Cancelled)->count(),
                'refunded' => (clone $baseQuery)->where('status', TransactionStatus::Refunded)->count(),
            ],
            'by_type' => [
                'payment' => (clone $baseQuery)->where('type', TransactionType::Payment)->count(),
                'refund' => (clone $baseQuery)->where('type', TransactionType::Refund)->count(),
                'withdrawal' => (clone $baseQuery)->where('type', TransactionType::Withdrawal)->count(),
                'deposit' => (clone $baseQuery)->where('type', TransactionType::Deposit)->count(),
                'commission' => (clone $baseQuery)->where('type', TransactionType::Commission)->count(),
            ],
            'today' => [
                'total' => (clone $baseQuery)->whereDate('created_at', $today)->count(),
                'completed' => (clone $baseQuery)->where('status', TransactionStatus::Completed)
                    ->whereDate('processed_at', $today)->count(),
            ],
            'this_month' => [
                'total' => (clone $baseQuery)->where('created_at', '>=', $thisMonth)->count(),
                'completed' => (clone $baseQuery)->where('status', TransactionStatus::Completed)
                    ->where('processed_at', '>=', $thisMonth)->count(),
            ],
        ];
    }

    /**
     * Get notification statistics.
     *
     * When {@see $organizationId} is set, only notifications recorded for that organization are counted
     * (see {@see \App\Http\Controllers\Notification\NotificationController::send} `organization_id`).
     *
     * @return array<string, mixed>
     */
    private function getNotificationStatistics(?int $organizationId = null): array
    {
        $notificationQuery = Notification::query();
        if ($organizationId !== null) {
            $notificationQuery->where('organization_id', $organizationId);
        }
        $baseQuery = clone $notificationQuery;

        $totalSent = (clone $baseQuery)->sum('sent_count');
        $totalRecipients = (clone $baseQuery)->sum('total_count');
        $successRate = $totalRecipients > 0 ? ($totalSent / $totalRecipients) * 100 : 0;

        return [
            'total_notifications' => $notificationQuery->count(),
            'total_sent' => $totalSent,
            'total_recipients' => $totalRecipients,
            'success_rate' => round($successRate, 2),
            'failed_count' => $totalRecipients - $totalSent,
            'by_target_type' => [
                'user' => (clone $baseQuery)->where('target_type', 'user')->count(),
                'driver' => (clone $baseQuery)->where('target_type', 'driver')->count(),
                'all_users' => (clone $baseQuery)->where('target_type', 'all_users')->count(),
                'all_drivers' => (clone $baseQuery)->where('target_type', 'all_drivers')->count(),
            ],
        ];
    }

    /**
     * Get complaint statistics.
     *
     * @return array<string, mixed>
     */
    private function getComplaintStatistics(?int $organizationId = null): array
    {
        $complaintQuery = Complaint::query();
        if ($organizationId !== null) {
            $complaintQuery->forOrganizationOrPlatform($organizationId);
        }
        $baseQuery = clone $complaintQuery;

        return [
            'total' => $complaintQuery->count(),
            'pending' => (clone $baseQuery)->where('status', ComplaintStatus::Pending)->count(),
            'resolved' => (clone $baseQuery)->where('status', ComplaintStatus::Resolved)->count(),
            'by_type' => [
                'trip' => (clone $baseQuery)->where('complaintable_type', 'Trip')->count(),
                'driver' => (clone $baseQuery)->where('complaintable_type', 'Driver')->count(),
                'user' => (clone $baseQuery)->where('complaintable_type', 'User')->count(),
                'general' => (clone $baseQuery)->whereNull('complaintable_type')->count(),
            ],
        ];
    }

    /**
     * Get rating statistics.
     *
     * @return array<string, mixed>
     */
    private function getRatingStatistics(?int $organizationId = null): array
    {
        $ratingQuery = TripRating::query();
        if ($organizationId !== null) {
            // Scope ratings via related trip organization
            $ratingQuery->whereHas('trip', function ($tripQuery) use ($organizationId) {
                $tripQuery->forOrganization($organizationId);
            });
        }
        $baseQuery = clone $ratingQuery;

        return [
            'total_ratings' => $ratingQuery->count(),
            'average_overall_rating' => (float) ((clone $baseQuery)->avg('overall_rating') ?? 0),
            'average_punctuality' => (float) ((clone $baseQuery)->avg('punctuality_rating') ?? 0),
            'average_service' => (float) ((clone $baseQuery)->avg('service_rating') ?? 0),
            'average_cleanliness' => (float) ((clone $baseQuery)->avg('cleanliness_rating') ?? 0),
            'average_communication' => (float) ((clone $baseQuery)->avg('communication_rating') ?? 0),
            'average_safety' => (float) ((clone $baseQuery)->avg('safety_rating') ?? 0),
            'average_courtesy' => (float) ((clone $baseQuery)->avg('courtesy_rating') ?? 0),
            'with_reviews' => (clone $baseQuery)->whereNotNull('review_text')->count(),
        ];
    }

    /**
     * Get coupon statistics.
     *
     * @return array<string, mixed>
     */
    private function getCouponStatistics(?int $organizationId = null): array
    {
        $couponQuery = Coupon::query();
        if ($organizationId !== null) {
            $couponQuery->forOrganizationOrPlatform($organizationId);
        }
        $baseCoupon = clone $couponQuery;

        $discountQuery = Transaction::query()->whereNotNull('coupon_id');
        if ($organizationId !== null) {
            $discountQuery->where(function ($q) use ($organizationId) {
                $q->whereHas('trip', function ($tripQuery) use ($organizationId) {
                    $tripQuery->forOrganization($organizationId);
                })->orWhereHas('driver', function ($driverQuery) use ($organizationId) {
                    $driverQuery->forOrganization($organizationId);
                });
            });
        }

        return [
            'total' => $couponQuery->count(),
            'active' => (clone $baseCoupon)->where('is_active', true)->count(),
            'inactive' => (clone $baseCoupon)->where('is_active', false)->count(),
            'total_used' => (clone $baseCoupon)->sum('used_count'),
            'total_discount_amount' => (float) $discountQuery->sum('discount_amount'),
        ];
    }

    /**
     * Get revenue statistics.
     *
     * @return array<string, mixed>
     */
    private function getRevenueStatistics(?int $organizationId = null): array
    {
        $today = Carbon::today();
        $thisMonth = Carbon::now()->startOfMonth();
        $lastMonth = Carbon::now()->subMonth()->startOfMonth();
        $lastMonthEnd = Carbon::now()->subMonth()->endOfMonth();

        $completedTransactions = Transaction::query()
            ->where('status', TransactionStatus::Completed)
            ->where('type', TransactionType::Payment);

        // Scope revenue-related transactions by organization if needed
        if ($organizationId !== null) {
            $completedTransactions->where(function ($q) use ($organizationId) {
                $q->whereHas('trip', function ($tripQuery) use ($organizationId) {
                    $tripQuery->forOrganization($organizationId);
                })->orWhereHas('driver', function ($driverQuery) use ($organizationId) {
                    $driverQuery->forOrganization($organizationId);
                });
            });
        }

        $completedBase = clone $completedTransactions;

        $platformFeesQuery = Transaction::query()->where('status', TransactionStatus::Completed);
        $driverEarningsQuery = Transaction::query()->where('status', TransactionStatus::Completed);
        $discountsQuery = Transaction::query()
            ->whereNotNull('coupon_id')
            ->where('status', TransactionStatus::Completed);

        if ($organizationId !== null) {
            foreach ([$platformFeesQuery, $driverEarningsQuery, $discountsQuery] as $q) {
                $q->where(function ($sub) use ($organizationId) {
                    $sub->whereHas('trip', function ($tripQuery) use ($organizationId) {
                        $tripQuery->forOrganization($organizationId);
                    })->orWhereHas('driver', function ($driverQuery) use ($organizationId) {
                        $driverQuery->forOrganization($organizationId);
                    });
                });
            }
        }

        return [
            'total_revenue' => (float) $completedBase->sum('final_amount'),
            'total_platform_fees' => (float) $platformFeesQuery->sum('platform_fee_amount'),
            'total_driver_earnings' => (float) $driverEarningsQuery->sum('driver_earnings'),
            'total_discounts' => (float) $discountsQuery->sum('discount_amount'),
            'today' => [
                'revenue' => (float) (clone $completedTransactions)->whereDate('processed_at', $today)
                    ->sum('final_amount'),
                'transactions' => (clone $completedTransactions)->whereDate('processed_at', $today)->count(),
            ],
            'this_month' => [
                'revenue' => (float) (clone $completedTransactions)->where('processed_at', '>=', $thisMonth)
                    ->sum('final_amount'),
                'transactions' => (clone $completedTransactions)->where('processed_at', '>=', $thisMonth)->count(),
            ],
            'last_month' => [
                'revenue' => (float) (clone $completedTransactions)
                    ->whereBetween('processed_at', [$lastMonth, $lastMonthEnd])
                    ->sum('final_amount'),
                'transactions' => (clone $completedTransactions)
                    ->whereBetween('processed_at', [$lastMonth, $lastMonthEnd])
                    ->count(),
            ],
        ];
    }

    /**
     * Get store statistics (products & orders).
     *
     * @return array<string, mixed>
     */
    private function getStoreStatistics(?int $organizationId = null): array
    {
        $today = Carbon::today();
        $thisMonth = Carbon::now()->startOfMonth();

        $productQuery = Product::query();
        // Products are currently global (no organization scoping)

        $orderQuery = Order::query();
        if ($organizationId !== null) {
            // Scope orders by organization via user
            $orderQuery->whereHas('user', function ($userQuery) use ($organizationId) {
                $userQuery->forOrganization($organizationId);
            });
        }
        $orderBase = clone $orderQuery;

        return [
            'products' => [
                'total' => $productQuery->count(),
                'active' => (clone $productQuery)->where('is_active', true)->count(),
                'inactive' => (clone $productQuery)->where('is_active', false)->count(),
            ],
            'orders' => [
                'total' => $orderQuery->count(),
                'by_status' => [
                    'pending' => (clone $orderBase)->where('status', OrderStatus::Pending)->count(),
                    'confirmed' => (clone $orderBase)->where('status', OrderStatus::Confirmed)->count(),
                    'processing' => (clone $orderBase)->where('status', OrderStatus::Processing)->count(),
                    'completed' => (clone $orderBase)->where('status', OrderStatus::Completed)->count(),
                    'cancelled' => (clone $orderBase)->where('status', OrderStatus::Cancelled)->count(),
                ],
                'today' => (clone $orderBase)->whereDate('created_at', $today)->count(),
                'this_month' => (clone $orderBase)->where('created_at', '>=', $thisMonth)->count(),
                'total_amount' => (float) (clone $orderBase)->whereIn('status', [
                    OrderStatus::Pending,
                    OrderStatus::Confirmed,
                    OrderStatus::Processing,
                    OrderStatus::Completed,
                ])->sum('total_amount'),
            ],
        ];
    }
}
