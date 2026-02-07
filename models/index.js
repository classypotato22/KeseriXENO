/**
 * Models Index
 * 
 * Central export for all MongoDB models
 */

const GuildConfig = require('./GuildConfig');
const Cooldown = require('./Cooldown');
const AuditLog = require('./AuditLog');
const ActiveGame = require('./ActiveGame');

module.exports = {
    GuildConfig,
    Cooldown,
    AuditLog,
    ActiveGame
};
