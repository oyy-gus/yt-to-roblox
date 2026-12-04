const STATE_KEY = 'robloxAutoAppealState';
const APPEALS_URL = 'https://www.roblox.com/report-appeals#/';

const statusBadge = document.getElementById('statusBadge');
const notOnPageWarning = document.getElementById('notOnPageWarning');
const openAppealsBtn = document.getElementById('openAppealsBtn');
const appealedCountEl = document.getElementById('appealedCount');
const skippedCountEl = document.getElementById('skippedCount');
const errorCountEl = document.getElementById('errorCount');
const statusMessageEl = document.getElementById('statusMessage');
const currentInfoEl = document.getElementById('currentInfo');
const currentItemEl = document.getElementById('currentItem');
const currentReasonEl = document.getElementById('currentReason');
const includeOlderEl = document.getElementById('includeOlder');
const delayMsEl = document.getElementById('delayMs');
const startBtn = document.getElementById('startBtn');
const stopBtn = document.getElementById('stopBtn');

let activeTabId = null;
let isOnAppealsPage = false;

const STATUS_LABELS = {
  idle: ['Siap', 'badge-idle'],
  running: ['Berjalan', 'badge-running'],
  captcha: ['CAPTCHA', 'badge-captcha'],
  completed: ['Selesai', 'badge-completed'],
  stopped: ['Berhenti', 'badge-stopped'],
  error: ['Error', 'badge-error']
};

function renderState(s) {
  if (!s) return;
  const [label, cls] = STATUS_LABELS[s.status] || STATUS_LABELS.idle;
  statusBadge.textContent = label;
  statusBadge.className = `badge ${cls}`;

  appealedCountEl.textContent = String(s.appealedCount ?? 0);
  skippedCountEl.textContent = String(s.skippedCount ?? 0);
  errorCountEl.textContent = String(s.errorCount ?? 0);
  statusMessageEl.textContent = s.message || 'Siap dijalankan.';

  if (s.currentItem) {
    currentInfoEl.classList.remove('hidden');
    currentItemEl.textContent = s.currentItem;
    currentReasonEl.textContent = s.currentReason || '-';
  } else {
    currentInfoEl.classList.add('hidden');
  }

  const running = s.status === 'running';
  startBtn.classList.toggle('hidden', running);
  stopBtn.classList.toggle('hidden', !running);
  startBtn.disabled = !isOnAppealsPage;
}

async function init() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  activeTabId = tab?.id || null;
  isOnAppealsPage = Boolean(tab?.url && tab.url.startsWith('https://www.roblox.com/report-appeals'));

  notOnPageWarning.classList.toggle('hidden', isOnAppealsPage);
  startBtn.disabled = !isOnAppealsPage;

  if (isOnAppealsPage && activeTabId) {
    chrome.tabs.sendMessage(activeTabId, { type: 'GET_STATE' }, (resp) => {
      if (!chrome.runtime.lastError && resp?.state) {
        renderState(resp.state);
      }
    });
  } else {
    chrome.storage.local.get([STATE_KEY], (res) => {
      if (res?.[STATE_KEY]) renderState(res[STATE_KEY]);
    });
  }
}

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'local' && changes[STATE_KEY]?.newValue) {
    renderState(changes[STATE_KEY].newValue);
  }
});

openAppealsBtn.addEventListener('click', () => {
  if (activeTabId) {
    chrome.tabs.update(activeTabId, { url: APPEALS_URL });
  } else {
    chrome.tabs.create({ url: APPEALS_URL });
  }
  window.close();
});

startBtn.addEventListener('click', () => {
  if (!activeTabId || !isOnAppealsPage) return;
  chrome.tabs.sendMessage(
    activeTabId,
    {
      type: 'START_AUTO_APPEAL',
      options: {
        includeOlder: includeOlderEl.checked,
        delayMs: Number(delayMsEl.value) || 1200
      }
    },
    () => {
      if (chrome.runtime.lastError) {
        statusMessageEl.textContent = 'Muat ulang (Refresh) halaman Roblox Appeals dulu, lalu coba lagi.';
      }
    }
  );
});

stopBtn.addEventListener('click', () => {
  if (!activeTabId) return;
  chrome.tabs.sendMessage(activeTabId, { type: 'STOP_AUTO_APPEAL' });
});

init();
