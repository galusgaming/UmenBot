const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const { getOrCreateWallet, addCoins, removeInventoryItem, getEconomySettings } = require('../../Function/walletUtils');

const SELLBACK_RATE = 0.5; // gracz odzyskuje 50% ceny zakupu

module.exports = {
  data: new SlashCommandBuilder()
    .setName('sell')
    .setDescription('Sprzedaj przedmiot ze swojego ekwipunku')
    .addStringOption(opt => opt.setName('item').setDescription('Nazwa przedmiotu').setRequired(true)),
  async execute(interaction, client) {
    if (!interaction.inGuild())
      return interaction.reply({ content: 'Ta komenda działa tylko na serwerze.', ephemeral: true });

    const guildID = interaction.guild.id;
    const userID = interaction.user.id;
    const itemName = interaction.options.getString('item', true).trim();

    const [wallet, settings] = await Promise.all([
      getOrCreateWallet(guildID, userID),
      getEconomySettings(guildID),
    ]);

    const inventory = wallet.inventory || [];
    const idx = inventory.findIndex((entry) => String(entry.name).toLowerCase() === itemName.toLowerCase());

    if (idx === -1) {
      return interaction.reply({ content: `Nie posiadasz przedmiotu **${itemName}** w ekwipunku.`, ephemeral: true });
    }

    const owned = inventory[idx];
    const refund = Math.floor((owned.price || 0) * SELLBACK_RATE);

    const updatedInventory = await removeInventoryItem(guildID, userID, owned._id);
    if (!updatedInventory) {
      return interaction.reply({
        content: `Nie udało się sprzedać **${owned.name}**, ponieważ ekwipunek właśnie się zmienił. Spróbuj ponownie.`,
        ephemeral: true,
      });
    }

    if (owned.roleID) {
      try {
        const member = await interaction.guild.members.fetch(userID);
        await member.roles.remove(owned.roleID);
      } catch (error) {
        console.warn(`Could not remove role ${owned.roleID} after selling ${owned.name}`, error);
      }
    }

    const updated = await addCoins(guildID, userID, refund);

    const embed = new EmbedBuilder()
      .setColor(0xfee75c)
      .setTitle('💰 Przedmiot sprzedany')
      .setDescription(`Sprzedałeś **${owned.name}** i otrzymałeś **${refund}** ${settings.currencySymbol}.`)
      .setFooter({ text: `Nowy stan portfela: ${updated.balance} ${settings.currencyName}` })
      .setTimestamp();

    return interaction.reply({ embeds: [embed] });
  },
};
