# Jeeteak Backend API

Backend API for Jeeteak application deployed on newapi.diziel.com

## Setup Instructions

### 1. Clone Repository
```bash
cd /home/u306458086/domains/newapi.diziel.com/public_html
git clone https://github.com/nadermamdouh068/jeeteak-Backend.git .
```

### 2. Install Dependencies
```bash
export PATH="/opt/alt/alt-nodejs20/root/usr/bin:$PATH"
npm install
```

### 3. Configure Environment
```bash
cp .env.example .env
# Edit .env with your actual configuration
```

### 4. Deploy
```bash
chmod +x deploy.sh
./deploy.sh
```

## Manual Deployment

### Using PM2
```bash
export PATH="/opt/alt/alt-nodejs20/root/usr/bin:$PATH"
pm2 start ecosystem.config.js
pm2 save
pm2 startup
```

### Using Node directly
```bash
export PATH="/opt/alt/alt-nodejs20/root/usr/bin:$PATH"
node server.js
```

## Environment Variables

- `NODE_ENV`: production
- `PORT`: 3000
- `DB_HOST`: 95.179.165.50
- `DB_PORT`: 3306
- `DB_USER`: admin
- `DB_PASSWORD`: gN}Y5E-yq!E7
- `DB_NAME`: jeeteak
- `JWT_SECRET`: Your JWT secret key
- `API_URL`: https://newapi.diziel.com

## PM2 Commands

- Start: `pm2 start ecosystem.config.js`
- Stop: `pm2 stop jeeteak-api`
- Restart: `pm2 restart jeeteak-api`
- Status: `pm2 status`
- Logs: `pm2 logs jeeteak-api`

## Notes

- Make sure Node.js 20 is in your PATH
- The application runs on port 3000
- Apache .htaccess redirects requests to Node.js
- Logs are stored in ./logs directory


