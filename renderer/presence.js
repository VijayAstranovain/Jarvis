// "Watch for me": Jarvis looks at you, wakes when you sit down, dozes when you leave.
// Everything runs on this PC. Video frames never leave the computer and are never saved.
// It uses the face detector built into Windows/Chromium; if that's missing it follows movement instead.
(function (root) {
  // Pure helper (tested): where did the picture change between two small greyscale frames?
  function motionCentroid(prev, cur, w, h, threshold = 28) {
    let sx = 0, sy = 0, n = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (Math.abs(cur[i] - prev[i]) > threshold) { sx += x; sy += y; n++; }
    }
    if (!n) return { amount: 0, x: 0, y: 0 };
    // camera images are mirror-reversed from where you sit, so flip x
    return { amount: n / (w * h), x: -((sx / n) / (w - 1) * 2 - 1), y: (sy / n) / (h - 1) * 2 - 1 };
  }

  function create({ onSeen, onState }) {
    let stream = null, video = null, timer = null, detector = null, prev = null, mode = 'off';
    const W = 48, H = 36;
    const cv = typeof document !== 'undefined' ? document.createElement('canvas') : null;
    if (cv) { cv.width = W; cv.height = H; }
    const g = cv && cv.getContext('2d', { willReadFrequently: true });

    async function start() {
      if (stream) return;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 8, max: 10 } } });
      } catch (e) { onState && onState({ on: false, error: e.name === 'NotFoundError' ? 'No camera found' : 'The camera is blocked or busy' }); return; }
      video = document.createElement('video');
      video.muted = true; video.playsInline = true; video.srcObject = stream;
      await video.play().catch(() => {});
      try { if ('FaceDetector' in root) { detector = new root.FaceDetector({ fastMode: true, maxDetectedFaces: 1 }); mode = 'face'; } } catch { detector = null; }
      if (!detector) mode = 'motion';
      onState && onState({ on: true, mode });
      timer = setInterval(tick, 160);
    }

    function stop() {
      clearInterval(timer); timer = null;
      if (stream) stream.getTracks().forEach(t => t.stop());
      stream = null; video = null; prev = null;
      onState && onState({ on: false });
    }

    let busy = false;
    async function tick() {
      if (busy || !video || video.readyState < 2) return;
      busy = true;
      try {
        if (detector) {
          const faces = await detector.detect(video);
          if (faces.length) {
            const b = faces[0].boundingBox, vw = video.videoWidth || 320, vh = video.videoHeight || 240;
            const cx = (b.x + b.width / 2) / vw, cy = (b.y + b.height / 2) / vh;
            onSeen({ face: true, x: -(cx * 2 - 1), y: cy * 2 - 1, size: b.width / vw });
          } else onSeen({ face: false });
        } else {
          g.drawImage(video, 0, 0, W, H);
          const px = g.getImageData(0, 0, W, H).data, cur = new Uint8Array(W * H);
          for (let i = 0; i < W * H; i++) cur[i] = (px[i * 4] * 3 + px[i * 4 + 1] * 6 + px[i * 4 + 2]) / 10;
          if (prev) {
            const m = motionCentroid(prev, cur, W, H);
            if (m.amount > 0.01 && m.amount < 0.6) onSeen({ face: false, motion: true, x: m.x, y: m.y });
            else onSeen({ face: false, motion: false });
          }
          prev = cur;
        }
      } catch (e) {
        // the built-in detector can fail on some PCs: switch to following movement
        if (detector) { detector = null; mode = 'motion'; onState && onState({ on: true, mode }); }
      } finally { busy = false; }
    }

    // One frame as RGBA (for knowing who is there, #7): only while the camera is already on, never saved.
    function grab() {
      if (!video || video.readyState < 2 || typeof document === 'undefined') return null;
      const w = video.videoWidth || 640, h = video.videoHeight || 480, c = document.createElement('canvas');
      c.width = w; c.height = h;
      const x = c.getContext('2d'); x.drawImage(video, 0, 0, w, h);
      return { rgba: x.getImageData(0, 0, w, h).data, w, h };
    }
    return { start, stop, grab, get on() { return Boolean(stream); }, get mode() { return mode; } };
  }

  const api = { create, motionCentroid };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.JarvisPresence = api;
})(typeof window !== 'undefined' ? window : this);
