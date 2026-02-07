/**
 * Audit Log Model
 * 
 * Permanent audit trail for:
 * - Configuration changes
 * - Economy modifications
 * - Permission changes
 * - Moderation actions
 * 
 * Separated from GuildConfig for:
 * - Better query performance
 * - Unlimited history
 * - Advanced filtering
 */

const mongoose = require('mongoose');

const auditLogSchema = new mongoose.Schema({
    // Guild this entry belongs to
    guildId: {
        type: String,
        required: true,
        index: true
    },
    
    // Action type
    action: {
        type: String,
        required: true,
        enum: [
            // Configuration
            'CONFIG_UPDATE',
            'GAME_CONFIG_UPDATE',
            'CHANNEL_CONFIG_UPDATE',
            'COMMAND_CONFIG_UPDATE',
            'PREFIX_CHANGE',
            'BOT_ENABLED_TOGGLE',
            'GAMES_PAUSED_TOGGLE',
            
            // Permissions
            'MANAGER_ROLE_ADD',
            'MANAGER_ROLE_REMOVE',
            'USER_BAN',
            'USER_UNBAN',
            'PERMISSION_CHANGE',
            
            // Economy
            'BALANCE_ADD',
            'BALANCE_REMOVE',
            'BALANCE_SET',
            'BALANCE_RESET',
            'CURRENCY_CHANGE',
            'START_BALANCE_CHANGE',
            'MAX_BALANCE_CHANGE',
            'ROLE_INCOME_ADD',
            'ROLE_INCOME_REMOVE',
            'COOLDOWN_CHANGE',
            'FINE_AMOUNT_CHANGE',
            'FAIL_RATE_CHANGE',
            'CHAT_MONEY_CHANGE',
            'ECONOMY_RESET',
            
            // Games
            'GAME_TOGGLE',
            'BET_LIMIT_CHANGE',
            'WIN_RATE_CHANGE',
            'SLOT_SYMBOL_CHANGE',
            'COCKFIGHT_CHANCE_CHANGE',
            'GAME_COOLDOWN_CHANGE',
            
            // Channels
            'CHANNEL_BLACKLIST',
            'CHANNEL_WHITELIST',
            'CHANNEL_OVERRIDE_SET',
            
            // Other
            'SETTINGS_IMPORT',
            'SETTINGS_EXPORT',
            'BULK_UPDATE',
            'OTHER'
        ],
        index: true
    },
    
    // Category for filtering
    category: {
        type: String,
        enum: ['config', 'permission', 'economy', 'game', 'channel', 'moderation', 'other'],
        required: true,
        index: true
    },
    
    // Who performed the action
    performedBy: {
        userId: { type: String, required: true },
        username: { type: String },
        discriminator: { type: String },
        isBot: { type: Boolean, default: false },
        source: { 
            type: String, 
            enum: ['discord', 'web_panel', 'api', 'system'],
            default: 'discord'
        }
    },
    
    // Target of the action (if applicable)
    target: {
        type: { 
            type: String, 
            enum: ['user', 'channel', 'role', 'game', 'command', 'config', 'none'],
            default: 'none'
        },
        id: { type: String },
        name: { type: String }
    },
    
    // Changes made
    changes: {
        previousValue: { type: mongoose.Schema.Types.Mixed },
        newValue: { type: mongoose.Schema.Types.Mixed },
        fields: [{ type: String }]
    },
    
    // Additional context
    reason: {
        type: String,
        maxlength: 500
    },
    
    // Metadata
    metadata: {
        type: mongoose.Schema.Types.Mixed,
        default: {}
    },
    
    // IP address (for web panel actions)
    ipAddress: {
        type: String
    },
    
    // Session ID for correlation
    sessionId: {
        type: String
    }
}, {
    timestamps: true,
    collection: 'auditlogs'
});

// ─────────────────────────────────────────────────────────────────────────────
// INDEXES
// ─────────────────────────────────────────────────────────────────────────────

auditLogSchema.index({ guildId: 1, createdAt: -1 });
auditLogSchema.index({ guildId: 1, action: 1, createdAt: -1 });
auditLogSchema.index({ guildId: 1, category: 1, createdAt: -1 });
auditLogSchema.index({ 'performedBy.userId': 1, createdAt: -1 });
auditLogSchema.index({ 'target.type': 1, 'target.id': 1, createdAt: -1 });
auditLogSchema.index({ createdAt: -1 });

// TTL index - auto-delete after 90 days (optional, remove if you want permanent logs)
// auditLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 });

// ─────────────────────────────────────────────────────────────────────────────
// STATIC METHODS
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Log an action
 * @param {object} data - Log data
 * @returns {Promise<object>}
 */
auditLogSchema.statics.log = async function(data) {
    const entry = await this.create({
        guildId: data.guildId,
        action: data.action,
        category: data.category || 'other',
        performedBy: {
            userId: data.performedBy?.userId || data.performedBy,
            username: data.performedBy?.username,
            discriminator: data.performedBy?.discriminator,
            isBot: data.performedBy?.isBot || false,
            source: data.source || 'discord'
        },
        target: data.target || { type: 'none' },
        changes: {
            previousValue: data.previousValue,
            newValue: data.newValue,
            fields: data.fields || []
        },
        reason: data.reason,
        metadata: data.metadata || {},
        ipAddress: data.ipAddress,
        sessionId: data.sessionId
    });
    
    return entry;
};

/**
 * Quick log helper for config changes
 */
auditLogSchema.statics.logConfigChange = async function(guildId, performedBy, field, previousValue, newValue, source = 'discord') {
    return this.log({
        guildId,
        action: 'CONFIG_UPDATE',
        category: 'config',
        performedBy: { userId: performedBy, source },
        target: { type: 'config', name: field },
        previousValue,
        newValue,
        fields: [field]
    });
};

/**
 * Quick log helper for game config changes
 */
auditLogSchema.statics.logGameChange = async function(guildId, performedBy, gameName, previousValue, newValue, source = 'discord') {
    return this.log({
        guildId,
        action: 'GAME_CONFIG_UPDATE',
        category: 'game',
        performedBy: { userId: performedBy, source },
        target: { type: 'game', name: gameName },
        previousValue,
        newValue
    });
};

/**
 * Quick log helper for economy changes
 */
auditLogSchema.statics.logEconomyChange = async function(guildId, performedBy, targetUserId, action, amount, reason, source = 'discord') {
    return this.log({
        guildId,
        action,
        category: 'economy',
        performedBy: { userId: performedBy, source },
        target: { type: 'user', id: targetUserId },
        newValue: { amount },
        reason
    });
};

/**
 * Get logs for a guild with filtering
 * @param {string} guildId 
 * @param {object} options - Filtering options
 * @returns {Promise<Array>}
 */
auditLogSchema.statics.getLogs = async function(guildId, options = {}) {
    const {
        limit = 50,
        skip = 0,
        action,
        category,
        performedBy,
        targetId,
        startDate,
        endDate
    } = options;
    
    const query = { guildId };
    
    if (action) query.action = action;
    if (category) query.category = category;
    if (performedBy) query['performedBy.userId'] = performedBy;
    if (targetId) query['target.id'] = targetId;
    
    if (startDate || endDate) {
        query.createdAt = {};
        if (startDate) query.createdAt.$gte = new Date(startDate);
        if (endDate) query.createdAt.$lte = new Date(endDate);
    }
    
    const logs = await this.find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean();
    
    const total = await this.countDocuments(query);
    
    return { logs, total };
};

/**
 * Get recent activity summary for a guild
 * @param {string} guildId 
 * @param {number} hours - Hours to look back
 */
auditLogSchema.statics.getActivitySummary = async function(guildId, hours = 24) {
    const since = new Date(Date.now() - hours * 60 * 60 * 1000);
    
    const summary = await this.aggregate([
        {
            $match: {
                guildId,
                createdAt: { $gte: since }
            }
        },
        {
            $group: {
                _id: '$category',
                count: { $sum: 1 },
                actions: { $addToSet: '$action' }
            }
        }
    ]);
    
    const totalActions = summary.reduce((sum, cat) => sum + cat.count, 0);
    
    return {
        since,
        totalActions,
        byCategory: summary.reduce((acc, cat) => {
            acc[cat._id] = { count: cat.count, actions: cat.actions };
            return acc;
        }, {})
    };
};

const AuditLog = mongoose.models.AuditLog || mongoose.model('AuditLog', auditLogSchema);

module.exports = AuditLog;
