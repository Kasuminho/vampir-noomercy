const { EmbedBuilder, MessageFlags } = require('discord.js');
const { resolveMembersBatch, removeMemberAndStripRoles } = require('../../services/memberService');
const { executeMonthlyDecay } = require('../../services/monthlyDecayService');
const { publishAllPanels } = require('../../services/panelPublisher');
const { getConfig, saveConfig } = require('../../database/db');
const { channels } = require('../../config/channels');
const { isStaffMember } = require('../../utils/permissions');
const {
  getStaffOverviewData,
  buildStaffOverviewEmbed,
  buildOverdueEmbed,
  buildZeroPresenceEmbed,
  buildRosterPageEmbed,
  buildMemberDetailEmbed,
  buildStaffPanelComponents
} = require('../../services/staffMemberService');

async function handleStaffCommand(interaction) {
  const { commandName, options, user, guild } = interaction;

  // 10. /configurar-regua (Staff)
  if (commandName === 'configurar-regua') {
    if (!isStaffMember(interaction.member)) {
      await interaction.reply({ content: '❌ Acesso restrito à Staff!', flags: MessageFlags.Ephemeral });
      return true;
    }

    const cpMinimo = options.getInteger('cp_minimo');
    const nivelMinimo = options.getInteger('nivel_minimo');
    const baseCp = options.getInteger('base_cp');
    const passoCp = options.getInteger('passo_cp');
    let bonusPasso = options.getNumber('bonus_por_passo');
    let tetoCp = options.getNumber('teto_cp');
    const baseNivel = options.getInteger('base_nivel');
    let bonusNivel = options.getNumber('bonus_por_nivel');
    let tetoNivel = options.getNumber('teto_nivel');

    if (bonusPasso > 50) bonusPasso = bonusPasso / 10;
    if (tetoCp > 10) tetoCp = tetoCp / 10;
    if (bonusNivel > 10) bonusNivel = bonusNivel / 10;
    if (tetoNivel > 10) tetoNivel = tetoNivel / 10;

    const config = getConfig();

    config.cpCalculation.minCp = cpMinimo;
    config.cpCalculation.baseCp = baseCp;
    config.cpCalculation.cpStep = passoCp;
    config.cpCalculation.stepBonusPercent = bonusPasso;
    config.cpCalculation.maxMultiplier = tetoCp;

    config.levelCalculation.minLevel = nivelMinimo;
    config.levelCalculation.baseLevel = baseNivel;
    config.levelCalculation.stepBonusPercent = bonusNivel;
    config.levelCalculation.maxMultiplier = tetoNivel;

    const now = Date.now();
    const deadlineTimestamp = now + (7 * 24 * 60 * 60 * 1000);
    const deadlineIso = new Date(deadlineTimestamp).toISOString();

    if (!config.cutoffs) config.cutoffs = [];
    config.cutoffs.unshift({
      id: `cut_${now}`,
      minCp: cpMinimo,
      minLevel: nivelMinimo,
      createdAt: new Date(now).toISOString(),
      deadline: deadlineIso,
      deadlineTimestamp,
      setBy: user.tag || user.username
    });
    saveConfig(config);

    const announcementChannelId = config.announcementChannelId || '1563200504278950060';
    let announcementSent = false;
    try {
      const annChannel = await interaction.client.channels.fetch(announcementChannelId).catch(() => null);
      if (annChannel) {
        const announceEmbed = new EmbedBuilder()
          .setTitle('📢 COMUNICADO OFICIAL • ATUALIZAÇÃO DA RÉGUA DE DKP')
          .setColor('#E74C3C')
          .setDescription(
            `A liderança da **ClubeDasWinx** estabeleceu a nova régua de corte e metas de poder para pontuação de DKP!\n\n` +
            `🎯 **REQUISITOS MÍNIMOS ESTABELECIDOS:**\n` +
            `• **Combat Power (CP) Mínimo**: **${cpMinimo.toLocaleString('pt-BR')} CP**\n` +
            `• **Nível Mínimo**: **Nv. ${nivelMinimo}**\n\n` +
            `⏳ **PRAZO DE TOLERÂNCIA (7 DIAS):**\n` +
            `• Limite para atingir a meta: <t:${Math.floor(deadlineTimestamp / 1000)}:F> (<t:${Math.floor(deadlineTimestamp / 1000)}:R>)\n\n` +
            `⚠️ **REGRA DE CORTE (SEM ANISTIA):**\n` +
            `• Durante esses 7 dias, quem estiver abaixo continua marcando DKP normalmente em período probatório.\n` +
            `• **Após o encerramento do prazo, quem não atingir o corte deixará de pontuar DKP nos bosses e eventos (0 DKP) até bater o requisito!**\n\n` +
            `📊 **NOVA CALIBRAGEM DA GUILDA:**\n` +
            `• **Média Base**: **${baseCp.toLocaleString('pt-BR')} CP** *(Mult. 1.0x)* • **Nv. ${baseNivel}**\n` +
            `• **Bônus de CP**: **+${bonusPasso}%** a cada degrau de **${passoCp.toLocaleString('pt-BR')} CP** (Teto: **${tetoCp}x**)\n` +
            `• **Bônus de Nível**: **+${bonusNivel}%** por nível acima da base (Teto: **${tetoNivel}x**)`
          )
          .setFooter({ text: `Atualizado por ${user.tag || user.username} • ClubeDasWinx DKP` })
          .setTimestamp();

        await annChannel.send({ embeds: [announceEmbed] });
        announcementSent = true;
      }
    } catch (err) {
      console.error('Erro ao postar anúncio oficial de régua:', err);
    }

    await interaction.reply({
      content: `✅ **Régua da guild configurada com sucesso!**\n\n` +
        `• Requisitos Mínimos: **${cpMinimo.toLocaleString('pt-BR')} CP** | **Nv. ${nivelMinimo}**\n` +
        `• Prazo de 7 dias: <t:${Math.floor(deadlineTimestamp / 1000)}:R>\n` +
        `• Base: **${baseCp.toLocaleString('pt-BR')} CP** | **Nv. ${baseNivel}**\n` +
        `• Anúncio Oficial: ${announcementSent ? `Postado com sucesso em <#${announcementChannelId}>!` : `⚠️ Não foi possível postar no canal <#${announcementChannelId}>.`}`,
      flags: MessageFlags.Ephemeral
    });
    return true;
  }

  // 11. /ver-regua
  if (commandName === 'ver-regua') {
    const config = getConfig();
    const cpCfg = config.cpCalculation;
    const lvlCfg = config.levelCalculation;
    const cutoffs = config.cutoffs || [];
    const now = Date.now();

    const cutoffLines = cutoffs.slice(0, 5).map(c => {
      const isExpired = now >= c.deadlineTimestamp;
      const statusIcon = isExpired ? '🔴 **EXPIRADO (CORTE ATIVO)**' : '🟢 **TOLERÂNCIA ATIVA**';
      return `• Meta: **${c.minCp.toLocaleString('pt-BR')} CP** | **Nv. ${c.minLevel}**\n  Status: ${statusIcon} — Prazo: <t:${Math.floor(c.deadlineTimestamp / 1000)}:R>`;
    });

    const embed = new EmbedBuilder()
      .setTitle('📐 RÉGUA ATIVA & HISTÓRICO DE CORTES • CLUBEDASWINX')
      .setColor('#9B59B6')
      .addFields(
        {
          name: '🎯 Prazos de Cortes Mínimos (7 Dias)',
          value: cutoffLines.length > 0 ? cutoffLines.join('\n\n') : '*Nenhum corte registrado.*',
          inline: false
        },
        {
          name: '🔥 Calibragem de CP',
          value: `• Base (1.0x): **${cpCfg.baseCp.toLocaleString('pt-BR')} CP**\n• Degrau: **${cpCfg.cpStep.toLocaleString('pt-BR')} CP** (+${cpCfg.stepBonusPercent}%)\n• Limites: **${cpCfg.minMultiplier}x** a **${cpCfg.maxMultiplier}x**`,
          inline: true
        },
        {
          name: '⭐ Calibragem de Nível',
          value: `• Base (1.0x): **Nv. ${lvlCfg.baseLevel}**\n• Bônus: **+${lvlCfg.stepBonusPercent}%** por nível\n• Limites: **${lvlCfg.minMultiplier}x** a **${lvlCfg.maxMultiplier}x**`,
          inline: true
        }
      )
      .setFooter({ text: 'ClubeDasWinx DKP Governance' });

    await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
    return true;
  }

  // 12. /reset-mensal-executar (Staff)
  if (commandName === 'reset-mensal-executar') {
    if (!isStaffMember(interaction.member)) {
      await interaction.reply({ content: '❌ Acesso restrito à Staff!', flags: MessageFlags.Ephemeral });
      return true;
    }
    const logsId = channels['logs-dkp'];
    const res = executeMonthlyDecay(interaction.client, logsId, `Staff Manual: ${user.tag || user.username}`);

    await interaction.reply({
      content: `✅ Virada mensal executada com sucesso! **${res.totalDecayedMembers}** jogadores processados. **${res.totalDkpBurned.toLocaleString('pt-BR')} DKP** queimados e **${res.totalDkpRetained.toLocaleString('pt-BR')} DKP** retidos (20%).`,
      ephemeral: false
    });
    return true;
  }

  // 13. /setup-paineis (Staff)
  if (commandName === 'setup-paineis') {
    if (!isStaffMember(interaction.member)) {
      await interaction.reply({ content: '❌ Acesso restrito à Staff!', flags: MessageFlags.Ephemeral });
      return true;
    }
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    try {
      const { published, failed } = await publishAllPanels(interaction.client);
      const summary = `✅ **${published.length} painéis fixos** postados com sucesso!`;
      const warn = failed.length > 0 ? `\n⚠️ Falhas: ${failed.map(f => `${f.channelKey} (${f.reason})`).join(', ')}` : '';
      await interaction.editReply({ content: summary + warn });
    } catch (e) {
      console.error(e);
      await interaction.editReply({ content: `❌ Erro ao postar painéis: ${e.message}` });
    }
    return true;
  }

  // 14. /painel-membros (Staff)
  if (commandName === 'painel-membros') {
    if (!isStaffMember(interaction.member)) {
      await interaction.reply({ content: '❌ Acesso restrito à Staff!', flags: MessageFlags.Ephemeral });
      return true;
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const sub = options.getSubcommand();

    if (sub === 'visao-geral') {
      const data = await getStaffOverviewData(guild);
      await interaction.editReply({ embeds: [buildStaffOverviewEmbed(data)], components: buildStaffPanelComponents('overview') });
      return true;
    }

    if (sub === 'atrasados') {
      const data = await getStaffOverviewData(guild);
      await interaction.editReply({ embeds: [buildOverdueEmbed(data)], components: buildStaffPanelComponents('overdue') });
      return true;
    }

    if (sub === 'sem-presenca') {
      const data = await getStaffOverviewData(guild);
      await interaction.editReply({ embeds: [buildZeroPresenceEmbed(data)], components: buildStaffPanelComponents('zero_pres') });
      return true;
    }

    if (sub === 'roster') {
      const pageNum = options.getInteger('pagina') || 1;
      const data = await getStaffOverviewData(guild);
      const { embed, currentPage, totalPages } = buildRosterPageEmbed(data, pageNum - 1);
      await interaction.editReply({ embeds: [embed], components: buildStaffPanelComponents('roster', currentPage, totalPages) });
      return true;
    }

    if (sub === 'consultar') {
      const identifier = options.getString('membro');
      const result = buildMemberDetailEmbed(identifier, guild);
      if (result.error) {
        await interaction.editReply({ content: result.error });
        return true;
      }
      await interaction.editReply({ embeds: [result.embed] });
      return true;
    }

    if (sub === 'remover') {
      const inputJogadores = options.getString('jogadores');
      const { resolved, unresolved } = resolveMembersBatch(inputJogadores);

      const stillUnresolved = [];
      if (unresolved.length > 0 && guild) {
        await guild.members.fetch().catch(() => {});
        for (const token of unresolved) {
          const clean = token.replace(/^@/, '').trim().toLowerCase();
          const discordMatch = guild.members.cache.find(m =>
            m.user.username.toLowerCase() === clean ||
            m.displayName.toLowerCase() === clean
          );
          if (discordMatch && !resolved.some(r => r.id === discordMatch.id)) {
            resolved.push({
              id: discordMatch.id,
              tag: discordMatch.user.tag || discordMatch.displayName,
              nick: discordMatch.displayName
            });
          } else {
            stillUnresolved.push(token);
          }
        }
      } else {
        stillUnresolved.push(...unresolved);
      }

      if (resolved.length === 0) {
        await interaction.editReply({
          content: `❌ Nenhum jogador válido foi encontrado.\n${stillUnresolved.length > 0 ? `Não encontrados: \`${stillUnresolved.join(', ')}\`` : ''}`
        });
        return true;
      }

      const results = [];
      for (const target of resolved) {
        const res = await removeMemberAndStripRoles({ userId: target.id, guild });
        results.push({ ...res, fallbackLabel: target.nick || target.tag || target.id });
      }

      const lines = results.map(r => {
        const label = r.nick ? `**${r.nick}** (<@${r.userId}>)` : `<@${r.userId}>`;
        const dbStatus = (r.hadMemberRecord || r.hadDkpRecord) ? '🗑️ Removido do cadastro/DKP' : 'ℹ️ Não estava no cadastro';
        let roleStatus = '⚠️ Não está no servidor';
        if (r.foundInGuild) {
          if (r.removedRoles.length > 0) {
            roleStatus = `🧹 Cargos removidos (${r.removedRoles.length}): \`${r.removedRoles.join(', ')}\``;
          } else {
            roleStatus = '🧹 Sem cargos removíveis';
          }
          if (r.failedOrHigherRoles.length > 0) {
            roleStatus += ` *(Mantidos/acima do bot: \`${r.failedOrHigherRoles.join(', ')}\`)*`;
          }
        }
        return `• ${label}\n  └ ${dbStatus} • ${roleStatus}`;
      });

      const embed = new EmbedBuilder()
        .setTitle(`🧹 REMOÇÃO DE MEMBROS CONCLUÍDA (${results.length})`)
        .setColor('#E74C3C')
        .setDescription(lines.join('\n\n').slice(0, 4000))
        .setFooter({ text: `Executado por ${user.tag || user.username}` })
        .setTimestamp();

      if (stillUnresolved.length > 0) {
        embed.addFields({
          name: '⚠️ Não Encontrados',
          value: `\`${stillUnresolved.join(', ')}\``,
          inline: false
        });
      }

      const logsChId = channels['logs-dkp'];
      if (logsChId) {
        const logCh = await interaction.client.channels.fetch(logsChId).catch(() => null);
        if (logCh) {
          await logCh.send({ embeds: [embed] }).catch(() => {});
        }
      }

      await interaction.editReply({ embeds: [embed] });
      return true;
    }
  }

  return false;
}

module.exports = { handleStaffCommand };
