<?php

namespace App\Traits;

trait AppliesFilters
{
    /**
     * Apply a LIKE filter on a column if the request parameter is filled.
     *
     * @param  \Illuminate\Database\Eloquent\Builder  $query
     * @param  string  $column  Column name to filter
     * @param  string|null  $requestKey  Request parameter key (defaults to column name)
     */
    protected function applyLikeFilter($query, string $column, ?string $requestKey = null): void
    {
        $requestKey = $requestKey ?? $column;

        if (request()->filled($requestKey)) {
            $value = request()->get($requestKey);
            $query->where($column, 'like', '%'.$value.'%');
        }
    }

    /**
     * Apply an exact match filter on a column if the request parameter is filled.
     *
     * @param  \Illuminate\Database\Eloquent\Builder  $query
     * @param  string  $column  Column name to filter
     * @param  string|null  $requestKey  Request parameter key (defaults to column name)
     */
    protected function applyExactFilter($query, string $column, ?string $requestKey = null): void
    {
        $requestKey = $requestKey ?? $column;

        if (request()->filled($requestKey)) {
            $value = request()->get($requestKey);
            $query->where($column, $value);
        }
    }

    /**
     * Apply a LIKE filter on a column with support for multiple request keys.
     *
     * Useful when the same filter can come from different parameter names (e.g., 'name' or 'name1').
     *
     * @param  \Illuminate\Database\Eloquent\Builder  $query
     * @param  string  $column  Column name to filter
     * @param  array<string>  $requestKeys  Array of request parameter keys to check
     */
    protected function applyLikeFilterWithMultipleKeys($query, string $column, array $requestKeys): void
    {
        foreach ($requestKeys as $key) {
            if (request()->filled($key)) {
                $value = request()->get($key);
                $query->where($column, 'like', '%'.$value.'%');

                return; // Use first found value
            }
        }
    }

    /**
     * Apply a LIKE filter on a related model's column.
     *
     * @param  \Illuminate\Database\Eloquent\Builder  $query
     * @param  string  $relation  Relation name
     * @param  string  $column  Column name on the related model
     * @param  string|null  $requestKey  Request parameter key (defaults to column name)
     */
    protected function applyLikeFilterOnRelation($query, string $relation, string $column, ?string $requestKey = null): void
    {
        $requestKey = $requestKey ?? $column;

        if (request()->filled($requestKey)) {
            $value = request()->get($requestKey);
            $query->whereHas($relation, function ($subQuery) use ($column, $value) {
                $subQuery->where($column, 'like', '%'.$value.'%');
            });
        }
    }

    /**
     * Apply a filter that checks both the model and a related model.
     *
     * Useful when a field might exist on both the main model and a related model.
     *
     * @param  \Illuminate\Database\Eloquent\Builder  $query
     * @param  string  $column  Column name to filter
     * @param  string|null  $relation  Relation name (optional)
     * @param  string|null  $requestKey  Request parameter key (defaults to column name)
     */
    protected function applyLikeFilterOnModelOrRelation($query, string $column, ?string $relation = null, ?string $requestKey = null): void
    {
        $requestKey = $requestKey ?? $column;

        if (request()->filled($requestKey)) {
            $value = request()->get($requestKey);
            $query->where(function ($q) use ($column, $value, $relation) {
                if ($relation) {
                    $q->whereHas($relation, function ($subQ) use ($column, $value) {
                        $subQ->where($column, 'like', '%'.$value.'%');
                    });
                }
                $q->orWhere($column, 'like', '%'.$value.'%');
            });
        }
    }
}
