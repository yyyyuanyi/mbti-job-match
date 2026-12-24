/*
 * gesture.js — 隔空手势交互（仅桌面端）
 *
 * 交互模型：先把「鼠标」抓起来，再移动，松开即点击。
 *   · 拇指与食指捏合 → 抓住鼠标指针（指针吸到指尖）
 *   · 保持捏合并移动手 → 指针跟着走
 *   · 松开捏合 → 在指针位置点击
 *   · 指针停在屏幕上下边缘 → 页面滚动
 *   · 五指张开并停住 → 打开页面总览
 *   · 总览内悬停 2 秒 → 选中；握拳或松开捏合 → 进入
 *
 * 只有桌面端启用，自动检测摄像头。
 */
(function () {
  "use strict";

  var TASKS_VERSION = "0.10.14";
  var TASKS_MODULE = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@" + TASKS_VERSION;
  var TASKS_WASM = TASKS_MODULE + "/wasm";
  var MODEL_LOCAL = "./assets/gesture/hand_landmarker.task";
  var MODEL_REMOTE = "https://cdn.jsdelivr.net/npm/ptmaker-vision-models@1.1.0/hand_landmarker.task";

  var HOVER_MS = 2000;
  var PALM_HOLD_MS = 800;
  var FIST_HOLD_MS = 250;
  var HAND_GRACE_MS = 550;
  var PINCH_HOLD_MS = 30;
  var CLICK_COOLDOWN_MS = 500;
  var HINT_ROTATE_MS = 4200;
  // 以「手掌大小」为基准的捏合比例，比绝对距离更抗手离镜头远近
  var PINCH_ENTER = 0.20;
  var PINCH_EXIT = 0.30;
  var PALM_MIN = 0.34;
  var EDGE_ZONE = 110;
  var EDGE_SPEED_MIN = 10;
  var EDGE_SPEED_MAX = 34;
  var POINT_SCROLL_SPEED = 6;

  var CLICKABLE = "a,button,input,select,textarea,label,.option,.job-pill,.chip,.mode-card,.btn,.gesture-select-backdrop,.gesture-select-option";

  var state = {
    ready: false,
    camera: null,
    landmarker: null,
    video: null,
    lastVideoTime: -1,
    overlayOpen: false,
    selectedPage: null,
    hoverPage: null,
    hoverStart: 0,
    palmSince: 0,
    palmArmed: true,
    palmBlockedUntil: 0,
    fistSince: 0,
    pinchActive: false,
    pinchSince: 0,
    lastClickTarget: null,
    lastClickAt: 0,
    grabbed: false,
    busy: false,
    lastHandAt: 0,
    pointScroll: 0,
    hoverCandidate: null,
    hoverCandidateSince: 0,
    hoverSince: 0,
    wasDetected: false,
    hoverEl: null,
    cursor: { x: 0, y: 0, visible: false, inited: false, grabbed: false }
  };

  var el = {};
  var hintTimer = null;
  var statusTimer = null;

  function $(id) { return document.getElementById(id); }

  function isMobileDevice() {
    var ua = navigator.userAgent || "";
    if (/Android|iPhone|iPad|iPod|Windows Phone|Mobile/i.test(ua)) return true;
    try {
      var coarse = window.matchMedia("(pointer: coarse)").matches;
      var fine = window.matchMedia("(any-pointer: fine)").matches;
      return coarse && !fine;
    } catch (e) {
      return false;
    }
  }

  /* ---------- 提示 ---------- */
  function showHint(on) { if (el.hint) el.hint.hidden = !on; }

  function startHintRotation() {
    if (!el.pages || !el.pages.length) return;
    var idx = 0;
    clearInterval(hintTimer);
    hintTimer = setInterval(function () {
      if (el.status && !el.status.hidden) return;
      el.pages[idx].classList.remove("is-active");
      idx = (idx + 1) % el.pages.length;
      el.pages[idx].classList.add("is-active");
    }, HINT_ROTATE_MS);
  }

  function setStatus(text, ms) {
    if (!el.status) return;
    el.status.textContent = text;
    el.status.hidden = false;
    el.status.classList.add("is-show");
    clearTimeout(statusTimer);
    statusTimer = setTimeout(function () {
      el.status.classList.remove("is-show");
      setTimeout(function () { if (el.status) el.status.hidden = true; }, 220);
    }, ms || 2400);
  }

  function setCameraLabel(text, on) {
    if (el.cameraLabel && el.cameraLabel.textContent !== text) el.cameraLabel.textContent = text;
    if (el.cameraDot) el.cameraDot.classList.toggle("is-on", !!on);
  }

  /* ---------- 预览窗 ---------- */
  function createPreview(stream) {
    var box = document.createElement("div");
    box.className = "gesture-camera";
    box.id = "gesture-camera";
    box.title = "点击可收起/展开预览";

    var video = document.createElement("video");
    video.id = "gesture-video";
    video.autoplay = true;
    video.playsInline = true;
    video.muted = true;
    video.srcObject = stream;

    var bar = document.createElement("div");
    bar.className = "gesture-camera-bar";
    var dot = document.createElement("span");
    dot.className = "gesture-camera-dot";
    dot.id = "gesture-camera-dot";
    var label = document.createElement("span");
    label.id = "gesture-camera-label";
    label.textContent = "寻找手掌…";
    bar.appendChild(dot);
    bar.appendChild(label);

    box.appendChild(video);
    box.appendChild(bar);
    box.addEventListener("click", function () { box.classList.toggle("is-collapsed"); });
    document.body.appendChild(box);

    state.video = video;
    el.cameraBox = box;
    el.cameraDot = dot;
    el.cameraLabel = label;

    if (typeof video.play === "function") video.play().catch(function () {});
  }

  /* ---------- 箭头 ---------- */
  function createCursor() {
    var c = document.createElement("div");
    c.className = "gesture-cursor";
    c.id = "gesture-cursor";
    c.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">'
      + '<path d="M5 2.5 19 12.2l-6.2 1.1 3.3 6.4-2.5 1.3-3.3-6.4-4.3 4.1z"'
      + ' fill="#2563eb" stroke="#ffffff" stroke-width="1.4" stroke-linejoin="round"/>'
      + '</svg>';
    document.body.appendChild(c);
    el.cursor = c;
  }

  /* ---------- 总览 ---------- */
  function buildOverlay() {
    var nav = window.APP_NAV;
    if (!nav) return;

    var wrap = document.createElement("div");
    wrap.className = "gesture-overlay";
    wrap.id = "gesture-overlay";
    wrap.hidden = true;

    var head = document.createElement("div");
    head.className = "gesture-overlay-head";
    head.innerHTML = "<span>选择页面</span>";

    var close = document.createElement("button");
    close.type = "button";
    close.className = "gesture-close";
    close.textContent = "关闭";
    close.addEventListener("click", closeOverlay);
    head.appendChild(close);

    var grid = document.createElement("div");
    grid.className = "gesture-cards";
    grid.id = "gesture-cards";

    var tip = document.createElement("div");
    tip.className = "gesture-overlay-tip";
    tip.textContent = "抓住鼠标后悬停 2 秒选中 · 握拳或松开捏合进入";

    wrap.appendChild(head);
    wrap.appendChild(grid);
    wrap.appendChild(tip);
    document.body.appendChild(wrap);

    el.overlay = wrap;
    el.grid = grid;

    var openBtn = document.createElement("button");
    openBtn.type = "button";
    openBtn.className = "gesture-open-btn";
    openBtn.id = "gesture-open-btn";
    openBtn.textContent = "页面总览";
    openBtn.addEventListener("click", openOverlay);
    document.body.appendChild(openBtn);
  }

  // 把真实页面克隆一份，等比缩小后放进总览卡片里当缩略预览
  function buildPageThumb(pageId, thumbEl) {
    var live = document.getElementById(pageId);
    if (!live || !thumbEl || !live.cloneNode) return;

    var clone = live.cloneNode(true);
    clone.classList.add("active");
    clone.removeAttribute("id");
    if (clone.querySelectorAll) {
      var ids = clone.querySelectorAll("[id]");
      for (var i = 0; i < ids.length; i++) ids[i].removeAttribute("id");
      var focusables = clone.querySelectorAll("a,button,input,select,textarea,[tabindex]");
      for (var k = 0; k < focusables.length; k++) focusables[k].setAttribute("tabindex", "-1");
    }

    // 同步当前填写/选择的内容
    var liveFields = live.querySelectorAll ? live.querySelectorAll("input,textarea,select") : [];
    var cloneFields = clone.querySelectorAll ? clone.querySelectorAll("input,textarea,select") : [];
    for (var j = 0; j < liveFields.length && j < cloneFields.length; j++) {
      var a = liveFields[j], b = cloneFields[j];
      var tag = (a.tagName || "").toLowerCase();
      try {
        if (tag === "input") {
          var type = (a.type || "").toLowerCase();
          if (type === "checkbox" || type === "radio") b.checked = a.checked;
          else b.value = a.value;
        } else if (tag === "textarea") {
          b.value = a.value;
        } else if (tag === "select") {
          b.value = a.value;
        }
      } catch (e) {}
    }

    var stage = document.createElement("div");
    stage.className = "gesture-thumb-stage";
    stage.appendChild(clone);
    thumbEl.appendChild(stage);

    // 按桌面版页面宽度排版，再等比缩放到卡片宽度
    var baseWidth = 720;
    var app = document.querySelector(".app");
    if (app && app.getBoundingClientRect) {
      var appW = app.getBoundingClientRect().width || 0;
      if (appW > 100) baseWidth = Math.max(300, appW - 40);
    }
    var thumbW = thumbEl.clientWidth || 320;
    stage.style.width = baseWidth + "px";
    stage.style.transform = "scale(" + (thumbW / baseWidth) + ")";
  }

  function renderCards() {
    var nav = window.APP_NAV;
    if (!el.grid || !nav) return;

    el.grid.innerHTML = "";

    // 只显示已经走到过的页面；还没解锁的页面不出现
    var pages = nav.pages.filter(function (p) { return nav.isUnlocked(p.id); });
    if (!pages.length) pages = nav.pages.slice(0, 1);
    el.grid.classList.toggle("is-single", pages.length === 1);

    pages.forEach(function (p) {
      var current = nav.activePage() === p.id;

      var card = document.createElement("div");
      card.className = "gesture-card"
        + (current ? " is-current" : "")
        + (state.selectedPage === p.id ? " is-selected" : "");
      card.setAttribute("data-page", p.id);
      card.setAttribute("role", "button");
      card.setAttribute("tabindex", "0");

      card.innerHTML = '<span class="gesture-thumb"></span>'
        + '<span class="gesture-card-meta">'
        + '<span class="gesture-card-step">' + p.step + "</span>"
        + '<span class="gesture-card-title">' + p.title + "</span>"
        + "</span>"
        + '<span class="gesture-card-bar"><i></i></span>';

      card.addEventListener("click", function () {
        if (!nav.isUnlocked(p.id)) return;
        selectPage(p.id);
        enterSelected();
      });

      el.grid.appendChild(card);
      buildPageThumb(p.id, card.querySelector(".gesture-thumb"));
    });
  }

  function openOverlay() {
    if (!el.overlay || state.overlayOpen) return;
    el.overlay.hidden = false;
    renderCards();
    state.overlayOpen = true;
    state.selectedPage = null;
    state.hoverPage = null;
    state.hoverStart = 0;
    state.palmArmed = false;
    clearHoverEl();
    setStatus("悬停 2 秒选中页面 · 握拳或松开捏合进入", 2600);
  }

  function closeOverlay() {
    if (!el.overlay) return;
    el.overlay.hidden = true;
    state.overlayOpen = false;
    state.selectedPage = null;
    state.hoverPage = null;
    state.hoverStart = 0;
    state.palmArmed = false;
    state.palmBlockedUntil = performance.now() + 900;
    setStatus("回到页面 · 捏合抓住鼠标，松开点击", 2200);
  }

  function selectPage(pageId) {
    if (state.selectedPage === pageId) return;
    var card = el.grid && el.grid.querySelector('[data-page="' + pageId + '"]');
    if (!card || card.classList.contains("is-locked")) return;

    var prev = el.grid.querySelector(".gesture-card.is-selected");
    if (prev) {
      prev.classList.remove("is-selected");
      var bar = prev.querySelector(".gesture-card-bar i");
      if (bar) bar.style.width = "0%";
    }

    card.classList.add("is-selected");
    state.selectedPage = pageId;
    var name = card.querySelector(".gesture-card-title").textContent;
    setStatus("已选中「" + name + "」 · 握拳或松开捏合进入", 2600);
  }

  function enterSelected() {
    if (!state.overlayOpen || !state.selectedPage) return;
    var nav = window.APP_NAV;
    if (!nav || !nav.isUnlocked(state.selectedPage)) return;

    var target = state.selectedPage;
    var title = "";
    nav.pages.forEach(function (p) { if (p.id === target) title = p.title; });

    closeOverlay();
    state.palmBlockedUntil = performance.now() + 1500;
    state.selectedPage = null;
    nav.showPage(target);
    setStatus("已进入「" + title + "」", 2200);
  }

  /* ---------- 点击 / 悬停 ---------- */
  function clearHoverEl() {
    if (state.hoverEl) {
      state.hoverEl.classList.remove("gesture-hover");
      state.hoverEl = null;
    }
    state.hoverCandidate = null;
    state.hoverCandidateSince = 0;
    state.hoverSince = 0;
  }

  function findClickable(x, y) {
    if (!document.elementFromPoint) return null;
    var node = document.elementFromPoint(x, y);
    if (!node) return null;
    var target = node.closest ? node.closest(CLICKABLE) : null;
    if (!target) return null;
    if (target.disabled) return null;
    if (target.id === "gesture-cursor") return null;
    return target;
  }

  // 光标下的可滚动容器（证书/特长/身体状况的建议面板、输入框等）
  function scrollTargetAt(x, y) {
    if (!document.elementFromPoint) return null;
    var node = document.elementFromPoint(x, y);
    while (node && node.nodeType === 1) {
      if (node === document.body || node === document.documentElement) break;
      var style = null;
      try { style = window.getComputedStyle ? window.getComputedStyle(node) : null; } catch (e) {}
      var overflowY = style ? style.overflowY : "";
      if ((overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay")
        && node.scrollHeight > node.clientHeight + 2) {
        return node;
      }
      node = node.parentNode;
    }
    return null;
  }

  function updateHover(x, y) {
    var target = findClickable(x, y);
    if (target && target.classList && target.classList.contains("gesture-select-backdrop")) target = null;

    if (target === state.hoverEl) {
      state.hoverCandidate = target;
      return;
    }

    // 防抖：箭头在同一目标上停稳 80ms 才高亮，避免手抖导致描边闪烁
    var now = performance.now();
    if (target !== state.hoverCandidate) {
      state.hoverCandidate = target;
      state.hoverCandidateSince = now;
      return;
    }
    if (now - state.hoverCandidateSince < 80) return;

    clearHoverEl();
    if (target) {
      target.classList.add("gesture-hover");
      state.hoverEl = target;
      state.hoverSince = now;
      if (target.tagName === "SELECT") setStatus("捏合松开 = 展开选项", 1400);
    }
  }

  function sendClick(node) {
    if (!node) return;
    try { node.click(); return; } catch (e) {}
    try {
      node.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window }));
    } catch (e2) {}
  }

  // 手势点击不是浏览器认可的“用户手势”，新标签页会被弹窗拦截；
  // 先尝试新标签，被拦截时改为当前页打开（返回时报告会自动恢复）
  function openExternalLink(url, wantNewTab) {
    if (wantNewTab) {
      var win = null;
      try { win = window.open(url, "_blank"); } catch (e) {}
      if (win && !win.closed) {
        try { win.opener = null; } catch (e2) {}
        return;
      }
    }
    if (window.APP_NAV && typeof window.APP_NAV.openLink === "function") {
      window.APP_NAV.openLink(url);
    } else {
      window.location.href = url;
    }
  }

  function clickAt(x, y, preferred) {
    var now = performance.now();

    var target = (preferred && preferred.parentNode) ? preferred : findClickable(x, y);

    // 点空白处 / 点面板外：也派发一次点击，让「点外面收起」的逻辑生效
    if (!target) {
      var raw = document.elementFromPoint ? document.elementFromPoint(x, y) : null;
      if (!raw) {
        setStatus("这里没有可点击的按钮", 1400);
        return;
      }
      if (el.cursor) {
        el.cursor.classList.remove("is-click");
        void el.cursor.offsetWidth;
        el.cursor.classList.add("is-click");
        setTimeout(function () { if (el.cursor) el.cursor.classList.remove("is-click"); }, 260);
      }
      sendClick(raw);
      state.lastClickTarget = raw;
      state.lastClickAt = now;
      setStatus("已点击", 800);
      return;
    }

    // 只拦截对同一个按钮的连点，换一个按钮时立即生效
    if (target === state.lastClickTarget && now - state.lastClickAt < CLICK_COOLDOWN_MS * 1.2) {
      return;
    }

    // 原生下拉框无法用合成点击操作，改用站内选项面板
    if (target.tagName === "SELECT") {
      openSelectPicker(target);
      return;
    }

    // 外部链接（BOSS直聘等）：合成点击会被新标签页拦截，改走专门逻辑
    if (target.tagName === "A") {
      var href = target.getAttribute("href") || "";
      if (/^https?:\/\//i.test(href)) {
        state.lastClickTarget = target;
        state.lastClickAt = now;
        if (el.cursor) {
          el.cursor.classList.remove("is-click");
          void el.cursor.offsetWidth;
          el.cursor.classList.add("is-click");
          setTimeout(function () { if (el.cursor) el.cursor.classList.remove("is-click"); }, 260);
        }
        var wantNewTab = String(target.getAttribute("target") || "").toLowerCase() === "_blank";
        setStatus("正在打开链接…", 1200);
        openExternalLink(href, wantNewTab);
        return;
      }
    }

    state.lastClickTarget = target;
    state.lastClickAt = now;
    if (el.cursor) {
      el.cursor.classList.remove("is-click");
      void el.cursor.offsetWidth;
      el.cursor.classList.add("is-click");
      setTimeout(function () { if (el.cursor) el.cursor.classList.remove("is-click"); }, 260);
    }
    sendClick(target);
    setStatus("已点击", 1000);
  }

  /* ---------- 下拉框：站内选项面板 ---------- */
  function closeSelectPicker() {
    if (el.selectPanel && el.selectPanel.parentNode) el.selectPanel.parentNode.removeChild(el.selectPanel);
    if (el.selectBackdrop && el.selectBackdrop.parentNode) el.selectBackdrop.parentNode.removeChild(el.selectBackdrop);
    el.selectPanel = null;
    el.selectBackdrop = null;
    clearHoverEl();
  }

  function openSelectPicker(select) {
    closeSelectPicker();
    if (!select || !select.options) return;

    var backdrop = document.createElement("div");
    backdrop.className = "gesture-select-backdrop";
    backdrop.addEventListener("click", function (e) {
      e.stopPropagation();
      closeSelectPicker();
      setStatus("已收起选项", 1000);
    });

    var panel = document.createElement("div");
    panel.className = "gesture-select-panel";
    panel.setAttribute("role", "listbox");

    var title = document.createElement("div");
    title.className = "gesture-select-title";
    var labelText = "请选择";
    try {
      if (select.labels && select.labels.length) labelText = select.labels[0].textContent.replace(/[*＊]/g, "").trim();
    } catch (e) {}
    title.textContent = labelText;
    panel.appendChild(title);

    Array.prototype.forEach.call(select.options, function (opt) {
      if (opt.disabled) return;
      var b = document.createElement("button");
      b.type = "button";
      b.className = "gesture-select-option" + (opt.value === select.value ? " is-selected" : "");
      b.textContent = opt.textContent;
      b.addEventListener("click", function (e) {
        e.stopPropagation();
        try {
          select.value = opt.value;
        } catch (err) {
          // 个别环境对 value 赋值有限制，退回设置 option.selected
          try { opt.selected = true; } catch (err2) {}
        }
        try {
          select.dispatchEvent(new Event("input", { bubbles: true }));
          select.dispatchEvent(new Event("change", { bubbles: true }));
        } catch (err2) {}
        closeSelectPicker();
        setStatus("已选择：" + opt.textContent, 1600);
      });
      panel.appendChild(b);
    });

    document.body.appendChild(backdrop);
    document.body.appendChild(panel);
    el.selectBackdrop = backdrop;
    el.selectPanel = panel;
    clearHoverEl();

    var rect = select.getBoundingClientRect();
    var width = Math.max(180, Math.min(rect.width || 240, window.innerWidth - 24));
    var left = Math.min(Math.max(8, rect.left), Math.max(8, window.innerWidth - width - 8));
    panel.style.width = width + "px";
    panel.style.left = left + "px";

    var panelHeight = panel.offsetHeight || 280;
    var top = rect.bottom + 8;
    if (top + panelHeight > window.innerHeight - 10) {
      top = Math.max(10, rect.top - Math.min(panelHeight, window.innerHeight - 20) - 8);
    }
    panel.style.top = top + "px";
    panel.style.maxHeight = Math.max(120, window.innerHeight - top - 10) + "px";

    setStatus("箭头选一项，捏合松开确认", 2600);
  }

  /* ---------- 手部判定 ---------- */
  // 自适应平滑：小抖动不动，大移动跟得很快
  function easeToward(cur, target, deadZone, minFactor, maxFactor) {
    var delta = target - cur;
    var abs = Math.abs(delta);
    if (abs <= deadZone) return cur;
    var t = Math.min(1, abs / 20);
    return cur + delta * (minFactor + (maxFactor - minFactor) * t);
  }

  function mapRange(v, inMin, inMax) {
    var t = (v - inMin) / (inMax - inMin);
    return Math.max(0, Math.min(1, t));
  }

  function dist(a, b) {
    var dx = a.x - b.x;
    var dy = a.y - b.y;
    var dz = (a.z || 0) - (b.z || 0);
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  function fingerExtended(lm, tip, pip) {
    return dist(lm[tip], lm[0]) > dist(lm[pip], lm[0]) * 1.06;
  }

  // 手掌正对镜头的程度：掌心法线的 z 分量占比，越大越“平摊在屏幕前”
  function palmFlatScore(lm) {
    var ax = lm[5].x - lm[0].x, ay = lm[5].y - lm[0].y, az = (lm[5].z || 0) - (lm[0].z || 0);
    var bx = lm[17].x - lm[0].x, by = lm[17].y - lm[0].y, bz = (lm[17].z || 0) - (lm[0].z || 0);
    var nx = ay * bz - az * by;
    var ny = az * bx - ax * bz;
    var nz = ax * by - ay * bx;
    var len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    return Math.abs(nz) / len;
  }

  function analyzeHand(lm) {
    var fingers = [
      fingerExtended(lm, 8, 6),
      fingerExtended(lm, 12, 10),
      fingerExtended(lm, 16, 14),
      fingerExtended(lm, 20, 18)
    ];
    var extended = fingers.filter(Boolean).length;
    var othersExtended = fingers.slice(1).filter(Boolean).length;
    var thumbOpen = dist(lm[4], lm[0]) > dist(lm[2], lm[0]) * 1.1;
    // 捏合距离用二维投影，避开相机深度估计的抖动，起手更快更稳
    var pinchDx = lm[4].x - lm[8].x;
    var pinchDy = lm[4].y - lm[8].y;
    var pinchDist = Math.sqrt(pinchDx * pinchDx + pinchDy * pinchDy);
    var spanDx = lm[0].x - lm[9].x;
    var spanDy = lm[0].y - lm[9].y;
    var handSpan = Math.sqrt(spanDx * spanDx + spanDy * spanDy) || 0.001;
    var pinchRatio = pinchDist / handSpan;

    // 捏合与张掌用「拇指尖-食指尖 / 手掌高度」互斥区分：
    // 捏合时比例很小，五指张开时比例很大，不会因为手离镜头远近而混淆
    var pinch = pinchRatio < PINCH_ENTER && othersExtended >= 1;

    // 五指张开：要求手掌大致平摊正对镜头，且手指是竖着朝上的
    var flatScore = palmFlatScore(lm);
    var upSpan = lm[9].y - lm[12].y;              // 中指指尖高于指根
    var sideSpan = Math.abs(lm[12].x - lm[9].x);
    var fingersUp = upSpan > 0.04 && upSpan > sideSpan * 0.9;
    var palmOpen = extended >= 4 && pinchRatio > PALM_MIN && thumbOpen
      && flatScore > 0.5 && fingersUp;

    var fist = extended === 0 && !pinch;

    // 只伸一根食指：指上/指下作为滚动方向
    var indexOnly = fingers[0] && !fingers[1] && !fingers[2] && !fingers[3];
    var pdx = lm[8].x - lm[5].x;
    var pdy = lm[8].y - lm[5].y;
    var pointUp = indexOnly && pdy < -0.05 && Math.abs(pdy) > Math.abs(pdx) * 1.2;
    var pointDown = indexOnly && pdy > 0.05 && pdy > Math.abs(pdx) * 1.2;

    return {
      palmOpen: palmOpen,
      fist: fist,
      extended: extended,
      pinch: pinch,
      pinchDist: pinchDist,
      pinchRatio: pinchRatio,
      flatScore: flatScore,
      fingersUp: fingersUp,
      indexOnly: indexOnly,
      pointUp: pointUp,
      pointDown: pointDown
    };
  }

  /* ---------- 每帧 ---------- */
  function tick() {
    requestAnimationFrame(tick);
    if (!state.ready) return;

    if (el.cursor) {
      el.cursor.style.transform = "translate3d(" + state.cursor.x + "px," + state.cursor.y + "px,0)";
      if (state.cursor.visible) el.cursor.classList.add("is-visible");
      else el.cursor.classList.remove("is-visible");
      if (state.grabbed) el.cursor.classList.add("is-grabbed");
      else el.cursor.classList.remove("is-grabbed");
    }

    if (!state.cursor.visible) return;

    if (state.overlayOpen) {
      if (!state.grabbed) {
        if (state.hoverPage) {
          var idleBar = state.hoverPage.querySelector(".gesture-card-bar i");
          if (idleBar && !state.hoverPage.classList.contains("is-selected")) idleBar.style.width = "0%";
          state.hoverPage = null;
        }
        return;
      }

      var node = document.elementFromPoint ? document.elementFromPoint(state.cursor.x, state.cursor.y) : null;
      var card = node && node.closest ? node.closest(".gesture-card") : null;

      if (card !== state.hoverPage) {
        if (state.hoverPage) {
          var oldBar = state.hoverPage.querySelector(".gesture-card-bar i");
          if (oldBar && !state.hoverPage.classList.contains("is-selected")) oldBar.style.width = "0%";
        }
        state.hoverPage = card;
        state.hoverStart = performance.now();
      }

      if (card && !card.classList.contains("is-locked")) {
        var pct = Math.min(1, (performance.now() - state.hoverStart) / HOVER_MS);
        var bar = card.querySelector(".gesture-card-bar i");
        if (bar) bar.style.width = (pct * 100) + "%";
        if (pct >= 1) selectPage(card.getAttribute("data-page"));
      }
      return;
    }

    updateHover(state.cursor.x, state.cursor.y);

    // 食指滚动：光标在建议面板/输入框上时滚面板，否则滚页面
    if (state.pointScroll && !state.grabbed && !state.overlayOpen && !el.selectPanel) {
      var inner = scrollTargetAt(state.cursor.x, state.cursor.y);
      if (inner) {
        inner.scrollTop += state.pointScroll * POINT_SCROLL_SPEED;
      } else {
        window.scrollBy(0, state.pointScroll * POINT_SCROLL_SPEED);
      }
    }

    // 只有抓住鼠标时才滚动，避免空闲时误滚
    if (state.grabbed) {
      if (el.selectPanel && el.selectPanel.getBoundingClientRect) {
        // 选项面板内：靠近上下边缘时滚动面板本身
        var pr = el.selectPanel.getBoundingClientRect();
        if (state.cursor.x >= pr.left && state.cursor.x <= pr.right) {
          if (state.cursor.y < pr.top + 44) el.selectPanel.scrollTop -= 12;
          else if (state.cursor.y > pr.bottom - 44) el.selectPanel.scrollTop += 12;
        }
      } else {
        // 越靠近屏幕边缘滚得越快；光标在面板上时滚面板
        var edgeInner = scrollTargetAt(state.cursor.x, state.cursor.y);
        if (state.cursor.y < EDGE_ZONE) {
          var upDepth = 1 - state.cursor.y / EDGE_ZONE;
          var upSpeed = Math.round(EDGE_SPEED_MIN + upDepth * (EDGE_SPEED_MAX - EDGE_SPEED_MIN));
          if (edgeInner) edgeInner.scrollTop -= upSpeed;
          else window.scrollBy(0, -upSpeed);
        } else if (state.cursor.y > window.innerHeight - EDGE_ZONE) {
          var downDepth = 1 - (window.innerHeight - state.cursor.y) / EDGE_ZONE;
          var downSpeed = Math.round(EDGE_SPEED_MIN + downDepth * (EDGE_SPEED_MAX - EDGE_SPEED_MIN));
          if (edgeInner) edgeInner.scrollTop += downSpeed;
          else window.scrollBy(0, downSpeed);
        }
      }
    }
  }

  /* ---------- MediaPipe ---------- */
  function onResults(results) {
    var now = performance.now();
    var isTasks = !!(results && results.landmarks);
    var rawList = isTasks ? results.landmarks : ((results && results.multiHandLandmarks) || []);

    // tasks-vision 不做自拍镜像，手动把 x 翻过来，手往右移箭头就往右
    var hands = rawList.map(function (lm) {
      if (!isTasks) return lm;
      return lm.map(function (p) { return { x: 1 - p.x, y: p.y, z: p.z || 0 }; });
    });

    if (!hands.length) {
      if (now - state.lastHandAt > HAND_GRACE_MS) {
        state.cursor.visible = false;
        state.cursor.inited = false;
        state.grabbed = false;
        state.pinchActive = false;
        state.wasDetected = false;
        state.palmSince = 0;
        state.pointScroll = 0;
        clearHoverEl();
        if (el.cameraBox) el.cameraBox.classList.remove("is-detected");
        if (el.cursor) el.cursor.classList.remove("is-grabbed");
        setCameraLabel("没看到手 · 把手放进预览窗", false);
      }
      return;
    }

    state.lastHandAt = now;

    var lm = hands[0];
    var tip = lm[8];
    var center = lm[9];

    var mappedX = mapRange(tip.x, 0.18, 0.82) * window.innerWidth;
    var mappedY = mapRange(tip.y, 0.12, 0.86) * window.innerHeight;

    var hand = analyzeHand(lm);

    // 单伸食指 = 滚动模式：指上向上滚，指下向下滚
    state.pointScroll = 0;
    if (hand.indexOnly && !hand.pinch) {
      if (hand.pointUp) state.pointScroll = -1;
      else if (hand.pointDown) state.pointScroll = 1;
    }

    // 第一次识别到手：绿边 + 波纹 + 文字（短时间内反复丢失不重复提醒）
    if (!state.wasDetected) {
      state.wasDetected = true;
      if (el.cameraBox) el.cameraBox.classList.add("is-detected");
      if (now - (state.lastAnnounceAt || 0) > 3000) {
        state.lastAnnounceAt = now;
        if (el.cursor) {
          el.cursor.classList.remove("is-found");
          void el.cursor.offsetWidth;
          el.cursor.classList.add("is-found");
          setTimeout(function () { if (el.cursor) el.cursor.classList.remove("is-found"); }, 700);
        }
        setStatus("识别到手了 · 捏合拇指食指抓住鼠标", 2000);
      }
    }

    // 手离镜头太远时提示
    var handSpan = dist(lm[0], lm[9]);
    setCameraLabel(handSpan < 0.11 ? "手离镜头有点远，靠近一点" : "已识别 · 捏合抓鼠标，松开点击", true);

    // 指针第一次出现时先落在指尖上（此时还不会跟随移动）
    if (!state.cursor.inited) {
      state.cursor.x = mappedX;
      state.cursor.y = mappedY;
      state.cursor.visible = true;
      state.cursor.inited = true;
    }

    // 抓取状态：指针紧跟指尖；没抓住时蓝箭头也轻轻跟随，避免看起来“卡住”
    if (state.grabbed) {
      state.cursor.x = easeToward(state.cursor.x, mappedX, 2.0, 0.42, 0.94);
      state.cursor.y = easeToward(state.cursor.y, mappedY, 2.0, 0.42, 0.94);
      state.cursor.visible = true;
    } else if (state.cursor.inited) {
      state.cursor.x = easeToward(state.cursor.x, mappedX, 4, 0.12, 0.5);
      state.cursor.y = easeToward(state.cursor.y, mappedY, 4, 0.12, 0.5);
    }

    // 捏合开始 → 抓住鼠标（需保持 90ms，避免张手/换动作时的瞬间误判）
    var pinching = state.pinchActive ? hand.pinchRatio < PINCH_EXIT : hand.pinch;
    if (state.pinchActive) {
      if (!pinching) {
        // 松开 → 点击 / 进入
        state.pinchActive = false;
        state.grabbed = false;
        state.pinchSince = 0;
        state.palmBlockedUntil = now + 1200;
        state.palmArmed = false;
        state.pointScroll = 0;
        if (el.cursor) el.cursor.classList.remove("is-grabbed");

        if (state.overlayOpen) {
          if (state.selectedPage) {
            enterSelected();
          } else {
            var node = document.elementFromPoint
              ? document.elementFromPoint(state.cursor.x, state.cursor.y)
              : null;
            var hitCard = node && node.closest ? node.closest(".gesture-card") : null;
            if (hitCard && !hitCard.classList.contains("is-locked")) {
              selectPage(hitCard.getAttribute("data-page"));
            }
          }
        } else {
          // 高亮已停稳时点高亮元素；刚移上去则按箭头位置点，避免点到上一个按钮
          var preferred = (state.hoverEl && now - state.hoverSince >= 100) ? state.hoverEl : null;
          clickAt(state.cursor.x, state.cursor.y, preferred);
        }
      }
    } else if (pinching) {
      if (!state.pinchSince) state.pinchSince = now;
      if (now - state.pinchSince >= PINCH_HOLD_MS) {
        state.pinchActive = true;
        state.pinchSince = 0;
        state.grabbed = true;
        state.cursor.x = mappedX;
        state.cursor.y = mappedY;
        state.cursor.visible = true;
        state.cursor.inited = true;
        if (el.cursor) el.cursor.classList.add("is-grabbed");
        setStatus("已抓住鼠标 · 移动手对准，松开点击", 2200);
      }
    } else {
      state.pinchSince = 0;
    }

    // 五指张开保持不动 → 总览（松开捏合后要先把手指收回去，重新张开才生效）
    if (!state.overlayOpen && !state.grabbed && !el.selectPanel
      && hand.palmOpen && state.palmArmed && now > state.palmBlockedUntil) {
      if (!state.palmSince) {
        state.palmSince = now;
        state.palmAnchor = { x: center.x, y: center.y };
      } else if (Math.abs(center.x - state.palmAnchor.x) > 0.06
        || Math.abs(center.y - state.palmAnchor.y) > 0.06) {
        state.palmSince = now;
        state.palmAnchor = { x: center.x, y: center.y };
      }
      if (now - state.palmSince > PALM_HOLD_MS) {
        openOverlay();
        state.palmSince = 0;
      }
    } else if (hand.extended <= 2 && !state.grabbed) {
      state.palmSince = 0;
      state.palmArmed = true;
    }

    // 握拳 → 进入
    if (hand.fist && state.overlayOpen) {
      if (!state.fistSince) state.fistSince = now;
      if (now - state.fistSince > FIST_HOLD_MS && !state.busy) {
        state.busy = true;
        enterSelected();
        setTimeout(function () { state.busy = false; state.fistSince = 0; }, 900);
      }
    } else {
      state.fistSince = 0;
    }
  }

  /* ---------- 加载 ---------- */
  async function createModel() {
    // 测试用的替身
    if (window.__gestureModelStub) return window.__gestureModelStub;

    var vision = await import(TASKS_MODULE);
    var fileset = await vision.FilesetResolver.forVisionTasks(TASKS_WASM);

    var base = {
      runningMode: "VIDEO",
      numHands: 1,
      minHandDetectionConfidence: 0.5,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5
    };

    // 依次尝试：本地模型+GPU → 本地+CPU → 远程+GPU → 远程+CPU
    var attempts = [
      { delegate: "GPU", modelAssetPath: MODEL_LOCAL },
      { delegate: "CPU", modelAssetPath: MODEL_LOCAL },
      { delegate: "GPU", modelAssetPath: MODEL_REMOTE },
      { delegate: "CPU", modelAssetPath: MODEL_REMOTE }
    ];

    var lastErr = null;
    for (var i = 0; i < attempts.length; i++) {
      try {
        var opts = Object.assign({}, base, {
          baseOptions: {
            delegate: attempts[i].delegate,
            modelAssetPath: attempts[i].modelAssetPath
          }
        });
        return await vision.HandLandmarker.createFromOptions(fileset, opts);
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || new Error("手势模型初始化失败");
  }

  async function startCamera() {
    var stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 960 }, height: { ideal: 720 }, facingMode: "user" },
      audio: false
    });
    state.camera = stream;
    createPreview(stream);
  }

  async function initGestures() {
    el.hint = $("gesture-hint");
    el.pages = Array.prototype.slice.call(document.querySelectorAll(".gesture-hint-page"));
    el.status = $("gesture-hint-status");

    if (isMobileDevice()) {
      showHint(false);
      return;
    }

    showHint(true);
    setStatus("正在检测电脑摄像头…", 6000);
    startHintRotation();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setStatus("浏览器不支持摄像头，隔空手势已关闭", 4000);
      setTimeout(function () { showHint(false); }, 4200);
      return;
    }

    try {
      await startCamera();
    } catch (e) {
      setStatus("未检测到摄像头或未授权，隔空手势已关闭", 4000);
      setTimeout(function () { showHint(false); }, 4200);
      return;
    }

    setStatus("摄像头已开启，正在加载手势模型…首次约 10 秒", 20000);

    try {
      state.landmarker = await createModel();
    } catch (e) {
      setStatus("手势模型加载失败（需要联网），隔空手势已关闭", 4000);
      setTimeout(function () { showHint(false); }, 4200);
      return;
    }

    createCursor();
    buildOverlay();

    // GPU 推理 + 逐帧检测；同一帧视频只检测一次
    function detectLoop() {
      var v = state.video;
      if (state.landmarker && v && v.readyState >= 2 && v.videoWidth) {
        if (v.currentTime !== state.lastVideoTime) {
          state.lastVideoTime = v.currentTime;
          try {
            onResults(state.landmarker.detectForVideo(v, performance.now()));
          } catch (e) {
            // 单帧错误忽略，下一帧继续
          }
        }
      }
      requestAnimationFrame(detectLoop);
    }

    state.ready = true;
    setStatus("隔空手势已开启 · 捏合拇指食指抓住鼠标", 3000);
    setCameraLabel("寻找手掌…", false);

    requestAnimationFrame(tick);
    detectLoop();

    window.addEventListener("pagehide", function () {
      if (state.camera) state.camera.getTracks().forEach(function (t) { t.stop(); });
    });
  }

  // 新增了品牌首页：用户点“开始测评”进入测评后再启动摄像头和隔空手势，避免一打开网页就请求摄像头权限
  function bootGestures() {
    var landing = document.getElementById("page-landing");
    if (landing && landing.classList.contains("active")) {
      window.addEventListener("zhimao:enter", function () { setTimeout(initGestures, 350); }, { once: true });
      return;
    }
    setTimeout(initGestures, 500);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootGestures);
  } else {
    bootGestures();
  }
})();
