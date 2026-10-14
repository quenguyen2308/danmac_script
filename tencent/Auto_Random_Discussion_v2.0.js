// ==UserScript==
// @name         Auto Random Discussion v2.0
// @namespace    que.autotools
// @version      2.0
// @description  Random 2-5 phut gui 1 dong text (lay tu file txt) vao o thao luan/comment
// @match        https://v.qq.com/*
// @grant        GM_xmlhttpRequest
// @connect      gist.githubusercontent.com
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  const MIN_MS = 2 * 60 * 1000;
  const MAX_MS = 5 * 60 * 1000;

  const SELECTORS = {
    loginBtn: '.at-feed-stream-post__login',
    wrapper: '.at-feed-stream-post__textarea',
    submitBtn: '[dt-eid="publish_btn"]',
  };

  // ====== CẤU HÌNH LINK FILE TEXT (DẠNG RAW) ======
  //const TEXT_URL = 'https://drive.google.com/uc?export=download&id=1SrHi4cn4VPYI1vzyAJk47yC1kEz24hnf';
  // ====== CẤU HÌNH LINK FILE TEXT ======
  const TEXT_URL = 'https://gist.githubusercontent.com/quenn2308/9689c2d86251d8fc2658d7f6e1d2a220/raw/gistfile1.txt';
  // ==================================================

  let episodeData = {}; // Cấu trúc: { "1": ["câu a", "câu b"], "2": ["câu c"] }
  let running = true;
  let timer = null;
  let currentEpisode = null;
  // Bộ đếm số lần chạy (executeCycle) kể từ lần chuyển tập gần nhất
  let runCount = 0;

  // Hàm lấy số tập từ URL hoặc tiêu đề trang
  function getCurrentEpisode() {
    // 1. Thử regex tìm số tập từ title (VD: 莫离 第02集, 莫离02集, Tập 2)
    const titleMatch = document.title.match(/(?:第\s*|tập\s*|ep\s*)?(\d+)\s*(?:集|话)?/i);
    if (titleMatch) return parseInt(titleMatch[1], 10).toString();

    // 2. Thử URL cover (VD: /x/cover/.../vid.html)
    const urlMatch = location.pathname.match(/\/x\/cover\/[^/]+\/([^/.]+)/);
    if (urlMatch) return urlMatch[1];

    return null;
  }

  // Hàm tải và parse dữ liệu từ gist/url
  function fetchLines() {
    return new Promise((resolve) => {
      GM_xmlhttpRequest({
        method: 'GET',
        url: TEXT_URL,
        onload: function(response) {
          try {
            const lines = (response.responseText || '').split(/\r?\n/);
            const data = {};

            for (let i = 0; i < lines.length; i++) {
              const line = lines[i];
              const separatorIndex = line.indexOf(':');
              if (separatorIndex !== -1) {
                const ep = line.substring(0, separatorIndex).trim();
                const text = line.substring(separatorIndex + 1).trim();

                if (!data[ep]) data[ep] = [];
                if (text.length > 0) data[ep].push(text);
              }
            }
            episodeData = data;
            log('Data đã load theo tập:', Object.keys(episodeData).length, 'tập');
            resolve(true);
          } catch (err) {
            log('Lỗi parse data text:', err);
            resolve(false);
          }
        },
        onerror: function(err) {
          log('Lỗi fetchLines:', err);
          resolve(false);
        }
      });
    });
  }

  function log(...args) {
    console.log('[AutoDiscuss]', ...args);
  }

  function randRange(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  function setNativeValue(element, value) {
    const proto = Object.getPrototypeOf(element);
    const valSetter = Object.getOwnPropertyDescriptor(proto, 'value')?.set ||
                      Object.getOwnPropertyDescriptor(element, 'value')?.set;
    if (valSetter) {
      valSetter.call(element, value);
    } else {
      element.value = value;
    }
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function setContentEditable(element, value) {
    element.focus();
    try {
      document.execCommand('selectAll', false, null);
      document.execCommand('insertText', false, value);
    } catch (e) {
      element.textContent = value;
    }
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
  }

  // Thực hiện thao tác nhập và gửi
  async function sendOne() {
    if (!currentEpisode) {
      currentEpisode = getCurrentEpisode();
      if (!currentEpisode) return;
    }
    const availableTexts = episodeData[currentEpisode];

    if (!availableTexts || availableTexts.length === 0) {
      log(`Không tìm thấy bình luận cho tập ${currentEpisode}`);
      return;
    }

    // Random trong list của tập đó
    const text = availableTexts[Math.floor(Math.random() * availableTexts.length)];
    if (!text) return;

    const wrapper = document.querySelector(SELECTORS.wrapper);
    if (!wrapper) {
      log('Không tìm thấy wrapper textarea');
      return;
    }

    const input =
      wrapper.querySelector('textarea') ||
      wrapper.querySelector('[contenteditable="true"]') ||
      (wrapper.getAttribute('contenteditable') === 'true' ? wrapper : null);

    if (!input) {
      log('Không tìm thấy ô nhập liệu bên trong wrapper');
      return;
    }

    if (input.tagName === 'TEXTAREA' || input.tagName === 'INPUT') {
      setNativeValue(input, text);
    } else {
      setContentEditable(input, text);
    }

    // Đợi một chút để UI nhận diện nội dung
    await new Promise((r) => setTimeout(r, 600));

    const btn = document.querySelector(SELECTORS.submitBtn);
    if (btn) {
      btn.click();
      log('💕💕💕 Đã gửi:', text);
      runCount++;
    } else {
      log('Không tìm thấy nút gửi');
    }
  }

  // --- Hàm kiểm tra chuyển tập ---
  function checkEpisodeChange() {
    const newEp = getCurrentEpisode();
    if (newEp && newEp !== currentEpisode) {
      log(`Phát hiện chuyển tập: ${currentEpisode} -> ${newEp}`);
      if (currentEpisode !== null && runCount > 0) {
        addLogLine(currentEpisode, runCount);
      }
      currentEpisode = newEp;
      runCount = 0; // reset bộ đếm cho tập mới
    }
  }

  // Chu kỳ chạy logic (Click mở khung -> Chờ UI -> Nhập -> Gửi -> Lên lịch tiếp)
  async function executeCycle() {
    if (!running) return;
    checkEpisodeChange();

    // 1. Kích hoạt khung chat nếu có nút login/expand
    const loginBtn = document.querySelector(SELECTORS.loginBtn);
    if (loginBtn) {
      loginBtn.click();
      // Đợi UI bung ra
      await new Promise((r) => setTimeout(r, 4000));
    }

    // 2. Chèn và gửi text
    await sendOne();

    // 3. Đặt lịch cho lần tiếp theo
    scheduleNext();
  }

  // Đặt lịch
  function scheduleNext() {
    if (!running) return;
    if (timer) clearTimeout(timer);
    
    const delay = randRange(MIN_MS, MAX_MS);
    log(`Lượt kế tiếp sau ${(delay / 1000).toFixed(0)} giây`);
    
    timer = setTimeout(executeCycle, delay);
  }

  function setRunning(value) {
    running = value;
    updateButtonUI();
    if (running) {
      log('Bật auto gửi discussion');
      scheduleNext();
    } else {
      log('Tắt auto gửi discussion');
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    }
  }

  function toggleRunning() {
    setRunning(!running);
  }

  // ====== Nút nổi (floating button) On/Off ======
  let toggleBtn = null;

  function createToggleButton() {
    if (document.getElementById('auto-discussion-toggle-btn')) {
      toggleBtn = document.getElementById('auto-discussion-toggle-btn');
      return;
    }
    toggleBtn = document.createElement('button');
    toggleBtn.id = 'auto-discussion-toggle-btn';
    Object.assign(toggleBtn.style, {
      position: 'fixed',
      bottom: '24px',
      right: '24px',
      zIndex: '999999',
      padding: '10px 16px',
      borderRadius: '20px',
      border: 'none',
      fontSize: '13px',
      fontWeight: 'bold',
      color: '#fff',
      cursor: 'pointer',
      boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
      transition: 'background-color 0.2s ease',
    });
    toggleBtn.addEventListener('click', toggleRunning);
    document.body.appendChild(toggleBtn);
    updateButtonUI();
  }

  function updateButtonUI() {
    if (!toggleBtn) return;
    if (running) {
      toggleBtn.textContent = '🟢 Auto Discussion: ON';
      toggleBtn.style.backgroundColor = '#2ecc71';
    } else {
      toggleBtn.textContent = '⚪ Auto Discussion: OFF';
      toggleBtn.style.backgroundColor = '#888';
    }
  }

  // ====== Panel log số tập / số lần chạy ======
  let logPanel = null;
  let logList = null;
  const LOG_ROW_HEIGHT = 30; // px
  const LOG_MAX_LINES = 8;
  const PANEL_WIDTH = 200;

  function injectPanelStyles() {
    if (document.getElementById('auto-log-panel-styles')) return;
    const style = document.createElement('style');
    style.id = 'auto-log-panel-styles';
    style.textContent = `
      #auto-log-panel {
        position: fixed;
        bottom: 200px;
        right: 20px;
        z-index: 999999;
        width: ${PANEL_WIDTH}px;
        background: linear-gradient(180deg, rgba(28,28,32,0.92), rgba(18,18,22,0.92));
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
        border: 1px solid rgba(255,255,255,0.08);
        border-radius: 14px;
        box-shadow: 0 8px 24px rgba(0,0,0,0.35), 0 0 0 1px rgba(255,255,255,0.02);
        overflow: hidden;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        color: #7ec7d8;
      }
      #auto-log-panel .alp-header {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        padding: 8px 12px;
        font-size: 13px;
        font-weight: 600;
        letter-spacing: 0.3px;
        color: #7ec7d8;
        text-transform: uppercase;
        border-bottom: 1px solid rgba(255,255,255,0.07);
        user-select: none;
      }
      #auto-log-panel .alp-list {
        max-height: ${LOG_ROW_HEIGHT * LOG_MAX_LINES}px;
        overflow-y: auto;
        scrollbar-width: thin;
        scrollbar-color: rgba(255,255,255,0.25) transparent;
      }
      #auto-log-panel .alp-list::-webkit-scrollbar {
        width: 5px;
      }
      #auto-log-panel .alp-list::-webkit-scrollbar-thumb {
        background: rgba(255,255,255,0.2);
        border-radius: 3px;
      }
      #auto-log-panel .alp-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        height: ${LOG_ROW_HEIGHT}px;
        padding: 0 12px;
        font-size: 12px;
        border-bottom: 1px solid rgba(255,255,255,0.05);
        animation: alp-fade-in 0.25s ease;
      }
      #auto-log-panel .alp-row:last-child {
        border-bottom: none;
      }
      #auto-log-panel .alp-ep {
        color: #7ec7d8;
        font-weight: 500;
      }
      #auto-log-panel .alp-count {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-width: 26px;
        padding: 2px 8px;
        border-radius: 999px;
        background: rgba(46,204,113,0.15);
        color: #7ec7d8;
        font-size: 12px;
        font-weight: 700;
      }
      #auto-log-panel .alp-empty {
        padding: 14px 12px;
        font-size: 12px;
        font-style: italic;
        color: #7ec7d8;
        text-align: center;
        font-weight: 700;
      }
      @keyframes alp-fade-in {
        from { opacity: 0; transform: translateY(4px); }
        to { opacity: 1; transform: translateY(0); }
      }
    `;
    document.head.appendChild(style);
  }

  function createLogPanel() {
    if (document.getElementById('auto-log-panel')) {
      logPanel = document.getElementById('auto-log-panel');
      logList = logPanel.querySelector('.alp-list');
      return;
    }

    injectPanelStyles();

    logPanel = document.createElement('div');
    logPanel.id = 'auto-log-panel';

    const header = document.createElement('div');
    header.className = 'alp-header';
    header.textContent = '🎨 DISCUSS LOGS 🎨';
    logPanel.appendChild(header);

    logList = document.createElement('div');
    logList.className = 'alp-list';
    logPanel.appendChild(logList);

    renderEmptyState();
    document.body.appendChild(logPanel);
  }

  function renderEmptyState() {
    if (!logList) return;
    logList.textContent = '';
    const empty = document.createElement('div');
    empty.className = 'alp-empty';
    empty.textContent = 'Chưa có dữ liệu';
    logList.appendChild(empty);
  }

  function addLogLine(episode, count) {
    if (!logPanel || !logList) return;

    const emptyEl = logList.querySelector('.alp-empty');
    if (emptyEl) emptyEl.remove();

    // Giới hạn số dòng DOM để chống phình ram
    while (logList.children.length >= 50) {
      logList.removeChild(logList.firstChild);
    }

    const row = document.createElement('div');
    row.className = 'alp-row';

    const epEl = document.createElement('span');
    epEl.className = 'alp-ep';
    epEl.textContent = `🚀 Tập ${episode}`;

    const countEl = document.createElement('span');
    countEl.className = 'alp-count';
    countEl.textContent = String(count);

    row.appendChild(epEl);
    row.appendChild(countEl);
    logList.appendChild(row);

    logList.scrollTop = logList.scrollHeight;
  }

  function initButtonWhenReady() {
    if (document.body) {
      createToggleButton();
      createLogPanel();
    } else {
      setTimeout(initButtonWhenReady, 200);
    }
  }

  // Khởi động
  async function init() {
    initButtonWhenReady();
    currentEpisode = getCurrentEpisode();

    // Tải text từ file trước khi bắt đầu vòng lặp
    const hasLines = await fetchLines();

    if (hasLines && running) {
      log('Tải dữ liệu thành công, chuẩn bị lượt chạy đầu tiên...');
      setTimeout(executeCycle, 5000);
    }
  }

  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    setTimeout(init, 2000);
  } else {
    window.addEventListener('load', () => setTimeout(init, 2000), { once: true });
  }
})();