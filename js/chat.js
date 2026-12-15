/*
 * chat.js — 职业助手聊天页
 * 后端：腾讯云 CloudBase 云函数（cloudfunctions/chat）
 * 模型：仅允许 GLM-4-Flash-250414 / GLM-4.6V-Flash / GLM-4.7-Flash
 */
(function () {
  "use strict";

  // 部署后用「HTTP 网关」里配置的访问地址替换这里（域名 + 触发路径）
  var CHAT_ENDPOINTS = [
    "https://nb-chat-d8gylegdhc2b9059a-1546597293.ap-shanghai.app.tcloudbase.com/chat",
    "https://nb-chat-d8gylegdhc2b9059a-1546597293.ap-shanghai.app.tcloudbase.com/",
    "https://nb-chat-d8gylegdhc2b9059a.service.tcloudbase.com/chat"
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
    messages: []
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

  function addMessage(role, text) {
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
    if (role === "assistant") bubble.innerHTML = renderRichText(text);
    else bubble.textContent = text;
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
    el.send.disabled = busy;
    el.avatar.classList.toggle("is-talking", busy);
  }

  function isBizError(e) {
    return !!(e && e.message && /未配置|无效的人格|消息不能为空|服务异常|模型请求/.test(e.message));
  }

  function toBase64Utf8(str) {
    var bytes = new TextEncoder().encode(str);
    var bin = "";
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  // JSONP：用 <script> 发 GET 请求，不受浏览器跨域限制（网关没开 CORS 时用）
  function jsonpRequest(endpoint, payload, timeoutMs) {
    return new Promise(function (resolve, reject) {
      var cbName = "__chat_cb_" + Date.now() + "_" + Math.floor(Math.random() * 1e6);
      var script = document.createElement("script");
      var timer = setTimeout(function () { cleanup(); reject(new Error("请求超时")); }, timeoutMs);

      function cleanup() {
        clearTimeout(timer);
        try { delete window[cbName]; } catch (e) { window[cbName] = undefined; }
        if (script.parentNode) script.parentNode.removeChild(script);
      }

      window[cbName] = function (data) {
        cleanup();
        if (data && data.reply) resolve(String(data.reply));
        else if (data && data.data && data.data.reply) resolve(String(data.data.reply));
        else if (data && data.error) reject(new Error(data.error));
        else reject(new Error("返回格式异常"));
      };

      script.onerror = function () { cleanup(); reject(new Error("网络错误")); };

      // 精简历史，避免 URL 过长
      var short = {
        mbti: payload.mbti,
        model: payload.model,
        messages: (payload.messages || []).slice(-4).map(function (m) {
          return { role: m.role, content: String(m.content || "").slice(0, 200) };
        })
      };
      if (payload.profile) short.profile = payload.profile;
      var url = endpoint + (endpoint.indexOf("?") === -1 ? "?" : "&")
        + "callback=" + encodeURIComponent(cbName)
        + "&d=" + encodeURIComponent(toBase64Utf8(JSON.stringify(short)));
      script.src = url;
      script.async = true;
      document.head.appendChild(script);
    });
  }

  function readReply(data) {
    if (data && data.reply) return String(data.reply);
    if (data && data.data && data.data.reply) return String(data.data.reply);
    if (data && data.error) throw new Error(data.error);
    return "";
  }

  async function requestReply(history) {
    var payload = {
      mbti: state.type,
      model: MODEL,
      messages: history.slice(-12)
    };
    var profile = getProfile();
    if (profile) payload.profile = profile;

    var lastErr = null;
    for (var i = 0; i < CHAT_ENDPOINTS.length; i++) {
      var endpoint = CHAT_ENDPOINTS[i];

      // 先试普通 POST
      var ctrl = new AbortController();
      var timer = setTimeout(function () { ctrl.abort(); }, 8000);
      try {
        var res = await fetch(endpoint, {
          method: "POST",
          // 用简单请求类型，避免浏览器发 OPTIONS 预检（函数端仍按 JSON 解析）
          headers: { "Content-Type": "text/plain;charset=UTF-8" },
          body: JSON.stringify(payload),
          signal: ctrl.signal
        });
        clearTimeout(timer);

        if (res.ok !== false) {
          var data = await res.json();
          var reply = readReply(data);
          if (reply) return reply;
          lastErr = new Error("返回格式异常");
        } else {
          lastErr = new Error("HTTP " + res.status);
        }
      } catch (e) {
        clearTimeout(timer);
        if (isBizError(e)) throw e;
        lastErr = e;
      }

      // POST 不通（多半是跨域被拦），改用 JSONP
      try {
        return await jsonpRequest(endpoint, payload, 25000);
      } catch (e2) {
        if (isBizError(e2)) throw e2;
        lastErr = e2;
      }
    }
    throw lastErr || new Error("请求失败");
  }

  async function send(text) {
    var content = String(text || "").trim();
    if (!content) return;

    el.input.value = "";
    el.chips.hidden = true;

    addMessage("user", content);
    state.messages.push({ role: "user", content: content });

    var typing = addTyping();
    setBusy(true);

    try {
      var reply = await requestReply(state.messages);
      typing.remove();
      addMessage("assistant", reply);
      state.messages.push({ role: "assistant", content: reply });
      el.avatar.classList.add("is-talking");
      setTimeout(function () { el.avatar.classList.remove("is-talking"); }, 1400);
    } catch (e) {
      typing.remove();
      addMessage("assistant", "抱歉，暂时联系不上助手。请确认云函数已部署，或稍后再试。");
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
