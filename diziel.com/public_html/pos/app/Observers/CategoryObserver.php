<?php

namespace App\Observers;

use App\Models\Category;
use Illuminate\Support\Facades\Cache;

class CategoryObserver
{
    public function created(Category $category): void
    {
        $this->clearCache($category);
    }

    public function updated(Category $category): void
    {
        $this->clearCache($category);
    }

    public function deleted(Category $category): void
    {
        $this->clearCache($category);
    }

    public function restored(Category $category): void
    {
        $this->clearCache($category);
    }

    private function clearCache(Category $category): void
    {
        Cache::forget("categories.tree.{$category->vendor_id}");
    }
}
