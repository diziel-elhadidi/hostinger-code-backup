#!/bin/bash

echo "🧹 Clearing Laravel Cache..."
cd /home/u306458086/domains/diziel.com/public_html/newapi

# Clear all caches
php artisan optimize:clear

if [ $? -eq 0 ]; then
    echo "✅ Cache cleared successfully!"
    echo "🕐 Cleared at: $(date)"
else
    echo "❌ Cache clear failed! Please check the errors above."
    exit 1
fi

