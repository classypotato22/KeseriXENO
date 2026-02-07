/**
 * Core Module Index
 * 
 * Central export for all core game management services.
 * 
 * Architecture:
 * - GameRegistry: Game definitions and defaults
 * - ConfigResolver: Guild configuration resolution
 * - CommandValidator: Command validation middleware
 * - PermissionService: Permission management
 * - CooldownManager: Cooldown tracking
 * - AuditService: Audit logging
 * - GameSessionManager: Active game sessions
 */

const gameRegistry = require('./GameRegistry');
const configResolver = require('./ConfigResolver');
const commandValidator = require('./CommandValidator');
const permissionService = require('./PermissionService');
const cooldownManager = require('./CooldownManager');
const auditService = require('./AuditService');
const gameSessionManager = require('./GameSessionManager');

// Re-export validation errors
const { ValidationError } = require('./CommandValidator');
const { PermissionLevel } = require('./PermissionService');
const { AuditCategory, AuditAction } = require('./AuditService');
const { GAME_DEFINITIONS } = require('./GameRegistry');

/**
 * Initialize all core services
 * @param {object} [client] - Discord.js client (optional, can be set later)
 * @param {object} [economy] - Economy service (optional, can be set later)
 */
async function init(client = null, economy = null) {
    console.log('🎮 Initializing Game Management Core...');
    
    // Initialize services that can work without client
    cooldownManager.init();
    
    // Initialize services that need the client (if provided)
    if (client) {
        auditService.init(client);
        gameSessionManager.init(client, economy);
        
        // Warm up config cache for all guilds the bot is in
        if (client.guilds?.cache) {
            const guilds = client.guilds.cache.map(g => ({
                id: g.id,
                name: g.name,
                icon: g.icon,
                ownerId: g.ownerId
            }));
            
            await configResolver.warmupMany(guilds);
            console.log(`📦 Cached configuration for ${guilds.length} guilds`);
        }
    } else {
        console.log('⚠️ Core initialized without Discord client - call initWithClient() after client is ready');
    }
    
    console.log('✅ Game Management Core initialized');
}

/**
 * Initialize with Discord client (call after bot is ready)
 * @param {object} client - Discord.js client
 * @param {object} economy - Economy service
 */
async function initWithClient(client, economy) {
    if (!client) {
        console.warn('⚠️ initWithClient called without client');
        return;
    }
    
    auditService.init(client);
    gameSessionManager.init(client, economy);
    
    // Warm up config cache for all guilds
    if (client.guilds?.cache) {
        const guilds = client.guilds.cache.map(g => ({
            id: g.id,
            name: g.name,
            icon: g.icon,
            ownerId: g.ownerId
        }));
        
        await configResolver.warmupMany(guilds);
        console.log(`📦 Cached configuration for ${guilds.length} guilds`);
    }
}

/**
 * Graceful shutdown
 */
async function shutdown() {
    console.log('🛑 Shutting down Game Management Core...');
    
    await gameSessionManager.shutdown();
    cooldownManager.shutdown();
    
    console.log('✅ Game Management Core shutdown complete');
}

/**
 * Get system stats
 */
function getStats() {
    return {
        configResolver: configResolver.getStats(),
        cooldownManager: cooldownManager.getStats(),
        gameSessionManager: gameSessionManager.getStats(),
        registeredGames: gameRegistry.getAllIds().length
    };
}

module.exports = {
    // Main services
    gameRegistry,
    configResolver,
    commandValidator,
    permissionService,
    cooldownManager,
    auditService,
    gameSessionManager,
    
    // Constants
    ValidationError,
    PermissionLevel,
    AuditCategory,
    AuditAction,
    GAME_DEFINITIONS,
    
    // Lifecycle
    init,
    initWithClient,
    shutdown,
    getStats
};
