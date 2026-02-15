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
const shopInventoryService = require('./shopInventoryService');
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

    // =========================================================================
    // MIGRATION: Drop old discordId-only index for guild-scoping
    // This is a one-time migration that ensures the old global index is removed
    // =========================================================================
    try {
        const mongoose = require('mongoose');
        const db = mongoose.connection.db;
        if (db) {
            const collections = await db.listCollections({ name: 'balances' }).toArray();
            if (collections.length > 0) {
                const indexes = await db.collection('balances').indexes();
                const oldIndex = indexes.find(idx => idx.name === 'discordId_1');
                if (oldIndex) {
                    console.log('🔧 Migrating: Dropping old discordId_1 index for guild-scoping...');
                    await db.collection('balances').dropIndex('discordId_1');
                    console.log('✅ Migration complete: Old index dropped');
                }
            }
        }
    } catch (migrationError) {
        // Index might not exist - that's fine
        if (migrationError.code !== 27) {
            console.warn('⚠️ Index migration warning:', migrationError.message);
        }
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
    shopInventoryService,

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
