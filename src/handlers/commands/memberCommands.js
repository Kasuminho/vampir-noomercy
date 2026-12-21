const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags } = require('discord.js');
const { submitCpUpdate, getMember, getMemberDkp, getCpRanking } = require('../../services/memberService');
const { calculateDkpReward } = require('../../services/dkpCalculator');
const { getConfig } = require('../../database/db');
const { channels } = require('../../config/channels');

async function handleMemberCommand(interaction) {
  const { commandName, options, user } = interaction;

  // 1. /atualizar-char
  if (commandName === 'atualizar-char') {
    const nick = options.getString('nick');
    const classe = options.getString('classe');
    const nivel = options.getInteger('nivel');
    const cp = options.getInteger('cp');
    const printAttachment = options.getAttachment('print');

    const sub = submitCpUpdate({
      userId: user.id,
      userTag: user.tag || user.username,
      nick,
      classe,
      nivel,
      cp,
      printUrl: printAttachment ? printAttachment.url : null
    });

    const auditChId = channels['auditoria-cp'];
    if (auditChId) {
      const ch = await interaction.client.channels.fetch(auditChId).catch(() => null);
      if (ch) {
        const embed = new EmbedBuilder()
          .setTitle('🛡️ NOVA ATUALIZAÇÃO SEMANAL DE PERSONAGEM')
          .setColor('#3498DB')
          .setDescription(`Jogador: <@${user.id}> \`(${user.tag || user.username})\``)
          .addFields(
            { name: '🎮 Nick', value: `\`${nick}\``, inline: true },
            { name: '🛡️ Classe', value: `\`${classe}\``, inline: true },
            { name: '⭐ Nível', value: `\`Nv. ${nivel}\``, inline: true },
            { name: '🔥 Combat Power (CP)', value: `**${cp.toLocaleString('pt-BR')} CP**`, inline: true }
          )
          .setImage(printAttachment ? printAttachment.url : null)
          .setFooter({ text: `ID: ${sub.submissionId}` })
          .setTimestamp();

        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId(`btn_aprovar_cp_${user.id}`)
            .setLabel('Aprovar CP')
            .setStyle(ButtonStyle.Success)
            .setEmoji('✅'),
          new ButtonBuilder()
            .setCustomId(`btn_rejeitar_cp_${user.id}`)
            .setLabel('Rejeitar CP')
            .setStyle(ButtonStyle.Danger)
            .setEmoji('❌')
        );

        await ch.send({ embeds: [embed], components: [row] });
      }
    }

    await interaction.reply({
      content: `✅ Seus dados foram enviados com sucesso!\n🎮 **${nick}** (${classe}) • Nv. **${nivel}** • **${cp.toLocaleString('pt-BR')} CP**\n*Aguarde a aprovação da Staff no canal de auditoria para começar a pontuar com seus novos valores.*`,
      flags: MessageFlags.Ephemeral
    });
    return true;
  }

  // 2. /meu-dkp
  if (commandName === 'meu-dkp') {
    const dkpInfo = getMemberDkp(user.id);
    const memberData = getMember(user.id) || {};

    const embed = new EmbedBuilder()
      .setTitle(`💰 EXTRATO DE DKP • ${memberData.nick || user.username}`)
      .setColor('#9B59B6')
      .setDescription(`Status atual da sua carteira no sistema **ClubeDasWinx**:`)
      .addFields(
        { name: '💎 DKP Total', value: `**${dkpInfo.totalDkp}** pts`, inline: true },
        { name: '🔒 DKP Bloqueado (Lances)', value: `**${dkpInfo.lockedDkp}** pts`, inline: true },
        { name: '🟢 DKP Livre p/ Gastar', value: `**${dkpInfo.availableDkp}** pts`, inline: true },
        { name: '🔥 Combat Power (CP)', value: memberData.cp ? `**${memberData.cp.toLocaleString('pt-BR')}**` : '*Pendente de envio*', inline: true },
        { name: '⭐ Nível', value: memberData.nivel ? `Nv. ${memberData.nivel}` : '*Pendente*', inline: true },
        { name: '🛡️ Classe', value: memberData.classe || '*Pendente*', inline: true },
        { name: '⚔️ Eventos Participados', value: `${dkpInfo.eventsAttended}`, inline: true },
        { name: '🕒 Último Evento', value: `${dkpInfo.lastEvent}`, inline: true }
      )
      .setFooter({ text: 'Virada mensal de 20% todo dia 1º.' })
      .setTimestamp();

    await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
    return true;
  }

  // 3. /simular-dkp
  if (commandName === 'simular-dkp') {
    const config = getConfig();
    const eventKey = options.getString('evento') || 'geena_15';
    const eventConfig = config.events[eventKey] || { name: 'Boss Geral', baseDkp: 30 };

    const memberData = getMember(user.id) || {};
    const simulatedCp = options.getInteger('cp_simulado');
    const simulatedLvl = options.getInteger('nivel_simulado');

    const cp = simulatedCp || memberData.cp || config.cpCalculation?.baseCp || 50000;
    const level = simulatedLvl || memberData.nivel || config.levelCalculation?.baseLevel || 55;

    const calc = calculateDkpReward({
      baseDkp: eventConfig.baseDkp,
      cp,
      level
    });

    const embed = new EmbedBuilder()
      .setTitle(`🧮 SIMULADOR DE DKP • ${eventConfig.name}`)
      .setColor('#2ECC71')
      .setDescription(`Simulação de recompensa para **${memberData.nick || user.username}**:`)
      .addFields(
        { name: '🔥 Combat Power', value: `${cp.toLocaleString('pt-BR')} CP ${simulatedCp ? '*(Simulado)*' : ''}`, inline: true },
        { name: '⭐ Nível', value: `Nv. ${level} ${simulatedLvl ? '*(Simulado)*' : ''}`, inline: true },
        { name: '🎯 DKP Base', value: `\`${calc.baseDkp} DKP\``, inline: true },
        { name: '📈 Mult. CP', value: `\`${calc.multCp}x\``, inline: true },
        { name: '📈 Mult. Nível', value: `\`${calc.multLvl}x\``, inline: true },
        { name: '✨ DKP TOTAL ESTIMADO', value: `**+${calc.finalDkp} DKP** (Mult Total: ${calc.combinedMultiplier}x)`, inline: false }
      )
      .setFooter({ text: 'ClubeDasWinx DKP System' });

    await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
    return true;
  }

  // 4. /rank
  if (commandName === 'rank') {
    const sub = options.getSubcommand();
    const medals = ['🥇', '🥈', '🥉'];

    if (sub === 'geral') {
      const limit = options.getInteger('limite') || 15;
      const ranking = getCpRanking({ limit });

      if (ranking.length === 0) {
        await interaction.reply({ content: 'Nenhum jogador cadastrado no ranking.', flags: MessageFlags.Ephemeral });
        return true;
      }

      const lines = ranking.map((m, idx) => {
        const pos = medals[idx] || `\`#${idx + 1}\``;
        const nick = m.nick || m.userTag;
        return `${pos} **${nick}** • *${m.classe || 'N/A'}* (Nv. ${m.nivel || '?'})`;
      });

      const embed = new EmbedBuilder()
        .setTitle('🏆 RANKING GERAL DA GUILDA • CLUBEDASWINX')
        .setColor('#F1C40F')
        .setDescription(lines.join('\n'))
        .setFooter({ text: `Top ${ranking.length} jogadores ordenados por poder • Valores de CP confidenciais` })
        .setTimestamp();

      await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
      return true;
    }

    if (sub === 'classe') {
      const selectedClass = options.getString('classe');
      const ranking = getCpRanking({ classe: selectedClass, limit: 15 });

      if (ranking.length === 0) {
        await interaction.reply({ content: `Nenhum membro da classe **${selectedClass}** cadastrado.`, flags: MessageFlags.Ephemeral });
        return true;
      }

      const lines = ranking.map((m, idx) => {
        const pos = medals[idx] || `\`#${idx + 1}\``;
        const nick = m.nick || m.userTag;
        return `${pos} **${nick}** (Nv. ${m.nivel || '?'})`;
      });

      const embed = new EmbedBuilder()
        .setTitle(`🎯 RANKING • CLASSE: ${selectedClass.toUpperCase()}`)
        .setColor('#9B59B6')
        .setDescription(lines.join('\n'))
        .setFooter({ text: 'Ordenado por poder de combate • Valores de CP confidenciais' })
        .setTimestamp();

      await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
      return true;
    }
  }

  return false;
}

module.exports = { handleMemberCommand };
