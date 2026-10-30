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
     * @return array<string, mixed>
     */
    public function getAllStatistics(): array
    {
        return [
            'users' => $this->getUserStatistics(),
            'drivers' => $this->getDriverStatistics(),
            'trips' => $this->getTripStatistics(),
            'vehicles' => $this->getVehicleStatistics(),
            'transactions' => $this->getTransactionStatistics(),
            'notifications' => $this->getNotificationStatistics(),
            'complaints' => $this->getComplaintStatistics(),
            'ratings' => $this->getRatingStatistics(),
            'coupons' => $this->getCouponStatistics(),
            'revenue' => $this->getRevenueStatistics(),
            'store' => $this->getStoreStatistics(),
        ];
    }

    /**
     * Get user statistics.
     *
     * @return array<string, mixed>
     */
    private function getUserStatistics(): array
    {
        $today = Carbon::today();
        $thisMonth = Carbon::now()->startOfMonth();

        return [
            'total' => User::count(),
            'by_type' => [
                'users' => User::where('type', UserType::User)->count(),
                'drivers' => User::where('type', UserType::Driver)->count(),
                'super_admins' => User::where('type', UserType::SuperAdmin)->count(),
            ],
            'new_today' => User::whereDate('created_at', $today)->count(),
            'new_this_month' => User::where('created_at', '>=', $thisMonth)->count(),
            'with_fcm_token' => User::whereNotNull('fcm_token')->count(),
        ];
    }

    /**
     * Get driver statistics.
     *
     * @return array<string, mixed>
     */
    private function getDriverStatistics(): array
    {
        return [
            'total' => Driver::count(),
            'by_status' => [
                'pending' => Driver::where('status', DriverStatus::Pending)->count(),
                'verified' => Driver::where('status', DriverStatus::Verified)->count(),
                'rejected' => Driver::where('status', DriverStatus::Rejected)->count(),
                'suspended' => Driver::where('status', DriverStatus::Suspended)->count(),
            ],
            'by_availability' => [
                'available' => Driver::where('availability_status', AvailabilityStatus::Available)->count(),
                'busy' => Driver::where('availability_status', AvailabilityStatus::Busy)->count(),
                'offline' => Driver::where('availability_status', AvailabilityStatus::Offline)->count(),
            ],
            'online' => Driver::whereIn('availability_status', [
                AvailabilityStatus::Available,
                AvailabilityStatus::Busy,
            ])->count(),
            'total_rides' => Driver::sum('total_rides'),
            'completed_rides' => Driver::sum('completed_rides'),
            'cancelled_rides' => Driver::sum('cancelled_rides'),
            'total_earnings' => (float) Driver::sum('total_earnings'),
            'average_rating' => (float) Driver::avg('rating') ?? 0,
        ];
    }

    /**
     * Get trip statistics.
     *
     * @return array<string, mixed>
     */
    private function getTripStatistics(): array
    {
        $today = Carbon::today();
        $thisMonth = Carbon::now()->startOfMonth();

        return [
            'total' => Trip::count(),
            'by_status' => [
                'pending' => Trip::where('status', TripStatus::Pending)->count(),
                'accepted' => Trip::where('status', TripStatus::Accepted)->count(),
                'started' => Trip::where('status', TripStatus::Started)->count(),
                'completed' => Trip::where('status', TripStatus::Completed)->count(),
                'cancelled' => Trip::where('status', TripStatus::Cancelled)->count(),
            ],
            'today' => [
                'total' => Trip::whereDate('created_at', $today)->count(),
                'completed' => Trip::where('status', TripStatus::Completed)
                    ->whereDate('completed_at', $today)->count(),
            ],
            'this_month' => [
                'total' => Trip::where('created_at', '>=', $thisMonth)->count(),
                'completed' => Trip::where('status', TripStatus::Completed)
                    ->where('completed_at', '>=', $thisMonth)->count(),
            ],
            'total_base_price' => (float) Trip::sum('base_price'),
        ];
    }

    /**
     * Get vehicle statistics.
     *
     * @return array<string, mixed>
     */
    private function getVehicleStatistics(): array
    {
        return [
            'total' => Vehicle::count(),
            'by_status' => [
                'active' => Vehicle::where('status', VehicleStatus::Active)->count(),
                'inactive' => Vehicle::where('status', VehicleStatus::Inactive)->count(),
                'maintenance' => Vehicle::where('status', VehicleStatus::Maintenance)->count(),
                'suspended' => Vehicle::where('status', VehicleStatus::Suspended)->count(),
            ],
            'verified' => Vehicle::where('verification_status', VerificationStatus::Verified->value)->count(),
            'pending_verification' => Vehicle::where('verification_status', VerificationStatus::Pending->value)->count(),
            'primary_vehicles' => Vehicle::where('is_primary', true)->count(),
        ];
    }

    /**
     * Get transaction statistics.
     *
     * @return array<string, mixed>
     */
    private function getTransactionStatistics(): array
    {
        $today = Carbon::today();
        $thisMonth = Carbon::now()->startOfMonth();

        return [
            'total' => Transaction::count(),
            'by_status' => [
                'pending' => Transaction::where('status', TransactionStatus::Pending)->count(),
                'processing' => Transaction::where('status', TransactionStatus::Processing)->count(),
                'completed' => Transaction::where('status', TransactionStatus::Completed)->count(),
                'failed' => Transaction::where('status', TransactionStatus::Failed)->count(),
                'cancelled' => Transaction::where('status', TransactionStatus::Cancelled)->count(),
                'refunded' => Transaction::where('status', TransactionStatus::Refunded)->count(),
            ],
            'by_type' => [
                'payment' => Transaction::where('type', TransactionType::Payment)->count(),
                'refund' => Transaction::where('type', TransactionType::Refund)->count(),
                'withdrawal' => Transaction::where('type', TransactionType::Withdrawal)->count(),
                'deposit' => Transaction::where('type', TransactionType::Deposit)->count(),
                'commission' => Transaction::where('type', TransactionType::Commission)->count(),
            ],
            'today' => [
                'total' => Transaction::whereDate('created_at', $today)->count(),
                'completed' => Transaction::where('status', TransactionStatus::Completed)
                    ->whereDate('processed_at', $today)->count(),
            ],
            'this_month' => [
                'total' => Transaction::where('created_at', '>=', $thisMonth)->count(),
                'completed' => Transaction::where('status', TransactionStatus::Completed)
                    ->where('processed_at', '>=', $thisMonth)->count(),
            ],
        ];
    }

    /**
     * Get notification statistics.
     *
     * @return array<string, mixed>
     */
    private function getNotificationStatistics(): array
    {
        $totalSent = Notification::sum('sent_count');
        $totalRecipients = Notification::sum('total_count');
        $successRate = $totalRecipients > 0 ? ($totalSent / $totalRecipients) * 100 : 0;

        return [
            'total_notifications' => Notification::count(),
            'total_sent' => $totalSent,
            'total_recipients' => $totalRecipients,
            'success_rate' => round($successRate, 2),
            'failed_count' => $totalRecipients - $totalSent,
            'by_target_type' => [
                'user' => Notification::where('target_type', 'user')->count(),
                'driver' => Notification::where('target_type', 'driver')->count(),
                'all_users' => Notification::where('target_type', 'all_users')->count(),
                'all_drivers' => Notification::where('target_type', 'all_drivers')->count(),
            ],
        ];
    }

    /**
     * Get complaint statistics.
     *
     * @return array<string, mixed>
     */
    private function getComplaintStatistics(): array
    {
        return [
            'total' => Complaint::count(),
            'pending' => Complaint::where('status', ComplaintStatus::Pending)->count(),
            'resolved' => Complaint::where('status', ComplaintStatus::Resolved)->count(),
            'by_type' => [
                'trip' => Complaint::where('complaintable_type', 'Trip')->count(),
                'driver' => Complaint::where('complaintable_type', 'Driver')->count(),
                'user' => Complaint::where('complaintable_type', 'User')->count(),
                'general' => Complaint::whereNull('complaintable_type')->count(),
            ],
        ];
    }

    /**
     * Get rating statistics.
     *
     * @return array<string, mixed>
     */
    private function getRatingStatistics(): array
    {
        return [
            'total_ratings' => TripRating::count(),
            'average_overall_rating' => (float) TripRating::avg('overall_rating') ?? 0,
            'average_punctuality' => (float) TripRating::avg('punctuality_rating') ?? 0,
            'average_service' => (float) TripRating::avg('service_rating') ?? 0,
            'average_cleanliness' => (float) TripRating::avg('cleanliness_rating') ?? 0,
            'average_communication' => (float) TripRating::avg('communication_rating') ?? 0,
            'average_safety' => (float) TripRating::avg('safety_rating') ?? 0,
            'average_courtesy' => (float) TripRating::avg('courtesy_rating') ?? 0,
            'with_reviews' => TripRating::whereNotNull('review_text')->count(),
        ];
    }

    /**
     * Get coupon statistics.
     *
     * @return array<string, mixed>
     */
    private function getCouponStatistics(): array
    {
        return [
            'total' => Coupon::count(),
            'active' => Coupon::where('is_active', true)->count(),
            'inactive' => Coupon::where('is_active', false)->count(),
            'total_used' => Coupon::sum('used_count'),
            'total_discount_amount' => (float) Transaction::whereNotNull('coupon_id')
                ->sum('discount_amount'),
        ];
    }

    /**
     * Get revenue statistics.
     *
     * @return array<string, mixed>
     */
    private function getRevenueStatistics(): array
    {
        $today = Carbon::today();
        $thisMonth = Carbon::now()->startOfMonth();
        $lastMonth = Carbon::now()->subMonth()->startOfMonth();
        $lastMonthEnd = Carbon::now()->subMonth()->endOfMonth();

        $completedTransactions = Transaction::where('status', TransactionStatus::Completed)
            ->where('type', TransactionType::Payment);

        return [
            'total_revenue' => (float) $completedTransactions->sum('final_amount'),
            'total_platform_fees' => (float) Transaction::where('status', TransactionStatus::Completed)
                ->sum('platform_fee_amount'),
            'total_driver_earnings' => (float) Transaction::where('status', TransactionStatus::Completed)
                ->sum('driver_earnings'),
            'total_discounts' => (float) Transaction::whereNotNull('coupon_id')
                ->where('status', TransactionStatus::Completed)
                ->sum('discount_amount'),
            'today' => [
                'revenue' => (float) $completedTransactions->whereDate('processed_at', $today)
                    ->sum('final_amount'),
                'transactions' => $completedTransactions->whereDate('processed_at', $today)->count(),
            ],
            'this_month' => [
                'revenue' => (float) $completedTransactions->where('processed_at', '>=', $thisMonth)
                    ->sum('final_amount'),
                'transactions' => $completedTransactions->where('processed_at', '>=', $thisMonth)->count(),
            ],
            'last_month' => [
                'revenue' => (float) $completedTransactions
                    ->whereBetween('processed_at', [$lastMonth, $lastMonthEnd])
                    ->sum('final_amount'),
                'transactions' => $completedTransactions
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
    private function getStoreStatistics(): array
    {
        $today = Carbon::today();
        $thisMonth = Carbon::now()->startOfMonth();

        return [
            'products' => [
                'total' => Product::count(),
                'active' => Product::where('is_active', true)->count(),
                'inactive' => Product::where('is_active', false)->count(),
            ],
            'orders' => [
                'total' => Order::count(),
                'by_status' => [
                    'pending' => Order::where('status', OrderStatus::Pending)->count(),
                    'confirmed' => Order::where('status', OrderStatus::Confirmed)->count(),
                    'processing' => Order::where('status', OrderStatus::Processing)->count(),
                    'completed' => Order::where('status', OrderStatus::Completed)->count(),
                    'cancelled' => Order::where('status', OrderStatus::Cancelled)->count(),
                ],
                'today' => Order::whereDate('created_at', $today)->count(),
                'this_month' => Order::where('created_at', '>=', $thisMonth)->count(),
                'total_amount' => (float) Order::whereIn('status', [
                    OrderStatus::Pending,
                    OrderStatus::Confirmed,
                    OrderStatus::Processing,
                    OrderStatus::Completed,
                ])->sum('total_amount'),
            ],
        ];
    }
}
