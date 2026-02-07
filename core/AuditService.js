/**
 * Audit Service
 * 
 * Centralized audit logging for:
 * - Configuration changes
 * - Economy modifications
 * - Permission changes
 * - Moderation actions
 * 
 * Provides:
 * - Discord channel logging
 * - MongoDB persistence
 * - Query interface
 */

const AuditLog = require('../models/AuditLog');
const configResolver = require('./ConfigResolver');
const { EmbedBuilder } = require('discord.js');

// ─────────────────────────────────────────────────────────────────────────────
// AUDIT CATEGORIES
// ─────────────────────────────────────────────────────────────────────────────

const AuditCategory = {
    CONFIG: 'config',
    PERMISSION: 'permission',
    ECONOMY: 'economy',
    GAME: 'game',
    CHANNEL: 'channel',
    MODERATION: 'moderation',
    OTHER: 'other'
};

// ─────────────────────────────────────────────────────────────────────────────
// AUDIT ACTIONS
// ─────────────────────────────────────────────────────────────────────────────

const AuditAction = {
    // Configuration
    CONFIG_UPDATE: 'CONFIG_UPDATE',
    GAME_CONFIG_UPDATE: 'GAME_CONFIG_UPDATE',
    CHANNEL_CONFIG_UPDATE: 'CHANNEL_CONFIG_UPDATE',
    COMMAND_CONFIG_UPDATE: 'COMMAND_CONFIG_UPDATE',
    PREFIX_CHANGE: 'PREFIX_CHANGE',
    BOT_ENABLED_TOGGLE: 'BOT_ENABLED_TOGGLE',
    GAMES_PAUSED_TOGGLE: 'GAMES_PAUSED_TOGGLE',
    
    // Permissions
    MANAGER_ROLE_ADD: 'MANAGER_ROLE_ADD',
    MANAGER_ROLE_REMOVE: 'MANAGER_ROLE_REMOVE',
    USER_BAN: 'USER_BAN',
    USER_UNBAN: 'USER_UNBAN',
    PERMISSION_CHANGE: 'PERMISSION_CHANGE',
    
    // Economy
    BALANCE_ADD: 'BALANCE_ADD',
    BALANCE_REMOVE: 'BALANCE_REMOVE',
    BALANCE_SET: 'BALANCE_SET',
    BALANCE_RESET: 'BALANCE_RESET',
    
    // Games
    GAME_TOGGLE: 'GAME_TOGGLE',
    BET_LIMIT_CHANGE: 'BET_LIMIT_CHANGE',
    WIN_RATE_CHANGE: 'WIN_RATE_CHANGE',
    
    // Channels
    CHANNEL_BLACKLIST: 'CHANNEL_BLACKLIST',
    CHANNEL_WHITELIST: 'CHANNEL_WHITELIST',
    CHANNEL_OVERRIDE_SET: 'CHANNEL_OVERRIDE_SET',
    
    // Other
    SETTINGS_IMPORT: 'SETTINGS_IMPORT',
    SETTINGS_EXPORT: 'SETTINGS_EXPORT',
    BULK_UPDATE: 'BULK_UPDATE',
    OTHER: 'OTHER'
};

// ─────────────────────────────────────────────────────────────────────────────
// EMBED COLORS
// ─────────────────────────────────────────────────────────────────────────────

const CATEGORY_COLORS = {
    [AuditCategory.CONFIG]: 0x3498db,      // Blue
    [AuditCategory.PERMISSION]: 0x9b59b6,  // Purple
    [AuditCategory.ECONOMY]: 0x2ecc71,     // Green
    [AuditCategory.GAME]: 0xe67e22,        // Orange
    [AuditCategory.CHANNEL]: 0x1abc9c,     // Teal
    [AuditCategory.MODERATION]: 0xe74c3c,  // Red
    [AuditCategory.OTHER]: 0x95a5a6        // Gray
};

// ─────────────────────────────────────────────────────────────────────────────
// AUDIT SERVICE CLASS
// ─────────────────────────────────────────────────────────────────────────────

class AuditService {
    constructor() {
        // Discord client reference (set via init)
        this.client = null;
    }
    
    /**
     * Initialize with Discord client
     * @param {object} client - Discord.js client
     */
    init(client) {
        this.client = client;
    }
    
    /**
     * Log an audit event
     * @param {object} data
     * @param {string} data.guildId - Guild ID
     * @param {string} data.action - Action type
     * @param {string} data.category - Category
     * @param {object} data.performedBy - User who performed action
     * @param {object} data.target - Target of action
     * @param {any} data.previousValue - Previous value
     * @param {any} data.newValue - New value
     * @param {string} data.reason - Reason for action
     * @param {string} data.source - 'discord' or 'web_panel'
     * @returns {Promise<object>}
     */
    async log(data) {
        const {
            guildId,
            action,
            category = AuditCategory.OTHER,
            performedBy,
            target = null,
            previousValue = null,
            newValue = null,
            reason = null,
            source = 'discord',
            metadata = {}
        } = data;
        
        try {
            // Log to MongoDB
            const entry = await AuditLog.log({
                guildId,
                action,
                category,
                performedBy: typeof performedBy === 'string' 
                    ? { userId: performedBy, source }
                    : { ...performedBy, source },
                target,
                previousValue,
                newValue,
                reason,
                metadata
            });
            
            // Send to Discord log channel
            await this._sendToLogChannel(guildId, entry);
            
            return entry;
        } catch (error) {
            console.error('[AuditService] Log error:', error);
            return null;
        }
    }
    
    /**
     * Send audit log to Discord channel
     * @private
     */
    async _sendToLogChannel(guildId, entry) {
        if (!this.client) return;
        
        try {
            const config = await configResolver.getConfig(guildId);
            
            // Check if logging is enabled for this category
            if (!config.logChannelId) return;
            if (!config.logEvents?.[`${entry.category}Changes`] && 
                entry.category !== 'moderation') return;
            
            const channel = await this.client.channels.fetch(config.logChannelId);
            if (!channel) return;
            
            const embed = this._createLogEmbed(entry);
            await channel.send({ embeds: [embed] });
            
        } catch (error) {
            // Silently fail - don't break operations if logging fails
            console.error('[AuditService] Discord log error:', error.message);
        }
    }
    
    /**
     * Create embed for log entry
     * @private
     */
    _createLogEmbed(entry) {
        const color = CATEGORY_COLORS[entry.category] || 0x95a5a6;
        
        const embed = new EmbedBuilder()
            .setColor(color)
            .setTitle(`📋 ${entry.action.replace(/_/g, ' ')}`)
            .setTimestamp(entry.createdAt);
        
        // Add performer info
        const performerId = entry.performedBy?.userId || 'Unknown';
        embed.addFields({
            name: '👤 Performed By',
            value: `<@${performerId}> (${entry.performedBy?.source || 'unknown'})`,
            inline: true
        });
        
        // Add target info if present
        if (entry.target?.type !== 'none' && entry.target?.id) {
            let targetValue = entry.target.name || entry.target.id;
            if (entry.target.type === 'user') {
                targetValue = `<@${entry.target.id}>`;
            } else if (entry.target.type === 'channel') {
                targetValue = `<#${entry.target.id}>`;
            } else if (entry.target.type === 'role') {
                targetValue = `<@&${entry.target.id}>`;
            }
            
            embed.addFields({
                name: `🎯 ${entry.target.type.charAt(0).toUpperCase() + entry.target.type.slice(1)}`,
                value: targetValue,
                inline: true
            });
        }
        
        // Add changes
        if (entry.changes?.previousValue !== undefined || entry.changes?.newValue !== undefined) {
            let changeText = '';
            
            if (entry.changes.previousValue !== undefined) {
                changeText += `**Before:** \`${JSON.stringify(entry.changes.previousValue)}\`\n`;
            }
            if (entry.changes.newValue !== undefined) {
                changeText += `**After:** \`${JSON.stringify(entry.changes.newValue)}\``;
            }
            
            if (changeText) {
                embed.addFields({
                    name: '📝 Changes',
                    value: changeText.substring(0, 1024),
                    inline: false
                });
            }
        }
        
        // Add reason if present
        if (entry.reason) {
            embed.addFields({
                name: '📄 Reason',
                value: entry.reason.substring(0, 1024),
                inline: false
            });
        }
        
        // Add category footer
        embed.setFooter({ text: `Category: ${entry.category}` });
        
        return embed;
    }
    
    // ═══════════════════════════════════════════════════════════════════════════
    // QUICK LOGGING HELPERS
    // ═══════════════════════════════════════════════════════════════════════════
    
    /**
     * Log a config change
     */
    async logConfigChange(guildId, performedBy, field, previousValue, newValue, source = 'discord') {
        return this.log({
            guildId,
            action: AuditAction.CONFIG_UPDATE,
            category: AuditCategory.CONFIG,
            performedBy,
            target: { type: 'config', name: field },
            previousValue,
            newValue,
            source
        });
    }
    
    /**
     * Log a game config change
     */
    async logGameChange(guildId, performedBy, gameName, previousValue, newValue, source = 'discord') {
        return this.log({
            guildId,
            action: AuditAction.GAME_CONFIG_UPDATE,
            category: AuditCategory.GAME,
            performedBy,
            target: { type: 'game', name: gameName },
            previousValue,
            newValue,
            source
        });
    }
    
    /**
     * Log an economy change
     */
    async logEconomyChange(guildId, performedBy, targetUserId, action, amount, reason = null, source = 'discord') {
        return this.log({
            guildId,
            action,
            category: AuditCategory.ECONOMY,
            performedBy,
            target: { type: 'user', id: targetUserId },
            newValue: { amount },
            reason,
            source
        });
    }
    
    /**
     * Log a permission change
     */
    async logPermissionChange(guildId, performedBy, action, target, previousValue = null, newValue = null, source = 'discord') {
        return this.log({
            guildId,
            action,
            category: AuditCategory.PERMISSION,
            performedBy,
            target,
            previousValue,
            newValue,
            source
        });
    }
    
    /**
     * Log a moderation action
     */
    async logModeration(guildId, performedBy, action, targetUserId, reason = null, source = 'discord') {
        return this.log({
            guildId,
            action,
            category: AuditCategory.MODERATION,
            performedBy,
            target: { type: 'user', id: targetUserId },
            reason,
            source
        });
    }
    
    // ═══════════════════════════════════════════════════════════════════════════
    // QUERY INTERFACE
    // ═══════════════════════════════════════════════════════════════════════════
    
    /**
     * Get audit logs for a guild
     * @param {string} guildId 
     * @param {object} options 
     * @returns {Promise<{logs: Array, total: number}>}
     */
    async getLogs(guildId, options = {}) {
        return AuditLog.getLogs(guildId, options);
    }
    
    /**
     * Get recent activity summary
     * @param {string} guildId 
     * @param {number} hours 
     * @returns {Promise<object>}
     */
    async getActivitySummary(guildId, hours = 24) {
        return AuditLog.getActivitySummary(guildId, hours);
    }
    
    /**
     * Get logs for a specific user
     * @param {string} guildId 
     * @param {string} userId 
     * @param {object} options 
     * @returns {Promise<{logs: Array, total: number}>}
     */
    async getLogsForUser(guildId, userId, options = {}) {
        return AuditLog.getLogs(guildId, { ...options, performedBy: userId });
    }
    
    /**
     * Get logs for a specific category
     * @param {string} guildId 
     * @param {string} category 
     * @param {object} options 
     * @returns {Promise<{logs: Array, total: number}>}
     */
    async getLogsByCategory(guildId, category, options = {}) {
        return AuditLog.getLogs(guildId, { ...options, category });
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// SINGLETON EXPORT
// ─────────────────────────────────────────────────────────────────────────────

const auditService = new AuditService();

module.exports = auditService;
module.exports.AuditService = AuditService;
module.exports.AuditCategory = AuditCategory;
module.exports.AuditAction = AuditAction;
