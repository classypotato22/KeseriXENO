/**
 * Duel Betting Game
 * 
 * 1v1 PvP betting where two players wager against each other.
 * Winner takes the combined pot (minus optional house cut).
 * 
 * Features:
 * - Challenge system with accept/decline
 * - Timeout for response
 * - Random winner determination
 * - Safe cleanup on cancel/timeout
 */

const { EmbedBuilder } = require('discord.js');

// Active duel challenges
const activeChallenges = new Map();

// Configuration
const CHALLENGE_TIMEOUT_MS = 60000; // 1 minute to accept
const DUEL_ANIMATIONS = [
    '⚔️ The duelists face each other...',
    '🎭 Tension fills the air...',
    '💨 A swift movement!',
    '⚡ The duel concludes!'
];

/**
 * Create a duel challenge
 * @param {string} challengerId - Challenger user ID
 * @param {string} targetId - Target user ID
 * @param {number} betAmount - Wager amount
 * @param {object} message - Discord message
 * @returns {object} Challenge state
 */
function createChallenge(challengerId, targetId, betAmount, message) {
    // Check if either user has an active challenge
    if (activeChallenges.has(challengerId)) {
        return { success: false, error: 'You already have an active duel!' };
    }

    // Check if target has a pending challenge
    for (const [id, challenge] of activeChallenges) {
        if (challenge.targetId === targetId || challenge.challengerId === targetId) {
            return { success: false, error: 'That user already has a duel pending!' };
        }
    }

    if (challengerId === targetId) {
        return { success: false, error: "You can't duel yourself!" };
    }

    const challenge = {
        challengerId,
        targetId,
        betAmount,
        channelId: message.channel.id,
        message: null,
        status: 'pending', // pending, accepted, declined, expired, completed
        createdAt: Date.now(),
        timeout: null
    };

    activeChallenges.set(challengerId, challenge);

    return { success: true, challenge };
}

/**
 * Accept a duel challenge
 * @param {string} targetId - User accepting the challenge
 * @returns {object} Result
 */
function acceptChallenge(targetId) {
    // Find challenge where this user is the target
    for (const [challengerId, challenge] of activeChallenges) {
        if (challenge.targetId === targetId && challenge.status === 'pending') {
            challenge.status = 'accepted';
            return { success: true, challenge };
        }
    }

    return { success: false, error: 'No pending challenge found!' };
}

/**
 * Decline a duel challenge
 * @param {string} targetId - User declining
 * @returns {object} Result
 */
function declineChallenge(targetId) {
    for (const [challengerId, challenge] of activeChallenges) {
        if (challenge.targetId === targetId && challenge.status === 'pending') {
            challenge.status = 'declined';
            if (challenge.timeout) clearTimeout(challenge.timeout);
            activeChallenges.delete(challengerId);
            return { success: true, challenge };
        }
    }

    return { success: false, error: 'No pending challenge found!' };
}

/**
 * Cancel your own challenge
 * @param {string} challengerId - Challenger ID
 * @returns {object} Result
 */
function cancelChallenge(challengerId) {
    const challenge = activeChallenges.get(challengerId);
    if (challenge && challenge.status === 'pending') {
        challenge.status = 'cancelled';
        if (challenge.timeout) clearTimeout(challenge.timeout);
        activeChallenges.delete(challengerId);
        return { success: true, challenge };
    }

    return { success: false, error: 'No active challenge to cancel!' };
}

/**
 * Execute the duel (determine winner)
 * @param {object} challenge - Challenge object
 * @returns {object} Duel result
 */
function executeDuel(challenge) {
    // Simple 50/50 random winner
    const winnerId = Math.random() < 0.5 ? challenge.challengerId : challenge.targetId;
    const loserId = winnerId === challenge.challengerId ? challenge.targetId : challenge.challengerId;

    // Total pot (both players' bets combined)
    const totalPot = challenge.betAmount * 2;

    challenge.status = 'completed';
    challenge.winnerId = winnerId;
    challenge.loserId = loserId;

    return {
        winnerId,
        loserId,
        winAmount: totalPot,
        betAmount: challenge.betAmount
    };
}

/**
 * Get challenge by challenger ID
 * @param {string} challengerId - Challenger ID
 * @returns {object|null} Challenge or null
 */
function getChallenge(challengerId) {
    return activeChallenges.get(challengerId) || null;
}

/**
 * Get pending challenge targeting a user
 * @param {string} targetId - Target user ID
 * @returns {object|null} Challenge or null
 */
function getPendingChallengeFor(targetId) {
    for (const [challengerId, challenge] of activeChallenges) {
        if (challenge.targetId === targetId && challenge.status === 'pending') {
            return { challengerId, challenge };
        }
    }
    return null;
}

/**
 * End and cleanup a challenge
 * @param {string} challengerId - Challenger ID
 * @returns {object|null} Ended challenge
 */
function endChallenge(challengerId) {
    const challenge = activeChallenges.get(challengerId);
    if (challenge) {
        if (challenge.timeout) clearTimeout(challenge.timeout);
        activeChallenges.delete(challengerId);
    }
    return challenge;
}

/**
 * Check if user has any active duel involvement
 * @param {string} userId - User ID
 * @returns {boolean}
 */
function hasActiveDuel(userId) {
    // Check if user is a challenger
    if (activeChallenges.has(userId)) return true;

    // Check if user is a target
    for (const [id, challenge] of activeChallenges) {
        if (challenge.targetId === userId) return true;
    }

    return false;
}

/**
 * Get duel animation frames
 * @returns {Array<string>}
 */
function getAnimations() {
    return DUEL_ANIMATIONS;
}

/**
 * Get help text
 * @returns {string}
 */
function getHelpText() {
    return (
        '⚔️ **Duel Help**\n\n' +
        '**Usage:** `!duel @user <bet>`\n\n' +
        '**How to play:**\n' +
        '1. Challenge someone with `!duel @user 100`\n' +
        '2. They react with ✅ to accept or ❌ to decline\n' +
        '3. Both players wager the same amount\n' +
        '4. Winner takes the entire pot!\n\n' +
        '**Commands:**\n' +
        '`!duel @user <bet>` - Challenge a user\n' +
        '`!duel cancel` - Cancel your pending challenge\n\n' +
        '**Example:** `!duel @Player 500`'
    );
}

/**
 * Create duel result embed
 * @param {object} result - Duel result
 * @param {string} challengerName - Challenger display name
 * @param {string} targetName - Target display name
 * @returns {EmbedBuilder}
 */
function createResultEmbed(result, challengerName, targetName) {
    const winnerName = result.winnerId === result.challengerId ? challengerName : targetName;
    const loserName = result.winnerId === result.challengerId ? targetName : challengerName;

    return new EmbedBuilder()
        .setTitle('⚔️ DUEL COMPLETE!')
        .setDescription(
            `**${winnerName}** defeats **${loserName}**!\n\n` +
            `💰 **Winner takes:** $${result.winAmount}`
        )
        .setColor('#FFD700')
        .addFields(
            { name: '🏆 Winner', value: `<@${result.winnerId}>`, inline: true },
            { name: '💀 Loser', value: `<@${result.loserId}>`, inline: true }
        )
        .setTimestamp();
}

module.exports = {
    createChallenge,
    acceptChallenge,
    declineChallenge,
    cancelChallenge,
    executeDuel,
    getChallenge,
    getPendingChallengeFor,
    endChallenge,
    hasActiveDuel,
    getAnimations,
    getHelpText,
    createResultEmbed,
    CHALLENGE_TIMEOUT_MS
};
