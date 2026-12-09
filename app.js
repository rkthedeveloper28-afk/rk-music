const audio = document.getElementById("audioEngine");
const permModal = document.getElementById("permModal");
const grantPermBtn = document.getElementById("grantPermBtn");
const skipPermBtn = document.getElementById("skipPermBtn");
const permReopenBtn = document.getElementById("permReopenBtn");
const clearSavedBtn = document.getElementById("clearSavedBtn");
const mediaInput = document.getElementById("mediaInput");
const searchInput = document.getElementById("searchInput");
const playlistEl = document.getElementById("playlist");
const statusText = document.getElementById("statusText");
const trackTitle = document.getElementById("trackTitle");
const trackSub = document.getElementById("trackSub");
const mediaTypeBadge = document.getElementById("mediaTypeBadge");
const btStatus = document.getElementById("btStatus");
const playBtn = document.getElementById("playBtn");
const prevBtn = document.getElementById("prevBtn");
const nextBtn = document.getElementById("nextBtn");
const shuffleBtn = document.getElementById("shuffleBtn");
const repeatBtn = document.getElementById("repeatBtn");
const seekBar = document.getElementById("seekBar");
const curTime = document.getElementById("curTime");
const durTime = document.getElementById("durTime");
const eqBtn = document.getElementById("eqBtn");
const eqPanel = document.getElementById("eqPanel");
const eqPreset = document.getElementById("eqPreset");
const eqSliders = document.querySelectorAll(".eq-band");
const tabs = document.querySelectorAll(".tab");
const playlistContainer = document.getElementById("playlistContainer");
const appsContainer = document.getElementById("appsContainer");
const loaderBar = document.getElementById("loaderBar");
const canvas = document.getElementById("visualizer");
const ctx = canvas.getContext("2d");

let library = [];
let currentMode = "music"; // "music" | "movie" | "mic" | "apps"
let currentIndex = -1;
let isShuffle = false;
let repeatMode = "all";

// Web Audio API Nodes
let audioCtx, analyser, filters = [], micStream = null, micSource = null;
const EQ_FREQS = [60, 230, 910, 3600, 14000];
const PRESETS = {
  flat: [0, 0, 0, 0, 0],
  bass: [8, 5, 0, -1, 0],
  vocal: [-2, 1, 6, 4, 1],
  treble: [0, 0, 1, 5, 8]
};

// ==========================================
// 1. INDEXEDDB OFFLINE PLAYLIST PERSISTENCE
// ==========================================
const DB_NAME = "RKMediaProDB";
const STORE_NAME = "savedMedia";

function openMediaDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE_NAME)) {
        req.result.createObjectStore(STORE_NAME, { keyPath: "id", autoIncrement: true });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveFilesToDB(fileObjects) {
  const db = await openMediaDB();
  const tx = db.transaction(STORE_NAME, "readwrite");
  const store = tx.objectStore(STORE_NAME);
  for (const item of fileObjects) {
    store.add({
      title: item.title,
      ext: item.ext,
      isMovie: item.isMovie,
      blob: item.blob
    });
  }
  return new Promise((resolve) => {
    tx.oncomplete = () => resolve();
  });
}

async function loadSavedLibrary() {
  try {
    const db = await openMediaDB();
    const tx = db.transaction(STORE_NAME, "readonly");
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => {
      const records = req.result || [];
      if (records.length) {
        library = records.map((rec) => ({
          title: rec.title,
          ext: rec.ext,
          isMovie: rec.isMovie,
          url: URL.createObjectURL(rec.blob)
        }));
        statusText.textContent = `${library.length} saved offline tracks`;
        renderList();
      }
    };
  } catch (e) {
    console.warn("IndexedDB load skipped:", e);
  }
}

clearSavedBtn.addEventListener("click", async () => {
  if (!confirm("Clear all saved songs and movies from offline app memory?")) return;
  audio.pause();
  library.forEach((item) => URL.revokeObjectURL(item.url));
  library = [];
  currentIndex = -1;
  const db = await openMediaDB();
  const tx = db.transaction(STORE_NAME, "readwrite");
  tx.objectStore(STORE_NAME).clear();
  trackTitle.textContent = "Library cleared";
  trackSub.textContent = "Tap + Add Songs / Movies to load media";
  statusText.textContent = "Offline Ready • 0 tracks";
  renderList();
});

// ==========================================
// 2. STARTUP PERMISSION HANDLER
// ==========================================
async function requestDevicePermissions() {
  statusText.textContent = "Requesting device permissions...";
  try {
    if ("Notification" in window && Notification.permission === "default") {
      await Notification.requestPermission();
    }
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      s.getTracks().forEach((t) => t.stop());
    }
    if (navigator.bluetooth && navigator.bluetooth.getAvailability) {
      const btAvail = await navigator.bluetooth.getAvailability();
      btStatus.textContent = btAvail ? "📡 Bluetooth Ready" : "📡 Nearby Ready";
    }
  } catch (err) {
    console.warn("Permission prompt finished:", err);
  }
  localStorage.setItem("rk_perms_prompted", "true");
  permModal.classList.add("hidden");
  statusText.textContent = "Permissions Configured • Offline Ready";
}

if (localStorage.getItem("rk_perms_prompted") === "true") {
  permModal.classList.add("hidden");
}

grantPermBtn.addEventListener("click", requestDevicePermissions);
skipPermBtn.addEventListener("click", () => permModal.classList.add("hidden"));
permReopenBtn.addEventListener("click", () => permModal.classList.remove("hidden"));

// ==========================================
// 3. WEB AUDIO GRAPH & 5-BAND EQUALIZER
// ==========================================
function initAudioGraph() {
  if (audioCtx) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  audioCtx = new AC();
  const source = audioCtx.createMediaElementSource(audio);
  analyser = audioCtx.createAnalyser();
  analyser.fftSize = 128;

  filters = EQ_FREQS.map((f, i) => {
    const bq = audioCtx.createBiquadFilter();
    bq.type = i === 0 ? "lowshelf" : i === 4 ? "highshelf" : "peaking";
    bq.frequency.value = f;
    bq.gain.value = 0;
    return bq;
  });

  source.connect(filters[0]);
  for (let i = 0; i < filters.length - 1; i++) {
    filters[i].connect(filters[i + 1]);
  }
  filters[4].connect(analyser);
  analyser.connect(audioCtx.destination);
  renderVisualizer();
}

function renderVisualizer() {
  requestAnimationFrame(renderVisualizer);
  if (!analyser) return;
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  if (canvas.width !== rect.width * dpr || canvas.height !== rect.height * dpr) {
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
  }
  const data = new Uint8Array(analyser.frequencyBinCount);
  analyser.getByteFrequencyData(data);
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const w = (canvas.width / data.length) * 1.4;
  let x = 0;
  for (let i = 0; i < data.length; i++) {
    const h = (data[i] / 255) * canvas.height * 0.9;
    ctx.fillStyle = currentMode === "movie" ? "#f43f5e" : "#38bdf8";
    ctx.fillRect(x, canvas.height - h, w - 2, h);
    x += w;
  }
}

// ==========================================
// 4. LOAD SONGS & MOVIES (AUDIO-ONLY MODE)
// ==========================================
mediaInput.addEventListener("change", async (e) => {
  const files = Array.from(e.target.files);
  if (!files.length) return;

  const newEntries = files.map((file) => {
    const isVideo = file.type.startsWith("video/") || /\.(mp4|mkv|webm|avi|mov)$/i.test(file.name);
    return {
      title: file.name.replace(/\.[^/.]+$/, ""),
      ext: file.name.split(".").pop(),
      isMovie: isVideo,
      blob: file,
      url: URL.createObjectURL(file)
    };
  });

  const startPlayIdx = library.length;
  library.push(...newEntries);
  await saveFilesToDB(newEntries);

  statusText.textContent = `${library.length} offline media files`;
  renderList();
  playIndex(startPlayIdx);
});

function renderList() {
  const q = searchInput.value.trim().toLowerCase();
  playlistEl.innerHTML = "";

  const filtered = library
    .map((item, idx) => ({ ...item, idx }))
    .filter((item) => {
      const matchesQuery = item.title.toLowerCase().includes(q);
      if (currentMode === "movie") return matchesQuery && item.isMovie;
      return matchesQuery;
    });

  if (!filtered.length) {
    playlistEl.innerHTML = `<li class="empty">No ${currentMode === "movie" ? "movies" : "media"} found. Tap <strong>+ Add Songs / Movies</strong>.</li>`;
    return;
  }

  filtered.forEach((item) => {
    const li = document.createElement("li");
    if (item.idx === currentIndex) li.classList.add("active");
    li.innerHTML = `
      <span class="track-label">${item.isMovie ? "🎬" : "🎵"} ${item.title}</span>
      <span class="pill ${item.isMovie ? "movie-pill" : ""}">${item.isMovie ? "MOVIE AUDIO" : item.ext}</span>
    `;
    li.addEventListener("click", () => playIndex(item.idx));
    playlistEl.appendChild(li);
  });
}

searchInput.addEventListener("input", renderList);

// ==========================================
// 5. AUDIO-ONLY PLAYBACK & LOCK-SCREEN CONTROLS
// ==========================================
function playIndex(idx) {
  if (idx < 0 || idx >= library.length) return;
  stopLiveMic();
  initAudioGraph();
  if (audioCtx.state === "suspended") audioCtx.resume();

  currentIndex = idx;
  const item = library[idx];
  audio.src = item.url;
  audio.play();

  trackTitle.textContent = item.title;
  trackSub.textContent = item.isMovie
    ? "Movie Audio-Only Mode • Video disabled to save battery"
    : "Local Offline Audio";

  mediaTypeBadge.textContent = item.isMovie ? "🎬 MOVIE AUDIO-ONLY" : "🎵 MUSIC AUDIO";
  mediaTypeBadge.classList.toggle("movie", item.isMovie);
  playBtn.textContent = "⏸";
  renderList();

  if ("mediaSession" in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: item.title,
      artist: item.isMovie ? "RK Movie Audio" : "RK Music"
    });
    navigator.mediaSession.setActionHandler("play", () => { audio.play(); playBtn.textContent = "⏸"; });
    navigator.mediaSession.setActionHandler("pause", () => { audio.pause(); playBtn.textContent = "▶"; });
    navigator.mediaSession.setActionHandler("nexttrack", () => playIndex((currentIndex + 1) % library.length));
    navigator.mediaSession.setActionHandler("previoustrack", () => playIndex((currentIndex - 1 + library.length) % library.length));
  }
}

// ==========================================
// 6. LIVE MICROPHONE VISUALIZER MODE
// ==========================================
async function startLiveMic() {
  audio.pause();
  playBtn.textContent = "▶";
  initAudioGraph();
  if (audioCtx.state === "suspended") audioCtx.resume();
  try {
    micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    micSource = audioCtx.createMediaStreamSource(micStream);
    micSource.connect(analyser);
    trackTitle.textContent = "Live Microphone Visualizer";
    trackSub.textContent = "Listening to ambient sound & voice";
    mediaTypeBadge.textContent = "🎙️ LIVE MIC";
  } catch {
    alert("Microphone permission is required for Live Mic mode.");
  }
}

function stopLiveMic() {
  if (micStream) {
    micStream.getTracks().forEach((t) => t.stop());
    micStream = null;
  }
}

// Mode Switcher Tabs
tabs.forEach((tab) => {
  tab.addEventListener("click", () => {
    tabs.forEach((t) => t.classList.remove("active"));
    tab.classList.add("active");
    currentMode = tab.dataset.mode;

    playlistContainer.classList.toggle("hidden", currentMode === "apps");
    appsContainer.classList.toggle("hidden", currentMode !== "apps");
    loaderBar.classList.toggle("hidden", currentMode === "apps" || currentMode === "mic");

    if (currentMode === "mic") {
      startLiveMic();
    } else {
      stopLiveMic();
      renderList();
    }
  });
});

// Transport & Seek Controls
playBtn.addEventListener("click", () => {
  if (!library.length) return;
  if (currentIndex === -1) {
    playIndex(0);
    return;
  }
  if (audio.paused) {
    audio.play();
    playBtn.textContent = "⏸";
  } else {
    audio.pause();
    playBtn.textContent = "▶";
  }
});

nextBtn.addEventListener("click", () => {
  if (!library.length) return;
  const next = isShuffle
    ? Math.floor(Math.random() * library.length)
    : (currentIndex + 1) % library.length;
  playIndex(next);
});

prevBtn.addEventListener("click", () => {
  if (!library.length) return;
  if (audio.currentTime > 3) {
    audio.currentTime = 0;
    return;
  }
  playIndex((currentIndex - 1 + library.length) % library.length);
});

shuffleBtn.addEventListener("click", () => {
  isShuffle = !isShuffle;
  shuffleBtn.classList.toggle("active", isShuffle);
});

repeatBtn.addEventListener("click", () => {
  repeatMode = repeatMode === "all" ? "one" : "all";
  repeatBtn.textContent = repeatMode === "one" ? "↻1" : "↻";
});

audio.addEventListener("ended", () => {
  if (repeatMode === "one") {
    audio.currentTime = 0;
    audio.play();
  } else {
    nextBtn.click();
  }
});

audio.addEventListener("timeupdate", () => {
  if (!audio.duration) return;
  seekBar.value = (audio.currentTime / audio.duration) * 100;
  const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  curTime.textContent = fmt(audio.currentTime);
  durTime.textContent = fmt(audio.duration);
});

seekBar.addEventListener("input", () => {
  if (audio.duration) audio.currentTime = (seekBar.value / 100) * audio.duration;
});

// Equalizer Controls
eqBtn.addEventListener("click", () => {
  eqPanel.classList.toggle("hidden");
  eqBtn.classList.toggle("active");
});

eqSliders.forEach((s) => {
  s.addEventListener("input", () => {
    initAudioGraph();
    filters[s.dataset.band].gain.value = Number(s.value);
  });
});

eqPreset.addEventListener("change", () => {
  initAudioGraph();
  (PRESETS[eqPreset.value] || PRESETS.flat).forEach((v, i) => {
    eqSliders[i].value = v;
    filters[i].gain.value = v;
  });
});

// Boot: Load saved offline library & register Service Worker
loadSavedLibrary();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}
