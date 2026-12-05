<?php

namespace App\Http\Controllers\Store;

use App\Helpers\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Requests\Store\StoreProductRequest;
use App\Http\Requests\Store\UpdateProductRequest;
use App\Http\Resources\Store\ProductCollection;
use App\Http\Resources\Store\ProductResource;
use App\Models\Product;
use App\Services\Store\ProductService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use OpenApi\Attributes as OA;

#[OA\Tag(name: 'Products', description: 'Store product management')]
class ProductController extends Controller
{
    public function __construct(
        private readonly ProductService $productService
    ) {}

    #[OA\Get(
        path: '/products',
        summary: 'Get active products',
        description: 'Retrieve a list of active products. Public endpoint.',
        tags: ['Products'],
        parameters: [
            new OA\Parameter(name: 'Accept-Language', in: 'header', required: false, schema: new OA\Schema(type: 'string', enum: ['en', 'ar'])),
            new OA\Parameter(name: 'locale', in: 'query', required: false, schema: new OA\Schema(type: 'string', enum: ['en', 'ar'])),
        ],
        responses: [
            new OA\Response(response: 200, description: 'Products retrieved successfully', content: new OA\JsonContent(properties: [
                new OA\Property(property: 'success', type: 'boolean', example: true),
                new OA\Property(property: 'message', type: 'string'),
                new OA\Property(property: 'data', type: 'object', properties: [
                    new OA\Property(property: 'data', type: 'array', items: new OA\Items(ref: '#/components/schemas/Product')),
                ]),
            ])),
        ]
    )]
    public function index(): JsonResponse
    {
        $products = $this->productService->getActiveProducts();

        return ApiResponse::success(
            ProductCollection::make($products),
            __('messages.products_retrieved_successfully')
        );
    }

    #[OA\Get(
        path: '/admin/products',
        summary: 'Get all products (Admin)',
        tags: ['Products'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(name: 'limit', in: 'query', required: false, schema: new OA\Schema(type: 'integer', example: 15)),
            new OA\Parameter(name: 'page', in: 'query', required: false, schema: new OA\Schema(type: 'integer', example: 1)),
            new OA\Parameter(name: 'name_ar', in: 'query', required: false, schema: new OA\Schema(type: 'string'), description: 'Filter by Arabic name'),
            new OA\Parameter(name: 'name_en', in: 'query', required: false, schema: new OA\Schema(type: 'string'), description: 'Filter by English name'),
            new OA\Parameter(name: 'is_active', in: 'query', required: false, schema: new OA\Schema(type: 'boolean'), description: 'Filter by active status'),
        ],
        responses: [
            new OA\Response(response: 200, description: 'Products retrieved successfully'),
            new OA\Response(response: 403, description: 'Forbidden'),
        ]
    )]
    public function adminIndex(Request $request): JsonResponse
    {
        $perPage = $request->get('limit', 15);
        $products = $this->productService->getAll((int) $perPage);

        return ApiResponse::success(
            new ProductCollection($products),
            __('messages.products_retrieved_successfully')
        );
    }

    #[OA\Post(
        path: '/admin/products',
        summary: 'Create product (Admin)',
        tags: ['Products'],
        security: [['session' => []]],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\MediaType(
                mediaType: 'multipart/form-data',
                schema: new OA\Schema(
                    required: ['name_ar', 'name_en', 'price', 'is_active'],
                    properties: [
                        new OA\Property(property: 'name_ar', type: 'string', example: 'منتج تجريبي'),
                        new OA\Property(property: 'name_en', type: 'string', example: 'Sample Product'),
                        new OA\Property(property: 'description_ar', type: 'string', nullable: true),
                        new OA\Property(property: 'description_en', type: 'string', nullable: true),
                        new OA\Property(property: 'price', type: 'number', format: 'float', example: 99.99),
                        new OA\Property(property: 'image', type: 'string', format: 'binary', nullable: true),
                        new OA\Property(property: 'is_active', type: 'boolean', example: true),
                        new OA\Property(property: 'stock_quantity', type: 'integer', nullable: true, example: 50),
                    ]
                )
            )
        ),
        responses: [
            new OA\Response(response: 201, description: 'Product created successfully'),
            new OA\Response(response: 403, description: 'Forbidden'),
            new OA\Response(response: 422, description: 'Validation failed'),
        ]
    )]
    public function store(StoreProductRequest $request): JsonResponse
    {
        $data = $request->validated();
        $data['created_by'] = $request->user()->id;
        $data['stock_quantity'] = $data['stock_quantity'] ?? 0;
        $image = $request->file('image');

        $product = $this->productService->create($data, $image);

        return ApiResponse::success(
            new ProductResource($product),
            __('messages.product_created_successfully'),
            201
        );
    }

    #[OA\Get(
        path: '/products/{id}',
        summary: 'Get product by ID',
        tags: ['Products'],
        parameters: [
            new OA\Parameter(name: 'id', in: 'path', required: true, schema: new OA\Schema(type: 'integer', example: 1)),
        ],
        responses: [
            new OA\Response(response: 200, description: 'Product retrieved successfully'),
            new OA\Response(response: 404, description: 'Product not found'),
        ]
    )]
    public function show(Product $product): JsonResponse
    {
        $user = auth()->user();
        $product = $user?->isSuperAdmin()
            ? $this->productService->getById($product->id)
            : $this->productService->getActiveById($product->id);

        return ApiResponse::success(
            new ProductResource($product),
            __('messages.product_retrieved_successfully')
        );
    }

    #[OA\Put(
        path: '/admin/products/{id}',
        summary: 'Update product (Admin)',
        tags: ['Products'],
        security: [['session' => []]],
        parameters: [new OA\Parameter(name: 'id', in: 'path', required: true, schema: new OA\Schema(type: 'integer'))],
        requestBody: new OA\RequestBody(content: new OA\JsonContent(
            properties: [
                new OA\Property(property: 'name_ar', type: 'string'),
                new OA\Property(property: 'name_en', type: 'string'),
                new OA\Property(property: 'description_ar', type: 'string', nullable: true),
                new OA\Property(property: 'description_en', type: 'string', nullable: true),
                new OA\Property(property: 'price', type: 'number', format: 'float'),
                new OA\Property(property: 'is_active', type: 'boolean'),
                new OA\Property(property: 'stock_quantity', type: 'integer', nullable: true),
                new OA\Property(property: 'remove_image', type: 'boolean', nullable: true),
            ]
        )),
        responses: [
            new OA\Response(response: 200, description: 'Product updated successfully'),
            new OA\Response(response: 403, description: 'Forbidden'),
            new OA\Response(response: 404, description: 'Product not found'),
        ]
    )]
    public function update(UpdateProductRequest $request, Product $product): JsonResponse
    {
        $data = $request->validated();
        $image = $request->file('image');

        $product = $this->productService->update($product, $data, $image);

        return ApiResponse::success(
            new ProductResource($product),
            __('messages.product_updated_successfully')
        );
    }

    #[OA\Delete(
        path: '/admin/products/{id}',
        summary: 'Delete product (Admin)',
        tags: ['Products'],
        security: [['session' => []]],
        parameters: [new OA\Parameter(name: 'id', in: 'path', required: true, schema: new OA\Schema(type: 'integer'))],
        responses: [
            new OA\Response(response: 200, description: 'Product deleted successfully'),
            new OA\Response(response: 403, description: 'Forbidden'),
            new OA\Response(response: 404, description: 'Product not found'),
        ]
    )]
    public function destroy(Product $product): JsonResponse
    {
        $this->productService->delete($product);

        return ApiResponse::success(null, __('messages.product_deleted_successfully'));
    }
}
