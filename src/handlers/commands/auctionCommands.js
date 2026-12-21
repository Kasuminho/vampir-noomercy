const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags } = require('discord.js');
const { startAuction, placeBid, finalizeAuction, updateAuctionDisplay, createAuctionPost, closeAuctionThread } = require('../../services/auctionService');
const { getLeiloes } = require('../../database/db');
const { channels } = require('../../config/channels');
const { isStaffMember } = require('../../utils/permissions');

async function handleListActiveAuctions(interaction, options) {
  const ocultarSemLance = options.getBoolean('ocultar_sem_lance') || false;
  const classeFiltro = options.getString('classe');

  const leiloes = getLeiloes();
  let lista = Object.values(leiloes.active || {});

  if (ocultarSemLance) {
    lista = lista.filter(a => a.currentBid > 0 && a.highestBidderId);
  }

  if (classeFiltro) {
    const normFiltro = classeFiltro.toLowerCase().trim();
    lista = lista.filter(a => {
      const itemClass = (a.targetClass || 'Livre').toLowerCase().trim();
      if (normFiltro === 'livre') return true;
      return itemClass === normFiltro || itemClass === 'livre';
    });
  }

  if (lista.length === 0) {
    const msg = ocultarSemLance
      ? '💤 Não há nenhum leilão ativo com lances no momento. Desmarque a opção `ocultar_sem_lance` para ver todos os itens disponíveis!'
      : '💤 Nenhum leilão de drop ativo no momento.';
    return interaction.reply({ content: msg, flags: MessageFlags.Ephemeral });
  }

  lista.sort((a, b) => (b.currentBid - a.currentBid) || (a.endsAtTimestamp - b.endsAtTimestamp));

  const totalAtivos = Object.keys(leiloes.active || {}).length;
  const totalComBid = Object.values(leiloes.active || {}).filter(a => a.currentBid > 0).length;

  const fields = lista.slice(0, 15).map(a => {
    const classTag = a.targetClass && a.targetClass !== 'Livre' ? ` \`[${a.targetClass}]\`` : '';
    const lanceText = a.highestBidderId
      ? `👑 **${a.currentBid} DKP** (<@${a.highestBidderId}>)`
      : `💤 *Sem lances (Mín: ${a.minBid} DKP)*`;
    const endsTimestamp = Math.floor(a.endsAtTimestamp / 1000);
    const linkText = a.channelId ? ` • [Abrir Tópico](https://discord.com/channels/${interaction.guildId}/${a.channelId})` : '';

    return {
      name: `🗡️ ${a.itemName}${classTag}`,
      value: `${lanceText}\n⏱️ Encerra <t:${endsTimestamp}:R>${linkText}`,
      inline: false
    };
  });

  const embed = new EmbedBuilder()
    .setTitle(`🔥 LEILÕES DE DROPS ATIVOS • CLUBEDASWINX`)
    .setColor('#E67E22')
    .setDescription(
      `📊 Exibindo **${lista.length}** item(ns)` +
      (ocultarSemLance ? ' *(Filtro ativado: **Apenas com Bid**)*' : ` *(Total ativos: **${totalAtivos}** | Com lances: **${totalComBid}**)*`) +
      (classeFiltro ? ` • Classe: **${classeFiltro}**` : '') +
      `\n\n💡 *Clique nos tópicos abaixo ou acesse <#${channels['leilao-drops']}> para dar seu lance!*`
    )
    .addFields(fields)
    .setFooter({ text: `ClubeDasWinx DKP • Vlad, o Drácula da Shopee` })
    .setTimestamp();

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setLabel('Ir para #leilao-drops')
      .setStyle(ButtonStyle.Link)
      .setURL(`https://discord.com/channels/${interaction.guildId}/${channels['leilao-drops']}`)
      .setEmoji('⚔️')
  );

  return interaction.reply({ embeds: [embed], components: [row], flags: MessageFlags.Ephemeral });
}

async function handleAuctionCommand(interaction) {
  const { commandName, options, user, guild } = interaction;

  // 8. /leilao (Staff)
  if (commandName === 'leilao') {
    const sub = options.getSubcommand();

    if (sub === 'ativos') {
      await handleListActiveAuctions(interaction, options);
      return true;
    }

    if (!isStaffMember(interaction.member)) {
      await interaction.reply({ content: '❌ Acesso restrito à Staff!', flags: MessageFlags.Ephemeral });
      return true;
    }

    if (sub === 'iniciar') {
      const itemName = options.getString('item');
      const targetClass = options.getString('classe') || 'Livre';
      const minBid = options.getInteger('lance_minimo');
      const duration = options.getInteger('duracao_minutos');
      const image = options.getAttachment('imagem');

      const auction = startAuction({
        itemName,
        targetClass,
        minBid,
        durationMinutes: duration,
        imageUrl: image ? image.url : null,
        startedBy: user.tag || user.username
      });

      const thread = await createAuctionPost({
        client: interaction.client,
        auction,
        files: image ? [image] : []
      }).catch(err => {
        console.error('Erro ao postar leilão no fórum:', err);
        return null;
      });

      const classMsg = targetClass === 'Livre' ? 'Livre para todas as classes' : `Exclusivo para a classe **${targetClass}**`;
      const targetChannelId = thread?.id || channels['leilao-drops'];
      await interaction.reply({
        content: `✅ Leilão do item **${itemName}** (${classMsg}) iniciado com sucesso no fórum <#${targetChannelId}>! (ID: \`${auction.id}\`)`,
        flags: MessageFlags.Ephemeral
      });
      return true;
    }

    if (sub === 'encerrar') {
      const itemId = options.getString('item_id');
      const finished = finalizeAuction(itemId);

      if (!finished) {
        await interaction.reply({ content: `❌ Leilão com ID \`${itemId}\` não encontrado ou já encerrado!`, flags: MessageFlags.Ephemeral });
        return true;
      }

      await closeAuctionThread(interaction.client, finished).catch(err => console.error('Erro ao fechar thread:', err));

      const winnerText = finished.highestBidderId
        ? `🏆 Vencedor: <@${finished.highestBidderId}> com o lance de **${finished.currentBid} DKP**!`
        : `⚠️ Nenhum lance foi realizado no item.`;

      await interaction.reply({
        content: `✅ Leilão de **${finished.itemName}** encerrado e tópico fechado!\n${winnerText}`,
        flags: MessageFlags.Ephemeral
      });
      return true;
    }

    if (sub === 'painel-web') {
      const port = process.env.PORT || process.env.OVERLAY_PORT || '3001';
      await interaction.reply({
        content:
          `🌐 **PAINEL WEB • CADASTRO DE LEILÕES EM LOTE**\n\n` +
          `Acesse o painel web no seu navegador para lançar múltiplos itens simultaneamente com **CTRL+V no print**:\n\n` +
          `👉 **http://localhost:${port}**\n\n` +
          `💡 **Como usar:**\n` +
          `1. Abra o link no navegador do PC onde você joga.\n` +
          `2. Tire o print do drop no jogo com \`Win + Shift + S\` ou PrintScreen.\n` +
          `3. Dê **CTRL+V** direto na página: o print é anexado automaticamente em um novo card!\n` +
          `4. Defina o nome do item e a classe permitida (ou Livre).\n` +
          `5. Clique em **"🚀 Lançar Todos os Leilões"** para enviar tudo para <#${channels['leilao-drops']}> de uma vez!`,
        flags: MessageFlags.Ephemeral
      });
      return true;
    }
  }

  // 8.1 /leiloes (Acesso Geral para Membros)
  if (commandName === 'leiloes') {
    await handleListActiveAuctions(interaction, options);
    return true;
  }

  // 9. /bid
  if (commandName === 'bid') {
    const itemId = options.getString('item_id');
    const valor = options.getInteger('valor');

    const result = placeBid({
      itemId,
      userId: user.id,
      userTag: user.tag || user.username,
      amount: valor
    });

    if (!result.success) {
      await interaction.reply({ content: `❌ ${result.error}`, flags: MessageFlags.Ephemeral });
      return true;
    }

    await updateAuctionDisplay(interaction.client, result.auction);

    if (result.previousBidder && result.previousBidder !== user.id && guild) {
      guild.members.fetch(result.previousBidder)
        .then(m => m.send(`⚠️ Seu lance no item **${result.auction.itemName}** foi coberto! Seus pontos travados foram liberados de volta na sua carteira. / You were outbid! Locked DKP returned.`).catch(() => {}))
        .catch(() => {});
    }

    await interaction.reply({
      content: `🎉 **Lance de ${valor} DKP aceito no item ${result.auction.itemName}!**\n\n` +
               `👑 **Você agora é o maior lance!**\n` +
               `💰 **Seu Saldo Livre Atual:** \`${result.newAvailableDkp} DKP\` *(Travado no Leilão: \`${result.newLockedDkp} DKP\` | Total: \`${result.newTotalDkp} DKP\`)*` +
               `${result.extended ? '\n\n⏳ *(Anti-sniping: tempo prorrogado em +2 minutos!)*' : ''}`,
      flags: MessageFlags.Ephemeral
    });
    return true;
  }

  return false;
}

module.exports = { handleAuctionCommand };
