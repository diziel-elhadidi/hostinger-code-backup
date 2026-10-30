<?php

namespace App\Http\Resources\Complaint;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\ResourceCollection;

class ComplaintCollection extends ResourceCollection
{
    /**
     * The resource that this resource collects.
     *
     * @var string
     */
    public $collects = ComplaintResource::class;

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
        
        // Show up to 7 page numbers around current page
        $maxLinks = 7;
        $halfMax = floor($maxLinks / 2);
        
        // Calculate start and end page numbers
        $start = max(1, $currentPage - $halfMax);
        $end = min($lastPage, $currentPage + $halfMax);
        
        // Adjust if we're near the beginning or end
        if ($currentPage <= $halfMax) {
            $end = min($maxLinks, $lastPage);
        }
        if ($currentPage >= $lastPage - $halfMax) {
            $start = max(1, $lastPage - $maxLinks + 1);
        }
        
        // Previous page link
        $links[] = [
            'url' => $paginator->previousPageUrl(),
            'label' => 'Previous',
            'active' => false,
        ];
        
        // First page link (if not in range)
        if ($start > 1) {
            $links[] = [
                'url' => $paginator->url(1),
                'label' => '1',
                'active' => false,
            ];
            
            // Add ellipsis if there's a gap
            if ($start > 2) {
                $links[] = [
                    'url' => null,
                    'label' => '...',
                    'active' => false,
                ];
            }
        }
        
        // Page number links in range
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
            'label' => 'Next',
            'active' => false,
        ];
        
        // Last page link (if not on last page and not already shown)
        if ($currentPage < $lastPage) {
            // Add ellipsis if there's a gap
            if ($end < $lastPage - 1) {
                $links[] = [
                    'url' => null,
                    'label' => '...',
                    'active' => false,
                ];
            }
            
            if ($end < $lastPage) {
                $links[] = [
                    'url' => $paginator->url($lastPage),
                    'label' => (string) $lastPage,
                    'active' => false,
                ];
            }
        }
        
        return $links;
    }

    /**
     * Get additional data that should be returned with the resource array.
     *
     * @return array<string, mixed>
     */
    public function with(Request $request): array
    {
        // Don't add 'success' here as ApiResponse::success() already handles it
        return [];
    }
}

