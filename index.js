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
const leaderboardCache = require("./utils/leaderboardCache");
const gameManager = require("./utils/gameManager");
const webPanel = require("./web/panel");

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



// Load user data for economy
const dataPath = path.join(__dirname, 'userData.json');
let userData = {};

function loadData() {
  try {
    if (fs.existsSync(dataPath)) {
      const data = fs.readFileSync(dataPath, 'utf8');
      userData = JSON.parse(data);
    }
  } catch (error) {
    console.error('Error loading user data:', error);
    userData = {};
  }
}

function saveData() {
  try {
    fs.writeFileSync(dataPath, JSON.stringify(userData, null, 2));
  } catch (error) {
    console.error('Error saving user data:', error);
  }
}

/**
 * Update leaderboard cache when a user's balance changes
 * @param {string} userId - User ID
 * @param {Object} guilds - Discord client guilds collection
 */
async function updateLeaderboardForUser(userId, guilds) {
  if (!userId || !guilds) return;

  const userDataEntry = userData[userId];
  if (!userDataEntry) return;

  // Calculate total money
  const cash = userDataEntry.cash || 0;
  const bank = userDataEntry.bank || 0;
  const oldBalance = userDataEntry.balance || 0; // Backwards compatibility
  const totalMoney = cash + bank + oldBalance;

  // Update leaderboard for each guild the user is in
  for (const [guildId, guild] of guilds) {
    try {
      // Check if user is member of this guild
      const member = await guild.members.fetch(userId).catch(() => null);

      if (member) {
        // Update money leaderboard
        leaderboardCache.updateMoneyLeaderboard(guildId, userId, totalMoney);
      }
    } catch (err) {
      // Silently skip if user not in guild
    }
  }
}

/**
 * Update game wins leaderboard when a user wins a game
 * @param {string} userId - User ID
 * @param {string} gameType - Game type: 'blackjack', 'slots', 'roulette', 'russian'
 * @param {Object} guilds - Discord client guilds collection
 */
async function updateGameLeaderboardForUser(userId, gameType, guilds) {
  if (!userId || !gameType || !guilds) return;

  const userDataEntry = userData[userId];
  if (!userDataEntry || !userDataEntry.wins) return;

  const wins = userDataEntry.wins[gameType] || 0;

  // Update leaderboard for each guild the user is in
  for (const [guildId, guild] of guilds) {
    try {
      // Check if user is member of this guild
      const member = await guild.members.fetch(userId).catch(() => null);

      if (member) {
        // Update game leaderboard
        leaderboardCache.updateGameLeaderboard(guildId, userId, gameType, wins);
      }
    } catch (err) {
      // Silently skip if user not in guild
    }
  }
}



// Bot ready event
client.once('ready', async () => {
  console.log(`🤖 Bot logged in as ${client.user.tag}!`);

  // Load data
  loadData();

  // Load commands
  loadCommands();

  // Load and rebuild leaderboard cache
  leaderboardCache.loadCache();
  await leaderboardCache.rebuildCache(userData, client);

  // Start periodic cleanup for stale games
  gameManager.startPeriodicCleanup(userData, saveData);
  console.log('🎮 Game manager cleanup started');

  // Start web panel (optional - set WEB_PANEL_ENABLED=true in .env)
  if (process.env.WEB_PANEL_ENABLED === 'true') {
    webPanel.init({
      client: client,
      userData: userData,
      saveData: saveData,
      port: parseInt(process.env.WEB_PANEL_PORT) || 3000
    });
  }

  console.log('🚀 Bot is ready!');
});

// Helper function to extract multiple role IDs
function extractMultipleRoleIds(input) {
  if (!input || input.toLowerCase() === 'none') return null;

  // Split by commas and clean each role ID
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
        { key: 'icon', title: 'Icon', description: 'Enter an emoji icon for the item (or type "default" for 🔹):', validation: (val) => true },
        { key: 'stock_remaining', title: 'Stock', description: 'Enter the stock amount (-1 for unlimited, or a positive number):', validation: (val) => !isNaN(parseInt(val)) && parseInt(val) >= -1 },
        { key: 'usable', title: 'Usable', description: 'Can this item be used? (true=inventory, false=immediate, none=collectible):', validation: (val) => ['true', 'false', 'none'].includes(val.toLowerCase()) },
        { key: 'sellable', title: 'Sellable', description: 'Can this item be sold back? (true/false):', validation: (val) => ['true', 'false'].includes(val.toLowerCase()) },
        { key: 'time_limited', title: 'Time Limited', description: 'Is this item time-limited? (true/false):', validation: (val) => ['true', 'false'].includes(val.toLowerCase()) },
        { key: 'time_duration', title: 'Time Duration', description: 'How long before the item expires? (e.g., 1d, 2h, 30m, 45s, or "none" if not time-limited):', validation: (val) => val.toLowerCase() === 'none' || shopSystem.parseTimeDuration(val) !== null },
        { key: 'usage_message', title: 'Usage Message', description: 'Custom message when item is used (can include links/GIFs, or "none"):', validation: (val) => true },
        { key: 'role_required', title: 'Required Role(s)', description: 'Enter role ID(s) required to buy this item (separate multiple with commas, or "none"):', validation: (val) => true },
        { key: 'role_given', title: 'Role(s) Given', description: 'Enter role ID(s) to give when item is bought (separate multiple with commas, or "none"):', validation: (val) => true },
        { key: 'role_removed', title: 'Role(s) Removed', description: 'Enter role ID(s) to remove when item is bought (separate multiple with commas, or "none"):', validation: (val) => true },
        { key: 'required_balance', title: 'Required Balance', description: 'Enter minimum total balance (cash+bank) required to buy (or 0):', validation: (val) => !isNaN(parseInt(val)) && parseInt(val) >= 0 }
      ];

      const currentStep = steps[session.currentStep];
      const currentValue = session.data[currentStep.key] || 'Not set';

      const embed = new EmbedBuilder()
        .setTitle("🛍️ Interactive Item Creation")
        .setDescription(`**Step ${session.currentStep + 1}/${steps.length}: ${currentStep.title}**\n${currentStep.description}\n\n📝 **Current value:** ${currentValue}`)
        .setColor(0x00AE86)
        .setFooter({ text: "Type 'cancel' to stop or 'back' to go to previous step" });

      return message.reply({ embeds: [embed] });
    } else {
      return message.reply("❌ You're already at the first step! Type 'cancel' to stop or continue with the current step.");
    }
  }

  const steps = [
    { key: 'name', title: 'Item Name', description: 'Enter the name of the item:', validation: (val) => val.length > 0 },
    { key: 'description', title: 'Description', description: 'Enter a description for the item:', validation: (val) => val.length > 0 },
    { key: 'price', title: 'Price', description: 'Enter the price for the item (number only):', validation: (val) => !isNaN(parseInt(val)) && parseInt(val) >= 0 },
    { key: 'icon', title: 'Icon', description: 'Enter an emoji icon for the item (or type "default" for 🔹):', validation: (val) => true },
    { key: 'stock_remaining', title: 'Stock', description: 'Enter the stock amount (-1 for unlimited, or a positive number):', validation: (val) => !isNaN(parseInt(val)) && parseInt(val) >= -1 },
    { key: 'usable', title: 'Usable', description: 'Can this item be used? (true=inventory, false=immediate, none=collectible):', validation: (val) => ['true', 'false', 'none'].includes(val.toLowerCase()) },
    { key: 'sellable', title: 'Sellable', description: 'Can this item be sold back? (true/false):', validation: (val) => ['true', 'false'].includes(val.toLowerCase()) },
    { key: 'time_limited', title: 'Time Limited', description: 'Is this item time-limited? (true/false):', validation: (val) => ['true', 'false'].includes(val.toLowerCase()) },
    { key: 'time_duration', title: 'Time Duration', description: 'How long before the item expires? (e.g., 1d, 2h, 30m, 45s, or "none" if not time-limited):', validation: (val) => val.toLowerCase() === 'none' || shopSystem.parseTimeDuration(val) !== null },
    { key: 'usage_message', title: 'Usage Message', description: 'Custom message when item is used (can include links/GIFs, or "none"):', validation: (val) => true },
    { key: 'role_required', title: 'Required Role(s)', description: 'Enter role ID(s) required to buy this item (separate multiple with commas, or "none"):', validation: (val) => true },
    { key: 'role_given', title: 'Role(s) Given', description: 'Enter role ID(s) to give when item is bought (separate multiple with commas, or "none"):', validation: (val) => true },
    { key: 'role_removed', title: 'Role(s) Removed', description: 'Enter role ID(s) to remove when item is bought (separate multiple with commas, or "none"):', validation: (val) => true },
    { key: 'required_balance', title: 'Required Balance', description: 'Enter minimum total balance (cash+bank) required to buy (or 0):', validation: (val) => !isNaN(parseInt(val)) && parseInt(val) >= 0 }
  ];

  const currentStep = steps[session.currentStep];

  if (!currentStep.validation(response)) {
    return message.reply(`❌ Invalid input for ${currentStep.title}. ${currentStep.description}`);
  }

  // Process the response
  let processedValue = response;
  if (currentStep.key === 'price' || currentStep.key === 'stock_remaining' || currentStep.key === 'required_balance') {
    processedValue = parseInt(response);
  } else if (currentStep.key === 'usable') {
    if (response.toLowerCase() === 'true') processedValue = true;
    else if (response.toLowerCase() === 'false') processedValue = false;
    else if (response.toLowerCase() === 'none') processedValue = null;
  } else if (currentStep.key === 'sellable' || currentStep.key === 'time_limited') {
    processedValue = response.toLowerCase() === 'true';
  } else if (currentStep.key === 'icon' && response.toLowerCase() === 'default') {
    processedValue = '🔹';
  } else if (currentStep.key === 'time_duration' && response.toLowerCase() === 'none') {
    processedValue = null;
  } else if (currentStep.key === 'usage_message' && response.toLowerCase() === 'none') {
    processedValue = null;
  } else if (['role_required', 'role_given', 'role_removed'].includes(currentStep.key) && response.toLowerCase() === 'none') {
    processedValue = null;
  } else if (['role_required', 'role_given', 'role_removed'].includes(currentStep.key)) {
    // Clean up role ID(s) from mention format and support multiple roles
    processedValue = extractMultipleRoleIds(response);
  }

  session.data[currentStep.key] = processedValue;
  session.currentStep++;

  if (session.currentStep >= steps.length) {
    // All data collected, create the item
    try {
      shopSystem.addItem(
        session.data.name,
        session.data.description,
        session.data.price,
        session.data.icon,
        session.data.stock_remaining,
        session.data.usable,
        session.data.sellable,
        session.data.role_required,
        session.data.role_given,
        session.data.role_removed,
        session.data.required_balance,
        session.data.time_limited,
        session.data.time_duration,
        session.data.usage_message
      );

      const usableText = session.data.usable === true ? "Goes to inventory" :
        session.data.usable === false ? "Immediate use" : "Collectible only";

      const confirmEmbed = new EmbedBuilder()
        .setTitle("✅ Item Created Successfully!")
        .setDescription(`**${session.data.name}** has been added to the shop!`)
        .addFields(
          { name: "📝 Description", value: session.data.description, inline: false },
          { name: "💵 Price", value: `$${session.data.price}`, inline: true },
          { name: "📦 Stock", value: session.data.stock_remaining === -1 ? "Unlimited" : session.data.stock_remaining.toString(), inline: true },
          { name: "🔧 Usable", value: usableText, inline: true },
          { name: "💰 Sellable", value: session.data.sellable ? "Yes" : "No", inline: true },
          { name: "⏰ Time Limited", value: session.data.time_limited ? `Yes (${session.data.time_duration || 'No duration set'})` : "No", inline: true },
          { name: "📜 Usage Message", value: session.data.usage_message || "None", inline: false },
          { name: "👑 Required Role", value: session.data.role_required || "None", inline: true },
          { name: "🎭 Role Given", value: session.data.role_given || "None", inline: true },
          { name: "🗑️ Role Removed", value: session.data.role_removed || "None", inline: true },
          { name: "💳 Required Balance", value: session.data.required_balance > 0 ? `$${session.data.required_balance}` : "None", inline: true }
        )
        .setColor(0x00AE86);

      await message.reply({ embeds: [confirmEmbed] });

      // Clean up session
      const sessionKey = Array.from(itemCreationSessions.entries()).find(([key, value]) => value === session)?.[0];
      if (sessionKey) itemCreationSessions.delete(sessionKey);

    } catch (error) {
      console.error("Error creating item:", error);
      message.reply("❌ An error occurred while creating the item.");
    }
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

  // Initialize user data
  const wasInitialized = helpers.initializeUserData(userData, userId);
  if (wasInitialized) {
    saveData();
    // Update leaderboard cache for new user
    await updateLeaderboardForUser(userId, client.guilds.cache);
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
  - \`!inventory\` – Check your items (shows expiration times for time-limited items)
  - \`!use <item>\` – Use an item from inventory
  - \`!sell @user <item>\` – Sell an item to another user (interactive trading)

   **Economy**
  - \`!balance\` or \`!bal\` – Check your cash and bank balance
  - \`!dep <amount>\` – Deposit cash to bank
  - \`!give @user <amount>\`, \`!send\`, \`!transfer\` – Give cash to another user (use 'all' for everything)
  - \`!leaderboard\` or \`!lb\` – Money leaderboard
  - \`!daily\` – Claim daily reward

  👑 **Admin/Trusted Only**
  - \`!additem\` – Add new shop items (interactive)
  - \`!delitem <name>\` – Delete shop items
  - \`!setprice <item> <price>\` – Change item prices
  - \`!editdesc <item> | <description>\` – Edit item descriptions

  👑 **Admin Only**
  - \`!trust @user <add|remove>\` – Grant or revoke admin permissions

  🆘 **Help**
  - \`!help\` – Show this menu
  - \`!help slots\` or \`!help sm\` – Slot machine guide
  - \`!help roulette\` – Roulette guide
    `;
    return message.reply(helpMsg);
  }

  // Create shared context for all commands
  const commandContext = {
    shopSystem,
    userData,
    saveData,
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

  // Execute admin commands
  if (client.commands.has('admin')) {
    const adminResult = await client.commands.get('admin').execute(message, args, client, commandContext);
    if (adminResult !== false) {
      commandExecuted = true;
    }
  }

  // Execute chickenfight commands
  if (!commandExecuted && client.commands.has('chickenfight')) {
    const cfResult = await client.commands.get('chickenfight').execute(message, args, client, commandContext);
    if (cfResult !== false) {
      commandExecuted = true;
    }
  }

  // Execute shop commands
  if (!commandExecuted && client.commands.has('shop')) {
    const shopResult = await client.commands.get('shop').execute(message, args, client, commandContext);
    if (shopResult !== false) {
      commandExecuted = true;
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

  // Handle any remaining unprocessed commands
  if (!commandExecuted) {
    // Any additional command handling can go here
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
    // Don't exit - let Discord.js handle reconnection
    return;
  }

  // Log but don't crash for other rejections
  console.error('Promise:', promise);
});

process.on('uncaughtException', (error) => {
  console.error('❌ Uncaught exception:', error);
  // Don't exit immediately - try to keep bot running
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

// Login bot
client.login(process.env.TOKEN);
