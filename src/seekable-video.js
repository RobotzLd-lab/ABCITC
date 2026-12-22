// The site host serves MP4 range requests as a full response. A blob URL
// lets the decoder seek within that response without downloading it again.
export function createVideoSource(video) {
  let url, request, objectUrl;
  let nearby = false;

  async function load() {
    if (!url || request || !nearby) return;
    const current = new AbortController();
    request = current;
    try {
      const response = await fetch(url, {signal: current.signal});
      if (!response.ok) throw new Error(String(response.status));
      const blob = await response.blob();
      if (current !== request) return;
      objectUrl = URL.createObjectURL(blob);
      video.src = objectUrl;
    } catch {
      if (current === request) video.src = url;
    }
  }

  new IntersectionObserver(([entry]) => {
    nearby = entry.isIntersecting;
    if (nearby) load();
  }, {rootMargin: '600px'}).observe(video);

  return function setSource(next) {
    request?.abort();
    request = null;
    url = next;
    video.removeAttribute('src');
    video.load();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = null;
    load();
  };
}
