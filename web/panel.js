/**
 * Casino Bot Web Panel - Main Server (MongoDB-ONLY)
 * 
 * Production-grade web dashboard with:
 * - Discord OAuth2 authentication
 * - Real-time WebSocket updates
 * - Security-first architecture
 * - MongoDB persistence (REQUIRED)
 */

const express = require('express');
const http = require('http');
const path = require('path');

// Database
const db = require('./db');

// Auth & Session
const { createSessionMiddleware, ensureCsrfToken } = require('./auth/session');

// Middleware
const { createSecurityMiddleware, errorHandler, requestLogger } = require('./middleware/security');
const { generalLimiter } = require('./middleware/rateLimiter');

// Routes
const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/user');
const adminRoutes = require('./routes/admin');
const usersRoutes = require('./routes/users');
const guildsRoutes = require('./routes/guilds');
const shopRoutes = require('./routes/shop');

// Bot client accessor
const botClientAccessor = require('./botClient');

// WebSocket
const socketManager = require('./sockets');

// State
let app = null;
let server = null;
let sessionMiddleware = null;
let botClient = null;

/**
 * Initialize the web panel
 * MongoDB connection is REQUIRED - panel will not start without it
 * 
 * @param {Object} config - Configuration
 * @param {Object} config.client - Discord client
 * @param {number} config.port - Port number
 */
async function init(config) {
  const port = config.port || parseInt(process.env.WEB_PANEL_PORT) || 3000;
  botClient = config.client;
  
  // Set the client in the accessor for routes to use
  botClientAccessor.setClient(config.client);

  console.log('🌐 Starting web panel (MongoDB-ONLY mode)...');

  // Connect to MongoDB - THIS IS REQUIRED
  try {
    await db.connect();
    console.log('✅ Web panel connected to MongoDB');
  } catch (error) {
    console.error('❌ FATAL: Web panel cannot start without MongoDB:', error.message);
    throw new Error('MongoDB connection required for web panel');
  }

  // Create Express app
  app = express();
  server = http.createServer(app);

  // Trust proxy (for rate limiting behind reverse proxy)
  app.set('trust proxy', 1);

  // Security middleware
  app.use(createSecurityMiddleware());

  // Request logging
  app.use(requestLogger);

  // Body parsers
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  // Session middleware
  sessionMiddleware = createSessionMiddleware(process.env.MONGODB_URI);
  app.use(sessionMiddleware);
  app.use(ensureCsrfToken);

  // General rate limiting
  app.use(generalLimiter);

  // API Routes
  app.use('/api/auth', authRoutes);
  app.use('/api/user', userRoutes);
  app.use('/api/users', usersRoutes);
  app.use('/api', userRoutes); // Also mount at /api for /api/leaderboard
  app.use('/api/admin', adminRoutes);
  app.use('/api/guilds', guildsRoutes);
  app.use('/api/admin/shop', shopRoutes);

  // Health check (public) - includes stats for homepage
  app.get('/api/health', async (req, res) => {
    // Get user count from database if available
    let userCount = 0;
    let gamesPlayed = 0;
    
    try {
      const Balance = require('./models/Balance');
      userCount = await Balance.countDocuments();
      
      // Estimate games played (could add actual tracking later)
      const Transaction = require('./models/Transaction');
      gamesPlayed = await Transaction.countDocuments({ type: { $in: ['game_win', 'game_loss'] } });
    } catch (e) {
      // Ignore errors, use defaults
    }
    
    res.json({
      status: 'ok',
      uptime: process.uptime(),
      database: db.getStatus().connected ? 'connected' : 'disconnected',
      websocket: socketManager.getOnlineCount(),
      timestamp: new Date().toISOString(),
      // Stats for homepage
      servers: botClient?.guilds?.cache?.size || 0,
      users: userCount || (botClient?.guilds?.cache?.reduce((acc, g) => acc + g.memberCount, 0) || 0),
      gamesPlayed: gamesPlayed || 0,
      // Bot info for invite link
      botClientId: botClient?.user?.id || process.env.DISCORD_CLIENT_ID || null,
      botName: botClient?.user?.username || 'Casino Bot'
    });
  });

  // Bot status (authenticated)
  app.get('/api/status', (req, res) => {
    if (!req.session?.user) {
      return res.status(401).json({ error: 'Not authenticated' });
    }

    const uptime = process.uptime();
    const hours = Math.floor(uptime / 3600);
    const minutes = Math.floor((uptime % 3600) / 60);

    res.json({
      uptime: `${hours}h ${minutes}m`,
      uptimeSeconds: uptime,
      servers: botClient?.guilds?.cache?.size || 0,
      onlineUsers: socketManager.getOnlineCount(),
      memoryMB: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
      database: db.getStatus()
    });
  });

  // Serve frontend static files
  const clientPath = path.join(__dirname, 'client', 'dist');
  app.use(express.static(clientPath));

  // SPA fallback - serve index.html for all non-API routes
  // Express 5 uses path-to-regexp v8 which requires named wildcards
  app.get('/{*splat}', (req, res, next) => {
    // Skip API routes
    if (req.path.startsWith('/api/')) {
      return next();
    }

    const indexPath = path.join(clientPath, 'index.html');

    // Check if built frontend exists
    const fs = require('fs');
    if (fs.existsSync(indexPath)) {
      res.sendFile(indexPath);
    } else {
      // Fallback: serve basic HTML
      res.send(getDevHTML());
    }
  });

  // 404 handler for API
  app.use('/api', (req, res) => {
    res.status(404).json({ error: 'Endpoint not found' });
  });

  // Error handler
  app.use(errorHandler);

  // Initialize WebSocket
  socketManager.init(server, sessionMiddleware);

  // Connect UserResolver events to WebSocket for real-time user sync
  try {
    const userResolver = require('../services/UserResolver');
    
    // When bot updates a user, emit to all connected clients
    userResolver.on('user:updated', (userData) => {
      socketManager.emitUserUpdate(userData);
    });

    // When bulk users are updated
    userResolver.on('users:bulk-updated', (data) => {
      console.log(`[WebPanel] Bulk user update: ${data.count} users`);
    });

    // When users are missing (need bot sync)
    userResolver.on('user:missing', (discordId) => {
      console.log(`[WebPanel] Missing user requested: ${discordId}`);
      // Could trigger bot fetch here if needed
    });

    console.log('✅ UserResolver events connected to WebSocket');
  } catch (error) {
    console.error('Failed to connect UserResolver events:', error.message);
  }

  // Start server
  server.listen(port, () => {
    console.log(`✅ Web panel running at http://localhost:${port}`);
    console.log(`   OAuth callback: ${process.env.DISCORD_REDIRECT_URI || 'Not configured'}`);
  });

  return { app, server };
}

/**
 * Development HTML when frontend not built
 */
function getDevHTML() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Casino Bot Dashboard</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { 
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      background: linear-gradient(135deg, #1a1a2e 0%, #16213e 100%);
      color: #fff;
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 2rem;
    }
    .container { max-width: 600px; text-align: center; }
    h1 { 
      font-size: 2.5rem;
      margin-bottom: 1rem;
      background: linear-gradient(90deg, #ffd700, #ff6b6b);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
    }
    p { color: #aaa; margin-bottom: 2rem; line-height: 1.6; }
    .btn {
      display: inline-block;
      padding: 1rem 2rem;
      background: #5865F2;
      color: white;
      text-decoration: none;
      border-radius: 8px;
      font-weight: 600;
      transition: transform 0.2s, box-shadow 0.2s;
    }
    .btn:hover {
      transform: translateY(-2px);
      box-shadow: 0 4px 20px rgba(88, 101, 242, 0.4);
    }
    .card {
      background: rgba(255,255,255,0.1);
      border-radius: 12px;
      padding: 1.5rem;
      margin: 2rem 0;
      backdrop-filter: blur(10px);
    }
    .stats { display: flex; justify-content: center; gap: 2rem; flex-wrap: wrap; }
    .stat { text-align: center; }
    .stat-value { font-size: 2rem; font-weight: bold; color: #4ade80; }
    .stat-label { font-size: 0.9rem; color: #888; }
    .status { 
      display: inline-block;
      padding: 0.25rem 0.75rem;
      background: #22c55e;
      border-radius: 999px;
      font-size: 0.8rem;
      margin-bottom: 1rem;
    }
  </style>
</head>
<body>
  <div class="container">
    <span class="status">🟢 Online</span>
    <h1>🎰 Casino Bot</h1>
    <p>Web dashboard for your Discord casino bot. Login with Discord to view your balance, stats, and leaderboards.</p>
    
    <a href="/api/auth/discord" class="btn">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" style="vertical-align: middle; margin-right: 8px;">
        <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515a.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0a12.64 12.64 0 0 0-.617-1.25a.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057a19.9 19.9 0 0 0 5.993 3.03a.078.078 0 0 0 .084-.028a14.09 14.09 0 0 0 1.226-1.994a.076.076 0 0 0-.041-.106a13.107 13.107 0 0 1-1.872-.892a.077.077 0 0 1-.008-.128a10.2 10.2 0 0 0 .372-.292a.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127a12.299 12.299 0 0 1-1.873.892a.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028a19.839 19.839 0 0 0 6.002-3.03a.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419c0-1.333.956-2.419 2.157-2.419c1.21 0 2.176 1.096 2.157 2.42c0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419c0-1.333.955-2.419 2.157-2.419c1.21 0 2.176 1.096 2.157 2.42c0 1.333-.946 2.418-2.157 2.418z"/>
      </svg>
      Login with Discord
    </a>
    
    <div class="card">
      <div class="stats" id="stats">
        <div class="stat">
          <div class="stat-value" id="uptime">--</div>
          <div class="stat-label">Uptime</div>
        </div>
        <div class="stat">
          <div class="stat-value" id="servers">--</div>
          <div class="stat-label">Servers</div>
        </div>
        <div class="stat">
          <div class="stat-value" id="online">--</div>
          <div class="stat-label">Online</div>
        </div>
      </div>
    </div>
    
    <p style="font-size: 0.8rem; color: #666;">
      Frontend not built. Run <code style="background: rgba(255,255,255,0.1); padding: 0.2rem 0.5rem; border-radius: 4px;">npm run build:client</code> to build the full dashboard.
    </p>
  </div>
  
  <script>
    fetch('/api/health')
      .then(r => r.json())
      .then(data => {
        const h = Math.floor(data.uptime / 3600);
        const m = Math.floor((data.uptime % 3600) / 60);
        document.getElementById('uptime').textContent = h + 'h ' + m + 'm';
        document.getElementById('online').textContent = data.websocket || 0;
      });
    
    fetch('/api/status')
      .then(r => r.json())
      .then(data => {
        if (data.servers !== undefined) {
          document.getElementById('servers').textContent = data.servers;
        }
      })
      .catch(() => {
        document.getElementById('servers').textContent = '-';
      });
  </script>
</body>
</html>`;
}

/**
 * Stop the web panel
 */
async function stop() {
  if (server) {
    server.close();
    server = null;
    console.log('🌐 Web panel stopped');
  }

  await db.disconnect();
}

/**
 * Get socket manager for external use
 */
function getSocketManager() {
  return socketManager;
}

/**
 * Check if panel is running
 */
function isRunning() {
  return server !== null;
}

module.exports = {
  init,
  stop,
  isRunning,
  getSocketManager
};
