const { EmbedBuilder } = require('discord.js');

module.exports = {
	name: 'ping',
	description: 'Shows bot and API latency',
	execute(message, args, client) {
		// Only respond to !ping command
		const command = args[0].toLowerCase();
		if (command !== '!ping') {
			return false;
		}

		const botLatency = Date.now() - message.createdTimestamp;
		const apiLatency = Math.round(client.ws.ping);

		const embed = new EmbedBuilder()
			.setTitle('🏓 Pong!')
			.addFields(
				{ name: 'Bot Latency', value: `${botLatency}ms`, inline: true },
				{ name: 'API Latency', value: `${apiLatency}ms`, inline: true }
			)
			.setColor(0x00FF00);

		message.reply({ embeds: [embed] });
		return true;
	}
}
