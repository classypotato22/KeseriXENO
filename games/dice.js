/**
 * Dice Game
 * 
 * Simple dice roll game with betting on outcomes.
 * Player can bet on:
 * - Specific number (1-6): 5x payout
 * - Range (high/low): 2x payout
 * - Odd/Even: 2x payout
 * 
 * Features:
 * - Instant result (no state needed)
 * - Integrates with gameManager for cross-game lock
 * - Animated roll display
 */

const { EmbedBuilder } = require('discord.js');

// Dice face emojis
const DICE_FACES = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];

// Payout multipliers
const PAYOUTS = {
    exact: 5,    // Guess exact number
    range: 2,    // High (4-6) or Low (1-3)
    parity: 2    // Odd or Even
};

/**
 * Validate bet type
 * @param {string} betType - The bet type string
 * @returns {object|null} Parsed bet info or null if invalid
 */
function parseBet(betType) {
    if (!betType) return null;

    const bet = betType.toLowerCase().trim();

    // Exact number (1-6)
    const num = parseInt(bet);
    if (!isNaN(num) && num >= 1 && num <= 6) {
        return { type: 'exact', value: num, display: `Number ${num}` };
    }

    // Range bets
    if (bet === 'high' || bet === 'h') {
        return { type: 'range', value: 'high', display: 'High (4-6)' };
    }
    if (bet === 'low' || bet === 'l') {
        return { type: 'range', value: 'low', display: 'Low (1-3)' };
    }

    // Parity bets
    if (bet === 'odd' || bet === 'o') {
        return { type: 'parity', value: 'odd', display: 'Odd' };
    }
    if (bet === 'even' || bet === 'e') {
        return { type: 'parity', value: 'even', display: 'Even' };
    }

    return null;
}

/**
 * Check if bet wins
 * @param {object} bet - Parsed bet object
 * @param {number} roll - Dice result (1-6)
 * @returns {boolean} True if bet wins
 */
function checkWin(bet, roll) {
    switch (bet.type) {
        case 'exact':
            return bet.value === roll;
        case 'range':
            if (bet.value === 'high') return roll >= 4;
            if (bet.value === 'low') return roll <= 3;
            return false;
        case 'parity':
            if (bet.value === 'odd') return roll % 2 === 1;
            if (bet.value === 'even') return roll % 2 === 0;
            return false;
        default:
            return false;
    }
}

/**
 * Get payout multiplier for bet type
 * @param {object} bet - Parsed bet object
 * @returns {number} Payout multiplier
 */
function getMultiplier(bet) {
    return PAYOUTS[bet.type] || 0;
}

/**
 * Roll the dice
 * @returns {number} Random number 1-6
 */
function roll() {
    return Math.floor(Math.random() * 6) + 1;
}

/**
 * Get dice face emoji
 * @param {number} value - Dice value 1-6
 * @returns {string} Dice emoji
 */
function getDiceEmoji(value) {
    return DICE_FACES[value - 1] || '🎲';
}

/**
 * Play a dice game
 * @param {object} params - Game parameters
 * @param {string} params.userId - Discord user ID
 * @param {number} params.betAmount - Bet amount
 * @param {string} params.betType - Type of bet
 * @param {object} params.message - Discord message
 * @param {object} params.userData - User data
 * @param {function} params.saveData - Save function
 * @param {object} [params.economy] - MongoDB economy service
 * @param {string} [params.guildId] - Guild ID for MongoDB operations
 * @returns {Promise<object>} Game result
 */
async function playDice({ userId, betAmount, betType, message, userData, saveData, economy, guildId }) {
    // Validate bet
    if (isNaN(betAmount) || betAmount <= 0) {
        throw new Error('Bet must be a positive number!');
    }

    // Parse bet type
    const bet = parseBet(betType);
    if (!bet) {
        throw new Error(
            'Invalid bet type!\n\n' +
            '**Valid bets:**\n' +
            '• `1-6` - Bet on exact number (5x payout)\n' +
            '• `high` or `h` - Bet on 4-6 (2x payout)\n' +
            '• `low` or `l` - Bet on 1-3 (2x payout)\n' +
            '• `odd` or `o` - Bet on odd (2x payout)\n' +
            '• `even` or `e` - Bet on even (2x payout)'
        );
    }

    // Check balance using MongoDB economy service if available, otherwise fall back to userData
    let currentCash;
    if (economy && guildId) {
        const balanceData = await economy.getBalance(guildId, userId);
        currentCash = balanceData.cash;
    } else {
        currentCash = (userData[userId] && userData[userId].cash) || 0;
    }

    if (currentCash < betAmount) {
        throw new Error('Insufficient balance!');
    }

    // Deduct bet using MongoDB economy service if available
    if (economy && guildId) {
        await economy.deductCash(guildId, userId, betAmount, 'dice_bet');
    } else {
        userData[userId].cash -= betAmount;
        saveData();
    }

    // Roll the dice
    const result = roll();
    const isWin = checkWin(bet, result);
    const multiplier = getMultiplier(bet);
    const winAmount = isWin ? Math.floor(betAmount * multiplier) : 0;

    // Add winnings using MongoDB economy service if available
    if (isWin) {
        if (economy && guildId) {
            await economy.addCash(guildId, userId, winAmount, 'dice_win');
        } else {
            userData[userId].cash += winAmount;
            saveData();
        }
    }

    // Get updated balance for display
    let displayBalance;
    if (economy && guildId) {
        const updatedBalance = await economy.getBalance(guildId, userId);
        displayBalance = updatedBalance.cash;
    } else {
        displayBalance = userData[userId].cash;
    }

    // Build result embed
    const resultEmbed = new EmbedBuilder()
        .setTitle('🎲 Dice Roll')
        .setDescription(
            `**Your Bet:** ${bet.display} ($${betAmount})\n\n` +
            `**Result:** ${getDiceEmoji(result)} **${result}**\n\n` +
            (isWin
                ? `🎉 **YOU WIN!** +$${winAmount}`
                : `❌ **You lost** -$${betAmount}`)
        )
        .setColor(isWin ? '#00FF00' : '#FF0000')
        .addFields(
            { name: 'Balance', value: `$${displayBalance.toLocaleString()}`, inline: true }
        )
        .setTimestamp();

    await message.reply({ embeds: [resultEmbed] });

    return {
        success: true,
        isWin,
        roll: result,
        betAmount,
        winAmount,
        multiplier
    };
}

/**
 * Get help text for dice game
 * @returns {string} Help message
 */
function getHelpText() {
    return (
        '🎲 **Dice Game Help**\n\n' +
        '**Usage:** `!dice <amount> <bet>`\n\n' +
        '**Bet Types:**\n' +
        '• `1-6` - Bet on exact number (**5x** payout)\n' +
        '• `high` - Bet on 4, 5, or 6 (**2x** payout)\n' +
        '• `low` - Bet on 1, 2, or 3 (**2x** payout)\n' +
        '• `odd` - Bet on 1, 3, or 5 (**2x** payout)\n' +
        '• `even` - Bet on 2, 4, or 6 (**2x** payout)\n\n' +
        '**Examples:**\n' +
        '`!dice 100 6` - Bet $100 on rolling a 6\n' +
        '`!dice 50 high` - Bet $50 on rolling 4-6'
    );
}

module.exports = {
    playDice,
    parseBet,
    checkWin,
    roll,
    getDiceEmoji,
    getHelpText,
    PAYOUTS
};
