/*
 * main.js — 页面流程控制（编排层）
 * 依赖：mbti.js（题目）、jobs.js（岗位）、filter.js（过滤）、match.js（打分）、report.js（报告）
 */
(function () {
  "use strict";

  var QUESTIONS = window.APP_DATA.QUESTIONS || [];
  var OPTIONS = window.APP_DATA.OPTIONS || [];

  var DIM_ORDER = ["EI", "SN", "TF", "JP"];
  var DIM_LETTER = { EI: ["E", "I"], SN: ["S", "N"], TF: ["T", "F"], JP: ["J", "P"] };

  var state = {
    userProfile: null,
    answers: {},
    mbtiType: "",
    matchedJobs: [],
    categories: [],
    reportText: "",
    currentReportCategory: ""
  };

  /* ============ 页面切换：隐藏所有页面，显示指定页面 ============ */
  function showPage(pageId) {
    document.body.classList.toggle("landing-mode", pageId === "page-landing");
    var pages = document.querySelectorAll(".page");
    for (var i = 0; i < pages.length; i++) {
      pages[i].classList.remove("active");
    }
    var el = document.getElementById(pageId);
    if (el) el.classList.add("active");
    window.scrollTo({ top: 0, behavior: "smooth" });
    onPageEnter(pageId);
  }

  /* ============ 马里奥液体进度条 ============ */

  function createProgressBar() {
    var wrap = document.createElement("div");
    wrap.className = "progress-wrap";
    wrap.setAttribute("data-progress-bar", "");
    var bubbles = "";
    for (var i = 0; i < 7; i++) bubbles += '<span class="bubble" style="--i:' + i + '"></span>';
    wrap.innerHTML =
      '<div class="progress-track">'
      + '<div class="progress-liquid" data-progress-fill>' + bubbles + '</div>'
      + '</div>'
      + '<div class="progress-mario" data-progress-mario>'
      + '<div class="mario-inner">'
      + '<img class="mario-img" src="./assets/mario.png" alt="马里奥" />'
      + '</div></div>';
    return wrap;
  }

  function initProgressBars() {
    var titles = document.querySelectorAll(".page .page-title");
    for (var i = 0; i < titles.length; i++) {
      titles[i].insertAdjacentElement("afterend", createProgressBar());
    }
  }

  function getFormProgress() {
    var checks = [
      !!document.getElementById("education").value,
      !!document.getElementById("gender").value,
      !!document.getElementById("strengths").value.trim(),
      !!document.getElementById("experience").value.trim(),
      !!document.getElementById("certificates").value.trim(),
      !!document.getElementById("health").value.trim(),
      (function () {
        var checked = document.querySelector('input[name="has-major"]:checked');
        if (!checked) return false;
        if (checked.value === "no") return true;
        return !!document.getElementById("major").value.trim();
      })()
    ];
    var filled = 0;
    checks.forEach(function (ok) { if (ok) filled++; });
    return Math.round(30 * filled / checks.length);
  }

  function getQuizProgress() {
    var total = QUESTIONS.length || 1;
    var answered = 0;
    QUESTIONS.forEach(function (q) { if (state.answers[q.id]) answered++; });
    return Math.round(30 + 50 * answered / total);
  }

  function pageProgress(pageId) {
    if (pageId === "page-form") return getFormProgress();
    if (pageId === "page-quiz") return getQuizProgress();
    if (pageId === "page-search") return searchPercent;
    if (pageId === "page-mode") return 100;
    if (pageId === "page-report") return 100;
    return 0;
  }

  function setBarProgress(bar, percent) {
    if (!bar) return;
    var fill = bar.querySelector("[data-progress-fill]");
    var mario = bar.querySelector("[data-progress-mario]");
    var track = bar.querySelector(".progress-track");
    if (!fill || !mario || !track) return;
    fill.style.width = percent + "%";
    var trackW = track.clientWidth;
    var x = trackW * percent / 100;
    x = Math.max(0, Math.min(trackW, x));
    mario.style.left = x + "px";
  }

  var celebrationTimer = null;
  function showCelebration() {
    var overlay = document.getElementById("celebration-overlay");
    if (!overlay) return;
    var frame = overlay.querySelector(".celebration-frame");
    var text = overlay.querySelector(".celebration-text");

    overlay.classList.remove("is-active");

    // 先按 1 倍大小测量文字，计算最多能放大到测评框边界的倍数
    var maxScale = 1.5;
    if (frame && text) {
      var fw = frame.clientWidth;
      var fh = frame.clientHeight;
      var tw = text.offsetWidth;
      var th = text.offsetHeight;
      if (tw > 0 && th > 0) {
        maxScale = Math.min(fw / tw, fh / th);
        maxScale = Math.max(1, Math.min(maxScale, 4));
      }
    }
    overlay.style.setProperty("--celebration-scale", maxScale.toFixed(3));

    void overlay.offsetWidth;
    overlay.classList.add("is-active");
    clearTimeout(celebrationTimer);
    celebrationTimer = setTimeout(function () { overlay.classList.remove("is-active"); }, 2700);
  }

  /* 进入页面：进度归位、马里奥跳一下并转身面对用户 */
  function onPageEnter(pageId) {
    var page = document.getElementById(pageId);
    if (!page) return;
    var bar = page.querySelector("[data-progress-bar]");
    if (!bar) return;

    setBarProgress(bar, pageProgress(pageId));

    bar.classList.add("is-front");
    bar.classList.remove("is-walking", "is-jumping");
    void bar.offsetWidth;
    bar.classList.add("is-jumping");
    setTimeout(function () { bar.classList.remove("is-jumping"); }, 820);

    if (pageId === "page-mode") {
      showPersona(state.mbtiType);
      // 检索完成进入模式选择页后，稍作停顿再播放 Celebration
      setTimeout(showCelebration, 260);
    } else {
      // 离开模式选择页后停止人格表情的定时器
      stopPersonaExpressions();
    }
  }

  /* 用户填写/作答：液体增长，马里奥侧身走路 */
  function updateActiveProgress() {
    var page = document.querySelector(".page.active");
    if (!page) return;
    if (page.id !== "page-form" && page.id !== "page-quiz") return;
    var bar = page.querySelector("[data-progress-bar]");
    if (!bar) return;

    setBarProgress(bar, pageProgress(page.id));
    bar.classList.remove("is-front");
    bar.classList.add("is-walking");
    clearTimeout(bar._walkTimer);
    bar._walkTimer = setTimeout(function () { bar.classList.remove("is-walking"); }, 550);
  }

  /* ============ 报告浏览模式：MBTI 人格角色 ============ */
  function buildPersonaEyes(data) {
    var html = "";
    (data.eyes || []).forEach(function (e) {
      var r = e.r || 10;
      var lidW = r * 3.4;
      var lidH = r * 3.0;
      html += '<g transform="translate(' + e.x + ',' + e.y + ')">'
        + '<g class="p-gaze">'
        + '<circle r="' + (r * 1.12) + '" fill="#262029"/>'
        + '<circle cx="' + (-r * 0.34) + '" cy="' + (-r * 0.38) + '" r="' + (r * 0.3) + '" fill="#ffffff" opacity=".85"/>'
        + '</g>'
        + '<rect class="p-lid" x="' + (-lidW / 2) + '" y="' + (-lidH / 2) + '" width="' + lidW + '" height="' + lidH + '" rx="' + (r * 0.9) + '" fill="' + (e.skin || "#e6c7b4") + '"/>'
        + '</g>';
    });
    return html;
  }

  /* 嘴部：用柔边肤色补丁盖住原嘴，再叠一个可动画的嘴 */
  function buildPersonaMouth(data) {
    var m = data.mouth;
    if (!m) return "";
    var w = m.w, h = m.h;
    var skin = (data.eyes && data.eyes[0] && data.eyes[0].skin) || "#e6c7b4";
    var sw = Math.max(1.8, h * 0.26);
    return '<g class="p-mouth" transform="translate(' + m.x + ',' + m.y + ')">'
      + '<ellipse class="p-mouth-patch" rx="' + (w * 0.72) + '" ry="' + (h * 1.05) + '" fill="' + skin + '" filter="url(#p-soft)"/>'
      + '<path class="p-mouth-smile" d="M ' + (-w * 0.42) + ' 0 Q 0 ' + (h * 0.55) + ' ' + (w * 0.42) + ' 0"'
      + ' fill="none" stroke="#5d3438" stroke-width="' + sw + '" stroke-linecap="round"/>'
      + '<g class="p-mouth-open">'
      + '<ellipse rx="' + (w * 0.34) + '" ry="' + (h * 0.55) + '" fill="#5d3438"/>'
      + '<rect class="p-mouth-teeth" x="' + (-w * 0.28) + '" y="' + (-h * 0.5) + '" width="' + (w * 0.56) + '" height="' + (h * 0.3) + '" rx="' + (h * 0.12) + '" fill="#fffdf8"/>'
      + '</g>'
      + '</g>';
  }

  var personaBurstTimer = null;
  var personaBurstLoop = null;

  function stopPersonaExpressions() {
    if (personaBurstTimer) { clearTimeout(personaBurstTimer); personaBurstTimer = null; }
    if (personaBurstLoop) { clearInterval(personaBurstLoop); personaBurstLoop = null; }
    var stage = document.getElementById("persona-stage");
    var bubble = document.getElementById("persona-bubble");
    if (stage) stage.classList.remove("is-speaking", "is-smiling", "is-expressive");
    if (bubble) bubble.classList.remove("is-show");
  }

  function startPersonaExpressions(data) {
    stopPersonaExpressions();
    var stage = document.getElementById("persona-stage");
    var bubble = document.getElementById("persona-bubble");
    if (!stage || !bubble) return;

    function burst(kind) {
      stage.classList.add("is-expressive", kind === "talk" ? "is-speaking" : "is-smiling");
      setTimeout(function () {
        stage.classList.remove("is-speaking", "is-smiling", "is-expressive");
      }, kind === "talk" ? 2300 : 1600);
    }

    function greet() {
      if (!data.greet) return;
      bubble.textContent = data.greet;
      bubble.classList.add("is-show");
      burst("talk");
      setTimeout(function () { bubble.classList.remove("is-show"); }, 2500);
    }

    // 出场只打一次招呼
    personaBurstTimer = setTimeout(greet, 900);

    // 之后只做无声的小表情，不再重复说话
    personaBurstLoop = setInterval(function () {
      burst("smile");
    }, 9000);
  }

  function showPersona(type) {
    var stage = document.getElementById("persona-stage");
    var img = document.getElementById("persona-img");
    var svg = document.getElementById("persona-eyes");
    var cap = document.getElementById("persona-caption");
    if (!stage || !img || !svg || !cap) return;

    var personas = window.PERSONAS || {};
    var data = personas[type];
    if (!data) {
      var fallback = (window.PERSONA_FALLBACK || {})[type];
      if (fallback) data = personas[fallback];
    }
    if (!data) {
      stage.hidden = true;
      return;
    }

    var fig = stage.querySelector(".persona-figure");
    if (fig) fig.style.aspectRatio = data.w + " / " + data.h;

    img.src = data.src;
    img.alt = type + " 人格形象";
    svg.setAttribute("viewBox", "0 0 " + data.w + " " + data.h);
    svg.innerHTML = '<defs><filter id="p-soft" x="-50%" y="-50%" width="200%" height="200%">'
      + '<feGaussianBlur stdDeviation="' + (data.mouth ? Math.max(4, data.mouth.h * 0.42) : 6) + '"/></filter></defs>'
      + buildPersonaEyes(data)
      + buildPersonaMouth(data);

    // 文案与风格始终按用户测出的类型，图片可以是占位形象
    var expr = (window.PERSONA_EXPR || {})[type] || {};
    var greet = expr.greet || data.greet || "";
    var style = expr.style || data.style || "smile";

    stage.setAttribute("data-mouth", data.mouth ? style : "none");
    stage.setAttribute("data-persona", type);

    var arch = (window.PERSONA_ARCHETYPE || {})[type] || "";
    cap.textContent = arch ? type + " · " + arch : type;
    stage.hidden = false;

    startPersonaExpressions({ greet: greet, style: style });
  }

  /* ============ 岗位检索动画 ============ */
  var MAP_W = 1003;
  var MAP_H = 675;
  var START_POINT = { name: "武汉", x: 650, y: 420 };
  var searchRaf = null;
  var searchRunning = false;
  var searchPercent = 80;
  var searchTimer = null;

  /* 地图上已有标注的城市使用手工坐标，其余按经纬度投影 */
  var MANUAL_POS = {
    "北京": { x: 710, y: 255 },
    "上海": { x: 795, y: 405 },
    "广州": { x: 660, y: 555 },
    "深圳": { x: 692, y: 585 },
    "武汉": { x: 650, y: 420 },
    "哈尔滨": { x: 880, y: 140 },
    "呼和浩特": { x: 650, y: 230 },
    "乌鲁木齐": { x: 255, y: 210 },
    "兰州": { x: 485, y: 335 },
    "拉萨": { x: 250, y: 420 },
    "昆明": { x: 460, y: 530 }
  };

  var CITY_DB = {
    "一线城市": [
      { name: "北京", lon: 116.41, lat: 39.90 },
      { name: "上海", lon: 121.47, lat: 31.23 },
      { name: "广州", lon: 113.26, lat: 23.13 },
      { name: "深圳", lon: 114.06, lat: 22.55 }
    ],
    "新一线城市": [
      { name: "成都", lon: 104.07, lat: 30.57 },
      { name: "杭州", lon: 120.15, lat: 30.27 },
      { name: "重庆", lon: 106.55, lat: 29.56 },
      { name: "武汉", lon: 114.30, lat: 30.59 },
      { name: "苏州", lon: 120.58, lat: 31.30 },
      { name: "西安", lon: 108.94, lat: 34.34 },
      { name: "南京", lon: 118.80, lat: 32.06 },
      { name: "长沙", lon: 112.94, lat: 28.23 },
      { name: "天津", lon: 117.20, lat: 39.13 },
      { name: "郑州", lon: 113.63, lat: 34.75 },
      { name: "东莞", lon: 113.75, lat: 23.02 },
      { name: "青岛", lon: 120.38, lat: 36.07 },
      { name: "昆明", lon: 102.83, lat: 24.88 },
      { name: "宁波", lon: 121.55, lat: 29.87 },
      { name: "合肥", lon: 117.23, lat: 31.82 }
    ],
    "二线城市": [
      { name: "佛山", lon: 113.12, lat: 23.02 },
      { name: "沈阳", lon: 123.43, lat: 41.80 },
      { name: "无锡", lon: 120.31, lat: 31.49 },
      { name: "济南", lon: 117.00, lat: 36.65 },
      { name: "厦门", lon: 118.09, lat: 24.48 },
      { name: "福州", lon: 119.30, lat: 26.08 },
      { name: "温州", lon: 120.70, lat: 28.00 },
      { name: "哈尔滨", lon: 126.53, lat: 45.80 },
      { name: "石家庄", lon: 114.51, lat: 38.04 },
      { name: "大连", lon: 121.61, lat: 38.91 },
      { name: "南宁", lon: 108.37, lat: 22.82 },
      { name: "泉州", lon: 118.68, lat: 24.87 },
      { name: "金华", lon: 119.65, lat: 29.08 },
      { name: "贵阳", lon: 106.63, lat: 26.65 },
      { name: "常州", lon: 119.97, lat: 31.81 },
      { name: "长春", lon: 125.32, lat: 43.82 },
      { name: "南昌", lon: 115.89, lat: 28.68 },
      { name: "南通", lon: 120.89, lat: 31.98 },
      { name: "嘉兴", lon: 120.76, lat: 30.75 },
      { name: "徐州", lon: 117.18, lat: 34.26 },
      { name: "惠州", lon: 114.42, lat: 23.11 },
      { name: "太原", lon: 112.55, lat: 37.87 },
      { name: "台州", lon: 121.42, lat: 28.66 },
      { name: "绍兴", lon: 120.58, lat: 30.00 },
      { name: "保定", lon: 115.46, lat: 38.87 },
      { name: "中山", lon: 113.39, lat: 22.52 },
      { name: "潍坊", lon: 119.16, lat: 36.71 },
      { name: "临沂", lon: 118.36, lat: 35.10 },
      { name: "珠海", lon: 113.58, lat: 22.27 },
      { name: "烟台", lon: 121.45, lat: 37.46 },
      { name: "兰州", lon: 103.83, lat: 36.06 },
      { name: "海口", lon: 110.20, lat: 20.04 },
      { name: "乌鲁木齐", lon: 87.62, lat: 43.82 },
      { name: "呼和浩特", lon: 111.75, lat: 40.84 },
      { name: "银川", lon: 106.23, lat: 38.49 },
      { name: "西宁", lon: 101.78, lat: 36.62 },
      { name: "拉萨", lon: 91.11, lat: 29.65 }
    ],
    "三线城市": [
      { name: "洛阳", lon: 112.45, lat: 34.62 },
      { name: "唐山", lon: 118.18, lat: 39.63 },
      { name: "廊坊", lon: 116.68, lat: 39.54 },
      { name: "汕头", lon: 116.68, lat: 23.35 },
      { name: "湛江", lon: 110.36, lat: 21.27 },
      { name: "桂林", lon: 110.29, lat: 25.27 },
      { name: "柳州", lon: 109.42, lat: 24.33 },
      { name: "株洲", lon: 113.13, lat: 27.83 },
      { name: "岳阳", lon: 113.13, lat: 29.36 },
      { name: "宜昌", lon: 111.29, lat: 30.69 },
      { name: "襄阳", lon: 112.14, lat: 32.04 },
      { name: "赣州", lon: 114.94, lat: 25.83 },
      { name: "漳州", lon: 117.65, lat: 24.51 },
      { name: "芜湖", lon: 118.38, lat: 31.33 },
      { name: "蚌埠", lon: 117.39, lat: 32.92 }
    ],
    "四五线城市": [
      { name: "大理", lon: 100.23, lat: 25.60 },
      { name: "丽江", lon: 100.23, lat: 26.86 },
      { name: "三亚", lon: 109.51, lat: 18.25 },
      { name: "敦煌", lon: 94.66, lat: 40.14 },
      { name: "喀什", lon: 75.99, lat: 39.47 },
      { name: "满洲里", lon: 117.45, lat: 49.60 },
      { name: "丹东", lon: 124.38, lat: 40.13 },
      { name: "威海", lon: 122.12, lat: 37.51 },
      { name: "咸阳", lon: 108.71, lat: 34.33 },
      { name: "开封", lon: 114.31, lat: 34.80 }
    ]
  };

  function projectCity(city) {
    if (MANUAL_POS[city.name]) return MANUAL_POS[city.name];
    var x = 16.03 * city.lon - 1149.2;
    var y = -18.28 * city.lat + 977.2;
    return {
      x: Math.max(30, Math.min(975, x)),
      y: Math.max(45, Math.min(650, y))
    };
  }

  function clearSearchMarkers() {
    var box = document.getElementById("city-markers");
    if (box) box.innerHTML = "";
  }

  var PULSE_COLORS = ["pulse-red", "pulse-yellow", "pulse-blue", "pulse-green"];

  function renderCityMarkers(cities) {
    var box = document.getElementById("city-markers");
    if (!box) return;
    clearSearchMarkers();
    cities.forEach(function (city, i) {
      var el = document.createElement("div");
      el.className = "city-marker " + PULSE_COLORS[i % PULSE_COLORS.length];
      el.style.left = (city.x / MAP_W * 100) + "%";
      el.style.top = (city.y / MAP_H * 100) + "%";
      el.innerHTML = '<span class="city-pulse"></span><span class="city-tag">' + city.name + '</span>';
      box.appendChild(el);
    });
  }

  function setPlanePos(plane, x, y, angle) {
    plane.style.left = (x / MAP_W * 100) + "%";
    plane.style.top = (y / MAP_H * 100) + "%";
    plane.style.transform = "translate(-50%, -50%) rotate(" + angle + "deg)";
  }

  function easeInOut(t) {
    return t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  }

  var searchBarShown = -1;
  function updateSearchBar(percent) {
    var v = Math.round(percent);
    if (v === searchBarShown) return;
    searchBarShown = v;
    var page = document.getElementById("page-search");
    var bar = page ? page.querySelector("[data-progress-bar]") : null;
    if (bar) setBarProgress(bar, v);
  }

  function distance(a, b) {
    var dx = a.x - b.x;
    var dy = a.y - b.y;
    return Math.sqrt(dx * dx + dy * dy);
  }

  /* 从武汉出发的最近邻路线，避免在城市间来回穿插 */
  function orderCities(cities) {
    var remaining = cities.slice();
    var ordered = [];
    var current = START_POINT;
    while (remaining.length) {
      var best = 0;
      var bestD = Infinity;
      for (var i = 0; i < remaining.length; i++) {
        var d = distance(current, remaining[i]);
        if (d < bestD) { bestD = d; best = i; }
      }
      var next = remaining.splice(best, 1)[0];
      ordered.push(next);
      current = next;
    }
    return ordered;
  }

  function buildSegments(cities) {
    var byName = {};
    cities.forEach(function (c, i) { byName[c.name] = i; });

    var visit = cities.filter(function (c) { return c.name !== START_POINT.name; });
    visit = orderCities(visit);

    var segments = [];
    segments.push({ type: "stop", point: START_POINT, duration: 1000, cityIndex: byName[START_POINT.name] });

    var current = START_POINT;
    visit.forEach(function (city) {
      var d = distance(current, city);
      segments.push({
        type: "fly",
        from: { x: current.x, y: current.y },
        to: { x: city.x, y: city.y },
        duration: Math.min(520, 220 + d * 0.55),
        toName: city.name
      });
      segments.push({ type: "stop", point: city, duration: 1000, cityIndex: byName[city.name] });
      current = city;
    });

    // 飞回武汉
    segments.push({
      type: "fly",
      from: { x: current.x, y: current.y },
      to: { x: START_POINT.x, y: START_POINT.y },
      duration: Math.min(800, 240 + distance(current, START_POINT) * 0.6),
      returning: true
    });
    segments.push({ type: "stop", point: START_POINT, duration: 500, cityIndex: byName[START_POINT.name] });

    // 总时长控制在 55 秒以内：只压缩飞行时间，城市停留仍为 1 秒
    var stopTotal = 0;
    var flyTotal = 0;
    segments.forEach(function (s) {
      if (s.type === "stop") stopTotal += s.duration;
      else flyTotal += s.duration;
    });
    var MAX_TOTAL = 55000;
    if (stopTotal + flyTotal > MAX_TOTAL && flyTotal > 0) {
      var k = Math.max(0.2, (MAX_TOTAL - stopTotal) / flyTotal);
      segments.forEach(function (s) { if (s.type === "fly") s.duration *= k; });
    }
    return segments;
  }

  function startJobSearch(done) {
    if (searchRunning) return;
    searchRunning = true;
    if (searchTimer) { clearTimeout(searchTimer); searchTimer = null; }

    var stage = document.getElementById("search-stage");
    var plane = document.getElementById("search-plane");
    var status = document.getElementById("search-status");
    if (!stage || !plane) {
      searchRunning = false;
      done();
      return;
    }

    var tier = (state.userProfile && state.userProfile.cityTier) || "二线城市";
    var rawCities = CITY_DB[tier] || CITY_DB["二线城市"];
    var cities = rawCities.map(function (c) {
      var p = projectCity(c);
      return { name: c.name, x: p.x, y: p.y };
    });

    searchPercent = 80;
    searchBarShown = -1;
    updateSearchBar(80);
    stage.classList.remove("is-done");
    stage.classList.toggle("is-dense", cities.length > 20);
    renderCityMarkers(cities);

    var markers = Array.prototype.slice.call(document.querySelectorAll("#city-markers .city-marker"));
    var activeMarker = -1;
    function activate(idx) {
      if (idx == null || !markers[idx]) return;
      if (activeMarker >= 0 && activeMarker !== idx && markers[activeMarker]) {
        markers[activeMarker].classList.remove("is-active");
      }
      markers[idx].classList.add("is-active");
      activeMarker = idx;
    }
    function deactivateMarker() {
      if (activeMarker >= 0 && markers[activeMarker]) {
        markers[activeMarker].classList.remove("is-active");
      }
      activeMarker = -1;
    }

    var segments = buildSegments(cities);
    var total = 0;
    segments.forEach(function (s) {
      s.start = total;
      total += s.duration;
    });

    function finish() {
      searchPercent = 100;
      updateSearchBar(100);
      var bar = document.querySelector("#page-search [data-progress-bar]");
      if (bar) {
        bar.classList.remove("is-front", "is-walking", "is-jumping");
        void bar.offsetWidth;
        bar.classList.add("is-jumping");
      }
      if (status) status.textContent = "检索完成，正在生成结果…";
      searchTimer = setTimeout(function () {
        stage.classList.add("is-done");
        searchTimer = setTimeout(function () {
          searchRunning = false;
          done();
        }, 280);
      }, 850);
    }

    var startTime = 0;
    var lastAngle = 0;
    setPlanePos(plane, START_POINT.x, START_POINT.y, 0);

    function frame(now) {
      if (!startTime) startTime = now;
      var elapsed = Math.min(total, now - startTime);

      var seg = segments[segments.length - 1];
      for (var i = 0; i < segments.length; i++) {
        if (elapsed < segments[i].start + segments[i].duration) {
          seg = segments[i];
          break;
        }
      }
      var local = Math.min(1, (elapsed - seg.start) / seg.duration);

      if (seg.type === "fly") {
        var eased = easeInOut(local);
        var x = seg.from.x + (seg.to.x - seg.from.x) * eased;
        var y = seg.from.y + (seg.to.y - seg.from.y) * eased;
        lastAngle = Math.atan2(seg.to.y - seg.from.y, seg.to.x - seg.from.x) * 180 / Math.PI;
        setPlanePos(plane, x, y, lastAngle);
        // 飞机离开后，上一个城市的标签恢复原大小
        deactivateMarker();
        if (status) {
          if (seg.returning) status.textContent = "正在返回武汉…";
          else if (seg.toName) status.innerHTML = "正在检索 <strong>" + seg.toName + "</strong> 的岗位…";
        }
      } else {
        setPlanePos(plane, seg.point.x, seg.point.y, lastAngle);
        if (seg.cityIndex != null) activate(seg.cityIndex);
        else deactivateMarker();
        if (status) {
          if (seg === segments[0]) {
            status.textContent = "正在武汉检索…";
          } else if (seg === segments[segments.length - 1]) {
            status.textContent = "检索完成…";
          } else if (seg.cityIndex != null && cities[seg.cityIndex]) {
            status.innerHTML = "正在检索 <strong>" + cities[seg.cityIndex].name + "</strong> 的岗位…";
          }
        }
      }

      searchPercent = (seg === segments[segments.length - 1]) ? 100 : 80 + 20 * (elapsed / total);
      updateSearchBar(searchPercent);

      if (elapsed < total) {
        searchRaf = requestAnimationFrame(frame);
      } else {
        finish();
      }
    }

    searchRaf = requestAnimationFrame(frame);
  }

  /* ============ 意向专业显隐 ============ */
  function initMajorToggle() {
    var wrapper = document.getElementById("major-wrapper");
    var input = document.getElementById("major");
    var radios = document.querySelectorAll('input[name="has-major"]');

    function sync() {
      var checked = document.querySelector('input[name="has-major"]:checked');
      var isYes = checked && checked.value === "yes";
      wrapper.style.display = isYes ? "block" : "none";
      if (!isYes) {
        input.value = "";
        var suggest = document.getElementById("major-suggest");
        if (suggest) {
          suggest.hidden = true;
          suggest.innerHTML = "";
        }
        updateActiveProgress();
      }
    }
    for (var i = 0; i < radios.length; i++) radios[i].addEventListener("change", sync);
    sync();
  }

  /* ============ 通用：可多选的建议下拉（证书 / 特长 / 身体情况） ============ */
  function attachMultiSuggest(opts) {
    var field = document.getElementById(opts.fieldId);
    var panel = document.getElementById(opts.panelId);
    var trigger = opts.triggerId ? document.getElementById(opts.triggerId) : null;
    if (!field || !panel) return null;

    var items = [];
    var exclusive = opts.exclusive || [];

    // 用「、」等分隔符解析成数组，与报告里的展示格式一致
    function parseTokens() {
      return String(field.value || "")
        .split(/[、，,；;\n]/)
        .map(function (s) { return s.trim(); })
        .filter(Boolean);
    }

    function isSelected(item) {
      return parseTokens().indexOf(item) !== -1;
    }

    function toggle(item) {
      var tokens = parseTokens();
      var idx = tokens.indexOf(item);

      if (idx !== -1) {
        tokens.splice(idx, 1);
      } else if (exclusive.indexOf(item) !== -1) {
        // 「无特殊情况」这类互斥项：选中后清空其他
        tokens = [item];
      } else {
        tokens = tokens.filter(function (t) { return exclusive.indexOf(t) === -1; });
        tokens.push(item);
      }

      field.value = tokens.join("、");
      updateActiveProgress();
      render();
    }

    function render() {
      items = opts.getItems() || [];

      var html = '<div class="cert-head">'
        + '<span>' + opts.getHead() + '</span>'
        + '<span class="cert-note">' + opts.note + '</span>'
        + '</div>';

      if (!items.length) {
        html += '<div class="suggest-empty">' + opts.empty + '</div>';
      } else {
        items.forEach(function (item) {
          var on = isSelected(item);
          html += '<button type="button" class="cert-item' + (on ? " is-selected" : "") + '"'
            + ' data-cert="' + escapeHtml(item) + '" role="option" aria-selected="' + on + '">'
            + '<span class="cert-check">' + (on ? "✓" : "＋") + '</span>'
            + '<span class="cert-name">' + escapeHtml(item) + '</span>'
            + '</button>';
        });
      }

      panel.innerHTML = html;
      panel.hidden = false;
    }

    function close() {
      panel.hidden = true;
      panel.innerHTML = "";
    }

    function open() {
      render();
      panel.hidden = false;
    }

    field.addEventListener("focus", open);
    field.addEventListener("click", function () {
      if (panel.hidden) open();
    });

    if (trigger) {
      trigger.addEventListener("click", function (e) {
        e.preventDefault();
        if (panel.hidden) {
          render();
          field.focus();
        } else {
          close();
        }
      });
    }

    // mousedown 阻止默认行为，避免输入框先失焦导致面板关闭
    panel.addEventListener("mousedown", function (e) {
      if (e.target.closest && e.target.closest(".cert-item")) e.preventDefault();
    });

    panel.addEventListener("click", function (e) {
      var btn = e.target.closest ? e.target.closest(".cert-item") : null;
      if (!btn) return;
      e.preventDefault();
      // 阻止冒泡：toggle 后列表会重建，旧节点脱离面板，外层点击监听会误判为「点了外面」
      e.stopPropagation();
      var value = btn.getAttribute("data-cert");
      if (value) toggle(value);
    });

    field.addEventListener("blur", function () {
      setTimeout(close, 150);
    });

    field.addEventListener("keydown", function (e) {
      if (e.key === "Escape") close();
    });

    document.addEventListener("click", function (e) {
      if (e.target === field) return;
      if (panel.contains(e.target)) return;
      if (trigger && trigger.contains(e.target)) return;
      close();
    });

    return { render: render, close: close, isOpen: function () { return !panel.hidden; } };
  }

  /* 常见个人特长 */
  var STRENGTH_SUGGEST = [
    "数字敏感", "逻辑分析", "文字写作", "口头表达", "沟通协调", "人际交往",
    "组织策划", "执行力强", "学习能力强", "细心耐心", "抗压能力强", "团队协作",
    "领导力", "创新能力", "审美设计", "动手能力强", "外语能力", "计算机操作",
    "数据处理（Excel）", "客户服务意识", "销售谈判", "视频剪辑", "摄影摄像",
    "文案策划", "驾驶技能", "烹饪厨艺", "手工制作", "应急处理", "时间管理", "运动体能"
  ];

  /* 常见身体情况 */
  var HEALTH_SUGGEST = [
    "无特殊情况",
    "腿脚不便", "不能久站", "不能长时间走路", "不能搬重物", "不能弯腰",
    "腰不好 / 腰椎间盘突出", "颈椎不好",
    "不能熬夜", "不能上夜班", "不能倒班",
    "不能出差", "不能外勤", "不能高温作业", "怕冷 / 不能低温作业",
    "对粉尘过敏", "对花粉过敏", "对化学试剂过敏", "对特定药物过敏",
    "哮喘", "心脏病", "高血压", "糖尿病",
    "视力障碍 / 色弱", "听力障碍", "孕期 / 哺乳期"
  ];

  function initCertSuggest() {
    var majorInput = document.getElementById("major");
    var hook = attachMultiSuggest({
      fieldId: "certificates",
      panelId: "cert-suggest",
      triggerId: "btn-cert-suggest",
      getItems: function () {
        var major = majorInput ? majorInput.value.trim() : "";
        return window.getCertSuggestions ? window.getCertSuggestions(major, 40) : [];
      },
      getHead: function () {
        var major = majorInput ? majorInput.value.trim() : "";
        return major ? '根据「' + escapeHtml(major) + '」推荐' : '通用证书 / 奖项推荐';
      },
      note: "可多选，也可自己输入",
      empty: "暂无推荐，直接在输入框里填写即可"
    });

    // 意向专业变化时，若面板开着就实时刷新推荐
    if (hook && majorInput) {
      majorInput.addEventListener("input", function () {
        if (hook.isOpen()) hook.render();
      });
    }
  }

  function initStrengthSuggest() {
    attachMultiSuggest({
      fieldId: "strengths",
      panelId: "strength-suggest",
      triggerId: "btn-strength-suggest",
      getItems: function () { return STRENGTH_SUGGEST; },
      getHead: function () { return "常见个人特长"; },
      note: "可多选，也可自己填写",
      empty: "暂无推荐，直接填写即可"
    });
  }

  function initHealthSuggest() {
    attachMultiSuggest({
      fieldId: "health",
      panelId: "health-suggest",
      triggerId: "btn-health-suggest",
      getItems: function () { return HEALTH_SUGGEST; },
      getHead: function () { return "常见身体情况"; },
      note: "可多选，也可自己补充",
      empty: "没有符合的情况，直接填写即可",
      exclusive: ["无特殊情况"]
    });
  }

  /* ============ 意向专业联想下拉（本科 2026 目录 + 职业教育目录） ============ */
  var HOT_MAJORS = [
    "计算机科学与技术", "软件工程", "人工智能", "数据科学与大数据技术",
    "临床医学", "护理学", "会计学", "学前教育", "电子商务", "视觉传达设计",
    "汉语言文学", "法学", "电气工程及其自动化", "机械设计制造及其自动化", "市场营销", "土木工程"
  ];

  function initMajorAutocomplete() {
    var input = document.getElementById("major");
    var panel = document.getElementById("major-suggest");
    var list = window.MAJOR_LIST;
    if (!input || !panel || !list || !list.length) return;

    var MAX_RENDER = 30;      // 面板最多渲染条数，可见约 4 条，其余滚动
    var results = [];
    var activeIndex = -1;

    function norm(s) {
      return String(s || "").toLowerCase().replace(/\s+/g, "");
    }

    // 俗称 → 正式专业名
    function aliasTargets(q) {
      var map = window.MAJOR_ALIASES || {};
      var names = [];
      Object.keys(map).forEach(function (key) {
        var k = norm(key);
        // 输入是俗称的一部分（"整形"）：或输入以俗称开头（"整形科"）
        if (k.indexOf(q) !== -1 || q.indexOf(k) === 0) {
          names = names.concat(map[key]);
        }
      });
      return names;
    }

    // 排序权重：完全一致 < 前缀 < 包含 < 俗称命中 < 专业类 < 门类 < 大类
    function matchScore(entry, q, aliases) {
      var name = norm(entry.name);
      var cls = norm(entry.cls);
      var cat = norm(entry.category);
      if (name === q) return 0;
      if (name.indexOf(q) === 0) return 1;
      if (name.indexOf(q) > 0) return 2;
      if (aliases.indexOf(entry.name) !== -1) return 2.5;
      if (cls.indexOf(q) !== -1) return 3;
      if (cat.indexOf(q) !== -1) return 4;
      return -1;
    }

    function search(query) {
      var q = norm(query);
      if (!q) {
        var hot = [];
        var seen = {};
        HOT_MAJORS.forEach(function (name) {
          var found = list.filter(function (e) { return e.name === name; })[0];
          if (found && !seen[name]) { seen[name] = 1; hot.push(found); }
        });
        return hot;
      }

      var aliases = aliasTargets(q);
      var scored = [];
      for (var i = 0; i < list.length; i++) {
        var s = matchScore(list[i], q, aliases);
        if (s >= 0) scored.push({ entry: list[i], score: s });
      }
      scored.sort(function (a, b) {
        if (a.score !== b.score) return a.score - b.score;
        if (a.entry.level !== b.entry.level) return a.entry.level === "本科" ? -1 : 1;
        return a.entry.name.length - b.entry.name.length;
      });
      return scored.slice(0, MAX_RENDER).map(function (x) { return x.entry; });
    }

    function highlight(name, query) {
      var q = norm(query);
      var idx = q ? norm(name).indexOf(q) : -1;
      if (idx === -1) return escapeHtml(name);
      return escapeHtml(name.slice(0, idx)) + "<mark>" + escapeHtml(name.slice(idx, idx + q.length)) + "</mark>" + escapeHtml(name.slice(idx + q.length));
    }

    function render(query) {
      results = search(query);
      activeIndex = -1;

      if (!results.length) {
        panel.innerHTML = '<div class="suggest-empty">没有找到相关专业，可直接输入，或换一个关键词试试</div>';
        panel.hidden = false;
        input.setAttribute("aria-expanded", "true");
        return;
      }

      var html = "";
      results.forEach(function (entry, i) {
        html += '<div class="suggest-item" role="option" data-index="' + i + '">'
          + '<span class="suggest-name">' + highlight(entry.name, query) + '</span>'
          + '<span class="suggest-meta">' + escapeHtml(entry.category) + ' · ' + escapeHtml(entry.cls) + '</span>'
          + '</div>';
      });
      panel.innerHTML = html;
      panel.hidden = false;
      input.setAttribute("aria-expanded", "true");
    }

    function close() {
      panel.hidden = true;
      panel.innerHTML = "";
      activeIndex = -1;
      results = [];
      input.setAttribute("aria-expanded", "false");
    }

    function setActive(idx) {
      var nodes = panel.querySelectorAll(".suggest-item");
      if (!nodes.length) return;
      if (idx < 0) idx = nodes.length - 1;
      if (idx >= nodes.length) idx = 0;
      for (var i = 0; i < nodes.length; i++) nodes[i].classList.toggle("is-active", i === idx);
      activeIndex = idx;
      var node = nodes[idx];
      if (node) {
        var top = node.offsetTop;
        var bottom = top + node.offsetHeight;
        if (top < panel.scrollTop) panel.scrollTop = top;
        else if (bottom > panel.scrollTop + panel.clientHeight) {
          panel.scrollTop = bottom - panel.clientHeight;
        }
      }
    }

    function choose(entry) {
      if (!entry) return;
      input.value = entry.name;
      updateActiveProgress();
      close();
    }

    input.addEventListener("input", function () {
      // 非聚焦状态下清空（例如切换“无意向专业”）时收起面板
      if (!input.value.trim() && document.activeElement !== input) { close(); return; }
      render(input.value);
    });

    input.addEventListener("focus", function () {
      if (!input.value.trim()) render("");
      else render(input.value);
    });

    input.addEventListener("keydown", function (e) {
      if (panel.hidden) {
        if (e.key === "ArrowDown" && input.value.trim()) { render(input.value); e.preventDefault(); }
        return;
      }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActive(activeIndex + 1);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActive(activeIndex - 1);
      } else if (e.key === "Enter") {
        if (activeIndex >= 0 && results[activeIndex]) {
          e.preventDefault();
          choose(results[activeIndex]);
        } else {
          close();
        }
      } else if (e.key === "Escape") {
        e.preventDefault();
        close();
      } else if (e.key === "Tab") {
        if (activeIndex >= 0 && results[activeIndex]) choose(results[activeIndex]);
        else close();
      }
    });

    // 用 mousedown 抢在 blur 之前选中
    panel.addEventListener("mousedown", function (e) {
      var item = e.target.closest ? e.target.closest(".suggest-item") : null;
      if (!item) return;
      e.preventDefault();
      var idx = parseInt(item.getAttribute("data-index"), 10);
      choose(results[idx]);
    });

    panel.addEventListener("mousemove", function (e) {
      var item = e.target.closest ? e.target.closest(".suggest-item") : null;
      if (!item) return;
      var idx = parseInt(item.getAttribute("data-index"), 10);
      if (idx !== activeIndex) setActive(idx);
    });

    input.addEventListener("blur", function () {
      setTimeout(close, 120);
    });

    document.addEventListener("click", function (e) {
      if (e.target !== input && !panel.contains(e.target)) close();
    });
  }

  /* ============ 页面解锁状态（供隔空手势使用） ============ */
  var PAGE_UNLOCKED = {
    "page-landing": true,
    "page-form": true,
    "page-quiz": false,
    "page-mode": false,
    "page-report": false
  };

  function unlockPage(pageId) {
    if (pageId in PAGE_UNLOCKED) PAGE_UNLOCKED[pageId] = true;
  }

  /* 提供给 gesture.js 的导航接口 */
  function exposeNav() {
    window.APP_NAV = {
      showPage: showPage,
      activePage: function () {
        var p = document.querySelector(".page.active");
        return p ? p.id : "page-form";
      },
      isUnlocked: function (pageId) {
        return !!PAGE_UNLOCKED[pageId];
      },
      unlocked: PAGE_UNLOCKED,
      openLink: function (url) {
        if (!/^https?:\/\//i.test(String(url || ""))) return;
        saveReportSession();
        window.location.href = url;
      },
      pages: [
        { id: "page-landing", title: "职锚", desc: "锚定赛道，精准出发", step: "0" },
        { id: "page-form", title: "填写信息", desc: "学历、专业、特长", step: "1" },
        { id: "page-quiz", title: "性格问卷", desc: "20 道题", step: "2" },
        { id: "page-mode", title: "选择模式", desc: "报告浏览方式", step: "3" },
        { id: "page-report", title: "测评报告", desc: "岗位推荐", step: "4" }
      ]
    };
  }

  /* ============ 渲染问卷（选项值：非常符合=5 … 完全不符合=1） ============ */
  /* ============ 问卷：打乱题序 + 中立选项限流 ============ */
  var QUIZ_NEUTRAL = 3;         // 「中立」对应的分值
  var QUIZ_NEUTRAL_LIMIT = 2;   // 每个维度最多允许 2 次中立
  var QUIZ_NEUTRAL_TIP = "你太佛系啦，再想想哪边更像你~";

  function shuffleQuestions(list) {
    var arr = list.slice();
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = arr[i];
      arr[i] = arr[j];
      arr[j] = t;
    }
    return arr;
  }

  function neutralCountByDim() {
    var counts = {};
    QUESTIONS.forEach(function (q) {
      if (state.answers[q.id] === QUIZ_NEUTRAL) {
        counts[q.dim] = (counts[q.dim] || 0) + 1;
      }
    });
    return counts;
  }

  var quizToastTimer = null;
  function showQuizToast(msg) {
    var toast = document.getElementById("quiz-toast");
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add("is-show");
    clearTimeout(quizToastTimer);
    quizToastTimer = setTimeout(function () {
      toast.classList.remove("is-show");
    }, 2000);
  }

  /* 某个维度中立已满 2 次 → 其余题目的中立选项禁用（仅保留已答中立的那题可选） */
  function updateNeutralLocks() {
    var counts = neutralCountByDim();
    var items = document.querySelectorAll("#questions-container .question");
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      var dim = item.getAttribute("data-dim");
      var label = item.querySelector(".option-neutral");
      if (!label) continue;
      var input = label.querySelector("input");
      var answeredNeutral = !!input.checked;
      var lockNow = (counts[dim] || 0) >= QUIZ_NEUTRAL_LIMIT && !answeredNeutral;

      label.classList.toggle("is-locked", lockNow);
      input.disabled = lockNow;
      if (lockNow) input.setAttribute("aria-disabled", "true");
      else input.removeAttribute("aria-disabled");
    }
  }

  function renderQuestions() {
    var container = document.getElementById("questions-container");
    container.innerHTML = "";

    // 每次进入都打乱题序（题号按显示顺序重新编号，id 仍对应原题，不影响打分）
    var ordered = shuffleQuestions(QUESTIONS);

    ordered.forEach(function (q, idx) {
      var item = document.createElement("div");
      item.className = "question";
      item.id = "q-" + q.id;
      item.setAttribute("data-dim", q.dim);

      var header = document.createElement("div");
      header.className = "question-header";
      var num = document.createElement("span");
      num.className = "question-num";
      num.textContent = "Q" + (idx + 1);
      header.appendChild(num);

      var text = document.createElement("p");
      text.className = "question-text";
      text.textContent = q.text;

      var opts = document.createElement("div");
      opts.className = "options";
      OPTIONS.forEach(function (opt, oi) {
        var value = 5 - oi;
        var label = document.createElement("label");
        label.className = "option" + (value === QUIZ_NEUTRAL ? " option-neutral" : "");

        var radio = document.createElement("input");
        radio.type = "radio";
        radio.name = "question-" + q.id;
        radio.value = String(value);

        radio.addEventListener("change", function () {
          if (value === QUIZ_NEUTRAL) {
            var counts = neutralCountByDim();
            if ((counts[q.dim] || 0) >= QUIZ_NEUTRAL_LIMIT && state.answers[q.id] !== QUIZ_NEUTRAL) {
              // 兜底：万一通过键盘等方式选中，也还原并提示
              radio.checked = false;
              if (state.answers[q.id] != null) {
                var prev = item.querySelector('input[value="' + state.answers[q.id] + '"]');
                if (prev) prev.checked = true;
              }
              showQuizToast(QUIZ_NEUTRAL_TIP);
              return;
            }
          }
          state.answers[q.id] = value;
          item.classList.remove("error");
          updateNeutralLocks();
        });

        var span = document.createElement("span");
        span.textContent = opt;
        label.appendChild(radio);
        label.appendChild(span);

        // 已禁用时点击仍可给提示（input disabled 不会触发选择）
        label.addEventListener("click", function (e) {
          if (!label.classList.contains("is-locked")) return;
          e.preventDefault();
          e.stopPropagation();
          showQuizToast(QUIZ_NEUTRAL_TIP);
          label.classList.remove("is-shake");
          void label.offsetWidth;
          label.classList.add("is-shake");
          setTimeout(function () { label.classList.remove("is-shake"); }, 480);
        });

        opts.appendChild(label);
      });

      // 重新打乱题序时保留已经选过的答案
      if (state.answers[q.id] != null) {
        var picked = opts.querySelector('input[value="' + state.answers[q.id] + '"]');
        if (picked) picked.checked = true;
      }

      item.appendChild(header);
      item.appendChild(text);
      item.appendChild(opts);
      container.appendChild(item);
    });

    updateNeutralLocks();
  }

  /* ============ 计算 MBTI 类型 ============ */
  function calculateMBTI(answers) {
    var type = "";
    DIM_ORDER.forEach(function (dim) {
      var qs = QUESTIONS.filter(function (q) { return q.dim === dim; });
      var sum = 0;
      qs.forEach(function (q) { sum += answers[q.id] || 0; });
      type += (sum >= 15 ? DIM_LETTER[dim][0] : DIM_LETTER[dim][1]);
    });
    return type;
  }

  /* ============ 页内提示（替代会卡住手势的 alert） ============ */
  var noticeTimer = null;

  function hideNotice() {
    var box = document.getElementById("app-notice");
    if (!box) return;
    box.classList.remove("is-show");
    setTimeout(function () {
      if (box && !box.classList.contains("is-show")) box.hidden = true;
    }, 220);
  }

  function appNotice(message, target) {
    var box = document.getElementById("app-notice");
    if (!box) {
      box = document.createElement("div");
      box.id = "app-notice";
      box.className = "app-notice";
      box.setAttribute("role", "status");
      box.setAttribute("aria-live", "polite");

      var text = document.createElement("span");
      text.className = "app-notice-text";

      var close = document.createElement("button");
      close.type = "button";
      close.className = "app-notice-close";
      close.textContent = "知道了";
      close.addEventListener("click", hideNotice);

      box.appendChild(text);
      box.appendChild(close);
      document.body.appendChild(box);
    }

    box.querySelector(".app-notice-text").textContent = message;
    box.hidden = false;
    if (window.requestAnimationFrame) window.requestAnimationFrame(function () { box.classList.add("is-show"); });
    else setTimeout(function () { box.classList.add("is-show"); }, 16);

    if (target) {
      if (target.scrollIntoView) target.scrollIntoView({ behavior: "smooth", block: "center" });
      target.classList.remove("is-flash");
      void target.offsetWidth;
      target.classList.add("is-flash");
      setTimeout(function () { target.classList.remove("is-flash"); }, 1600);
    }

    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(hideNotice, 4200);
  }

  /* ============ 表单收集与校验 ============ */
  function collectUserProfile() {
    state.userProfile = {
      education: document.getElementById("education").value,
      cityTier: document.getElementById("city-tier").value,
      gender: document.getElementById("gender").value,
      major: document.getElementById("major").value.trim(),
      certificates: document.getElementById("certificates").value.trim(),
      strengths: document.getElementById("strengths").value.trim(),
      experience: document.getElementById("experience").value.trim(),
      health: document.getElementById("health").value.trim()
    };
  }

  function validateForm() {
    if (!document.getElementById("education").value) {
      appNotice("请先选择学历。", document.getElementById("education"));
      return false;
    }
    if (!document.getElementById("gender").value) {
      appNotice("请选择性别。", document.getElementById("gender"));
      return false;
    }
    if (!document.getElementById("strengths").value.trim()) {
      appNotice("「个人特长」为必填项，请填写后再继续。", document.getElementById("strengths"));
      return false;
    }
    return true;
  }

  function validateQuiz() {
    var missing = QUESTIONS.filter(function (q) { return !state.answers[q.id]; });
    if (missing.length) {
      missing.forEach(function (q) { document.getElementById("q-" + q.id).classList.add("error"); });
      appNotice(
        "还有 " + missing.length + " 题未作答，请完成全部题目后提交。",
        document.getElementById("q-" + missing[0].id)
      );
      return false;
    }
    return true;
  }

  /* ============ 过滤 + 匹配 ============ */
  function extractCategories(jobs) {
    var result = [];
    var seen = {};
    jobs.forEach(function (j) {
      var c = j.category;
      if (c && !seen[c]) {
        seen[c] = true;
        var count = jobs.filter(function (x) { return x.category === c; }).length;
        result.push({ name: c, count: count });
      }
    });
    return result;
  }

  function runMatching() {
    var jobs = window.APP_DATA.JOBS || [];
    var filtered = (typeof window.filterJobs === "function")
      ? window.filterJobs(jobs, state.userProfile)
      : jobs;
    state.filteredJobs = filtered;
    state.matchedJobs = (typeof window.matchJobs === "function")
      ? window.matchJobs(filtered, state.userProfile, state.mbtiType)
      : filtered.slice(0, 10);
    state.categories = extractCategories(state.matchedJobs);
  }

  /* ============ 报告渲染 ============ */
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  /* 行内 Markdown 链接 [文字](url) → 可点击链接（输入已转义） */
  function inlineMarkdown(s) {
    return s.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, function (m, label, url) {
      return '<a class="report-link" href="' + url + '" target="_blank" rel="noopener noreferrer">' + label + '</a>';
    });
  }

  /* 简易 Markdown → HTML：把报告文本渲染成带标题层级和列表的排版 */
  function markdownToHtml(text) {
    var lines = escapeHtml(text).split("\n");
    var out = [];
    var inList = false;
    function closeList() { if (inList) { out.push("</ul>"); inList = false; } }
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      if (/^### /.test(line)) { closeList(); out.push("<h3>" + line.slice(4) + "</h3>"); }
      else if (/^## /.test(line)) { closeList(); out.push("<h2>" + line.slice(3) + "</h2>"); }
      else if (/^# /.test(line)) { closeList(); out.push("<h1>" + line.slice(2) + "</h1>"); }
      else if (/^[-·] /.test(line)) { if (!inList) { out.push("<ul>"); inList = true; } out.push("<li>" + inlineMarkdown(line.slice(2)) + "</li>"); }
      else if (line === "") { closeList(); }
      else { closeList(); out.push("<div class=\"report-para\">" + inlineMarkdown(line) + "</div>"); }
    }
    closeList();
    return out.join("");
  }

  /* ============ 岗位胶囊 + 展开详情 ============ */
  function ownershipBadge(job) {
    if (job && (job.intern === true || /实习/.test(job.name || ""))) return { text: "实习", cls: "is-intern" };
    if (job && job.category === "国企央企岗") return { text: "央国企", cls: "is-soe" };
    if (job && String(job.category || "").indexOf("机关/事业单位") === 0) return { text: "机关/事业", cls: "is-other" };
    return { text: "企业", cls: "is-other" };
  }

  function buildJobDetailHtml(job, index, userProfile) {
    var H = window.REPORT_HELPERS || {};
    var mbti = job.mbtiTypes || job.mbti;
    var missingCert = H.hasMissingCert ? H.hasMissingCert(job, userProfile) : false;
    var coef = H.getCityCoefficient ? H.getCityCoefficient(userProfile.cityTier) : 1;
    var cityLabel = H.citySalaryLabel ? H.citySalaryLabel(userProfile.cityTier) : "";
    var ageLimit = H.getJobAgeLimit ? H.getJobAgeLimit(job) : "18-60岁（以招聘公告为准）";
    var links = H.getJobSearchLinks ? H.getJobSearchLinks(job) : [];

    var html = [];
    html.push('<h3>' + (index + 1) + '. ' + escapeHtml(job.name || "未命名岗位") + (missingCert ? "（缺少证书）" : "") + '</h3>');
    html.push('<div class="job-detail-line">✅学历适配：' + escapeHtml(H.educationFit ? H.educationFit(userProfile.education, job.minEducation || job.education) : "—") + '</div>');
    var mbtiText = job.mbtiOpen
      ? "16 型人格均可（无硬性人格限制；常见参考：" + (Array.isArray(mbti) ? mbti.join("、") : (mbti || "不限")) + "）"
      : (Array.isArray(mbti) ? mbti.join("、") : (mbti || "不限"));
    html.push('<div class="job-detail-line">🧠人格适配：' + escapeHtml(mbtiText) + '（仅职业偏好参考）</div>');
    html.push('<div class="job-detail-line">🎖证书奖项适配：' + escapeHtml(job.certificates || "无硬性要求") + '</div>');
    html.push('<div class="job-detail-line">💪个人特长适配：' + escapeHtml(userProfile.strengths || "未填写") + '</div>');
    html.push('<div class="job-detail-line">📌真实工作内容：' + escapeHtml(job.work || "以企业招聘官网JD为准") + '</div>');
    html.push('<div class="job-detail-line">⏰标准上班工时：' + escapeHtml(job.workTime || "以企业招聘官网JD为准") + '</div>');
    var salaryText = H.formatSalary ? H.formatSalary(job.salary, coef) : (job.salary || "面议");
    var salaryNote = (job.intern || /\/\s*(天|日)/.test(String(job.salary || "")))
      ? "（按天结算，市场参考）"
      : "（" + cityLabel + "，市场参考）";
    html.push('<div class="job-detail-line">💰市场薪资参考：' + escapeHtml(salaryText) + escapeHtml(salaryNote) + '</div>');
    html.push('<div class="job-detail-line">🧓年龄限制：' + escapeHtml(ageLimit) + '</div>');
    html.push('<div class="job-detail-line">🧭身体/环境限制：' + escapeHtml(job.restrictions || "无特殊限制") + '</div>');

    var linkHtml = links.map(function (l) {
      return '<a class="job-link" href="' + escapeHtml(l.url) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(l.label) + '</a>';
    }).join("");
    html.push('<div class="job-detail-links">🔗更多详细参考：' + (linkHtml || "该岗位暂无稳定可用的平台链接，建议直接在招聘平台搜索岗位名称") + '</div>');

    // 行业趋势与政策参考（仅对能匹配到政策/报告数据的岗位展示）
    var trends = typeof window.findTrendsForJob === "function" ? window.findTrendsForJob(job) : [];
    if (trends.length) {
      html.push('<div class="job-trend-block">');
      html.push('<div class="job-trend-title">📈行业趋势与政策参考 <span class="job-trend-note">（行业整体情况，仅供参考；数据来源与发布日期见链接）</span></div>');
      trends.forEach(function (t) {
        html.push('<div class="job-trend-item">');
        html.push('<div class="job-trend-topic">' + escapeHtml(t.topic || "") + '</div>');
        (t.policy || []).forEach(function (p) {
          html.push('<div class="job-trend-line">🏛政策信号：' + escapeHtml(p.text || "")
            + ' <span class="job-trend-src">——' + escapeHtml(p.source || "") + '，' + escapeHtml(p.issuer || "") + '，' + escapeHtml(p.date || "")
            + ' <a href="' + escapeHtml(p.url || "") + '" target="_blank" rel="noopener noreferrer">原文</a></span></div>');
        });
        (t.stats || []).slice(0, 4).forEach(function (s) {
          html.push('<div class="job-trend-line">📊' + escapeHtml(s.metric || "") + '：<b>' + escapeHtml(s.value || "") + '</b>（' + escapeHtml(s.detail || "")
            + '）<span class="job-trend-src">——' + escapeHtml(s.source || "") + '，' + escapeHtml(s.date || "")
            + ' <a href="' + escapeHtml(s.url || "") + '" target="_blank" rel="noopener noreferrer">原文</a></span></div>');
        });
        if (t.demand) html.push('<div class="job-trend-line">🧭需求判断：' + escapeHtml(t.demand) + '</div>');
        html.push('</div>');
      });
      html.push('<div class="job-trend-foot">说明：以上为行业整体趋势与公开报告数据，不代表该岗位一定涨薪或包就业，请结合自身专业、城市和岗位要求判断。</div>');
      html.push('</div>');
    }
    return html.join("");
  }

  function buildJobsSectionHtml(jobs, userProfile) {
    var list = (jobs || []).filter(Boolean);
    var html = '<h2>四、最优适配岗位推荐</h2>';

    if (!list.length) {
      html += '<div class="report-para">暂未匹配到完全适配的岗位，建议放宽条件后重新测评。</div>';
      return html;
    }

    html += '<div class="report-para">点击下方岗位胶囊查看详细内容；央国企岗位仅提供官方招聘平台入口，具体以目标单位官网公告为准。</div>';
    html += '<div class="job-pill-grid">';
    list.forEach(function (job, i) {
      var badge = ownershipBadge(job);
      html += '<button type="button" class="job-pill" data-job-idx="' + i + '">'
        + '<span class="job-pill-name">' + escapeHtml(job.name || "未命名岗位") + '</span>'
        + '<span class="job-pill-badge ' + badge.cls + '">' + badge.text + '</span>'
        + '</button>';
    });
    html += '</div><div class="job-detail-wrap">';
    list.forEach(function (job, i) {
      html += '<div class="job-detail-panel" data-job-panel="' + i + '" hidden>'
        + buildJobDetailHtml(job, i, userProfile)
        + '</div>';
    });
    html += '</div>';
    return html;
  }

  /* 把报告文本按「四、最优适配岗位推荐」拆开，岗位部分用胶囊+折叠详情渲染 */
  function renderReportHtml(text, jobs, userProfile) {
    var marker = "## 四、最优适配岗位推荐";
    var start = text.indexOf(marker);
    if (start === -1) return markdownToHtml(text);

    var lineEnd = text.indexOf("\n", start);
    var nextSection = lineEnd === -1 ? -1 : text.indexOf("\n## ", lineEnd);
    var before = text.slice(0, start);
    var after = nextSection === -1 ? "" : text.slice(nextSection);

    return markdownToHtml(before) + buildJobsSectionHtml(jobs, userProfile) + markdownToHtml(after);
  }

  function bindJobPills(container) {
    var pills = container.querySelectorAll(".job-pill");
    var panels = container.querySelectorAll(".job-detail-panel");

    function closeAll() {
      for (var i = 0; i < panels.length; i++) {
        panels[i].hidden = true;
        if (pills[i]) pills[i].classList.remove("active");
      }
    }

    for (var i = 0; i < pills.length; i++) {
      (function (idx) {
        pills[idx].addEventListener("click", function () {
          var wasActive = pills[idx].classList.contains("active");
          closeAll();
          if (!wasActive && panels[idx]) {
            panels[idx].hidden = false;
            pills[idx].classList.add("active");
            panels[idx].scrollIntoView({ behavior: "smooth", block: "nearest" });
          }
        });
      })(i);
    }
  }

  /* 清理动态按钮（查看详情 / 返回分类） */
  function clearDynamicButtons() {
    ["btn-show-jobs", "btn-back-categories"].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.remove();
    });
  }

  function renderFullReport() {
    clearDynamicButtons();
    state.currentReportCategory = "";

    var container = document.getElementById("report-content");
    if (typeof window.generateReport === "function") {
      state.reportText = window.generateReport(state.userProfile, state.mbtiType, state.matchedJobs, state.filteredJobs);
    } else {
      state.reportText = "报告模块未加载。";
    }
    // 把 Markdown 报告文本转成 HTML 排版后渲染；岗位推荐区用胶囊+折叠详情
    container.innerHTML = renderReportHtml(state.reportText, state.matchedJobs, state.userProfile);
    bindJobPills(container);
    document.getElementById("btn-word").style.display = "block";
    saveReportSession();
  }

  function renderCategories() {
    clearDynamicButtons();
    state.currentReportCategory = "";

    var container = document.getElementById("report-content");
    document.getElementById("btn-word").style.display = "none";

    var html = '<p class="report-text-block">以下是从你的匹配结果中提取的适配职业大类，点击分类可查看该类岗位：</p>';
    html += '<div class="job-grid">';
    if (state.categories.length) {
      state.categories.forEach(function (c, idx) {
        html += '<div class="job-card job-card-clickable" data-idx="' + idx + '">'
          + '<div class="job-card-head">'
          + '<span class="job-card-title">' + escapeHtml(c.name) + '</span>'
          + '<span class="job-card-match">' + c.count + ' 个岗位</span>'
          + '</div></div>';
      });
    } else {
      html += '<p class="report-text-block">暂未匹配到岗位，建议放宽条件后重新测评。</p>';
    }
    html += '</div>';
    container.innerHTML = html;

    // 给分类卡片绑定点击：查看该分类下的岗位
    var cards = container.querySelectorAll(".job-card-clickable");
    for (var i = 0; i < cards.length; i++) {
      cards[i].addEventListener("click", function () {
        var idx = parseInt(this.getAttribute("data-idx"), 10);
        renderCategoryJobs(state.categories[idx].name);
      });
    }

    if (state.categories.length) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn btn-primary btn-block";
      btn.id = "btn-show-jobs";
      btn.textContent = "查看推荐岗位详情";
      btn.addEventListener("click", renderFullReport);
      container.after(btn);
    }
  }

  /* 分步探索：点击某个职业分类，展示该分类下的岗位 */
  function renderCategoryJobs(categoryName) {
    clearDynamicButtons();
    state.currentReportCategory = categoryName;

    var container = document.getElementById("report-content");
    document.getElementById("btn-word").style.display = "none";

    var categoryMatched = (state.matchedJobs || []).filter(function (j) {
      return j.category === categoryName;
    });
    var categoryFiltered = (state.filteredJobs || []).filter(function (j) {
      return j.category === categoryName;
    });

    if (typeof window.generateReport === "function") {
      state.reportText = window.generateReport(state.userProfile, state.mbtiType, categoryMatched, categoryFiltered);
    } else {
      state.reportText = "报告模块未加载。";
    }
    container.innerHTML = renderReportHtml(state.reportText, categoryMatched, state.userProfile);
    bindJobPills(container);

    var backBtn = document.createElement("button");
    backBtn.type = "button";
    backBtn.className = "btn btn-ghost btn-block";
    backBtn.id = "btn-back-categories";
    backBtn.textContent = "← 返回职业分类";
    backBtn.addEventListener("click", renderCategories);
    container.after(backBtn);

    document.getElementById("btn-word").style.display = "block";
    saveReportSession(categoryMatched);
  }

  /* ============ 复制报告 ============ */
  function fallbackCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); } catch (e) {}
    document.body.removeChild(ta);
  }

  function exportReportWord() {
    var text = state.reportText || "";
    if (!text) {
      appNotice("报告还没生成，请先完成测评。");
      return;
    }
    var btn = document.getElementById("btn-word");
    var old = btn.textContent;
    try {
      var prefix = (state.mbtiType || "职业") + "-职业精准适配测评报告";
      window.buildDocx(text, prefix);
      btn.textContent = "已生成 ✓";
    } catch (e) {
      appNotice("生成失败，请重试：" + (e && e.message ? e.message : e));
    }
    setTimeout(function () { btn.textContent = old; }, 1600);
  }

  /* ============ 报告现场保存（点外部岗位链接/返回/刷新后恢复，不用重新测评） ============ */
  var REPORT_SESSION_KEY = "mbti_report_session";
  var REPORT_BACKUP_KEY = "mbti_report_backup"; // 同域名下 localStorage 备份，关掉页面再来也能恢复
  var REPORT_BACKUP_TTL = 24 * 60 * 60 * 1000;  // 备份保留 24 小时

  /* 把报告状态压缩进网址 #r=...：手机浏览器跳去猎聘等外部页面后，即使页面被系统回收、
     本地存储被清理，只要返回/刷新原来的网址（历史记录里带着 #r=），也能直接恢复报告。 */
  function writeReportHash() {
    try {
      if (!window.history || typeof window.history.replaceState !== "function") return;
      if (!window.location || !window.location.pathname) return;
      var snap = {
        v: 1,
        t: state.mbtiType,
        p: state.userProfile || {},
        j: (state.matchedJobs || []).slice(0, 20).map(function (j) {
          return [j && j.id != null ? j.id : "", j && j.name ? j.name : "", j && typeof j.score === "number" ? j.score : null];
        }),
        c: state.currentReportCategory || ""
      };
      var b = btoa(unescape(encodeURIComponent(JSON.stringify(snap))))
        .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      var base = window.location.pathname + (window.location.search || "");
      var next = base + "#r=" + b;
      if (window.location.hash !== "#r=" + b) window.history.replaceState(null, "", next);
    } catch (e) {}
  }

  function readReportHash() {
    try {
      if (!window.location || !window.location.hash) return null;
      var h = String(window.location.hash);
      if (h.indexOf("#r=") !== 0) return null;
      var b = h.slice(3).replace(/-/g, "+").replace(/_/g, "/");
      while (b.length % 4) b += "=";
      var json = "";
      try { json = decodeURIComponent(escape(atob(b))); } catch (e) { json = atob(b); }
      var d = JSON.parse(json);
      if (!d || d.v !== 1 || !d.t || !Array.isArray(d.j) || !d.j.length) return null;
      return d;
    } catch (e) { return null; }
  }

  function jobsFromHash(list) {
    var all = (window.APP_DATA && window.APP_DATA.JOBS) || [];
    var out = [];
    (list || []).forEach(function (it) {
      var id = it[0], name = it[1], score = it[2];
      var job = null;
      for (var i = 0; i < all.length; i++) {
        if (String(all[i].id) === String(id)) { job = all[i]; break; }
      }
      if (!job) {
        for (var k = 0; k < all.length; k++) {
          if (all[k].name === name) { job = all[k]; break; }
        }
      }
      if (job) {
        if (typeof score === "number") job.score = score;
        out.push(job);
      }
    });
    return out;
  }

  function saveReportSession(jobsOverride) {
    if (!state.reportText) return;
    var jobs = Array.isArray(jobsOverride) ? jobsOverride : (state.matchedJobs || []);
    var payload = JSON.stringify({
      mbtiType: state.mbtiType,
      userProfile: state.userProfile,
      matchedJobs: jobs.slice(0, 60),
      reportText: state.reportText,
      savedAt: Date.now()
    });
    try { sessionStorage.setItem(REPORT_SESSION_KEY, payload); } catch (e) {}
    try { localStorage.setItem(REPORT_BACKUP_KEY, payload); } catch (e) {}
    writeReportHash();
  }

  function clearReportSession() {
    try { sessionStorage.removeItem(REPORT_SESSION_KEY); } catch (e) {}
    try { localStorage.removeItem(REPORT_BACKUP_KEY); } catch (e) {}
    try {
      if (window.history && window.history.replaceState && window.location && /^#r=/.test(String(window.location.hash || ""))) {
        window.history.replaceState(null, "", window.location.pathname + (window.location.search || ""));
      }
    } catch (e) {}
  }

  function readReportData(raw, checkTtl) {
    if (!raw) return null;
    var data = null;
    try { data = JSON.parse(raw); } catch (e) { return null; }
    if (!data || !data.reportText || !data.mbtiType) return null;
    if (checkTtl && data.savedAt && Date.now() - data.savedAt > REPORT_BACKUP_TTL) return null;
    return data;
  }

  // 判断这次打开页面的方式：navigate=正常打开链接 / reload=刷新 / back_forward=后退或返回
  function getNavType() {
    try {
      if (window.performance && typeof window.performance.getEntriesByType === "function") {
        var entries = window.performance.getEntriesByType("navigation");
        if (entries && entries[0] && entries[0].type) return entries[0].type;
      }
      if (window.performance && window.performance.navigation) {
        var t = window.performance.navigation.type;
        if (t === 1) return "reload";
        if (t === 2) return "back_forward";
        return "navigate";
      }
    } catch (e) {}
    return "";
  }

  function isFromChatReferrer() {
    try {
      var ref = String(document.referrer || "");
      var origin = String(location.origin || "");
      return !!(ref && origin && ref.indexOf(origin) === 0 && /chat\.html/i.test(ref));
    } catch (e) { return false; }
  }

  function restoreReportSession() {
    var navType = getNavType();
    var fromChat = isFromChatReferrer();
    // 正常再次打开链接（而不是刷新 / 后退返回 / 从聊天页返回）：当作新访客，显示品牌首页，
    // 并清掉上次留下的快照，避免“重新点开链接还是上次测出来的样子”。
    if (navType === "navigate" && !fromChat) {
      clearReportSession();
      return false;
    }

    unlockPage("page-quiz");
    unlockPage("page-mode");
    unlockPage("page-report");
    var container = document.getElementById("report-content");

    // 1) 优先从网址里的 #r= 恢复（手机跳到外链后返回/刷新也能恢复，不依赖本地存储）
    var hashData = readReportHash();
    if (hashData) {
      var jobs = jobsFromHash(hashData.j);
      if (jobs.length) {
        state.mbtiType = hashData.t;
        state.userProfile = hashData.p || null;
        state.matchedJobs = jobs;
        state.currentReportCategory = hashData.c || "";
        var allJobs = (window.APP_DATA && window.APP_DATA.JOBS) || [];
        state.filteredJobs = (typeof window.filterJobs === "function" && state.userProfile)
          ? window.filterJobs(allJobs, state.userProfile)
          : allJobs;
        state.categories = extractCategories(state.matchedJobs);
        var cat = state.currentReportCategory;
        if (cat) {
          var catJobs = state.matchedJobs.filter(function (j) { return j.category === cat; });
          var catFiltered = (state.filteredJobs || []).filter(function (j) { return j.category === cat; });
          state.reportText = (typeof window.generateReport === "function")
            ? window.generateReport(state.userProfile, state.mbtiType, catJobs, catFiltered)
            : "报告模块未加载。";
          container.innerHTML = renderReportHtml(state.reportText, catJobs, state.userProfile);
          bindJobPills(container);
          // 恢复分类视图时保留“返回职业分类”按钮
          var backBtn = document.createElement("button");
          backBtn.type = "button";
          backBtn.className = "btn btn-ghost btn-block";
          backBtn.id = "btn-back-categories";
          backBtn.textContent = "← 返回职业分类";
          backBtn.addEventListener("click", renderCategories);
          container.after(backBtn);
        } else {
          state.reportText = (typeof window.generateReport === "function")
            ? window.generateReport(state.userProfile, state.mbtiType, state.matchedJobs, state.filteredJobs)
            : "报告模块未加载。";
          container.innerHTML = renderReportHtml(state.reportText, state.matchedJobs, state.userProfile);
          bindJobPills(container);
        }
        document.getElementById("btn-word").style.display = "block";
        saveReportSession(cat ? state.matchedJobs.filter(function (j) { return j.category === cat; }) : state.matchedJobs);
        showPage("page-report");
        return true;
      }
    }

    // 2) 其次从本地快照恢复
    var data = null;
    try { data = readReportData(sessionStorage.getItem(REPORT_SESSION_KEY) || "", false); } catch (e) {}
    if (!data) {
      try { data = readReportData(localStorage.getItem(REPORT_BACKUP_KEY) || "", true); } catch (e) {}
      // 从本地备份恢复后写回 sessionStorage，本次浏览期间以它为准
      if (data) { try { sessionStorage.setItem(REPORT_SESSION_KEY, JSON.stringify(data)); } catch (e) {} }
    }
    if (!data) return false;

    state.mbtiType = data.mbtiType;
    state.userProfile = data.userProfile || null;
    state.matchedJobs = data.matchedJobs || [];
    state.reportText = data.reportText;
    state.currentReportCategory = "";
    state.categories = extractCategories(state.matchedJobs);

    container.innerHTML = renderReportHtml(state.reportText, state.matchedJobs, state.userProfile);
    bindJobPills(container);
    document.getElementById("btn-word").style.display = "block";
    saveReportSession(state.matchedJobs);
    showPage("page-report");
    return true;
  }

  /* ============ 事件绑定 ============ */
  function bindEvents() {
    var landingStart = document.getElementById("btn-landing-start");
    if (landingStart) landingStart.addEventListener("click", function () {
      showPage("page-form");
      try { window.dispatchEvent(new window.Event("zhimao:enter")); } catch (e) {}
    });
    var backLanding = document.getElementById("btn-back-landing");
    if (backLanding) backLanding.addEventListener("click", function () {
      showPage("page-landing");
    });
    document.getElementById("btn-next").addEventListener("click", function () {
      if (!validateForm()) return;
      clearReportSession();
      collectUserProfile();
      // 每次进入问卷都重新打乱一次题序
      renderQuestions();
      unlockPage("page-quiz");
      showPage("page-quiz");
    });

    document.getElementById("btn-submit").addEventListener("click", function () {
      if (!validateQuiz()) return;
      state.mbtiType = calculateMBTI(state.answers);
      try { localStorage.setItem("mbti_type", state.mbtiType); } catch (e) {}
      runMatching();
      searchPercent = 80;
      showPage("page-search");
      startJobSearch(function () {
        unlockPage("page-mode");
        showPage("page-mode");
      });
    });

    document.getElementById("btn-explore").addEventListener("click", function () {
      renderCategories();
      unlockPage("page-report");
      showPage("page-report");
    });

    document.getElementById("btn-direct").addEventListener("click", function () {
      renderFullReport();
      unlockPage("page-report");
      showPage("page-report");
    });

    document.getElementById("btn-word").addEventListener("click", exportReportWord);

    document.getElementById("btn-help").addEventListener("click", function () {
      saveReportSession();
      try {
        localStorage.setItem("mbti_type", state.mbtiType || "");
        localStorage.setItem("mbti_profile", JSON.stringify({
          mbti: state.mbtiType || "",
          education: state.userProfile && state.userProfile.education,
          cityTier: state.userProfile && state.userProfile.cityTier,
          major: state.userProfile && state.userProfile.major,
          strengths: state.userProfile && state.userProfile.strengths
        }));
      } catch (e) {}
      location.href = "chat.html" + (state.mbtiType ? "?type=" + encodeURIComponent(state.mbtiType) : "");
    });

    document.getElementById("btn-restart").addEventListener("click", function () {
      clearReportSession();
      location.reload();
    });
  }

  /* ============ 初始化：默认显示填表页 ============ */
  function init() {
    initProgressBars();
    showPage("page-landing");
    document.getElementById("btn-word").style.display = "none";
    initMajorToggle();
    initMajorAutocomplete();
    initCertSuggest();
    initStrengthSuggest();
    initHealthSuggest();
    renderQuestions();
    bindEvents();
    exposeNav();
    restoreReportSession();

    // 从外部求职网站返回（bfcache / 重新加载）时恢复报告，不用重新测评
    window.addEventListener("pageshow", function () {
      if (!state.reportText) restoreReportSession();
    });
    window.addEventListener("pagehide", function () {
      if (state.reportText) saveReportSession();
    });

    document.addEventListener("input", updateActiveProgress);
    document.addEventListener("change", updateActiveProgress);
    window.addEventListener("resize", function () {
      var page = document.querySelector(".page.active");
      if (!page) return;
      var bar = page.querySelector("[data-progress-bar]");
      if (bar) setBarProgress(bar, pageProgress(page.id));
    });
  }

  document.addEventListener("DOMContentLoaded", init);

  window.calculateMBTI = calculateMBTI;
  window.buildJobDetailHtml = buildJobDetailHtml;
})();
