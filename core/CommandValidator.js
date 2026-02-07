/**
 * Command Validator Middleware
 * 
 * Centralized validation layer for all commands.
 * Validates:
 * - Server enabled
 * - Command enabled
 * - Channel allowed
 * - User permission
 * - Bet limits
 * - Cooldowns
 * - User not banned
 * - Anti-spam
 * 
 * This middleware runs BEFORE any command execution.
 */

const configResolver = require('./ConfigResolver');
const cooldownManager = require('./CooldownManager');
const permissionService = require('./PermissionService');
const gameRegistry = require('./GameRegistry');
const { EmbedBuilder } = require('discord.js');

// ─────────────────────────────────────────────────────────────────────────────
// ERROR TYPES
// ─────────────────────────────────────────────────────────────────────────────

const ValidationError = {
    BOT_DISABLED: 'BOT_DISABLED',
    GAMES_PAUSED: 'GAMES_PAUSED',
    COMMAND_DISABLED: 'COMMAND_DISABLED',
    GAME_DISABLED: 'GAME_DISABLED',
    CHANNEL_BLACKLISTED: 'CHANNEL_BLACKLISTED',
    CHANNEL_NOT_ALLOWED: 'CHANNEL_NOT_ALLOWED',
    USER_BANNED: 'USER_BANNED',
    INSUFFICIENT_PERMISSION: 'INSUFFICIENT_PERMISSION',
    BET_TOO_LOW: 'BET_TOO_LOW',
    BET_TOO_HIGH: 'BET_TOO_HIGH',
    INVALID_BET: 'INVALID_BET',
    ON_COOLDOWN: 'ON_COOLDOWN',
    RATE_LIMITED: 'RATE_LIMITED',
    ACTIVE_GAME: 'ACTIVE_GAME'
};

// ─────────────────────────────────────────────────────────────────────────────
// ERROR MESSAGES
// ─────────────────────────────────────────────────────────────────────────────

const ERROR_MESSAGES = {
    [ValidationError.BOT_DISABLED]: {
        title: '🔒 Bot Disabled',
        description: 'The bot is currently disabled in this server.',
        color: 'Red'
    },
    [ValidationError.GAMES_PAUSED]: {
        title: '⏸️ Games Paused',
        description: 'All games are currently paused in this server.',
        color: 'Yellow'
    },
    [ValidationError.COMMAND_DISABLED]: {
        title: '🚫 Command Disabled',
        description: 'This command is disabled in this server.',
        color: 'Red'
    },
    [ValidationError.GAME_DISABLED]: {
        title: '🎮 Game Disabled',
        description: 'This game is disabled in this server.',
        color: 'Red'
    },
    [ValidationError.CHANNEL_BLACKLISTED]: {
        title: '📵 Channel Blacklisted',
        description: 'Bot commands are not allowed in this channel.',
        color: 'Red'
    },
    [ValidationError.CHANNEL_NOT_ALLOWED]: {
        title: '📵 Wrong Channel',
        description: 'This command is not allowed in this channel.',
        color: 'Red'
    },
    [ValidationError.USER_BANNED]: {
        title: '⛔ Banned',
        description: 'You are banned from using this bot.',
        color: 'Red'
    },
    [ValidationError.INSUFFICIENT_PERMISSION]: {
        title: '🔐 Permission Denied',
        description: 'You do not have permission to use this command.',
        color: 'Red'
    },
    [ValidationError.BET_TOO_LOW]: {
        title: '💰 Bet Too Low',
        description: 'Your bet is below the minimum allowed.',
        color: 'Yellow'
    },
    [ValidationError.BET_TOO_HIGH]: {
        title: '💰 Bet Too High',
        description: 'Your bet exceeds the maximum allowed.',
        color: 'Yellow'
    },
    [ValidationError.INVALID_BET]: {
        title: '❌ Invalid Bet',
        description: 'Please enter a valid bet amount.',
        color: 'Red'
    },
    [ValidationError.ON_COOLDOWN]: {
        title: '⏰ Cooldown',
        description: 'You must wait before using this again.',
        color: 'Yellow'
    },
    [ValidationError.RATE_LIMITED]: {
        title: '🚦 Slow Down',
        description: 'You are sending commands too quickly.',
        color: 'Yellow'
    },
    [ValidationError.ACTIVE_GAME]: {
        title: '🎮 Active Game',
        description: 'You already have an active game. Finish it first!',
        color: 'Yellow'
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// VALIDATION RESULT
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Validation result object
 * @typedef {Object} ValidationResult
 * @property {boolean} valid - Whether validation passed
 * @property {string|null} error - Error type if failed
 * @property {string|null} message - Human-readable error message
 * @property {object|null} context - Additional context (cooldown remaining, limits, etc.)
 * @property {object|null} config - Resolved configuration for the command
 */

// ─────────────────────────────────────────────────────────────────────────────
// COMMAND VALIDATOR CLASS
// ─────────────────────────────────────────────────────────────────────────────

class CommandValidator {
    constructor() {
        // Rate limit tracking (in-memory for speed)
        this.rateLimits = new Map();
        this.RATE_LIMIT_WINDOW = 60 * 1000; // 1 minute
    }
    
    /**
     * Create error embed for user feedback
     * @param {string} errorType 
     * @param {object} context 
     * @returns {EmbedBuilder}
     */
    createErrorEmbed(errorType, context = {}) {
        const template = ERROR_MESSAGES[errorType] || {
            title: '❌ Error',
            description: 'An unknown error occurred.',
            color: 'Red'
        };
        
        let description = template.description;
        
        // Add context-specific info
        if (errorType === ValidationError.ON_COOLDOWN && context.remaining) {
            description = `Please wait **${context.remaining}** seconds before using this again.`;
        }
        
        if (errorType === ValidationError.BET_TOO_LOW && context.minBet) {
            description = `Minimum bet is **$${context.minBet.toLocaleString()}**.`;
        }
        
        if (errorType === ValidationError.BET_TOO_HIGH && context.maxBet) {
            description = `Maximum bet is **$${context.maxBet.toLocaleString()}**.`;
        }
        
        if (errorType === ValidationError.USER_BANNED && context.reason) {
            description = `You are banned from using this bot.\n**Reason:** ${context.reason}`;
            if (context.expiresAt) {
                description += `\n**Expires:** <t:${Math.floor(context.expiresAt.getTime() / 1000)}:R>`;
            }
        }
        
        if (errorType === ValidationError.ACTIVE_GAME && context.gameType) {
            description = `You have an active **${context.gameType}** game. Finish it first!`;
        }
        
        return new EmbedBuilder()
            .setTitle(template.title)
            .setDescription(description)
            .setColor(template.color)
            .setTimestamp();
    }
    
    /**
     * Validate a command execution
     * @param {object} options
     * @param {object} options.message - Discord message
     * @param {string} options.command - Command name
     * @param {string} options.game - Game name (if game command)
     * @param {number} options.betAmount - Bet amount (if applicable)
     * @param {boolean} options.requiresManager - If command requires manager permission
     * @param {boolean} options.requiresAdmin - If command requires admin permission
     * @returns {Promise<ValidationResult>}
     */
    async validate(options) {
        const {
            message,
            command,
            game = null,
            betAmount = null,
            requiresManager = false,
            requiresAdmin = false
        } = options;
        
        const guildId = message.guild?.id;
        const channelId = message.channel?.id;
        const userId = message.author?.id;
        const member = message.member;
        
        if (!guildId || !channelId || !userId) {
            return { valid: false, error: 'INVALID_CONTEXT', message: 'Invalid message context' };
        }
        
        try {
            // ═══════════════════════════════════════════════════════════════════
            // 1. BOT ENABLED CHECK
            // ═══════════════════════════════════════════════════════════════════
            
            const botEnabled = await configResolver.isBotEnabled(guildId);
            if (!botEnabled) {
                return {
                    valid: false,
                    error: ValidationError.BOT_DISABLED,
                    message: 'Bot is disabled in this server'
                };
            }
            
            // ═══════════════════════════════════════════════════════════════════
            // 2. USER BAN CHECK
            // ═══════════════════════════════════════════════════════════════════
            
            const ban = await configResolver.getUserBan(guildId, userId);
            if (ban) {
                return {
                    valid: false,
                    error: ValidationError.USER_BANNED,
                    message: 'User is banned',
                    context: { reason: ban.reason, expiresAt: ban.expiresAt }
                };
            }
            
            // ═══════════════════════════════════════════════════════════════════
            // 3. CHANNEL BLACKLIST CHECK
            // ═══════════════════════════════════════════════════════════════════
            
            const channelBlacklisted = await configResolver.isChannelBlacklisted(guildId, channelId);
            if (channelBlacklisted) {
                return {
                    valid: false,
                    error: ValidationError.CHANNEL_BLACKLISTED,
                    message: 'Channel is blacklisted'
                };
            }
            
            // ═══════════════════════════════════════════════════════════════════
            // 4. COMMAND ENABLED CHECK
            // ═══════════════════════════════════════════════════════════════════
            
            const commandEnabled = await configResolver.isCommandEnabled(guildId, command, channelId);
            if (!commandEnabled) {
                return {
                    valid: false,
                    error: ValidationError.COMMAND_DISABLED,
                    message: `Command '${command}' is disabled`
                };
            }
            
            // ═══════════════════════════════════════════════════════════════════
            // 5. PERMISSION CHECK
            // ═══════════════════════════════════════════════════════════════════
            
            if (requiresAdmin) {
                const isAdmin = await permissionService.isAdmin(guildId, member);
                if (!isAdmin) {
                    return {
                        valid: false,
                        error: ValidationError.INSUFFICIENT_PERMISSION,
                        message: 'Requires administrator permission'
                    };
                }
            } else if (requiresManager) {
                const isManager = await configResolver.isManager(guildId, member);
                if (!isManager) {
                    return {
                        valid: false,
                        error: ValidationError.INSUFFICIENT_PERMISSION,
                        message: 'Requires manager permission'
                    };
                }
            }
            
            // ═══════════════════════════════════════════════════════════════════
            // 6. RATE LIMIT CHECK
            // ═══════════════════════════════════════════════════════════════════
            
            const rateLimited = await this.checkRateLimit(guildId, userId);
            if (rateLimited) {
                return {
                    valid: false,
                    error: ValidationError.RATE_LIMITED,
                    message: 'Rate limited'
                };
            }
            
            // ═══════════════════════════════════════════════════════════════════
            // 7. GAME-SPECIFIC CHECKS
            // ═══════════════════════════════════════════════════════════════════
            
            let gameConfig = null;
            
            if (game) {
                // Check if games are paused
                const gamesPaused = await configResolver.areGamesPaused(guildId);
                if (gamesPaused) {
                    return {
                        valid: false,
                        error: ValidationError.GAMES_PAUSED,
                        message: 'Games are paused'
                    };
                }
                
                // Check if game is enabled
                const gameEnabled = await configResolver.isGameEnabledInChannel(guildId, channelId, game);
                if (!gameEnabled) {
                    return {
                        valid: false,
                        error: ValidationError.GAME_DISABLED,
                        message: `Game '${game}' is disabled`
                    };
                }
                
                // Get game config
                gameConfig = await configResolver.getGameConfig(guildId, channelId, game);
                
                // Check cooldown
                const cooldownResult = await cooldownManager.checkCooldown({
                    guildId,
                    channelId,
                    userId,
                    scope: game,
                    type: 'game'
                });
                
                if (cooldownResult.onCooldown) {
                    return {
                        valid: false,
                        error: ValidationError.ON_COOLDOWN,
                        message: `On cooldown for ${cooldownResult.remaining} seconds`,
                        context: { remaining: cooldownResult.remaining, expiresAt: cooldownResult.expiresAt }
                    };
                }
                
                // Validate bet if provided
                if (betAmount !== null) {
                    const betValidation = await configResolver.validateBet(guildId, channelId, game, betAmount);
                    
                    if (!betValidation.valid) {
                        let errorType = ValidationError.INVALID_BET;
                        
                        if (betAmount < betValidation.limits.minBet) {
                            errorType = ValidationError.BET_TOO_LOW;
                        } else if (betAmount > betValidation.limits.maxBet) {
                            errorType = ValidationError.BET_TOO_HIGH;
                        }
                        
                        return {
                            valid: false,
                            error: errorType,
                            message: betValidation.error,
                            context: betValidation.limits
                        };
                    }
                }
            } else {
                // Non-game command cooldown
                const cooldownResult = await cooldownManager.checkCooldown({
                    guildId,
                    channelId,
                    userId,
                    scope: command,
                    type: 'command'
                });
                
                if (cooldownResult.onCooldown) {
                    return {
                        valid: false,
                        error: ValidationError.ON_COOLDOWN,
                        message: `On cooldown for ${cooldownResult.remaining} seconds`,
                        context: { remaining: cooldownResult.remaining, expiresAt: cooldownResult.expiresAt }
                    };
                }
            }
            
            // ═══════════════════════════════════════════════════════════════════
            // ALL CHECKS PASSED
            // ═══════════════════════════════════════════════════════════════════
            
            return {
                valid: true,
                error: null,
                message: null,
                context: null,
                config: gameConfig
            };
            
        } catch (error) {
            console.error('[CommandValidator] Validation error:', error);
            return {
                valid: false,
                error: 'INTERNAL_ERROR',
                message: 'An internal error occurred during validation'
            };
        }
    }
    
    /**
     * Validate and set cooldown (combined operation)
     * @param {object} options 
     * @returns {Promise<ValidationResult>}
     */
    async validateAndSetCooldown(options) {
        const result = await this.validate(options);
        
        if (result.valid && options.game) {
            const { message, game } = options;
            const guildId = message.guild.id;
            const channelId = message.channel.id;
            const userId = message.author.id;
            
            // Set cooldown using game config
            const gameConfig = result.config || await configResolver.getGameConfig(guildId, channelId, game);
            
            if (gameConfig.userCooldown > 0) {
                await cooldownManager.setCooldown({
                    guildId,
                    channelId,
                    userId,
                    scope: game,
                    type: 'game',
                    duration: gameConfig.userCooldown
                });
            }
        }
        
        return result;
    }
    
    /**
     * Check rate limit
     * @private
     */
    async checkRateLimit(guildId, userId) {
        const config = await configResolver.getConfig(guildId);
        if (!config.antiSpam?.enabled) return false;
        
        const maxCommands = config.antiSpam.maxCommandsPerMinute || 20;
        const key = `${guildId}:${userId}`;
        const now = Date.now();
        
        let userData = this.rateLimits.get(key);
        if (!userData || now - userData.windowStart > this.RATE_LIMIT_WINDOW) {
            userData = { windowStart: now, count: 0 };
        }
        
        userData.count++;
        this.rateLimits.set(key, userData);
        
        // Cleanup old entries periodically
        if (this.rateLimits.size > 10000) {
            this._cleanupRateLimits();
        }
        
        return userData.count > maxCommands;
    }
    
    /**
     * Cleanup old rate limit entries
     * @private
     */
    _cleanupRateLimits() {
        const now = Date.now();
        for (const [key, data] of this.rateLimits) {
            if (now - data.windowStart > this.RATE_LIMIT_WINDOW * 2) {
                this.rateLimits.delete(key);
            }
        }
    }
    
    /**
     * Quick validation for simple commands
     * @param {object} message 
     * @param {string} command 
     * @returns {Promise<ValidationResult>}
     */
    async quick(message, command) {
        return this.validate({ message, command });
    }
    
    /**
     * Validate a game command with bet
     * @param {object} message 
     * @param {string} game 
     * @param {number} betAmount 
     * @returns {Promise<ValidationResult>}
     */
    async game(message, game, betAmount = null) {
        // Resolve game ID from alias
        const gameId = gameRegistry.resolve(game) || game;
        
        return this.validate({
            message,
            command: game,
            game: gameId,
            betAmount
        });
    }
    
    /**
     * Validate admin command
     * @param {object} message 
     * @param {string} command 
     * @returns {Promise<ValidationResult>}
     */
    async admin(message, command) {
        return this.validate({
            message,
            command,
            requiresAdmin: true
        });
    }
    
    /**
     * Validate manager command
     * @param {object} message 
     * @param {string} command 
     * @returns {Promise<ValidationResult>}
     */
    async manager(message, command) {
        return this.validate({
            message,
            command,
            requiresManager: true
        });
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// SINGLETON EXPORT
// ─────────────────────────────────────────────────────────────────────────────

const commandValidator = new CommandValidator();

module.exports = commandValidator;
module.exports.CommandValidator = CommandValidator;
module.exports.ValidationError = ValidationError;
