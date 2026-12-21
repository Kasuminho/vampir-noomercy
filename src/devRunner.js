const { spawn } = require('child_process');
const path = require('path');

const ENTRY = path.join(__dirname, 'index.js');

function startBot() {
  console.log('🚀 [DEV SUPERVISOR] Iniciando bot em modo Dev (auto-restart ativo)...');
  const child = spawn(process.execPath, [ENTRY], {
    stdio: 'inherit',
    env: { ...process.env, NODE_ENV: 'development' }
  });

  child.on('exit', (code, signal) => {
    console.warn(`⚠️ [DEV SUPERVISOR] Bot encerrou (code=${code}, signal=${signal}). Reiniciando em 3s...`);
    setTimeout(startBot, 3000);
  });
}

startBot();
