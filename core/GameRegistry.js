/**
 * Game Registry
 * 
 * Central registry for all games in the casino bot.
 * - Auto-registers games on first use
 * - Provides game metadata and defaults
 * - Extensible for new games
 * - Type-safe configuration validation
 */

// ─────────────────────────────────────────────────────────────────────────────
// GAME DEFINITIONS
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Game metadata and default configuration
 * @typedef {Object} GameDefinition
 * @property {string} id - Unique identifier
 * @property {string} name - Display name
 * @property {string} description - Game description
 * @property {string} category - Game category
 * @property {string[]} aliases - Command aliases
 * @property {Object} defaults - Default configuration
 * @property {Function} validateConfig - Config validator
 */

const GAME_DEFINITIONS = {
    // ═══════════════════════════════════════════════════════════════════════════
    // CARD GAMES
    // ═══════════════════════════════════════════════════════════════════════════
    
    blackjack: {
        id: 'blackjack',
        name: 'Blackjack',
        description: 'Classic 21 card game against the dealer',
        category: 'cards',
        aliases: ['bj', '21'],
        emoji: '🃏',
        minPlayers: 1,
        maxPlayers: 1,
        defaults: {
            enabled: true,
            minBet: 10,
            maxBet: 100000,
            winRate: null, // Natural odds
            houseEdge: 2, // ~2% house edge
            userCooldown: 5,
            channelCooldown: 0,
            betWindow: 30,
            confirmationWindow: 60,
            gameTimeout: 300,
            payoutMultiplier: 1.0,
            customRules: {
                blackjackPayout: 1.5, // 3:2
                dealerStandsOn: 17,
                allowDoubleDown: true,
                allowSplit: true,
                allowInsurance: true,
                decks: 6
            }
        }
    },
    
    poker: {
        id: 'poker',
        name: 'Poker',
        description: 'Texas Hold\'em style poker',
        category: 'cards',
        aliases: ['holdem', 'texasholdem'],
        emoji: '🎰',
        minPlayers: 2,
        maxPlayers: 8,
        defaults: {
            enabled: true,
            minBet: 50,
            maxBet: 500000,
            userCooldown: 10,
            channelCooldown: 0,
            betWindow: 60,
            confirmationWindow: 120,
            gameTimeout: 600,
            payoutMultiplier: 1.0,
            customRules: {
                smallBlind: 25,
                bigBlind: 50,
                maxRaises: 3,
                allowAllIn: true
            }
        }
    },
    
    // ═══════════════════════════════════════════════════════════════════════════
    // CASINO CLASSICS
    // ═══════════════════════════════════════════════════════════════════════════
    
    roulette: {
        id: 'roulette',
        name: 'Roulette',
        description: 'Classic casino roulette wheel',
        category: 'casino',
        aliases: ['wheel', 'spin'],
        emoji: '🎡',
        minPlayers: 1,
        maxPlayers: 50, // Multi-player betting
        defaults: {
            enabled: true,
            minBet: 10,
            maxBet: 100000,
            houseEdge: 2.7, // Single zero
            userCooldown: 3,
            channelCooldown: 30, // Shared wheel
            betWindow: 30,
            gameTimeout: 120,
            payoutMultiplier: 1.0,
            customRules: {
                style: 'european', // european | american
                straightPayout: 35,
                colorPayout: 1,
                dozenPayout: 2
            }
        }
    },
    
    slotmachine: {
        id: 'slotmachine',
        name: 'Slot Machine',
        description: 'Pull the lever and try your luck',
        category: 'casino',
        aliases: ['slots', 'slot', 'sm'],
        emoji: '🎰',
        minPlayers: 1,
        maxPlayers: 1,
        defaults: {
            enabled: true,
            minBet: 10,
            maxBet: 50000,
            winRate: 40, // 40% win rate
            houseEdge: 5,
            userCooldown: 3,
            channelCooldown: 0,
            betWindow: 10,
            gameTimeout: 30,
            payoutMultiplier: 1.0,
            customRules: {
                jackpotMultiplier: 100,
                symbols: ['🍒', '🍋', '🍊', '🍇', '⭐', '7️⃣', '💎'],
                payoutTable: {
                    '💎💎💎': 100,
                    '7️⃣7️⃣7️⃣': 50,
                    '⭐⭐⭐': 25,
                    '🍇🍇🍇': 10,
                    '🍊🍊🍊': 5,
                    '🍋🍋🍋': 3,
                    '🍒🍒🍒': 2
                }
            }
        }
    },
    
    // ═══════════════════════════════════════════════════════════════════════════
    // DICE & LUCK GAMES
    // ═══════════════════════════════════════════════════════════════════════════
    
    dice: {
        id: 'dice',
        name: 'Dice',
        description: 'Roll the dice and predict the outcome',
        category: 'dice',
        aliases: ['roll', 'diceroll'],
        emoji: '🎲',
        minPlayers: 1,
        maxPlayers: 1,
        defaults: {
            enabled: true,
            minBet: 10,
            maxBet: 100000,
            userCooldown: 3,
            channelCooldown: 0,
            betWindow: 20,
            gameTimeout: 60,
            payoutMultiplier: 1.0,
            customRules: {
                sides: 6,
                multiplierPerSide: 5.88 // ~2% house edge
            }
        }
    },
    
    luckyspin: {
        id: 'luckyspin',
        name: 'Lucky Spin',
        description: 'Spin the wheel for random rewards',
        category: 'luck',
        aliases: ['spin', 'wheel', 'fortune'],
        emoji: '🎡',
        minPlayers: 1,
        maxPlayers: 1,
        defaults: {
            enabled: true,
            minBet: 50,
            maxBet: 50000,
            userCooldown: 10,
            channelCooldown: 0,
            betWindow: 30,
            gameTimeout: 60,
            payoutMultiplier: 1.0,
            customRules: {
                segments: [
                    { label: '0.5x', multiplier: 0.5, weight: 25 },
                    { label: '1x', multiplier: 1, weight: 30 },
                    { label: '1.5x', multiplier: 1.5, weight: 20 },
                    { label: '2x', multiplier: 2, weight: 15 },
                    { label: '3x', multiplier: 3, weight: 7 },
                    { label: '5x', multiplier: 5, weight: 2.5 },
                    { label: '10x', multiplier: 10, weight: 0.5 }
                ]
            }
        }
    },
    
    // ═══════════════════════════════════════════════════════════════════════════
    // RISK GAMES
    // ═══════════════════════════════════════════════════════════════════════════
    
    doubleornothing: {
        id: 'doubleornothing',
        name: 'Double or Nothing',
        description: 'Risk it all to double your bet',
        category: 'risk',
        aliases: ['don', 'double', 'coinflip', 'flip'],
        emoji: '🪙',
        minPlayers: 1,
        maxPlayers: 1,
        defaults: {
            enabled: true,
            minBet: 10,
            maxBet: 100000,
            winRate: 48, // 48% win rate
            userCooldown: 3,
            channelCooldown: 0,
            betWindow: 15,
            gameTimeout: 60,
            payoutMultiplier: 2.0,
            customRules: {
                maxRounds: 10,
                canCashOut: true
            }
        }
    },
    
    mines: {
        id: 'mines',
        name: 'Mines',
        description: 'Navigate through a minefield for multipliers',
        category: 'risk',
        aliases: ['minesweeper', 'bomb'],
        emoji: '💣',
        minPlayers: 1,
        maxPlayers: 1,
        defaults: {
            enabled: true,
            minBet: 10,
            maxBet: 100000,
            userCooldown: 5,
            channelCooldown: 0,
            betWindow: 30,
            gameTimeout: 300,
            payoutMultiplier: 1.0,
            customRules: {
                gridSize: 25,
                defaultMines: 5,
                minMines: 1,
                maxMines: 24,
                multiplierFormula: 'exponential'
            }
        }
    },
    
    russianroulette: {
        id: 'russianroulette',
        name: 'Russian Roulette',
        description: 'High stakes chance game',
        category: 'risk',
        aliases: ['russian', 'rr'],
        emoji: '🔫',
        minPlayers: 1,
        maxPlayers: 6,
        defaults: {
            enabled: true,
            minBet: 100,
            maxBet: 500000,
            userCooldown: 10,
            channelCooldown: 0,
            betWindow: 30,
            gameTimeout: 180,
            payoutMultiplier: 1.0,
            customRules: {
                chambers: 6,
                bullets: 1,
                survivalMultiplier: 5
            }
        }
    },
    
    // ═══════════════════════════════════════════════════════════════════════════
    // MULTIPLAYER / DUEL GAMES
    // ═══════════════════════════════════════════════════════════════════════════
    
    duel: {
        id: 'duel',
        name: 'Duel',
        description: 'Challenge another player to a bet',
        category: 'pvp',
        aliases: ['challenge', 'versus', 'vs'],
        emoji: '⚔️',
        minPlayers: 2,
        maxPlayers: 2,
        defaults: {
            enabled: true,
            minBet: 50,
            maxBet: 1000000,
            userCooldown: 10,
            channelCooldown: 0,
            betWindow: 60, // Time for opponent to accept
            confirmationWindow: 30,
            gameTimeout: 120,
            payoutMultiplier: 1.0,
            customRules: {
                takeFee: 5, // 5% rake
                allowReject: true,
                timeoutBehavior: 'refund'
            }
        }
    },
    
    chickenfight: {
        id: 'chickenfight',
        name: 'Chicken Fight',
        description: 'Bet on chicken fights',
        category: 'pvp',
        aliases: ['chicken', 'cf', 'cockfight'],
        emoji: '🐔',
        minPlayers: 1,
        maxPlayers: 2,
        defaults: {
            enabled: true,
            minBet: 25,
            maxBet: 250000,
            userCooldown: 5,
            channelCooldown: 0,
            betWindow: 30,
            gameTimeout: 120,
            payoutMultiplier: 1.0,
            customRules: {
                houseEdge: 5,
                animationDuration: 3000
            }
        }
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// REGISTRY CLASS
// ─────────────────────────────────────────────────────────────────────────────

class GameRegistry {
    constructor() {
        this.games = new Map();
        this.aliases = new Map();
        this.categories = new Map();
        
        // Register all built-in games
        this._registerBuiltinGames();
    }
    
    /**
     * Register built-in games from definitions
     * @private
     */
    _registerBuiltinGames() {
        for (const [id, definition] of Object.entries(GAME_DEFINITIONS)) {
            this.register(definition);
        }
    }
    
    /**
     * Register a game
     * @param {GameDefinition} definition 
     */
    register(definition) {
        const { id, aliases = [], category } = definition;
        
        // Store game definition
        this.games.set(id, definition);
        
        // Register aliases
        this.aliases.set(id, id);
        for (const alias of aliases) {
            this.aliases.set(alias.toLowerCase(), id);
        }
        
        // Register category
        if (!this.categories.has(category)) {
            this.categories.set(category, []);
        }
        this.categories.get(category).push(id);
        
        return this;
    }
    
    /**
     * Get a game by ID or alias
     * @param {string} identifier 
     * @returns {GameDefinition|null}
     */
    get(identifier) {
        const id = this.aliases.get(identifier.toLowerCase());
        if (!id) return null;
        return this.games.get(id);
    }
    
    /**
     * Check if a game exists
     * @param {string} identifier 
     * @returns {boolean}
     */
    has(identifier) {
        return this.aliases.has(identifier.toLowerCase());
    }
    
    /**
     * Resolve game ID from alias
     * @param {string} identifier 
     * @returns {string|null}
     */
    resolve(identifier) {
        return this.aliases.get(identifier.toLowerCase()) || null;
    }
    
    /**
     * Get all games
     * @returns {GameDefinition[]}
     */
    getAll() {
        return Array.from(this.games.values());
    }
    
    /**
     * Get all game IDs
     * @returns {string[]}
     */
    getAllIds() {
        return Array.from(this.games.keys());
    }
    
    /**
     * Get games by category
     * @param {string} category 
     * @returns {GameDefinition[]}
     */
    getByCategory(category) {
        const ids = this.categories.get(category) || [];
        return ids.map(id => this.games.get(id));
    }
    
    /**
     * Get all categories
     * @returns {string[]}
     */
    getCategories() {
        return Array.from(this.categories.keys());
    }
    
    /**
     * Get default config for a game
     * @param {string} identifier 
     * @returns {object|null}
     */
    getDefaults(identifier) {
        const game = this.get(identifier);
        return game ? { ...game.defaults } : null;
    }
    
    /**
     * Validate a game config
     * @param {string} identifier 
     * @param {object} config 
     * @returns {{valid: boolean, errors: string[]}}
     */
    validateConfig(identifier, config) {
        const game = this.get(identifier);
        if (!game) {
            return { valid: false, errors: ['Unknown game'] };
        }
        
        const errors = [];
        
        // Validate common fields
        if (config.minBet !== undefined) {
            if (typeof config.minBet !== 'number' || config.minBet < 0) {
                errors.push('minBet must be a non-negative number');
            }
        }
        
        if (config.maxBet !== undefined) {
            if (typeof config.maxBet !== 'number' || config.maxBet < 0) {
                errors.push('maxBet must be a non-negative number');
            }
        }
        
        if (config.minBet !== undefined && config.maxBet !== undefined) {
            if (config.minBet > config.maxBet) {
                errors.push('minBet cannot be greater than maxBet');
            }
        }
        
        if (config.winRate !== undefined && config.winRate !== null) {
            if (typeof config.winRate !== 'number' || config.winRate < 0 || config.winRate > 100) {
                errors.push('winRate must be between 0 and 100');
            }
        }
        
        if (config.houseEdge !== undefined && config.houseEdge !== null) {
            if (typeof config.houseEdge !== 'number' || config.houseEdge < 0 || config.houseEdge > 50) {
                errors.push('houseEdge must be between 0 and 50');
            }
        }
        
        if (config.userCooldown !== undefined) {
            if (typeof config.userCooldown !== 'number' || config.userCooldown < 0) {
                errors.push('userCooldown must be a non-negative number');
            }
        }
        
        if (config.payoutMultiplier !== undefined) {
            if (typeof config.payoutMultiplier !== 'number' || config.payoutMultiplier < 0.1 || config.payoutMultiplier > 10) {
                errors.push('payoutMultiplier must be between 0.1 and 10');
            }
        }
        
        // Run game-specific validator if exists
        if (game.validateConfig) {
            const gameErrors = game.validateConfig(config);
            errors.push(...gameErrors);
        }
        
        return {
            valid: errors.length === 0,
            errors
        };
    }
    
    /**
     * Merge config with defaults
     * @param {string} identifier 
     * @param {object} config 
     * @returns {object}
     */
    mergeWithDefaults(identifier, config) {
        const defaults = this.getDefaults(identifier);
        if (!defaults) return config;
        
        return {
            ...defaults,
            ...config,
            customRules: {
                ...(defaults.customRules || {}),
                ...(config.customRules || {})
            }
        };
    }
    
    /**
     * Get game info for display
     * @param {string} identifier 
     * @returns {object|null}
     */
    getInfo(identifier) {
        const game = this.get(identifier);
        if (!game) return null;
        
        return {
            id: game.id,
            name: game.name,
            description: game.description,
            category: game.category,
            emoji: game.emoji,
            aliases: game.aliases,
            minPlayers: game.minPlayers,
            maxPlayers: game.maxPlayers,
            defaults: {
                minBet: game.defaults.minBet,
                maxBet: game.defaults.maxBet,
                userCooldown: game.defaults.userCooldown
            }
        };
    }
    
    /**
     * Get all games info for listing
     * @returns {object[]}
     */
    getAllInfo() {
        return this.getAll().map(game => this.getInfo(game.id));
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// SINGLETON EXPORT
// ─────────────────────────────────────────────────────────────────────────────

const gameRegistry = new GameRegistry();

module.exports = gameRegistry;
module.exports.GameRegistry = GameRegistry;
module.exports.GAME_DEFINITIONS = GAME_DEFINITIONS;
