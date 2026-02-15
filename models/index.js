/**
 * Models Index
 * 
 * Central export for all MongoDB models
 */

const GuildConfig = require('./GuildConfig');
const Cooldown = require('./Cooldown');
const AuditLog = require('./AuditLog');
const ActiveGame = require('./ActiveGame');
const ShopItem = require('./ShopItem');
const UserInventory = require('./UserInventory');
const Trade = require('./Trade');

module.exports = {
    GuildConfig,
    Cooldown,
    AuditLog,
    ActiveGame,
    // Shop & Inventory System
    ShopItem,
    UserInventory,
    Trade
};
