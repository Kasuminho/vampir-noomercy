const { channels } = require('../config/channels');
const {
  createRegistrationPanelEmbed,
  createRegistrationPanelButtons,
  createMemberPanelEmbed,
  createMemberPanelButtons,
  createCpUpdatePanelEmbed,
  createCpUpdatePanelButtons,
  createAbsencePanelEmbed,
  createAbsencePanelButtons,
  createDisputePanelEmbed,
  createDisputePanelButtons,
  createManualPresencePanelEmbed,
  createManualPresencePanelButtons,
  createStaffPanelEmbed,
  createStaffPanelButtons
} = require('../ui/panels');

const PANEL_DEFINITIONS = [
  {
    channelKey: 'painel-membros',
    label: 'Painel de Membros',
    embed: createMemberPanelEmbed,
    buttons: createMemberPanelButtons
  },
  {
    channelKey: 'atualizacao-cp',
    label: 'Painel de Atualização CP',
    embed: createCpUpdatePanelEmbed,
    buttons: createCpUpdatePanelButtons
  },
  {
    channelKey: 'justificar-ausencia',
    label: 'Painel de Ausências',
    embed: createAbsencePanelEmbed,
    buttons: createAbsencePanelButtons
  },
  {
    channelKey: 'contestacao-presenca',
    label: 'Painel de Contestação de Presença',
    embed: createDisputePanelEmbed,
    buttons: createDisputePanelButtons
  },
  {
    channelKey: 'presenca-manual',
    label: 'Painel de Presença Manual',
    embed: createManualPresencePanelEmbed,
    buttons: createManualPresencePanelButtons
  },
  {
    channelKey: 'comando-staff',
    label: 'Painel Staff',
    embed: createStaffPanelEmbed,
    buttons: createStaffPanelButtons
  }
];

const REGISTRATION_PANEL = {
  channelKey: 'registro',
  label: 'Painel de Alistamento',
  embed: createRegistrationPanelEmbed,
  buttons: createRegistrationPanelButtons
};

async function clearTextChannel(channel) {
  if (!channel || !channel.isTextBased()) return;
  let fetched;
  do {
    fetched = await channel.messages.fetch({ limit: 100 });
    if (fetched.size > 0) {
      await channel.bulkDelete(fetched, true).catch(async () => {
        for (const m of fetched.values()) {
          await m.delete().catch(() => {});
        }
      });
    }
  } while (fetched.size >= 2);
}

/**
 * Publica todos os painéis fixos nos canais configurados.
 */
async function publishAllPanels(client, { clearBefore = false, includeRegistration = false } = {}) {
  const defs = includeRegistration ? [...PANEL_DEFINITIONS, REGISTRATION_PANEL] : PANEL_DEFINITIONS;
  const published = [];
  const failed = [];

  for (const def of defs) {
    const chId = channels[def.channelKey];
    if (!chId) continue;

    try {
      const ch = await client.channels.fetch(chId).catch(() => null);
      if (!ch) {
        failed.push({ channelKey: def.channelKey, reason: 'Canal não encontrado' });
        continue;
      }

      if (clearBefore) {
        await clearTextChannel(ch);
      }

      await ch.send({
        embeds: [def.embed()],
        components: def.buttons()
      });

      published.push({ channelKey: def.channelKey, label: def.label, channelId: chId });
    } catch (err) {
      console.error(`[PANEL PUBLISHER] Erro ao publicar ${def.label} em ${def.channelKey}:`, err.message);
      failed.push({ channelKey: def.channelKey, reason: err.message });
    }
  }

  return { published, failed };
}

module.exports = {
  PANEL_DEFINITIONS,
  REGISTRATION_PANEL,
  clearTextChannel,
  publishAllPanels
};
