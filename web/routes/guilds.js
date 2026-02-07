/**
 * Guild Configuration Routes
 * 
 * Comprehensive API for managing guild configurations:
 * - Server settings
 * - Game configurations
 * - Channel controls
 * - Permission management
 * - Audit logs
 * 
 * All routes require authentication and proper permissions.
 */

const express = require('express');
const router = express.Router();

const { requireAuth } = require('../auth/session');
const { adminLimiter } = require('../middleware/rateLimiter');
const { body, param, query, validationResult } = require('express-validator');

// Import core services
const configResolver = require('../../core/ConfigResolver');
const permissionService = require('../../core/PermissionService');
const auditService = require('../../core/AuditService');
const gameRegistry = require('../../core/GameRegistry');
const cooldownManager = require('../../core/CooldownManager');
const GuildConfig = require('../../models/GuildConfig');

// ─────────────────────────────────────────────────────────────────────────────
// MIDDLEWARE
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Validation error handler
 */
function handleValidation(req, res, next) {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({
            error: 'Validation failed',
            details: errors.array().map(e => ({
                field: e.path,
                message: e.msg
            }))
        });
    }
    next();
}

/**
 * Verify user has access to guild
 */
async function requireGuildAccess(req, res, next) {
    const { guildId } = req.params;
    const user = req.session?.user;
    
    if (!user || !guildId) {
        return res.status(401).json({ error: 'Unauthorized' });
    }
    
    const { canAccess, level, isReadOnly } = await permissionService.canAccessPanel(guildId, user);
    
    if (!canAccess) {
        return res.status(403).json({ error: 'You do not have access to manage this server' });
    }
    
    req.guildAccess = { level, isReadOnly };
    next();
}

/**
 * Require write access (not read-only)
 */
function requireWriteAccess(req, res, next) {
    if (req.guildAccess?.isReadOnly) {
        return res.status(403).json({ error: 'You have read-only access to this server' });
    }
    next();
}

// Apply rate limiting
router.use(adminLimiter);

// ─────────────────────────────────────────────────────────────────────────────
// GUILD LIST
// ─────────────────────────────────────────────────────────────────────────────

// Import Discord OAuth for refreshing guilds
const discordOAuth = require('../auth/discord');
const User = require('../models/User');
const botClientAccessor = require('../botClient');

/**
 * GET /api/guilds
 * Get list of guilds user can manage (including those without bot)
 */
router.get('/', requireAuth, async (req, res) => {
    try {
        const user = req.session.user;
        
        // Always refresh guilds from Discord to ensure we have latest permissions
        try {
            const dbUser = await User.findOne({ discordId: user.discordId });
            if (dbUser && dbUser.accessToken) {
                console.log('[Guilds API] Fetching fresh guilds from Discord...');
                const freshGuilds = await discordOAuth.getUserGuilds(dbUser.accessToken);
                console.log('[Guilds API] Got', freshGuilds.length, 'guilds from Discord');
                
                if (freshGuilds.length > 0) {
                    console.log('[Guilds API] First guild from Discord:', JSON.stringify(freshGuilds[0]));
                }
                
                // Update user's guilds with all fields
                const mappedGuilds = freshGuilds.map(g => ({
                    id: g.id,
                    name: g.name,
                    icon: g.icon,
                    owner: g.owner,
                    permissions: g.permissions,
                    isAdmin: (BigInt(g.permissions || '0') & BigInt(0x8)) === BigInt(0x8)
                }));
                
                dbUser.guilds = mappedGuilds;
                await dbUser.save();
                
                // Update session directly with the mapped guilds (not from DB)
                req.session.user.guilds = mappedGuilds;
                
                console.log('[Guilds API] Refreshed guilds for user', user.discordId, '- found', freshGuilds.length, 'guilds');
                if (mappedGuilds.length > 0) {
                    console.log('[Guilds API] Mapped guild:', JSON.stringify(mappedGuilds[0]));
                }
            } else {
                console.log('[Guilds API] No dbUser or accessToken found for', user.discordId);
            }
        } catch (refreshError) {
            console.error('[Guilds API] Failed to refresh guilds:', refreshError.message, refreshError.stack);
            // Continue with cached data
        }
        
        // Debug: log first guild to see what's in session
        if (req.session.user.guilds && req.session.user.guilds.length > 0) {
            console.log('[Guilds API] Sample guild from session:', JSON.stringify(req.session.user.guilds[0]));
        } else {
            console.log('[Guilds API] No guilds in session');
        }
        
        if (!req.session.user.guilds || !Array.isArray(req.session.user.guilds)) {
            return res.json({ guilds: [], botClientId: botClientAccessor.getClientId() });
        }
        
        // Get all manageable guilds (including those without bot)
        const manageableGuilds = [];
        
        for (const guild of req.session.user.guilds) {
            const { canAccess, level, isReadOnly } = await permissionService.canAccessPanel(guild.id, req.session.user);
            
            if (canAccess) {
                // Check if bot is in this guild
                const botInGuild = botClientAccessor.isInGuild(guild.id);
                
                let guildData = {
                    id: guild.id,
                    name: guild.name,
                    icon: guild.icon,
                    owner: guild.owner,
                    permissionLevel: level,
                    isReadOnly,
                    botInGuild // Important: tells frontend if bot is in the server
                };
                
                // Only fetch config if bot is in the guild
                if (botInGuild) {
                    try {
                        const config = await configResolver.getConfig(guild.id, { name: guild.name });
                        guildData.botEnabled = config.botEnabled;
                        guildData.gamesPaused = config.gamesPaused;
                        guildData.prefix = config.prefix;
                    } catch (err) {
                        console.log('[Guilds API] Failed to get config for', guild.id);
                    }
                }
                
                manageableGuilds.push(guildData);
            }
        }
        
        // Return guilds and bot client ID for invite link generation
        res.json({ 
            guilds: manageableGuilds,
            botClientId: botClientAccessor.getClientId()
        });
        
    } catch (error) {
        console.error('Get guilds error:', error);
        res.status(500).json({ error: 'Failed to get guilds' });
    }
});

// ─────────────────────────────────────────────────────────────────────────────
// GUILD CONFIGURATION
// ─────────────────────────────────────────────────────────────────────────────

/**
 * GET /api/guilds/:guildId
 * Get full guild configuration
 */
router.get(
    '/:guildId',
    requireAuth,
    param('guildId').matches(/^\d{17,19}$/),
    handleValidation,
    requireGuildAccess,
    async (req, res) => {
        try {
            const { guildId } = req.params;
            const config = await configResolver.getConfig(guildId);
            
            res.json({
                config: config.toPublicConfig(),
                permissionLevel: req.guildAccess.level,
                isReadOnly: req.guildAccess.isReadOnly,
                availableGames: gameRegistry.getAllInfo()
            });
            
        } catch (error) {
            console.error('Get guild config error:', error);
            res.status(500).json({ error: 'Failed to get guild configuration' });
        }
    }
);

/**
 * PATCH /api/guilds/:guildId
 * Update guild configuration
 */
router.patch(
    '/:guildId',
    requireAuth,
    param('guildId').matches(/^\d{17,19}$/),
    body('prefix').optional().isString().isLength({ min: 1, max: 10 }),
    body('botEnabled').optional().isBoolean(),
    body('gamesPaused').optional().isBoolean(),
    body('economyEnabled').optional().isBoolean(),
    body('defaultMinBet').optional().isInt({ min: 0 }),
    body('defaultMaxBet').optional().isInt({ min: 0 }),
    body('welcomeBonus').optional().isInt({ min: 0 }),
    body('dailyAmount').optional().isInt({ min: 0 }),
    body('globalCooldown').optional().isInt({ min: 0, max: 60 }),
    body('logChannelId').optional().matches(/^\d{17,19}$|^$/),
    handleValidation,
    requireGuildAccess,
    requireWriteAccess,
    async (req, res) => {
        try {
            const { guildId } = req.params;
            const userId = req.session.user.discordId;
            
            // Extract allowed fields
            const allowedFields = [
                'prefix', 'botEnabled', 'gamesPaused', 'economyEnabled',
                'defaultMinBet', 'defaultMaxBet', 'welcomeBonus', 'dailyAmount',
                'globalCooldown', 'logChannelId'
            ];
            
            const updates = {};
            for (const field of allowedFields) {
                if (req.body[field] !== undefined) {
                    updates[field] = req.body[field];
                }
            }
            
            if (Object.keys(updates).length === 0) {
                return res.status(400).json({ error: 'No valid fields to update' });
            }
            
            // Check permission for sensitive fields
            if (updates.botEnabled !== undefined) {
                const canToggleBot = await permissionService.canPerform(guildId, null, 'config.toggle_bot');
                if (!canToggleBot && req.guildAccess.level < 4) { // ADMIN level
                    return res.status(403).json({ error: 'Only administrators can enable/disable the bot' });
                }
            }
            
            // Get current config for audit
            const config = await configResolver.getConfig(guildId);
            const previousValues = {};
            for (const field of Object.keys(updates)) {
                previousValues[field] = config[field];
            }
            
            // Apply updates
            const updatedConfig = await configResolver.updateConfig(guildId, updates, userId);
            
            // Audit log
            await auditService.log({
                guildId,
                action: 'CONFIG_UPDATE',
                category: 'config',
                performedBy: userId,
                previousValue: previousValues,
                newValue: updates,
                source: 'web_panel'
            });
            
            res.json({
                success: true,
                config: updatedConfig.toPublicConfig()
            });
            
        } catch (error) {
            console.error('Update guild config error:', error);
            res.status(500).json({ error: 'Failed to update guild configuration' });
        }
    }
);

// ─────────────────────────────────────────────────────────────────────────────
// GAME CONFIGURATION
// ─────────────────────────────────────────────────────────────────────────────

/**
 * GET /api/guilds/:guildId/games
 * Get all game configurations
 */
router.get(
    '/:guildId/games',
    requireAuth,
    param('guildId').matches(/^\d{17,19}$/),
    handleValidation,
    requireGuildAccess,
    async (req, res) => {
        try {
            const { guildId } = req.params;
            const gameConfigs = await configResolver.getAllGameConfigs(guildId);
            const gameInfo = gameRegistry.getAllInfo();
            
            // Merge game info with configs
            const games = gameInfo.map(info => ({
                ...info,
                config: gameConfigs[info.id] || info.defaults
            }));
            
            res.json({ games });
            
        } catch (error) {
            console.error('Get game configs error:', error);
            res.status(500).json({ error: 'Failed to get game configurations' });
        }
    }
);

/**
 * GET /api/guilds/:guildId/games/:gameId
 * Get specific game configuration
 */
router.get(
    '/:guildId/games/:gameId',
    requireAuth,
    param('guildId').matches(/^\d{17,19}$/),
    param('gameId').isString(),
    handleValidation,
    requireGuildAccess,
    async (req, res) => {
        try {
            const { guildId, gameId } = req.params;
            
            const gameInfo = gameRegistry.get(gameId);
            if (!gameInfo) {
                return res.status(404).json({ error: 'Game not found' });
            }
            
            const config = await configResolver.getGameConfig(guildId, null, gameId);
            
            res.json({
                game: {
                    ...gameRegistry.getInfo(gameId),
                    config
                }
            });
            
        } catch (error) {
            console.error('Get game config error:', error);
            res.status(500).json({ error: 'Failed to get game configuration' });
        }
    }
);

/**
 * PATCH /api/guilds/:guildId/games/:gameId
 * Update game configuration
 */
router.patch(
    '/:guildId/games/:gameId',
    requireAuth,
    param('guildId').matches(/^\d{17,19}$/),
    param('gameId').isString(),
    body('enabled').optional().isBoolean(),
    body('minBet').optional().isInt({ min: 0 }),
    body('maxBet').optional().isInt({ min: 0 }),
    body('winRate').optional().custom(v => v === null || (typeof v === 'number' && v >= 0 && v <= 100)),
    body('houseEdge').optional().custom(v => v === null || (typeof v === 'number' && v >= 0 && v <= 50)),
    body('userCooldown').optional().isInt({ min: 0 }),
    body('channelCooldown').optional().isInt({ min: 0 }),
    body('betWindow').optional().isInt({ min: 5, max: 300 }),
    body('gameTimeout').optional().isInt({ min: 30, max: 1800 }),
    body('payoutMultiplier').optional().isFloat({ min: 0.1, max: 10 }),
    body('customRules').optional().isObject(),
    handleValidation,
    requireGuildAccess,
    requireWriteAccess,
    async (req, res) => {
        try {
            const { guildId, gameId } = req.params;
            const userId = req.session.user.discordId;
            
            const gameInfo = gameRegistry.get(gameId);
            if (!gameInfo) {
                return res.status(404).json({ error: 'Game not found' });
            }
            
            // Extract allowed fields
            const allowedFields = [
                'enabled', 'minBet', 'maxBet', 'winRate', 'houseEdge',
                'userCooldown', 'channelCooldown', 'betWindow', 'gameTimeout',
                'payoutMultiplier', 'customRules'
            ];
            
            const updates = {};
            for (const field of allowedFields) {
                if (req.body[field] !== undefined) {
                    updates[field] = req.body[field];
                }
            }
            
            if (Object.keys(updates).length === 0) {
                return res.status(400).json({ error: 'No valid fields to update' });
            }
            
            // Check permission for sensitive fields
            if (updates.winRate !== undefined || updates.houseEdge !== undefined) {
                if (req.guildAccess.level < 4) { // ADMIN level
                    return res.status(403).json({ error: 'Only administrators can modify win rates' });
                }
            }
            
            // Get current for audit
            const currentConfig = await configResolver.getGameConfig(guildId, null, gameId);
            
            // Validate and apply
            const validation = gameRegistry.validateConfig(gameId, updates);
            if (!validation.valid) {
                return res.status(400).json({ error: validation.errors.join(', ') });
            }
            
            const updatedConfig = await configResolver.updateGameConfig(guildId, gameId, updates, userId);
            
            // Audit log
            await auditService.logGameChange(guildId, userId, gameId, currentConfig, updatedConfig, 'web_panel');
            
            res.json({
                success: true,
                config: updatedConfig
            });
            
        } catch (error) {
            console.error('Update game config error:', error);
            res.status(500).json({ error: 'Failed to update game configuration' });
        }
    }
);

/**
 * POST /api/guilds/:guildId/games/:gameId/toggle
 * Quick toggle game enabled/disabled
 */
router.post(
    '/:guildId/games/:gameId/toggle',
    requireAuth,
    param('guildId').matches(/^\d{17,19}$/),
    param('gameId').isString(),
    body('enabled').isBoolean(),
    handleValidation,
    requireGuildAccess,
    requireWriteAccess,
    async (req, res) => {
        try {
            const { guildId, gameId } = req.params;
            const { enabled } = req.body;
            const userId = req.session.user.discordId;
            
            const gameInfo = gameRegistry.get(gameId);
            if (!gameInfo) {
                return res.status(404).json({ error: 'Game not found' });
            }
            
            await configResolver.toggleGame(guildId, gameId, enabled, userId);
            
            await auditService.log({
                guildId,
                action: 'GAME_TOGGLE',
                category: 'game',
                performedBy: userId,
                target: { type: 'game', name: gameId },
                newValue: { enabled },
                source: 'web_panel'
            });
            
            res.json({ success: true, gameId, enabled });
            
        } catch (error) {
            console.error('Toggle game error:', error);
            res.status(500).json({ error: 'Failed to toggle game' });
        }
    }
);

// ─────────────────────────────────────────────────────────────────────────────
// CHANNEL CONFIGURATION
// ─────────────────────────────────────────────────────────────────────────────

/**
 * GET /api/guilds/:guildId/channels
 * Get all channel configurations
 */
router.get(
    '/:guildId/channels',
    requireAuth,
    param('guildId').matches(/^\d{17,19}$/),
    handleValidation,
    requireGuildAccess,
    async (req, res) => {
        try {
            const { guildId } = req.params;
            const config = await configResolver.getConfig(guildId);
            
            res.json({
                channels: Object.fromEntries(config.channels || new Map()),
                blacklistedChannels: config.blacklistedChannels,
                casinoOnlyChannels: config.casinoOnlyChannels
            });
            
        } catch (error) {
            console.error('Get channel configs error:', error);
            res.status(500).json({ error: 'Failed to get channel configurations' });
        }
    }
);

/**
 * PATCH /api/guilds/:guildId/channels/:channelId
 * Update channel configuration
 */
router.patch(
    '/:guildId/channels/:channelId',
    requireAuth,
    param('guildId').matches(/^\d{17,19}$/),
    param('channelId').matches(/^\d{17,19}$/),
    body('enabled').optional().isBoolean(),
    body('blacklisted').optional().isBoolean(),
    body('casinoOnly').optional().isBoolean(),
    body('cooldownOverride').optional().custom(v => v === null || (typeof v === 'number' && v >= 0)),
    body('channelName').optional().isString(),
    handleValidation,
    requireGuildAccess,
    requireWriteAccess,
    async (req, res) => {
        try {
            const { guildId, channelId } = req.params;
            const userId = req.session.user.discordId;
            
            const allowedFields = ['enabled', 'blacklisted', 'casinoOnly', 'cooldownOverride', 'channelName'];
            const updates = {};
            
            for (const field of allowedFields) {
                if (req.body[field] !== undefined) {
                    updates[field] = req.body[field];
                }
            }
            
            if (Object.keys(updates).length === 0) {
                return res.status(400).json({ error: 'No valid fields to update' });
            }
            
            const updatedConfig = await configResolver.updateChannelConfig(guildId, channelId, updates, userId);
            
            await auditService.log({
                guildId,
                action: 'CHANNEL_CONFIG_UPDATE',
                category: 'channel',
                performedBy: userId,
                target: { type: 'channel', id: channelId },
                newValue: updates,
                source: 'web_panel'
            });
            
            res.json({ success: true, config: updatedConfig });
            
        } catch (error) {
            console.error('Update channel config error:', error);
            res.status(500).json({ error: 'Failed to update channel configuration' });
        }
    }
);

/**
 * POST /api/guilds/:guildId/channels/:channelId/blacklist
 * Toggle channel blacklist
 */
router.post(
    '/:guildId/channels/:channelId/blacklist',
    requireAuth,
    param('guildId').matches(/^\d{17,19}$/),
    param('channelId').matches(/^\d{17,19}$/),
    body('blacklisted').isBoolean(),
    handleValidation,
    requireGuildAccess,
    requireWriteAccess,
    async (req, res) => {
        try {
            const { guildId, channelId } = req.params;
            const { blacklisted } = req.body;
            const userId = req.session.user.discordId;
            
            const config = await configResolver.getConfig(guildId);
            
            if (blacklisted) {
                if (!config.blacklistedChannels.includes(channelId)) {
                    config.blacklistedChannels.push(channelId);
                }
            } else {
                config.blacklistedChannels = config.blacklistedChannels.filter(id => id !== channelId);
            }
            
            await config.save();
            configResolver.invalidate(guildId);
            
            await auditService.log({
                guildId,
                action: blacklisted ? 'CHANNEL_BLACKLIST' : 'CHANNEL_WHITELIST',
                category: 'channel',
                performedBy: userId,
                target: { type: 'channel', id: channelId },
                source: 'web_panel'
            });
            
            res.json({ success: true, blacklisted });
            
        } catch (error) {
            console.error('Toggle channel blacklist error:', error);
            res.status(500).json({ error: 'Failed to update channel blacklist' });
        }
    }
);

// ─────────────────────────────────────────────────────────────────────────────
// ROLE & PERMISSION MANAGEMENT
// ─────────────────────────────────────────────────────────────────────────────

/**
 * GET /api/guilds/:guildId/roles
 * Get role configuration
 */
router.get(
    '/:guildId/roles',
    requireAuth,
    param('guildId').matches(/^\d{17,19}$/),
    handleValidation,
    requireGuildAccess,
    async (req, res) => {
        try {
            const { guildId } = req.params;
            const config = await configResolver.getConfig(guildId);
            
            res.json({
                managerRoles: config.managerRoles,
                economyManagerRoles: config.economyManagerRoles,
                panelAccessRoles: config.panelAccessRoles
            });
            
        } catch (error) {
            console.error('Get roles error:', error);
            res.status(500).json({ error: 'Failed to get role configuration' });
        }
    }
);

/**
 * PATCH /api/guilds/:guildId/roles
 * Update role configuration
 */
router.patch(
    '/:guildId/roles',
    requireAuth,
    param('guildId').matches(/^\d{17,19}$/),
    body('managerRoles').optional().isArray(),
    body('economyManagerRoles').optional().isArray(),
    body('panelAccessRoles').optional().isArray(),
    handleValidation,
    requireGuildAccess,
    requireWriteAccess,
    async (req, res) => {
        try {
            const { guildId } = req.params;
            const userId = req.session.user.discordId;
            
            // Only admins can modify manager roles
            if (req.guildAccess.level < 4) {
                return res.status(403).json({ error: 'Only administrators can modify role configuration' });
            }
            
            const config = await configResolver.getConfig(guildId);
            const previousRoles = {
                managerRoles: [...config.managerRoles],
                economyManagerRoles: [...config.economyManagerRoles],
                panelAccessRoles: [...config.panelAccessRoles]
            };
            
            // Validate role IDs
            const roleIdPattern = /^\d{17,19}$/;
            
            if (req.body.managerRoles) {
                if (!req.body.managerRoles.every(id => roleIdPattern.test(id))) {
                    return res.status(400).json({ error: 'Invalid role ID format' });
                }
                config.managerRoles = req.body.managerRoles;
            }
            
            if (req.body.economyManagerRoles) {
                if (!req.body.economyManagerRoles.every(id => roleIdPattern.test(id))) {
                    return res.status(400).json({ error: 'Invalid role ID format' });
                }
                config.economyManagerRoles = req.body.economyManagerRoles;
            }
            
            if (req.body.panelAccessRoles) {
                if (!req.body.panelAccessRoles.every(id => roleIdPattern.test(id))) {
                    return res.status(400).json({ error: 'Invalid role ID format' });
                }
                config.panelAccessRoles = req.body.panelAccessRoles;
            }
            
            await config.save();
            configResolver.invalidate(guildId);
            permissionService.invalidateGuild(guildId);
            
            await auditService.log({
                guildId,
                action: 'PERMISSION_CHANGE',
                category: 'permission',
                performedBy: userId,
                previousValue: previousRoles,
                newValue: {
                    managerRoles: config.managerRoles,
                    economyManagerRoles: config.economyManagerRoles,
                    panelAccessRoles: config.panelAccessRoles
                },
                source: 'web_panel'
            });
            
            res.json({
                success: true,
                managerRoles: config.managerRoles,
                economyManagerRoles: config.economyManagerRoles,
                panelAccessRoles: config.panelAccessRoles
            });
            
        } catch (error) {
            console.error('Update roles error:', error);
            res.status(500).json({ error: 'Failed to update role configuration' });
        }
    }
);

// ─────────────────────────────────────────────────────────────────────────────
// USER BAN MANAGEMENT
// ─────────────────────────────────────────────────────────────────────────────

/**
 * GET /api/guilds/:guildId/bans
 * Get banned users
 */
router.get(
    '/:guildId/bans',
    requireAuth,
    param('guildId').matches(/^\d{17,19}$/),
    handleValidation,
    requireGuildAccess,
    async (req, res) => {
        try {
            const { guildId } = req.params;
            const config = await configResolver.getConfig(guildId);
            
            // Filter out expired bans
            const now = new Date();
            const activeBans = config.bannedUsers.filter(ban => 
                !ban.expiresAt || ban.expiresAt > now
            );
            
            res.json({ bans: activeBans });
            
        } catch (error) {
            console.error('Get bans error:', error);
            res.status(500).json({ error: 'Failed to get banned users' });
        }
    }
);

/**
 * POST /api/guilds/:guildId/bans
 * Ban a user
 */
router.post(
    '/:guildId/bans',
    requireAuth,
    param('guildId').matches(/^\d{17,19}$/),
    body('userId').matches(/^\d{17,19}$/),
    body('reason').optional().isString().isLength({ max: 500 }),
    body('duration').optional().isInt({ min: 0 }), // Minutes, 0 = permanent
    handleValidation,
    requireGuildAccess,
    requireWriteAccess,
    async (req, res) => {
        try {
            const { guildId } = req.params;
            const { userId, reason, duration } = req.body;
            const performedBy = req.session.user.discordId;
            
            const config = await configResolver.getConfig(guildId);
            
            // Check if already banned
            const existingBan = config.bannedUsers.find(b => b.userId === userId);
            if (existingBan) {
                return res.status(400).json({ error: 'User is already banned' });
            }
            
            const ban = {
                userId,
                reason: reason || 'No reason provided',
                bannedBy: performedBy,
                bannedAt: new Date(),
                expiresAt: duration > 0 ? new Date(Date.now() + duration * 60 * 1000) : null
            };
            
            config.bannedUsers.push(ban);
            await config.save();
            configResolver.invalidate(guildId);
            
            await auditService.logModeration(guildId, performedBy, 'USER_BAN', userId, reason, 'web_panel');
            
            res.json({ success: true, ban });
            
        } catch (error) {
            console.error('Ban user error:', error);
            res.status(500).json({ error: 'Failed to ban user' });
        }
    }
);

/**
 * DELETE /api/guilds/:guildId/bans/:userId
 * Unban a user
 */
router.delete(
    '/:guildId/bans/:userId',
    requireAuth,
    param('guildId').matches(/^\d{17,19}$/),
    param('userId').matches(/^\d{17,19}$/),
    handleValidation,
    requireGuildAccess,
    requireWriteAccess,
    async (req, res) => {
        try {
            const { guildId, userId } = req.params;
            const performedBy = req.session.user.discordId;
            
            const config = await configResolver.getConfig(guildId);
            
            const banIndex = config.bannedUsers.findIndex(b => b.userId === userId);
            if (banIndex === -1) {
                return res.status(404).json({ error: 'User is not banned' });
            }
            
            config.bannedUsers.splice(banIndex, 1);
            await config.save();
            configResolver.invalidate(guildId);
            
            // Clear any cooldowns for the user
            await cooldownManager.clearUserCooldowns(guildId, userId);
            
            await auditService.logModeration(guildId, performedBy, 'USER_UNBAN', userId, null, 'web_panel');
            
            res.json({ success: true });
            
        } catch (error) {
            console.error('Unban user error:', error);
            res.status(500).json({ error: 'Failed to unban user' });
        }
    }
);

// ─────────────────────────────────────────────────────────────────────────────
// AUDIT LOGS
// ─────────────────────────────────────────────────────────────────────────────

/**
 * GET /api/guilds/:guildId/audit
 * Get audit logs
 */
router.get(
    '/:guildId/audit',
    requireAuth,
    param('guildId').matches(/^\d{17,19}$/),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('skip').optional().isInt({ min: 0 }),
    query('category').optional().isString(),
    query('action').optional().isString(),
    handleValidation,
    requireGuildAccess,
    async (req, res) => {
        try {
            const { guildId } = req.params;
            const { limit = 50, skip = 0, category, action } = req.query;
            
            const result = await auditService.getLogs(guildId, {
                limit: parseInt(limit),
                skip: parseInt(skip),
                category,
                action
            });
            
            res.json(result);
            
        } catch (error) {
            console.error('Get audit logs error:', error);
            res.status(500).json({ error: 'Failed to get audit logs' });
        }
    }
);

/**
 * GET /api/guilds/:guildId/audit/summary
 * Get audit activity summary
 */
router.get(
    '/:guildId/audit/summary',
    requireAuth,
    param('guildId').matches(/^\d{17,19}$/),
    query('hours').optional().isInt({ min: 1, max: 168 }),
    handleValidation,
    requireGuildAccess,
    async (req, res) => {
        try {
            const { guildId } = req.params;
            const hours = parseInt(req.query.hours) || 24;
            
            const summary = await auditService.getActivitySummary(guildId, hours);
            
            res.json(summary);
            
        } catch (error) {
            console.error('Get audit summary error:', error);
            res.status(500).json({ error: 'Failed to get audit summary' });
        }
    }
);

// ─────────────────────────────────────────────────────────────────────────────
// FEATURE FLAGS
// ─────────────────────────────────────────────────────────────────────────────

/**
 * PATCH /api/guilds/:guildId/features
 * Update feature flags
 */
router.patch(
    '/:guildId/features',
    requireAuth,
    param('guildId').matches(/^\d{17,19}$/),
    body('features').isObject(),
    handleValidation,
    requireGuildAccess,
    requireWriteAccess,
    async (req, res) => {
        try {
            const { guildId } = req.params;
            const { features } = req.body;
            const userId = req.session.user.discordId;
            
            const config = await configResolver.getConfig(guildId);
            const previousFeatures = { ...config.features };
            
            // Only allow toggling known features
            const allowedFeatures = ['leaderboards', 'dailyRewards', 'robbing'];
            
            for (const [key, value] of Object.entries(features)) {
                if (allowedFeatures.includes(key) && typeof value === 'boolean') {
                    config.features[key] = value;
                }
            }
            
            await config.save();
            configResolver.invalidate(guildId);
            
            await auditService.log({
                guildId,
                action: 'CONFIG_UPDATE',
                category: 'config',
                performedBy: userId,
                previousValue: previousFeatures,
                newValue: config.features,
                source: 'web_panel'
            });
            
            res.json({ success: true, features: config.features });
            
        } catch (error) {
            console.error('Update features error:', error);
            res.status(500).json({ error: 'Failed to update features' });
        }
    }
);

// ─────────────────────────────────────────────────────────────────────────────
// ECONOMY MANAGEMENT
// ─────────────────────────────────────────────────────────────────────────────

/**
 * GET /api/guilds/:guildId/economy
 * Get economy configuration
 */
router.get(
    '/:guildId/economy',
    requireAuth,
    param('guildId').matches(/^\d{17,19}$/),
    handleValidation,
    requireGuildAccess,
    async (req, res) => {
        try {
            const { guildId } = req.params;
            const config = await configResolver.getConfig(guildId);
            
            res.json({
                economy: {
                    currencySymbol: config.currencySymbol || '$',
                    startBalance: config.startBalance || 1000,
                    welcomeBonus: config.welcomeBonus || 1000,
                    dailyAmount: config.dailyAmount || 500,
                    maxBalance: config.maxBalance || { cash: null, bank: null },
                    moneyAuditLog: config.moneyAuditLog || { enabled: false, channelId: null },
                    roleIncome: config.roleIncome || [],
                    commandCooldowns: config.commandCooldowns || {
                        work: 3600000,
                        slut: 1800000,
                        crime: 7200000,
                        rob: 10800000
                    },
                    fineAmounts: config.fineAmounts || {
                        rob: { min: 100, max: 500 },
                        crime: { min: 200, max: 600 }
                    },
                    failRates: config.failRates || {
                        rob: 65,
                        crime: 50
                    },
                    chatMoney: config.chatMoney || {
                        enabled: false,
                        minAmount: 1,
                        maxAmount: 10,
                        cooldown: 60000,
                        enabledChannels: [],
                        disabledChannels: []
                    },
                    gameCooldowns: config.gameCooldowns || { maxUsages: 0, duration: 0 },
                    slotMachineSymbols: config.slotMachineSymbols || [],
                    cockfightWinChance: config.cockfightWinChance || { start: 50, max: 85 },
                    defaultMinBet: config.defaultMinBet || 10,
                    defaultMaxBet: config.defaultMaxBet || 1000000
                }
            });
            
        } catch (error) {
            console.error('Get economy config error:', error);
            res.status(500).json({ error: 'Failed to get economy configuration' });
        }
    }
);

/**
 * PATCH /api/guilds/:guildId/economy
 * Update economy configuration
 */
router.patch(
    '/:guildId/economy',
    requireAuth,
    param('guildId').matches(/^\d{17,19}$/),
    body('currencySymbol').optional().isString().isLength({ min: 1, max: 10 }),
    body('startBalance').optional().isInt({ min: 0 }),
    body('welcomeBonus').optional().isInt({ min: 0 }),
    body('dailyAmount').optional().isInt({ min: 0 }),
    body('maxBalance').optional().isObject(),
    body('moneyAuditLog').optional().isObject(),
    body('commandCooldowns').optional().isObject(),
    body('fineAmounts').optional().isObject(),
    body('failRates').optional().isObject(),
    body('chatMoney').optional().isObject(),
    body('gameCooldowns').optional().isObject(),
    body('cockfightWinChance').optional().isObject(),
    body('defaultMinBet').optional().isInt({ min: 0 }),
    body('defaultMaxBet').optional().isInt({ min: 0 }),
    handleValidation,
    requireGuildAccess,
    requireWriteAccess,
    async (req, res) => {
        try {
            const { guildId } = req.params;
            const userId = req.session.user.discordId;
            
            const config = await configResolver.getConfig(guildId);
            const previousValues = {};
            
            // List of updatable economy fields
            const economyFields = [
                'currencySymbol', 'startBalance', 'welcomeBonus', 'dailyAmount',
                'maxBalance', 'moneyAuditLog', 'commandCooldowns', 'fineAmounts',
                'failRates', 'chatMoney', 'gameCooldowns', 'cockfightWinChance',
                'defaultMinBet', 'defaultMaxBet'
            ];
            
            const updates = {};
            for (const field of economyFields) {
                if (req.body[field] !== undefined) {
                    previousValues[field] = config[field];
                    updates[field] = req.body[field];
                }
            }
            
            if (Object.keys(updates).length === 0) {
                return res.status(400).json({ error: 'No valid fields to update' });
            }
            
            // Apply updates
            for (const [key, value] of Object.entries(updates)) {
                config[key] = value;
            }
            
            await config.save();
            configResolver.invalidate(guildId);
            
            // Audit log
            await auditService.log({
                guildId,
                action: 'ECONOMY_CONFIG_UPDATE',
                category: 'economy',
                performedBy: userId,
                previousValue: previousValues,
                newValue: updates,
                source: 'web_panel'
            });
            
            res.json({ success: true, economy: updates });
            
        } catch (error) {
            console.error('Update economy config error:', error);
            res.status(500).json({ error: 'Failed to update economy configuration' });
        }
    }
);

/**
 * POST /api/guilds/:guildId/economy/role-income
 * Add role income configuration
 */
router.post(
    '/:guildId/economy/role-income',
    requireAuth,
    param('guildId').matches(/^\d{17,19}$/),
    body('roleId').matches(/^\d{17,19}$/),
    body('type').isIn(['cash', 'bank']),
    body('amount').isInt({ min: 1 }),
    body('interval').isInt({ min: 60000 }),
    body('channelId').optional().matches(/^\d{17,19}$|^$/),
    body('message').optional().isString().isLength({ max: 1000 }),
    handleValidation,
    requireGuildAccess,
    requireWriteAccess,
    async (req, res) => {
        try {
            const { guildId } = req.params;
            const { roleId, type, amount, interval, channelId, message } = req.body;
            const userId = req.session.user.discordId;
            
            const config = await configResolver.getConfig(guildId);
            
            // Check if role income already exists for this role
            const existingIndex = config.roleIncome.findIndex(r => r.roleId === roleId);
            
            const newRoleIncome = {
                roleId,
                type: type || 'cash',
                amount,
                interval,
                channelId: channelId || null,
                message: message || null,
                lastPayout: null
            };
            
            if (existingIndex >= 0) {
                config.roleIncome[existingIndex] = newRoleIncome;
            } else {
                config.roleIncome.push(newRoleIncome);
            }
            
            await config.save();
            configResolver.invalidate(guildId);
            
            await auditService.log({
                guildId,
                action: 'ROLE_INCOME_ADD',
                category: 'economy',
                performedBy: userId,
                newValue: newRoleIncome,
                source: 'web_panel'
            });
            
            res.json({ success: true, roleIncome: config.roleIncome });
            
        } catch (error) {
            console.error('Add role income error:', error);
            res.status(500).json({ error: 'Failed to add role income' });
        }
    }
);

/**
 * DELETE /api/guilds/:guildId/economy/role-income/:roleId
 * Remove role income configuration
 */
router.delete(
    '/:guildId/economy/role-income/:roleId',
    requireAuth,
    param('guildId').matches(/^\d{17,19}$/),
    param('roleId').matches(/^\d{17,19}$/),
    handleValidation,
    requireGuildAccess,
    requireWriteAccess,
    async (req, res) => {
        try {
            const { guildId, roleId } = req.params;
            const userId = req.session.user.discordId;
            
            const config = await configResolver.getConfig(guildId);
            
            const removedIndex = config.roleIncome.findIndex(r => r.roleId === roleId);
            if (removedIndex === -1) {
                return res.status(404).json({ error: 'Role income not found' });
            }
            
            const removed = config.roleIncome.splice(removedIndex, 1)[0];
            
            await config.save();
            configResolver.invalidate(guildId);
            
            await auditService.log({
                guildId,
                action: 'ROLE_INCOME_REMOVE',
                category: 'economy',
                performedBy: userId,
                previousValue: removed,
                source: 'web_panel'
            });
            
            res.json({ success: true, roleIncome: config.roleIncome });
            
        } catch (error) {
            console.error('Remove role income error:', error);
            res.status(500).json({ error: 'Failed to remove role income' });
        }
    }
);

/**
 * POST /api/guilds/:guildId/economy/slot-symbol
 * Add slot machine symbol
 */
router.post(
    '/:guildId/economy/slot-symbol',
    requireAuth,
    param('guildId').matches(/^\d{17,19}$/),
    body('symbol').isString().isLength({ min: 1, max: 10 }),
    body('multiplier').isFloat({ min: 0.1, max: 100 }),
    handleValidation,
    requireGuildAccess,
    requireWriteAccess,
    async (req, res) => {
        try {
            const { guildId } = req.params;
            const { symbol, multiplier } = req.body;
            const userId = req.session.user.discordId;
            
            const config = await configResolver.getConfig(guildId);
            
            // Check if symbol already exists
            const existingIndex = config.slotMachineSymbols.findIndex(s => s.symbol === symbol);
            
            if (existingIndex >= 0) {
                config.slotMachineSymbols[existingIndex].multiplier = multiplier;
            } else {
                config.slotMachineSymbols.push({ symbol, multiplier });
            }
            
            await config.save();
            configResolver.invalidate(guildId);
            
            await auditService.log({
                guildId,
                action: 'SLOT_SYMBOL_ADD',
                category: 'economy',
                performedBy: userId,
                newValue: { symbol, multiplier },
                source: 'web_panel'
            });
            
            res.json({ success: true, slotMachineSymbols: config.slotMachineSymbols });
            
        } catch (error) {
            console.error('Add slot symbol error:', error);
            res.status(500).json({ error: 'Failed to add slot symbol' });
        }
    }
);

/**
 * DELETE /api/guilds/:guildId/economy/slot-symbol/:symbol
 * Remove slot machine symbol
 */
router.delete(
    '/:guildId/economy/slot-symbol/:symbol',
    requireAuth,
    param('guildId').matches(/^\d{17,19}$/),
    param('symbol').isString(),
    handleValidation,
    requireGuildAccess,
    requireWriteAccess,
    async (req, res) => {
        try {
            const { guildId, symbol } = req.params;
            const userId = req.session.user.discordId;
            
            const config = await configResolver.getConfig(guildId);
            
            const removedIndex = config.slotMachineSymbols.findIndex(s => s.symbol === symbol);
            if (removedIndex === -1) {
                return res.status(404).json({ error: 'Slot symbol not found' });
            }
            
            const removed = config.slotMachineSymbols.splice(removedIndex, 1)[0];
            
            await config.save();
            configResolver.invalidate(guildId);
            
            await auditService.log({
                guildId,
                action: 'SLOT_SYMBOL_REMOVE',
                category: 'economy',
                performedBy: userId,
                previousValue: removed,
                source: 'web_panel'
            });
            
            res.json({ success: true, slotMachineSymbols: config.slotMachineSymbols });
            
        } catch (error) {
            console.error('Remove slot symbol error:', error);
            res.status(500).json({ error: 'Failed to remove slot symbol' });
        }
    }
);

module.exports = router;
