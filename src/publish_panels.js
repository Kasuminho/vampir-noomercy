const { Client, GatewayIntentBits } = require('discord.js');
const { publishAllPanels } = require('./services/panelPublisher');
require('dotenv').config();

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages]
});

client.once('clientReady', async () => {
  console.log('[PUBLISH] Conectado como ' + client.user.tag);

  try {
    const { published, failed } = await publishAllPanels(client);
    for (const p of published) {
      console.log(`[OK] ${p.label} postado!`);
    }
    for (const f of failed) {
      console.warn(`[AVISO] ${f.channelKey}: ${f.reason}`);
    }
    console.log('[PUBLISH] Todos os painéis foram postados!');
  } catch (err) {
    console.error('[ERRO PUBLISH]', err);
  } finally {
    client.destroy();
  }
});

client.login(process.env.DISCORD_TOKEN);
