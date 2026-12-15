const { EmbedBuilder } = require('discord.js');
const { getPresencas, savePresencas, getAusencias, saveAusencias, getConfig, getDkp } = require('../database/db');
const { getMember, getMemberDkp, addDkp, findMemberByNickOrId, resolveMembersBatch } = require('./memberService');
const { calculateDkpReward } = require('./dkpCalculator');

/**
 * Retorna a chave do ciclo diário de Geena (YYYY-MM-DD em BRT com virada às 05:00 AM),
 * garantindo que uma Geena 23:00 lançada após a meia-noite (ex: 01:48) conte no mesmo dia.
 */
function getGeenaCycleKey(dateInput = Date.now()) {
  const ts = typeof dateInput === 'number' ? dateInput : new Date(dateInput).getTime();
  // UTC-3 (BRT) - 5h (virada às 05:00 BRT) = UTC - 8h
  const shifted = new Date(ts - 8 * 60 * 60 * 1000);
  return shifted.toISOString().slice(0, 10);
}

/**
 * Normaliza o slot da Geena para evitar contagem dupla caso o mesmo horário seja lançado em 2 lotes.
 */
function normalizeGeenaSlot(eventKey, eventName) {
  const k = (eventKey || '').toLowerCase().trim();
  const n = (eventName || '').toLowerCase().trim();
  if (!k.includes('geena') && !n.includes('geena')) return null;

  if (k === 'geena_15' || n.includes('15')) return 'geena_15';
  if (k === 'geena_19' || n.includes('19')) return 'geena_19';
  if (k === 'geena_23' || n.includes('23')) return 'geena_23';
  if (k === 'geena_lv100' || n.includes('100')) return 'geena_lv100';
  return k || n;
}

/**
 * Avalia se o membro desbloqueou o bônus de Combo Diário de Geena (2/3 = +20 DKP, 3/3 = +35 DKP).
 */
function evaluateGeenaDailyCombo({ userId, eventKey, eventName, nowTs = Date.now() }) {
  const config = getConfig();
  const comboCfg = config.geenaCombo || { enabled: true, tier2Bonus: 20, tier3Bonus: 35 };
  if (comboCfg.enabled === false) {
    return { isGeena: false, comboBonus: 0, comboTier: 0, countToday: 0, slot: null };
  }

  const slot = normalizeGeenaSlot(eventKey, eventName);
  if (!slot) {
    return { isGeena: false, comboBonus: 0, comboTier: 0, countToday: 0, slot: null };
  }

  const currentCycle = getGeenaCycleKey(nowTs);
  const dkpData = getDkp();
  const userHistory = (dkpData.history || []).filter(h => h.userId === userId);

  const slotsToday = new Set();
  let tier2PaidToday = false;
  let tier3PaidToday = false;

  for (const h of userHistory) {
    const entryCycle = getGeenaCycleKey(h.date || h.createdAt || nowTs);
    if (entryCycle !== currentCycle) continue;

    const meta = h.meta || {};
    const isPresenceEntry = meta.isEvent || (h.reason && (h.reason.startsWith('Presença') || h.reason.startsWith('Contestação Aprovada')));
    if (!isPresenceEntry) continue;

    const histSlot = normalizeGeenaSlot(meta.eventKey, meta.eventName || h.reason);
    if (histSlot) {
      slotsToday.add(histSlot);
    }

    if (meta.geenaComboTier === 2 || meta.geenaComboTier === '2_and_3') tier2PaidToday = true;
    if (meta.geenaComboTier === 3 || meta.geenaComboTier === '2_and_3') tier3PaidToday = true;
  }

  slotsToday.add(slot);
  const countToday = slotsToday.size;

  const tier2Bonus = comboCfg.tier2Bonus ?? 20;
  const tier3Bonus = comboCfg.tier3Bonus ?? 35;

  const unlockTier2 = countToday >= 2 && !tier2PaidToday;
  const unlockTier3 = countToday >= 3 && !tier3PaidToday;

  const comboBonus = (unlockTier2 ? tier2Bonus : 0) + (unlockTier3 ? tier3Bonus : 0);
  const comboTier = (unlockTier2 && unlockTier3) ? '2_and_3' : (unlockTier3 ? 3 : (unlockTier2 ? 2 : 0));

  return {
    isGeena: true,
    slot,
    cycle: currentCycle,
    countToday,
    comboBonus,
    comboTier
  };
}

function recordEventAttendance({ eventKey, eventName, customBaseDkp = null, membersList, registeredBy, lastHitInput = null }) {
  const config = getConfig();
  const eventConfig = config.events[eventKey] || { name: eventName || 'Boss Geral', baseDkp: 30 };
  const baseDkp = customBaseDkp || eventConfig.baseDkp || 30;
  const resolvedEventName = eventName || eventConfig.name;

  const eventId = `evt_${Date.now()}`;
  const presencas = getPresencas();

  // 1. Resolve os membros do Last Hit (suporta 1 ou múltiplos jogadores!)
  const lastHitMembersMap = new Map();

  function addLastHitMatch(match) {
    if (!match) return;
    const uid = match.userId || match.id;
    if (!uid) return;
    lastHitMembersMap.set(uid, {
      userId: uid,
      nick: match.nick || null,
      tag: match.userTag || match.tag || match.nick || uid
    });
  }

  if (lastHitInput) {
    if (typeof lastHitInput === 'string' && lastHitInput.trim().length > 0) {
      const { resolved } = resolveMembersBatch(lastHitInput);
      for (const m of resolved) {
        addLastHitMatch(m);
      }
      if (lastHitMembersMap.size === 0) {
        const single = findMemberByNickOrId(lastHitInput.trim().replace(/^@/, ''));
        if (single) addLastHitMatch(single);
      }
    } else if (Array.isArray(lastHitInput)) {
      for (const item of lastHitInput) {
        if (typeof item === 'string') {
          const m = findMemberByNickOrId(item.replace(/^@/, '').trim());
          if (m) addLastHitMatch(m);
        } else if (item && (item.id || item.userId)) {
          addLastHitMatch(item);
        }
      }
    } else if (typeof lastHitInput === 'object') {
      if (lastHitInput.userId || lastHitInput.id) {
        addLastHitMatch(lastHitInput);
      }
    }
  }

  // Se quem deu Last Hit não constava na lista de presença, adiciona para receber pontuação
  for (const [lhId, lhData] of lastHitMembersMap.entries()) {
    if (!membersList.some(m => m.id === lhId)) {
      membersList.push({
        id: lhId,
        tag: lhData.tag || lhData.nick || lhId
      });
    }
  }

  const awardedList = [];
  const LAST_HIT_BONUS = 10; // Bônus fixo de 10 DKP sem multiplicador

  for (const m of membersList) {
    const memberId = m.id;
    const memberData = getMember(memberId) || {};
    const hasApprovedProfile = memberData && memberData.cp && memberData.cp > 0 && memberData.nivel && memberData.nivel > 0;
    const isLastHit = lastHitMembersMap.has(memberId);

    if (!hasApprovedProfile) {
      // PROIBIDO PONTUAR SEM CP/NÍVEL APROVADOS PELA STAFF!
      awardedList.push({
        userId: memberId,
        userTag: m.tag || memberData.nick || memberId,
        nick: memberData.nick || null,
        classe: memberData.classe || 'N/A',
        cp: 0,
        level: 0,
        noCpApproved: true,
        isLastHit: !!isLastHit,
        lastHitBonus: isLastHit ? LAST_HIT_BONUS : 0,
        totalAwardedDkp: 0,
        calc: {
          baseDkp,
          finalDkp: 0,
          multCp: 0,
          multLvl: 0,
          combinedMultiplier: 0,
          cutoffStatus: { isCut: true, details: { failedReason: 'PROIBIDO: Sem CP/Nível aprovados pela Staff (Envie print em #atualizacao-cp)' } }
        },
        newTotalDkp: (getMember(memberId) ? (getMemberDkp(memberId) || {}).totalDkp : 0) || 0
      });
      continue;
    }

    const cp = memberData.cp;
    const level = memberData.nivel;

    const calc = calculateDkpReward({ baseDkp, cp, level });
    let newBalance = 0;

    // Se tiver last hit, adiciona +10 DKP direto sem multiplicador
    const bonusDkp = isLastHit ? LAST_HIT_BONUS : 0;

    // Checa bônus de Combo Diário de Geena (2/3 = +20 DKP, 3/3 = +35 DKP)
    const comboEval = (!calc.cutoffStatus.isCut && calc.finalDkp > 0)
      ? evaluateGeenaDailyCombo({ userId: memberId, eventKey, eventName: resolvedEventName })
      : { isGeena: false, comboBonus: 0, comboTier: 0, countToday: 0 };

    const geenaComboBonus = comboEval.comboBonus || 0;
    const totalAwardedDkp = calc.finalDkp + bonusDkp + geenaComboBonus;

    if (!calc.cutoffStatus.isCut && totalAwardedDkp > 0) {
      const bonusParts = [];
      if (isLastHit) bonusParts.push(`Last Hit (+${LAST_HIT_BONUS} DKP)`);
      if (geenaComboBonus > 0) {
        const comboLabel = comboEval.countToday >= 3 ? 'Combo 3/3' : 'Combo 2/3';
        bonusParts.push(`${comboLabel} (+${geenaComboBonus} DKP)`);
      }

      const reasonText = bonusParts.length > 0
        ? `Presença (${calc.finalDkp} DKP) + ${bonusParts.join(' + ')}: ${resolvedEventName}`
        : `Presença: ${resolvedEventName}`;

      const credit = addDkp(memberId, totalAwardedDkp, reasonText, {
        isEvent: true,
        eventId,
        eventKey,
        eventName: resolvedEventName,
        baseDkp,
        cp,
        level,
        multCp: calc.multCp,
        multLvl: calc.multLvl,
        finalDkp: calc.finalDkp,
        isLastHit: !!isLastHit,
        lastHitBonus: bonusDkp,
        geenaComboBonus,
        geenaComboTier: comboEval.comboTier,
        geenaComboCount: comboEval.countToday,
        registeredBy
      });
      newBalance = credit.newBalance;
    }

    awardedList.push({
      userId: memberId,
      userTag: m.tag || memberData.nick || memberId,
      nick: memberData.nick || null,
      classe: memberData.classe || 'N/A',
      cp,
      level,
      noCpApproved: false,
      isLastHit: !!isLastHit,
      lastHitBonus: bonusDkp,
      geenaComboBonus,
      geenaComboTier: comboEval.comboTier,
      geenaComboCount: comboEval.countToday,
      calc,
      totalAwardedDkp,
      newTotalDkp: newBalance
    });
  }

  const lastHitsArray = Array.from(lastHitMembersMap.values()).map(lh => ({
    userId: lh.userId,
    nick: lh.nick || lh.tag,
    bonus: LAST_HIT_BONUS
  }));

  const record = {
    eventId,
    eventKey,
    eventName: resolvedEventName,
    baseDkp,
    registeredBy,
    registeredAt: new Date().toISOString(),
    totalMembers: awardedList.length,
    lastHit: lastHitsArray.length === 1 ? lastHitsArray[0] : (lastHitsArray.length > 1 ? lastHitsArray : null),
    lastHits: lastHitsArray,
    members: awardedList
  };

  presencas.events[eventId] = record;
  savePresencas(presencas);

  return record;
}

function submitPresenceDispute({ userId, userTag, eventKey, eventName, printUrl, note = '', isManual = false }) {
  const config = getConfig();
  const eventConfig = config.events[eventKey] || { name: eventName || 'Evento', baseDkp: 30 };
  const presencas = getPresencas();
  const disputeId = `disp_${Date.now()}_${Math.floor(Math.random() * 1000)}`;

  const dispute = {
    disputeId,
    userId,
    userTag,
    eventKey,
    eventName: eventConfig.name || eventName,
    baseDkp: eventConfig.baseDkp,
    printUrl,
    note,
    isManual: !!isManual,
    status: 'pending',
    createdAt: new Date().toISOString()
  };

  presencas.disputes[disputeId] = dispute;
  savePresencas(presencas);

  return dispute;
}

function approvePresenceDispute(disputeId, approvedBy) {
  const presencas = getPresencas();
  const dispute = presencas.disputes[disputeId];
  if (!dispute || dispute.status !== 'pending') {
    return { success: false, error: 'Contestação não encontrada ou já analisada.' };
  }

  const config = getConfig();
  const memberData = getMember(dispute.userId) || {};
  const hasApprovedProfile = memberData && memberData.cp && memberData.cp > 0 && memberData.nivel && memberData.nivel > 0;

  if (!hasApprovedProfile) {
    return {
      success: false,
      error: 'PROIBIDO: Este jogador não possui CP e Nível aprovados na guild! Ele deve enviar o print em #atualizacao-cp antes de pontuar.'
    };
  }

  const cp = memberData.cp;
  const level = memberData.nivel;
  const eventConfig = (dispute.eventKey && config.events[dispute.eventKey]) ? config.events[dispute.eventKey] : { name: dispute.eventName, baseDkp: dispute.baseDkp || 30 };
  const baseDkp = eventConfig.baseDkp || 30;

  const calc = calculateDkpReward({ baseDkp, cp, level });
  const comboEval = (!calc.cutoffStatus.isCut && calc.finalDkp > 0)
    ? evaluateGeenaDailyCombo({ userId: dispute.userId, eventKey: dispute.eventKey, eventName: dispute.eventName })
    : { isGeena: false, comboBonus: 0, comboTier: 0, countToday: 0 };

  const geenaComboBonus = comboEval.comboBonus || 0;
  const totalAwardedDkp = calc.finalDkp + geenaComboBonus;

  let newBalance = 0;
  if (!calc.cutoffStatus.isCut && totalAwardedDkp > 0) {
    const comboSuffix = geenaComboBonus > 0
      ? ` + Combo ${comboEval.countToday >= 3 ? '3/3' : '2/3'} (+${geenaComboBonus} DKP)`
      : '';
    const actionLabel = dispute.isManual ? 'Presença Manual Aprovada' : 'Contestação Aprovada';
    const credit = addDkp(dispute.userId, totalAwardedDkp, `${actionLabel}${comboSuffix}: ${dispute.eventName}`, {
      isEvent: true,
      eventName: dispute.eventName,
      eventKey: dispute.eventKey,
      disputeId,
      baseDkp,
      cp,
      level,
      finalDkp: calc.finalDkp,
      geenaComboBonus,
      geenaComboTier: comboEval.comboTier,
      geenaComboCount: comboEval.countToday,
      approvedBy
    });
    newBalance = credit.newBalance;
  }

  dispute.status = 'approved';
  dispute.approvedBy = approvedBy;
  dispute.approvedAt = new Date().toISOString();
  dispute.awardedDkp = totalAwardedDkp;
  dispute.geenaComboBonus = geenaComboBonus;
  dispute.geenaComboCount = comboEval.countToday;

  savePresencas(presencas);
  return { success: true, dispute, calc, totalAwardedDkp, geenaComboBonus, geenaComboCount: comboEval.countToday, newBalance };
}

function rejectPresenceDispute(disputeId, rejectedBy, reason) {
  const presencas = getPresencas();
  const dispute = presencas.disputes[disputeId];
  if (!dispute || dispute.status !== 'pending') {
    return { success: false, error: 'Contestação não encontrada ou já analisada.' };
  }

  dispute.status = 'rejected';
  dispute.rejectedBy = rejectedBy;
  dispute.rejectedAt = new Date().toISOString();
  dispute.reason = reason || 'Print insuficiente ou sem comprovação de presença';

  savePresencas(presencas);
  return { success: true, dispute };
}

function registerAbsence({ userId, userTag, startDate, endDate, eventOrDate, reason }) {
  const ausencias = getAusencias();
  if (!ausencias.requests) ausencias.requests = [];
  if (!ausencias.list) ausencias.list = ausencias.requests;

  const inicio = startDate || eventOrDate || 'Hoje / Today';
  const fim = endDate || 'Não especificado / 1 dia';
  const periodo = startDate && endDate ? `De ${startDate} até ${endDate}` : (eventOrDate || `${inicio} a ${fim}`);

  const record = {
    id: `abs_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    userId,
    userTag,
    startDate: inicio,
    endDate: fim,
    period: periodo,
    eventOrDate: periodo,
    reason,
    registeredAt: new Date().toISOString()
  };

  ausencias.requests.unshift(record);
  if (ausencias.requests.length > 500) ausencias.requests.pop();
  saveAusencias(ausencias);

  return record;
}

function formatPresenceMemberLine(m) {
  const lastHitTag = m.isLastHit ? ' • 🎯 **[LAST HIT +10 DKP]**' : '';
  let comboTag = '';
  if (m.geenaComboBonus && m.geenaComboBonus > 0) {
    comboTag = m.geenaComboCount >= 3
      ? ` • 👑 **[FULL GEENA 3/3 +${m.geenaComboBonus} DKP]**`
      : ` • 🔥 **[COMBO 2/3 +${m.geenaComboBonus} DKP]**`;
  }
  const points = m.totalAwardedDkp || m.calc?.finalDkp || 0;
  if (m.calc?.cutoffStatus?.isCut) {
    return `🚫 <@${m.userId}> (${m.nick || m.userTag}): **0 DKP** *(Cortado: ${m.calc.cutoffStatus.details?.failedReason || 'Meta não atingida'})*${lastHitTag}`;
  }
  if (m.calc?.cutoffStatus?.inGracePeriod) {
    return `⚠️ <@${m.userId}> (${m.nick || m.userTag}): **+${points} DKP** *(Aviso: meta vence em ${m.calc.cutoffStatus.details?.daysLeft || 0}d)*${lastHitTag}${comboTag}`;
  }
  return `• <@${m.userId}> (${m.nick || m.userTag}): **+${points} DKP** *(Mult: ${m.calc?.combinedMultiplier || '1.00'}x)*${lastHitTag}${comboTag}`;
}

function buildPresenceResultEmbeds({ rec, userId, unresolved = [], voiceChannelId = null, chunkSize = 20 }) {
  const members = rec.members || [];
  const totalPages = Math.max(1, Math.ceil(members.length / chunkSize));
  const embeds = [];

  for (let page = 1; page <= totalPages; page++) {
    const start = (page - 1) * chunkSize;
    const end = start + chunkSize;
    const chunk = members.slice(start, end);
    const chunkLines = chunk.map(m => formatPresenceMemberLine(m));

    const isFirst = page === 1;
    const isLast = page === totalPages;
    const pageSuffix = totalPages > 1 ? ` (Parte ${page}/${totalPages})` : '';

    const title = `⚔️ PRESENÇA REGISTRADA: ${rec.eventName}${pageSuffix}`;
    const embed = new EmbedBuilder()
      .setTitle(title)
      .setColor('#2ECC71')
      .setTimestamp();

    if (isFirst) {
      const originText = voiceChannelId
        ? `Presença capturada via sala de voz <#${voiceChannelId}> para **${rec.totalMembers} membros**.\n`
        : `Foram pontuados com sucesso **${rec.totalMembers} jogadores**!\n`;

      const pageNote = totalPages > 1
        ? `*(Listando jogadores ${start + 1} a ${Math.min(end, rec.totalMembers)} de ${rec.totalMembers})*\n\n`
        : '\n';

      embed.setDescription(originText + pageNote + chunkLines.join('\n'));

      embed.addFields(
        { name: '🎯 DKP Base', value: `\`${rec.baseDkp} pts\``, inline: true },
        { name: '🛡️ Registrado por', value: `<@${userId}>`, inline: true }
      );

      if (rec.lastHits && rec.lastHits.length > 0) {
        const lhList = rec.lastHits.map(lh => `<@${lh.userId}> \`(${lh.nick || lh.tag})\``).join(', ');
        embed.addFields({
          name: `🎯 Last Hit (+10 DKP Bônus Fixo${rec.lastHits.length > 1 ? ' cada' : ''})`,
          value: lhList,
          inline: true
        });
      } else if (rec.lastHit) {
        const single = Array.isArray(rec.lastHit) ? rec.lastHit[0] : rec.lastHit;
        if (single) {
          embed.addFields({
            name: '🎯 Last Hit (+10 DKP Bônus Fixo)',
            value: `<@${single.userId}> \`(${single.nick || single.tag})\``,
            inline: true
          });
        }
      }
    } else {
      embed.setDescription(
        `*(Continuação dos jogadores pontuados - ${start + 1} a ${Math.min(end, rec.totalMembers)} de ${rec.totalMembers})*\n\n` +
        chunkLines.join('\n')
      );
    }

    if (isLast && unresolved && unresolved.length > 0) {
      embed.addFields({
        name: '⚠️ Não Encontrados no Discord (Sem Cadastro)',
        value: `\`${unresolved.join(', ')}\`\n*(Peça para eles enviarem seus dados via \`/atualizar-char\`)*`,
        inline: false
      });
    }

    embed.setFooter({
      text: totalPages > 1
        ? `Página ${page} de ${totalPages} • DKP ponderado por CP e Nível creditado!`
        : 'DKP ponderado por CP e Nível creditado com sucesso!'
    });

    embeds.push(embed);
  }

  return embeds;
}

module.exports = {
  recordEventAttendance,
  submitPresenceDispute,
  approvePresenceDispute,
  rejectPresenceDispute,
  registerAbsence,
  formatPresenceMemberLine,
  buildPresenceResultEmbeds,
  evaluateGeenaDailyCombo,
  getGeenaCycleKey,
  normalizeGeenaSlot
};
