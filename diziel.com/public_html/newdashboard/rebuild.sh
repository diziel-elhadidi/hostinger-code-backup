#!/bin/bash

echo "🔨 Building Frontend Dashboard..."
cd /home/u306458086/domains/diziel.com/public_html/newdashboard

# Check if node_modules exists
if [ ! -d "node_modules" ]; then
    echo "📦 Installing dependencies..."
    npm install
fi

# Build the project
echo "🏗️  Running build..."
npm run build

if [ $? -eq 0 ]; then
    echo "✅ Frontend build completed successfully!"
    echo "📁 Files updated in dist/ folder"
    echo "🕐 Build time: $(date)"
else
    echo "❌ Build failed! Please check the errors above."
    exit 1
fi

