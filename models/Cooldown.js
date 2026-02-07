/**
 * Cooldown Tracking Model
 * 
 * Persistent cooldown storage for:
 * - Per-user game cooldowns
 * - Per-channel cooldowns
 * - Anti-spam tracking
 * - Rate limiting
 */

const mongoose = require('mongoose');

const cooldownSchema = new mongoose.Schema({
    // Compound key: type_targetId_scope
    key: {
        type: String,
        required: true,
        unique: true,
        index: true
    },
    
    // Type of cooldown
    type: {
        type: String,
        enum: ['user_game', 'user_command', 'channel_game', 'channel_command', 'global'],
        required: true,
        index: true
    },
    
    // Guild this cooldown belongs to
    guildId: {
        type: String,
        required: true,
        index: true
    },
    
    // Target (user ID or channel ID)
    targetId: {
        type: String,
        required: true,
        index: true
    },
    
    // What this cooldown is for (game name, command name)
    scope: {
        type: String,
        required: true,
        index: true
    },
    
    // When the cooldown expires
    expiresAt: {
        type: Date,
        required: true,
        index: true
    },
    
    // Duration in seconds (for reference)
    duration: {
        type: Number,
        required: true
    },
    
    // Metadata
    metadata: {
        type: mongoose.Schema.Types.Mixed,
        default: {}
    }
}, {
    timestamps: true,
    collection: 'cooldowns'
});

// TTL index - automatically delete expired cooldowns
cooldownSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

// Compound indexes for efficient lookups
cooldownSchema.index({ guildId: 1, targetId: 1, scope: 1 });
cooldownSchema.index({ type: 1, guildId: 1 });

// ─────────────────────────────────────────────────────────────────────────────
// STATIC METHODS
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Generate cooldown key
 */
cooldownSchema.statics.generateKey = function(type, guildId, targetId, scope) {
    return `${type}:${guildId}:${targetId}:${scope}`;
};

/**
 * Check if target is on cooldown
 * @param {string} type - Cooldown type
 * @param {string} guildId - Guild ID
 * @param {string} targetId - User or channel ID
 * @param {string} scope - Game or command name
 * @returns {Promise<{onCooldown: boolean, remaining: number, expiresAt: Date|null}>}
 */
cooldownSchema.statics.check = async function(type, guildId, targetId, scope) {
    const key = this.generateKey(type, guildId, targetId, scope);
    const cooldown = await this.findOne({ key });
    
    if (!cooldown) {
        return { onCooldown: false, remaining: 0, expiresAt: null };
    }
    
    const now = new Date();
    if (cooldown.expiresAt <= now) {
        // Expired, clean up
        await this.deleteOne({ key });
        return { onCooldown: false, remaining: 0, expiresAt: null };
    }
    
    const remaining = Math.ceil((cooldown.expiresAt - now) / 1000);
    return {
        onCooldown: true,
        remaining,
        expiresAt: cooldown.expiresAt
    };
};

/**
 * Set a cooldown
 * @param {string} type - Cooldown type
 * @param {string} guildId - Guild ID
 * @param {string} targetId - User or channel ID
 * @param {string} scope - Game or command name
 * @param {number} durationSeconds - Duration in seconds
 * @param {object} metadata - Optional metadata
 * @returns {Promise<object>}
 */
cooldownSchema.statics.set = async function(type, guildId, targetId, scope, durationSeconds, metadata = {}) {
    const key = this.generateKey(type, guildId, targetId, scope);
    const expiresAt = new Date(Date.now() + durationSeconds * 1000);
    
    const cooldown = await this.findOneAndUpdate(
        { key },
        {
            $set: {
                type,
                guildId,
                targetId,
                scope,
                expiresAt,
                duration: durationSeconds,
                metadata
            }
        },
        { upsert: true, new: true }
    );
    
    return cooldown;
};

/**
 * Clear a cooldown
 * @param {string} type - Cooldown type
 * @param {string} guildId - Guild ID
 * @param {string} targetId - User or channel ID
 * @param {string} scope - Game or command name
 */
cooldownSchema.statics.clear = async function(type, guildId, targetId, scope) {
    const key = this.generateKey(type, guildId, targetId, scope);
    await this.deleteOne({ key });
};

/**
 * Clear all cooldowns for a target
 * @param {string} guildId - Guild ID
 * @param {string} targetId - User or channel ID
 */
cooldownSchema.statics.clearAllForTarget = async function(guildId, targetId) {
    await this.deleteMany({ guildId, targetId });
};

/**
 * Clear all cooldowns in a guild
 * @param {string} guildId - Guild ID
 */
cooldownSchema.statics.clearAllInGuild = async function(guildId) {
    await this.deleteMany({ guildId });
};

/**
 * Get all active cooldowns for a user in a guild
 * @param {string} guildId - Guild ID
 * @param {string} userId - User ID
 * @returns {Promise<Array>}
 */
cooldownSchema.statics.getUserCooldowns = async function(guildId, userId) {
    const now = new Date();
    return this.find({
        guildId,
        targetId: userId,
        expiresAt: { $gt: now }
    }).lean();
};

/**
 * Cleanup expired cooldowns (manual cleanup if needed)
 * Note: TTL index handles this automatically
 */
cooldownSchema.statics.cleanup = async function() {
    const result = await this.deleteMany({
        expiresAt: { $lt: new Date() }
    });
    return result.deletedCount;
};

const Cooldown = mongoose.models.Cooldown || mongoose.model('Cooldown', cooldownSchema);

module.exports = Cooldown;
