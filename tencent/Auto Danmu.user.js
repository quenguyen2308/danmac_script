// ==UserScript==
// @name         Auto Danmu
// @namespace    http://tampermonkey.net/
// @version      2.1
// @description  Tự động gửi 弹幕 với khoảng cách ngẫu nhiên trên Tencent Video
// @author       You
// @match        https://v.qq.com/x/cover/*
// @match        https://v.qq.com/x/page/*
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  // ===== CẤU HÌNH =====
  const SEND_MIN_MS = 5000;
  const SEND_MAX_MS = 10000;
  const AUTO_START = true;
  const EMOTION = [
      '[YYDSA]',
      '[PTSD]',
      '[一起冲]',
      '[醋~]',
      '[打call了]',
      '[666啊]',
      '[好会~]',
      '[富翁]',
      '[准奏]',
      '[上头-上]',
      '[上头-上]',
      '[撒花N]',
  ];
  const DANMU_LIST = [
  '叶璃超级棒',
  '叶璃宝宝[一起冲]',
  '叶璃宝宝[打call了]',
  '叶璃宝宝',

  // Ngoại hình
  '叶璃好美啊！',
  '叶璃颜值绝了',
  '叶璃真的太好看了',
  '叶璃美得像画里走出来的',
  '叶璃的眼睛好漂亮',
  '叶璃笑起来真好看',
  '叶璃气质绝绝子',
  '叶璃仙女本仙',
  '叶璃美貌无双',
  '叶璃真是倾国倾城',

  // Tính cách
  '叶璃好勇敢',
  '叶璃真的很坚强',
  '叶璃性格太好了',
  '叶璃又聪明又善良',
  '叶璃这个角色写得太好了',
  '叶璃真是太厉害了',
  '叶璃果然不一般',
  '叶璃心地善良',
  '叶璃既温柔又坚定',
  '叶璃这么难还撑着，太不容易了',

  // Diễn xuất
  '白鹿把叶璃演活了',
  '白鹿演技绝了',
  '叶璃这段演技太好哭了',
  '白鹿真的好厉害',
  '叶璃哭戏太有感染力了',
  '白鹿的眼神戏一绝',
  '叶璃每个表情都到位',
  '白鹿诠释叶璃太完美了',
  '叶璃这场戏看哭我了',
  '白鹿为叶璃加分太多',

  // Reaction cảm xúc
  '叶璃太委屈了心疼',
  '叶璃怎么这么惨我哭了',
  '心疼叶璃',
  '叶璃值得被好好爱',
  '叶璃加油！',
  '叶璃一定要幸福',
  '叶璃不许哭',
  '叶璃抱抱',
  '叶璃你最棒',
  '叶璃要开心呀',
/*
  // CP với 墨修尧
  '叶璃和定王太配了',
  '叶璃配得上最好的',
  '定王要好好珍惜叶璃',
  '叶璃遇到定王真好',
  '叶璃被爱的样子好美',
  '叶璃和定王绝配',
  '定王配不上叶璃',
  '叶璃值得被宠着',
  '叶璃眼里有光',
  '叶璃和定王我磕到了',
*/
  // Trang phục / tạo hình
  '叶璃这套造型太美了',
  '叶璃的古装真好看',
  '叶璃这件衣服绝了',
  '叶璃的发型好精致',
  '叶璃的妆容太美',
  '叶璃这个造型是神仙',
  '叶璃穿什么都好看',
  '叶璃古装美到窒息',
  '叶璃的头饰好漂亮',
  '叶璃这个配色绝了',

  // Cảnh hành động / trí tuệ
  '叶璃好聪明',
  '叶璃这招妙啊',
  '叶璃果然有谋略',
  '叶璃看穿一切了',
  '叶璃反应好快',
  '叶璃这步棋走得好',
  '叶璃不愧是叶家女儿',
  '叶璃的智慧在线',
  '叶璃太飒了',
  '叶璃巾帼不让须眉',

  // Thán từ ngắn
  '叶璃！！！',
  '我的叶璃',
  '叶璃绝了',
  '叶璃yyds',
  '叶璃封神',
  '叶璃天花板',
  '叶璃太飒',
  '叶璃无敌',
  '叶璃最美',
  '叶璃第一',

  // Cổ vũ / kịch tính
  '叶璃撑住！',
  '叶璃别怕',
  '叶璃相信自己',
  '叶璃你不孤单',
  '叶璃一定赢',
  '叶璃加油加油',
  '叶璃不能输',
  '为叶璃捏把汗',
  '叶璃太难了心疼',
  '叶璃冲啊！',

  // Tổng kết / yêu nhân vật
  '叶璃是我看过最好的女主之一',
  '叶璃这个角色太立体了',
  '叶璃让我追完整部剧',
  '因为叶璃爱上这部剧',
  '叶璃是本剧的灵魂',
  '叶璃的成长线写得真好',
  '叶璃每集都有惊喜',
  '叶璃不愧是女主',
  '叶璃的故事让我感动',
  '莫离因叶璃而精彩',
  ];
  // ====================

  let sendTimer = null;
  let pool = [];

  // ===== TRACKING TẬP / SỐ LẦN GỬI =====
  let currentEpisode = null;
  let runCount = 0;

  function getCurrentEpisode() {
    // 1. Thử trích xuất từ Title trang (VD: 莫离 第02集, 02集, Tập 2)
    const titleMatch = document.title.match(/(?:第\s*|tập\s*|ep\s*)?(\d+)\s*(?:集|话)?/i);
    if (titleMatch) return parseInt(titleMatch[1], 10).toString();

    // 2. Thử URL pattern (VD: /x/cover/.../vid.html)
    const urlMatch = location.pathname.match(/\/x\/cover\/[^/]+\/([^/.]+)/);
    if (urlMatch) return urlMatch[1];

    return null;
  }

  function checkEpisodeChange() {
    const newEp = getCurrentEpisode();
    if (newEp && newEp !== currentEpisode) {
      if (currentEpisode !== null && runCount > 0) {
        addLogLine(currentEpisode, runCount);
      }
      currentEpisode = newEp;
      runCount = 0;
    }
  }

  function getAllDocs() {
    const docs = [document];
    const iframes = document.querySelectorAll('iframe');
    for (let i = 0; i < iframes.length; i++) {
      try {
        const doc = iframes[i].contentDocument || iframes[i].contentWindow?.document;
        if (doc) docs.push(doc);
      } catch (e) {}
    }
    return docs;
  }

  function queryOne(selector) {
    const docs = getAllDocs();
    for (let i = 0; i < docs.length; i++) {
      try {
        const el = docs[i].querySelector(selector);
        if (el) return el;
      } catch (e) {}
    }
    return null;
  }

  function findDanmuInput() {
    const selectors = [
      'input[placeholder*="弹幕"]',
      'input[placeholder*="发弹幕"]',
      '.barrage-input input',
      '.txp_barrage_input input',
      'input.barrage-input-box',
      'input[class*="barrage"]',
      'input[class*="danmu"]',
    ];
    for (let i = 0; i < selectors.length; i++) {
      const el = queryOne(selectors[i]);
      if (el) return el;
    }
    return null;
  }

  function sendDanmu(text) {
    const input = findDanmuInput();
    if (!input) {
      console.warn('[AutoDanmu] Không tìm thấy input gửi弹幕');
      return false;
    }

    try {
      input.focus();
      const proto = Object.getPrototypeOf(input);
      const valSetter = Object.getOwnPropertyDescriptor(proto, 'value')?.set ||
                        Object.getOwnPropertyDescriptor(input, 'value')?.set;
      if (valSetter) {
        valSetter.call(input, text);
      } else {
        input.value = text;
      }

      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));

      setTimeout(() => {
        ['keydown', 'keypress', 'keyup'].forEach(type =>
          input.dispatchEvent(new KeyboardEvent(type, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }))
        );
      }, 200);
      return true;
    } catch (err) {
      console.error('[AutoDanmu] Lỗi khi gửi danmu:', err);
      return false;
    }
  }

  function randomDelay() {
    return Math.floor(Math.random() * (SEND_MAX_MS - SEND_MIN_MS + 1)) + SEND_MIN_MS;
  }

  function getNextDanmuText() {
    if (pool.length === 0) {
      // Fisher-Yates shuffle để phân bổ nội dung ngẫu nhiên không lặp
      pool = [...DANMU_LIST];
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
    }
    const text = pool.pop();
    // 70% có emotion, 30% không
    const emotion = (Math.random() < 0.7 && EMOTION.length > 0)
      ? EMOTION[Math.floor(Math.random() * EMOTION.length)]
      : '';
    return text + emotion;
  }

  function sendNext() {
    checkEpisodeChange();
    const content = getNextDanmuText();
    const ok = sendDanmu(content);
    if (ok) {
      runCount++;
    }
  }

  function scheduleNext() {
    if (!sendTimer) return;
    const delay = randomDelay();
    sendTimer = setTimeout(() => {
      sendNext();
      scheduleNext();
    }, delay);
  }

  function start() {
    if (sendTimer) return;
    sendTimer = -1; // Đánh dấu đang active
    sendNext();
    scheduleNext();
    updateBtn();
  }

  function stop() {
    if (sendTimer) {
      clearTimeout(sendTimer);
      sendTimer = null;
    }
    updateBtn();
  }

  let btn = null;
  function updateBtn() {
    if (!btn) return;
    const isActive = Boolean(sendTimer);
    btn.textContent = isActive ? '⏹ Dừng 弹幕' : '▶ Auto 弹幕';
    btn.style.background = isActive ? '#cc0000' : '#ff6b00';
  }

  function createUI() {
    if (document.getElementById('auto-danmu-btn')) return;
    btn = document.createElement('button');
    btn.id = 'auto-danmu-btn';
    Object.assign(btn.style, {
      position: 'fixed', bottom: '80px', right: '20px',
      zIndex: '999999', padding: '8px 14px', background: '#ff6b00',
      color: '#fff', border: 'none', borderRadius: '6px',
      cursor: 'pointer', fontSize: '13px', fontWeight: 'bold',
      boxShadow: '0 2px 8px rgba(0,0,0,0.4)',
      transition: 'background-color 0.2s ease',
    });
    btn.onclick = () => (sendTimer ? stop() : start());
    document.body.appendChild(btn);
    updateBtn();
  }

  // ====== Panel log số tập / số lần chạy (glassmorphism) ======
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
    header.textContent = '🎨 DANMU LOGS 🎨';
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

    // Giới hạn DOM node tránh leak bộ nhớ khi chạy nhiều ngày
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

  function init() {
    createUI();
    createLogPanel();
    currentEpisode = getCurrentEpisode();
    if (AUTO_START) start();
  }

  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    setTimeout(init, 3000);
  } else {
    window.addEventListener('load', () => setTimeout(init, 3000), { once: true });
  }
})();
