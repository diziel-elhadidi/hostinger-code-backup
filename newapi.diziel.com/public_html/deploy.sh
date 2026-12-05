#!/bin/bash

# Deploy script for Jeeteak Backend
# Make sure to set Node.js path
export PATH="/opt/alt/alt-nodejs20/root/usr/bin:$PATH"

echo "Starting deployment..."

# Navigate to project directory
cd /home/u306458086/domains/newapi.diziel.com/public_html

# Install dependencies
echo "Installing dependencies..."
npm install --production

# Create .env file if it doesn't exist
if [ ! -f .env ]; then
    echo "Creating .env file from .env.example..."
    cp .env.example .env
    echo "Please update .env file with your actual configuration"
fi

# Install PM2 globally if not installed
if ! command -v pm2 &> /dev/null; then
    echo "Installing PM2..."
    npm install -g pm2
fi

# Stop existing PM2 process if running
pm2 stop jeeteak-api 2>/dev/null || true
pm2 delete jeeteak-api 2>/dev/null || true

# Start application with PM2
echo "Starting application with PM2..."
pm2 start ecosystem.config.js

# Save PM2 configuration
pm2 save

# Setup PM2 startup script
pm2 startup

echo "Deployment completed!"
echo "Application is running on https://newapi.diziel.com"
pm2 status


