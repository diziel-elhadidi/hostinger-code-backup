<?php

namespace App\Http\Controllers\Swimmer;

use App\Helpers\ApiResponse;
use App\Http\Controllers\Controller;
use App\Imports\SwimmersImport;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Maatwebsite\Excel\Facades\Excel;
use OpenApi\Attributes as OA;

class SwimmerController extends Controller
{
    /**
     * Import swimmers from Excel file
     *
     * @param Request $request
     * @return JsonResponse
     */
    #[OA\Post(
        path: '/swimmers/import',
        summary: 'Import swimmers from Excel file',
        description: 'Import swimmers from an Excel file (xlsx, xls, or csv format). Maximum file size is 10MB. Returns the number of successfully imported rows and any failures with error details. Authenticated users only.',
        tags: ['Swimmers'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'Accept-Language',
                in: 'header',
                required: false,
                description: 'Language preference (en or ar). Can also use ?locale=en or ?locale=ar query parameter.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')
            ),
            new OA\Parameter(
                name: 'locale',
                in: 'query',
                required: false,
                description: 'Language preference (en or ar). Takes precedence over Accept-Language header.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar'], example: 'en')
            ),
        ],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\MediaType(
                mediaType: 'multipart/form-data',
                schema: new OA\Schema(
                    required: ['file'],
                    properties: [
                        new OA\Property(
                            property: 'file',
                            type: 'string',
                            format: 'binary',
                            description: 'Excel file (xlsx, xls, or csv) with maximum size of 10MB'
                        ),
                    ]
                )
            )
        ),
        responses: [
            new OA\Response(
                response: 200,
                description: 'Swimmers imported successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Swimmers imported successfully'),
                        new OA\Property(
                            property: 'data',
                            type: 'object',
                            properties: [
                                new OA\Property(property: 'imported', type: 'integer', example: 50, description: 'Number of successfully imported rows'),
                                new OA\Property(property: 'failed', type: 'integer', example: 2, description: 'Number of failed rows'),
                                new OA\Property(
                                    property: 'failures',
                                    type: 'array',
                                    items: new OA\Items(
                                        type: 'object',
                                        properties: [
                                            new OA\Property(property: 'row', type: 'integer', example: 5),
                                            new OA\Property(property: 'errors', type: 'array', items: new OA\Items(type: 'string')),
                                            new OA\Property(property: 'values', type: 'array', items: new OA\Items(type: 'string')),
                                        ]
                                    ),
                                    description: 'Array of failed rows with error details'
                                ),
                            ]
                        ),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated - Session cookie required'),
            new OA\Response(response: 422, description: 'Validation error - Invalid file format or size'),
            new OA\Response(response: 500, description: 'Server error during import'),
        ]
    )]
    public function import(Request $request): JsonResponse
    {
        $request->validate([
            'file' => 'required|file|mimes:xlsx,xls,csv|max:10240', // 10MB max
        ]);

        try {
            $file = $request->file('file');
            
            $import = new SwimmersImport();
            Excel::import($import, $file);

            $imported = $import->getRowCount() ?? 0;
            $failures = $import->failures();

            $response = [
                'imported' => $imported,
                'failed' => count($failures),
                'failures' => [],
            ];

            if (count($failures) > 0) {
                foreach ($failures as $failure) {
                    $response['failures'][] = [
                        'row' => $failure->row(),
                        'errors' => $failure->errors(),
                        'values' => $failure->values(),
                    ];
                }
            }

            return ApiResponse::success(
                $response,
                trans('messages.swimmers.imported_successfully', ['count' => $imported]),
                200
            );
        } catch (\Exception $e) {
            return ApiResponse::error(
                trans('messages.swimmers.import_failed', ['error' => $e->getMessage()]),
                ['error' => $e->getMessage()],
                500
            );
        }
    }
}
