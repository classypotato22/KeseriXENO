module.exports = {
  // Check if user is admin
  isAdmin(userId) {
    return userId === "1391332039952830548";
  },

  // Check if user has specific role
  hasRole(member, roleId) {
    if (!member || !roleId) return false;
    return member.roles.cache.has(roleId);
  },

  // Check if user has any of the specified roles
  hasAnyRole(member, roleIds) {
    if (!member || !roleIds || !Array.isArray(roleIds)) return false;
    return roleIds.some(roleId => member.roles.cache.has(roleId));
  },

  // Check if user has all of the specified roles
  hasAllRoles(member, roleIds) {
    if (!member || !roleIds || !Array.isArray(roleIds)) return false;
    return roleIds.every(roleId => member.roles.cache.has(roleId));
  },

  // Check if user has permission to use a command
  canUseCommand(userId, member, requiredRoles = null, adminOnly = false) {
    // Admin can use any command
    if (this.isAdmin(userId)) return true;
    
    // If command is admin only and user is not admin
    if (adminOnly && !this.isAdmin(userId)) return false;
    
    // If no role requirements, allow usage
    if (!requiredRoles || requiredRoles.length === 0) return true;
    
    // Check if user has required roles
    return this.hasAnyRole(member, requiredRoles);
  },

  // Check if bot has permission to manage roles
  botCanManageRoles(guild) {
    if (!guild) return false;
    const botMember = guild.members.me;
    return botMember.permissions.has('ManageRoles');
  },

  // Check if bot can manage a specific role
  botCanManageRole(guild, roleId) {
    if (!this.botCanManageRoles(guild)) return false;
    
    const botMember = guild.members.me;
    const targetRole = guild.roles.cache.get(roleId);
    
    if (!targetRole) return false;
    
    // Bot can manage roles below its highest role
    return botMember.roles.highest.position > targetRole.position;
  },

  // Get user's highest role position
  getUserHighestRolePosition(member) {
    if (!member) return 0;
    return member.roles.highest.position;
  },

  // Check if user can be assigned a role (based on role hierarchy)
  canAssignRole(guild, targetMember, roleId, assignerMember = null) {
    const targetRole = guild.roles.cache.get(roleId);
    if (!targetRole) return false;
    
    // Check if bot can manage the role
    if (!this.botCanManageRole(guild, roleId)) return false;
    
    // If assigner is specified, check their permissions
    if (assignerMember) {
      // Assigners can only assign roles below their highest role
      if (assignerMember.roles.highest.position <= targetRole.position) {
        return false;
      }
    }
    
    return true;
  },

  // Check if user has manage roles permission
  hasManageRolesPermission(member) {
    if (!member) return false;
    return member.permissions.has('ManageRoles');
  },

  // Check if user has administrator permission
  hasAdministratorPermission(member) {
    if (!member) return false;
    return member.permissions.has('Administrator');
  },

  // Get all roles user can assign/remove (based on hierarchy)
  getManageableRoles(guild, member) {
    if (!member) return [];
    
    const memberHighestPosition = member.roles.highest.position;
    
    return guild.roles.cache
      .filter(role => 
        role.position < memberHighestPosition && 
        role.name !== '@everyone'
      )
      .map(role => role);
  },

  // Check chicken fight permissions
  canUseChickenFight(chickenFightEnabled, guildId, userId, member = null) {
    // Check if chicken fighting is enabled in the server
    if (!chickenFightEnabled[guildId]) {
      return {
        allowed: false,
        reason: "Chicken fighting is not enabled in this server! Ask an admin to enable it with `!enablechickenfight`."
      };
    }
    
    // Basic permission check passed
    return {
      allowed: true,
      reason: null
    };
  },

  // Check shop item purchase permissions
  canPurchaseItem(item, userBalance, userRoles, guild) {
    // Check price
    if (userBalance < item.price) {
      return {
        allowed: false,
        reason: `Not enough money! You need $${item.price} but only have $${userBalance}.`
      };
    }
    
    // Check stock
    if (item.stock_remaining !== -1 && item.stock_remaining <= 0) {
      return {
        allowed: false,
        reason: "This item is out of stock!"
      };
    }
    
    // Check role requirements
    if (item.role_required) {
      const requiredRoles = Array.isArray(item.role_required) ? item.role_required : [item.role_required];
      const hasRequiredRole = requiredRoles.some(roleId => {
        const cleanRoleId = require('./helpers').extractRoleId(roleId);
        return userRoles.has(cleanRoleId);
      });
      
      if (!hasRequiredRole) {
        const roleNames = requiredRoles.map(roleId => {
          const cleanRoleId = require('./helpers').extractRoleId(roleId);
          const role = guild.roles.cache.get(cleanRoleId);
          return role ? role.name : 'Unknown Role';
        });
        
        return {
          allowed: false,
          reason: `You need one of these roles to purchase this item: ${roleNames.join(', ')}`
        };
      }
    }
    
    // Check balance requirement
    if (item.required_balance && userBalance < item.required_balance) {
      return {
        allowed: false,
        reason: `You need a minimum balance of $${item.required_balance} to purchase this item.`
      };
    }
    
    return {
      allowed: true,
      reason: null
    };
  },

  // Check if user can use an item
  canUseItem(item, userId, member, guild) {
    // Check if item is usable
    if (!item.usable) {
      return {
        allowed: false,
        reason: "This item cannot be used!"
      };
    }
    
    // Check role requirements
    if (item.role_required) {
      const requiredRoles = Array.isArray(item.role_required) ? item.role_required : [item.role_required];
      const missingRoles = [];
      
      for (const roleId of requiredRoles) {
        const cleanRoleId = require('./helpers').extractRoleId(roleId);
        const requiredRole = guild.roles.cache.get(cleanRoleId);
        
        if (requiredRole) {
          const hasRequiredRole = member.roles.cache.has(cleanRoleId);
          
          if (!hasRequiredRole) {
            missingRoles.push(requiredRole.name);
          }
        } else {
          missingRoles.push(`Unknown Role (${cleanRoleId})`);
        }
      }
      
      if (missingRoles.length > 0) {
        const roleText = missingRoles.length === 1 ? 'role' : 'roles';
        return {
          allowed: false,
          reason: `You need the **${missingRoles.join(', ')}** ${roleText} to use this item!`
        };
      }
    }
    
    return {
      allowed: true,
      reason: null
    };
  }
};
