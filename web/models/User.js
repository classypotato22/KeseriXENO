/**
 * User Model
 * 
 * Stores Discord user profile data and authentication tokens.
 * Tokens are encrypted at rest.
 */

const mongoose = require('mongoose');
const CryptoJS = require('crypto-js');

const ENCRYPTION_KEY = process.env.SESSION_SECRET || 'default-encryption-key';

const userSchema = new mongoose.Schema({
    discordId: {
        type: String,
        required: true,
        unique: true,
        index: true
    },
    username: {
        type: String,
        required: true
    },
    discriminator: {
        type: String,
        default: '0'
    },
    avatar: {
        type: String,
        default: null
    },
    globalName: {
        type: String,
        default: null
    },
    accessToken: {
        type: String,
        set: (val) => val ? CryptoJS.AES.encrypt(val, ENCRYPTION_KEY).toString() : null,
        get: function (val) {
            if (!val) return null;
            try {
                const bytes = CryptoJS.AES.decrypt(val, ENCRYPTION_KEY);
                return bytes.toString(CryptoJS.enc.Utf8);
            } catch {
                return null;
            }
        }
    },
    refreshToken: {
        type: String,
        set: (val) => val ? CryptoJS.AES.encrypt(val, ENCRYPTION_KEY).toString() : null,
        get: function (val) {
            if (!val) return null;
            try {
                const bytes = CryptoJS.AES.decrypt(val, ENCRYPTION_KEY);
                return bytes.toString(CryptoJS.enc.Utf8);
            } catch {
                return null;
            }
        }
    },
    tokenExpiry: {
        type: Date,
        default: null
    },
    isAdmin: {
        type: Boolean,
        default: false
    },
    guilds: [{
        id: String,
        name: String,
        icon: String,
        owner: Boolean,
        permissions: String, // Discord permission bitfield as string
        isAdmin: Boolean
    }],
    createdAt: {
        type: Date,
        default: Date.now
    },
    lastLogin: {
        type: Date,
        default: Date.now
    }
}, {
    timestamps: true,
    toJSON: { getters: false }, // Don't decrypt tokens in JSON
    toObject: { getters: true }
});

// Index for efficient queries
userSchema.index({ lastLogin: -1 });

// Static method to find or create user
userSchema.statics.findOrCreateByDiscord = async function (discordData, tokens) {
    const { id, username, discriminator, avatar, global_name } = discordData;

    let user = await this.findOne({ discordId: id });

    if (user) {
        // Update existing user
        user.username = username;
        user.discriminator = discriminator || '0';
        user.avatar = avatar;
        user.globalName = global_name;
        user.lastLogin = new Date();

        if (tokens) {
            user.accessToken = tokens.access_token;
            user.refreshToken = tokens.refresh_token;
            user.tokenExpiry = new Date(Date.now() + tokens.expires_in * 1000);
        }

        await user.save();
    } else {
        // Create new user
        user = await this.create({
            discordId: id,
            username,
            discriminator: discriminator || '0',
            avatar,
            globalName: global_name,
            accessToken: tokens?.access_token,
            refreshToken: tokens?.refresh_token,
            tokenExpiry: tokens ? new Date(Date.now() + tokens.expires_in * 1000) : null
        });
    }

    return user;
};

// Instance method to check admin status
userSchema.methods.checkAdminStatus = function (adminIds = []) {
    // Check if user ID is in admin list
    if (adminIds.includes(this.discordId)) {
        return true;
    }
    // Check if marked as admin in database
    return this.isAdmin;
};

// Get public profile (safe for client)
userSchema.methods.getPublicProfile = function () {
    return {
        discordId: this.discordId,
        username: this.username,
        globalName: this.globalName,
        avatar: this.avatar,
        isAdmin: this.isAdmin,
        lastLogin: this.lastLogin
    };
};

// Use existing model if available, otherwise create new one (prevents OverwriteModelError)
module.exports = mongoose.models.User || mongoose.model('User', userSchema);

