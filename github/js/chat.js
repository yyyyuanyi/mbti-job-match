/*
 * chat.js — 职业助手聊天页
 * 后端：腾讯云 CloudBase 云函数（cloudfunctions/chat）
 * 模型：仅允许 GLM-4-Flash-250414 / GLM-4.6V-Flash / GLM-4.7-Flash
 */
(function () {
  "use strict";

  // 部署后用「HTTP 网关」里配置的访问地址替换这里（域名 + 触发路径）
  var CHAT_ENDPOINTS = [
    "https://nb-chat-d8gylegdhc2b9059a-1546597293.ap-shanghai.app.tcloudbase.com/chat"
  ];
  var CHAT_ENDPOINT = CHAT_ENDPOINTS[0];
  var MODEL = "GLM-4-Flash-250414";

  var TYPES = ["INTJ", "INTP", "ENTJ", "ENTP", "INFJ", "INFP", "ENFJ", "ENFP",
               "ISTJ", "ISFJ", "ISTP", "ISFP", "ESTJ", "ESFJ", "ESTP", "ESFP"];

  var CHIPS = [
    "最近有点迷茫，想找个人聊聊",
    "我的性格适合做什么工作？",
    "教我写一份简历",
    "面试要怎么准备？",
    "今天有点累，陪我聊会儿",
    "没找到合适的岗位吗？"
  ];

  var state = {
    type: "ENFJ",
    messages: [],
    busy: false
  };

  var el = {};

  function $(id) { return document.getElementById(id); }

  function resolveType() {
    var fromUrl = "";
    try { fromUrl = new URLSearchParams(location.search).get("type") || ""; } catch (e) {}
    var stored = "";
    try { stored = localStorage.getItem("mbti_type") || ""; } catch (e) {}
    var t = String(fromUrl || stored).toUpperCase();
    return TYPES.indexOf(t) !== -1 ? t : "ENFJ";
  }

  /* ---------- 头像 ---------- */
  function buildEyes(data) {
    var html = "";
    (data.eyes || []).forEach(function (e) {
      var r = e.r || 10;
      html += '<g transform="translate(' + e.x + ',' + e.y + ')">'
        + '<g class="p-gaze">'
        + '<circle r="' + (r * 1.12) + '" fill="#262029"/>'
        + '<circle cx="' + (-r * 0.34) + '" cy="' + (-r * 0.38) + '" r="' + (r * 0.3) + '" fill="#fff" opacity=".85"/>'
        + '</g>'
        + '<rect class="p-lid" x="' + (-r * 1.7) + '" y="' + (-r * 1.5) + '" width="' + (r * 3.4) + '" height="' + (r * 3.0) + '" rx="' + (r * 0.9) + '" fill="' + (e.skin || "#e6c7b4") + '"/>'
        + '</g>';
    });
    return html;
  }

  function buildMouth(data) {
    var m = data.mouth;
    if (!m) return "";
    var w = m.w, h = m.h;
    var skin = (data.eyes && data.eyes[0] && data.eyes[0].skin) || "#e6c7b4";
    return '<g class="p-mouth" transform="translate(' + m.x + ',' + m.y + ')">'
      + '<ellipse rx="' + (w * 0.72) + '" ry="' + (h * 1.05) + '" fill="' + skin + '" filter="url(#c-soft)"/>'
      + '<path class="p-mouth-smile" d="M ' + (-w * 0.42) + ' 0 Q 0 ' + (h * 0.55) + ' ' + (w * 0.42) + ' 0"'
      + ' fill="none" stroke="#5d3438" stroke-width="' + Math.max(1.8, h * 0.26) + '" stroke-linecap="round"/>'
      + '<g class="p-mouth-open">'
      + '<ellipse rx="' + (w * 0.34) + '" ry="' + (h * 0.55) + '" fill="#5d3438"/>'
      + '<rect x="' + (-w * 0.28) + '" y="' + (-h * 0.5) + '" width="' + (w * 0.56) + '" height="' + (h * 0.3) + '" rx="' + (h * 0.12) + '" fill="#fffdf8"/>'
      + '</g></g>';
  }

  function renderAvatar() {
    var personas = window.PERSONAS || {};
    var data = personas[state.type];
    var shown = state.type;
    if (!data && window.PERSONA_FALLBACK && personas[window.PERSONA_FALLBACK[state.type]]) {
      shown = window.PERSONA_FALLBACK[state.type];
      data = personas[shown];
    }
    if (!data) return null;

    var fig = el.figure;
    fig.style.aspectRatio = data.w + " / " + data.h;

    // 每个人格单独取景：有的露出半身，有的展示全身
    var av = data.avatar || { w: 255, top: 7, left: 0 };
    fig.style.width = av.w + "%";
    fig.style.top = av.top + "%";
    fig.style.left = "calc(50% + " + (av.left || 0) + "%)";

    el.img.onerror = function () {
      el.img.onerror = null;
      el.img.src = data.src; // 透明图缺失时退回原图
    };
    el.img.src = "assets/personas/avatar/" + shown + ".png";
    el.img.alt = state.type + " 人格形象";
    el.svg.setAttribute("viewBox", "0 0 " + data.w + " " + data.h);
    el.svg.innerHTML = '<defs><filter id="c-soft" x="-50%" y="-50%" width="200%" height="200%">'
      + '<feGaussianBlur stdDeviation="' + (data.mouth ? Math.max(4, data.mouth.h * 0.42) : 6) + '"/></filter></defs>'
      + buildEyes(data) + buildMouth(data);

    el.title.textContent = "职业助手 · " + state.type;
    return data;
  }

  /* ---------- 消息渲染 ---------- */
  function scrollBottom() {
    var top = document.body.scrollHeight;
    if (typeof window.scrollTo === "function") {
      try { window.scrollTo({ top: top, behavior: "smooth" }); } catch (e) { window.scrollTo(0, top); }
    }
  }

  function getProfile() {
    try {
      var raw = localStorage.getItem("mbti_profile");
      if (!raw) return null;
      var p = JSON.parse(raw);
      return p && typeof p === "object" ? p : null;
    } catch (e) {
      return null;
    }
  }

  // 报告页算出的前 8 个匹配岗位（名称 + 分数），给助手做参考；用户主动提到的其他岗位也能正常分析
  function getMatchedJobs() {
    try {
      var raw = sessionStorage.getItem("mbti_report_session");
      if (!raw) return [];
      var data = JSON.parse(raw);
      var jobs = data && Array.isArray(data.matchedJobs) ? data.matchedJobs : [];
      return jobs.slice(0, 8).map(function (j) {
        var name = String((j && j.name) || "").slice(0, 24);
        if (!name) return "";
        return name + (j && typeof j.score === "number" ? "（" + j.score + "分）" : "");
      }).filter(Boolean);
    } catch (e) {
      return [];
    }
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  // 把 AI 回复里的 Markdown 链接、裸网址、加粗转成可点击的 HTML（先转义防注入）
  function renderRichText(text) {
    var s = escapeHtml(String(text || ""));
    var tokens = [];

    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, function (m, label, url) {
      tokens.push('<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + label + "</a>");
      return "\u0000" + (tokens.length - 1) + "\u0000";
    });
    s = s.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, function (m, pre, url) {
      tokens.push('<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + url + "</a>");
      return pre + "\u0000" + (tokens.length - 1) + "\u0000";
    });
    s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/\u0000(\d+)\u0000/g, function (m, idx) {
      return tokens[Number(idx)] || "";
    });
    return s;
  }

  // 专家观点的出处块：每次引用专家都附上来源与原文链接，避免“无出处引用”
  function buildSourcesEl(sources) {
    if (!sources || !sources.length) return null;
    var seen = {};
    var box = document.createElement("div");
    box.className = "msg-sources";
    var label = document.createElement("span");
    label.className = "msg-sources-label";
    label.textContent = "📎 参考来源：";
    box.appendChild(label);
    sources.forEach(function (s) {
      if (!s || !s.url || !s.expert) return;
      var key = s.url + "|" + s.expert;
      if (seen[key]) return;
      seen[key] = true;
      var a = document.createElement("a");
      a.className = "msg-sources-item";
      a.href = s.url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = s.expert + "（" + (s.org || "") + "）· " + (s.source || "") + " " + (s.date || "") + " · 原文";
      if (s.sourceTitle) a.title = s.sourceTitle;
      box.appendChild(a);
    });
    return box.childNodes.length > 1 ? box : null;
  }

  function addMessage(role, text, sources) {
    var wrap = document.createElement("div");
    wrap.className = "msg " + (role === "user" ? "msg-user" : "msg-assistant");

    if (role === "assistant") {
      var av = document.createElement("div");
      av.className = "msg-avatar";
      var im = document.createElement("img");
      var personas = window.PERSONAS || {};
      var data = personas[state.type] || personas[(window.PERSONA_FALLBACK || {})[state.type]];
      if (data) {
        im.onerror = function () { im.onerror = null; im.src = data.src; };
        im.src = data.src.replace("/clean/", "/avatar/");
      }
      av.appendChild(im);
      wrap.appendChild(av);
    }

    var bubble = document.createElement("div");
    bubble.className = "msg-bubble";
    if (role === "assistant") {
      bubble.innerHTML = renderRichText(text);
      var srcBox = buildSourcesEl(sources);
      if (srcBox) bubble.appendChild(srcBox);
    } else {
      bubble.textContent = text;
    }
    wrap.appendChild(bubble);

    el.messages.appendChild(wrap);
    scrollBottom();
    return bubble;
  }

  function addTyping() {
    var wrap = document.createElement("div");
    wrap.className = "msg msg-assistant";
    var av = document.createElement("div");
    av.className = "msg-avatar";
    var im = document.createElement("img");
    var personas = window.PERSONAS || {};
    var data = personas[state.type] || personas[(window.PERSONA_FALLBACK || {})[state.type]];
    if (data) im.src = data.src;
    av.appendChild(im);

    var bubble = document.createElement("div");
    bubble.className = "msg-bubble";
    bubble.innerHTML = '<span class="typing"><i></i><i></i><i></i></span>';

    wrap.appendChild(av);
    wrap.appendChild(bubble);
    el.messages.appendChild(wrap);
    scrollBottom();
    return wrap;
  }

  /* ---------- 发送 ---------- */
  function setBusy(busy) {
    state.busy = !!busy;
    el.send.disabled = busy;
    el.avatar.classList.toggle("is-talking", busy);
  }

  function readReply(data) {
    var d = data && data.data && data.data.reply ? data.data : data;
    if (d && d.reply) {
      return {
        reply: String(d.reply),
        sources: Array.isArray(d.sources) ? d.sources : []
      };
    }
    if (data && data.error) throw new Error(data.error);
    return null;
  }

  async function requestReply(history) {
    var payload = {
      mbti: state.type,
      model: MODEL,
      messages: history.slice(-12)
    };
    var profile = getProfile();
    if (profile) payload.profile = profile;
    var matchedJobs = getMatchedJobs();
    if (matchedJobs.length) payload.matchedJobs = matchedJobs;

    var lastErr = null;
    for (var i = 0; i < CHAT_ENDPOINTS.length; i++) {
      var ctrl = new AbortController();
      // 模型写长回答可能要十几秒，超时要给足（函数那边最长等 20 秒）
      var timer = setTimeout(function () { ctrl.abort(); }, 28000);
      try {
        var res = await fetch(CHAT_ENDPOINTS[i], {
          method: "POST",
          // 用简单请求类型，避免浏览器发 OPTIONS 预检（函数端仍按 JSON 解析）
          headers: { "Content-Type": "text/plain;charset=UTF-8" },
          body: JSON.stringify(payload),
          signal: ctrl.signal
        });
        clearTimeout(timer);

        var data = null;
        try { data = await res.json(); } catch (e) {}

        if (res.ok === false) {
          var msg = (data && data.error) || ("HTTP " + res.status);
          throw new Error(msg);
        }
        var parsed = readReply(data);
        if (parsed) return parsed;
        lastErr = new Error("返回格式异常");
      } catch (e) {
        clearTimeout(timer);
        if (e && e.name === "AbortError") {
          lastErr = new Error("等太久了，超时了，再发一次试试吧");
        } else {
          lastErr = e;
        }
      }
    }
    throw lastErr || new Error("请求失败");
  }

  async function send(text) {
    var content = String(text || "").trim();
    if (!content || state.busy) return;

    el.input.value = "";
    el.chips.hidden = true;

    addMessage("user", content);
    state.messages.push({ role: "user", content: content });

    var typing = addTyping();
    setBusy(true);

    try {
      var res = await requestReply(state.messages);
      typing.remove();
      addMessage("assistant", res.reply, res.sources);
      state.messages.push({ role: "assistant", content: res.reply });
      el.avatar.classList.add("is-talking");
      setTimeout(function () { el.avatar.classList.remove("is-talking"); }, 1400);
    } catch (e) {
      typing.remove();
      var msg = (e && e.message) || "";
      var tip = "抱歉，暂时联系不上助手。请确认云函数已部署，或稍后再试。";
      if (/超时|等太久/.test(msg)) tip = "抱歉，刚刚等太久超时了 😅 再发一次试试吧。";
      else if (/访问量过大|繁忙|稍后再试/.test(msg)) tip = "助手这会儿有点忙，过一会儿再找我聊吧 🙏";
      else if (/未配置/.test(msg)) tip = "云函数还没配置智谱 Key，需要先去 CloudBase 设置哦。";
      addMessage("assistant", tip);
    } finally {
      setBusy(false);
      el.input.focus();
    }
  }

  /* ---------- 导出聊天记录 ---------- */
  function pad(n) { return (n < 10 ? "0" : "") + n; }

  function exportChat() {
    var now = new Date();
    var head = "职业助手 · 聊天记录\n"
      + "人格类型：" + state.type + "\n"
      + "导出时间：" + now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate())
      + " " + pad(now.getHours()) + ":" + pad(now.getMinutes()) + "\n"
      + "----------------------------------------\n\n";

    var body = state.messages.map(function (m) {
      return (m.role === "user" ? "我：" : "助手：") + m.content + "\n";
    }).join("\n");

    var text = head + (body || "（暂无对话内容）\n");
    var blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "职业助手-聊天记录-" + now.getFullYear() + pad(now.getMonth() + 1) + pad(now.getDate())
      + "-" + pad(now.getHours()) + pad(now.getMinutes()) + ".txt";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }

  /* ---------- 点击 MBTI 人物：反馈图层 ---------- */
  var feedbackState = { category: "功能建议", busy: false };

  function setFeedbackCat(cat) {
    feedbackState.category = cat;
    var cats = document.querySelectorAll(".feedback-cat");
    for (var i = 0; i < cats.length; i++) {
      var on = cats[i].getAttribute("data-cat") === cat;
      cats[i].classList.toggle("is-active", on);
      cats[i].setAttribute("aria-pressed", on ? "true" : "false");
    }
  }

  function showFeedbackMsg(html) {
    var msg = $("feedback-msg");
    if (!msg) return;
    if (!html) { msg.hidden = true; msg.innerHTML = ""; return; }
    msg.hidden = false;
    msg.innerHTML = html;
  }

  function resetFeedback(keepContact) {
    var content = $("feedback-content");
    var contact = $("feedback-contact");
    if (content) content.value = "";
    if (contact && !keepContact) contact.value = "";
    var count = $("feedback-count");
    if (count) count.textContent = "0";
    setFeedbackCat("功能建议");
    showFeedbackMsg("");
    var form = $("feedback-form");
    var done = $("feedback-done");
    if (form) form.hidden = false;
    if (done) done.hidden = true;
    var submit = $("feedback-submit");
    if (submit) { submit.disabled = false; submit.textContent = "提交反馈"; }
  }

  function openFeedback() {
    var overlay = $("feedback-overlay");
    if (!overlay) return;
    resetFeedback(true);
    overlay.hidden = false;
    document.body.classList.add("feedback-open");
    var content = $("feedback-content");
    if (content && typeof content.focus === "function") {
      setTimeout(function () { try { content.focus(); } catch (e) {} }, 30);
    }
  }

  function closeFeedback() {
    var overlay = $("feedback-overlay");
    if (!overlay) return;
    overlay.hidden = true;
    document.body.classList.remove("feedback-open");
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return false; });
    }
    try {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.left = "-9999px";
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand && document.execCommand("copy");
      document.body.removeChild(ta);
      return Promise.resolve(!!ok);
    } catch (e) { return Promise.resolve(false); }
  }

  function saveFeedbackLocal(record) {
    try {
      var key = "mbti_feedback_local";
      var list = JSON.parse(localStorage.getItem(key) || "[]");
      if (!Array.isArray(list)) list = [];
      list.unshift(record);
      localStorage.setItem(key, JSON.stringify(list.slice(0, 20)));
    } catch (e) {}
  }

  async function submitFeedbackToServer(payload) {
    var lastErr = null;
    for (var i = 0; i < CHAT_ENDPOINTS.length; i++) {
      var ctrl = new AbortController();
      var timer = setTimeout(function () { ctrl.abort(); }, 15000);
      try {
        var res = await fetch(CHAT_ENDPOINTS[i], {
          method: "POST",
          // 与聊天请求一致：用简单请求类型避免预检
          headers: { "Content-Type": "text/plain;charset=UTF-8" },
          body: JSON.stringify(payload),
          signal: ctrl.signal
        });
        clearTimeout(timer);
        var data = null;
        try { data = await res.json(); } catch (e) {}
        if (res.ok === false) throw new Error((data && data.error) || ("HTTP " + res.status));
        if (data && data.ok) return data;
        throw new Error((data && data.error) || "提交失败");
      } catch (e) {
        clearTimeout(timer);
        lastErr = (e && e.name === "AbortError") ? new Error("等太久了，超时了") : e;
      }
    }
    throw lastErr || new Error("提交失败");
  }

  async function submitFeedback() {
    if (feedbackState.busy) return;
    var contentEl = $("feedback-content");
    var contactEl = $("feedback-contact");
    var content = String((contentEl && contentEl.value) || "").trim();
    var contact = String((contactEl && contactEl.value) || "").trim();
    if (content.length < 2) {
      showFeedbackMsg("先写两句你想反馈的内容再提交吧～");
      if (contentEl) contentEl.focus();
      return;
    }
    if (content.length > 500) content = content.slice(0, 500);
    showFeedbackMsg("");
    feedbackState.busy = true;
    var submit = $("feedback-submit");
    if (submit) { submit.disabled = true; submit.textContent = "提交中…"; }
    var payload = {
      type: "feedback",
      mbti: state.type,
      feedback: { category: feedbackState.category, content: content, contact: contact }
    };
    var record = { category: feedbackState.category, content: content, contact: contact, time: new Date().toISOString() };
    try {
      await submitFeedbackToServer(payload);
      saveFeedbackLocal(record);
      var form = $("feedback-form");
      var done = $("feedback-done");
      if (form) form.hidden = true;
      if (done) done.hidden = false;
      if (contentEl) contentEl.value = "";
      if (contactEl) contactEl.value = "";
      var count = $("feedback-count");
      if (count) count.textContent = "0";
    } catch (e) {
      // 提交失败时也先存在本机，避免用户白写
      saveFeedbackLocal(record);
      var fullText = "【职业助手反馈】\n类型：" + record.category + "\n内容：" + record.content
        + (record.contact ? "\n联系方式：" + record.contact : "");
      showFeedbackMsg("暂时没能提交成功 😥 反馈内容已暂存在本机，也可以 <a href=\"javascript:void(0)\" id=\"feedback-copy\">复制反馈内容</a> 直接发给开发者。");
      var copyLink = $("feedback-copy");
      if (copyLink) copyLink.addEventListener("click", function () {
        copyText(fullText).then(function (ok) {
          showFeedbackMsg(ok ? "已复制，可以直接发给开发者啦。" : "复制没成功，请手动选中反馈内容复制一下。");
        });
      });
    } finally {
      feedbackState.busy = false;
      if (submit) { submit.disabled = false; submit.textContent = "提交反馈"; }
    }
  }

  function bindFeedback() {
    var avatar = $("avatar");
    var tip = $("avatar-tip");
    if (avatar) {
      avatar.addEventListener("click", openFeedback);
      avatar.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openFeedback(); }
      });
    }
    if (tip) tip.addEventListener("click", openFeedback);
    var close = $("feedback-close");
    if (close) close.addEventListener("click", closeFeedback);
    var cancel = $("feedback-cancel");
    if (cancel) cancel.addEventListener("click", closeFeedback);
    var doneClose = $("feedback-done-close");
    if (doneClose) doneClose.addEventListener("click", closeFeedback);
    var overlay = $("feedback-overlay");
    if (overlay) overlay.addEventListener("click", function (e) { if (e.target === overlay) closeFeedback(); });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && overlay && !overlay.hidden) closeFeedback();
    });
    var cats = document.querySelectorAll(".feedback-cat");
    for (var i = 0; i < cats.length; i++) {
      (function (btn) {
        btn.addEventListener("click", function () { setFeedbackCat(btn.getAttribute("data-cat")); });
      })(cats[i]);
    }
    var content = $("feedback-content");
    if (content) content.addEventListener("input", function () {
      var count = $("feedback-count");
      if (count) count.textContent = String(Math.min(content.value.length, 500));
    });
    var form = $("feedback-form");
    if (form) form.addEventListener("submit", function (e) { e.preventDefault(); submitFeedback(); });
  }

  /* ---------- 初始化 ---------- */
  function init() {
    el.main = $("chat-main");
    el.messages = $("messages");
    el.chips = $("chips");
    el.input = $("chat-input");
    el.send = $("btn-send");
    el.avatar = $("avatar");
    el.figure = $("avatar-figure");
    el.img = $("avatar-img");
    el.svg = $("avatar-svg");
    el.title = $("chat-title");

    state.type = resolveType();
    renderAvatar();
    bindFeedback();

    // 推荐问题
    CHIPS.forEach(function (text) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "chip";
      btn.textContent = text;
      btn.addEventListener("click", function () { send(text); });
      el.chips.appendChild(btn);
    });

    $("btn-send").addEventListener("click", function () { send(el.input.value); });
    el.input.addEventListener("keydown", function (e) {
      // 中文输入法回车确认时不要误发送
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        send(el.input.value);
      }
    });

    $("btn-export").addEventListener("click", exportChat);

    $("btn-clear").addEventListener("click", function () {
      state.messages = [];
      el.messages.innerHTML = "";
      el.chips.hidden = false;
      el.input.value = "";
      el.input.focus();
    });

    $("btn-back").addEventListener("click", function () {
      if (history.length > 1) history.back();
      else location.href = "index.html";
    });

    // 出场：说一句招呼，配合嘴部动作
    setTimeout(function () {
      el.avatar.classList.add("is-talking");
      setTimeout(function () { el.avatar.classList.remove("is-talking"); }, 2600);
    }, 500);
  }

  document.addEventListener("DOMContentLoaded", init);
})();
