<?php

namespace App\Rules;

use App\Models\Category;
use Closure;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Support\Collection;

class MaxCategoryDepth implements ValidationRule
{
    public function __construct(
        private readonly string $vendorId,
        private readonly int    $maxDepth = 3,
        private readonly ?string $movingCategoryId = null,
    ) {}

    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        if ($value === null) {
            return;
        }

        $parentDepth   = $this->getAncestorDepth($value);
        $subtreeHeight = $this->movingCategoryId
            ? $this->getSubtreeHeight($this->movingCategoryId)
            : 0;

        // new position depth + any descendants that come with it
        $requiredDepth = $parentDepth + 1 + $subtreeHeight;

        if ($requiredDepth > $this->maxDepth) {
            $fail("Category nesting cannot exceed {$this->maxDepth} levels deep.");
        }
    }

    /**
     * Walk up the parent chain and return how deep the given category sits.
     * Root categories return 1. Each ancestor adds 1.
     */
    private function getAncestorDepth(string $categoryId): int
    {
        $depth    = 1;
        $parentId = $categoryId;

        while ($parentId !== null) {
            $category = Category::where('vendor_id', $this->vendorId)
                ->where('id', $parentId)
                ->value('parent_id');

            if ($category === null) {
                break;
            }

            $depth++;
            $parentId = $category;
        }

        return $depth;
    }

    /**
     * Return the max number of levels below this category.
     * A leaf node returns 0. One level of children returns 1, etc.
     * Loads all vendor categories once to avoid N+1.
     */
    private function getSubtreeHeight(string $categoryId): int
    {
        $grouped = Category::where('vendor_id', $this->vendorId)
            ->select('id', 'parent_id')
            ->get()
            ->groupBy('parent_id');

        return $this->calculateHeight($grouped, $categoryId);
    }

    private function calculateHeight(Collection $grouped, string $categoryId): int
    {
        $children = $grouped->get($categoryId, collect());

        if ($children->isEmpty()) {
            return 0;
        }

        return 1 + $children->map(
            fn ($child) => $this->calculateHeight($grouped, $child->id)
        )->max();
    }
}
