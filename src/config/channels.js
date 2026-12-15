const fs = require('fs');
const path = require('path');
require('dotenv').config();

const CHANNELS_FILE = path.join(__dirname, '..', '..', 'discord_channels.json');

let channelsConfig = {};
if (fs.existsSync(CHANNELS_FILE)) {
  try {
    channelsConfig = JSON.parse(fs.readFileSync(CHANNELS_FILE, 'utf-8'));
  } catch (e) {
    console.error('Erro ao ler discord_channels.json:', e);
  }
}

module.exports = {
  guildId: process.env.GUILD_ID || '1562156202396487682',
  clientId: process.env.CLIENT_ID,
  roles: {
    staff: '1563195994210959400',      // ⚔️ OFICIAL
    admGuerra: '1563195994210959400',  // ⚔️ OFICIAL
    lider: '1563192361889046558',      // 👑 CAPITÃO
    member: '1563197031734837258',     // 🏴‍☠️ TRIPULANTE
    visitor: '1563197190799761429'     // 🦜 VISITANTE
  },
  classRoles: {
    'Akasha': '1563199585696882880',
    'Bloodstained': '1563199284734861373',
    'Grim Reaper': '1563199935669739671',
    'Carnage': '1563199065406177320',
    'Viper': '1563199437306724422',
    'Vyper': '1563199437306724422'
  },
  channels: channelsConfig.channels || {}
};
