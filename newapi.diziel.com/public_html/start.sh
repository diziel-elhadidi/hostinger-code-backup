#!/bin/bash

# Quick start script
export PATH="/opt/alt/alt-nodejs20/root/usr/bin:$PATH"

cd /home/u306458086/domains/newapi.diziel.com/public_html

# Check if PM2 is installed
if ! command -v pm2 &> /dev/null; then
    npm install -g pm2
fi

# Start with PM2
pm2 start ecosystem.config.js
pm2 save

echo "Application started!"
pm2 status


