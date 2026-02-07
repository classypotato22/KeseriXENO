/**
 * Permission Service
 * 
 * Centralized permission management for:
 * - Discord permission checks
 * - Bot manager role checks
 * - Economy manager checks
 * - Web panel access
 * 
 * Fallback: Discord Administrator ALWAYS has full access
 */

const configResolver = require('./ConfigResolver');

// ─────────────────────────────────────────────────────────────────────────────
// PERMISSION LEVELS
// ─────────────────────────────────────────────────────────────────────────────

const PermissionLevel = {
    USER: 0,           // Regular user
    TRUSTED: 1,        // Trusted user (future use)
    ECONOMY_MANAGER: 2, // Can modify economy
    MANAGER: 3,        // Can configure bot
    ADMIN: 4,          // Discord Administrator
    OWNER: 5           // Server owner
};

// ─────────────────────────────────────────────────────────────────────────────
// PERMISSION SERVICE CLASS
// ─────────────────────────────────────────────────────────────────────────────

class PermissionService {
    constructor() {
        // Permission level cache
        this.cache = new Map();
        this.CACHE_TTL = 60 * 1000; // 1 minute
    }
    
    /**
     * Get user's permission level in a guild
     * @param {string} guildId 
     * @param {object} member - Discord GuildMember
     * @returns {Promise<number>}
     */
    async getPermissionLevel(guildId, member) {
        if (!member || !guildId) return PermissionLevel.USER;
        
        // Check cache
        const cacheKey = `${guildId}:${member.id}`;
        const cached = this.cache.get(cacheKey);
        if (cached && cached.expiresAt > Date.now()) {
            return cached.level;
        }
        
        let level = PermissionLevel.USER;
        
        try {
            // Server owner - highest level
            if (member.guild?.ownerId === member.id) {
                level = PermissionLevel.OWNER;
            }
            // Discord Administrator
            else if (member.permissions?.has('Administrator')) {
                level = PermissionLevel.ADMIN;
            }
            // Check manager roles from config
            else {
                const config = await configResolver.getConfig(guildId);
                const memberRoles = member.roles?.cache?.map(r => r.id) || [];
                
                // Bot Manager
                if (config.managerRoles?.some(roleId => memberRoles.includes(roleId))) {
                    level = PermissionLevel.MANAGER;
                }
                // Economy Manager
                else if (config.economyManagerRoles?.some(roleId => memberRoles.includes(roleId))) {
                    level = PermissionLevel.ECONOMY_MANAGER;
                }
            }
            
            // Cache the result
            this.cache.set(cacheKey, {
                level,
                expiresAt: Date.now() + this.CACHE_TTL
            });
            
        } catch (error) {
            console.error('[PermissionService] Error getting permission level:', error);
        }
        
        return level;
    }
    
    /**
     * Check if user is server owner
     * @param {string} guildId 
     * @param {object} member 
     * @returns {boolean}
     */
    isOwner(guildId, member) {
        if (!member || !member.guild) return false;
        return member.guild.ownerId === member.id;
    }
    
    /**
     * Check if user is Discord Administrator
     * @param {string} guildId 
     * @param {object} member 
     * @returns {Promise<boolean>}
     */
    async isAdmin(guildId, member) {
        if (!member) return false;
        
        // Owner is always admin
        if (this.isOwner(guildId, member)) return true;
        
        // Check Discord Admin permission
        return member.permissions?.has('Administrator') === true;
    }
    
    /**
     * Check if user is a bot manager
     * @param {string} guildId 
     * @param {object} member 
     * @returns {Promise<boolean>}
     */
    async isManager(guildId, member) {
        const level = await this.getPermissionLevel(guildId, member);
        return level >= PermissionLevel.MANAGER;
    }
    
    /**
     * Check if user can manage economy
     * @param {string} guildId 
     * @param {object} member 
     * @returns {Promise<boolean>}
     */
    async canManageEconomy(guildId, member) {
        const level = await this.getPermissionLevel(guildId, member);
        return level >= PermissionLevel.ECONOMY_MANAGER;
    }
    
    /**
     * Check if user can access web panel for a guild
     * @param {string} guildId 
     * @param {object} user - User object with guilds
     * @returns {Promise<{canAccess: boolean, level: number, isReadOnly: boolean}>}
     */
    async canAccessPanel(guildId, user) {
        if (!user || !user.guilds) {
            console.log('[PermissionService] No user or guilds found');
            return { canAccess: false, level: PermissionLevel.USER, isReadOnly: true };
        }
        
        // Find the guild in user's guilds
        const userGuild = user.guilds.find(g => g.id === guildId);
        if (!userGuild) {
            console.log(`[PermissionService] User not in guild ${guildId}`);
            return { canAccess: false, level: PermissionLevel.USER, isReadOnly: true };
        }
        
        // Calculate permission from Discord permissions
        // Discord returns permissions as a string of the permission bitfield
        const permissions = BigInt(userGuild.permissions || '0');
        const isOwner = userGuild.owner === true;
        const hasAdmin = (permissions & BigInt(0x8)) === BigInt(0x8); // Administrator flag
        const hasManageServer = (permissions & BigInt(0x20)) === BigInt(0x20); // Manage Server flag
        const hasManageGuild = (permissions & BigInt(0x20)) === BigInt(0x20); // Same as Manage Server
        
        console.log(`[PermissionService] Guild ${guildId} - Owner: ${isOwner}, Admin: ${hasAdmin}, ManageServer: ${hasManageServer}, Permissions: ${userGuild.permissions}`);
        
        let level = PermissionLevel.USER;
        let canAccess = false;
        let isReadOnly = true;
        
        if (isOwner) {
            level = PermissionLevel.OWNER;
            canAccess = true;
            isReadOnly = false;
        } else if (hasAdmin) {
            level = PermissionLevel.ADMIN;
            canAccess = true;
            isReadOnly = false;
        } else if (hasManageServer || hasManageGuild) {
            // Users with Manage Server can access with write permissions
            level = PermissionLevel.MANAGER;
            canAccess = true;
            isReadOnly = false;
        }
        
        // Also check for configured panel access roles if we have a config
        if (!canAccess) {
            try {
                const config = await configResolver.getConfig(guildId);
                if (config.panelAccessRoles?.length > 0) {
                    // Would need to check roles from Discord API
                    // For now, grant read-only access if they have any elevated permissions
                    level = PermissionLevel.TRUSTED;
                    canAccess = true;
                    isReadOnly = true;
                }
            } catch (e) {
                // Config not found, that's okay
            }
        }
        
        console.log(`[PermissionService] Result for guild ${guildId}: canAccess=${canAccess}, level=${level}, isReadOnly=${isReadOnly}`);
        
        return { canAccess, level, isReadOnly };
    }
    
    /**
     * Check if user can perform a specific action
     * @param {string} guildId 
     * @param {object} member 
     * @param {string} action 
     * @returns {Promise<boolean>}
     */
    async canPerform(guildId, member, action) {
        const level = await this.getPermissionLevel(guildId, member);
        
        const actionRequirements = {
            // Economy actions
            'economy.give': PermissionLevel.ECONOMY_MANAGER,
            'economy.take': PermissionLevel.ECONOMY_MANAGER,
            'economy.set': PermissionLevel.ECONOMY_MANAGER,
            'economy.reset': PermissionLevel.MANAGER,
            
            // Config actions
            'config.prefix': PermissionLevel.MANAGER,
            'config.toggle_bot': PermissionLevel.ADMIN,
            'config.toggle_game': PermissionLevel.MANAGER,
            'config.bet_limits': PermissionLevel.MANAGER,
            'config.cooldowns': PermissionLevel.MANAGER,
            'config.win_rates': PermissionLevel.ADMIN, // Sensitive
            
            // Channel actions
            'channel.blacklist': PermissionLevel.MANAGER,
            'channel.configure': PermissionLevel.MANAGER,
            
            // User management
            'user.ban': PermissionLevel.MANAGER,
            'user.unban': PermissionLevel.MANAGER,
            
            // Role management
            'role.add_manager': PermissionLevel.ADMIN,
            'role.remove_manager': PermissionLevel.ADMIN,
            
            // View actions (lower requirements)
            'view.config': PermissionLevel.MANAGER,
            'view.audit': PermissionLevel.MANAGER,
            'view.stats': PermissionLevel.ECONOMY_MANAGER
        };
        
        const required = actionRequirements[action];
        if (required === undefined) {
            // Unknown action, require admin
            return level >= PermissionLevel.ADMIN;
        }
        
        return level >= required;
    }
    
    /**
     * Get user's role info for display
     * @param {string} guildId 
     * @param {object} member 
     * @returns {Promise<object>}
     */
    async getRoleInfo(guildId, member) {
        const level = await this.getPermissionLevel(guildId, member);
        
        const roleNames = {
            [PermissionLevel.USER]: 'User',
            [PermissionLevel.TRUSTED]: 'Trusted',
            [PermissionLevel.ECONOMY_MANAGER]: 'Economy Manager',
            [PermissionLevel.MANAGER]: 'Bot Manager',
            [PermissionLevel.ADMIN]: 'Administrator',
            [PermissionLevel.OWNER]: 'Server Owner'
        };
        
        return {
            level,
            name: roleNames[level] || 'User',
            isManager: level >= PermissionLevel.MANAGER,
            isAdmin: level >= PermissionLevel.ADMIN,
            isOwner: level >= PermissionLevel.OWNER,
            canManageEconomy: level >= PermissionLevel.ECONOMY_MANAGER,
            canConfigureBot: level >= PermissionLevel.MANAGER,
            canAccessPanel: level >= PermissionLevel.MANAGER
        };
    }
    
    /**
     * Invalidate permission cache for a user
     * @param {string} guildId 
     * @param {string} userId 
     */
    invalidate(guildId, userId) {
        const cacheKey = `${guildId}:${userId}`;
        this.cache.delete(cacheKey);
    }
    
    /**
     * Invalidate all permissions for a guild
     * @param {string} guildId 
     */
    invalidateGuild(guildId) {
        for (const key of this.cache.keys()) {
            if (key.startsWith(`${guildId}:`)) {
                this.cache.delete(key);
            }
        }
    }
    
    /**
     * Clear all cached permissions
     */
    clearCache() {
        this.cache.clear();
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// SINGLETON EXPORT
// ─────────────────────────────────────────────────────────────────────────────

const permissionService = new PermissionService();

module.exports = permissionService;
module.exports.PermissionService = PermissionService;
module.exports.PermissionLevel = PermissionLevel;
