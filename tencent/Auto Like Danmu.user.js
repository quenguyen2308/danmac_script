// ==UserScript==
// @name         Auto Like Danmu
// @namespace    http://tampermonkey.net/
// @version      4.0
// @description  Tự động like 弹幕 (feed list + barrage bay) — barrage gọi trực tiếp API doPraiseAction
// @author       You
// @match        https://v.qq.com/x/cover/*
// @match        https://v.qq.com/x/page/*
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  // ===== CẤU HÌNH =====
  const LIKE_MIN_MS = 10000;
  const LIKE_MAX_MS = 15000;
  const AUTO_START = true;
  const WATCHDOG_MS = 120000; // mỗi 120s: tự re-scan/re-attach observer + dọn cache, để chạy bền hàng giờ
  const CACHE_TTL_MS = 10 * 60 * 1000; // entry trong contentToBarrageId cũ hơn 10' bị dọn
  // Nếu trang dạng /x/page/<vid>.html không tự suy ra được cid, điền tay vào đây:
  const CID_OVERRIDE = '';
  const VID_OVERRIDE = '';
  // ====================

  let running = false;
  let timer = null;
  let watchdogTimer = null;
  let moInstances = [];
  let barrageQueue = []; // các .barrage-item đang chờ được xét like

  // ---------- Helper chung ----------
  function getAllDocs() {
    const docs = [document];
    for (const iframe of document.querySelectorAll('iframe')) {
      try {
        const doc = iframe.contentDocument || iframe.contentWindow?.document;
        if (doc) docs.push(doc);
      } catch (e) {}
    }
    return docs;
  }

  function queryAll(selector) {
    const results = [];
    for (const doc of getAllDocs()) {
      try { results.push(...doc.querySelectorAll(selector)); } catch (e) {}
    }
    return results;
  }

  // ============================================================
  // MODULE A: Like trong feed list (at-feed__action-praise...)
  // Logic cũ — giữ lại vì vốn đã xác nhận hoạt động đúng trên feed
  // (đây vẫn dùng click DOM thật trên list comment thường, không
  // phải barrage bay, nên không bị vướng vấn đề isTrusted).
  // ============================================================
  const FEED_LIKE_BTN_SELECTORS = [
    '.at-feed__action-praise',
    '[class*="action-praise"]',
    '[class*="action_praise"]',
  ];

  const FEED_LIKED_CLASSES = new Set(['active', 'liked', 'on', 'is-like', 'is-liked', 'praise--active', 'praised']);

  function findFeedLikeBtns() {
    for (const sel of FEED_LIKE_BTN_SELECTORS) {
      const els = queryAll(sel);
      if (els.length > 0) return els;
    }
    return [];
  }

  function isFeedLiked(btn) {
    return [...btn.classList].some(c => FEED_LIKED_CLASSES.has(c));
  }

  function getFeedLikeCount(btn) {
    const params = btn.getAttribute('dt-params') || '';
    let m = params.match(/curr_like_?cnt=(\d+)/i) || params.match(/curr_like_c[^=&]*=(\d+)/i) || params.match(/curr_comm_cnt=(\d+)/i);
    if (m) return parseInt(m[1], 10);
    const parent = btn.closest('[dt-params]');
    if (parent && parent !== btn) {
      const pParams = parent.getAttribute('dt-params') || '';
      const pm = pParams.match(/curr_like_?cnt=(\d+)/i) || pParams.match(/curr_like_c[^=&]*=(\d+)/i) || pParams.match(/curr_comm_cnt=(\d+)/i);
      if (pm) return parseInt(pm[1], 10);
    }
    return null;
  }

  function tryLikeFeed() {
    const btns = findFeedLikeBtns();
    if (btns.length === 0) return false;

    const unliked = btns.filter(b => !isFeedLiked(b));
    if (unliked.length === 0) return false;

    const target = unliked[Math.floor(Math.random() * unliked.length)];
    const before = getFeedLikeCount(target);
    target.click();

    setTimeout(() => {
      const after = getFeedLikeCount(target);
      if (before !== null && after !== null) {
        console.log(`[AutoLike][Feed] ${before} -> ${after} ${after > before ? '❤️' : '⚠️ không tăng'}`);
      } else {
        console.warn('[AutoLike][Feed] Không đọc được dt-params để verify');
      }
    }, 1000);

    return true;
  }

  // ============================================================
  // MODULE B: Like barrage bay — GỌI TRỰC TIẾP API doPraiseAction
  // ============================================================
  // Lý do không dùng click DOM nữa: đã xác nhận bằng test thật rằng
  // server/handler lọc theo event.isTrusted (cờ chỉ trình duyệt mới
  // gắn được cho input thật) — mọi click giả lập từ JS (.click(),
  // dispatchEvent đủ chuỗi mouse event) đều KHÔNG kích hoạt được
  // request like, dù target đúng element. Click thật bằng tay luôn
  // ra đúng request:
  //   POST https://pbaccess.video.qq.com/com.tencent.qqlive.protocol.pb.PraiseService/doPraiseAction
  //        ?vappid=70930403&vsecret=...&video_appid=1000005
  //   body: {"praise_action_type":1,"praise_data":{
  //            "praise_data_key":"id=<barrage_id>&vid=<vid>&cid=<cid>",
  //            "praise_type":"praise_type_barrage",
  //            "praise_match_key":"<barrage_id>"}}
  // => gọi fetch() thẳng tới API này, không qua DOM nên không bị
  // chặn bởi isTrusted (cờ đó thuộc về Event, không thuộc về Request).
  //
  // Vấn đề còn lại: <barrage_id> không có trong DOM của .barrage-item.
  // Nó chỉ xuất hiện trong response JSON của API tải sẵn danmu:
  //   dm.video.qq.com/barrage/segment/<vid>/t/v1/<start>/<end>
  // => hook response đó, cache "nội dung text -> id", khi item bay ra
  // DOM thì match theo text để lấy id tương ứng.

  const PRAISE_URL = 'https://pbaccess.video.qq.com/com.tencent.qqlive.protocol.pb.PraiseService/doPraiseAction'
    + '?vappid=70930403&vsecret=e496b057758aeb04b3a2d623c952a1c47e04ffb0a01e19cf&video_appid=1000005';

  const contentToBarrageId = new Map(); // text -> { id, ts }
  const likedIds = new Set();           // id đã like thành công (theo cache của script này)
  let detectedVid = '';

  function getVidCid() {
    if (VID_OVERRIDE) return { vid: VID_OVERRIDE, cid: CID_OVERRIDE };
    let m = location.pathname.match(/\/x\/cover\/([^/]+)\/([^/.]+)/);
    if (m) return { cid: m[1], vid: m[2] };
    m = location.pathname.match(/\/x\/page\/([^/.]+)/);
    if (m) return { cid: CID_OVERRIDE, vid: m[1] || detectedVid };
    return { cid: CID_OVERRIDE, vid: detectedVid };
  }

  let segmentHooked = false;
  function hookSegmentCapture() {
    if (segmentHooked || !window.fetch) return;
    segmentHooked = true;
    const origFetch = window.fetch;
    window.fetch = async function (resource, init) {
      const p = origFetch.apply(this, arguments);
      try {
        const url = typeof resource === 'string' ? resource : resource?.url || '';
        if (url && url.includes('/barrage/segment/')) {
          const vidMatch = url.match(/\/barrage\/segment\/([^/]+)\//);
          if (vidMatch && !detectedVid) detectedVid = vidMatch[1];
          p.then(res => res.clone().json().then(data => {
            const list = data && data.barrage_list;
            if (Array.isArray(list)) {
              const now = Date.now();
              for (let i = 0; i < list.length; i++) {
                const b = list[i];
                const text = ((b.content || b.text || '') + '').trim();
                if (text && b.id) {
                  contentToBarrageId.set(text, { id: b.id, ts: now });
                }
              }
            }
          }).catch(() => {})).catch(() => {});
        }
      } catch (err) {}
      return p;
    };
  }

  async function callDoPraise(id, vid, cid) {
    const body = {
      praise_action_type: 1,
      praise_data: {
        praise_data_key: `id=${id}&vid=${vid}&cid=${cid}`,
        praise_type: 'praise_type_barrage',
        praise_match_key: String(id),
      },
    };
    const res = await fetch(PRAISE_URL, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Accept': 'application/json, text/plain, */*',
        'Content-Type': 'application/json;charset=utf-8',
      },
      body: JSON.stringify(body),
    });
    let data = null;
    try { data = await res.json(); } catch (e) {}
    return { status: res.status, data };
  }

  function getUpBtn(item) {
    return item.querySelector('.barrage-up');
  }

  function enqueueBarrageItem(item) {
    if (!item || !item.classList || !item.classList.contains('barrage-item')) return;
    if (item.__autoLikeQueued) return;
    const up = getUpBtn(item);
    if (up && (up.classList.contains('has-up') || up.classList.contains('active'))) return;
    item.__autoLikeQueued = true;
    barrageQueue.push(item);
    // Giới hạn hàng đợi tránh tích tụ quá nhiều DOM elements đã trôi qua
    if (barrageQueue.length > 100) {
      barrageQueue.splice(0, barrageQueue.length - 100);
    }
  }

  function scanExistingBarrage(doc) {
    const items = doc.querySelectorAll('.barrage-item');
    for (let i = 0; i < items.length; i++) {
      enqueueBarrageItem(items[i]);
    }
  }

  function handleAddedNode(node) {
    if (!node || node.nodeType !== 1) return;
    if (node.classList && node.classList.contains('barrage-item')) {
      enqueueBarrageItem(node);
    }
    if (node.querySelectorAll) {
      const items = node.querySelectorAll('.barrage-item');
      for (let i = 0; i < items.length; i++) {
        enqueueBarrageItem(items[i]);
      }
      const iframes = node.querySelectorAll('iframe');
      for (let i = 0; i < iframes.length; i++) {
        tryAttachIframe(iframes[i]);
      }
    }
    if (node.tagName === 'IFRAME') tryAttachIframe(node);
  }

  function attachObserver(doc) {
    if (!doc || doc.__autoLikeObserved) return;
    doc.__autoLikeObserved = true;

    scanExistingBarrage(doc);

    const root = doc.body || doc.documentElement;
    if (!root) return;

    const mo = new MutationObserver((mutations) => {
      for (let i = 0; i < mutations.length; i++) {
        const added = mutations[i].addedNodes;
        for (let j = 0; j < added.length; j++) {
          handleAddedNode(added[j]);
        }
      }
    });
    mo.observe(root, { childList: true, subtree: true });
    moInstances.push(mo);
  }

  function tryAttachIframe(iframe) {
    if (!iframe) return;
    if (!iframe.__autoLikeLoadBound) {
      iframe.__autoLikeLoadBound = true;
      iframe.addEventListener('load', () => tryAttachIframe(iframe));
    }
    try {
      const doc = iframe.contentDocument || iframe.contentWindow?.document;
      if (doc) attachObserver(doc);
    } catch (e) {
      // cross-origin hoặc chưa sẵn sàng
    }
  }

  function attachAllObservers() {
    const docs = getAllDocs();
    for (let i = 0; i < docs.length; i++) {
      attachObserver(docs[i]);
    }
    const iframes = document.querySelectorAll('iframe');
    for (let i = 0; i < iframes.length; i++) {
      tryAttachIframe(iframes[i]);
    }
  }

  function detachAllObservers() {
    for (let i = 0; i < moInstances.length; i++) {
      moInstances[i].disconnect();
    }
    moInstances = [];
    const docs = getAllDocs();
    for (let i = 0; i < docs.length; i++) {
      docs[i].__autoLikeObserved = false;
    }
    barrageQueue = [];
  }

  function tryLikeBarrage() {
    while (barrageQueue.length > 0) {
      const item = barrageQueue.shift();
      if (!item.isConnected) continue; // danmu đã bay qua / bị remove khỏi DOM

      const text = (item.querySelector('.barrage-text')?.textContent || '').trim();
      const match = contentToBarrageId.get(text);
      if (!match) {
        //console.warn(`[AutoLike][Barrage] Chưa khớp được id cho: "${text}" — bỏ qua (chưa thấy trong cache segment, hoặc trùng text với 1 item cũ)`);
        continue;
      }
      if (likedIds.has(match.id)) continue; // đã like rồi theo cache nội bộ

      const { vid, cid } = getVidCid();
      if (!vid) {
        console.warn('[AutoLike][Barrage] Chưa xác định được vid — bỏ qua lượt này (kiểm tra lại CID_OVERRIDE/VID_OVERRIDE nếu trang dạng /x/page/)');
        return true;
      }

      //console.log(`[AutoLike][Barrage] Gọi API like: "${text}" (id=${match.id}, vid=${vid}, cid=${cid})`);
      callDoPraise(match.id, vid, cid).then(({ status, data }) => {
        const ok = data && data.ret === 0 && data.data && data.data.praise_info;
        if (ok) {
          likedIds.add(match.id);
          console.log(`[AutoLike][Barrage] OK ❤️ "${text}"`);
        } else {
          console.warn(`[AutoLike][Barrage] Server không xác nhận like (status ${status}):`, data);
        }
      }).catch(err => console.warn('[AutoLike][Barrage] Lỗi gọi API:', err));

      return true;
    }
    return false;
  }

  // ============================================================
  // SCHEDULER chung — mỗi lượt ưu tiên barrage, rỗng thì thử feed.
  // ============================================================
  function tick() {
    const likedBarrage = tryLikeBarrage();
    if (!likedBarrage) tryLikeFeed();
  }

  function randomDelay() {
    return Math.floor(Math.random() * (LIKE_MAX_MS - LIKE_MIN_MS + 1)) + LIKE_MIN_MS;
  }

  function scheduleNext() {
    timer = setTimeout(() => {
      tick();
      if (running) scheduleNext();
    }, randomDelay());
  }

  function cleanupCaches() {
    const now = Date.now();
    let removed = 0;
    for (const [text, info] of contentToBarrageId) {
      if (now - info.ts > CACHE_TTL_MS) {
        contentToBarrageId.delete(text);
        removed++;
      }
    }
    // likedIds chỉ là id (không có ts) — nếu phình quá lớn sau nhiều giờ thì xoá hết,
    // an toàn vì server tự biết item nào đã like rồi (gọi lại likedIds.has miss chỉ
    // tốn 1 request thừa, không gây hại).
    if (likedIds.size > 5000) likedIds.clear();
    return removed;
  }

  function watchdogTick() {
    // Tự re-scan + re-attach observer cho mọi document hiện có (idempotent, an toàn
    // gọi lại nhiều lần) — phòng trường hợp iframe đổi tập / SPA re-render khiến
    // observer cũ bị "treo" theo node đã rời DOM.
    attachAllObservers();
    const removed = cleanupCaches();
    console.log(`[AutoLike][Watchdog] queue=${barrageQueue.length} cache=${contentToBarrageId.size} (-${removed}) liked=${likedIds.size}`);
  }

  function start() {
    if (running) return;
    running = true;
    hookSegmentCapture();
    attachAllObservers();
    tick();
    scheduleNext();
    watchdogTimer = setInterval(watchdogTick, WATCHDOG_MS);
    updateBtn();
  }

  function stop() {
    running = false;
    clearTimeout(timer);
    timer = null;
    clearInterval(watchdogTimer);
    watchdogTimer = null;
    detachAllObservers();
    updateBtn();
  }

  // ---------- UI ----------
  let btn;
  function updateBtn() {
    if (!btn) return;
    btn.textContent = running ? '⏹ Dừng Like' : '👍 Auto Like';
    btn.style.background = running ? '#cc0000' : '#0077ff';
  }

  function createUI() {
    btn = document.createElement('button');
    Object.assign(btn.style, {
      position: 'fixed', bottom: '140px', right: '20px',
      zIndex: 99999, padding: '8px 14px', background: '#0077ff',
      color: '#fff', border: 'none', borderRadius: '6px',
      cursor: 'pointer', fontSize: '13px', fontWeight: 'bold',
      boxShadow: '0 2px 8px rgba(0,0,0,0.4)',
    });
    btn.onclick = () => (running ? stop() : start());
    document.body.appendChild(btn);
    updateBtn();
  }

  window.addEventListener('load', () => {
    setTimeout(() => {
      createUI();
      if (AUTO_START) start();
    }, 5000);
  });
})();