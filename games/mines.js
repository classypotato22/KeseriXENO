/**
 * Mines Game
 * 
 * Grid-based risk game with cash-out mechanic.
 * Player reveals tiles, avoiding mines to increase multiplier.
 * 
 * Features:
 * - 5x5 grid with configurable mine count (1-24)
 * - Escalating multiplier based on revealed safe tiles
 * - Cash-out at any time
 * - Immediate loss on mine hit
 * - Timeout auto-cashout
 * - Reaction-based tile selection
 */

const { EmbedBuilder } = require('discord.js');

// Active mines games
const activeGames = new Map();

// Game configuration
const GRID_SIZE = 5;  // 5x5 grid = 25 tiles
const DEFAULT_MINES = 5;
const MIN_MINES = 1;
const MAX_MINES = 24;
const GAME_TIMEOUT_MS = 120000; // 2 minutes

// Tile emojis
const TILE_HIDDEN = '⬛';
const TILE_SAFE = '💎';
const TILE_MINE = '💥';
const TILE_SELECTED = '✨';

// Number emojis for grid coordinates (1-5)
const NUM_EMOJIS = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣'];
const CASHOUT_EMOJI = '💰';

/**
 * Calculate multiplier based on revealed tiles and mine count
 * @param {number} revealed - Number of tiles revealed
 * @param {number} mineCount - Number of mines
 * @returns {number} Current multiplier
 */
function calculateMultiplier(revealed, mineCount) {
    if (revealed === 0) return 1;

    const totalTiles = GRID_SIZE * GRID_SIZE;
    const safeTiles = totalTiles - mineCount;

    // Each reveal increases multiplier based on risk
    // Higher mine count = higher multiplier per reveal
    let multiplier = 1;
    for (let i = 0; i < revealed; i++) {
        const remaining = safeTiles - i;
        const totalRemaining = totalTiles - i;
        // Probability of not hitting mine decreases each reveal
        multiplier *= (totalRemaining / remaining);
    }

    return Math.max(1, multiplier);
}

/**
 * Generate mine positions
 * @param {number} mineCount - Number of mines
 * @returns {Set<number>} Set of mine positions (0-24)
 */
function generateMines(mineCount) {
    const mines = new Set();
    while (mines.size < mineCount) {
        mines.add(Math.floor(Math.random() * GRID_SIZE * GRID_SIZE));
    }
    return mines;
}

/**
 * Format grid display
 * @param {object} game - Game state
 * @param {boolean} showMines - Whether to reveal all mines
 * @returns {string} Formatted grid string
 */
function formatGrid(game, showMines = false) {
    let grid = '```\n';
    grid += '   1  2  3  4  5\n';

    for (let row = 0; row < GRID_SIZE; row++) {
        grid += `${row + 1} `;
        for (let col = 0; col < GRID_SIZE; col++) {
            const pos = row * GRID_SIZE + col;

            if (game.revealed.has(pos)) {
                if (game.mines.has(pos)) {
                    grid += ' 💥';
                } else {
                    grid += ' 💎';
                }
            } else if (showMines && game.mines.has(pos)) {
                grid += ' 💣';
            } else {
                grid += ' ⬛';
            }
        }
        grid += '\n';
    }
    grid += '```';
    return grid;
}

/**
 * Parse coordinate input (e.g., "A1", "1A", "1,1", "11")
 * @param {string} input - User input
 * @returns {number|null} Grid position or null if invalid
 */
function parseCoordinate(input) {
    if (!input) return null;

    const cleaned = input.toLowerCase().trim();

    // Format: "row col" or "rowcol" (numbers only, 1-5)
    const match = cleaned.match(/^(\d)\s*(\d)$/);
    if (match) {
        const row = parseInt(match[1]) - 1;
        const col = parseInt(match[2]) - 1;
        if (row >= 0 && row < GRID_SIZE && col >= 0 && col < GRID_SIZE) {
            return row * GRID_SIZE + col;
        }
    }

    // Format: single number 1-25
    const num = parseInt(cleaned);
    if (!isNaN(num) && num >= 1 && num <= 25) {
        return num - 1;
    }

    return null;
}

/**
 * Create a new mines game
 * @param {string} userId - Discord user ID
 * @param {number} betAmount - Bet amount
 * @param {number} mineCount - Number of mines (1-24)
 * @returns {object} Game state
 */
function createGame(userId, betAmount, mineCount = DEFAULT_MINES) {
    const game = {
        userId,
        betAmount,
        mineCount: Math.min(MAX_MINES, Math.max(MIN_MINES, mineCount)),
        mines: generateMines(mineCount),
        revealed: new Set(),
        multiplier: 1,
        isOver: false,
        hitMine: false,
        cashedOut: false,
        message: null,
        collector: null,
        startedAt: Date.now()
    };

    activeGames.set(userId, game);
    return game;
}

/**
 * Reveal a tile
 * @param {string} userId - User ID
 * @param {number} position - Grid position (0-24)
 * @returns {object} Reveal result
 */
function revealTile(userId, position) {
    const game = activeGames.get(userId);
    if (!game || game.isOver) return { success: false, error: 'No active game' };

    if (position < 0 || position >= GRID_SIZE * GRID_SIZE) {
        return { success: false, error: 'Invalid position' };
    }

    if (game.revealed.has(position)) {
        return { success: false, error: 'Already revealed' };
    }

    game.revealed.add(position);

    if (game.mines.has(position)) {
        // Hit a mine!
        game.isOver = true;
        game.hitMine = true;
        return { success: true, hitMine: true, multiplier: 0 };
    }

    // Update multiplier
    game.multiplier = calculateMultiplier(game.revealed.size, game.mineCount);

    // Check if all safe tiles revealed (max win)
    const safeTiles = GRID_SIZE * GRID_SIZE - game.mineCount;
    if (game.revealed.size >= safeTiles) {
        game.isOver = true;
        game.cashedOut = true;
        return { success: true, hitMine: false, multiplier: game.multiplier, maxWin: true };
    }

    return { success: true, hitMine: false, multiplier: game.multiplier };
}

/**
 * Cash out current winnings
 * @param {string} userId - User ID
 * @returns {object} Cashout result
 */
function cashOut(userId) {
    const game = activeGames.get(userId);
    if (!game || game.isOver) return { success: false, error: 'No active game' };

    if (game.revealed.size === 0) {
        return { success: false, error: 'Must reveal at least one tile' };
    }

    game.isOver = true;
    game.cashedOut = true;

    return {
        success: true,
        multiplier: game.multiplier,
        winAmount: Math.floor(game.betAmount * game.multiplier)
    };
}

/**
 * Get active game for user
 * @param {string} userId - User ID
 * @returns {object|null} Game state or null
 */
function getGame(userId) {
    return activeGames.get(userId) || null;
}

/**
 * End and remove game
 * @param {string} userId - User ID
 * @returns {object|null} Ended game state
 */
function endGame(userId) {
    const game = activeGames.get(userId);
    if (game) {
        game.isOver = true;
        if (game.collector) {
            game.collector.stop();
        }
        activeGames.delete(userId);
    }
    return game;
}

/**
 * Check if user has active mines game
 * @param {string} userId - User ID
 * @returns {boolean}
 */
function hasActiveGame(userId) {
    return activeGames.has(userId);
}

/**
 * Get help text
 * @returns {string}
 */
function getHelpText() {
    return (
        '💣 **Mines Help**\n\n' +
        '**Usage:** `!mines <bet> [mines]`\n\n' +
        '**How to play:**\n' +
        '1. Start with a bet and choose mine count (1-24, default 5)\n' +
        '2. Type coordinates like "12" (row 1, col 2) to reveal tiles\n' +
        '3. Avoid mines 💥 to increase your multiplier\n' +
        '4. Type "cashout" or react 💰 to collect winnings\n' +
        '5. Hit a mine = lose everything!\n\n' +
        '**Examples:**\n' +
        '`!mines 100` - $100 bet with 5 mines\n' +
        '`!mines 100 10` - $100 bet with 10 mines (higher risk/reward)'
    );
}

module.exports = {
    createGame,
    revealTile,
    cashOut,
    getGame,
    endGame,
    hasActiveGame,
    formatGrid,
    parseCoordinate,
    calculateMultiplier,
    getHelpText,
    GRID_SIZE,
    DEFAULT_MINES,
    MIN_MINES,
    MAX_MINES,
    GAME_TIMEOUT_MS
};
