/**
 * Casino Bot Web Panel
 * 
 * Basic admin web interface for the casino bot.
 * Provides endpoints for viewing balances, leaderboards, and toggling settings.
 * 
 * Features:
 * - View all user balances
 * - View leaderboard
 * - Toggle games on/off
 * - Set min/max bets
 * - API authentication via secret key
 */

const express = require('express');
const path = require('path');

// Default configuration
const DEFAULT_PORT = 3000;
const API_SECRET = process.env.WEB_PANEL_SECRET || 'casino-admin-secret';

let app = null;
let server = null;
let botClient = null;
let userData = null;
let saveDataFn = null;

/**
 * Initialize the web panel
 * @param {object} config - Configuration object
 * @param {object} config.client - Discord client
 * @param {object} config.userData - User data object
 * @param {function} config.saveData - Save function
 * @param {number} config.port - Port number (default: 3000)
 */
function init(config) {
    botClient = config.client;
    userData = config.userData;
    saveDataFn = config.saveData;

    const port = config.port || DEFAULT_PORT;

    app = express();
    app.use(express.json());
    app.use(express.static(path.join(__dirname, 'public')));

    // Authentication middleware
    const authMiddleware = (req, res, next) => {
        const secret = req.headers['x-api-secret'] || req.query.secret;
        if (secret !== API_SECRET) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        next();
    };

    // ============================================
    // PUBLIC ENDPOINTS
    // ============================================

    // Health check
    app.get('/api/health', (req, res) => {
        res.json({
            status: 'ok',
            uptime: process.uptime(),
            timestamp: new Date().toISOString()
        });
    });

    // ============================================
    // AUTHENTICATED ENDPOINTS
    // ============================================

    // Get bot status
    app.get('/api/status', authMiddleware, (req, res) => {
        const uptime = process.uptime();
        const hours = Math.floor(uptime / 3600);
        const minutes = Math.floor((uptime % 3600) / 60);

        res.json({
            uptime: `${hours}h ${minutes}m`,
            servers: botClient?.guilds?.cache?.size || 0,
            users: Object.keys(userData || {}).filter(k => k !== 'serverSettings').length,
            memoryMB: Math.round(process.memoryUsage().heapUsed / 1024 / 1024)
        });
    });

    // Get all balances
    app.get('/api/balances', authMiddleware, (req, res) => {
        const limit = parseInt(req.query.limit) || 50;

        const balances = Object.entries(userData || {})
            .filter(([id]) => id !== 'serverSettings' && /^\d+$/.test(id))
            .map(([userId, data]) => ({
                userId,
                cash: data.cash || 0,
                bank: data.bank || 0,
                total: (data.cash || 0) + (data.bank || 0)
            }))
            .sort((a, b) => b.total - a.total)
            .slice(0, limit);

        res.json({ count: balances.length, balances });
    });

    // Get specific user balance
    app.get('/api/balance/:userId', authMiddleware, (req, res) => {
        const { userId } = req.params;
        const data = userData?.[userId];

        if (!data) {
            return res.status(404).json({ error: 'User not found' });
        }

        res.json({
            userId,
            cash: data.cash || 0,
            bank: data.bank || 0,
            total: (data.cash || 0) + (data.bank || 0),
            wins: data.wins || {}
        });
    });

    // Get leaderboard
    app.get('/api/leaderboard', authMiddleware, (req, res) => {
        const limit = parseInt(req.query.limit) || 10;
        const type = req.query.type || 'money';

        let leaderboard;

        if (type === 'money') {
            leaderboard = Object.entries(userData || {})
                .filter(([id]) => id !== 'serverSettings' && /^\d+$/.test(id))
                .map(([userId, data]) => ({
                    userId,
                    value: (data.cash || 0) + (data.bank || 0)
                }))
                .sort((a, b) => b.value - a.value)
                .slice(0, limit)
                .map((entry, i) => ({ rank: i + 1, ...entry }));
        } else {
            // Game-specific wins leaderboard
            leaderboard = Object.entries(userData || {})
                .filter(([id]) => id !== 'serverSettings' && /^\d+$/.test(id))
                .map(([userId, data]) => ({
                    userId,
                    value: data.wins?.[type] || 0
                }))
                .filter(entry => entry.value > 0)
                .sort((a, b) => b.value - a.value)
                .slice(0, limit)
                .map((entry, i) => ({ rank: i + 1, ...entry }));
        }

        res.json({ type, count: leaderboard.length, leaderboard });
    });

    // Get server settings
    app.get('/api/servers', authMiddleware, (req, res) => {
        const servers = [];

        botClient?.guilds?.cache?.forEach(guild => {
            const settings = userData?.serverSettings?.[guild.id] || {};
            servers.push({
                id: guild.id,
                name: guild.name,
                memberCount: guild.memberCount,
                settings: {
                    minBet: settings.minBet || 0,
                    maxBet: settings.maxBet || null,
                    gamesPaused: settings.gamesPaused || false
                }
            });
        });

        res.json({ count: servers.length, servers });
    });

    // Update server settings
    app.post('/api/servers/:serverId/settings', authMiddleware, (req, res) => {
        const { serverId } = req.params;
        const { minBet, maxBet, gamesPaused } = req.body;

        if (!userData.serverSettings) userData.serverSettings = {};
        if (!userData.serverSettings[serverId]) userData.serverSettings[serverId] = {};

        const settings = userData.serverSettings[serverId];

        if (minBet !== undefined) settings.minBet = parseInt(minBet) || 0;
        if (maxBet !== undefined) settings.maxBet = maxBet ? parseInt(maxBet) : null;
        if (gamesPaused !== undefined) settings.gamesPaused = !!gamesPaused;

        saveDataFn();

        res.json({ success: true, settings });
    });

    // Add money to user
    app.post('/api/balance/:userId/add', authMiddleware, (req, res) => {
        const { userId } = req.params;
        const { amount } = req.body;

        if (!amount || isNaN(amount)) {
            return res.status(400).json({ error: 'Invalid amount' });
        }

        if (!userData[userId]) {
            userData[userId] = { cash: 1000, bank: 0 };
        }

        userData[userId].cash += parseInt(amount);
        saveDataFn();

        res.json({
            success: true,
            newBalance: {
                cash: userData[userId].cash,
                bank: userData[userId].bank
            }
        });
    });

    // Reset user balance
    app.post('/api/balance/:userId/reset', authMiddleware, (req, res) => {
        const { userId } = req.params;

        userData[userId] = { cash: 1000, bank: 0 };
        saveDataFn();

        res.json({ success: true, message: 'Balance reset to default' });
    });

    // Simple HTML dashboard
    app.get('/', (req, res) => {
        res.send(`
<!DOCTYPE html>
<html>
<head>
  <title>Casino Bot Admin</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { 
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      background: linear-gradient(135deg, #1a1a2e 0%, #16213e 100%);
      color: #fff;
      min-height: 100vh;
      padding: 2rem;
    }
    h1 { 
      text-align: center; 
      margin-bottom: 2rem;
      background: linear-gradient(90deg, #ffd700, #ff6b6b);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
    }
    .card {
      background: rgba(255,255,255,0.1);
      border-radius: 12px;
      padding: 1.5rem;
      margin-bottom: 1rem;
      backdrop-filter: blur(10px);
    }
    .card h2 { 
      margin-bottom: 1rem; 
      color: #ffd700;
    }
    .stat { 
      display: inline-block; 
      margin-right: 2rem;
      padding: 0.5rem 1rem;
      background: rgba(0,0,0,0.3);
      border-radius: 8px;
    }
    .stat-value { 
      font-size: 1.5rem; 
      font-weight: bold;
      color: #4ade80;
    }
    .stat-label { 
      font-size: 0.8rem; 
      color: #aaa;
    }
    #status { color: #4ade80; }
    .endpoint {
      background: rgba(0,0,0,0.3);
      padding: 0.5rem 1rem;
      border-radius: 6px;
      margin: 0.5rem 0;
      font-family: monospace;
    }
    .method { 
      color: #4ade80; 
      font-weight: bold;
    }
    .auth-note {
      color: #ff6b6b;
      font-size: 0.9rem;
      margin-top: 1rem;
    }
  </style>
</head>
<body>
  <h1>🎰 Casino Bot Admin Panel</h1>
  
  <div class="card">
    <h2>📊 Status</h2>
    <div id="status">Loading...</div>
  </div>
  
  <div class="card">
    <h2>🔗 API Endpoints</h2>
    <div class="endpoint"><span class="method">GET</span> /api/health</div>
    <div class="endpoint"><span class="method">GET</span> /api/status</div>
    <div class="endpoint"><span class="method">GET</span> /api/balances</div>
    <div class="endpoint"><span class="method">GET</span> /api/balance/:userId</div>
    <div class="endpoint"><span class="method">GET</span> /api/leaderboard</div>
    <div class="endpoint"><span class="method">GET</span> /api/servers</div>
    <div class="endpoint"><span class="method">POST</span> /api/servers/:id/settings</div>
    <div class="endpoint"><span class="method">POST</span> /api/balance/:userId/add</div>
    <div class="endpoint"><span class="method">POST</span> /api/balance/:userId/reset</div>
    <p class="auth-note">⚠️ Most endpoints require X-Api-Secret header</p>
  </div>
  
  <script>
    fetch('/api/health')
      .then(r => r.json())
      .then(data => {
        const h = Math.floor(data.uptime / 3600);
        const m = Math.floor((data.uptime % 3600) / 60);
        document.getElementById('status').innerHTML = \`
          <div class="stat"><span class="stat-value">✅</span><br><span class="stat-label">Status</span></div>
          <div class="stat"><span class="stat-value">\${h}h \${m}m</span><br><span class="stat-label">Uptime</span></div>
        \`;
      })
      .catch(() => {
        document.getElementById('status').innerHTML = '<span style="color:#ff6b6b">❌ Error</span>';
      });
  </script>
</body>
</html>
    `);
    });

    // Start server
    server = app.listen(port, () => {
        console.log(`🌐 Web panel running at http://localhost:${port}`);
    });

    return { app, server };
}

/**
 * Stop the web panel
 */
function stop() {
    if (server) {
        server.close();
        server = null;
        console.log('🌐 Web panel stopped');
    }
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
    isRunning
};
