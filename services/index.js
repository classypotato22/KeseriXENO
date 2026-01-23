/**
 * Services Index (MongoDB-ONLY)
 * 
 * Unified export of all MongoDB-backed services.
 * Bot and web panel import from here.
 * 
 * CRITICAL: MongoDB is REQUIRED. No fallbacks. No degraded mode.
 */

const database = require('./database');
const economy = require('./economy');
const users = require('./users');
const guilds = require('./guilds');
const leaderboard = require('./leaderboard');
const shop = require('./shop');
const MongoResolver = require('./MongoResolver');

/**
 * Initialize all services
 * MongoDB connection is MANDATORY - system exits if connection fails
 * 
 * Call once at application startup
 */
async function init() {
    console.log('🚀 Initializing services (MongoDB-ONLY mode)...');
    
    // Connect to MongoDB - THIS IS MANDATORY
    // If connection fails, process will exit
    try {
        await MongoResolver.connect();
    } catch (error) {
        console.error('❌ FATAL: Cannot initialize services without MongoDB');
        console.error('❌ Error:', error.message);
        process.exit(1);
    }

    // Verify connection
    if (!MongoResolver.isReady()) {
        console.error('❌ FATAL: MongoDB connection not ready');
        process.exit(1);
    }

    // Initialize economy service
    await economy.init();

    console.log('✅ All services initialized (MongoDB-ONLY)');
    console.log('📊 Database status:', MongoResolver.getStatus());
}

/**
 * Graceful shutdown
 */
async function shutdown() {
    console.log('👋 Shutting down services...');
    users.clearCache();
    guilds.clearCache();
    await MongoResolver.disconnect();
    console.log('✅ Services shutdown complete');
}

module.exports = {
    // Central resolver (preferred for new code)
    MongoResolver,
    
    // Database
    database,

    // Core services
    economy,
    users,
    guilds,
    leaderboard,
    shop,

    // Lifecycle
    init,
    shutdown
};
