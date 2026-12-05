<?php

namespace App\Http\Resources\Trip;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\ResourceCollection;

class MessageCollection extends ResourceCollection
{
    /**
     * The resource that this resource collects.
     *
     * @var string
     */
    public $collects = MessageResource::class;

    /**
     * Transform the resource collection into an array.
     *
     * @return array<int|string, mixed>
     */
    public function toArray(Request $request): array
    {
        // If the resource is a paginator, include pagination metadata
        if ($this->resource instanceof \Illuminate\Contracts\Pagination\LengthAwarePaginator) {
            $paginator = $this->resource;

            return [
                'data' => $this->collection,
                'current_page' => $paginator->currentPage(),
                'first_page_url' => $paginator->url(1),
                'from' => $paginator->firstItem(),
                'last_page' => $paginator->lastPage(),
                'last_page_url' => $paginator->url($paginator->lastPage()),
                'links' => $this->formatLinks($paginator),
                'next_page_url' => $paginator->nextPageUrl(),
                'path' => $paginator->path(),
                'per_page' => $paginator->perPage(),
                'prev_page_url' => $paginator->previousPageUrl(),
                'to' => $paginator->lastItem(),
                'total' => $paginator->total(),
            ];
        }

        // Fallback for non-paginated collections
        return [
            'data' => $this->collection,
        ];
    }

    /**
     * Format pagination links to match Laravel's standard format.
     *
     * @param  \Illuminate\Contracts\Pagination\LengthAwarePaginator  $paginator
     * @return array<int, array<string, mixed>>
     */
    private function formatLinks($paginator): array
    {
        $links = [];
        $currentPage = $paginator->currentPage();
        $lastPage = $paginator->lastPage();

        // First page link
        $links[] = [
            'url' => $currentPage > 1 ? $paginator->url(1) : null,
            'label' => '&laquo; First',
            'active' => false,
        ];

        // Previous page link
        $links[] = [
            'url' => $paginator->previousPageUrl(),
            'label' => '&lsaquo; Previous',
            'active' => false,
        ];

        // Page number links
        $start = max(1, $currentPage - 2);
        $end = min($lastPage, $currentPage + 2);

        for ($page = $start; $page <= $end; $page++) {
            $links[] = [
                'url' => $paginator->url($page),
                'label' => (string) $page,
                'active' => $page === $currentPage,
            ];
        }

        // Next page link
        $links[] = [
            'url' => $paginator->nextPageUrl(),
            'label' => 'Next &rsaquo;',
            'active' => false,
        ];

        // Last page link
        $links[] = [
            'url' => $currentPage < $lastPage ? $paginator->url($lastPage) : null,
            'label' => 'Last &raquo;',
            'active' => false,
        ];

        return $links;
    }
}
