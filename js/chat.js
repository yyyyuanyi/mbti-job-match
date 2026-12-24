/*
 * chat.js — 职业助手聊天页
 * 后端：腾讯云 CloudBase 云函数（cloudfunctions/chat）
 * 模型：仅允许 GLM-4-Flash-250414 / GLM-4.6V-Flash / GLM-4.7-Flash
 */
(function () {
  "use strict";

  // 聊天接口地址（按顺序尝试）。CloudBase 免费版云函数只有 3 秒超时，回答稍长就会 504；
  // 推荐用同一仓库里的 netlify/functions/chat.mjs 部署到 Netlify Functions（免费版同步执行上限 60 秒）。
  // 用 GitHub Pages 访问时，请在下面第一项填 Netlify 的地址（https://你的站点名.netlify.app/chat）；
  // 页面本身部署在 Netlify（*.netlify.app）或 EdgeOne（*.edgeone.*）时，会自动优先使用同源的 /chat。
  var CHAT_ENDPOINTS = [
    "https://mbti-job-match.netlify.app/chat",
    "https://nb-chat-d8gylegdhc2b9059a-1546597293.ap-shanghai.app.tcloudbase.com/chat",
    "https://mbti-job-match-yba1nn1g.edgeone.run/chat"
  ];
  try {
    if (/(^|\.)edgeone\.(app|site|link|run)$/i.test(location.hostname) || /(^|\.)netlify\.app$/i.test(location.hostname)) {
      CHAT_ENDPOINTS.unshift(location.origin + "/chat");
    }
  } catch (e) {}
  var CHAT_ENDPOINT = CHAT_ENDPOINTS[0];
  var MODEL = "GLM-4-Flash-250414";

  // 用户反馈直接发到开发者邮箱：去 https://web3forms.com 用邮箱免费领 Access Key（每月 250 条），填在下面。
  // 这个 Key 按官方说明是公开的（相当于邮箱别名），不是密钥，可以放在前端代码里。
  var FEEDBACK_MAIL_KEY = "d5340765-6f8e-474f-af3f-1caf93c38c83";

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

    el.title.textContent = "职锚职业助手 · " + state.type;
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

  // 读取用户的测评报告快照（反馈时附上，方便开发者判断是助手问题还是操作问题）
  function getReportSnapshot() {
    var raw = "";
    try { raw = sessionStorage.getItem("mbti_report_session") || ""; } catch (e) {}
    if (!raw) { try { raw = localStorage.getItem("mbti_report_backup") || ""; } catch (e) {} }
    if (!raw) return null;
    try {
      var data = JSON.parse(raw);
      if (!data || !data.reportText || !data.mbtiType) return null;
      return {
        mbtiType: String(data.mbtiType || ""),
        userProfile: data.userProfile || {},
        matchedJobs: Array.isArray(data.matchedJobs) ? data.matchedJobs : [],
        reportText: String(data.reportText || "")
      };
    } catch (e) {
      return null;
    }
  }

  function buildFeedbackReportText(report) {
    if (!report) return "（未找到测评报告：用户可能还没有完成测评，或清除了浏览器数据）";
    var p = report.userProfile || {};
    var jobs = (report.matchedJobs || []).map(function (j) {
      var name = String((j && j.name) || "");
      return name ? name + (j && typeof j.score === "number" ? "（" + j.score + "分）" : "") : "";
    }).filter(Boolean).slice(0, 10);
    var lines = [
      "【MBTI 类型】" + (report.mbtiType || "未知"),
      "【学历】" + (p.education || "未填写") + "　【城市】" + (p.cityTier || "未填写") + "　【性别】" + (p.gender || "未填写"),
      "【意向专业】" + (p.major || "未填写"),
      "【证书奖项】" + (p.certificates || "未填写"),
      "【个人特长】" + (p.strengths || "未填写"),
      "【相关经历】" + (p.experience || "未填写"),
      "【身体情况】" + (p.health || "未填写"),
      "【推荐岗位（前 10）】" + (jobs.length ? jobs.join(" / ") : "无"),
      "",
      "【完整报告】",
      report.reportText.slice(0, 6000) + (report.reportText.length > 6000 ? "\n……（报告过长，已截断）" : "")
    ];
    return lines.join("\n");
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

  /* ---------- 回复逐字显示（避免整段答案突然全部弹出） ---------- */
  function canTypewrite() {
    return typeof window.requestAnimationFrame === "function"
      && !(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  // 把回复拆成「普通文字（逐字打出）」和「链接/加粗（整块出现）」片段
  function parseRichSegments(text) {
    var raw = String(text || "");
    var segs = [];
    var re = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<)]+)/g;
    var last = 0, m;
    function pushText(t) {
      if (!t) return;
      var parts = t.split(/\*\*([^*]+)\*\*/g);
      for (var i = 0; i < parts.length; i++) {
        if (!parts[i]) continue;
        segs.push({ type: "text", text: parts[i], bold: i % 2 === 1 });
      }
    }
    while ((m = re.exec(raw)) !== null) {
      pushText(raw.slice(last, m.index));
      if (m[1] && m[2]) segs.push({ type: "link", href: m[2], label: m[1] });
      else if (m[3]) segs.push({ type: "link", href: m[3], label: m[3] });
      last = re.lastIndex;
    }
    pushText(raw.slice(last));
    return segs;
  }

  var lastAutoScrollAt = 0;
  function scrollBottomThrottled() {
    var now = Date.now();
    if (now - lastAutoScrollAt < 120) return;
    lastAutoScrollAt = now;
    scrollBottom();
  }

  function typewriteBubble(bubble, text, done) {
    var segs = parseRichSegments(text);
    bubble.textContent = "";
    bubble.classList.add("is-typing");
    var finished = false;
    var raf = null;
    var st = { si: 0, ci: 0, node: null, strongEl: null };
    function finish() {
      if (finished) return;
      finished = true;
      if (raf) { try { cancelAnimationFrame(raf); } catch (e) {} }
      bubble.classList.remove("is-typing");
      bubble.removeEventListener("click", finish);
      bubble.innerHTML = renderRichText(text);
      if (typeof done === "function") done();
    }
    // 点一下正在打字的回复可以直接显示完整内容
    bubble.addEventListener("click", finish);
    function step() {
      if (finished) return;
      var quota = 2;
      while (quota > 0 && st.si < segs.length) {
        var seg = segs[st.si];
        if (seg.type === "link") {
          var a = document.createElement("a");
          a.href = seg.href;
          a.target = "_blank";
          a.rel = "noopener noreferrer";
          a.textContent = seg.label;
          bubble.appendChild(a);
          st.si++; st.ci = 0; st.node = null; st.strongEl = null;
          quota -= 4;
        } else {
          if (!st.node) {
            if (seg.bold) {
              if (!st.strongEl) {
                st.strongEl = document.createElement("strong");
                bubble.appendChild(st.strongEl);
              }
              st.node = document.createTextNode("");
              st.strongEl.appendChild(st.node);
            } else {
              st.strongEl = null;
              st.node = document.createTextNode("");
              bubble.appendChild(st.node);
            }
          }
          if (typeof st.node.appendData === "function") st.node.appendData(seg.text.charAt(st.ci));
          else st.node.textContent += seg.text.charAt(st.ci);
          st.ci++;
          quota--;
          if (st.ci >= seg.text.length) {
            st.si++; st.ci = 0; st.node = null; st.strongEl = null;
          }
        }
      }
      if (st.si >= segs.length) { finish(); return; }
      scrollBottomThrottled();
      raf = requestAnimationFrame(step);
    }
    raf = requestAnimationFrame(step);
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

  function addMessage(role, text, sources, instant) {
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
      if (!instant && canTypewrite() && text) {
        // 逐字显示，打完后再加上“参考来源”
        typewriteBubble(bubble, String(text), function () {
          var sb = buildSourcesEl(sources);
          if (sb) bubble.appendChild(sb);
          scrollBottom();
        });
      } else {
        bubble.innerHTML = renderRichText(text);
        var srcBox = buildSourcesEl(sources);
        if (srcBox) bubble.appendChild(srcBox);
      }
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

  // 把各种失败翻译成用户能看懂、知道下一步怎么做的提示（不要一律“联系不上助手”）
  function describeSendError(e) {
    var msg = String((e && e.message) || "");
    if (/等太久|超时|timeout|504|TIME_LIMIT/i.test(msg)) {
      return "云端响应超时了 ⏳ 云函数的超时时间太短（CloudBase 免费版只有 3 秒，正常回答需要 30 秒以上）。可以先点下面「再试一次」；如果是在 CloudBase 上，建议把后端换成 Netlify Functions 免费云函数（仓库里的 netlify/functions/chat.mjs）。";
    }
    if (/Failed to fetch|NetworkError|Load failed|network|fetch/i.test(msg)) {
      return "没有收到云端的回复 🌐 可能是云函数超时或网关报错被浏览器拦下了。点「再试一次」；如果反复出现，请检查云函数超时时间（至少 30 秒）、部署状态和网络。";
    }
    if (/余额不足|1113|欠费/.test(msg)) return "智谱账户余额不足了 💰 需要到智谱开放平台充值或更换 API Key。";
    if (/API Key|Key|令牌|401|过期/i.test(msg)) return "云函数的智谱 API Key 可能无效或过期了 🔑 需要到 CloudBase 检查 ZHIPU_API_KEY。";
    if (/未配置/.test(msg)) return "云函数还没配置智谱 Key，需要先去 CloudBase 设置环境变量 ZHIPU_API_KEY 哦。";
    if (/访问量过大|繁忙|稍后再试|429|1302/.test(msg)) return "助手这会儿有点忙，过一会儿再点「再试一次」吧 🙏";
    if (/内容|敏感|审核|1301/.test(msg)) return "这个问题涉及的内容我可能不太方便回答，换个说法或换个话题试试吧。";
    return "这次没有成功拿到回复 😥" + (msg ? "（" + msg.slice(0, 120) + "）" : "") + " 可以点「再试一次」重新发送。";
  }

  function addErrorReply(tip, retryContent) {
    var bubble = addMessage("assistant", tip, null, true);
    if (bubble && retryContent) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "msg-retry";
      btn.textContent = "🔄 再试一次";
      btn.addEventListener("click", function () {
        var wrap = bubble.parentNode;
        if (wrap && wrap.parentNode) wrap.parentNode.removeChild(wrap);
        send(retryContent, true);
      });
      bubble.appendChild(btn);
    }
    return bubble;
  }

  async function send(text, isRetry) {
    var content = String(text || "").trim();
    if (!content || state.busy) return;

    if (!isRetry) {
      el.input.value = "";
      el.chips.hidden = true;
      addMessage("user", content);
      state.messages.push({ role: "user", content: content });
    }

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
      addErrorReply(describeSendError(e), content);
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

  // 把反馈直接发到开发者邮箱（Web3Forms 免费接口，浏览器端调用，官方支持跨域）
  // 注意：字段名必须用英文（Web3Forms 邮件模板会按 Latin-1 解码中文键名，导致标题乱码）；中文内容统一放在 message 里
  function submitFeedbackEmail(key, record) {
    var pageUrl = "";
    try { pageUrl = String(location.href || "").slice(0, 200); } catch (e) {}
    var reportText = buildFeedbackReportText(record.report || null);
    var message = "反馈类型：" + record.category
      + "\n反馈内容：" + record.content
      + "\n联系方式：" + (record.contact || "未填写")
      + "\n人格类型：" + state.type
      + "\n提交时间：" + record.time
      + "\n页面地址：" + pageUrl
      + "\n\n—— 用户的测评报告 ——\n" + reportText;
    var body = {
      access_key: key,
      subject: "【职业助手反馈】" + record.category + "（" + state.type + "）",
      from_name: "职业助手用户反馈",
      message: message,
      category: record.category,
      content: record.content,
      contact: record.contact || "未填写",
      mbti: state.type,
      time: record.time,
      page: pageUrl,
      report: reportText,
      botcheck: ""
    };
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 15000);
    // 用 FormData 提交（浏览器不触发跨域预检；Web3Forms 的 OPTIONS 预检会返回 403）
    var fd = new FormData();
    Object.keys(body).forEach(function (k) { fd.append(k, body[k]); });
    return fetch("https://api.web3forms.com/submit", {
      method: "POST",
      headers: { "Accept": "application/json" },
      body: fd,
      signal: ctrl.signal
    }).then(function (res) {
      clearTimeout(timer);
      return res.json().then(function (d) { return !!(d && d.success); }, function () { return false; });
    }, function () {
      clearTimeout(timer);
      return false;
    });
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
    var reportSnapshot = getReportSnapshot();
    var record = { category: feedbackState.category, content: content, contact: contact, time: new Date().toISOString(), report: reportSnapshot };
    if (reportSnapshot) {
      payload.feedback.mbti = reportSnapshot.mbtiType || state.type;
      payload.feedback.reportSummary = {
        mbtiType: reportSnapshot.mbtiType,
        userProfile: reportSnapshot.userProfile,
        matchedJobs: (reportSnapshot.matchedJobs || []).slice(0, 10).map(function (j) { return { name: j.name, score: j.score }; })
      };
    }
    // 云端记录（日志 / webhook）和邮件通知同时进行，任意一个成功就算提交成功
    var mailKey = String(FEEDBACK_MAIL_KEY || "").trim();
    var mailPromise = mailKey ? submitFeedbackEmail(mailKey, record) : Promise.resolve(false);
    var serverOk = false;
    try {
      await submitFeedbackToServer(payload);
      serverOk = true;
    } catch (e) {
      serverOk = false;
    }
    var mailOk = false;
    try { mailOk = await mailPromise; } catch (e) { mailOk = false; }

    if (serverOk || mailOk) {
      saveFeedbackLocal(record);
      var form = $("feedback-form");
      var done = $("feedback-done");
      var doneText = $("feedback-done-text");
      if (doneText) {
        doneText.textContent = mailOk ? "已经发送到开发者邮箱啦，会认真看的～" : "我们已经收到啦，会认真看的～";
      }
      if (form) form.hidden = true;
      if (done) done.hidden = false;
      if (contentEl) contentEl.value = "";
      if (contactEl) contactEl.value = "";
      var count = $("feedback-count");
      if (count) count.textContent = "0";
    } else {
      // 都失败时也先存在本机，避免用户白写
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
    }
    feedbackState.busy = false;
    if (submit) { submit.disabled = false; submit.textContent = "提交反馈"; }
  }

  function bindFeedback() {
    var avatar = $("avatar");
    var mailBtn = $("avatar-feedback");
    if (avatar) {
      avatar.addEventListener("click", openFeedback);
      avatar.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openFeedback(); }
      });
    }
    if (mailBtn) mailBtn.addEventListener("click", openFeedback);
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
