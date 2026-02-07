/**
 * Guild Configuration Model
 * 
 * Enterprise-grade server configuration with:
 * - Server-level bot settings
 * - Channel-level controls
 * - Per-game configuration
 * - Role/permission management
 * - Audit trail
 * 
 * This is the SINGLE SOURCE OF TRUTH for all server configurations.
 */

const mongoose = require('mongoose');

// ─────────────────────────────────────────────────────────────────────────────
// EMBEDDED SCHEMAS
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Game-specific configuration schema
 * Applied per-server with optional channel overrides
 */
const gameConfigSchema = new mongoose.Schema({
    enabled: { type: Boolean, default: true },
    minBet: { type: Number, default: 10, min: 0 },
    maxBet: { type: Number, default: 1000000, min: 0 },
    
    // Probability controls (0-100)
    winRate: { type: Number, default: null, min: 0, max: 100 },
    houseEdge: { type: Number, default: null, min: 0, max: 50 },
    
    // Limits
    maxRounds: { type: Number, default: null, min: 1 },
    maxRetries: { type: Number, default: null, min: 1 },
    
    // Cooldowns (in seconds)
    userCooldown: { type: Number, default: 5, min: 0 },
    channelCooldown: { type: Number, default: 0, min: 0 },
    
    // Timeouts (in seconds)
    betWindow: { type: Number, default: 30, min: 5, max: 300 },
    confirmationWindow: { type: Number, default: 60, min: 10, max: 300 },
    resultDelay: { type: Number, default: 2, min: 0, max: 30 },
    gameTimeout: { type: Number, default: 300, min: 30, max: 1800 },
    
    // Multipliers
    payoutMultiplier: { type: Number, default: 1.0, min: 0.1, max: 10 },
    
    // Custom rules (game-specific JSON data)
    customRules: { type: mongoose.Schema.Types.Mixed, default: {} }
}, { _id: false });

/**
 * Channel-specific configuration override
 */
const channelConfigSchema = new mongoose.Schema({
    channelId: { type: String, required: true, index: true },
    channelName: { type: String, default: 'Unknown Channel' },
    
    // Channel-level controls
    enabled: { type: Boolean, default: true },
    blacklisted: { type: Boolean, default: false },
    casinoOnly: { type: Boolean, default: false },
    
    // Games enabled/disabled in this channel (overrides server config)
    gameOverrides: { type: Map, of: gameConfigSchema, default: {} },
    
    // Channel-specific cooldowns (overrides server defaults)
    cooldownOverride: { type: Number, default: null, min: 0 },
    
    // Allow/deny specific commands
    allowedCommands: [{ type: String }],
    deniedCommands: [{ type: String }],
    
    // Log activity from this channel
    logActivity: { type: Boolean, default: true }
}, { _id: false });

/**
 * Command configuration
 */
const commandConfigSchema = new mongoose.Schema({
    name: { type: String, required: true },
    enabled: { type: Boolean, default: true },
    cooldown: { type: Number, default: null, min: 0 },
    requiredRole: { type: String, default: null },
    allowedChannels: [{ type: String }],
    deniedChannels: [{ type: String }]
}, { _id: false });

/**
 * Audit log entry
 */
const auditLogSchema = new mongoose.Schema({
    action: { type: String, required: true },
    performedBy: { type: String, required: true },
    performedAt: { type: Date, default: Date.now },
    details: { type: mongoose.Schema.Types.Mixed, default: {} },
    previousValue: { type: mongoose.Schema.Types.Mixed },
    newValue: { type: mongoose.Schema.Types.Mixed }
}, { _id: false });

// ─────────────────────────────────────────────────────────────────────────────
// MAIN GUILD CONFIG SCHEMA
// ─────────────────────────────────────────────────────────────────────────────

const guildConfigSchema = new mongoose.Schema({
    // Guild identification
    guildId: { 
        type: String, 
        required: true, 
        unique: true, 
        index: true 
    },
    guildName: { 
        type: String, 
        default: 'Unknown Server' 
    },
    guildIcon: { 
        type: String, 
        default: null 
    },
    ownerId: {
        type: String,
        default: null
    },

    // ─────────────────────────────────────────────────────────────────────────
    // SERVER-LEVEL BOT CONFIGURATION
    // ─────────────────────────────────────────────────────────────────────────
    
    prefix: { 
        type: String, 
        default: '!',
        maxlength: 10
    },
    botEnabled: { 
        type: Boolean, 
        default: true 
    },
    gamesPaused: { 
        type: Boolean, 
        default: false 
    },
    economyEnabled: {
        type: Boolean,
        default: true
    },
    
    // Welcome bonus for new users
    welcomeBonus: {
        type: Number,
        default: 1000,
        min: 0
    },
    
    // Daily reward amount
    dailyAmount: {
        type: Number,
        default: 500,
        min: 0
    },

    // ─────────────────────────────────────────────────────────────────────────
    // ECONOMY CONFIGURATION
    // ─────────────────────────────────────────────────────────────────────────
    
    // Currency symbol (default: $)
    currencySymbol: {
        type: String,
        default: '$',
        maxlength: 10
    },
    
    // Starting balance for new users
    startBalance: {
        type: Number,
        default: 1000,
        min: 0
    },
    
    // Maximum balance limits
    maxBalance: {
        cash: { type: Number, default: null }, // null = unlimited
        bank: { type: Number, default: null }
    },
    
    // Money audit logging
    moneyAuditLog: {
        enabled: { type: Boolean, default: false },
        channelId: { type: String, default: null }
    },
    
    // Role income configuration
    roleIncome: [{
        roleId: { type: String, required: true },
        type: { type: String, enum: ['cash', 'bank'], default: 'cash' },
        amount: { type: Number, required: true, min: 1 },
        interval: { type: Number, required: true, min: 60000 }, // milliseconds, min 1 minute
        channelId: { type: String, default: null },
        message: { type: String, default: null },
        lastPayout: { type: Date, default: null }
    }],
    
    // Command cooldowns (in milliseconds)
    commandCooldowns: {
        work: { type: Number, default: 3600000 }, // 1 hour
        slut: { type: Number, default: 1800000 }, // 30 minutes
        crime: { type: Number, default: 7200000 }, // 2 hours
        rob: { type: Number, default: 10800000 } // 3 hours
    },
    
    // Fine amounts for failed actions
    fineAmounts: {
        rob: {
            min: { type: Number, default: 100 },
            max: { type: Number, default: 500 }
        },
        crime: {
            min: { type: Number, default: 200 },
            max: { type: Number, default: 600 }
        }
    },
    
    // Fail rates (percentage 0-100)
    failRates: {
        rob: { type: Number, default: 65, min: 0, max: 100 },
        crime: { type: Number, default: 50, min: 0, max: 100 }
    },
    
    // Chat money (earn money by chatting)
    chatMoney: {
        enabled: { type: Boolean, default: false },
        minAmount: { type: Number, default: 1 },
        maxAmount: { type: Number, default: 10 },
        cooldown: { type: Number, default: 60000 }, // 1 minute in ms
        enabledChannels: [{ type: String }], // Empty = all channels
        disabledChannels: [{ type: String }]
    },
    
    // Game-specific cooldowns (global per-user)
    gameCooldowns: {
        maxUsages: { type: Number, default: 0 }, // 0 = unlimited
        duration: { type: Number, default: 0 } // reset window in ms
    },
    
    // Slot machine custom symbols
    slotMachineSymbols: [{
        symbol: { type: String, required: true },
        multiplier: { type: Number, default: 2, min: 0.1 }
    }],
    
    // Cockfight win chances
    cockfightWinChance: {
        start: { type: Number, default: 50, min: 0, max: 100 },
        max: { type: Number, default: 85, min: 0, max: 100 }
    },

    // ─────────────────────────────────────────────────────────────────────────
    // BETTING DEFAULTS
    // ─────────────────────────────────────────────────────────────────────────
    
    defaultMinBet: { 
        type: Number, 
        default: 10, 
        min: 0 
    },
    defaultMaxBet: { 
        type: Number, 
        default: 1000000,
        min: 0
    },
    
    // ─────────────────────────────────────────────────────────────────────────
    // GAME CONFIGURATIONS
    // ─────────────────────────────────────────────────────────────────────────
    
    games: {
        type: Map,
        of: gameConfigSchema,
        default: {}
    },

    // ─────────────────────────────────────────────────────────────────────────
    // CHANNEL CONFIGURATIONS
    // ─────────────────────────────────────────────────────────────────────────
    
    channels: {
        type: Map,
        of: channelConfigSchema,
        default: {}
    },
    
    // Global channel blacklist
    blacklistedChannels: [{
        type: String
    }],
    
    // Channels where only casino games are allowed
    casinoOnlyChannels: [{
        type: String
    }],

    // ─────────────────────────────────────────────────────────────────────────
    // COMMAND CONFIGURATIONS
    // ─────────────────────────────────────────────────────────────────────────
    
    commands: {
        type: Map,
        of: commandConfigSchema,
        default: {}
    },
    
    // Global disabled commands
    disabledCommands: [{
        type: String
    }],

    // ─────────────────────────────────────────────────────────────────────────
    // ROLE & PERMISSION MANAGEMENT
    // ─────────────────────────────────────────────────────────────────────────
    
    // Roles that can manage the bot (in addition to Admin)
    managerRoles: [{
        type: String
    }],
    
    // Roles that can modify economy (give/take money)
    economyManagerRoles: [{
        type: String
    }],
    
    // Roles that can access the web panel
    panelAccessRoles: [{
        type: String
    }],
    
    // Banned users (cannot use bot at all)
    bannedUsers: [{
        userId: { type: String, required: true },
        reason: { type: String, default: 'No reason provided' },
        bannedBy: { type: String },
        bannedAt: { type: Date, default: Date.now },
        expiresAt: { type: Date, default: null }
    }],

    // ─────────────────────────────────────────────────────────────────────────
    // LOGGING & AUDIT
    // ─────────────────────────────────────────────────────────────────────────
    
    logChannelId: {
        type: String,
        default: null
    },
    
    logEvents: {
        configChanges: { type: Boolean, default: true },
        economyChanges: { type: Boolean, default: true },
        gameResults: { type: Boolean, default: false },
        moderationActions: { type: Boolean, default: true }
    },
    
    // Recent audit log (last 100 entries, older entries archived)
    auditLog: {
        type: [auditLogSchema],
        default: [],
        validate: [v => v.length <= 100, 'Audit log max 100 entries']
    },

    // ─────────────────────────────────────────────────────────────────────────
    // RATE LIMITING & ANTI-ABUSE
    // ─────────────────────────────────────────────────────────────────────────
    
    antiSpam: {
        enabled: { type: Boolean, default: true },
        maxCommandsPerMinute: { type: Number, default: 20, min: 5, max: 60 },
        maxGamesPerMinute: { type: Number, default: 10, min: 1, max: 30 },
        muteDuration: { type: Number, default: 60, min: 10, max: 3600 }
    },
    
    globalCooldown: {
        type: Number,
        default: 3,
        min: 0,
        max: 60
    },

    // ─────────────────────────────────────────────────────────────────────────
    // FEATURE FLAGS & PREMIUM
    // ─────────────────────────────────────────────────────────────────────────
    
    features: {
        advancedStats: { type: Boolean, default: false },
        customPayouts: { type: Boolean, default: false },
        tournamentMode: { type: Boolean, default: false },
        leaderboards: { type: Boolean, default: true },
        dailyRewards: { type: Boolean, default: true },
        robbing: { type: Boolean, default: true }
    },
    
    premiumTier: {
        type: String,
        enum: ['free', 'basic', 'premium', 'enterprise'],
        default: 'free'
    },
    
    premiumExpiresAt: {
        type: Date,
        default: null
    }

}, {
    timestamps: true,
    collection: 'guildconfigs'
});

// ─────────────────────────────────────────────────────────────────────────────
// INDEXES
// ─────────────────────────────────────────────────────────────────────────────

guildConfigSchema.index({ guildId: 1 }, { unique: true });
guildConfigSchema.index({ ownerId: 1 });
guildConfigSchema.index({ 'bannedUsers.userId': 1 });
guildConfigSchema.index({ updatedAt: -1 });

// ─────────────────────────────────────────────────────────────────────────────
// STATIC METHODS
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Get or create guild configuration
 * @param {string} guildId 
 * @param {object} guildInfo - Optional guild metadata
 * @returns {Promise<GuildConfig>}
 */
guildConfigSchema.statics.getOrCreate = async function(guildId, guildInfo = {}) {
    let config = await this.findOne({ guildId });
    
    if (!config) {
        config = await this.create({
            guildId,
            guildName: guildInfo.name || 'Unknown Server',
            guildIcon: guildInfo.icon || null,
            ownerId: guildInfo.ownerId || null
        });
    } else if (guildInfo.name && config.guildName !== guildInfo.name) {
        config.guildName = guildInfo.name;
        if (guildInfo.icon) config.guildIcon = guildInfo.icon;
        if (guildInfo.ownerId) config.ownerId = guildInfo.ownerId;
        await config.save();
    }
    
    return config;
};

/**
 * Get config with defaults applied
 * @param {string} guildId 
 * @returns {Promise<object>}
 */
guildConfigSchema.statics.getResolved = async function(guildId) {
    const config = await this.getOrCreate(guildId);
    return config.toResolvedConfig();
};

// ─────────────────────────────────────────────────────────────────────────────
// INSTANCE METHODS
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Check if a game is enabled for this server
 * @param {string} gameName 
 * @returns {boolean}
 */
guildConfigSchema.methods.isGameEnabled = function(gameName) {
    if (!this.botEnabled || this.gamesPaused) return false;
    
    const gameConfig = this.games.get(gameName);
    if (!gameConfig) return true; // Default to enabled
    
    return gameConfig.enabled !== false;
};

/**
 * Check if a game is enabled for a specific channel
 * @param {string} gameName 
 * @param {string} channelId 
 * @returns {boolean}
 */
guildConfigSchema.methods.isGameEnabledInChannel = function(gameName, channelId) {
    // Check server-level first
    if (!this.isGameEnabled(gameName)) return false;
    
    // Check if channel is blacklisted
    if (this.blacklistedChannels.includes(channelId)) return false;
    
    // Check channel-specific config
    const channelConfig = this.channels.get(channelId);
    if (!channelConfig) return true; // No override, use server default
    
    if (channelConfig.blacklisted) return false;
    if (!channelConfig.enabled) return false;
    
    // Check game override for this channel
    const gameOverride = channelConfig.gameOverrides?.get(gameName);
    if (gameOverride) {
        return gameOverride.enabled !== false;
    }
    
    return true;
};

/**
 * Get effective game configuration for a channel
 * Merges server defaults with channel overrides
 * @param {string} gameName 
 * @param {string} channelId 
 * @returns {object}
 */
guildConfigSchema.methods.getEffectiveGameConfig = function(gameName, channelId) {
    // Start with defaults
    const defaults = {
        enabled: true,
        minBet: this.defaultMinBet,
        maxBet: this.defaultMaxBet,
        winRate: null,
        houseEdge: null,
        userCooldown: 5,
        channelCooldown: 0,
        betWindow: 30,
        confirmationWindow: 60,
        gameTimeout: 300,
        payoutMultiplier: 1.0,
        customRules: {}
    };
    
    // Apply server-level game config
    const serverConfig = this.games.get(gameName);
    const merged = { ...defaults };
    
    if (serverConfig) {
        Object.keys(serverConfig.toObject ? serverConfig.toObject() : serverConfig).forEach(key => {
            if (serverConfig[key] !== null && serverConfig[key] !== undefined) {
                merged[key] = serverConfig[key];
            }
        });
    }
    
    // Apply channel override if exists
    if (channelId) {
        const channelConfig = this.channels.get(channelId);
        if (channelConfig?.gameOverrides) {
            const channelGameConfig = channelConfig.gameOverrides.get(gameName);
            if (channelGameConfig) {
                const override = channelGameConfig.toObject ? channelGameConfig.toObject() : channelGameConfig;
                Object.keys(override).forEach(key => {
                    if (override[key] !== null && override[key] !== undefined) {
                        merged[key] = override[key];
                    }
                });
            }
        }
        
        // Apply channel cooldown override
        if (channelConfig?.cooldownOverride !== null && channelConfig?.cooldownOverride !== undefined) {
            merged.channelCooldown = channelConfig.cooldownOverride;
        }
    }
    
    return merged;
};

/**
 * Check if a command is enabled
 * @param {string} commandName 
 * @param {string} channelId 
 * @returns {boolean}
 */
guildConfigSchema.methods.isCommandEnabled = function(commandName, channelId = null) {
    if (!this.botEnabled) return false;
    
    // Check global disabled commands
    if (this.disabledCommands.includes(commandName)) return false;
    
    // Check command-specific config
    const commandConfig = this.commands.get(commandName);
    if (commandConfig && !commandConfig.enabled) return false;
    
    // Check channel restrictions
    if (channelId) {
        if (commandConfig?.deniedChannels?.includes(channelId)) return false;
        if (commandConfig?.allowedChannels?.length > 0 && !commandConfig.allowedChannels.includes(channelId)) {
            return false;
        }
        
        // Check channel config
        const channelConfig = this.channels.get(channelId);
        if (channelConfig) {
            if (channelConfig.blacklisted) return false;
            if (channelConfig.deniedCommands?.includes(commandName)) return false;
            if (channelConfig.allowedCommands?.length > 0 && !channelConfig.allowedCommands.includes(commandName)) {
                return false;
            }
        }
    }
    
    return true;
};

/**
 * Check if user is banned from the bot
 * @param {string} userId 
 * @returns {object|null} Ban info or null
 */
guildConfigSchema.methods.getUserBan = function(userId) {
    const ban = this.bannedUsers.find(b => b.userId === userId);
    if (!ban) return null;
    
    // Check if ban has expired
    if (ban.expiresAt && new Date() > ban.expiresAt) {
        return null;
    }
    
    return ban;
};

/**
 * Check if user has manager permissions
 * @param {object} member - Discord GuildMember
 * @returns {boolean}
 */
guildConfigSchema.methods.isManager = function(member) {
    if (!member) return false;
    
    // Guild owner always has access
    if (member.guild?.ownerId === member.id) return true;
    
    // Discord Administrator permission
    if (member.permissions?.has('Administrator')) return true;
    
    // Check manager roles
    if (this.managerRoles.length > 0) {
        const memberRoles = member.roles?.cache?.map(r => r.id) || [];
        return this.managerRoles.some(roleId => memberRoles.includes(roleId));
    }
    
    return false;
};

/**
 * Check if user can manage economy
 * @param {object} member - Discord GuildMember
 * @returns {boolean}
 */
guildConfigSchema.methods.canManageEconomy = function(member) {
    if (this.isManager(member)) return true;
    
    if (this.economyManagerRoles.length > 0) {
        const memberRoles = member.roles?.cache?.map(r => r.id) || [];
        return this.economyManagerRoles.some(roleId => memberRoles.includes(roleId));
    }
    
    return false;
};

/**
 * Add an audit log entry
 * @param {string} action 
 * @param {string} performedBy 
 * @param {object} details 
 */
guildConfigSchema.methods.addAuditLog = async function(action, performedBy, details = {}) {
    const entry = {
        action,
        performedBy,
        performedAt: new Date(),
        details,
        previousValue: details.previousValue,
        newValue: details.newValue
    };
    
    // Add to front, keep max 100
    this.auditLog.unshift(entry);
    if (this.auditLog.length > 100) {
        this.auditLog = this.auditLog.slice(0, 100);
    }
    
    await this.save();
    return entry;
};

/**
 * Set game configuration
 * @param {string} gameName 
 * @param {object} config 
 */
guildConfigSchema.methods.setGameConfig = async function(gameName, config, performedBy = null) {
    const previous = this.games.get(gameName) ? { ...this.games.get(gameName).toObject() } : null;
    
    // Merge with existing or create new
    const existing = this.games.get(gameName) || {};
    const merged = { ...existing, ...config };
    
    this.games.set(gameName, merged);
    
    if (performedBy) {
        await this.addAuditLog('GAME_CONFIG_UPDATE', performedBy, {
            game: gameName,
            previousValue: previous,
            newValue: merged
        });
    } else {
        await this.save();
    }
    
    return merged;
};

/**
 * Set channel configuration
 * @param {string} channelId 
 * @param {object} config 
 */
guildConfigSchema.methods.setChannelConfig = async function(channelId, config, performedBy = null) {
    const previous = this.channels.get(channelId) ? { ...this.channels.get(channelId).toObject() } : null;
    
    const existing = this.channels.get(channelId) || { channelId };
    const merged = { ...existing, ...config, channelId };
    
    this.channels.set(channelId, merged);
    
    if (performedBy) {
        await this.addAuditLog('CHANNEL_CONFIG_UPDATE', performedBy, {
            channelId,
            previousValue: previous,
            newValue: merged
        });
    } else {
        await this.save();
    }
    
    return merged;
};

/**
 * Toggle a game's enabled state
 * @param {string} gameName 
 * @param {boolean} enabled 
 */
guildConfigSchema.methods.toggleGame = async function(gameName, enabled, performedBy = null) {
    return this.setGameConfig(gameName, { enabled }, performedBy);
};

/**
 * Get public config safe for API responses
 * @returns {object}
 */
guildConfigSchema.methods.toPublicConfig = function() {
    return {
        guildId: this.guildId,
        guildName: this.guildName,
        guildIcon: this.guildIcon,
        prefix: this.prefix,
        botEnabled: this.botEnabled,
        gamesPaused: this.gamesPaused,
        economyEnabled: this.economyEnabled,
        defaultMinBet: this.defaultMinBet,
        defaultMaxBet: this.defaultMaxBet,
        welcomeBonus: this.welcomeBonus,
        dailyAmount: this.dailyAmount,
        games: Object.fromEntries(this.games || new Map()),
        channels: Object.fromEntries(this.channels || new Map()),
        disabledCommands: this.disabledCommands,
        blacklistedChannels: this.blacklistedChannels,
        casinoOnlyChannels: this.casinoOnlyChannels,
        managerRoles: this.managerRoles,
        features: this.features,
        premiumTier: this.premiumTier,
        antiSpam: this.antiSpam,
        logChannelId: this.logChannelId,
        updatedAt: this.updatedAt
    };
};

/**
 * Get resolved config with all defaults applied
 * @returns {object}
 */
guildConfigSchema.methods.toResolvedConfig = function() {
    return {
        ...this.toPublicConfig(),
        auditLog: this.auditLog.slice(0, 10), // Only last 10 for resolved
        bannedUsersCount: this.bannedUsers.length
    };
};

// ─────────────────────────────────────────────────────────────────────────────
// MODEL EXPORT
// ─────────────────────────────────────────────────────────────────────────────

const GuildConfig = mongoose.models.GuildConfig || mongoose.model('GuildConfig', guildConfigSchema);

module.exports = GuildConfig;
