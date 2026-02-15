/**
 * Shop System Integration Example
 * 
 * This file demonstrates how to integrate the shop/inventory/trade system
 * with your Discord bot's message handler.
 * 
 * The system is designed to be modular and can be easily added to existing bots.
 */

// ============================================================================
// OPTION 1: Direct Integration in Message Handler
// ============================================================================

const shopCommands = require('../commands/shop/shopCommands');
const shopAdmin = require('../commands/admin/shopAdmin');

/**
 * Example message handler integration
 * Add this to your main message event handler
 */
async function handleShopCommands(message, client, context) {
    // Ignore bots
    if (message.author.bot) return false;
    
    // Check for shop commands prefix
    const content = message.content.toLowerCase();
    
    // User commands
    const userCommands = ['!shop', '!buy', '!inv', '!inventory', '!use', '!sell', 
                          '!trade', '!tradeadd', '!tradecash', '!tradeconfirm', 
                          '!tradecancel', '!tradestatus', '!iteminfo'];
    
    // Admin commands
    const adminCommands = ['!additem', '!edititem', '!delitem', '!deleteitem', 
                           '!removeitem', '!giveitem', '!takeitem', '!setstock', 
                           '!setprice', '!shoplist', '!listitems', '!itemrole'];
    
    const firstWord = content.split(' ')[0];
    
    // Route to appropriate handler
    if (userCommands.includes(firstWord)) {
        const args = message.content.split(' ');
        args[0] = args[0].toLowerCase(); // Normalize command
        return await shopCommands.execute(message, args, client, context);
    }
    
    if (adminCommands.includes(firstWord)) {
        const args = message.content.split(' ');
        args[0] = args[0].toLowerCase();
        return await shopAdmin.execute(message, args, client, context);
    }
    
    return false; // Not a shop command
}

// ============================================================================
// OPTION 2: Command Registry Integration
// ============================================================================

/**
 * Register shop commands with a command registry
 */
function registerShopCommands(registry) {
    // User commands
    registry.register({
        name: 'shop',
        aliases: [],
        category: 'economy',
        execute: (msg, args, client, ctx) => 
            shopCommands.execute(msg, ['!shop', ...args], client, ctx)
    });
    
    registry.register({
        name: 'buy',
        aliases: [],
        category: 'economy',
        execute: (msg, args, client, ctx) => 
            shopCommands.execute(msg, ['!buy', ...args], client, ctx)
    });
    
    registry.register({
        name: 'inv',
        aliases: ['inventory'],
        category: 'economy',
        execute: (msg, args, client, ctx) => 
            shopCommands.execute(msg, ['!inv', ...args], client, ctx)
    });
    
    registry.register({
        name: 'use',
        aliases: [],
        category: 'economy',
        execute: (msg, args, client, ctx) => 
            shopCommands.execute(msg, ['!use', ...args], client, ctx)
    });
    
    registry.register({
        name: 'sell',
        aliases: [],
        category: 'economy',
        execute: (msg, args, client, ctx) => 
            shopCommands.execute(msg, ['!sell', ...args], client, ctx)
    });
    
    registry.register({
        name: 'trade',
        aliases: [],
        category: 'economy',
        execute: (msg, args, client, ctx) => 
            shopCommands.execute(msg, ['!trade', ...args], client, ctx)
    });
    
    // Admin commands
    registry.register({
        name: 'additem',
        aliases: [],
        category: 'admin',
        adminOnly: true,
        execute: (msg, args, client, ctx) => 
            shopAdmin.execute(msg, ['!additem', ...args], client, ctx)
    });
    
    registry.register({
        name: 'edititem',
        aliases: [],
        category: 'admin',
        adminOnly: true,
        execute: (msg, args, client, ctx) => 
            shopAdmin.execute(msg, ['!edititem', ...args], client, ctx)
    });
    
    registry.register({
        name: 'delitem',
        aliases: ['deleteitem', 'removeitem'],
        category: 'admin',
        adminOnly: true,
        execute: (msg, args, client, ctx) => 
            shopAdmin.execute(msg, ['!delitem', ...args], client, ctx)
    });
}

// ============================================================================
// USAGE EXAMPLES
// ============================================================================

/**
 * Example: Complete message handler with shop integration
 */
async function exampleMessageHandler(client) {
    const { shopInventoryService } = require('../services');
    
    client.on('messageCreate', async (message) => {
        // Ignore bots and DMs for shop commands
        if (message.author.bot) return;
        if (!message.guild) return;
        
        // Prepare context (add your existing context here)
        const context = {
            // Your existing context...
        };
        
        // Try shop commands first
        const handled = await handleShopCommands(message, client, context);
        if (handled !== false) return;
        
        // Continue with other command handling...
    });
    
    // Schedule expired trade cleanup (run every 5 minutes)
    setInterval(async () => {
        try {
            await shopInventoryService.cleanupExpired();
        } catch (error) {
            console.error('Trade cleanup error:', error);
        }
    }, 5 * 60 * 1000);
}

// ============================================================================
// SERVICE USAGE EXAMPLES
// ============================================================================

/**
 * Direct service usage examples
 */
async function serviceExamples() {
    const shopService = require('../services/shopInventoryService');
    
    // Get shop items for a guild
    const items = await shopService.getShop('guild_id_here');
    
    // Add a new item to a guild's shop
    await shopService.addOrUpdateItem('guild_id_here', {
        name: 'Super Potion',
        description: 'Restores 100 HP instantly',
        price: 500,
        icon: '🧪',
        stockRemaining: 50,
        inventory: true,
        usable: true,
        sellable: true,
        tradable: true
    });
    
    // Buy an item
    const buyResult = await shopService.buyItem(
        'guild_id_here',
        'user_id_here',
        'Super Potion',
        2,  // quantity
        message.member,  // GuildMember
        message.guild    // Guild
    );
    
    // Check user inventory
    const inventory = await shopService.getInventory('guild_id_here', 'user_id_here');
    
    // Use an item
    const useResult = await shopService.useItem(
        'guild_id_here',
        'user_id_here',
        'Super Potion',
        message.member,
        message.guild
    );
    
    // Initiate a trade
    const tradeResult = await shopService.initiateTrade(
        'guild_id_here',
        'initiator_id',
        'target_id',
        'channel_id'
    );
}

// ============================================================================
// EXPORTS
// ============================================================================

module.exports = {
    handleShopCommands,
    registerShopCommands,
    shopCommands,
    shopAdmin
};
