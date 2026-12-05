// Basic Express server setup
// Replace this with your actual server code from the repository

const express = require('express');
const cors = require('cors');
const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// CORS Configuration - Enhanced for development
const corsOptions = {
  origin: function (origin, callback) {
    // Allow requests with no origin (like mobile apps, Postman, or curl)
    if (!origin) {
      console.log('CORS: Request with no origin - allowing');
      return callback(null, true);
    }
    
    console.log('CORS: Checking origin:', origin);
    
    // List of allowed origins
    const allowedOrigins = [
      'http://localhost:3000',
      'http://localhost:3001',
      'http://localhost:4002',
      'http://localhost:8080',
      'http://localhost:5173',
      'http://localhost:5174',
      'http://127.0.0.1:3000',
      'http://127.0.0.1:3001',
      'http://127.0.0.1:4002',
      'http://127.0.0.1:8080',
      'http://127.0.0.1:5173',
      'http://127.0.0.1:5174',
      'https://diziel.com',
      'http://diziel.com'
    ];
    
    // Check if origin is in allowed list or is localhost/127.0.0.1
    const isAllowed = allowedOrigins.includes(origin) || 
                     origin.includes('localhost') || 
                     origin.includes('127.0.0.1');
    
    if (isAllowed) {
      console.log('CORS: Origin allowed:', origin);
      callback(null, true);
    } else {
      // For development, allow all origins
      // For production, change this to: callback(new Error('Not allowed by CORS'))
      console.log('CORS: Allowing origin (dev mode):', origin);
      callback(null, true);
    }
  },
  credentials: true, // Allow cookies and authorization headers
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH', 'HEAD'],
  allowedHeaders: [
    'Origin', 
    'X-Requested-With', 
    'Content-Type', 
    'Accept', 
    'Authorization', 
    'Cache-Control',
    'X-HTTP-Method-Override'
  ],
  exposedHeaders: ['Content-Range', 'X-Content-Range'],
  maxAge: 86400, // 24 hours
  preflightContinue: false,
  optionsSuccessStatus: 200
};

// Apply CORS middleware
app.use(cors(corsOptions));

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', message: 'Jeeteak API is running' });
});

// Root route
app.get('/', (req, res) => {
  res.json({ 
    message: 'Jeeteak Backend API',
    version: '1.0.0',
    status: 'running'
  });
});

// Login endpoint (placeholder - replace with actual login logic)
app.post('/login', (req, res) => {
  console.log('Login request received:', req.body);
  res.json({ 
    success: true, 
    message: 'Login endpoint is working',
    data: req.body 
  });
});

app.get('/login', (req, res) => {
  res.json({ 
    success: true, 
    message: 'Login GET endpoint is working' 
  });
});

// Start server
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server is running on port ${PORT}`);
});

module.exports = app;


// API Routes
app.use('/api/v1', (req, res, next) => {
  // This is a placeholder - replace with your actual API routes
  res.json({ 
    message: 'API v1 endpoint',
    path: req.path,
    method: req.method
  });
});

// Auth routes
app.post('/api/v1/auth/login', (req, res) => {
  console.log('Login request received at /api/v1/auth/login:', req.body);
  res.json({ 
    success: true, 
    message: 'Login endpoint is working',
    data: req.body 
  });
});

app.get('/api/v1/auth/login', (req, res) => {
  res.json({ 
    success: true, 
    message: 'Login GET endpoint is working' 
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

