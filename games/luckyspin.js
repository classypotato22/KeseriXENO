/**
 * Lucky Spin Game
 * 
 * Spin the wheel for a chance to win multipliers!
 * Wheel has segments with different multipliers and probabilities.
 * 
 * Features:
 * - Animated wheel spinning
 * - Multiple prize tiers
 * - Risk/reward balance
 * - Instant cleanup (no persistent state)
 */

const { EmbedBuilder } = require('discord.js');

// Wheel segments with weights and multipliers
// Higher weight = more likely to land on
const WHEEL_SEGMENTS = [
    { emoji: '💀', name: 'Skull', multiplier: 0, weight: 25 },      // Lose all
    { emoji: '🍋', name: 'Lemon', multiplier: 0.5, weight: 20 },    // Lose half
    { emoji: '🍊', name: 'Orange', multiplier: 1, weight: 15 },     // Get bet back
    { emoji: '🍇', name: 'Grapes', multiplier: 1.5, weight: 15 },   // Small win
    { emoji: '🍒', name: 'Cherry', multiplier: 2, weight: 10 },     // Double
    { emoji: '⭐', name: 'Star', multiplier: 3, weight: 8 },        // Triple
    { emoji: '💎', name: 'Diamond', multiplier: 5, weight: 5 },     // 5x
    { emoji: '👑', name: 'Crown', multiplier: 10, weight: 2 }       // JACKPOT 10x
];

// Animation frames duration
const SPIN_DURATION_MS = 2000;
const FRAME_COUNT = 6;

/**
 * Get a weighted random segment
 * @returns {object} Random wheel segment
 */
function spinWheel() {
    const totalWeight = WHEEL_SEGMENTS.reduce((sum, s) => sum + s.weight, 0);
    let random = Math.random() * totalWeight;

    for (const segment of WHEEL_SEGMENTS) {
        random -= segment.weight;
        if (random <= 0) return segment;
    }

    return WHEEL_SEGMENTS[0]; // Fallback
}

/**
 * Get random segment for animation frame
 * @returns {object} Random segment
 */
function getRandomSegment() {
    return WHEEL_SEGMENTS[Math.floor(Math.random() * WHEEL_SEGMENTS.length)];
}

/**
 * Format wheel display string
 * @param {object} highlighted - Currently highlighted segment
 * @returns {string} Formatted wheel display
 */
function formatWheelDisplay(highlighted) {
    let display = '```\n';
    display += '   🎡 LUCKY SPIN 🎡\n';
    display += '   ═══════════════\n';
    display += `   → ${highlighted.emoji} ${highlighted.name} ←\n`;
    display += '   ═══════════════\n';
    display += '```';
    return display;
}

/**
 * Get result color based on multiplier
 * @param {number} multiplier - Result multiplier
 * @returns {string} Hex color code
 */
function getResultColor(multiplier) {
    if (multiplier === 0) return '#FF0000';      // Red - total loss
    if (multiplier < 1) return '#FFA500';        // Orange - partial loss
    if (multiplier === 1) return '#FFFF00';      // Yellow - break even
    if (multiplier < 3) return '#00FF00';        // Green - small win
    if (multiplier < 5) return '#00FFFF';        // Cyan - good win
    return '#FFD700';                            // Gold - jackpot
}

/**
 * Play Lucky Spin
 * @param {object} params - Game parameters
 * @param {string} params.userId - Discord user ID
 * @param {number} params.betAmount - Bet amount
 * @param {object} params.message - Discord message
 * @param {object} params.userData - User data
 * @param {function} params.saveData - Save function
 * @returns {Promise<object>} Game result
 */
async function playLuckySpin({ userId, betAmount, message, userData, saveData }) {
    // Validate bet
    if (isNaN(betAmount) || betAmount <= 0) {
        throw new Error('Bet must be a positive number!');
    }

    // Check balance
    if (!userData[userId] || userData[userId].cash < betAmount) {
        throw new Error('Insufficient balance!');
    }

    // Deduct bet
    userData[userId].cash -= betAmount;
    saveData();

    // Determine final result NOW (before animation)
    const finalResult = spinWheel();

    // Create initial spinning embed
    const spinEmbed = new EmbedBuilder()
        .setTitle('🎡 Lucky Spin')
        .setDescription(`**Bet:** $${betAmount}\n\n${formatWheelDisplay(getRandomSegment())}\n\n*Spinning...*`)
        .setColor('#FFD700')
        .setTimestamp();

    const spinMessage = await message.reply({ embeds: [spinEmbed] });

    // Animate the spin
    const frameDelay = SPIN_DURATION_MS / FRAME_COUNT;

    for (let i = 0; i < FRAME_COUNT; i++) {
        await new Promise(resolve => setTimeout(resolve, frameDelay));

        const frameSegment = getRandomSegment();
        const frameEmbed = new EmbedBuilder()
            .setTitle('🎡 Lucky Spin')
            .setDescription(`**Bet:** $${betAmount}\n\n${formatWheelDisplay(frameSegment)}\n\n*Spinning...*`)
            .setColor('#FFD700')
            .setTimestamp();

        await spinMessage.edit({ embeds: [frameEmbed] }).catch(() => { });
    }

    // Calculate winnings
    const winAmount = Math.floor(betAmount * finalResult.multiplier);
    const profit = winAmount - betAmount;

    // Add winnings to balance
    if (winAmount > 0) {
        userData[userId].cash += winAmount;
        saveData();
    }

    // Build result message
    let resultText;
    if (finalResult.multiplier === 0) {
        resultText = `💀 **BUST!** You lost everything!`;
    } else if (finalResult.multiplier < 1) {
        resultText = `😅 You get back $${winAmount} (-$${betAmount - winAmount})`;
    } else if (finalResult.multiplier === 1) {
        resultText = `😐 **Break Even!** You get your bet back.`;
    } else if (finalResult.multiplier >= 10) {
        resultText = `👑 **JACKPOT!!!** You win $${winAmount}! (+$${profit})`;
    } else {
        resultText = `🎉 **You win $${winAmount}!** (+$${profit})`;
    }

    // Final result embed
    const resultEmbed = new EmbedBuilder()
        .setTitle('🎡 Lucky Spin - Result!')
        .setDescription(
            `**Bet:** $${betAmount}\n\n` +
            `${formatWheelDisplay(finalResult)}\n\n` +
            `**${finalResult.emoji} ${finalResult.name}** (${finalResult.multiplier}x)\n\n` +
            resultText
        )
        .setColor(getResultColor(finalResult.multiplier))
        .addFields(
            { name: 'Balance', value: `$${userData[userId].cash}`, inline: true }
        )
        .setTimestamp();

    await spinMessage.edit({ embeds: [resultEmbed] });

    return {
        success: true,
        isWin: finalResult.multiplier > 1,
        segment: finalResult,
        betAmount,
        winAmount,
        profit
    };
}

/**
 * Get help text
 * @returns {string} Help message
 */
function getHelpText() {
    let prizeTable = WHEEL_SEGMENTS.map(s =>
        `${s.emoji} ${s.name}: **${s.multiplier}x**`
    ).join('\n');

    return (
        '🎡 **Lucky Spin Help**\n\n' +
        '**Usage:** `!spin <amount>`\n\n' +
        '**Prizes:**\n' +
        prizeTable + '\n\n' +
        '**Example:** `!spin 100`'
    );
}

/**
 * Get wheel segments info
 * @returns {Array} Wheel segments
 */
function getSegments() {
    return WHEEL_SEGMENTS;
}

module.exports = {
    playLuckySpin,
    spinWheel,
    getHelpText,
    getSegments,
    WHEEL_SEGMENTS
};
