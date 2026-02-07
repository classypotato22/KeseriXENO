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
const economyManagement = require('./economyManagement');
const chatMoneyHandler = require('./chatMoneyHandler');
const roleIncomeScheduler = require('./roleIncomeScheduler');
const users = require('./users');
const guilds = require('./guilds');
const leaderboard = require('./leaderboard');
const shop = require('./shop');
const MongoResolver = require('./MongoResolver');
const userResolver = require('./UserResolver');

// Game Management System - Core Services
const core = require('../core');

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

    // Initialize UserResolver (must be after MongoDB connection)
    userResolver.init();

    // Initialize economy service
    await economy.init();

    // Initialize Game Management System core services
    await core.init();

    console.log('✅ All services initialized (MongoDB-ONLY)');
    console.log('📊 Database status:', MongoResolver.getStatus());
    console.log('📊 Game Management System:', core.getStats());
}

/**
 * Graceful shutdown
 */
async function shutdown() {
    console.log('👋 Shutting down services...');
    
    // Shutdown Game Management System
    await core.shutdown();
    
    userResolver.shutdown();
    users.clearCache();
    guilds.clearCache();
    await MongoResolver.disconnect();
    console.log('✅ Services shutdown complete');
}

module.exports = {
    // Central resolver (preferred for new code)
    MongoResolver,
    
    // User resolution (production-grade)
    userResolver,
    
    // Database
    database,

    // Core services
    economy,
    economyManagement,
    chatMoneyHandler,
    roleIncomeScheduler,
    users,
    guilds,
    leaderboard,
    shop,

    // Game Management System
    core,
    
    // Game Management System - Direct exports for convenience
    GameRegistry: core.GameRegistry,
    ConfigResolver: core.ConfigResolver,
    CommandValidator: core.CommandValidator,
    PermissionService: core.PermissionService,
    CooldownManager: core.CooldownManager,
    AuditService: core.AuditService,
    GameSessionManager: core.GameSessionManager,
    
    // Permission constants
    PERMISSION_LEVELS: core.PERMISSION_LEVELS,
    VALIDATION_ERRORS: core.VALIDATION_ERRORS,

    // Lifecycle
    init,
    shutdown
};
