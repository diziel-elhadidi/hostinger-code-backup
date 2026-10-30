<?php

namespace App\Http\Controllers\Payment;

use App\Helpers\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Resources\Payment\TransactionCollection;
use App\Http\Resources\Payment\TransactionResource;
use App\Models\Transaction;
use App\Models\Trip;
use App\Services\Payment\TransactionService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use OpenApi\Attributes as OA;

#[OA\Tag(name: 'Transactions', description: 'Transaction management endpoints')]
class TransactionController extends Controller
{
    public function __construct(
        private readonly TransactionService $transactionService
    ) {}

    #[OA\Get(
        path: '/transactions',
        summary: 'Get user transactions',
        description: 'Retrieve paginated list of transactions. Users see their payment transactions. Drivers see their earnings transactions. Supports filtering by type, status, date range, and trip_id.',
        tags: ['Transactions'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(name: 'type', in: 'query', required: false, description: 'Filter by transaction type', schema: new OA\Schema(type: 'string', enum: ['payment', 'refund'], example: 'payment')),
            new OA\Parameter(name: 'status', in: 'query', required: false, description: 'Filter by transaction status', schema: new OA\Schema(type: 'string', enum: ['pending', 'processing', 'completed', 'failed', 'refunded'], example: 'completed')),
            new OA\Parameter(name: 'date_from', in: 'query', required: false, description: 'Filter from date (YYYY-MM-DD)', schema: new OA\Schema(type: 'string', format: 'date', example: '2025-01-01')),
            new OA\Parameter(name: 'date_to', in: 'query', required: false, description: 'Filter to date (YYYY-MM-DD)', schema: new OA\Schema(type: 'string', format: 'date', example: '2025-01-31')),
            new OA\Parameter(name: 'trip_id', in: 'query', required: false, description: 'Filter by trip ID', schema: new OA\Schema(type: 'integer', example: 1)),
            new OA\Parameter(name: 'limit', in: 'query', required: false, description: 'Items per page', schema: new OA\Schema(type: 'integer', example: 15)),
            new OA\Parameter(name: 'page', in: 'query', required: false, description: 'Page number', schema: new OA\Schema(type: 'integer', example: 1)),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Transactions retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Transactions retrieved successfully'),
                        new OA\Property(property: 'data', type: 'array', items: new OA\Items(ref: '#/components/schemas/Transaction')),
                    ]
                )
            ),
        ]
    )]
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $filters = $request->only(['type', 'status', 'date_from', 'date_to', 'trip_id']);
        $perPage = $request->get('limit', 15);

        if ($user->isDriver() && $user->driver) {
            $transactions = $this->transactionService->getDriverTransactions(
                $user->driver,
                $filters,
                (int) $perPage
            );
        } else {
            $transactions = $this->transactionService->getUserTransactions(
                $user,
                $filters,
                (int) $perPage
            );
        }

        return ApiResponse::success(
            new TransactionCollection($transactions),
            'Transactions retrieved successfully'
        );
    }

    #[OA\Get(
        path: '/transactions/{id}',
        summary: 'Get transaction details',
        tags: ['Transactions'],
        security: [['session' => []]],
        responses: [
            new OA\Response(response: 200, description: 'Transaction retrieved successfully'),
            new OA\Response(response: 404, description: 'Transaction not found'),
        ]
    )]
    public function show(Transaction $transaction, Request $request): JsonResponse
    {
        $user = $request->user();

        // Verify user has access to this transaction
        if ($user->isUser() && $transaction->user_id !== $user->id) {
            return ApiResponse::error('Unauthorized access to transaction', 403);
        }

        if ($user->isDriver() && $user->driver && $transaction->driver_id !== $user->driver->id) {
            return ApiResponse::error('Unauthorized access to transaction', 403);
        }

        // SuperAdmins can view all transactions
        if (! $user->isSuperAdmin() && $transaction->user_id !== $user->id &&
            ($transaction->driver_id !== ($user->driver?->id))) {
            return ApiResponse::error('Unauthorized access to transaction', 403);
        }

        // getById() already eager loads relationships, no need to load again
        $transaction = $this->transactionService->getById($transaction->id);

        return ApiResponse::success(
            new TransactionResource($transaction),
            'Transaction retrieved successfully'
        );
    }

    #[OA\Get(
        path: '/trips/{trip}/transaction',
        summary: 'Get transaction for trip',
        tags: ['Transactions'],
        security: [['session' => []]],
        responses: [
            new OA\Response(response: 200, description: 'Transaction retrieved successfully'),
            new OA\Response(response: 404, description: 'Transaction not found'),
        ]
    )]
    public function getTripTransaction(Trip $trip, Request $request): JsonResponse
    {
        $user = $request->user();

        // Verify user has access to this trip
        if ($user->isUser() && $trip->user_id !== $user->id) {
            return ApiResponse::error('Unauthorized access to trip', 403);
        }

        if ($user->isDriver() && $user->driver && $trip->accepted_driver_id !== $user->driver->id) {
            return ApiResponse::error('Unauthorized access to trip', 403);
        }

        // SuperAdmins can view all trips
        if (! $user->isSuperAdmin() && $trip->user_id !== $user->id &&
            ($trip->accepted_driver_id !== ($user->driver?->id))) {
            return ApiResponse::error('Unauthorized access to trip', 403);
        }

        if (! $trip->primaryTransaction) {
            return ApiResponse::error('No transaction found for this trip', 404);
        }

        // getById() already eager loads relationships, no need to load again
        $transaction = $this->transactionService->getById($trip->primaryTransaction->id);

        return ApiResponse::success(
            new TransactionResource($transaction),
            'Transaction retrieved successfully'
        );
    }

    #[OA\Post(
        path: '/transactions/{id}/retry',
        summary: 'Retry failed payment',
        tags: ['Transactions'],
        security: [['session' => []]],
        responses: [
            new OA\Response(response: 200, description: 'Payment retry initiated'),
        ]
    )]
    public function retry(Transaction $transaction, Request $request): JsonResponse
    {
        $user = $request->user();

        // Verify user has access to this transaction
        if ($user->isUser() && $transaction->user_id !== $user->id) {
            return ApiResponse::error('Unauthorized access to transaction', 403);
        }

        if ($user->isDriver() && $user->driver && $transaction->driver_id !== $user->driver->id) {
            return ApiResponse::error('Unauthorized access to transaction', 403);
        }

        // SuperAdmins can retry all transactions
        if (! $user->isSuperAdmin() && $transaction->user_id !== $user->id &&
            ($transaction->driver_id !== ($user->driver?->id))) {
            return ApiResponse::error('Unauthorized access to transaction', 403);
        }

        $newTransaction = $this->transactionService->retryPayment($transaction);

        return ApiResponse::success(
            new TransactionResource($newTransaction),
            'Payment retry initiated'
        );
    }
}
