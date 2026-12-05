<?php

namespace App\Http\Controllers\Api;

use App\Exports\CategoriesExport;
use App\Exports\ProductsExport;
use App\Http\Controllers\Controller;
use App\Imports\CategoriesImport;
use App\Imports\ProductsImport;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Maatwebsite\Excel\Facades\Excel;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

class ImportExportController extends Controller
{
    public function exportProducts(Request $request): BinaryFileResponse
    {
        $templateOnly = $request->boolean('template');
        $filename = $templateOnly ? 'products-template.xlsx' : 'products-export.xlsx';

        return Excel::download(
            new ProductsExport($request->user()->vendor_id, $templateOnly),
            $filename
        );
    }

    public function exportCategories(Request $request): BinaryFileResponse
    {
        $templateOnly = $request->boolean('template');
        $filename = $templateOnly ? 'categories-template.xlsx' : 'categories-export.xlsx';

        return Excel::download(
            new CategoriesExport($request->user()->vendor_id, $templateOnly),
            $filename
        );
    }

    public function importProducts(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'file' => ['required', 'file', 'mimes:xlsx,xls,csv,txt'],
            'duplicate_mode' => ['nullable', 'in:skip,update'],
        ]);

        $import = new ProductsImport(
            $request->user()->vendor_id,
            $validated['duplicate_mode'] ?? 'skip'
        );

        Excel::import($import, $validated['file']);

        return response()->json([
            'data' => [
                'created' => $import->created,
                'updated' => $import->updated,
                'skipped' => $import->skipped,
                'failed' => $import->failed,
                'errors' => $import->errors,
            ],
            'message' => 'Products import completed.',
        ]);
    }

    public function importCategories(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'file' => ['required', 'file', 'mimes:xlsx,xls,csv,txt'],
            'duplicate_mode' => ['nullable', 'in:skip,update'],
        ]);

        $import = new CategoriesImport(
            $request->user()->vendor_id,
            $validated['duplicate_mode'] ?? 'skip'
        );

        Excel::import($import, $validated['file']);

        return response()->json([
            'data' => [
                'created' => $import->created,
                'updated' => $import->updated,
                'skipped' => $import->skipped,
                'failed' => $import->failed,
                'errors' => $import->errors,
            ],
            'message' => 'Categories import completed.',
        ]);
    }
}

