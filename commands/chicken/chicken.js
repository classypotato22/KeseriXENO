const { EmbedBuilder } = require("discord.js");
const path = require("path");
const fs = require("fs");

module.exports = {
  name: 'chicken',
  description: 'Chicken fighting commands',
  category: 'games',
  
  async execute(message, args, client, { shopSystem, chickenFightEnabled, userChickens, saveChickenData }) {
    const command = args[0].toLowerCase();
    const userId = message.author.id;

    // Helper functions for chicken system
    function generateRandomStats() {
      return {
        hp: Math.floor(Math.random() * 6) + 5,     // 5-10 HP
        attack: Math.floor(Math.random() * 6) + 3,  // 3-8 Attack  
        speed: Math.floor(Math.random() * 6) + 2,   // 2-7 Speed
        luck: Math.floor(Math.random() * 10) + 1    // 1-10 Luck (affects crits & dodges)
      };
    }

    function createStatBar(value, max) {
      const filledBars = Math.floor((value / max) * 10);
      const emptyBars = 10 - filledBars;
      const filled = '█'.repeat(filledBars);
      const empty = '░'.repeat(emptyBars);
      return `${filled}${empty} ${value}/${max}`;
    }

    function createLifeIndicator(currentLife, maxLife) {
      const alive = '💚'.repeat(currentLife);
      const dead = '💀'.repeat(maxLife - currentLife);
      return `${alive}${dead} (${currentLife}/${maxLife})`;
    }

    function addChicken(userId) {
      if (!userChickens[userId]) {
        userChickens[userId] = [];
      }
      
      // Check if user already has 3 chickens
      if (userChickens[userId].length >= 3) {
        return { success: false, message: "❌ You can only have 3 chickens at once!" };
      }
      
      // Generate chicken number
      const chickenNumber = userChickens[userId].length + 1;
      const chickenName = `Chicken ${chickenNumber}`;
      
      // Create new chicken
      const newChicken = {
        name: chickenName,
        originalName: chickenName,
        stats: generateRandomStats(),
        fightsRemaining: 6,
        createdAt: Date.now()
      };
      
      userChickens[userId].push(newChicken);
      saveChickenData();
      
      return { 
        success: true, 
        message: `🐔 You got a new chicken: **${chickenName}**!\n` +
                 `HP: ${newChicken.stats.hp} | Attack: ${newChicken.stats.attack} | Speed: ${newChicken.stats.speed}\n` +
                 `Use \`!chickenstats ${chickenName}\` to see detailed stats!`,
        chicken: newChicken
      };
    }

    function renameChicken(userId, oldName, newName) {
      if (!userChickens[userId]) {
        return { success: false, message: "❌ You don't have any chickens!" };
      }
      
      // Find chicken by name (case-insensitive)
      const chicken = userChickens[userId].find(c => 
        c.name.toLowerCase() === oldName.toLowerCase()
      );
      
      if (!chicken) {
        return { success: false, message: `❌ You don't have a chicken named "${oldName}"!` };
      }
      
      // Check if new name is already taken
      const nameExists = userChickens[userId].some(c => 
        c.name.toLowerCase() === newName.toLowerCase() && c !== chicken
      );
      
      if (nameExists) {
        return { success: false, message: `❌ You already have a chicken named "${newName}"!` };
      }
      
      const oldChickenName = chicken.name;
      chicken.name = newName;
      saveChickenData();
      
      return { 
        success: true, 
        message: `🐔 Renamed **${oldChickenName}** to **${newName}**!` 
      };
    }

    function getChickenStats(userId, chickenName) {
      if (!userChickens[userId]) {
        return { success: false, message: "❌ You don't have any chickens!" };
      }
      
      // Find chicken by name (case-insensitive)
      const chicken = userChickens[userId].find(c => 
        c.name.toLowerCase() === chickenName.toLowerCase()
      );
      
      if (!chicken) {
        return { success: false, message: `❌ You don't have a chicken named "${chickenName}"!` };
      }
      
      const statsEmbed = {
        title: `🐔 ${chicken.name} Stats`,
        color: 0xFFD700,
        fields: [
          {
            name: "❤️ HP",
            value: createStatBar(chicken.stats.hp, 10),
            inline: true
          },
          {
            name: "⚔️ Attack", 
            value: createStatBar(chicken.stats.attack, 10),
            inline: true
          },
          {
            name: "⚡ Speed",
            value: createStatBar(chicken.stats.speed, 10),
            inline: true
          },
          {
            name: "💖 Life",
            value: createLifeIndicator(chicken.fightsRemaining, 6),
            inline: false
          }
        ],
        footer: {
          text: "💫 Luck stat is hidden and changes each fight!"
        }
      };
      
      return { success: true, embed: statsEmbed };
    }

    function getUserChickens(userId) {
      if (!userChickens[userId] || userChickens[userId].length === 0) {
        return { success: false, message: "❌ You don't have any chickens! Buy one from the shop first." };
      }
      
      const chickenList = userChickens[userId].map((chicken, index) => {
        const lifeEmoji = chicken.fightsRemaining > 0 ? '💚' : '💀';
        return `${index + 1}. ${lifeEmoji} **${chicken.name}** (${chicken.fightsRemaining}/6 fights remaining)`;
      }).join('\n');
      
      const embed = {
        title: "🐔 Your Chickens",
        description: chickenList,
        color: 0xFFD700,
        footer: {
          text: `You have ${userChickens[userId].length}/3 chickens`
        }
      };
      
      return { success: true, embed: embed };
    }

    function getChickenForFight(userId, chickenName) {
      if (!userChickens[userId]) {
        return { success: false, message: "❌ You don't have any chickens!" };
      }
      
      const chicken = userChickens[userId].find(c => 
        c.name.toLowerCase() === chickenName.toLowerCase()
      );
      
      if (!chicken) {
        return { success: false, message: `❌ You don't have a chicken named "${chickenName}"!` };
      }
      
      if (chicken.fightsRemaining <= 0) {
        return { success: false, message: `❌ ${chicken.name} is dead and cannot fight!` };
      }
      
      return { success: true, chicken: chicken };
    }

    function removeDeadChicken(userId, chickenName) {
      if (!userChickens[userId]) return false;
      
      const chickenIndex = userChickens[userId].findIndex(c => 
        c.name.toLowerCase() === chickenName.toLowerCase()
      );
      
      if (chickenIndex !== -1) {
        userChickens[userId].splice(chickenIndex, 1);
        saveChickenData();
        return true;
      }
      
      return false;
    }

    function updateChickenAfterFight(userId, chickenName, won, died = false) {
      if (!userChickens[userId]) return false;
      
      const chicken = userChickens[userId].find(c => 
        c.name.toLowerCase() === chickenName.toLowerCase()
      );
      
      if (!chicken) return false;
      
      // Decrease fights remaining
      chicken.fightsRemaining--;
      
      // If chicken died in fight or ran out of fights, remove it
      if (died || chicken.fightsRemaining <= 0) {
        removeDeadChicken(userId, chickenName);
        return true;
      }
      
      saveChickenData();
      return true;
    }

    function performAttack(attacker, defender) {
      const baseDamage = attacker.stats.attack;
      
      // Check for critical hit based on luck
      const critChance = attacker.stats.luck * 2; // 2-20% crit chance
      const isCrit = Math.random() * 100 < critChance;
      
      // Check for dodge based on defender's luck
      const dodgeChance = defender.stats.luck; // 1-10% dodge chance
      const isDodge = Math.random() * 100 < dodgeChance;
      
      if (isDodge) {
        return {
          damage: 0,
          message: `💨 Dodged the attack! (${defender.currentHp}/${defender.stats.hp} HP)`
        };
      }
      
      let damage = baseDamage;
      if (isCrit) {
        damage = Math.floor(baseDamage * 1.5);
      }
      
      // Add some randomness (-20% to +20%)
      const randomMultiplier = 0.8 + (Math.random() * 0.4);
      damage = Math.floor(damage * randomMultiplier);
      
      // Ensure minimum 1 damage
      damage = Math.max(1, damage);
      
      defender.currentHp -= damage;
      defender.currentHp = Math.max(0, defender.currentHp);
      
      let message = `⚔️ Dealt ${damage} damage`;
      if (isCrit) {
        message += " (CRITICAL HIT!)";
      }
      message += ` (${defender.currentHp}/${defender.stats.hp} HP)`;
      
      return {
        damage: damage,
        message: message
      };
    }

    function simulateFight(chicken1Data, chicken2Data) {
      // Create working copies with rotated luck
      const fighter1 = {
        ...chicken1Data.chicken,
        stats: {
          ...chicken1Data.chicken.stats,
          luck: Math.floor(Math.random() * 10) + 1 // Rotate luck for this fight
        }
      };
      
      const fighter2 = {
        ...chicken2Data.chicken,
        stats: {
          ...chicken2Data.chicken.stats,
          luck: Math.floor(Math.random() * 10) + 1 // Rotate luck for this fight
        }
      };
      
      // Determine turn order based on speed
      let first, second;
      if (fighter1.stats.speed > fighter2.stats.speed) {
        first = { fighter: fighter1, userId: chicken1Data.userId };
        second = { fighter: fighter2, userId: chicken2Data.userId };
      } else if (fighter2.stats.speed > fighter1.stats.speed) {
        first = { fighter: fighter2, userId: chicken2Data.userId };
        second = { fighter: fighter1, userId: chicken1Data.userId };
      } else {
        // Equal speed, random order
        if (Math.random() < 0.5) {
          first = { fighter: fighter1, userId: chicken1Data.userId };
          second = { fighter: fighter2, userId: chicken2Data.userId };
        } else {
          first = { fighter: fighter2, userId: chicken2Data.userId };
          second = { fighter: fighter1, userId: chicken1Data.userId };
        }
      }
      
      // Set initial HP
      first.fighter.currentHp = first.fighter.stats.hp;
      second.fighter.currentHp = second.fighter.stats.hp;
      
      const fightLog = [];
      let round = 1;
      
      // Fight until one dies
      while (first.fighter.currentHp > 0 && second.fighter.currentHp > 0 && round <= 20) {
        fightLog.push(`**Round ${round}**`);
        
        // First fighter attacks
        const attack1Result = performAttack(first.fighter, second.fighter);
        fightLog.push(`🐔 ${first.fighter.name}: ${attack1Result.message}`);
        
        if (second.fighter.currentHp <= 0) {
          fightLog.push(`💀 ${second.fighter.name} has been defeated!`);
          break;
        }
        
        // Second fighter attacks (if still alive)
        const attack2Result = performAttack(second.fighter, first.fighter);
        fightLog.push(`🐔 ${second.fighter.name}: ${attack2Result.message}`);
        
        if (first.fighter.currentHp <= 0) {
          fightLog.push(`💀 ${first.fighter.name} has been defeated!`);
          break;
        }
        
        round++;
      }
      
      // Determine winner
      let winner, loser;
      if (first.fighter.currentHp > 0) {
        winner = first;
        loser = second;
      } else if (second.fighter.currentHp > 0) {
        winner = second;
        loser = first;
      } else {
        // Draw (shouldn't happen but just in case)
        return {
          result: 'draw',
          fightLog: fightLog,
          fighter1: first,
          fighter2: second
        };
      }
      
      return {
        result: 'win',
        winner: winner,
        loser: loser,
        fightLog: fightLog
      };
    }

    // Handle chicken purchase with !cf <amount>
    if (command === "!cf") {
      if (!chickenFightEnabled[message.guild.id]) {
        return message.reply("❌ Chicken fighting is not enabled in this server! Ask an admin to enable it with `!enablechickenfight`.");
      }
      
      const amount = parseInt(args[1]) || 1;
      if (amount < 1 || amount > 3) {
        return message.reply("❌ You can buy 1-3 chickens at a time.");
      }
      
      // Check current chicken count
      const currentChickens = userChickens[userId] ? userChickens[userId].length : 0;
      if (currentChickens + amount > 3) {
        return message.reply(`❌ You can only have 3 chickens total! You currently have ${currentChickens}.`);
      }
      
      // Check if chicken item exists in shop
      if (!shopSystem.shop["Chicken"]) {
        return message.reply("❌ Chicken item is not available in the shop!");
      }
      
      const chickenPrice = shopSystem.shop["Chicken"].price;
      const totalCost = chickenPrice * amount;
      
      // Check balance (this should be handled by shop system)
      const userBalance = shopSystem.getUserBalance(userId);
      if (userBalance < totalCost) {
        return message.reply(`❌ You need $${totalCost} to buy ${amount} chicken(s). You have $${userBalance}.`);
      }
      
      // Buy chickens
      const results = [];
      for (let i = 0; i < amount; i++) {
        shopSystem.removeBalance(userId, chickenPrice);
        const result = addChicken(userId);
        if (result.success) {
          results.push(result.chicken.name);
        }
      }
      
      return message.reply(`🐔 Successfully bought ${amount} chicken(s): **${results.join(', ')}**!\nUse \`!chickens\` to see your collection!`);
    }

    // Show chicken stats
    if (command === "!chickenstats") {
      const chickenName = args.slice(1).join(" ");
      if (!chickenName) {
        return message.reply("❌ Usage: `!chickenstats <chicken name>`\nExample: `!chickenstats Chicken 1`");
      }
      
      const result = getChickenStats(userId, chickenName);
      if (!result.success) {
        return message.reply(result.message);
      }
      
      return message.reply({ embeds: [result.embed] });
    }

    // List user's chickens
    if (command === "!chickens" || command === "!mychickens") {
      const result = getUserChickens(userId);
      if (!result.success) {
        return message.reply(result.message);
      }
      
      return message.reply({ embeds: [result.embed] });
    }

    // Rename chicken
    if (command === "!renamechicken") {
      const args_split = message.content.slice(15).split(" to ");
      if (args_split.length !== 2) {
        return message.reply("❌ Usage: `!renamechicken <old name> to <new name>`\nExample: `!renamechicken Chicken 1 to Rocky`");
      }
      
      const oldName = args_split[0].trim();
      const newName = args_split[1].trim();
      
      if (!oldName || !newName) {
        return message.reply("❌ Please provide both old and new chicken names!");
      }
      
      const result = renameChicken(userId, oldName, newName);
      return message.reply(result.message);
    }

    // Start a chicken fight
    if (command === "!chickenfight") {
      // Check if chicken fighting is enabled in this server
      if (!chickenFightEnabled[message.guild.id]) {
        return message.reply("❌ Chicken fighting is not enabled in this server! Ask an admin to enable it with `!enablechickenfight`.");
      }
      
      const targetUser = message.mentions.users.first();
      const args_remaining = args.slice(2);
      
      if (!targetUser) {
        return message.reply("❌ Usage: `!chickenfight @user <your chicken name> vs <their chicken name>`\nExample: `!chickenfight @user Rocky vs Chicken 1`");
      }
      
      if (targetUser.id === userId) {
        return message.reply("❌ You can't fight your own chickens!");
      }
      
      if (targetUser.bot) {
        return message.reply("❌ You can't fight bots!");
      }
      
      // Parse chicken names from "chicken1 vs chicken2"
      const fullArgs = args_remaining.join(" ");
      const vsParts = fullArgs.split(" vs ");
      
      if (vsParts.length !== 2) {
        return message.reply("❌ Usage: `!chickenfight @user <your chicken name> vs <their chicken name>`\nExample: `!chickenfight @user Rocky vs Chicken 1`");
      }
      
      const userChickenName = vsParts[0].trim();
      const targetChickenName = vsParts[1].trim();
      
      if (!userChickenName || !targetChickenName) {
        return message.reply("❌ Please provide both chicken names!");
      }
      
      // Get both chickens
      const userChickenResult = getChickenForFight(userId, userChickenName);
      if (!userChickenResult.success) {
        return message.reply(`❌ Your chicken: ${userChickenResult.message}`);
      }
      
      const targetChickenResult = getChickenForFight(targetUser.id, targetChickenName);
      if (!targetChickenResult.success) {
        return message.reply(`❌ ${targetUser.username}'s chicken: ${targetChickenResult.message}`);
      }
      
      // Start the fight
      const fightResult = simulateFight(
        { userId: userId, chicken: userChickenResult.chicken },
        { userId: targetUser.id, chicken: targetChickenResult.chicken }
      );
      
      if (fightResult.result === 'draw') {
        // Handle draw (very rare)
        updateChickenAfterFight(userId, userChickenName, false);
        updateChickenAfterFight(targetUser.id, targetChickenName, false);
        
        const drawEmbed = new EmbedBuilder()
          .setTitle("🐔 Chicken Fight - Draw!")
          .setDescription(`${userChickenResult.chicken.name} vs ${targetChickenResult.chicken.name}`)
          .addFields(
            { name: "Result", value: "It's a draw! Both chickens collapsed from exhaustion.", inline: false },
            { name: "Fight Log", value: fightResult.fightLog.join('\n').slice(0, 1024), inline: false }
          )
          .setColor(0x808080);
        
        return message.reply({ embeds: [drawEmbed] });
      }
      
      // Handle win/loss
      const winner = fightResult.winner;
      const loser = fightResult.loser;
      const loserDied = true; // In chicken fights, loser always dies
      
      // Update chicken data
      updateChickenAfterFight(winner.userId, winner.fighter.name, true);
      updateChickenAfterFight(loser.userId, loser.fighter.name, false, loserDied);
      
      // Create fight result embed
      const winnerUser = winner.userId === userId ? message.author : targetUser;
      const loserUser = loser.userId === userId ? message.author : targetUser;
      
      const fightEmbed = new EmbedBuilder()
        .setTitle("🐔 Chicken Fight Results!")
        .setDescription(`**${winner.fighter.name}** vs **${loser.fighter.name}**`)
        .addFields(
          { 
            name: "🏆 Winner", 
            value: `**${winner.fighter.name}** (owned by ${winnerUser.username})`, 
            inline: true 
          },
          { 
            name: "💀 Loser", 
            value: `**${loser.fighter.name}** (owned by ${loserUser.username}) - DIED`, 
            inline: true 
          },
          { 
            name: "📜 Fight Log", 
            value: fightResult.fightLog.slice(-10).join('\n').slice(0, 1024), 
            inline: false 
          }
        )
        .setColor(winner.userId === userId ? 0x00FF00 : 0xFF0000)
        .setFooter({ text: "The loser's chicken has died and been removed from their collection." });
      
      return message.reply({ embeds: [fightEmbed] });
    }

    // If command doesn't match any chicken command, return false to continue processing
    return false;
  }
};
