import {createVideoSource} from "./seekable-video.js";

export function playbackClock(seconds) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}

export function bindVideoPlaylist({
  video, viewport, seek, next, showTime, onPosition,
  fallbackDuration = () => 0,
  canPlay = () => true,
  endDelay = 0,
}) {
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const scale = Number(seek.max);
  const loadSource = createVideoSource(video);
  let wantsPlayback = !reducedMotion.matches;
  let visible = false;
  let dragPointer = null;
  let animation = 0;
  let endTimer = null;

  const duration = () => Number.isFinite(video.duration) ? video.duration : 0;
  const seekTime = full => Number(seek.value) * full / scale;

  function paint() {
    const full = duration();
    const time = dragPointer === null ? video.currentTime : seekTime(full);
    onPosition?.(video.currentTime);
    if (dragPointer === null) seek.value = full ? String(scale * time / full) : "0";

    const elapsed = playbackClock(time);
    const total = playbackClock(Math.round(full) || fallbackDuration());
    const label = `${elapsed} / ${total}`;
    if (seek.getAttribute("aria-valuetext") !== label) {
      seek.setAttribute("aria-valuetext", label);
      showTime(elapsed, total);
    }
  }

  function animate() {
    paint();
    animation = video.paused || video.ended ? 0 : requestAnimationFrame(animate);
  }

  function stopAnimation() {
    cancelAnimationFrame(animation);
    animation = 0;
    paint();
  }

  function canResume() {
    return wantsPlayback && visible && !document.hidden && dragPointer === null && canPlay();
  }

  function clearEndTimer() {
    if (endTimer === null) return;
    clearTimeout(endTimer);
    endTimer = null;
  }

  function refresh() {
    paint();
    if (!canResume()) {
      clearEndTimer();
      video.pause();
    } else if (video.ended) {
      if (!endDelay) {
        next();
      } else if (endTimer === null && !video.seeking) {
        endTimer = setTimeout(() => {
          endTimer = null;
          if (canResume() && video.ended && !video.seeking) next();
        }, endDelay);
      }
    } else {
      clearEndTimer();
      if (video.paused && video.readyState >= 1) {
        // The play button remains available if the browser blocks autoplay.
        video.play().catch(() => {});
      }
    }
  }

  function setSource(url) {
    clearEndTimer();
    loadSource(url);
  }

  function play() {
    clearEndTimer();
    wantsPlayback = true;
    if (video.ended) video.currentTime = 0;
    refresh();
  }

  function pause() {
    wantsPlayback = false;
    refresh();
  }

  function seekToInput() {
    const full = duration();
    if (full > 0) {
      clearEndTimer();
      video.currentTime = seekTime(full);
    }
  }

  seek.addEventListener("pointerdown", event => {
    if (event.button !== 0 || !duration() || dragPointer !== null) return;
    dragPointer = event.pointerId;
    seek.setPointerCapture(dragPointer);
    refresh();
  });
  seek.addEventListener("input", () => {
    if (dragPointer === null || !video.seeking) seekToInput();
    paint();
  });
  function finishDrag(event) {
    if (event.pointerId !== dragPointer) return;
    if (event.type === "pointerup") seekToInput();
    dragPointer = null;
    refresh();
  }
  window.addEventListener("pointerup", finishDrag);
  window.addEventListener("pointercancel", finishDrag);

  video.addEventListener("play", () => {
    if (!animation) animation = requestAnimationFrame(animate);
  });
  video.addEventListener("pause", stopAnimation);
  video.addEventListener("ended", () => {
    stopAnimation();
    refresh();
  });
  video.addEventListener("emptied", paint);
  video.addEventListener("loadedmetadata", refresh);
  video.addEventListener("seeked", () => {
    if (dragPointer !== null && Math.abs(video.currentTime - seekTime(duration())) > .001) seekToInput();
    if (endDelay && video.ended) refresh();
    else paint();
  });

  new IntersectionObserver(([entry]) => {
    if (visible && !entry.isIntersecting) wantsPlayback = !reducedMotion.matches;
    visible = entry.isIntersecting;
    refresh();
  }).observe(viewport);
  document.addEventListener("visibilitychange", refresh);

  return {play, pause, refresh, setSource, toggle: () => video.paused ? play() : pause()};
}
