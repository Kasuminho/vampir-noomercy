const { Client, GatewayIntentBits } = require('discord.js');
const { channels } = require('./config/channels');
const { clearTextChannel, publishAllPanels } = require('./services/panelPublisher');
const { saveMembers, saveDkp, savePresencas, saveAusencias, saveLeiloes } = require('./database/db');
require('dotenv').config();

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages]
});

client.once('clientReady', async () => {
  console.log('[CLEAN] Conectado como ' + client.user.tag);

  try {
    // 1. Zerar banco de dados para iniciar limpo
    saveMembers({});
    saveDkp({ balances: {}, history: [] });
    savePresencas({ events: {}, disputes: {} });
    saveAusencias({ list: [] });
    saveLeiloes({ active: {}, history: [] });
    console.log('[BANCO] Dados de testes anteriores zerados!');

    // 2. Limpar canais de logs e auditoria
    const auditChannels = [
      channels['auditoria-cp'],
      channels['auditoria-presencas'],
      channels['logs-dkp']
    ];

    for (const chId of auditChannels) {
      if (!chId) continue;
      const ch = await client.channels.fetch(chId).catch(() => null);
      if (ch) {
        await clearTextChannel(ch);
        console.log(`[LIMPEZA] Canal #${ch.name} zerado com sucesso.`);
      }
    }

    // 3. Limpar e republicar canais de painéis (EXATAMENTE 1 PAINEL EM CADA)
    const { published } = await publishAllPanels(client, { clearBefore: true });
    for (const p of published) {
      console.log(`[PAINEL] Postado painel único e oficial: ${p.label}!`);
    }

    console.log('[CONCLUÍDO] Todos os canais foram zerados e os painéis estão únicos!');
    client.destroy();
    process.exit(0);
  } catch (e) {
    console.error('[ERRO LIMPEZA]', e);
    client.destroy();
    process.exit(1);
  }
});

client.login(process.env.DISCORD_TOKEN);
