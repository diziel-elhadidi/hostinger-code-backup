<?php

namespace App\Traits;

trait HandlesPagination
{
    /**
     * Get pagination parameters from request.
     *
     * Supports both 'per_page' and 'limit' parameters (limit takes precedence if both are provided).
     * Also supports 'page' parameter.
     *
     * @param  int|null  $defaultPerPage  Default items per page if not provided in request (default: 10)
     * @return array{page: int, perPage: int} Array with 'page' and 'perPage' keys
     */
    protected function getPaginationParams(?int $defaultPerPage = null): array
    {
        $page = (int) request()->get('page', 1);

        // Support both 'per_page' and 'limit' parameters (limit takes precedence if both are provided)
        $requestPerPage = request()->get('limit');
        $perPage = $requestPerPage ? (int) $requestPerPage : ($defaultPerPage ?? 10);

        return [
            'page' => $page,
            'perPage' => $perPage,
        ];
    }

    /**
     * Get the page number from request.
     *
     * @return int Page number (default: 1)
     */
    protected function getPage(): int
    {
        return (int) request()->get('page', 1);
    }

    /**
     * Get items per page from request.
     *
     * Supports both 'per_page' and 'limit' parameters (limit takes precedence).
     *
     * @param  int|null  $default  Default items per page if not provided in request (default: 10)
     * @return int Items per page
     */
    protected function getPerPage(?int $default = null): int
    {
        $requestPerPage = request()->get('limit');

        return $requestPerPage ? (int) $requestPerPage : ($default ?? 10);
    }
}
