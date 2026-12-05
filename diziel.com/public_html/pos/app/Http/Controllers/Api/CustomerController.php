<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Customer\StoreCustomerRequest;
use App\Http\Requests\Customer\UpdateCustomerRequest;
use App\Http\Resources\CustomerResource;
use App\Models\Customer;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class CustomerController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        $vendorId = $request->user()->vendor_id;

        $customers = Customer::withCount('orders')
            ->withMax('orders', 'created_at')
            ->where('vendor_id', $vendorId)
            ->when($request->search, function ($q, $search) {
                $q->where(function ($q) use ($search) {
                    $q->where('name', 'like', "%{$search}%")
                      ->orWhere('phone', 'like', "%{$search}%")
                      ->orWhere('email', 'like', "%{$search}%");
                });
            })
            ->when($request->has('is_active'), fn ($q) => $q->where('is_active', $request->boolean('is_active')))
            ->orderBy('name')
            ->paginate($request->integer('per_page', 20));

        return CustomerResource::collection($customers);
    }

    public function show(Request $request, string $customer): CustomerResource|JsonResponse
    {
        $customer = Customer::withCount('orders')
            ->withMax('orders', 'created_at')
            ->where('vendor_id', $request->user()->vendor_id)
            ->find($customer);

        if (! $customer) {
            return response()->json(['message' => 'Customer not found.', 'code' => 'not_found'], 404);
        }

        // Load last 10 orders as a named relation alias via eager load
        $customer->setRelation(
            'recentOrders',
            $customer->orders()->orderByDesc('created_at')->limit(10)->get()
        );

        return new CustomerResource($customer);
    }

    public function store(StoreCustomerRequest $request): CustomerResource
    {
        $customer = Customer::create(
            array_merge($request->validated(), ['vendor_id' => $request->user()->vendor_id])
        );

        return new CustomerResource($customer);
    }

    public function update(UpdateCustomerRequest $request, string $customer): CustomerResource|JsonResponse
    {
        $customer = Customer::where('vendor_id', $request->user()->vendor_id)->find($customer);

        if (! $customer) {
            return response()->json(['message' => 'Customer not found.', 'code' => 'not_found'], 404);
        }

        $customer->update($request->validated());

        return new CustomerResource($customer);
    }

    public function destroy(Request $request, string $customer): JsonResponse
    {
        $customer = Customer::withCount('orders')
            ->where('vendor_id', $request->user()->vendor_id)
            ->find($customer);

        if (! $customer) {
            return response()->json(['message' => 'Customer not found.', 'code' => 'not_found'], 404);
        }

        $customer->delete();

        return response()->json(['data' => null, 'message' => 'Customer deleted.']);
    }
}
