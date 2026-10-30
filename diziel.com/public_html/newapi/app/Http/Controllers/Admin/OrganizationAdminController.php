<?php

namespace App\Http\Controllers\Admin;

use App\Enums\UserType;
use App\Helpers\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\IndexOrganizationAdminsRequest;
use App\Http\Requests\Admin\StoreOrganizationAdminRequest;
use App\Http\Resources\OrganizationAdminResource;
use App\Models\User;
use App\Services\User\UserService;
use Illuminate\Http\JsonResponse;
use OpenApi\Attributes as OA;

class OrganizationAdminController extends Controller
{
    public function __construct(
        private readonly UserService $userService
    ) {}

    #[OA\Get(
        path: '/admin/organization-admins',
        operationId: 'adminOrganizationAdminsIndex',
        summary: 'قائمة أدمن الداشبورد للمنظمة',
        description: <<<'MD'
Paginated list of users with type **`admin`** for one organization.

**status:** `all` (default) — active and blocked; `active` — not blocked only; `blocked` — soft-deleted only.

**organization_id:** SuperAdmin **required**. Organization staff: **omit** (prohibited); scope is the caller's organization.

**Block / unblock:** `DELETE` (soft delete) and `POST .../restore`.
MD
        ,
        tags: ['Organization admins'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'Accept-Language',
                in: 'header',
                required: false,
                description: 'Language preference (en or ar). Can also use ?locale=en or ?locale=ar.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')
            ),
            new OA\Parameter(
                name: 'locale',
                in: 'query',
                required: false,
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar'], example: 'en')
            ),
            new OA\Parameter(
                name: 'organization_id',
                in: 'query',
                required: false,
                description: '**SuperAdmin:** required. **Organization staff:** must omit (422 if sent).',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
            new OA\Parameter(
                name: 'status',
                in: 'query',
                required: false,
                description: '`all` = النشطون والمحظورون (افتراضي)؛ `active` = غير محظور فقط؛ `blocked` = محذوف ناعمًا فقط.',
                schema: new OA\Schema(type: 'string', enum: ['active', 'blocked', 'all'], example: 'all')
            ),
            new OA\Parameter(
                name: 'search',
                in: 'query',
                required: false,
                schema: new OA\Schema(type: 'string', example: 'ahmed')
            ),
            new OA\Parameter(
                name: 'page',
                in: 'query',
                required: false,
                schema: new OA\Schema(type: 'integer', example: 1, minimum: 1)
            ),
            new OA\Parameter(
                name: 'per_page',
                in: 'query',
                required: false,
                schema: new OA\Schema(type: 'integer', example: 15, minimum: 1, maximum: 100)
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Paginated organization admins',
                content: new OA\JsonContent(
                    type: 'object',
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Organization admins retrieved successfully.'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/OrganizationAdminsListData'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated — session cookie required'),
            new OA\Response(response: 403, description: 'Forbidden — caller has no admin access'),
            new OA\Response(
                response: 422,
                description: 'Validation error (e.g. SuperAdmin omitted `organization_id`, or org staff sent `organization_id`, invalid `status`)',
                content: new OA\JsonContent(ref: '#/components/schemas/ApiValidationError')
            ),
        ]
    )]
    public function index(IndexOrganizationAdminsRequest $request): JsonResponse
    {
        $data = $request->validated();
        $organizationId = $request->user()?->organizationScopeId();
        if ($organizationId === null && $request->user()?->isSuperAdmin()) {
            $organizationId = isset($data['organization_id']) ? (int) $data['organization_id'] : null;
        }

        $perPage = (int) ($data['per_page'] ?? 15);
        $page = (int) ($data['page'] ?? 1);
        $status = $data['status'] ?? 'all';
        $search = $data['search'] ?? null;

        $paginator = $this->userService->paginateOrganizationAdmins(
            (int) $organizationId,
            $perPage,
            $page,
            $status,
            $search
        );

        return ApiResponse::success([
            'organization_admins' => OrganizationAdminResource::collection($paginator->items()),
            'pagination' => [
                'current_page' => $paginator->currentPage(),
                'last_page' => $paginator->lastPage(),
                'per_page' => $paginator->perPage(),
                'total' => $paginator->total(),
            ],
        ], 'messages.organization_admins_retrieved_successfully');
    }

    #[OA\Post(
        path: '/admin/organization-admins',
        operationId: 'adminOrganizationAdminsStore',
        summary: 'إضافة أدمن داشبورد للمنظمة',
        description: <<<'MD'
Creates a dashboard user with type **`admin`** linked to an organization.

**Login:** `POST /auth/login` with `phone` + `password` (session cookie).

**Who can call:** Any user with admin access (`superAdmin`, or organization staff: `tenantAdmin` / `admin`).

**organization_id:**
- **Organization staff** — omit; the new user is assigned to the caller's organization. Sending this field returns **422** (prohibited).
- **SuperAdmin** — **required**; target organization ID.

**role_ids:** optional; each role must belong to the same organization (not platform template roles).

**Content-Type:** `multipart/form-data` (supports optional `photo` file).
MD
        ,
        tags: ['Organization admins'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'Accept-Language',
                in: 'header',
                required: false,
                description: 'Language preference (en or ar). Can also use ?locale=en or ?locale=ar.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')
            ),
            new OA\Parameter(
                name: 'locale',
                in: 'query',
                required: false,
                description: 'Overrides Accept-Language when set.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar'], example: 'en')
            ),
        ],
        requestBody: new OA\RequestBody(
            required: true,
            description: 'Use **multipart/form-data**. Repeat `role_ids` for multiple IDs (e.g. `role_ids[]=1&role_ids[]=2`) or indexed keys.',
            content: [
                new OA\MediaType(
                    mediaType: 'multipart/form-data',
                    schema: new OA\Schema(ref: '#/components/schemas/StoreOrganizationAdminRequest'),
                    encoding: [
                        new OA\Encoding(property: 'role_ids', style: 'form', explode: true),
                        new OA\Encoding(property: 'photo', contentType: 'image/jpeg, image/png, image/gif, image/webp'),
                    ]
                ),
            ]
        ),
        responses: [
            new OA\Response(
                response: 201,
                description: 'Created; `data.type` is `admin`, `blocked` is false',
                content: new OA\JsonContent(ref: '#/components/schemas/OrganizationAdminSuccessEnvelope')
            ),
            new OA\Response(response: 401, description: 'Unauthenticated — session cookie required'),
            new OA\Response(response: 403, description: 'Forbidden — not an admin user'),
            new OA\Response(
                response: 422,
                description: 'Validation error (e.g. duplicate phone/email, wrong organization_id, roles from another org, or organization_id sent by org staff)',
                content: new OA\JsonContent(ref: '#/components/schemas/ApiValidationError')
            ),
        ]
    )]
    public function store(StoreOrganizationAdminRequest $request): JsonResponse
    {
        $data = $request->validated();
        $photo = $request->file('photo');

        $organizationId = $request->user()?->organizationScopeId();
        if ($organizationId === null && $request->user()?->isSuperAdmin()) {
            $organizationId = isset($data['organization_id']) ? (int) $data['organization_id'] : null;
        }
        unset($data['organization_id']);

        $data['type'] = UserType::Admin;

        $user = $this->userService->create($data, $photo, $organizationId);
        $user->load('roles');

        return ApiResponse::created(
            new OrganizationAdminResource($user),
            trans('messages.user_created_successfully')
        );
    }

    #[OA\Delete(
        path: '/admin/organization-admins/{organizationAdmin}',
        operationId: 'adminOrganizationAdminsDestroy',
        summary: 'حظر أدمن داشبورد (soft delete)',
        description: 'Soft-deletes the user (`blocked`). Idempotent conflict returns 422 if already blocked.',
        tags: ['Organization admins'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'organizationAdmin',
                in: 'path',
                required: true,
                description: 'User id (`users.id`). Must be `type` = `admin`. Route binding uses `withTrashed` so blocked users can be referenced. Org staff: same `organization_id` only.',
                schema: new OA\Schema(type: 'integer', example: 42)
            ),
            new OA\Parameter(
                name: 'Accept-Language',
                in: 'header',
                required: false,
                description: 'Language preference (en or ar).',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')
            ),
            new OA\Parameter(
                name: 'locale',
                in: 'query',
                required: false,
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar'], example: 'en')
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Soft-deleted (blocked). `data.blocked` = true',
                content: new OA\JsonContent(ref: '#/components/schemas/OrganizationAdminSuccessEnvelope')
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden'),
            new OA\Response(response: 404, description: 'Not found, not type admin, or different organization (for org staff)'),
            new OA\Response(
                response: 422,
                description: 'Already blocked (`organization_admin` error key)',
                content: new OA\JsonContent(ref: '#/components/schemas/ApiValidationError')
            ),
        ]
    )]
    public function destroy(User $organizationAdmin): JsonResponse
    {
        if ($organizationAdmin->trashed()) {
            return ApiResponse::validationError([
                'organization_admin' => [trans('messages.organization_admin_already_blocked')],
            ]);
        }

        $organizationAdmin->blocked_by = auth()->id();
        $organizationAdmin->save();
        $organizationAdmin->delete();

        return ApiResponse::success(
            new OrganizationAdminResource($organizationAdmin->load('roles')),
            'messages.organization_admin_blocked_successfully'
        );
    }

    #[OA\Post(
        path: '/admin/organization-admins/{organizationAdmin}/restore',
        operationId: 'adminOrganizationAdminsRestore',
        summary: 'إلغاء حظر أدمن داشبورد',
        description: 'Restores a soft-deleted organization admin.',
        tags: ['Organization admins'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'organizationAdmin',
                in: 'path',
                required: true,
                description: 'User id (`users.id`) of a **blocked** (`soft-deleted`) org admin. Same scoping rules as DELETE.',
                schema: new OA\Schema(type: 'integer', example: 42)
            ),
            new OA\Parameter(
                name: 'Accept-Language',
                in: 'header',
                required: false,
                description: 'Language preference (en or ar).',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')
            ),
            new OA\Parameter(
                name: 'locale',
                in: 'query',
                required: false,
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar'], example: 'en')
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Restored (unblocked). `data.blocked` = false',
                content: new OA\JsonContent(ref: '#/components/schemas/OrganizationAdminSuccessEnvelope')
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden'),
            new OA\Response(response: 404, description: 'Not found, not type admin, or different organization (for org staff)'),
            new OA\Response(
                response: 422,
                description: 'User is not blocked (`organization_admin` error key)',
                content: new OA\JsonContent(ref: '#/components/schemas/ApiValidationError')
            ),
        ]
    )]
    public function restore(User $organizationAdmin): JsonResponse
    {
        if (! $organizationAdmin->trashed()) {
            return ApiResponse::validationError([
                'organization_admin' => [trans('messages.organization_admin_not_blocked')],
            ]);
        }

        // If blocked by a platform SuperAdmin, only SuperAdmins can unblock
        $caller = auth()->user();
        if (! $caller->isSuperAdmin() && $organizationAdmin->wasBlockedBySuperAdmin()) {
            return ApiResponse::error(
                trans('messages.cannot_unblock_blocked_by_superadmin'),
                null,
                403
            );
        }

        $organizationAdmin->restore();
        $organizationAdmin->update(['blocked_by' => null]);
        $organizationAdmin->load('roles');

        return ApiResponse::success(
            new OrganizationAdminResource($organizationAdmin),
            'messages.organization_admin_restored_successfully'
        );
    }
}
