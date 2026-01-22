/**
 * Poker Table (BETA)
 * 
 * Simple multiplayer poker with basic mechanics.
 * This is a BETA feature with limited functionality.
 * 
 * Features:
 * - Table creation with buy-in
 * - Join/leave table
 * - Basic Texas Hold'em dealing
 * - High card win logic (simplified)
 * - Safe cleanup on errors
 * 
 * NOTE: This is BETA - complex poker rules (straights, flushes, etc.)
 * are simplified for stability.
 */

const { EmbedBuilder } = require('discord.js');

// Active poker tables (channelId -> table)
const activeTables = new Map();

// Configuration
const MIN_PLAYERS = 2;
const MAX_PLAYERS = 6;
const DEFAULT_BUY_IN = 100;
const ROUND_TIMEOUT_MS = 60000; // 60 seconds per action
const TABLE_TIMEOUT_MS = 300000; // 5 minutes idle = table closes

// Card constants
const SUITS = ['♠', '♥', '♦', '♣'];
const VALUES = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const VALUE_RANKS = {
    '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8,
    '9': 9, '10': 10, 'J': 11, 'Q': 12, 'K': 13, 'A': 14
};

/**
 * Create a fresh deck
 * @returns {Array} Shuffled deck of cards
 */
function createDeck() {
    const deck = [];
    for (const suit of SUITS) {
        for (const value of VALUES) {
            deck.push({ suit, value, display: `${value}${suit}` });
        }
    }
    // Shuffle
    for (let i = deck.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    return deck;
}

/**
 * Deal cards from deck
 * @param {Array} deck - The deck
 * @param {number} count - Number of cards to deal
 * @returns {Array} Dealt cards
 */
function dealCards(deck, count) {
    return deck.splice(0, count);
}

/**
 * Evaluate hand strength (simplified - just high card + pairs)
 * @param {Array} holeCards - Player's 2 cards
 * @param {Array} communityCards - 5 community cards
 * @returns {object} Hand evaluation
 */
function evaluateHand(holeCards, communityCards) {
    const allCards = [...holeCards, ...communityCards];

    // Count values for pairs/trips/quads
    const valueCounts = {};
    for (const card of allCards) {
        valueCounts[card.value] = (valueCounts[card.value] || 0) + 1;
    }

    // Find best combination
    const counts = Object.entries(valueCounts).map(([value, count]) => ({
        value,
        count,
        rank: VALUE_RANKS[value]
    })).sort((a, b) => {
        if (b.count !== a.count) return b.count - a.count;
        return b.rank - a.rank;
    });

    let handRank = 0;
    let handName = 'High Card';

    if (counts[0].count === 4) {
        handRank = 7;
        handName = 'Four of a Kind';
    } else if (counts[0].count === 3 && counts[1]?.count >= 2) {
        handRank = 6;
        handName = 'Full House';
    } else if (counts[0].count === 3) {
        handRank = 3;
        handName = 'Three of a Kind';
    } else if (counts[0].count === 2 && counts[1]?.count === 2) {
        handRank = 2;
        handName = 'Two Pair';
    } else if (counts[0].count === 2) {
        handRank = 1;
        handName = 'Pair';
    }

    // High card tiebreaker
    const highCard = Math.max(...allCards.map(c => VALUE_RANKS[c.value]));

    return {
        handRank,
        handName,
        highCard,
        kickers: counts.slice(0, 5).map(c => c.rank),
        score: handRank * 1000 + highCard
    };
}

/**
 * Create a new poker table
 * @param {string} channelId - Discord channel ID
 * @param {string} hostId - Host user ID
 * @param {number} buyIn - Buy-in amount
 * @returns {object} Table state
 */
function createTable(channelId, hostId, buyIn = DEFAULT_BUY_IN) {
    if (activeTables.has(channelId)) {
        return { success: false, error: 'A table already exists in this channel!' };
    }

    const table = {
        channelId,
        hostId,
        buyIn,
        players: new Map(), // playerId -> { chips, holeCards, folded, bet }
        spectators: new Set(),
        deck: [],
        communityCards: [],
        pot: 0,
        currentBet: 0,
        currentPlayerIndex: 0,
        phase: 'waiting', // waiting, preflop, flop, turn, river, showdown
        message: null,
        roundTimeout: null,
        idleTimeout: null,
        createdAt: Date.now(),
        lastAction: Date.now()
    };

    activeTables.set(channelId, table);
    resetIdleTimeout(table);

    return { success: true, table };
}

/**
 * Join a poker table
 * @param {string} channelId - Channel ID
 * @param {string} playerId - Player ID
 * @returns {object} Result
 */
function joinTable(channelId, playerId) {
    const table = activeTables.get(channelId);
    if (!table) {
        return { success: false, error: 'No table in this channel!' };
    }

    if (table.phase !== 'waiting') {
        return { success: false, error: 'Game in progress! Wait for next round.' };
    }

    if (table.players.has(playerId)) {
        return { success: false, error: 'You are already at the table!' };
    }

    if (table.players.size >= MAX_PLAYERS) {
        return { success: false, error: 'Table is full!' };
    }

    table.players.set(playerId, {
        chips: table.buyIn,
        holeCards: [],
        folded: false,
        bet: 0
    });

    resetIdleTimeout(table);

    return { success: true, table };
}

/**
 * Leave a poker table
 * @param {string} channelId - Channel ID
 * @param {string} playerId - Player ID
 * @returns {object} Result
 */
function leaveTable(channelId, playerId) {
    const table = activeTables.get(channelId);
    if (!table) {
        return { success: false, error: 'No table in this channel!' };
    }

    if (!table.players.has(playerId)) {
        return { success: false, error: 'You are not at the table!' };
    }

    const player = table.players.get(playerId);
    table.players.delete(playerId);

    // If host leaves, transfer or close
    if (playerId === table.hostId) {
        if (table.players.size > 0) {
            table.hostId = table.players.keys().next().value;
        } else {
            closeTable(channelId);
            return { success: true, tableClosed: true, refund: player.chips };
        }
    }

    return { success: true, refund: player.chips, table };
}

/**
 * Start a new round
 * @param {string} channelId - Channel ID
 * @returns {object} Result
 */
function startRound(channelId) {
    const table = activeTables.get(channelId);
    if (!table) {
        return { success: false, error: 'No table!' };
    }

    if (table.phase !== 'waiting') {
        return { success: false, error: 'Round already in progress!' };
    }

    if (table.players.size < MIN_PLAYERS) {
        return { success: false, error: `Need at least ${MIN_PLAYERS} players!` };
    }

    // Reset round state
    table.deck = createDeck();
    table.communityCards = [];
    table.pot = 0;
    table.currentBet = 0;
    table.phase = 'preflop';

    // Reset players and deal hole cards
    for (const [playerId, player] of table.players) {
        player.holeCards = dealCards(table.deck, 2);
        player.folded = false;
        player.bet = 0;
    }

    table.currentPlayerIndex = 0;
    resetIdleTimeout(table);

    return { success: true, table };
}

/**
 * Deal community cards based on phase
 * @param {object} table - Table object
 */
function dealCommunityCards(table) {
    if (table.phase === 'preflop') {
        table.communityCards = dealCards(table.deck, 3); // Flop
        table.phase = 'flop';
    } else if (table.phase === 'flop') {
        table.communityCards.push(...dealCards(table.deck, 1)); // Turn
        table.phase = 'turn';
    } else if (table.phase === 'turn') {
        table.communityCards.push(...dealCards(table.deck, 1)); // River
        table.phase = 'river';
    }
}

/**
 * Player action: Fold
 * @param {string} channelId - Channel ID
 * @param {string} playerId - Player ID
 * @returns {object} Result
 */
function fold(channelId, playerId) {
    const table = activeTables.get(channelId);
    if (!table || table.phase === 'waiting') {
        return { success: false, error: 'No active round!' };
    }

    const player = table.players.get(playerId);
    if (!player) {
        return { success: false, error: 'Not at table!' };
    }

    player.folded = true;
    table.lastAction = Date.now();

    return { success: true, table };
}

/**
 * Player action: Check/Call
 * @param {string} channelId - Channel ID
 * @param {string} playerId - Player ID
 * @returns {object} Result
 */
function call(channelId, playerId) {
    const table = activeTables.get(channelId);
    if (!table || table.phase === 'waiting') {
        return { success: false, error: 'No active round!' };
    }

    const player = table.players.get(playerId);
    if (!player) {
        return { success: false, error: 'Not at table!' };
    }

    const toCall = table.currentBet - player.bet;
    if (toCall > player.chips) {
        // All-in
        table.pot += player.chips;
        player.bet += player.chips;
        player.chips = 0;
    } else {
        player.chips -= toCall;
        player.bet += toCall;
        table.pot += toCall;
    }

    table.lastAction = Date.now();

    return { success: true, table };
}

/**
 * Player action: Raise
 * @param {string} channelId - Channel ID
 * @param {string} playerId - Player ID
 * @param {number} amount - Raise amount
 * @returns {object} Result
 */
function raise(channelId, playerId, amount) {
    const table = activeTables.get(channelId);
    if (!table || table.phase === 'waiting') {
        return { success: false, error: 'No active round!' };
    }

    const player = table.players.get(playerId);
    if (!player) {
        return { success: false, error: 'Not at table!' };
    }

    const totalBet = table.currentBet + amount;
    const needed = totalBet - player.bet;

    if (needed > player.chips) {
        return { success: false, error: 'Not enough chips!' };
    }

    player.chips -= needed;
    player.bet = totalBet;
    table.currentBet = totalBet;
    table.pot += needed;
    table.lastAction = Date.now();

    return { success: true, table };
}

/**
 * Determine winner(s) at showdown
 * @param {object} table - Table object
 * @returns {object} Winner info
 */
function showdown(table) {
    const activePlayers = [...table.players.entries()]
        .filter(([id, p]) => !p.folded);

    if (activePlayers.length === 1) {
        return {
            winners: [activePlayers[0][0]],
            hands: [],
            pot: table.pot
        };
    }

    // Evaluate all hands
    const hands = activePlayers.map(([playerId, player]) => {
        const handEval = evaluateHand(player.holeCards, table.communityCards);
        return { playerId, ...handEval, holeCards: player.holeCards };
    });

    // Sort by score descending
    hands.sort((a, b) => b.score - a.score);

    // Find winner(s) (could be tie)
    const topScore = hands[0].score;
    const winners = hands.filter(h => h.score === topScore).map(h => h.playerId);

    return { winners, hands, pot: table.pot };
}

/**
 * End the round and distribute pot
 * @param {string} channelId - Channel ID
 * @returns {object} Result
 */
function endRound(channelId) {
    const table = activeTables.get(channelId);
    if (!table) {
        return { success: false, error: 'No table!' };
    }

    const result = showdown(table);
    const share = Math.floor(result.pot / result.winners.length);

    // Award winners
    for (const winnerId of result.winners) {
        const player = table.players.get(winnerId);
        if (player) {
            player.chips += share;
        }
    }

    // Reset for next round
    table.phase = 'waiting';
    table.pot = 0;
    table.currentBet = 0;
    table.communityCards = [];

    // Remove players with no chips
    for (const [playerId, player] of table.players) {
        if (player.chips <= 0) {
            table.players.delete(playerId);
        }
        player.holeCards = [];
        player.folded = false;
        player.bet = 0;
    }

    resetIdleTimeout(table);

    return { success: true, result, table };
}

/**
 * Get table state
 * @param {string} channelId - Channel ID
 * @returns {object|null} Table or null
 */
function getTable(channelId) {
    return activeTables.get(channelId) || null;
}

/**
 * Check if table exists
 * @param {string} channelId - Channel ID
 * @returns {boolean}
 */
function hasTable(channelId) {
    return activeTables.has(channelId);
}

/**
 * Close a table
 * @param {string} channelId - Channel ID
 * @returns {object} Closed table info
 */
function closeTable(channelId) {
    const table = activeTables.get(channelId);
    if (table) {
        if (table.roundTimeout) clearTimeout(table.roundTimeout);
        if (table.idleTimeout) clearTimeout(table.idleTimeout);
        activeTables.delete(channelId);
    }
    return table;
}

/**
 * Reset idle timeout
 * @param {object} table - Table object
 */
function resetIdleTimeout(table) {
    if (table.idleTimeout) clearTimeout(table.idleTimeout);
    table.idleTimeout = setTimeout(() => {
        activeTables.delete(table.channelId);
    }, TABLE_TIMEOUT_MS);
    table.lastAction = Date.now();
}

/**
 * Format table display
 * @param {object} table - Table object
 * @param {string} viewerId - Viewer's user ID (to show their cards)
 * @returns {string}
 */
function formatTableDisplay(table, viewerId = null) {
    let display = '```\n';
    display += '═══════════════════════════\n';
    display += '     🎰 POKER TABLE (BETA)\n';
    display += '═══════════════════════════\n\n';

    display += `Phase: ${table.phase.toUpperCase()}\n`;
    display += `Pot: $${table.pot}\n\n`;

    if (table.communityCards.length > 0) {
        display += 'Community: ' + table.communityCards.map(c => c.display).join(' ') + '\n\n';
    }

    display += 'Players:\n';
    for (const [playerId, player] of table.players) {
        const status = player.folded ? '(FOLD)' : `$${player.chips}`;
        const isViewer = playerId === viewerId;
        const cards = isViewer && player.holeCards.length > 0
            ? ` [${player.holeCards.map(c => c.display).join(' ')}]`
            : '';
        display += `  • <@${playerId}> ${status}${cards}\n`;
    }

    display += '\n═══════════════════════════\n';
    display += '```';
    return display;
}

/**
 * Get help text
 * @returns {string}
 */
function getHelpText() {
    return (
        '🎰 **Poker Table (BETA)**\n\n' +
        '> ⚠️ This is a BETA feature with simplified rules!\n\n' +
        '**Commands:**\n' +
        '`!poker create [buy-in]` - Create a table\n' +
        '`!poker join` - Join the table\n' +
        '`!poker leave` - Leave the table\n' +
        '`!poker start` - Start a round (host only)\n' +
        '`!poker fold` - Fold your hand\n' +
        '`!poker call` - Call/Check\n' +
        '`!poker raise <amount>` - Raise\n' +
        '`!poker close` - Close table (host only)\n\n' +
        '**Rules (Simplified):**\n' +
        '• 2-6 players per table\n' +
        '• High card wins ties\n' +
        '• Pairs, trips, and quads recognized'
    );
}

/**
 * Get active count
 * @returns {number}
 */
function getActiveCount() {
    return activeTables.size;
}

module.exports = {
    createTable,
    joinTable,
    leaveTable,
    startRound,
    dealCommunityCards,
    fold,
    call,
    raise,
    showdown,
    endRound,
    getTable,
    hasTable,
    closeTable,
    formatTableDisplay,
    evaluateHand,
    getHelpText,
    getActiveCount,
    MIN_PLAYERS,
    MAX_PLAYERS,
    DEFAULT_BUY_IN
};
