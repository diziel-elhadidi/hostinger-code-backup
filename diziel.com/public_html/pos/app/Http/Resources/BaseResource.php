<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Base resource that enforces the standard response envelope:
 *   single  →  { data: {...},   message: "Success." }
 *   paged   →  { data: [...], meta: {...}, message: "Success." }  (no 'links' key)
 */
class BaseResource extends JsonResource
{
    /** Adds message to single-resource responses. */
    public function with(Request $request): array
    {
        return ['message' => 'Success.'];
    }

    /**
     * Strip the 'links' pagination block and replace meta with the four fields
     * Flutter / the spec needs, then inject 'message'.
     */
    public function paginationInformation(Request $request, array $paginated, array $default): array
    {
        return [
            'meta' => [
                'current_page' => $default['meta']['current_page'],
                'last_page'    => $default['meta']['last_page'],
                'per_page'     => $default['meta']['per_page'],
                'total'        => $default['meta']['total'],
            ],
            'message' => 'Success.',
        ];
    }
}
