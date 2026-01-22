/**
 * Services Index
 * 
 * Unified export of all MongoDB-backed services.
 * Bot and web panel import from here.
 */

const database = require('./database');
const economy = require('./economy');
const users = require('./users');
const guilds = require('./guilds');
const leaderboard = require('./leaderboard');
const shop = require('./shop');

/**
 * Initialize all services
 * Call once at application startup
 */
async function init() {
    // Connect to MongoDB first
    await database.connect();

    // Initialize economy service
    await economy.init();

    console.log('✅ All services initialized');
}

/**
 * Graceful shutdown
 */
async function shutdown() {
    users.clearCache();
    guilds.clearCache();
    await database.disconnect();
}

module.exports = {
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
