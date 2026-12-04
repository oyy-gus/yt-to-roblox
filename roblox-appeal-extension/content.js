(() => {
  const STATE_KEY = 'robloxAutoAppealState';

  let isRunning = false;
  let stopRequested = false;

  let state = {
    status: 'idle',
    appealedCount: 0,
    skippedCount: 0,
    errorCount: 0,
    currentItem: '',
    currentReason: '',
    message: 'Siap dijalankan di halaman Violations & Appeals.'
  };

  function saveState(partial = {}) {
    state = { ...state, ...partial, updatedAt: Date.now() };
    try {
      chrome.storage.local.set({ [STATE_KEY]: state });
    } catch {}
    renderFloatingBadge();
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function waitFor(fn, timeoutMs = 8000, intervalMs = 150) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (stopRequested) return null;
      const result = fn();
      if (result) return result;
      await sleep(intervalMs);
    }
    return null;
  }

  function isElementVisible(el) {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function hasCaptchaVisible() {
    const captchaSelectors = [
      'iframe[src*="arkoselabs"]',
      'iframe[src*="funcaptcha"]',
      'iframe[src*="hcaptcha"]',
      'iframe[src*="recaptcha"]',
      '[data-testid*="captcha"]',
      '#arkose-challenge'
    ];
    return captchaSelectors.some((sel) => {
      const el = document.querySelector(sel);
      return isElementVisible(el);
    });
  }

  function setReactTextareaValue(textarea, value) {
    const descriptor = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value');
    if (descriptor && descriptor.set) {
      descriptor.set.call(textarea, value);
    } else {
      textarea.value = value;
    }
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    textarea.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function findButtonByText(root, exactText) {
    const buttons = Array.from((root || document).querySelectorAll('button'));
    return buttons.find((btn) => (btn.innerText || '').trim().toLowerCase() === exactText.toLowerCase()) || null;
  }

  function findLoadOlderButton() {
    const main = document.querySelector('main') || document;
    const buttons = Array.from(main.querySelectorAll('button'));
    return buttons.find((btn) => (btn.innerText || '').toLowerCase().includes('load older violations')) || null;
  }

  function findDialogByHeading(headingText) {
    const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'));
    return dialogs.find((d) => (d.innerText || '').toLowerCase().includes(headingText.toLowerCase())) || null;
  }

  function getAppealableLinks(attemptedIds) {
    const links = Array.from(document.querySelectorAll('a[href^="#/v/"]'));
    return links.filter((link) => {
      const href = link.getAttribute('href') || '';
      if (!href || attemptedIds.has(href)) return false;
      const text = (link.innerText || '').toLowerCase();
      return text.includes('see details');
    });
  }

  function extractReasonText() {
    const whatHappened = document.querySelector('[data-testid="what-happened"] p');
    if (whatHappened && whatHappened.innerText.trim()) {
      return whatHappened.innerText.trim();
    }
    const detailsMain = document.querySelector('[data-testid="ViolationDetails-Main"]');
    if (detailsMain) {
      const match = (detailsMain.innerText || '').match(/Reason:\s*\n?\s*([^\n]+)/i);
      if (match && match[1]) return match[1].trim();
    }
    return '';
  }

  function extractAssetName() {
    const detailsMain = document.querySelector('[data-testid="ViolationDetails-Main"]');
    if (detailsMain) {
      const match = (detailsMain.innerText || '').match(/Asset Name:\s*\n?\s*([^\n]+)/i);
      if (match && match[1]) return match[1].trim();
    }
    return '';
  }

  async function goBackToList() {
    const backBtn = document.querySelector('[data-testid="back-button"]') || findButtonByText(document, 'Back');
    if (backBtn) {
      backBtn.click();
    } else {
      window.location.hash = '#/';
    }
    await waitFor(() => document.querySelector('a[href^="#/v/"]') || findLoadOlderButton(), 6000);
    await sleep(300);
  }

  async function runAutoAppeal({ includeOlder = true, delayMs = 1200 } = {}) {
    if (isRunning) return;
    isRunning = true;
    stopRequested = false;

    const attemptedIds = new Set();
    let appealedCount = 0;
    let skippedCount = 0;
    let errorCount = 0;

    saveState({
      status: 'running',
      appealedCount: 0,
      skippedCount: 0,
      errorCount: 0,
      currentItem: '',
      currentReason: '',
      message: 'Memulai pemindaian daftar Violations & Appeals...'
    });

    try {

      if (window.location.hash.includes('/v/')) {
        await goBackToList();
      }

      while (!stopRequested) {
        if (hasCaptchaVisible()) {
          saveState({
            status: 'captcha',
            message: 'CAPTCHA terdeteksi! Selesaikan CAPTCHA di halaman, lalu klik Mulai lagi.'
          });
          break;
        }

        await waitFor(() => document.querySelector('a[href^="#/v/"]') || findLoadOlderButton(), 6000);
        if (stopRequested) break;

        let appealable = getAppealableLinks(attemptedIds);


        let loadMoreStuckCount = 0;
        while (appealable.length === 0 && includeOlder && !stopRequested) {
          const loadBtn = findLoadOlderButton();
          if (!loadBtn || loadBtn.disabled) break;

          const prevCount = document.querySelectorAll('a[href^="#/v/"]').length;
          saveState({ message: 'Memuat daftar pelanggaran yang lebih lama...' });
          loadBtn.scrollIntoView({ block: 'center', behavior: 'instant' });
          loadBtn.click();

          await waitFor(() => {
            const nowCount = document.querySelectorAll('a[href^="#/v/"]').length;
            return nowCount > prevCount || !findLoadOlderButton();
          }, 6000);
          await sleep(300);

          const nowCount = document.querySelectorAll('a[href^="#/v/"]').length;
          if (nowCount <= prevCount && findLoadOlderButton()) {
            loadMoreStuckCount++;
            if (loadMoreStuckCount >= 2) break;
          } else {
            loadMoreStuckCount = 0;
          }

          appealable = getAppealableLinks(attemptedIds);
        }

        if (stopRequested) break;

        if (appealable.length === 0) {
          saveState({
            status: 'completed',
            currentItem: '',
            currentReason: '',
            message: `Selesai! ${appealedCount} item berhasil dibanding.`
          });
          break;
        }

        const targetLink = appealable[0];
        const href = targetLink.getAttribute('href') || '';
        attemptedIds.add(href);

        targetLink.scrollIntoView({ block: 'center', behavior: 'instant' });
        targetLink.click();

        const detailsEl = await waitFor(
          () => document.querySelector('[data-testid="ViolationDetails-Main"]'),
          6000
        );
        if (stopRequested) break;

        if (!detailsEl) {
          errorCount++;
          saveState({ errorCount, message: 'Gagal membuka detail item, melewati...' });
          await goBackToList();
          continue;
        }

        await sleep(250);
        const reasonText = extractReasonText();
        const assetName = extractAssetName() || href.replace('#/v/', '');

        saveState({
          currentItem: assetName,
          currentReason: reasonText || '-',
          message: `Memproses: ${assetName}`
        });

        const sendAppealBtn = findButtonByText(document.querySelector('main') || document, 'Send appeal');
        if (!sendAppealBtn) {
          skippedCount++;
          saveState({ skippedCount, message: `Dilewati (tidak ada tombol Send appeal): ${assetName}` });
          await goBackToList();
          continue;
        }

        sendAppealBtn.scrollIntoView({ block: 'center', behavior: 'instant' });
        sendAppealBtn.click();

        const requestDialog = await waitFor(() => findDialogByHeading('Request appeal'), 6000);
        if (stopRequested) break;

        if (!requestDialog) {
          if (hasCaptchaVisible()) {
            saveState({
              status: 'captcha',
              message: 'CAPTCHA terdeteksi! Selesaikan CAPTCHA, lalu klik Mulai lagi.'
            });
            break;
          }
          errorCount++;
          saveState({ errorCount, message: `Modal Request appeal tidak muncul untuk ${assetName}` });
          await goBackToList();
          continue;
        }

        const textarea = requestDialog.querySelector('textarea');
        const appealMsg = window.__robloxAutoAppeal.buildAppealMessage(reasonText);
        if (textarea) {
          setReactTextareaValue(textarea, appealMsg);
          await sleep(150);
        }

        const sendBtn = findButtonByText(requestDialog, 'Send');
        if (!sendBtn) {
          errorCount++;
          saveState({ errorCount, message: `Tombol Send tidak ditemukan untuk ${assetName}` });
          await goBackToList();
          continue;
        }

        sendBtn.click();

        const confirmOrCaptcha = await waitFor(() => {
          if (hasCaptchaVisible()) return 'captcha';
          const okDialog = findDialogByHeading('We received your appeal');
          return okDialog || null;
        }, 10000);

        if (stopRequested) break;

        if (confirmOrCaptcha === 'captcha') {
          saveState({
            status: 'captcha',
            message: 'CAPTCHA muncul saat mengirim banding! Selesaikan CAPTCHA, lalu klik Mulai lagi.'
          });
          break;
        }

        if (!confirmOrCaptcha) {
          const cancelBtn = findButtonByText(requestDialog, 'Cancel');
          if (cancelBtn) {
            cancelBtn.click();
            await sleep(200);
          }
          errorCount++;
          saveState({ errorCount, message: `Konfirmasi gagal muncul untuk ${assetName}` });
          await goBackToList();
          continue;
        }

        const okBtn = findButtonByText(confirmOrCaptcha, 'OK');
        if (okBtn) {
          okBtn.click();
          await sleep(250);
        }

        appealedCount++;
        saveState({
          appealedCount,
          message: `Berhasil mengirim banding (${appealedCount}): ${assetName}`
        });

        await goBackToList();
        await sleep(Math.max(400, Number(delayMs) || 1200));
      }

      if (stopRequested && state.status === 'running') {
        saveState({
          status: 'stopped',
          message: `Dihentikan oleh pengguna. Total dibanding: ${appealedCount}.`
        });
      }
    } catch (err) {
      saveState({
        status: 'error',
        message: `Terjadi error: ${err?.message || String(err)}`
      });
    } finally {
      isRunning = false;
    }
  }

  function renderFloatingBadge() {
    const existing = document.getElementById('roblox-auto-appeal-badge');
    if (state.status === 'idle') {
      if (existing) existing.remove();
      return;
    }

    let badge = existing;
    if (!badge) {
      badge = document.createElement('div');
      badge.id = 'roblox-auto-appeal-badge';
      Object.assign(badge.style, {
        position: 'fixed',
        bottom: '18px',
        right: '18px',
        zIndex: '999999',
        background: '#111827',
        color: '#f9fafb',
        border: '1px solid rgba(255,255,255,0.14)',
        borderRadius: '14px',
        padding: '12px 14px',
        boxShadow: '0 10px 30px rgba(0,0,0,0.45)',
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '12px',
        maxWidth: '300px',
        lineHeight: '1.4'
      });
      document.body.appendChild(badge);
    }

    const statusColors = {
      running: '#10b981',
      captcha: '#f59e0b',
      completed: '#10b981',
      stopped: '#9ca3af',
      error: '#ef4444'
    };

    const dotColor = statusColors[state.status] || '#10b981';
    badge.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:6px;">
        <div style="display:flex;align-items:center;gap:6px;font-weight:700;">
          <span style="width:8px;height:8px;border-radius:999px;background:${dotColor};display:inline-block;"></span>
          <span id="raa-count-text"></span>
        </div>
        ${
          state.status === 'running'
            ? '<button id="raa-stop-btn" style="background:#ef4444;color:#fff;border:none;border-radius:6px;padding:3px 8px;font-size:11px;font-weight:600;cursor:pointer;">Stop</button>'
            : '<button id="raa-close-btn" style="background:rgba(255,255,255,0.12);color:#fff;border:none;border-radius:6px;padding:3px 8px;font-size:11px;cursor:pointer;">Tutup</button>'
        }
      </div>
      <div id="raa-msg-text" style="color:#d1d5db;font-size:11px;word-break:break-word;"></div>
    `;

    const countEl = badge.querySelector('#raa-count-text');
    if (countEl) countEl.textContent = `Auto-Appeal: ${state.appealedCount} terkirim`;
    const msgEl = badge.querySelector('#raa-msg-text');
    if (msgEl) msgEl.textContent = state.message || '';

    const stopBtn = badge.querySelector('#raa-stop-btn');
    if (stopBtn) {
      stopBtn.onclick = () => {
        stopRequested = true;
        saveState({ status: 'stopped', message: 'Menghentikan proses...' });
      };
    }
    const closeBtn = badge.querySelector('#raa-close-btn');
    if (closeBtn) {
      closeBtn.onclick = () => {
        saveState({ status: 'idle', message: 'Siap dijalankan.' });
      };
    }
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === 'START_AUTO_APPEAL') {
      runAutoAppeal(msg.options || {});
      sendResponse({ ok: true });
      return true;
    }
    if (msg?.type === 'STOP_AUTO_APPEAL') {
      stopRequested = true;
      saveState({ status: 'stopped', message: 'Menghentikan proses...' });
      sendResponse({ ok: true });
      return true;
    }
    if (msg?.type === 'GET_STATE') {
      sendResponse({ ok: true, state });
      return true;
    }
    return false;
  });

  // Reset running flag if page was reloaded mid-run
  chrome.storage.local.get([STATE_KEY], (res) => {
    if (res?.[STATE_KEY]?.status === 'running') {
      saveState({ status: 'idle', message: 'Siap dijalankan di halaman Violations & Appeals.' });
    }
  });
})();
