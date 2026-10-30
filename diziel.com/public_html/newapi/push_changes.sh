#!/bin/bash

# Script to push all changes to the repository
# Usage: ./push_changes.sh "commit message"

cd "$(dirname "$0")"

# Check if commit message is provided
if [ -z "$1" ]; then
    echo "Usage: ./push_changes.sh \"commit message\""
    exit 1
fi

COMMIT_MESSAGE="$1"

echo "📦 Adding all changes..."
git add .

echo "💾 Committing changes..."
git commit -m "$COMMIT_MESSAGE"

echo "🚀 Pushing to origin/main..."
git push origin main

if [ $? -eq 0 ]; then
    echo "✅ Successfully pushed to repository!"
else
    echo "❌ Error pushing to repository"
    exit 1
fi
