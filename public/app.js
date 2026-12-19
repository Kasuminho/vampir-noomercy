let items = [];
let focusedCardIndex = null;

const CLASSES = [
  { label: 'Todas as Classes (Livre)', value: 'Livre', icon: '🌐' },
  { label: 'Bloodstained', value: 'Bloodstained', icon: '🩸' },
  { label: 'Carnage', value: 'Carnage', icon: '⚔️' },
  { label: 'Akasha', value: 'Akasha', icon: '🔮' },
  { label: 'Viper', value: 'Viper', icon: '🐍' },
  { label: 'Grim Reaper', value: 'Grim Reaper', icon: '💀' }
];

// --- CONTROLE DE HORÁRIO DE TÉRMINO DOS LEILÕES ---
function calculateTargetTimestamp(timeStr, dayOpt = 'auto') {
  const now = new Date();
  if (!timeStr) {
    // Padrão: 2 horas à frente
    const def = new Date(now.getTime() + 2 * 60 * 60 * 1000);
    timeStr = `${String(def.getHours()).padStart(2, '0')}:${String(def.getMinutes()).padStart(2, '0')}`;
  }

  const [h, m] = timeStr.split(':').map(Number);
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m, 0, 0);

  if (dayOpt === 'tomorrow') {
    target.setDate(target.getDate() + 1);
  } else if (dayOpt === 'auto') {
    // Se a hora escolhida for anterior ou dentro de 2 minutos do horário atual, assume amanhã!
    if (target.getTime() <= now.getTime() + 2 * 60 * 1000) {
      target.setDate(target.getDate() + 1);
    }
  }

  const diffMs = target.getTime() - now.getTime();
  const diffMinutes = Math.max(1, Math.round(diffMs / 60000));
  const isToday = target.getDate() === now.getDate();
  const dayName = isToday ? 'hoje' : 'amanhã';
  const hours = Math.floor(diffMinutes / 60);
  const mins = diffMinutes % 60;
  const durHuman = hours > 0 ? (mins > 0 ? `${hours}h ${mins}m` : `${hours}h`) : `${mins} min`;

  return {
    timeStr,
    timestamp: target.getTime(),
    durationMinutes: diffMinutes,
    durationHuman: durHuman,
    dayName,
    durationDesc: `⏱️ ~${durHuman} (${dayName} às ${timeStr})`
  };
}

function initDefaultEndTime() {
  const now = new Date();
  // Padrão: 2 horas à frente, arredondado para :00 ou :30
  const target = new Date(now.getTime() + 2 * 60 * 60 * 1000);
  const m = target.getMinutes();
  if (m < 15) target.setMinutes(0);
  else if (m < 45) target.setMinutes(30);
  else {
    target.setHours(target.getHours() + 1);
    target.setMinutes(0);
  }
  const hh = String(target.getHours()).padStart(2, '0');
  const mm = String(target.getMinutes()).padStart(2, '0');
  const timeStr = `${hh}:${mm}`;

  const input = document.getElementById('globalEndTime');
  if (input) input.value = timeStr;

  const calc = calculateTargetTimestamp(timeStr, 'auto');
  updateGlobalBadge(calc);
  return calc;
}

function updateGlobalBadge(calc) {
  const badge = document.getElementById('globalDurationBadge');
  if (badge && calc) {
    badge.textContent = `⏱️ ~${calc.durationHuman} (${calc.dayName} às ${calc.timeStr})`;
  }
}

function onGlobalEndTimeChanged(timeVal) {
  const dayOpt = document.getElementById('globalEndDay')?.value || 'auto';
  const calc = calculateTargetTimestamp(timeVal, dayOpt);
  updateGlobalBadge(calc);

  // Sincroniza todos os cards com o novo horário padrão
  items.forEach((it) => {
    it.endTime = calc.timeStr;
    it.duration = calc.durationMinutes;
    it.endsAtTimestamp = calc.timestamp;
    it.durationDesc = calc.durationDesc;
  });
  renderCards();
  showToast(`Término definido: ${calc.dayName} às ${calc.timeStr} (~${calc.durationHuman})!`, '🏁');
}

function onGlobalEndDayChanged(dayVal) {
  const timeVal = document.getElementById('globalEndTime')?.value;
  onGlobalEndTimeChanged(timeVal);
}

function setQuickTimePreset(timeStr) {
  const input = document.getElementById('globalEndTime');
  if (input) input.value = timeStr;
  onGlobalEndTimeChanged(timeStr);
}

function setQuickAddHours(hoursToAdd) {
  const now = new Date();
  const target = new Date(now.getTime() + hoursToAdd * 60 * 60 * 1000);
  const hh = String(target.getHours()).padStart(2, '0');
  const mm = String(target.getMinutes()).padStart(2, '0');
  const timeStr = `${hh}:${mm}`;
  const input = document.getElementById('globalEndTime');
  if (input) input.value = timeStr;
  onGlobalEndTimeChanged(timeStr);
}

function updateCardEndTime(index, timeVal) {
  if (!items[index]) return;
  const calc = calculateTargetTimestamp(timeVal, 'auto');
  items[index].endTime = calc.timeStr;
  items[index].duration = calc.durationMinutes;
  items[index].endsAtTimestamp = calc.timestamp;
  items[index].durationDesc = calc.durationDesc;
  const hint = document.getElementById(`cardDurHint_${index}`);
  if (hint) hint.textContent = calc.durationDesc;
}

// Inicializa com 1 card vazio
window.addEventListener('DOMContentLoaded', () => {
  initDefaultEndTime();
  addNewItemCard();
  setupGlobalPasteListener();
  checkBotStatus();
  fetchDeliveries();
});

async function checkBotStatus() {
  try {
    const res = await fetch('/api/status');
    const data = await res.json();
    if (data.online) {
      document.getElementById('botStatusText').textContent = `Conectado: ${data.guildName || 'Discord'} (${data.channel || '#leilao-drops'})`;
    }
  } catch (e) {
    document.getElementById('botStatusText').textContent = 'Pronto para lançamento';
  }
}

function showToast(msg, icon = '✅') {
  const toast = document.getElementById('toast');
  document.getElementById('toastIcon').textContent = icon;
  document.getElementById('toastMsg').textContent = msg;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 3500);
}

function addNewItemCard(initialData = {}) {
  const globalTimeInput = document.getElementById('globalEndTime');
  const globalTimeVal = globalTimeInput ? globalTimeInput.value : '';
  const globalDayVal = document.getElementById('globalEndDay')?.value || 'auto';
  const globalCalc = calculateTargetTimestamp(globalTimeVal, globalDayVal);
  const defaultBid = parseInt(document.getElementById('defaultMinBid')?.value, 10) || 30;

  const item = {
    id: 'item_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
    name: initialData.name || '',
    targetClass: initialData.targetClass || 'Livre',
    minBid: initialData.minBid || defaultBid,
    endTime: initialData.endTime || globalCalc.timeStr,
    duration: initialData.duration || globalCalc.durationMinutes,
    endsAtTimestamp: initialData.endsAtTimestamp || globalCalc.timestamp,
    durationDesc: initialData.durationDesc || globalCalc.durationDesc,
    imageBase64: initialData.imageBase64 || null
  };

  items.push(item);
  focusedCardIndex = items.length - 1;
  renderCards();
  updateItemsCount();
}

function removeItem(index) {
  if (items.length <= 1) {
    // Se for o último, apenas limpa
    items[0].name = '';
    items[0].imageBase64 = null;
    renderCards();
    return;
  }
  items.splice(index, 1);
  focusedCardIndex = Math.max(0, items.length - 1);
  renderCards();
  updateItemsCount();
}

function duplicateItem(index) {
  const source = items[index];
  addNewItemCard({
    name: source.name,
    targetClass: source.targetClass,
    minBid: source.minBid,
    endTime: source.endTime,
    duration: source.duration,
    endsAtTimestamp: source.endsAtTimestamp,
    durationDesc: source.durationDesc,
    imageBase64: source.imageBase64
  });
  showToast('Item duplicado com sucesso!', '📑');
}

function updateItemsCount() {
  document.getElementById('itemsCount').textContent = items.length;
}

function renderCards() {
  const grid = document.getElementById('itemsGrid');
  grid.innerHTML = '';

  items.forEach((item, idx) => {
    const card = document.createElement('div');
    card.className = `item-card ${focusedCardIndex === idx ? 'active-target' : ''}`;
    card.dataset.index = idx;

    card.addEventListener('click', (e) => {
      if (!e.target.closest('.delete-btn') && !e.target.closest('.remove-image-btn')) {
        setFocusedCard(idx);
      }
    });

    const classOptions = CLASSES.map(c => 
      `<option value="${c.value}" ${item.targetClass === c.value ? 'selected' : ''}>${c.icon} ${c.label}</option>`
    ).join('');

    card.innerHTML = `
      <div class="card-header">
        <span class="item-index-badge">DROP #${idx + 1}</span>
        <div class="card-actions">
          <button type="button" class="icon-btn" title="Duplicar Item" onclick="duplicateItem(${idx})">📑</button>
          <button type="button" class="icon-btn delete-btn" title="Remover Item" onclick="removeItem(${idx})">🗑️</button>
        </div>
      </div>

      <div class="form-group">
        <label>Nome do Item Dropado:</label>
        <input type="text" class="form-control" placeholder="Ex: Montante da Ruína Heroico" 
               value="${escapeHtml(item.name)}" 
               oninput="items[${idx}].name = this.value">
      </div>

      <div class="form-group">
        <label>Classe Permitida:</label>
        <select class="form-control" onchange="items[${idx}].targetClass = this.value">
          ${classOptions}
        </select>
      </div>

      <div class="row-two">
        <div class="form-group">
          <label>Lance Mínimo (DKP):</label>
          <input type="number" class="form-control" min="1" value="${item.minBid}" 
                 oninput="items[${idx}].minBid = parseInt(this.value, 10) || 1">
        </div>
        <div class="form-group">
          <label>🏁 Terminar às (Hora):</label>
          <input type="time" class="form-control" style="font-weight: 700; color: #F1C40F;" value="${item.endTime || ''}" 
                 onchange="updateCardEndTime(${idx}, this.value)">
          <div style="font-size: 11px; color: var(--text-muted); margin-top: 2px;" id="cardDurHint_${idx}">
            ${item.durationDesc || '⏱️ Calculando...'}
          </div>
        </div>
      </div>

      <div class="form-group">
        <label>Print / Imagem do Item:</label>
        <div class="paste-dropzone" id="dropzone_${idx}" onclick="triggerFileInput(${idx})">
          ${item.imageBase64 ? `
            <div class="dropzone-preview">
              <span class="preview-badge">Print Carregado ✅</span>
              <img src="${item.imageBase64}" alt="Print Preview">
              <button type="button" class="remove-image-btn" title="Remover Imagem" onclick="event.stopPropagation(); removeCardImage(${idx})">✕</button>
            </div>
          ` : `
            <div class="dropzone-empty">
              <span class="icon">📸</span>
              <p>Clique ou aperte <span class="kbd">CTRL + V</span> para colar o print</p>
              <span class="sub">(Ou arraste o arquivo de imagem aqui)</span>
            </div>
          `}
        </div>
        <input type="file" id="fileInput_${idx}" accept="image/*" style="display: none;" onchange="handleFileSelected(${idx}, this.files)">
      </div>
    `;

    setupCardDragAndDrop(card, idx);
    grid.appendChild(card);
  });
}

function setFocusedCard(idx) {
  focusedCardIndex = idx;
  document.querySelectorAll('.item-card').forEach((c, i) => {
    if (i === idx) c.classList.add('active-target');
    else c.classList.remove('active-target');
  });
}

function escapeHtml(text) {
  if (!text) return '';
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function triggerFileInput(idx) {
  const fileInput = document.getElementById(`fileInput_${idx}`);
  if (fileInput) fileInput.click();
}

function handleFileSelected(idx, files) {
  if (!files || files.length === 0) return;
  const file = files[0];
  if (!file.type.startsWith('image/')) {
    showToast('Por favor, selecione um arquivo de imagem!', '⚠️');
    return;
  }
  const reader = new FileReader();
  reader.onload = (e) => {
    items[idx].imageBase64 = e.target.result;
    renderCards();
    showToast(`Print anexado ao Drop #${idx + 1}!`, '📸');
  };
  reader.readAsDataURL(file);
}

function removeCardImage(idx) {
  items[idx].imageBase64 = null;
  renderCards();
  showToast('Imagem removida.', '🗑️');
}

function setupCardDragAndDrop(card, idx) {
  const dropzone = card.querySelector('.paste-dropzone');
  if (!dropzone) return;

  ['dragenter', 'dragover'].forEach(eventName => {
    dropzone.addEventListener(eventName, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropzone.classList.add('drag-over');
    });
  });

  ['dragleave', 'drop'].forEach(eventName => {
    dropzone.addEventListener(eventName, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropzone.classList.remove('drag-over');
    });
  });

  dropzone.addEventListener('drop', (e) => {
    const dt = e.dataTransfer;
    const files = dt.files;
    handleFileSelected(idx, files);
  });
}

// LISTENER GLOBAL DE CTRL+V (CLIPBOARD PASTE)
function setupGlobalPasteListener() {
  window.addEventListener('paste', (e) => {
    const clipboardItems = e.clipboardData ? e.clipboardData.items : [];
    let imageFound = false;

    for (let i = 0; i < clipboardItems.length; i++) {
      if (clipboardItems[i].type.indexOf('image') !== -1) {
        imageFound = true;
        const blob = clipboardItems[i].getAsFile();
        const reader = new FileReader();

        reader.onload = (event) => {
          const base64 = event.target.result;
          handlePastedImage(base64);
        };

        reader.readAsDataURL(blob);
        break;
      }
    }

    if (imageFound) {
      e.preventDefault();
    }
  });
}

function handlePastedImage(base64) {
  // 1. Se o card focado atual NÃO tiver imagem, coloca nele!
  if (focusedCardIndex !== null && items[focusedCardIndex] && !items[focusedCardIndex].imageBase64) {
    items[focusedCardIndex].imageBase64 = base64;
    renderCards();
    showToast(`Print colado no Drop #${focusedCardIndex + 1}!`, '📋');
    return;
  }

  // 2. Se o último card não tiver imagem, coloca nele
  const lastIndex = items.length - 1;
  if (lastIndex >= 0 && !items[lastIndex].imageBase64) {
    items[lastIndex].imageBase64 = base64;
    focusedCardIndex = lastIndex;
    renderCards();
    showToast(`Print colado no Drop #${lastIndex + 1}!`, '📋');
    return;
  }

  // 3. Caso contrário, CRIA AUTOMATICAMENTE UM NOVO CARD com a imagem já carregada!
  addNewItemCard({ imageBase64: base64 });
  showToast(`Novo Drop #${items.length} criado com o print colado via CTRL+V!`, '🎉');
}

// LANÇAMENTO DE TODOS OS LEILÕES
async function launchAllAuctions() {
  // Validações
  const invalid = items.filter(it => !it.name || it.name.trim().length === 0);
  if (invalid.length > 0) {
    alert('Por favor, preencha o Nome de todos os itens antes de lançar!');
    return;
  }

  const cleanOld = document.getElementById('cleanOldAuctionsCheckbox') ? document.getElementById('cleanOldAuctionsCheckbox').checked : false;
  const cleanMsg = cleanOld ? '\n\n🧹 ATENÇÃO: Os tópicos antigos do Discord serão limpos antes do envio!' : '';

  if (!confirm(`Deseja lançar ${items.length} leilão(ões) agora no canal #leilao-drops do Discord?${cleanMsg}`)) {
    return;
  }

  const modal = document.getElementById('resultModal');
  const modalIcon = document.getElementById('modalIcon');
  const modalTitle = document.getElementById('modalTitle');
  const modalDesc = document.getElementById('modalDesc');
  const modalResults = document.getElementById('modalResults');
  const modalCloseBtn = document.getElementById('modalCloseBtn');

  modal.style.display = 'flex';
  modalIcon.textContent = '⏳';
  modalTitle.textContent = cleanOld ? 'Limpando e Lançando no Discord...' : 'Lançando Leilões no Discord...';
  modalDesc.textContent = cleanOld 
    ? `Limpando tópicos anteriores e postando ${items.length} itens com proteção contra rate limit...`
    : `Enviando ${items.length} itens com imagens e botões interativos para o servidor...`;
  modalResults.style.display = 'none';
  modalCloseBtn.style.display = 'none';

  try {
    const payload = {
      startedBy: 'Staff Web (Painel)',
      cleanOld: cleanOld,
      auctions: items.map(it => {
        let itemCalc = null;
        if (it.endTime) {
          const dayOpt = document.getElementById('globalEndDay')?.value || 'auto';
          itemCalc = calculateTargetTimestamp(it.endTime, dayOpt);
        }
        return {
          itemName: it.name.trim(),
          targetClass: it.targetClass,
          minBid: it.minBid,
          durationMinutes: itemCalc ? itemCalc.durationMinutes : it.duration,
          endsAtTimestamp: itemCalc ? itemCalc.timestamp : (it.endsAtTimestamp || null),
          imageBase64: it.imageBase64
        };
      })
    };

    const response = await fetch('/api/auctions/batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    const data = await response.json();

    if (data.success) {
      modalIcon.textContent = '🎉';
      modalTitle.textContent = 'Leilões Lançados com Sucesso!';
      modalDesc.textContent = `Todos os ${data.created.length} leilões foram enviados para o canal #leilao-drops com DKP Lock ativo!`;
      
      modalResults.innerHTML = data.created.map((c, i) => 
        `<div>✅ <strong>${c.itemName}</strong> [${c.targetClass}] • Min: <strong>${c.minBid} DKP</strong> • <a href="${c.url || '#'}" target="_blank" style="color: #E74C3C; text-decoration: underline;">Ver no Discord</a></div>`
      ).join('');
      modalResults.style.display = 'flex';
      modalCloseBtn.style.display = 'block';
    } else {
      modalIcon.textContent = '❌';
      modalTitle.textContent = 'Erro ao Lançar Leilões';
      modalDesc.textContent = data.error || 'Falha ao se comunicar com o Discord.';
      modalCloseBtn.textContent = 'Fechar';
      modalCloseBtn.style.display = 'block';
    }
  } catch (err) {
    modalIcon.textContent = '❌';
    modalTitle.textContent = 'Erro de Conexão';
    modalDesc.textContent = err.message || 'Não foi possível conectar à API local do bot.';
    modalCloseBtn.textContent = 'Fechar';
    modalCloseBtn.style.display = 'block';
  }
}

function closeModal(resetBatch = false) {
  document.getElementById('resultModal').style.display = 'none';
  if (resetBatch) {
    items = [];
    addNewItemCard();
    showToast('Lote concluído! Pronto para cadastrar novos itens.', '✨');
  }
}

// TABS SYSTEM & ACTIVE AUCTIONS WITH FILTERS, TIMER & PAGINATION
let currentTab = 'batch';
let activeAuctionsData = [];
let deliveriesData = [];
let serverGuildId = '1561462359124480042';

// Paginação
let currentPage = 1;
let pageSize = 12;

// Timer e Auto-Refresh
let refreshIntervalSeconds = 15;
let secondsUntilRefresh = 15;
let isFetchingAuctions = false;
let lastRenderSignature = '';

function switchTab(tab) {
  currentTab = tab;
  const batchContent = document.getElementById('batchTabContent');
  const activeContent = document.getElementById('activeTabContent');
  const deliveriesContent = document.getElementById('deliveriesTabContent');
  const tabBtnBatch = document.getElementById('tabBtnBatch');
  const tabBtnActive = document.getElementById('tabBtnActive');
  const tabBtnDeliveries = document.getElementById('tabBtnDeliveries');

  batchContent.style.display = tab === 'batch' ? 'block' : 'none';
  activeContent.style.display = tab === 'active' ? 'block' : 'none';
  deliveriesContent.style.display = tab === 'deliveries' ? 'block' : 'none';

  tabBtnBatch.classList.toggle('active', tab === 'batch');
  tabBtnActive.classList.toggle('active', tab === 'active');
  tabBtnDeliveries.classList.toggle('active', tab === 'deliveries');

  if (tab === 'active') {
    secondsUntilRefresh = refreshIntervalSeconds;
    updateRefreshTimerBadge();
    fetchActiveAuctions();
  } else if (tab === 'deliveries') {
    fetchDeliveries();
  }
}

function copyText(text, btn) {
  if (!text) return;
  navigator.clipboard.writeText(text).then(() => {
    showToast(`Nick "${text}" copiado!`, '📋');
    if (btn) {
      const orig = btn.innerHTML;
      btn.innerHTML = '✅ Copiado!';
      setTimeout(() => btn.innerHTML = orig, 1800);
    }
  }).catch(() => {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    showToast(`Nick "${text}" copiado!`, '📋');
  });
}

// --- GESTÃO DE ENTREGAS ---
async function fetchDeliveries(manual = false) {
  try {
    const res = await fetch('/api/deliveries');
    const data = await res.json();
    if (data.success) {
      deliveriesData = data.deliveries || [];
      renderDeliveries();
      if (manual) showToast('Lista de entregas atualizada!', '🔄');
    }
  } catch (err) {
    console.error('Erro ao buscar entregas:', err);
    if (manual) showToast('Erro ao atualizar entregas', '❌');
  }
}

async function toggleDelivery(auctionId, currentStatus) {
  try {
    const newStatus = !currentStatus;
    const res = await fetch('/api/deliveries/toggle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ auctionId, delivered: newStatus, deliveredBy: 'Staff Painel' })
    });
    const data = await res.json();
    if (data.success) {
      showToast(newStatus ? 'Item marcado como ENTREGUE! ✅' : 'Item marcado como PENDENTE! ⏳', newStatus ? '✅' : '⏳');
      const item = deliveriesData.find(d => d.id === auctionId);
      if (item) {
        item.delivered = newStatus;
        item.deliveredAt = newStatus ? new Date().toISOString() : null;
      }
      renderDeliveries();
      const activeItem = activeAuctionsData.find(a => a.id === auctionId);
      if (activeItem) activeItem.delivered = newStatus;
    } else {
      showToast('Erro ao atualizar: ' + (data.error || 'Erro'), '❌');
    }
  } catch (err) {
    showToast('Erro de comunicação com o servidor', '❌');
  }
}

async function batchDeliverPlayer(auctionIds, deliverAll = true) {
  try {
    const res = await fetch('/api/deliveries/batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ auctionIds, delivered: deliverAll, deliveredBy: 'Staff Painel' })
    });
    const data = await res.json();
    if (data.success) {
      showToast(deliverAll ? `Todos os ${auctionIds.length} itens marcados como ENTREGUES! ✅` : `Itens marcados como PENDENTES! ⏳`, deliverAll ? '✅' : '⏳');
      auctionIds.forEach(id => {
        const item = deliveriesData.find(d => d.id === id);
        if (item) {
          item.delivered = deliverAll;
          item.deliveredAt = deliverAll ? new Date().toISOString() : null;
        }
      });
      renderDeliveries();
    } else {
      showToast('Erro ao atualizar: ' + (data.error || 'Erro'), '❌');
    }
  } catch (err) {
    showToast('Erro de comunicação com o servidor', '❌');
  }
}

function renderDeliveries() {
  const container = document.getElementById('deliveriesContainer');
  const emptyState = document.getElementById('deliveriesEmptyState');
  if (!container) return;

  const search = (document.getElementById('filterSearchDeliveries')?.value || '').toLowerCase().trim();
  const statusFilter = document.getElementById('filterDeliveryStatus')?.value || 'pending';
  const scopeFilter = document.getElementById('filterDeliveryScope')?.value || 'current';
  const viewMode = document.getElementById('deliveryViewMode')?.value || 'player';

  // Filtra escopo (lote atual vs histórico anterior vs todos)
  let items = deliveriesData.filter(d => {
    if (scopeFilter === 'current') return d.isCurrentBatch;
    if (scopeFilter === 'previous') return !d.isCurrentBatch;
    return true;
  });

  // Atualiza métricas globais antes dos outros filtros
  const totalItems = items.length;
  const pendingItems = items.filter(d => !d.delivered).length;
  const deliveredItems = items.filter(d => d.delivered).length;
  const totalDkp = items.reduce((acc, d) => acc + (d.currentBid || 0), 0);

  const elTotal = document.getElementById('statTotalItems');
  const elPending = document.getElementById('statPendingItems');
  const elDelivered = document.getElementById('statDeliveredItems');
  const elDkp = document.getElementById('statTotalDkp');
  const elBadge = document.getElementById('deliveriesBadgeCount');

  if (elTotal) elTotal.textContent = totalItems;
  if (elPending) elPending.textContent = pendingItems;
  if (elDelivered) elDelivered.textContent = deliveredItems;
  if (elDkp) elDkp.textContent = `${totalDkp} DKP`;
  if (elBadge) elBadge.textContent = pendingItems;

  // Filtro de status da entrega
  if (statusFilter === 'pending') {
    items = items.filter(d => !d.delivered);
  } else if (statusFilter === 'delivered') {
    items = items.filter(d => d.delivered);
  }

  // Filtro de busca (nick, tag, item)
  if (search) {
    items = items.filter(d =>
      (d.itemName || '').toLowerCase().includes(search) ||
      (d.highestBidderNick || '').toLowerCase().includes(search) ||
      (d.highestBidderTag || '').toLowerCase().includes(search)
    );
  }

  if (items.length === 0) {
    container.innerHTML = '';
    if (emptyState) emptyState.style.display = 'block';
    return;
  }
  if (emptyState) emptyState.style.display = 'none';

  if (viewMode === 'player') {
    // AGRUPAR POR JOGADOR
    const playerMap = {};
    for (const item of items) {
      const pid = item.highestBidderId || 'unknown';
      if (!playerMap[pid]) {
        playerMap[pid] = {
          userId: pid,
          userTag: item.highestBidderTag || 'Membro',
          nick: item.highestBidderNick || item.highestBidderTag || 'Sem Nick',
          classe: item.highestBidderClass || 'Livre',
          items: []
        };
      }
      playerMap[pid].items.push(item);
    }

    const players = Object.values(playerMap);
    // Ordena por quantidade de itens pendentes
    players.sort((a, b) => {
      const aPending = a.items.filter(i => !i.delivered).length;
      const bPending = b.items.filter(i => !i.delivered).length;
      return bPending - aPending;
    });

    container.innerHTML = players.map(p => {
      const pTotalDkp = p.items.reduce((acc, i) => acc + (i.currentBid || 0), 0);
      const allDelivered = p.items.every(i => i.delivered);
      const pPendingCount = p.items.filter(i => !i.delivered).length;
      const classObj = CLASSES.find(c => c.value.toLowerCase() === p.classe.toLowerCase()) || CLASSES[0];
      const itemIdsJson = JSON.stringify(p.items.map(i => i.id)).replace(/"/g, '&quot;');

      return `
        <div class="player-card ${allDelivered ? 'all-delivered' : ''}">
          <div class="player-header">
            <div class="player-info">
              <span style="font-size: 26px;">${classObj.icon}</span>
              <div>
                <div style="display: flex; align-items: center; gap: 8px;">
                  <span class="player-nick">${p.nick}</span>
                  <button type="button" class="copy-nick-btn" onclick="copyText('${p.nick}', this)">
                    <span>📋</span> Copiar Nick
                  </button>
                  <span class="badge" style="font-size: 11px;">${p.classe}</span>
                </div>
                <div style="font-size: 12px; color: var(--text-muted); margin-top: 2px;">
                  Discord: <strong>@${p.userTag}</strong> • ID: <code>${p.userId}</code>
                </div>
              </div>
            </div>

            <div style="display: flex; align-items: center; gap: 14px;">
              <div style="text-align: right;">
                <div style="font-size: 11px; color: var(--text-muted); text-transform: uppercase; font-weight: 700;">Total DKP</div>
                <div style="font-size: 18px; font-weight: 800; color: #F1C40F;">${pTotalDkp} DKP</div>
              </div>

              ${allDelivered
                ? `<button type="button" class="item-toggle-btn btn-delivered" onclick="batchDeliverPlayer(${itemIdsJson}, false)" title="Desmarcar todas as entregas deste membro">
                     ✅ Tudo Entregue (Reverter)
                   </button>`
                : `<button type="button" class="item-toggle-btn btn-pending" onclick="batchDeliverPlayer(${itemIdsJson}, true)" style="font-size: 13px; padding: 8px 16px;">
                     🚀 Entregar Todos (${pPendingCount})
                   </button>`
              }
            </div>
          </div>

          <div class="delivery-items-list">
            ${p.items.map(item => `
              <div class="delivery-item-row ${item.delivered ? 'delivered' : ''}">
                <div style="display: flex; align-items: center; gap: 12px;">
                  ${item.imageUrl ? `<img src="${item.imageUrl}" style="width: 36px; height: 36px; border-radius: 6px; object-fit: contain; background: #0B0D13; border: 1px solid rgba(255,255,255,0.08);" loading="lazy">` : `<span style="font-size: 20px;">🗡️</span>`}
                  <div>
                    <strong style="color: #FFF; font-size: 14px;">${item.itemName}</strong>
                    <div style="font-size: 11px; color: var(--text-muted);">
                      Lance Vencedor: <strong style="color: #F1C40F;">${item.currentBid} DKP</strong>
                      ${item.status === 'active' ? '• <span style="color:#2ECC71;">🟢 Leilão Ativo</span>' : '• <span style="color:#8E9297;">🏁 Encerrado</span>'}
                      ${item.delivered && item.deliveredAt ? `• Entregue em ${new Date(item.deliveredAt).toLocaleTimeString()}` : ''}
                    </div>
                  </div>
                </div>

                <div>
                  <button type="button" class="item-toggle-btn ${item.delivered ? 'btn-delivered' : 'btn-pending'}" onclick="toggleDelivery('${item.id}', ${item.delivered})">
                    ${item.delivered ? '✅ Entregue' : '⏳ Marcar Entregue'}
                  </button>
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      `;
    }).join('');

  } else {
    // VISÃO EM LISTA DE ITENS
    container.innerHTML = `
      <div style="display: flex; flex-direction: column; gap: 10px;">
        ${items.map(item => `
          <div class="delivery-item-row ${item.delivered ? 'delivered' : ''}" style="padding: 14px 18px;">
            <div style="display: flex; align-items: center; gap: 14px; flex: 1;">
              ${item.imageUrl ? `<img src="${item.imageUrl}" style="width: 44px; height: 44px; border-radius: 8px; object-fit: contain; background: #0B0D13; border: 1px solid rgba(255,255,255,0.08);" loading="lazy">` : `<span style="font-size: 24px;">🗡️</span>`}
              <div>
                <div style="font-size: 15px; font-weight: 700; color: #FFF;">${item.itemName}</div>
                <div style="font-size: 12px; color: var(--text-muted); margin-top: 3px;">
                  Ganhador: <strong style="color:#FFF;">${item.highestBidderNick}</strong> (@${item.highestBidderTag}) •
                  Classe: <strong>${item.highestBidderClass}</strong> •
                  Lance: <strong style="color:#F1C40F;">${item.currentBid} DKP</strong>
                  ${item.status === 'active' ? '• <span style="color:#2ECC71;">🟢 Ativo</span>' : '• <span style="color:#8E9297;">🏁 Encerrado</span>'}
                </div>
              </div>
            </div>

            <div style="display: flex; align-items: center; gap: 10px;">
              <button type="button" class="copy-nick-btn" onclick="copyText('${item.highestBidderNick}', this)">
                <span>📋</span> Copiar Nick
              </button>
              <button type="button" class="item-toggle-btn ${item.delivered ? 'btn-delivered' : 'btn-pending'}" onclick="toggleDelivery('${item.id}', ${item.delivered})">
                ${item.delivered ? '✅ Entregue' : '⏳ Marcar Entregue'}
              </button>
            </div>
          </div>
        `).join('')}
      </div>
    `;
  }
}

function onRefreshIntervalChange() {
  const select = document.getElementById('autoRefreshIntervalSelect');
  refreshIntervalSeconds = parseInt(select.value, 10);
  secondsUntilRefresh = refreshIntervalSeconds;
  updateRefreshTimerBadge();
}

function updateRefreshTimerBadge() {
  const badge = document.getElementById('refreshTimerBadge');
  const text = document.getElementById('refreshTimerText');
  if (!badge || !text) return;

  if (refreshIntervalSeconds === 0) {
    badge.classList.add('paused');
    text.textContent = 'Auto-Refresh Pausado';
  } else {
    badge.classList.remove('paused');
    text.textContent = `Atualiza em ${secondsUntilRefresh}s`;
  }
}

function onFilterChange() {
  currentPage = 1;
  lastRenderSignature = '';
  renderActiveAuctions();
}

function onPageSizeChange(newSize) {
  pageSize = parseInt(newSize, 10);
  currentPage = 1;
  lastRenderSignature = '';
  renderActiveAuctions();
}

function goToPage(page) {
  currentPage = page;
  lastRenderSignature = '';
  renderActiveAuctions();
  const container = document.getElementById('activeTabContent');
  if (container) {
    container.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

async function fetchActiveAuctions(manual = false) {
  if (isFetchingAuctions) return;
  isFetchingAuctions = true;

  const refreshBtn = document.getElementById('btnManualRefresh');
  if (manual && refreshBtn) {
    refreshBtn.disabled = true;
    refreshBtn.innerHTML = '<span>⏳</span> Buscando...';
  }

  try {
    const res = await fetch('/api/auctions/active');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data.guildId) serverGuildId = data.guildId;
    activeAuctionsData = data.active || [];
    document.getElementById('activeBadgeCount').textContent = activeAuctionsData.length;
    renderActiveAuctions();
    if (manual) showToast('Lista de leilões ativos atualizada!', '🔄');
  } catch (err) {
    console.error('Erro ao buscar leilões ativos:', err);
    if (manual) showToast('Falha ao atualizar leilões', '❌');
  } finally {
    isFetchingAuctions = false;
    secondsUntilRefresh = refreshIntervalSeconds;
    updateRefreshTimerBadge();
    if (manual && refreshBtn) {
      refreshBtn.disabled = false;
      refreshBtn.innerHTML = '<span>🔄</span> Atualizar Agora';
    }
  }
}

function getFilteredActiveAuctions() {
  const hideNoBids = document.getElementById('filterHideNoBids')?.checked || false;
  const classFilter = document.getElementById('filterClassActive')?.value || 'all';
  const searchText = (document.getElementById('filterSearchActive')?.value || '').toLowerCase().trim();

  let filtered = activeAuctionsData.slice();

  // FILTRO: Busca por texto
  if (searchText) {
    filtered = filtered.filter(a => (a.itemName || '').toLowerCase().includes(searchText));
  }

  // FILTRO: Ocultar sem lances
  if (hideNoBids) {
    filtered = filtered.filter(a => a.currentBid > 0 && a.highestBidderId);
  }

  // FILTRO: Classe
  if (classFilter !== 'all') {
    const normFilter = classFilter.toLowerCase().trim();
    filtered = filtered.filter(a => {
      const itemClass = (a.targetClass || 'Livre').toLowerCase().trim();
      if (normFilter === 'livre') return true;
      return itemClass === normFilter || itemClass === 'livre';
    });
  }

  return filtered;
}

function renderPagination(totalItems) {
  const topBar = document.getElementById('activePaginationTop');
  const bottomBar = document.getElementById('activePaginationBottom');

  if (totalItems <= 0) {
    if (topBar) topBar.style.display = 'none';
    if (bottomBar) bottomBar.style.display = 'none';
    return;
  }

  const effectivePageSize = pageSize === 9999 ? totalItems : pageSize;
  const totalPages = Math.max(1, Math.ceil(totalItems / effectivePageSize));
  if (currentPage > totalPages) currentPage = totalPages;

  const startIdx = (currentPage - 1) * effectivePageSize + 1;
  const endIdx = Math.min(totalItems, currentPage * effectivePageSize);

  const html = `
    <div class="pagination-info">
      Exibindo <strong>${startIdx}–${endIdx}</strong> de <strong>${totalItems}</strong> leilões ativos
    </div>
    <div class="pagination-controls">
      <button type="button" class="page-btn" onclick="goToPage(1)" ${currentPage <= 1 ? 'disabled' : ''} title="Primeira Página">«</button>
      <button type="button" class="page-btn" onclick="goToPage(${currentPage - 1})" ${currentPage <= 1 ? 'disabled' : ''} title="Página Anterior">‹ Ant</button>
      <span class="page-current-indicator">Página ${currentPage} de ${totalPages}</span>
      <button type="button" class="page-btn" onclick="goToPage(${currentPage + 1})" ${currentPage >= totalPages ? 'disabled' : ''} title="Próxima Página">Próx ›</button>
      <button type="button" class="page-btn" onclick="goToPage(${totalPages})" ${currentPage >= totalPages ? 'disabled' : ''} title="Última Página">»</button>
    </div>
    <div class="page-size-selector">
      <span>Itens por pág:</span>
      <select class="filter-select" onchange="onPageSizeChange(this.value)" style="padding: 4px 8px; font-size: 12px;">
        <option value="12" ${pageSize === 12 ? 'selected' : ''}>12</option>
        <option value="24" ${pageSize === 24 ? 'selected' : ''}>24</option>
        <option value="48" ${pageSize === 48 ? 'selected' : ''}>48</option>
        <option value="9999" ${pageSize === 9999 ? 'selected' : ''}>Todos (${totalItems})</option>
      </select>
    </div>
  `;

  if (topBar) {
    topBar.innerHTML = html;
    topBar.style.display = 'flex';
  }
  if (bottomBar) {
    bottomBar.innerHTML = html;
    bottomBar.style.display = 'flex';
  }
}

function renderActiveAuctions() {
  const container = document.getElementById('activeItemsGrid');
  const emptyState = document.getElementById('activeEmptyState');
  if (!container) return;

  const filtered = getFilteredActiveAuctions();
  renderPagination(filtered.length);

  if (filtered.length === 0) {
    container.innerHTML = '';
    lastRenderSignature = '';
    if (emptyState) emptyState.style.display = 'block';
    return;
  }

  if (emptyState) emptyState.style.display = 'none';

  const effectivePageSize = pageSize === 9999 ? filtered.length : pageSize;
  const totalPages = Math.max(1, Math.ceil(filtered.length / effectivePageSize));
  if (currentPage > totalPages) currentPage = totalPages;

  const startIdx = (currentPage - 1) * effectivePageSize;
  const pageItems = filtered.slice(startIdx, startIdx + effectivePageSize);

  // Assinatura da página atual para evitar recriar elementos DOM se nada relevante mudou
  const newSignature = `${currentPage}_${pageSize}_` + pageItems.map(a => `${a.id}_${a.currentBid}_${a.highestBidderId}_${a.endsAtTimestamp}`).join('|');

  if (newSignature === lastRenderSignature) {
    // Apenas atualiza texto dos relógios locais
    tickCountdowns();
    return;
  }

  lastRenderSignature = newSignature;
  const now = Date.now();

  container.innerHTML = pageItems.map(a => {
    const hasBid = a.currentBid > 0;
    const msRemaining = Math.max(0, a.endsAtTimestamp - now);
    const mins = Math.floor(msRemaining / 60000);
    const secs = Math.floor((msRemaining % 60000) / 1000);
    const isEnded = msRemaining <= 0;
    const timeStr = isEnded ? 'ENCERRADO' : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

    const classInfo = CLASSES.find(c => c.value.toLowerCase() === (a.targetClass || 'Livre').toLowerCase()) || CLASSES[0];
    const threadUrl = a.channelId ? `https://discord.com/channels/${serverGuildId}/${a.channelId}` : '#';

    return `
      <div class="active-card ${hasBid ? 'has-bid' : ''}" data-auction-id="${a.id}">
        <div class="active-card-top">
          <h3 class="active-title" title="${a.itemName}">${a.itemName}</h3>
          <span class="badge" style="font-size: 11px;">${classInfo.icon} ${a.targetClass || 'Livre'}</span>
        </div>

        <div class="active-preview-wrap">
          ${a.imageUrl ? `<img src="${a.imageUrl}" alt="${a.itemName}" loading="lazy">` : `<span style="color: var(--text-muted); font-size: 13px;">Sem imagem</span>`}
        </div>

        <div class="active-bid-status ${hasBid ? 'with-bid' : ''}">
          <div>
            <div style="font-size: 11px; color: var(--text-muted); text-transform: uppercase; font-weight: 700;">
              ${hasBid ? '👑 Maior Lance' : '💰 Lance Mínimo'}
            </div>
            <div class="bid-highlight-val">
              ${hasBid ? `${a.currentBid} DKP` : `${a.minBid} DKP`}
            </div>
          </div>
          <div style="text-align: right;">
            ${hasBid
              ? `<div class="bid-highlight-user">
                   <div style="display: inline-flex; align-items: center; gap: 5px;">
                     <strong style="color: #FFF;">${a.highestBidderNick || a.highestBidderTag || 'Membro'}</strong>
                     <button type="button" class="copy-nick-btn" onclick="copyText('${a.highestBidderNick || a.highestBidderTag || ''}', this)" title="Copiar Nick In-game" style="padding: 2px 6px; font-size: 11px;">📋</button>
                   </div>
                   <div style="font-size: 11px; color: var(--text-muted); margin-top: 1px;">(@${a.highestBidderTag || 'Membro'})</div>
                 </div>`
              : `<span class="badge" style="background: rgba(255,255,255,0.06); font-size: 11px;">💤 Sem Lances</span>`
            }
          </div>
        </div>

        <div class="active-card-footer">
          <div class="active-countdown" data-ends="${a.endsAtTimestamp}" style="${isEnded ? 'color: var(--danger);' : ''}">
            <span>⏱️</span> <strong class="active-countdown-val">${timeStr}</strong> <span class="active-countdown-suffix">${isEnded ? '' : 'restante'}</span>
          </div>
          <a href="${threadUrl}" target="_blank" class="btn-open-thread">
            <span>💬</span> Tópico no Discord
          </a>
        </div>
      </div>
    `;
  }).join('');
}

// Atualiza contadores numéricos de tempo diretamente no DOM sem recriar elementos nem imagens
function tickCountdowns() {
  const now = Date.now();
  const elements = document.querySelectorAll('.active-countdown[data-ends]');
  elements.forEach(el => {
    const ends = parseInt(el.getAttribute('data-ends') || '0', 10);
    const ms = Math.max(0, ends - now);
    const valEl = el.querySelector('.active-countdown-val');
    const suffixEl = el.querySelector('.active-countdown-suffix');
    if (valEl) {
      if (ms <= 0) {
        valEl.textContent = 'ENCERRADO';
        el.style.color = 'var(--danger)';
        if (suffixEl) suffixEl.textContent = '';
      } else {
        const mins = Math.floor(ms / 60000);
        const secs = Math.floor((ms % 60000) / 1000);
        valEl.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
        if (suffixEl) suffixEl.textContent = 'restante';
      }
    }
  });
}

// Ciclo único controlado por segundo:
// 1. Atualiza visualmente os relógios dos cards exibidos (sem reload de imagem)
// 2. Controla o timer de auto-refresh para buscar a API no tempo definido
setInterval(() => {
  if (currentTab !== 'active') return;

  // Atualiza texto dos contadores regressivos na tela
  tickCountdowns();

  // Controla o timer de requisição da API
  if (refreshIntervalSeconds > 0) {
    secondsUntilRefresh--;
    updateRefreshTimerBadge();

    if (secondsUntilRefresh <= 0) {
      secondsUntilRefresh = refreshIntervalSeconds;
      fetchActiveAuctions();
    }
  }
}, 1000);
