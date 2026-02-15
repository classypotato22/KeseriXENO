/**
 * Testing Utilities
 * 
 * Commands and helpers for testing the bot across servers.
 * Only available to admins.
 */

const { EmbedBuilder } = require('discord.js');

module.exports = {
    name: 'testing',
    description: 'Testing utilities for bot verification',
    category: 'admin',

    async execute(message, args, client, { userData, saveData, gameManager }) {
        const command = args[0]?.toLowerCase();
        const userId = message.author.id;

        // Guard: requires guild context
        if (!message.guild || !message.member) return false;

        // Check if user is admin
        const isAdmin = message.guild.ownerId === userId || message.member.permissions?.has('Administrator');

        if (!isAdmin) return false;

        // 📊 Bot Status Command
        if (command === "!botstatus" || command === "!status") {
            const uptime = process.uptime();
            const hours = Math.floor(uptime / 3600);
            const minutes = Math.floor((uptime % 3600) / 60);
            const seconds = Math.floor(uptime % 60);

            const serverCount = client.guilds.cache.size;
            const userCount = client.users.cache.size;
            const channelCount = client.channels.cache.size;

            // Game manager stats
            const activeGames = gameManager ? gameManager.getActiveCount() : 0;

            // Memory usage
            const memUsage = process.memoryUsage();
            const memMB = Math.round(memUsage.heapUsed / 1024 / 1024);

            const embed = new EmbedBuilder()
                .setTitle('🤖 Bot Status')
                .addFields(
                    { name: '⏱️ Uptime', value: `${hours}h ${minutes}m ${seconds}s`, inline: true },
                    { name: '🖥️ Servers', value: `${serverCount}`, inline: true },
                    { name: '👥 Users', value: `${userCount}`, inline: true },
                    { name: '📺 Channels', value: `${channelCount}`, inline: true },
                    { name: '🎮 Active Games', value: `${activeGames}`, inline: true },
                    { name: '💾 Memory', value: `${memMB} MB`, inline: true }
                )
                .setColor('#00FF00')
                .setTimestamp();

            return message.reply({ embeds: [embed] });
        }

        // 🧪 Test Game Lock
        if (command === "!testlock") {
            if (!gameManager) {
                return message.reply("❌ Game manager not available.");
            }

            const canStart = gameManager.canStartGame(userId);
            const activeGame = gameManager.getActiveGame(userId);

            let status = canStart
                ? "✅ You can start a new game!"
                : `❌ Blocked by active game: ${activeGame?.game || 'unknown'}`;

            return message.reply(`**Game Lock Test:**\n${status}`);
        }

        // 🧹 Force Clear User Game
        if (command === "!forceclear") {
            if (!gameManager) {
                return message.reply("❌ Game manager not available.");
            }

            const targetUser = message.mentions.users.first();
            const targetId = targetUser?.id || userId;

            const wasActive = gameManager.getActiveGame(targetId);
            gameManager.endGame(targetId, false);

            if (wasActive) {
                return message.reply(`🧹 Cleared active game (${wasActive.game}) for <@${targetId}>`);
            } else {
                return message.reply(`✅ <@${targetId}> had no active game.`);
            }
        }

        // 📋 List All Active Games
        if (command === "!activegames" || command === "!listgames") {
            if (!gameManager) {
                return message.reply("❌ Game manager not available.");
            }

            const games = gameManager.getAllActiveGames();

            if (games.length === 0) {
                return message.reply("✅ No active games across the bot.");
            }

            let list = games.map(g =>
                `• <@${g.userId}>: **${g.game}** (${Math.floor((Date.now() - g.startedAt) / 1000)}s ago)`
            ).join('\n');

            const embed = new EmbedBuilder()
                .setTitle('🎮 Active Games')
                .setDescription(list)
                .setColor('#FFD700')
                .setFooter({ text: `Total: ${games.length} games` });

            return message.reply({ embeds: [embed] });
        }

        // 🧪 Run Verification Tests
        if (command === "!runtest" || command === "!verify") {
            const tests = [];

            // Test 1: Game manager exists
            tests.push({
                name: 'Game Manager',
                pass: !!gameManager,
                detail: gameManager ? 'Loaded' : 'Missing'
            });

            // Test 2: User data exists
            tests.push({
                name: 'User Data',
                pass: !!userData,
                detail: userData ? `${Object.keys(userData).length} users` : 'Missing'
            });

            // Test 3: Save function exists
            tests.push({
                name: 'Save Function',
                pass: typeof saveData === 'function',
                detail: typeof saveData === 'function' ? 'OK' : 'Missing'
            });

            // Test 4: Server settings
            const settings = userData?.serverSettings?.[message.guild.id];
            tests.push({
                name: 'Server Settings',
                pass: true,
                detail: settings ? 'Configured' : 'Default'
            });

            // Test 5: Games paused check
            const paused = settings?.gamesPaused || false;
            tests.push({
                name: 'Games Status',
                pass: true,
                detail: paused ? '⏸️ Paused' : '▶️ Active'
            });

            const passed = tests.filter(t => t.pass).length;
            const total = tests.length;

            const results = tests.map(t =>
                `${t.pass ? '✅' : '❌'} **${t.name}:** ${t.detail}`
            ).join('\n');

            const embed = new EmbedBuilder()
                .setTitle('🧪 Verification Tests')
                .setDescription(results)
                .setColor(passed === total ? '#00FF00' : '#FF6600')
                .setFooter({ text: `${passed}/${total} tests passed` });

            return message.reply({ embeds: [embed] });
        }

        return false;
    }
};
