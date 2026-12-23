import {bindVideoPlaylist, playbackClock} from "./video-playlist.js?v=end-hold";

const media = new URL("../assets/recordings/", import.meta.url);
const names = ["AIT*", "EIT*", "FIT*", "HBT*"];
const costOrder = [...names].reverse();
// First green frame (30 fps) and the first path's recorded cost.
const scenes = [
  { id: "rr", name: ["Random Rectangles", "随机矩形"], duration: 11,
    solutions: { "HBT*": {frame: 168, cost: "1.275"} } },
  { id: "wg", name: ["Wall Gap", "墙体缺口"], duration: 4,
    solutions: {
      "HBT*": {frame: 6, cost: "0.6566"}, "FIT*": {frame: 116, cost: "0.9723"},
      "EIT*": {frame: 53, cost: "1.003"}, "AIT*": {frame: 81, cost: "0.9867"},
    } },
  { id: "dw", name: ["Dividing Walls", "分隔墙"], duration: 9,
    solutions: { "HBT*": {frame: 164, cost: "1.047"} } },
];
const words = {
  heading: ["Visualization", "规划可视化"],
  section: ["Planner recordings", "规划实录"],
  choose: ["Choose a scene", "选择场景"],
  costs: ["First solution cost", "首次可行路径代价"],
  comparison: ["Four-planner comparison", "四种规划器同屏"],
  description: ["Each panel reports time, cost and batch size. A green outline appears when the first feasible path is shown. A red outline at the end marks a planner that found no feasible path.", "各列下方显示时间、代价和批次大小。首次出现可行路径时显示绿框，实录结束时仍未找到可行路径则显示红框。"],
  raw: ["Open comparison video", "打开对比视频"],
  play: ["Play", "播放"], pause: ["Pause", "暂停"],
  seek: ["Recording position", "录屏进度"], fullscreen: ["Full screen", "全屏"],
  exitFull: ["Exit full screen", "退出全屏"],
};
const source = (id, extension) => new URL(`${id}-comparison.${extension}`, media).href;

export function initRecordings() {
  const section = document.getElementById("recordings");
  if (!section || section.dataset.initialized) return;
  section.dataset.initialized = "true";
  section.setAttribute("aria-labelledby", "rc-heading");
  const language = () => window.siteLang === "zh" ? 1 : 0;
  const t = id => words[id][language()];
  section.innerHTML = `
    <div class="rc-wrap">
      <header class="rc-head section-heading">
        <div><p class="section-label" data-rc-word="section"></p><h2 id="rc-heading" data-rc-word="heading"></h2></div>
        <span class="section-summary" data-rc-word="comparison"></span>
      </header>
      <div class="rc-layout">
        <div class="rc-catalog">
          <h4 id="rc-choose" data-rc-word="choose"></h4>
          <div class="rc-playlist" role="group" aria-labelledby="rc-choose">
            ${scenes.map(scene => `<button type="button" data-scene="${scene.id}"><i aria-hidden="true"></i><span class="rc-scene-name"></span><span class="rc-duration">${playbackClock(scene.duration)}</span></button>`).join("")}
          </div>
          <section class="rc-costs" aria-labelledby="rc-cost-heading">
            <h4 id="rc-cost-heading" data-rc-word="costs"></h4>
            <dl>${costOrder.map(name => `<div><dt>${name}</dt><dd>inf</dd></div>`).join("")}</dl>
          </section>
        </div>
        <div class="rc-film">
          <div class="rc-film-head"><h3></h3><a class="rc-open" target="_blank" rel="noopener"><span data-rc-word="raw"></span> <span aria-hidden="true">↗</span></a></div>
          <div class="rc-player">
            <div class="rc-reel">
              <div class="rc-columns planner-labels">${names.map(n => `<span>${n}</span>`).join("")}</div>
              <video class="rc-video" muted playsinline preload="metadata"></video>
            </div>
            <div class="rc-controls">
              <button type="button" class="rc-play"><span aria-hidden="true"></span><b></b></button>
              <input class="rc-seek" type="range" min="0" max="1000" step="any" value="0">
              <span class="rc-clock"></span>
              <button type="button" class="rc-full"><svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.65" aria-hidden="true"><path d="M8 3H3v5m9-5h5v5M3 12v5h5m4 0h5v-5"/></svg></button>
            </div>
          </div>
          <p class="rc-description" data-rc-word="description"></p>
        </div>
      </div>
    </div>`;
  const video = section.querySelector(".rc-video");
  const list = section.querySelector(".rc-playlist");
  const buttons = [...list.querySelectorAll("button")];
  const player = section.querySelector(".rc-player");
  const play = section.querySelector(".rc-play");
  const seek = section.querySelector(".rc-seek");
  const full = section.querySelector(".rc-full");
  const clock = section.querySelector(".rc-clock");
  const costValues = [...section.querySelectorAll(".rc-costs dd")];
  let active = 0;
  function updateCosts(frame) {
    const solutions = scenes[active].solutions;
    costValues.forEach((value, i) => {
      const solution = solutions[costOrder[i]];
      const cost = solution && frame >= solution.frame ? solution.cost : "inf";
      if (value.textContent !== cost) {
        value.textContent = cost;
        value.classList.toggle("rc-solved", cost !== "inf");
      }
    });
  }
  const playback = bindVideoPlaylist({
    video, viewport: player, seek,
    onPosition: video.requestVideoFrameCallback ? undefined : time => updateCosts(Math.floor(time * 30)),
    next: () => choose((active + 1) % scenes.length),
    endDelay: 1000,
    showTime: (elapsed, total) => { clock.textContent = `${elapsed} / ${total}`; },
    fallbackDuration: () => scenes[active].duration,
  });
  let frameCallback;
  function trackPresentedFrame(_, metadata) {
    updateCosts(Math.round(metadata.mediaTime * 30));
    frameCallback = video.requestVideoFrameCallback(trackPresentedFrame);
  }
  function controls() {
    const action = t(video.paused ? "play" : "pause");
    play.setAttribute("aria-label", action);
    play.dataset.playing = String(!video.paused);
    play.querySelector("b").textContent = action;
    seek.setAttribute("aria-label", t("seek"));
    const fullTitle = t(document.fullscreenElement === player ? "exitFull" : "fullscreen");
    full.setAttribute("aria-label", fullTitle);
    full.title = fullTitle;
  }
  function localize() {
    const lang = language();
    const title = scenes[active].name[lang];
    section.querySelectorAll("[data-rc-word]").forEach(el => el.textContent = t(el.dataset.rcWord));
    buttons.forEach((button,i) => button.querySelector(".rc-scene-name").textContent = scenes[i].name[lang]);
    section.querySelector(".rc-film-head h3").textContent = title;
    video.setAttribute("aria-label", `${title} · ${t("comparison")}`);
    controls();
  }
  function choose(index, manual = false) {
    video.pause();
    active = index;
    if (frameCallback !== undefined) video.cancelVideoFrameCallback(frameCallback);
    updateCosts(0);
    const scene = scenes[index];
    const path = source(scene.id, "mp4");
    video.poster = source(scene.id, "webp");
    playback.setSource(path);
    if (video.requestVideoFrameCallback) frameCallback = video.requestVideoFrameCallback(trackPresentedFrame);
    section.querySelector(".rc-open").href = path;
    buttons.forEach((b,i) => b.setAttribute("aria-pressed", String(index === i)));
    localize();
    if (manual) playback.play();
    else playback.refresh();
  }
  function selectScene(index) {
    if (index !== active) choose(index, true);
    else playback.play();
  }
  list.addEventListener("click", e => {
    const index = buttons.indexOf(e.target.closest("button[data-scene]"));
    if (index >= 0) selectScene(index);
  });
  play.addEventListener("click", playback.toggle);
  video.addEventListener("click", playback.toggle);
  full.addEventListener("click", async () => {
    if (document.fullscreenElement === player) { await document.exitFullscreen(); return; }
    if (document.fullscreenEnabled && player.requestFullscreen) {
      try { await player.requestFullscreen(); return; } catch { /* Fall through to the video view. */ }
    }
    if (video.webkitSupportsFullscreen && video.webkitEnterFullscreen) video.webkitEnterFullscreen();
    else section.querySelector(".rc-open").click();
  });
  ["pause", "play", "ended"].forEach(e => video.addEventListener(e, controls));
  video.addEventListener("play", () => window.dispatchEvent(new CustomEvent("bee:play-film", {detail:section})));
  window.addEventListener("bee:play-film", e => {
    if (e.detail !== section && (!video.paused || video.ended)) playback.pause();
  });
  document.addEventListener("fullscreenchange", controls);
  list.addEventListener("keydown", e => {
    const i = buttons.indexOf(e.target);
    if (i < 0) return;
    const next = (i + 1) % buttons.length;
    const previous = (i + buttons.length - 1) % buttons.length;
    const targets = { ArrowRight: next, ArrowDown: next, ArrowLeft: previous, ArrowUp: previous, Home: 0, End: buttons.length - 1 };
    if (!Object.hasOwn(targets,e.key)) return;
    e.preventDefault();
    const target = targets[e.key];
    selectScene(target);
    buttons[target].focus();
  });
  window.addEventListener("site:language", localize);
  choose(0);
}
