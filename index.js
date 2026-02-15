const { Client, GatewayIntentBits, EmbedBuilder, Collection } = require("discord.js");
const fs = require("fs");
const path = require("path");
require("dotenv").config();

// Import existing game modules
const blackjack = require("./games/blackjack");
const slotmachine = require("./games/slotmachine");
const roulette = require("./games/roulette");
const russian = require("./games/russianroulette");
const doubleornothing = require("./games/doubleornothing");
const shopSystem = require("./games/shop");

// Import utilities
const helpers = require("./utils/helpers/helpers");
const permissions = require("./utils/permissions/permissions");
const gameManager = require("./utils/gameManager");
const webPanel = require("./web/panel");

// Import unified MongoDB-backed services
const services = require("./services");
const economy = services.economy;
const economyManagement = services.economyManagement;
const leaderboardCache = services.leaderboard; // MongoDB-backed
const userCache = services.users;
const userResolver = services.userResolver; // Production-grade user resolution
const guildCache = services.guilds;
const shopService = services.shop;
const shopInventoryService = services.shopInventoryService; // New shop/inventory/trade service

// Import chat money handler and role income scheduler
const chatMoneyHandler = require("./services/chatMoneyHandler");
const roleIncomeScheduler = require("./services/roleIncomeScheduler");

// Card emoji mapping for games
const cardEmojiMap = {
  // Suits
  "♠": "♠️", "♣": "♣️", "♥": "♥️", "♦": "♦️",

  // Custom card emojis with actual IDs
  // Test if custom emojis work, fallback to Unicode/text if not
  // Spades
  "SA": "<:SA:1460661916711129200>", "S2": "<:S2:1460661897832693959>", "S3": "<:S3:1460661900261199902>", "S4": "<:S4:1460661902144180358>", "S5": "<:S5:1460661904463888475>",
  "S6": "<:S6:1460661906405720227>", "S7": "<:S7:1460661908263796932>", "S8": "<:S8:1460661910130131097>", "S9": "<:S9:1460661912843980912>", "S10": "<:S10:1460661914639138979>",
  "SJ": "🂫", "SQ": "<:SQ:1460661920897040538>", "SK": "<:SK:1460661918611144941>",

  // Hearts  
  "HA": "<:HA:1460661890408775838>", "H2": "<:H2:1460661869168820384>", "H3": "<:H3:1460661870980497552>", "H4": "<:H4:1460661872989700412>", "H5": "<:H5:1460661875611271282>",
  "H6": "<:H6:1460661878425391137>", "H7": "<:H7:1460661880518348841>", "H8": "<:H8:1460661882909233236>", "H9": "<:H9:1460661885249519919>", "H10": "<:H10:1460661888043192340>",
  "HJ": "🂻", "HQ": "<:HQ:1460661895617839254>", "HK": "<:HK:1460661893088678162>",

  // Diamonds
  "DA": "<:DA:1460661862923505826>", "D2": "<:D2:1460661843306483796>", "D3": "<:D3:1460661845731049721>", "D4": "<:D4:1460661847932928154>", "D5": "<:D5:1460661850244124876>",
  "D6": "<:D6:1460661852366442580>", "D7": "<:D7:1460661855197331497>", "D8": "<:D8:1460661857215053998>", "D9": "<:D9:1460661859026735391>", "D10": "<:D10:1460661860885070018>",
  "DJ": "🃋", "DQ": "<:DQ:1460661867310612554>", "DK": "<:DK:1460661864764674141>",

  // Clubs
  "CA": "<:CA:1460661837816270971>", "C2": "<:C2:1460661820200325173>", "C3": "<:C3:1460661822175576075>", "C4": "<:C4:1460661824142839863>", "C5": "<:C5:1460661826319548670>",
  "C6": "<:C6:1460661828219572225>", "C7": "<:C7:1460661830258266325>", "C8": "<:C8:1460661832158019655>", "C9": "<:C9:1460661834129473546>", "C10": "<:C10:1460661835945480213>",
  "CJ": "🃛", "CQ": "<:CQ:1460661841775693854>", "CK": "<:CK:1460661839783530652>",

  // Fallback to Unicode cards if custom emojis fail
  "A♠": "🂡", "2♠": "🂢", "3♠": "🂣", "4♠": "🂤", "5♠": "🂥", "6♠": "🂦", "7♠": "🂧", "8♠": "🂨", "9♠": "🂩", "10♠": "🂪", "J♠": "🂫", "Q♠": "🂭", "K♠": "🂮",
  "A♥": "🂱", "2♥": "🂲", "3♥": "🂳", "4♥": "🂴", "5♥": "🂵", "6♥": "🂶", "7♥": "🂷", "8♥": "🂸", "9♥": "🂹", "10♥": "🂺", "J♥": "🂻", "Q♥": "🂽", "K♥": "🂾",
  "A♦": "🃁", "2♦": "🃂", "3♦": "🃃", "4♦": "🃄", "5♦": "🃅", "6♦": "🃆", "7♦": "🃇", "8♦": "🃈", "9♦": "🃉", "10♦": "🃊", "J♦": "🃋", "Q♦": "🃍", "K♦": "🃎",
  "A♣": "🃑", "2♣": "🃒", "3♣": "🃓", "4♣": "🃔", "5♣": "🃕", "6♣": "🃖", "7♣": "🃗", "8♣": "🃘", "9♣": "🃙", "10♣": "🃚", "J♣": "🃛", "Q♣": "🃝", "K♣": "🃞",

  // Game controls
  "BLANK": "<:BLANK:1460661818102911169>", // Custom card back
  "hit": "<:HEADS:1460658618918764655>",
  "stand": "<:STAND:1460658632659304529>"
};

// Store ongoing item creation sessions
const itemCreationSessions = new Map();

// Initialize Discord client
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMessageReactions,
  ],
});

// Command collection
client.commands = new Collection();

// Load commands dynamically
function loadCommands() {
  const commandFolders = fs.readdirSync('./commands');

  for (const folder of commandFolders) {
    const commandFiles = fs.readdirSync(`./commands/${folder}`).filter(file => file.endsWith('.js'));

    for (const file of commandFiles) {
      const filePath = path.join(__dirname, 'commands', folder, file);
      const command = require(filePath);

      if (command.name) {
        client.commands.set(command.name, command);
        console.log(`✅ Loaded command: ${command.name} from ${folder}/${file}`);
      } else {
        console.log(`⚠️ Command in ${folder}/${file} is missing required properties.`);
      }
    }
  }
}

// ============================================================================
// MONGODB-BACKED USER DATA PROXY
// This provides backward compatibility - commands using userData[userId] 
// will automatically read from MongoDB
// ============================================================================

/**
 * Create a proxy that fetches data from MongoDB on demand
 * For backward compatibility with existing commands
 */
const userDataCache = new Map(); // Temporary cache for sync access

// Wrapper for userData that will gradually migrate to async
const userData = new Proxy({}, {
  get(target, prop) {
    // Return cached data if exists
    if (userDataCache.has(prop)) {
      return userDataCache.get(prop);
    }
    // Return empty object for unknown users (will be initialized on first command)
    return undefined;
  },
  set(target, prop, value) {
    userDataCache.set(prop, value);
    return true;
  },
  has(target, prop) {
    return userDataCache.has(prop);
  }
});

/**
 * Load user data from MongoDB into cache (GUILD-SCOPED)
 * @param {string} guildId - Guild ID for data isolation
 * @param {string} userId - Discord user ID
 */
async function loadUserFromDB(guildId, userId) {
  if (!guildId) return null;
  try {
    const data = await economy.getUserData(guildId, userId);
    // Cache with composite key: guildId:userId
    userDataCache.set(`${guildId}:${userId}`, data);
    return data;
  } catch (error) {
    console.error(`Error loading user ${userId} from DB:`, error);
    return null;
  }
}

/**
 * Save user data to MongoDB (GUILD-SCOPED, replaces saveData)
 * @param {string} guildId - Guild ID for data isolation
 * @param {string} userId - Discord user ID
 */
async function saveUserToDB(guildId, userId) {
  if (!guildId) return;
  try {
    const cacheKey = `${guildId}:${userId}`;
    const cached = userDataCache.get(cacheKey);
    if (!cached) return;

    // Update MongoDB with cached values
    await economy.setCash(guildId, userId, cached.cash || 0);

    // Handle bank separately if changed
    const current = await economy.getBalance(guildId, userId);
    if (cached.bank !== undefined && cached.bank !== current.bank) {
      // Bank changed - we need to update it
      const Balance = require('./web/models/Balance');
      const balance = await Balance.findOne({ guildId, discordId: userId });
      if (balance) {
        balance.bank = cached.bank;
        await balance.save();
      }
    }

    // Update timestamps if changed
    if (cached.lastDaily) await economy.updateTimestamp(guildId, userId, 'lastDaily', new Date(cached.lastDaily));
    if (cached.lastWork) await economy.updateTimestamp(guildId, userId, 'lastWork', new Date(cached.lastWork));
    if (cached.lastCrime) await economy.updateTimestamp(guildId, userId, 'lastCrime', new Date(cached.lastCrime));
    if (cached.lastRob) await economy.updateTimestamp(guildId, userId, 'lastRob', new Date(cached.lastRob));

  } catch (error) {
    console.error(`Error saving user ${userId} to DB:`, error);
  }
}

/**
 * Legacy saveData function - now saves all cached data to MongoDB
 * Note: This is a fallback; commands should save via economy service directly
 */
async function saveData() {
  // Save all modified users to MongoDB
  // Cache keys are now in format guildId:userId
  const promises = [];
  for (const [cacheKey] of userDataCache) {
    const [guildId, userId] = cacheKey.split(':');
    if (guildId && userId) {
      promises.push(saveUserToDB(guildId, userId));
    }
  }
  await Promise.all(promises);
}

/**
 * Initialize user data (GUILD-SCOPED, async version)
 * @param {string} guildId - Guild ID for data isolation
 * @param {string} userId - Discord user ID
 */
async function initializeUserDataAsync(guildId, userId) {
  if (!guildId) return false;
  const isNew = await economy.initializeUser(guildId, userId);
  const data = await economy.getUserData(guildId, userId);
  userDataCache.set(`${guildId}:${userId}`, data);
  return isNew;
}

/**
 * Update leaderboard cache when a user's balance changes (GUILD-SCOPED)
 * @param {string} guildId - Guild ID to update leaderboard for
 * @param {string} userId - Discord user ID
 */
async function updateLeaderboardForUser(guildId, userId) {
  if (!guildId || !userId) return;

  try {
    const balance = await economy.getBalance(guildId, userId);
    const totalMoney = balance.total;

    // Update leaderboard for this specific guild
    await leaderboardCache.updateMoneyLeaderboard(guildId, userId, totalMoney);
  } catch (error) {
    console.error('Error updating leaderboard:', error);
  }
}

/**
 * Update game leaderboard when user wins (GUILD-SCOPED)
 * @param {string} guildId - Guild ID to update leaderboard for
 * @param {string} userId - Discord user ID
 * @param {string} game - Game name
 */
async function updateGameLeaderboardForUser(guildId, userId, game) {
  if (!guildId || !userId || !game) return;

  try {
    const stats = await economy.getStats(guildId, userId);
    const wins = stats.wins?.[game] || 0;

    await leaderboardCache.updateGameLeaderboard(guildId, userId, game, wins);
  } catch (error) {
    console.error('Error updating game leaderboard:', error);
  }
}

/**
 * Sync user profile to MongoDB (PHASE 5 - User Sync)
 * Called on every user interaction to keep profiles up-to-date
 * Uses production-grade UserResolver for bot → website sync
 */
async function syncUserToMongoDB(user, guild = null) {
  if (!user || user.bot) return;
  
  try {
    const guildInfo = guild ? {
      id: guild.id,
      name: guild.name,
      isAdmin: false
    } : null;
    
    // Use UserResolver (production-grade) for upsert
    await userResolver.upsertUser(user, guildInfo);
  } catch (error) {
    // Silent fail - don't break command execution
    console.error('User sync error:', error.message);
  }
}

// Bot ready event
client.once('ready', async () => {
  console.log(`🤖 Bot logged in as ${client.user.tag}!`);

  // ============================================================================
  // PHASE 1: MONGODB BOOT ENFORCEMENT
  // MongoDB connection is MANDATORY - system MUST exit if connection fails
  // ============================================================================
  console.log('🔐 MongoDB is REQUIRED. Initializing...');
  
  try {
    await services.init();
    console.log('✅ MongoDB connection established (REQUIRED)');
    console.log('💰 All services ready (MongoDB-ONLY mode)');
  } catch (error) {
    console.error('❌ FATAL: Failed to connect to MongoDB:', error.message);
    console.error('❌ MongoDB is REQUIRED. Cannot operate without database.');
    console.error('❌ Exiting process...');
    process.exit(1);
  }

  // Verify MongoDB is actually connected
  if (!services.MongoResolver.isReady()) {
    console.error('❌ FATAL: MongoDB connection not ready after initialization');
    console.error('❌ Exiting process...');
    process.exit(1);
  }

  // Initialize Game Management Core with Discord client
  if (services.core?.initWithClient) {
    try {
      await services.core.initWithClient(client, economy);
      console.log('🎮 Game Management Core initialized with client');
    } catch (error) {
      console.error('⚠️ Game Management Core initialization warning:', error.message);
    }
  }

  // Load commands
  loadCommands();

  // Cache all guilds the bot is in
  for (const [guildId, guild] of client.guilds.cache) {
    await guildCache.cacheGuild(guild);
  }
  console.log(`📊 Cached ${client.guilds.cache.size} guilds`);

  // Leaderboard service uses live MongoDB queries - no rebuild needed
  leaderboardCache.loadCache();
  console.log('📊 Leaderboard service ready (live MongoDB queries)');

  // Start periodic cleanup for stale games
  gameManager.startPeriodicCleanup(userData, saveData);
  console.log('🎮 Game manager cleanup started');

  // Start role income scheduler
  roleIncomeScheduler.init(client);
  console.log('💸 Role income scheduler started');

  // Start web panel (always enabled with MongoDB)
  if (process.env.WEB_PANEL_ENABLED === 'true') {
    try {
      await webPanel.init({
        client: client,
        port: parseInt(process.env.WEB_PANEL_PORT) || 3000
      });
      console.log('🌐 Web panel started successfully');
    } catch (error) {
      console.error('❌ Failed to start web panel:', error.message);
    }
  }

  console.log('🚀 Bot is ready!');
});

// Helper function to extract multiple role IDs
function extractMultipleRoleIds(input) {
  if (!input || input.toLowerCase() === 'none') return null;
  const roleIds = input.split(',').map(id => helpers.extractRoleId(id.trim())).filter(id => id);
  return roleIds.length > 0 ? (roleIds.length === 1 ? roleIds[0] : roleIds) : null;
}

// Handle interactive item creation response
async function handleItemCreationResponse(message, session) {
  const response = message.content.trim();

  if (response.toLowerCase() === 'cancel') {
    const sessionKey = Array.from(itemCreationSessions.entries()).find(([key, value]) => value === session)?.[0];
    if (sessionKey) itemCreationSessions.delete(sessionKey);
    return message.reply("❌ Item creation cancelled.");
  }

  if (response.toLowerCase() === 'back') {
    if (session.currentStep > 0) {
      session.currentStep--;

      // Show the previous step
      const steps = [
        { key: 'name', title: 'Item Name', description: 'Enter the name of the item:', validation: (val) => val.length > 0 },
        { key: 'description', title: 'Description', description: 'Enter a description for the item:', validation: (val) => val.length > 0 },
        { key: 'price', title: 'Price', description: 'Enter the price for the item (number only):', validation: (val) => !isNaN(parseInt(val)) && parseInt(val) >= 0 },
        { key: 'requiredRole', title: 'Required Role', description: 'Enter required role ID/mention (or "none" for no requirement):', validation: () => true },
        { key: 'category', title: 'Category', description: 'Enter the category for the item:', validation: (val) => val.length > 0 },
        { key: 'emoji', title: 'Emoji', description: 'Enter an emoji for the item (or "none" for default):', validation: () => true },
        { key: 'rolesGiven', title: 'Roles Given', description: 'Enter role IDs/mentions to give when purchased (comma-separated, or "none"):', validation: () => true },
        { key: 'rolesRemoved', title: 'Roles Removed', description: 'Enter role IDs/mentions to remove when purchased (comma-separated, or "none"):', validation: () => true },
        { key: 'limitedStock', title: 'Limited Stock', description: 'Enter stock limit (number, or "none" for unlimited):', validation: () => true },
        { key: 'limitedTime', title: 'Limited Time', description: 'Enter time limit (e.g., "7d", "24h", or "none" for permanent):', validation: () => true },
        { key: 'maxOwned', title: 'Max Owned', description: 'Enter max quantity a user can own (number, or "none" for unlimited):', validation: () => true }
      ];

      const step = steps[session.currentStep];
      const embed = new EmbedBuilder()
        .setTitle("🛍️ Interactive Item Creation")
        .setDescription(`**Step ${session.currentStep + 1}/${steps.length}: ${step.title}**\n${step.description}`)
        .setColor(0x00AE86)
        .setFooter({ text: "Type 'cancel' to stop or 'back' to go to previous step" });

      await message.reply({ embeds: [embed] });
      return;
    } else {
      return message.reply("⚠️ You're already at the first step!");
    }
  }

  // Process current step
  const steps = [
    { key: 'name', title: 'Item Name', description: 'Enter the name of the item:', validation: (val) => val.length > 0 },
    { key: 'description', title: 'Description', description: 'Enter a description for the item:', validation: (val) => val.length > 0 },
    { key: 'price', title: 'Price', description: 'Enter the price for the item (number only):', validation: (val) => !isNaN(parseInt(val)) && parseInt(val) >= 0 },
    { key: 'requiredRole', title: 'Required Role', description: 'Enter required role ID/mention (or "none" for no requirement):', validation: () => true },
    { key: 'category', title: 'Category', description: 'Enter the category for the item:', validation: (val) => val.length > 0 },
    { key: 'emoji', title: 'Emoji', description: 'Enter an emoji for the item (or "none" for default):', validation: () => true },
    { key: 'rolesGiven', title: 'Roles Given', description: 'Enter role IDs/mentions to give when purchased (comma-separated, or "none"):', validation: () => true },
    { key: 'rolesRemoved', title: 'Roles Removed', description: 'Enter role IDs/mentions to remove when purchased (comma-separated, or "none"):', validation: () => true },
    { key: 'limitedStock', title: 'Limited Stock', description: 'Enter stock limit (number, or "none" for unlimited):', validation: () => true },
    { key: 'limitedTime', title: 'Limited Time', description: 'Enter time limit (e.g., "7d", "24h", or "none" for permanent):', validation: () => true },
    { key: 'maxOwned', title: 'Max Owned', description: 'Enter max quantity a user can own (number, or "none" for unlimited):', validation: () => true }
  ];

  const currentStep = steps[session.currentStep];

  if (!currentStep.validation(response)) {
    return message.reply(`❌ Invalid input for ${currentStep.title}. Please try again.`);
  }

  // Store the response
  if (currentStep.key === 'price') {
    session.data[currentStep.key] = parseInt(response);
  } else if (currentStep.key === 'rolesGiven' || currentStep.key === 'rolesRemoved') {
    session.data[currentStep.key] = extractMultipleRoleIds(response);
  } else if (currentStep.key === 'requiredRole') {
    session.data[currentStep.key] = helpers.extractRoleId(response);
  } else if (currentStep.key === 'limitedStock' || currentStep.key === 'maxOwned') {
    session.data[currentStep.key] = response.toLowerCase() === 'none' ? null : parseInt(response);
  } else if (currentStep.key === 'limitedTime') {
    session.data[currentStep.key] = response.toLowerCase() === 'none' ? null : helpers.parseTimeDuration(response);
  } else if (currentStep.key === 'emoji') {
    session.data[currentStep.key] = response.toLowerCase() === 'none' ? '📦' : response;
  } else {
    session.data[currentStep.key] = response;
  }

  session.currentStep++;

  // Check if we've completed all steps
  if (session.currentStep >= steps.length) {
    // Finalize item creation using MongoDB-backed service
    const guildId = session.guildId || message.guild?.id;
    const itemData = {
      name: session.data.name,
      description: session.data.description,
      price: session.data.price,
      icon: session.data.emoji || '📦',
      category: session.data.category,
      stockRemaining: session.data.limitedStock ?? -1,
      roleRequired: session.data.requiredRole || null,
      roleGiven: session.data.rolesGiven || null,
      roleRemoved: session.data.rolesRemoved || null,
      inventory: true,
      usable: true,
      sellable: true,
      tradable: true
    };
    
    try {
      await shopInventoryService.addOrUpdateItem(guildId, itemData);
    } catch (err) {
      console.error('Failed to add item via interactive creation:', err);
      return message.reply('❌ Failed to create item. Please try again or use `!additem` command.');
    }

    const embed = new EmbedBuilder()
      .setTitle("✅ Item Created Successfully!")
      .setDescription(`**${session.data.name}** has been added to the shop.`)
      .addFields(
        { name: '📝 Description', value: session.data.description, inline: false },
        { name: '💰 Price', value: `$${session.data.price.toLocaleString()}`, inline: true },
        { name: '📁 Category', value: session.data.category, inline: true },
        { name: '🏷️ Emoji', value: session.data.emoji || '📦', inline: true }
      )
      .setColor(0x00FF00);

    const sessionKey = Array.from(itemCreationSessions.entries()).find(([key, value]) => value === session)?.[0];
    if (sessionKey) itemCreationSessions.delete(sessionKey);

    await message.reply({ embeds: [embed] });
  } else {
    // Continue to next step
    const nextStep = steps[session.currentStep];
    const embed = new EmbedBuilder()
      .setTitle("🛍️ Interactive Item Creation")
      .setDescription(`**Step ${session.currentStep + 1}/${steps.length}: ${nextStep.title}**\n${nextStep.description}`)
      .setColor(0x00AE86)
      .setFooter({ text: "Type 'cancel' to stop or 'back' to go to previous step" });

    await message.reply({ embeds: [embed] });
  }
}

// Message event handler
client.on('messageCreate', async (message) => {
  if (message.author.bot) return;

  const userId = message.author.id;

  // ============================================================================
  // PHASE 5: USER SYNC ON EVERY INTERACTION
  // Sync user profile to MongoDB for web panel username resolution
  // ============================================================================
  await syncUserToMongoDB(message.author, message.guild);

  // Initialize user data from MongoDB (GUILD-SCOPED)
  const guildId = message.guild?.id;
  if (guildId && !userDataCache.has(`${guildId}:${userId}`)) {
    const isNew = await initializeUserDataAsync(guildId, userId);
    if (isNew) {
      await updateLeaderboardForUser(guildId, userId);
    }
  }

  // Handle interactive item creation sessions FIRST
  const activeSession = Array.from(itemCreationSessions.values()).find(
    session => session.userId === userId && session.channelId === message.channel.id
  );

  if (activeSession) {
    await handleItemCreationResponse(message, activeSession);
    return;
  }

  const args = message.content.split(" ");
  const command = args[0].toLowerCase();

  // Handle help command directly
  if (command === "!help") {
    const helpMsg = `
  🎰 **Casino Games**
  - \`!bj\`, \`!blackjack\` – Play blackjack
  - \`!slots\`, \`!sm\` – Play slots  
  - \`!roulette\` – Play roulette
  - \`!rr\`, \`!russian\` – Russian roulette
  - \`!chickenfight <bet>\`, \`!cf <bet>\` – Chicken Fight
  - \`!double <bet>\`, \`!dn <bet>\` – Double or Nothing
  - \`!dice <bet> <type>\` – Dice (1-6, high, low, odd, even)
  - \`!spin <bet>\` – Lucky Spin wheel
  - \`!mines <bet> [mines]\` – Mines (reveal tiles, avoid bombs)
  - \`!duel @user <bet>\` – 1v1 PvP duel
  - \`!poker\` – Poker table (BETA)

  🛍️ **Shop & Economy**
  - \`!shop\` – View available items
  - \`!buy <item>\` – Purchase an item
  - \`!inventory\` – Check your items
  - \`!use <item>\` – Use an item from inventory
  - \`!sell <item> [qty]\` – Sell an item back to shop
  - \`!iteminfo <item>\` – View detailed item info
  - \`!trade @user\` – Initiate a trade

   **Economy**
  - \`!balance\` or \`!bal\` – Check your cash and bank balance
  - \`!dep <amount>\` – Deposit cash to bank
  - \`!give @user <amount>\`, \`!send\`, \`!transfer\` – Give cash to another user (use 'all' for everything)
  - \`!leaderboard\` or \`!lb\` – Money leaderboard
  - \`!daily\` – Claim daily reward

  👑 **Admin/Trusted Only**
  - \`!additem Name | Desc | Price | Icon | Stock | Inv | Usable | Sellable | Tradable\` – Add shop item
  - \`!edititem <name> <prop> <value>\` – Edit item property
  - \`!delitem <name>\` – Remove shop item
  - \`!giveitem @user <item> [qty]\` – Give item to user
  - \`!takeitem @user <item> [qty]\` – Remove item from user
  - \`!resetinv <all|@user>\` – Reset inventories (user or whole server)
  - \`!shoplist\` – List all shop items (admin view)
  - \`!addbal @user <amount>\` – Add balance to a user
  - \`!removebal @user <amount>\` – Remove balance from user
  - \`!resetuser @user\` – Reset a user's data
  - \`!checkall\` – View all user data
  - \`!web\` – Web panel status

  💰 **Economy Management (Admin)**
  - \`!economy-help\` – View all economy management commands
  - \`!economy-stats\` – View server economy statistics
  - \`!economy-config\` – View current economy configuration

💡 Use \`!help\` to show this message again`;

    return message.channel.send(helpMsg);
  }

  // Create command context with MongoDB-backed services
  const commandContext = {
    userData,
    saveData,
    economy, // MongoDB-backed economy
    economyManagement, // Economy management service
    shopSystem, // Legacy games/shop.js (in-memory + MongoDB)
    shopService, // MongoDB-backed shop (legacy)
    shopInventoryService, // New production-grade shop/inventory/trade service
    userCache, // User caching service
    guildCache, // Guild caching service
    itemCreationSessions,
    handleRoleChanges: helpers.handleRoleChanges,
    findMatchingItems: helpers.findMatchingItems,
    createItemSuggestionEmbed: helpers.createItemSuggestionEmbed,
    extractRoleId: helpers.extractRoleId,
    helpers,
    permissions,
    updateLeaderboardForUser,
    updateGameLeaderboardForUser,
    leaderboardCache
  };

  // Try to execute command through modules
  let commandExecuted = false;

  // Execute economy management commands (admin only)
  if (!commandExecuted && client.commands.has('economy-management')) {
    try {
      const ecoMgmtResult = await client.commands.get('economy-management').execute(message, args, client, commandContext);
      if (ecoMgmtResult !== false) {
        commandExecuted = true;
      }
    } catch (err) {
      // Economy management module error, continue to next handler
    }
  }

  // Execute admin commands
  if (!commandExecuted && client.commands.has('admin')) {
    try {
      const adminResult = await client.commands.get('admin').execute(message, args, client, commandContext);
      if (adminResult !== false) {
        commandExecuted = true;
      }
    } catch (err) {
      // Admin module may fail for non-guild messages, ignore
    }
  }

  // Execute chickenfight commands
  if (!commandExecuted && client.commands.has('chickenfight')) {
    const cfResult = await client.commands.get('chickenfight').execute(message, args, client, commandContext);
    if (cfResult !== false) {
      commandExecuted = true;
    }
  }

  // Execute new shop commands (shopCommands module - uses models/ShopItem, same as web panel)
  if (!commandExecuted && client.commands.has('shopCommands')) {
    const shopCmdResult = await client.commands.get('shopCommands').execute(message, args, client, commandContext);
    if (shopCmdResult !== false) {
      commandExecuted = true;
    }
  }

  // Execute shop admin commands (shopAdmin module)
  if (!commandExecuted && client.commands.has('shopAdmin')) {
    try {
      const shopAdminResult = await client.commands.get('shopAdmin').execute(message, args, client, commandContext);
      if (shopAdminResult !== false) {
        commandExecuted = true;
      }
    } catch (err) {
      // Shop admin module error, continue to next handler
    }
  }

  // Execute economy commands
  if (!commandExecuted && client.commands.has('economy')) {
    const economyResult = await client.commands.get('economy').execute(message, args, client, commandContext);
    if (economyResult !== false) {
      commandExecuted = true;
    }
  }

  // Execute games commands
  if (!commandExecuted && client.commands.has('games')) {
    const gamesContext = {
      ...commandContext,
      blackjack,
      slotmachine,
      roulette,
      russian,
      doubleornothing,
      cardEmojiMap
    };
    const gamesResult = await client.commands.get('games').execute(message, args, client, gamesContext);
    if (gamesResult !== false) {
      commandExecuted = true;
    }
  }

  // Execute utility commands (ping, etc.)
  if (!commandExecuted && client.commands.has('ping')) {
    const pingResult = await client.commands.get('ping').execute(message, args, client, commandContext);
    if (pingResult !== false) {
      commandExecuted = true;
    }
  }

  // Execute game management commands
  if (!commandExecuted && client.commands.has('gamemanagement')) {
    try {
      const gmResult = await client.commands.get('gamemanagement').execute(message, args, client, commandContext);
      if (gmResult !== false) {
        commandExecuted = true;
      }
    } catch (err) {
      // Game management module error, continue to next handler
    }
  }
  // Handle any remaining unprocessed commands
  if (!commandExecuted) {
    // Any additional command handling can go here
  }

  // Process chat money rewards (only if not a command)
  if (!commandExecuted && !message.content.startsWith('!') && guildId) {
    const chatMoneyResult = await chatMoneyHandler.processMessage(message);
    // Silently award chat money without notification
    if (chatMoneyResult.awarded && chatMoneyResult.amount > 0) {
      // Optionally update leaderboard (GUILD-SCOPED)
      await updateLeaderboardForUser(guildId, message.author.id);
    }
  }
});

// Handle guild member removal (user leaves server)
client.on('guildMemberRemove', (member) => {
  const guildId = member.guild.id;
  const userId = member.user.id;

  // Remove user from this guild's leaderboards
  leaderboardCache.removeUserFromGuild(guildId, userId);

  console.log(`👋 User ${member.user.tag} left ${member.guild.name}, removed from leaderboards`);
});

// Global error handlers to prevent crashes
process.on('unhandledRejection', (reason, promise) => {
  console.error('❌ Unhandled promise rejection:', reason);

  // Check if it's a socket error (network issue)
  if (reason?.code === 'UND_ERR_SOCKET') {
    console.warn('⚠️ Network socket error detected. The bot will continue running...');
    return;
  }

  console.error('Promise:', promise);
});

process.on('uncaughtException', (error) => {
  console.error('❌ Uncaught exception:', error);
  console.error('Bot will continue running despite the exception');
});

// Discord client error handler
client.on('error', (error) => {
  console.error('❌ Discord client error:', error);
});

// Ready event with reconnection info
client.on('ready', () => {
  console.log(`✅ Bot is online as ${client.user.tag}`);
  client.user.setActivity('discord.js', { type: 'PLAYING' });
});

// Warn event for API warnings
client.on('warn', (info) => {
  console.warn('⚠️ Discord warning:', info);
});

// Graceful shutdown
process.on('SIGINT', async () => {
  console.log('🛑 Shutting down gracefully...');

  // Save any pending data
  await saveData();

  // Stop role income scheduler
  roleIncomeScheduler.shutdown();

  // Close web panel
  if (webPanel.isRunning()) {
    await webPanel.stop();
  }

  // Shutdown all services (closes MongoDB, clears caches)
  await services.shutdown();

  // Destroy Discord client
  client.destroy();

  console.log('👋 Goodbye!');
  process.exit(0);
});

// Login bot
client.login(process.env.TOKEN);
