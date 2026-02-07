/**
 * Example Game Command Handler with Game Management System Integration
 * 
 * This file demonstrates how to integrate the new Game Management System
 * with existing game commands. Use this as a template for updating
 * your game command handlers.
 */

const services = require('../services');

/**
 * Example: Blackjack command with full Game Management System integration
 * 
 * @param {Message} message - Discord message
 * @param {Array} args - Command arguments
 */
async function handleBlackjackCommand(message, args) {
    const guildId = message.guild?.id;
    const userId = message.author.id;
    const channelId = message.channel.id;
    
    // Parse bet amount from args
    const betAmount = parseInt(args[0]) || 100;
    
    // =================================================================
    // STEP 1: Validate command with Game Management System
    // =================================================================
    const validation = await services.CommandValidator.game({
        guildId,
        userId,
        channelId,
        gameId: 'blackjack',
        betAmount
    });
    
    // Handle validation failure
    if (!validation.valid) {
        // Send appropriate error message to user
        return message.reply(getErrorMessage(validation));
    }
    
    // =================================================================
    // STEP 2: Get game configuration (from validation or fresh)
    // =================================================================
    const gameConfig = validation.gameConfig;
    // gameConfig contains: enabled, limits, cooldown, multiplier, etc.
    
    // =================================================================
    // STEP 3: Register game session with GameSessionManager
    // =================================================================
    const sessionResult = await services.GameSessionManager.startGame({
        guildId,
        channelId,
        userId,
        gameType: 'blackjack',
        betAmount,
        timeout: gameConfig.timeout || 120, // 2 minutes default
        metadata: {
            startedAt: Date.now()
        }
    });
    
    if (!sessionResult.success) {
        return message.reply(`❌ Could not start game: ${sessionResult.error}`);
    }
    
    const sessionId = sessionResult.session._id;
    
    // =================================================================
    // STEP 4: Set cooldown (if not already set by validateAndSetCooldown)
    // =================================================================
    // Note: If you used CommandValidator.validateAndSetCooldown(), 
    // cooldown is already set. Otherwise:
    if (gameConfig.cooldown > 0) {
        await services.CooldownManager.setCooldown(
            guildId,
            userId,
            'blackjack',
            gameConfig.cooldown * 1000 // Convert to ms
        );
    }
    
    // =================================================================
    // STEP 5: Run your game logic (existing code)
    // =================================================================
    try {
        // Your existing blackjack game logic here
        // ...
        
        // Example: End game with result
        const gameResult = {
            won: true,
            winAmount: betAmount * 2,
            playerHand: ['A♠', 'K♥'],
            dealerHand: ['10♦', '7♣']
        };
        
        // =================================================================
        // STEP 6: End game session and process result
        // =================================================================
        await services.GameSessionManager.endGame(sessionId, {
            state: 'completed',
            result: gameResult.won ? 'win' : 'lose',
            finalBet: betAmount,
            winAmount: gameResult.winAmount,
            metadata: {
                playerHand: gameResult.playerHand,
                dealerHand: gameResult.dealerHand
            }
        });
        
        // =================================================================
        // STEP 7: Log to audit trail (for significant wins)
        // =================================================================
        if (gameResult.winAmount >= 10000) {
            await services.AuditService.log({
                guildId,
                category: 'game',
                action: 'big_win',
                target: 'blackjack',
                performedBy: {
                    id: userId,
                    name: message.author.username
                },
                details: {
                    betAmount,
                    winAmount: gameResult.winAmount
                }
            });
        }
        
        // Send result to user
        return message.reply(`🎉 You won ${gameResult.winAmount} coins!`);
        
    } catch (error) {
        // =================================================================
        // ERROR HANDLING: Cancel game and refund
        // =================================================================
        await services.GameSessionManager.cancelGame(sessionId, 'error', true);
        console.error('Blackjack error:', error);
        return message.reply('❌ An error occurred. Your bet has been refunded.');
    }
}

/**
 * Convert validation error to user-friendly message
 */
function getErrorMessage(validation) {
    const { error, data } = validation;
    
    switch (error) {
        case 'BOT_DISABLED':
            return '❌ The casino bot is currently disabled in this server.';
            
        case 'GAMES_PAUSED':
            return `⏸️ Games are currently paused. ${data?.pauseReason || ''}`;
            
        case 'GAME_DISABLED':
            return '❌ This game is currently disabled.';
            
        case 'CHANNEL_BLACKLISTED':
            return '❌ Casino commands are not allowed in this channel.';
            
        case 'USER_BANNED':
            const expiry = data?.expiresAt 
                ? `until ${new Date(data.expiresAt).toLocaleDateString()}`
                : 'permanently';
            return `🚫 You are banned from using the casino ${expiry}.\nReason: ${data?.reason || 'No reason provided'}`;
            
        case 'INSUFFICIENT_PERMISSION':
            return '❌ You do not have permission to use this command.';
            
        case 'BET_TOO_LOW':
            return `❌ Minimum bet is ${data?.min?.toLocaleString()} coins.`;
            
        case 'BET_TOO_HIGH':
            return `❌ Maximum bet is ${data?.max?.toLocaleString()} coins.`;
            
        case 'ON_COOLDOWN':
            const remaining = Math.ceil(data?.remaining / 1000);
            return `⏳ Please wait ${remaining} seconds before playing again.`;
            
        case 'RATE_LIMITED':
            return '⏳ You are being rate limited. Please slow down.';
            
        case 'ACTIVE_GAME':
            return '🎮 You already have an active game. Please finish it first.';
            
        default:
            return '❌ You cannot use this command right now.';
    }
}

/**
 * Example: Quick validation for simple commands (non-game)
 */
async function handleBalanceCommand(message) {
    const validation = await services.CommandValidator.quick({
        guildId: message.guild?.id,
        userId: message.author.id,
        channelId: message.channel.id,
        command: 'balance'
    });
    
    if (!validation.valid) {
        return message.reply(getErrorMessage(validation));
    }
    
    // Proceed with balance lookup...
}

/**
 * Example: Admin command validation
 */
async function handleConfigCommand(message, args) {
    const validation = await services.CommandValidator.admin({
        guildId: message.guild?.id,
        userId: message.author.id,
        channelId: message.channel.id,
        member: message.member // Discord.js GuildMember
    });
    
    if (!validation.valid) {
        return message.reply(getErrorMessage(validation));
    }
    
    // User is admin, proceed with config changes...
}

/**
 * Example: Manager command validation
 */
async function handleEconomyCommand(message, args) {
    const validation = await services.CommandValidator.manager({
        guildId: message.guild?.id,
        userId: message.author.id,
        channelId: message.channel.id,
        member: message.member
    });
    
    if (!validation.valid) {
        return message.reply(getErrorMessage(validation));
    }
    
    // User is manager, proceed...
}

module.exports = {
    handleBlackjackCommand,
    handleBalanceCommand,
    handleConfigCommand,
    handleEconomyCommand,
    getErrorMessage
};
