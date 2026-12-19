const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, MessageFlags } = require('discord.js');
const { getMember, resolveMembersBatch } = require('../../services/memberService');
const { recordEventAttendance, submitPresenceDispute, registerAbsence, buildPresenceResultEmbeds } = require('../../services/presenceService');
const { logAttendance } = require('../../services/loggerService');
const { getConfig } = require('../../database/db');
const { channels } = require('../../config/channels');
const { isStaffMember } = require('../../utils/permissions');

async function handlePresenceCommand(interaction) {
  const { commandName, options, user, guild } = interaction;

  // 5. /justificar-ausencia
  if (commandName === 'justificar-ausencia') {
    const eventoOuData = options.getString('evento_ou_data');
    const motivo = options.getString('motivo');

    const memberData = getMember(user.id) || {};
    const nickText = memberData.nick ? `\`${memberData.nick}\` (${memberData.classe || 'Sem classe'})` : `\`${user.tag || user.username}\``;

    const rec = registerAbsence({
      userId: user.id,
      userTag: user.tag || user.username,
      eventOrDate: eventoOuData,
      reason: motivo
    });

    const auditChId = channels['auditoria-presencas'];
    if (auditChId) {
      const ch = await interaction.client.channels.fetch(auditChId).catch(() => null);
      if (ch) {
        const staffEmbed = new EmbedBuilder()
          .setTitle('📝 NOVA JUSTIFICATIVA DE AUSÊNCIA / ABSENCE NOTICE')
          .setColor('#E67E22')
          .setDescription(`O membro <@${user.id}> registrou uma ausência via comando:`)
          .addFields(
            { name: '👤 Jogador', value: `<@${user.id}> • ${nickText}`, inline: false },
            { name: '📅 Período / Data', value: `\`${eventoOuData}\``, inline: true },
            { name: '📋 Motivo', value: motivo, inline: false }
          )
          .setFooter({ text: `ID: ${rec.id} • Assiduidade protegida` })
          .setTimestamp();
        await ch.send({ embeds: [staffEmbed] });
      }
    }

    const logsChannelId = channels['logs-dkp'];
    if (logsChannelId && logsChannelId !== auditChId) {
      const ch = await interaction.client.channels.fetch(logsChannelId).catch(() => null);
      if (ch) {
        const embed = new EmbedBuilder()
          .setTitle('📝 LOG • AUSÊNCIA JUSTIFICADA')
          .setColor('#E67E22')
          .addFields(
            { name: 'Membro', value: `<@${user.id}> • ${nickText}`, inline: true },
            { name: 'Data / Período', value: eventoOuData, inline: true },
            { name: 'Motivo', value: motivo, inline: false }
          )
          .setTimestamp();
        await ch.send({ embeds: [embed] }).catch(() => {});
      }
    }

    await interaction.reply({
      content: `✅ **Ausência registrada com sucesso para:** \`${eventoOuData}\`!\n*A liderança da guild foi notificada para proteger sua assiduidade e vaga.*`,
      flags: MessageFlags.Ephemeral
    });
    return true;
  }

  // 6. /contestar-presenca
  if (commandName === 'contestar-presenca') {
    const eventKey = options.getString('evento');
    const print = options.getAttachment('print');
    const obs = options.getString('observacao') || 'Sem observações';
    const config = getConfig();
    const eventConfig = config.events[eventKey] || { name: eventKey, baseDkp: 30 };

    const dispute = submitPresenceDispute({
      userId: user.id,
      userTag: user.tag || user.username,
      eventKey,
      eventName: eventConfig.name,
      printUrl: print ? print.url : null,
      note: obs
    });

    const auditPresId = channels['auditoria-presencas'];
    if (auditPresId) {
      const ch = await interaction.client.channels.fetch(auditPresId).catch(() => null);
      if (ch) {
        const embed = new EmbedBuilder()
          .setTitle('🔍 REVISÃO DE PRESENÇA SOLICITADA')
          .setColor('#E74C3C')
          .addFields(
            { name: 'Jogador', value: `<@${user.id}> \`(${user.tag || user.username})\``, inline: true },
            { name: 'Boss / Evento', value: `\`${dispute.eventName}\` *(Base: ${dispute.baseDkp} DKP)*`, inline: true },
            { name: 'Obs / Piloto', value: obs, inline: false }
          )
          .setImage(print ? print.url : null)
          .setFooter({ text: `ID: ${dispute.disputeId}` })
          .setTimestamp();

        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId(`btn_aprovar_disp_${dispute.disputeId}`)
            .setLabel('Validar Presença')
            .setStyle(ButtonStyle.Success)
            .setEmoji('✅'),
          new ButtonBuilder()
            .setCustomId(`btn_rejeitar_disp_${dispute.disputeId}`)
            .setLabel('Rejeitar')
            .setStyle(ButtonStyle.Danger)
            .setEmoji('❌')
        );

        await ch.send({ embeds: [embed], components: [row] });
      }
    }

    await interaction.reply({
      content: `✅ Sua contestação para o evento **${dispute.eventName}** (${dispute.baseDkp} DKP Base) foi enviada para validação da Staff no canal de auditoria!`,
      flags: MessageFlags.Ephemeral
    });
    return true;
  }

  // 7. /presenca (Staff)
  if (commandName === 'presenca') {
    if (!isStaffMember(interaction.member)) {
      await interaction.reply({ content: '❌ Acesso restrito à Staff!', flags: MessageFlags.Ephemeral });
      return true;
    }

    const sub = options.getSubcommand();
    const eventKey = options.getString('evento');
    const dkpManual = options.getInteger('dkp_base_manual');

    if (sub === 'marcar-lote') {
      const inputJogadores = options.getString('jogadores');
      const lastHitInput = options.getString('last_hit');
      const { resolved, unresolved } = resolveMembersBatch(inputJogadores);

      if (resolved.length === 0) {
        await interaction.reply({
          content: `❌ Nenhum jogador válido foi identificado na lista fornecida.\n${unresolved.length > 0 ? `Itens não encontrados: \`${unresolved.join(', ')}\`` : ''}`,
          flags: MessageFlags.Ephemeral
        });
        return true;
      }

      const rec = recordEventAttendance({
        eventKey,
        customBaseDkp: dkpManual,
        membersList: resolved,
        registeredBy: user.tag || user.username,
        lastHitInput
      });

      await logAttendance({
        client: interaction.client,
        eventName: rec.eventName,
        baseDkp: rec.baseDkp,
        registeredBy: `<@${user.id}>`,
        awardedList: rec.members,
        lastHit: rec.lastHits || rec.lastHit
      });

      const embeds = buildPresenceResultEmbeds({ rec, userId: user.id, unresolved });
      await interaction.reply({ embeds: [embeds[0]] });
      for (let i = 1; i < embeds.length; i++) {
        await interaction.followUp({ embeds: [embeds[i]] });
      }
      return true;
    }

    if (sub === 'marcar-voz') {
      let voiceChannel = options.getChannel('canal_voz');
      const lastHitInput = options.getString('last_hit');
      if (!voiceChannel) {
        const defaultVoiceId = channels['🔊-boss-auditorio'];
        if (defaultVoiceId) {
          voiceChannel = await guild.channels.fetch(defaultVoiceId).catch(() => null);
        }
      }

      if (!voiceChannel || voiceChannel.type !== ChannelType.GuildVoice) {
        await interaction.reply({
          content: '❌ Canal de voz não encontrado ou inválido. Selecione um canal de voz onde os jogadores estão!',
          flags: MessageFlags.Ephemeral
        });
        return true;
      }

      const connected = voiceChannel.members.filter(m => !m.user.bot);
      if (connected.size === 0) {
        await interaction.reply({
          content: `❌ Não há nenhum jogador conectado em <#${voiceChannel.id}> no momento!`,
          flags: MessageFlags.Ephemeral
        });
        return true;
      }

      const membersList = connected.map(m => ({ id: m.user.id, tag: m.user.tag || m.displayName }));
      const rec = recordEventAttendance({
        eventKey,
        customBaseDkp: dkpManual,
        membersList,
        registeredBy: user.tag || user.username,
        lastHitInput
      });

      await logAttendance({
        client: interaction.client,
        eventName: rec.eventName,
        baseDkp: rec.baseDkp,
        registeredBy: `<@${user.id}>`,
        awardedList: rec.members,
        lastHit: rec.lastHits || rec.lastHit
      });

      const embeds = buildPresenceResultEmbeds({ rec, userId: user.id, voiceChannelId: voiceChannel.id });
      await interaction.reply({ embeds: [embeds[0]] });
      for (let i = 1; i < embeds.length; i++) {
        await interaction.followUp({ embeds: [embeds[i]] });
      }
      return true;
    }

    if (sub === 'marcar-membro') {
      const targetUser = options.getUser('membro');
      const isLastHit = options.getBoolean('last_hit');
      const rec = recordEventAttendance({
        eventKey,
        customBaseDkp: dkpManual,
        membersList: [{ id: targetUser.id, tag: targetUser.tag || targetUser.username }],
        registeredBy: user.tag || user.username,
        lastHitInput: isLastHit ? targetUser.id : null
      });

      const awarded = rec.members[0];
      await logAttendance({
        client: interaction.client,
        eventName: rec.eventName,
        baseDkp: rec.baseDkp,
        registeredBy: `<@${user.id}>`,
        awardedList: rec.members,
        lastHit: rec.lastHit
      });

      const lastHitText = awarded.isLastHit ? '\n🎯 **Bônus de Last Hit:** +10 DKP' : '';
      const comboText = (awarded.geenaComboBonus && awarded.geenaComboBonus > 0)
        ? (awarded.geenaComboCount >= 3
          ? `\n👑 **Bônus Full Geena (3/3):** +${awarded.geenaComboBonus} DKP`
          : `\n🔥 **Bônus Combo Geena (2/3):** +${awarded.geenaComboBonus} DKP`)
        : '';
      const totalPts = awarded.totalAwardedDkp || awarded.calc.finalDkp;
      await interaction.reply({
        content: `✅ Presença marcada para <@${targetUser.id}> no evento **${rec.eventName}**!\nDKP Concedido: **+${totalPts} DKP** (Base+Mult: +${awarded.calc.finalDkp} DKP • CP: ${awarded.calc.multCp}x, Nv: ${awarded.calc.multLvl}x).${lastHitText}${comboText}`,
        ephemeral: false
      });
      return true;
    }
  }

  return false;
}

module.exports = { handlePresenceCommand };
