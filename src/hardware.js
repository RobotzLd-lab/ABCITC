import {bindVideoPlaylist} from "./video-playlist.js";

const assetRoot = new URL("../assets/hardware/", import.meta.url);
const planners = ["AIT*", "EIT*", "FIT*", "HBT*"];
const offsets = [36, 989, 1940, 2892];
const frameRate = 30;
// Match the supplemental video annotations in each website clip's frame indexes.
// G1 is retimed to 10 s. Collision coordinates use the original 3840 × 2160 footage.
const platforms = {
  r1pro: {
    name: "Galaxea R1 Pro", short: "R1 Pro", dimension: 18, budget: 3,
    finishFrames: [439, 411, 379, 288], rates: [18, 44, 54, 92], medians: [54.32, 53.80, 50.43, 31.50],
    title: ["Cabinet shelf", "柜格取放"],
    description: ["Both arms retrieve objects from two lower compartments and place them on the top shelf.", "双臂从两个不同高度的下层隔间取物，再放入最上层柜格。"],
  },
  g1: {
    name: "Unitree G1", short: "G1", dimension: 14, budget: 2,
    comparison: "quad-10s.mp4", playbackRate: 1,
    finishFrames: [252, 230, 188, 152],
    collision: {planner: 0, start: 103, end: 141, x: 511, y: 705, radius: 153},
    rates: [82, 76, 90, 100], medians: [49.95, 52.18, 49.65, 24.92],
    title: ["Display gap", "屏间取物"],
    description: ["The grippers reach behind two displays, then withdraw the objects through the narrow opening.", "夹爪伸入两块显示屏后方抓取物体，再经夹缝撤出。"],
  },
  agilex_dual_arm: {
    name: "AgileX Dual-Arm", short: "AgileX Dual-Arm", dimension: 12, budget: 2,
    finishFrames: [339, 335, 279, 195],
    collision: {planner: 0, start: 202, end: 240, x: 399, y: 790, radius: 167},
    rates: [36, 58, 72, 90], medians: [26.09, 24.91, 23.55, 16.76],
    title: ["Loading box", "半开箱装载"],
    description: ["Both arms load objects into a box through the opening beneath a lid held at 40°.", "双臂越过箱沿，将两个物体放入开盖角度为 40° 的实验箱。"],
  },
};
const platformOrder = Object.keys(platforms);
const playbackRate = 2;
const words = {
  heading: ["Real-world experiments", "实机实验"],
  section: ["Hardware experiments", "实机验证"],
  platform: ["Choose a robot", "选择机器人"],
  budget: ["planning budget", "规划时间预算"],
  dim: ["configuration space", "构型空间"],
  all: ["Four-up", "四屏并排"], single: ["Single view", "单列特写"],
  play: ["Play", "播放"], pause: ["Pause", "暂停"], scrub: ["Video position", "视频进度"],
  planner: ["Select a planner", "选择规划器"],
  evidence: ["Planning results", "规划结果"], cost: ["Solution cost", "解代价"],
  rate: ["Success rate", "成功率"], median: ["median cost", "代价中位数"],
  successful: ["successful plans", "成功规划"],
  approxMedian: ["median read from figure", "据原图估读的中位数"],
  trials: ["50 planning trials per planner", "每种规划器进行 50 次规划试验"],
  figure: ["Open full figure", "查看完整图表"],
  display: ["Playback layout", "播放布局"], metric: ["Result metric", "结果指标"],
};
const glyphs = {
  play: '<path d="m8 5 11 7-11 7z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M8 5v14m8-14v14" stroke-width="3"/>',
  arrow: '<path d="M6 18 18 6M7 6h11v11"/>',
};
function icon(name) {
  return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" aria-hidden="true">${glyphs[name]}</svg>`;
}
const asset = (key, name) => new URL(`${key}-${name}`, assetRoot).href;

export function initHardware() {
  const section = document.getElementById("hardware");
  if (!section || section.dataset.initialized) return;
  section.dataset.initialized = "true";
  let key = "r1pro";
  let selected = 3;
  let metric = "cost";
  let layout = window.matchMedia("(max-width: 620px)").matches ? "single" : "all";
  const lang = () => window.siteLang === "zh" ? 1 : 0;
  const t = name => words[name][lang()];
  const $ = selector => section.querySelector(selector);
  const $$ = selector => [...section.querySelectorAll(selector)];
  section.innerHTML = `
    <div class="hw-wrap">
      <header class="hw-head section-heading">
        <div><p class="section-label" data-w="section"></p><h2 id="hardware-heading" data-w="heading"></h2></div>
      </header>
      <p class="hw-choose" id="hw-choose" data-w="platform"></p>
      <div class="hw-platforms" role="group" aria-labelledby="hw-choose">
        ${Object.entries(platforms).map(([id, p]) => `<button class="hw-robot-card" type="button" data-platform="${id}"><img loading="lazy" decoding="async" src="${asset(id, "frame-4.webp")}" alt=""><span class="hw-robot-copy"><strong>${p.name}</strong><span data-task-for="${id}"></span></span><i class="hw-selected-mark" aria-hidden="true"><svg width="11" height="11" viewBox="0 0 12 12"><path d="m2 6.2 2.6 2.6L10 3.3" fill="none" stroke="currentColor" stroke-width="1.7" /></svg></i></button>`).join("")}
      </div>
      <div class="hw-intro">
        <div><span class="hw-platform-name"></span><h3 class="hw-task"></h3></div>
        <p class="hw-description"></p>
        <div class="hw-specs"><span class="hw-dim"></span><span class="hw-budget"></span></div>
      </div>
      <div class="hw-main">
        <div class="hw-media">
          <div class="hw-planners planner-labels" role="group" data-label="planner">
            ${planners.map((name, i) => `<button type="button" data-planner="${i}">${name}</button>`).join("")}
          </div>
          <div class="hw-screen">
            <div class="hw-aperture"><video muted playsinline preload="none" tabindex="-1"></video>
              <div class="hw-lane" aria-hidden="true"></div>
              <svg class="hw-annotations" viewBox="0 0 3840 2160" preserveAspectRatio="none" aria-hidden="true">
                ${offsets.map(left => `<g class="hw-outcome" transform="translate(${left + 100} 375)">
                  <circle class="hw-complete" r="58"/>
                  <path class="hw-failed" d="M-47-47 47 47M47-47-47 47"/>
                </g>`).join("")}
                <circle class="hw-collision"/>
              </svg>
              <span class="hw-focus-name" aria-hidden="true"></span>
            </div>
          </div>
          <div class="hw-playback">
            <button class="hw-play hw-icon" type="button"></button>
            <input class="hw-seek" type="range" min="0" max="1000" step="any" value="0" data-label="scrub">
            <span class="hw-time">0:00</span>
            <div class="hw-layout" role="group" data-label="display">
              <button type="button" data-layout="all" data-w="all"></button><button type="button" data-layout="single" data-w="single"></button>
            </div>
          </div>
        </div>
        <div class="hw-results">
          <div class="hw-results-head"><h4 data-w="evidence"></h4>
            <a class="hw-fullfig hw-icon" target="_blank" rel="noopener" data-label="figure">${icon("arrow")}</a></div>
          <div class="hw-toggle hw-metrics" role="group" data-label="metric">
            <button type="button" data-metric="cost" data-w="cost"></button><button type="button" data-metric="success" data-w="rate"></button>
          </div>
          <div class="hw-chart"><div class="hw-plot" role="img"></div><div class="hw-stat" aria-live="polite"><span class="hw-stat-planner"></span><strong></strong><span class="hw-stat-title"></span></div></div>
          <p class="hw-trials" data-w="trials"></p>
        </div>
      </div>
    </div>`;
  section.setAttribute("aria-labelledby", "hardware-heading");
  const video = $("video");
  const chart = $(".hw-plot");
  const figures = new Map();
  const clock = $(".hw-time");
  const outcomes = $$(".hw-outcome");
  const collisionRing = $(".hw-collision");
  let frameCallback;

  function updateAnnotations(frame) {
    const {finishFrames, collision} = platforms[key];
    outcomes.forEach((mark, i) => {
      const result = frame < finishFrames[i] ? "" : collision?.planner === i ? "failed" : "complete";
      if (mark.dataset.result !== result) mark.dataset.result = result;
    });
    collisionRing.toggleAttribute("data-visible", Boolean(collision && frame >= collision.start && frame < collision.end));
  }

  function updateAtTime(time) {
    updateAnnotations(Math.floor(time * frameRate + 1e-6));
  }

  function trackPresentedFrame(_, {mediaTime}) {
    updateAnnotations(Math.round(mediaTime * frameRate));
    frameCallback = video.requestVideoFrameCallback(trackPresentedFrame);
  }

  function startAnnotations(platform) {
    if (frameCallback !== undefined) video.cancelVideoFrameCallback(frameCallback);
    if (platform.collision) {
      const {x, y, radius} = platform.collision;
      collisionRing.setAttribute("cx", x);
      collisionRing.setAttribute("cy", y);
      collisionRing.setAttribute("r", radius);
    }
    updateAnnotations(0);
    if (video.requestVideoFrameCallback) frameCallback = video.requestVideoFrameCallback(trackPresentedFrame);
  }
  const playback = bindVideoPlaylist({
    video, viewport: $(".hw-media"), seek: $(".hw-seek"),
    next: () => loadPlatform(platformOrder[(platformOrder.indexOf(key) + 1) % platformOrder.length]),
    showTime: elapsed => { clock.textContent = elapsed; },
    onPosition: video.requestVideoFrameCallback ? undefined : updateAtTime,
  });

  function setPressed(attr, value) {
    $$(`button[data-${attr}]`).forEach(b => b.setAttribute("aria-pressed", String(b.getAttribute(`data-${attr}`) === String(value))));
  }
  function setWords() {
    $$("[data-w]").forEach(el => el.textContent = t(el.dataset.w));
    $$("[data-label]").forEach(el => {
      el.setAttribute("aria-label", t(el.dataset.label));
      if (el.classList.contains("hw-icon")) el.title = t(el.dataset.label);
    });
  }
  function setPlay() {
    const action = video.paused ? "play" : "pause";
    const button = $(".hw-play");
    button.innerHTML = icon(action);
    button.setAttribute("aria-label", t(action));
    button.title = t(action);
  }
  function setStat() {
    const p = platforms[key];
    $(".hw-stat-planner").textContent = planners[selected];
    // The paper reports FIT* and HBT* medians. The other two are read from the exported violin plots.
    const estimated = selected < 2;
    const cost = estimated ? `≈${Math.round(p.medians[selected] * 10) / 10}` : p.medians[selected].toFixed(2);
    $(".hw-stat strong").textContent = metric === "cost" ? cost : `${p.rates[selected]}%`;
    $(".hw-stat-title").textContent = metric === "cost" ? t(estimated ? "approxMedian" : "median") : `${p.rates[selected] / 2} / 50 ${t("successful")}`;
    chart.querySelector("svg")?.setAttribute("data-active", String(selected));
  }
  async function loadFigure(path) {
    chart.dataset.source = path;
    const fallback = document.createElement("img");
    fallback.src = path;
    fallback.alt = "";
    chart.replaceChildren(fallback);
    if (!figures.has(path)) {
      figures.set(path, fetch(path).then(response => {
        if (!response.ok) throw new Error(String(response.status));
        return response.text();
      }).then(text => new DOMParser().parseFromString(text, "image/svg+xml").documentElement));
    }
    try {
      const figure = await figures.get(path);
      if (chart.dataset.source !== path || figure.localName !== "svg") return;
      chart.replaceChildren(document.importNode(figure, true));
      setStat();
    } catch {
      figures.delete(path);
    }
  }
  function setChart() {
    const path = asset(key, metric === "cost" ? "cost.svg" : "success.svg");
    chart.setAttribute("aria-label", `${platforms[key].name} · ${t(metric === "cost" ? "cost" : "rate")}`);
    $(".hw-fullfig").href = metric === "cost" ? asset(key, "cost-source.svg") : path;
    $(".hw-chart").dataset.metric = metric;
    if (metric === "cost") {
      chart.setAttribute("role", "img");
      if (chart.dataset.source !== path) loadFigure(path);
    } else {
      chart.setAttribute("role", "group");
      chart.dataset.source = path;
      chart.innerHTML = platforms[key].rates.map((rate, i) =>
        `<button class="hw-rate-row" type="button" data-planner="${i}"><span>${planners[i]}</span><i aria-hidden="true"><b style="--rate:${rate}%"></b></i><strong>${rate}%</strong></button>`
      ).join("");
      setPressed("planner", selected);
    }
    setPressed("metric", metric);
    setStat();
  }
  function setView() {
    const screen = $(".hw-screen");
    screen.dataset.layout = layout;
    screen.dataset.planner = String(selected);
    screen.style.setProperty("--hw-left", `${-100 * (offsets[selected] + 2) / 906}%`);
    screen.style.setProperty("--hw-lane", `${100 * offsets[selected] / 3840}%`);
    $(".hw-focus-name").textContent = planners[selected];
    setPressed("planner", selected);
    setPressed("layout", layout);
    setStat();
  }
  function setText() {
    const p = platforms[key];
    setWords();
    $$("[data-task-for]").forEach(el => el.textContent = platforms[el.dataset.taskFor].title[lang()]);
    $(".hw-platform-name").textContent = p.name;
    $(".hw-task").textContent = p.title[lang()];
    $(".hw-description").textContent = p.description[lang()];
    $(".hw-dim").textContent = `${p.dimension}D · ${t("dim")}`;
    $(".hw-budget").textContent = `${p.budget.toFixed(1)} s · ${t("budget")}`;
    video.setAttribute("aria-label", `${p.name} · ${p.title[lang()]}`);
    setPressed("platform", key);
    setChart();
    setView();
    setPlay();
  }
  function loadPlatform(id, manual = false) {
    video.pause();
    key = id;
    video.poster = asset(key, "quad.webp");
    const platform = platforms[id];
    const rate = platform.playbackRate ?? playbackRate;
    video.defaultPlaybackRate = rate;
    playback.setSource(asset(key, platform.comparison ?? "quad.mp4"));
    startAnnotations(platform);
    video.preload = "metadata";
    video.playbackRate = rate;
    setText();
    if (manual) playback.play();
    else playback.refresh();
  }
  function selectPlatform(id) {
    if (!Object.hasOwn(platforms, id)) return;
    if (key !== id) loadPlatform(id, true);
    else playback.play();
  }
  video.addEventListener("play", setPlay);
  video.addEventListener("pause", setPlay);
  video.addEventListener("ended", setPlay);
  video.addEventListener("seeked", () => updateAtTime(video.currentTime));
  video.addEventListener("click", playback.toggle);
  section.addEventListener("click", event => {
    const b = event.target.closest("button");
    if (!b) return;
    if (b.dataset.platform) selectPlatform(b.dataset.platform);
    if (b.dataset.layout) { layout = b.dataset.layout; setView(); }
    if (b.dataset.planner !== undefined) { selected = Number(b.dataset.planner); setView(); }
    if (b.dataset.metric) { metric = b.dataset.metric; setChart(); }
    if (b.classList.contains("hw-play")) playback.toggle();
  });
  window.addEventListener("site:language", setText);
  $(".hw-platforms").addEventListener("keydown", event => {
    const cards = $$(".hw-robot-card");
    const position = cards.indexOf(event.target);
    if (position < 0) return;
    const targets = { ArrowLeft: (position + 2) % 3, ArrowRight: (position + 1) % 3, Home: 0, End: 2 };
    if (!Object.hasOwn(targets, event.key)) return;
    event.preventDefault();
    const target = cards[targets[event.key]];
    selectPlatform(target.dataset.platform);
    target.focus();
  });
  window.addEventListener("site:platform", event => {
    selectPlatform(event.detail);
  });
  loadPlatform(key);
}
