const audio = document.getElementById("audioEngine");
const permModal = document.getElementById("permModal");
const grantPermBtn = document.getElementById("grantPermBtn");
const skipPermBtn = document.getElementById("skipPermBtn");
const checkUpdateBtn = document.getElementById("checkUpdateBtn");
// Settings Modal Elements
const settingsModal = document.getElementById("settingsModal");
const openSettingsBtn = document.getElementById("openSettingsBtn");
const closeSettingsBtn = document.getElementById("closeSettingsBtn");
const settingsPermBtn = document.getElementById("settingsPermBtn");
const settingsMicScanBtn = document.getElementById("settingsMicScanBtn");
const clearSavedBtn = document.getElementById("clearSavedBtn");
const speedSelect = document.getElementById("speedSelect");
const installAppBtn = document.getElementById("installAppBtn");

const listsHeaderBtn = document.getElementById("listsHeaderBtn");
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
const filterPills = document.querySelectorAll(".filter-pill[data-filter]");

// Sound Bar Elements
const muteBtn = document.getElementById("muteBtn");
const volumeBar = document.getElementById("volumeBar");
const volumeLabel = document.getElementById("volumeLabel");

// Containers
const playlistContainer = document.getElementById("playlistContainer");
const recordContainer = document.getElementById("recordContainer");
const onlineContainer = document.getElementById("onlineContainer");
const appsContainer = document.getElementById("appsContainer");
const loaderBar = document.getElementById("loaderBar");
const filterRow = document.getElementById("filterRow");

// Recorder Elements
const micDeviceSelect = document.getElementById("micDeviceSelect");
const refreshMicBtn = document.getElementById("refreshMicBtn");
const recNameInput = document.getElementById("recNameInput");
const recTimer = document.getElementById("recTimer");
const startRecBtn = document.getElementById("startRecBtn");
const stopRecBtn = document.getElementById("stopRecBtn");

// Online Downloader Elements
const netBanner = document.getElementById("netBanner");
const directUrlInput = document.getElementById("directUrlInput");
const downloadUrlBtn = document.getElementById("downloadUrlBtn");
const onlineSearchInput = document.getElementById("onlineSearchInput");
const onlineSearchBtn = document.getElementById("onlineSearchBtn");
const onlineResults = document.getElementById("onlineResults");

// Visualizer
const canvas = document.getElementById("visualizer");
const ctx = canvas.getContext("2d");

let library = [];
let currentMode = "lists";
let listFilter = "all";
let currentIndex = -1;
let isShuffle = false;
let repeatMode = "all";
let deferredInstallPrompt = null;
let lastVolumeBeforeMute = 100;

// Web Audio & Recorder State
let audioCtx, analyser, gainNode, filters = [];
let mediaRecorder = null, recordedChunks = [], recStream = null, recInterval = null, recSeconds = 0;

const EQ_FREQS = [60, 230, 910, 3600, 14000];
const PRESETS = {
  flat: [0, 0, 0, 0, 0],
  bass: [8, 5, 0, -1, 0],
  vocal: [-2, 1, 6, 4, 1],
  treble: [0, 0, 1, 5, 8]
};

// ==========================================
// 0. NATIVE APP INSTALL PROMPT (WebAPK)
// ==========================================
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  installAppBtn.classList.remove("hidden");
});

installAppBtn.addEventListener("click", async () => {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  const { outcome } = await deferredInstallPrompt.userChoice;
  if (outcome === "accepted") {
    installAppBtn.classList.add("hidden");
    settingsModal.classList.add("hidden");
  }
  deferredInstallPrompt = null;
});

// ==========================================
// 1. SETTINGS MODAL & EXTRA OPTIONS
// ==========================================
openSettingsBtn.addEventListener("click", () => settingsModal.classList.remove("hidden"));
closeSettingsBtn.addEventListener("click", () => settingsModal.classList.add("hidden"));

settingsPermBtn.addEventListener("click", () => {
  settingsModal.classList.add("hidden");
  permModal.classList.remove("hidden");
});

settingsMicScanBtn.addEventListener("click", async () => {
  await requestDevicePermissions();
  await populateMicrophones();
  settingsModal.classList.add("hidden");
  statusText.textContent = "External microphones rescanned";
});

speedSelect.addEventListener("change", () => {
  audio.playbackRate = Number(speedSelect.value);
  statusText.textContent = `Speed set to ${speedSelect.value}x`;
});
checkUpdateBtn.addEventListener("click", async () => {
  if (!navigator.onLine) {
    alert("Connect to the internet first to check for updates from GitHub.");
    return;
  }

  checkUpdateBtn.disabled = true;
  checkUpdateBtn.textContent = "⏳ Downloading latest update...";
  statusText.textContent = "Checking GitHub for updates...";

  try {
    // 1. Delete all old Service Worker caches (leaves IndexedDB songs/recordings safe)
    if ("caches" in window) {
      const cacheNames = await caches.keys();
      await Promise.all(cacheNames.map((name) => caches.delete(name)));
    }

    // 2. Unregister existing Service Workers so the newest sw.js installs fresh
    if ("serviceWorker" in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map((reg) => reg.unregister()));
    }

    // 3. Hard reload bypassing HTTP cache
    const cleanUrl = window.location.origin + window.location.pathname + "?v=" + Date.now();
    window.location.replace(cleanUrl);
  } catch (err) {
    checkUpdateBtn.disabled = false;
    checkUpdateBtn.textContent = "🔄 Check for Updates (GitHub Sync)";
    statusText.textContent = "Update check failed";
    alert("Could not complete update. Check your internet connection and try again.");
  }
});
// ==========================================
// 2. SOUND BAR (0% - 200% GAIN & MUTE)
// ==========================================
function applyVolume(pct) {
  const val = Math.max(0, Math.min(200, Number(pct)));
  volumeBar.value = val;
  volumeLabel.textContent = `${val}%`;

  const isBoosted = val > 100;
  volumeBar.classList.toggle("boosted", isBoosted);
  volumeLabel.classList.toggle("boosted", isBoosted);

  if (val === 0) {
    muteBtn.textContent = "🔇";
  } else if (val <= 50) {
    muteBtn.textContent = "🔉";
  } else {
    muteBtn.textContent = "🔊";
  }

  if (gainNode) {
    gainNode.gain.value = val / 100;
    audio.volume = 1;
  } else {
    audio.volume = Math.min(1, val / 100);
  }
}

volumeBar.addEventListener("input", () => {
  initAudioGraph();
  if (Number(volumeBar.value) > 0) {
    lastVolumeBeforeMute = Number(volumeBar.value);
  }
  applyVolume(volumeBar.value);
});

muteBtn.addEventListener("click", () => {
  initAudioGraph();
  if (Number(volumeBar.value) > 0) {
    lastVolumeBeforeMute = Number(volumeBar.value);
    applyVolume(0);
  } else {
    applyVolume(lastVolumeBeforeMute || 100);
  }
});

// ==========================================
// 3. INDEXEDDB OFFLINE PLAYLIST STORAGE
// ==========================================
const DB_NAME = "RKMusicOfflineDB";
const STORE_NAME = "tracks";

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

async function addTrackToDB(entry) {
  const db = await openMediaDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const req = tx.objectStore(STORE_NAME).add({
      title: entry.title,
      ext: entry.ext,
      fileExt: entry.fileExt,
      kind: entry.kind,
      blob: entry.blob
    });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function deleteTrackFromDB(id) {
  const db = await openMediaDB();
  const tx = db.transaction(STORE_NAME, "readwrite");
  tx.objectStore(STORE_NAME).delete(id);
}

async function loadSavedLibrary() {
  try {
    const db = await openMediaDB();
    const tx = db.transaction(STORE_NAME, "readonly");
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => {
      const records = req.result || [];
      library = records.map((rec) => {
        const kind = rec.kind || (rec.isMovie ? "movie" : "song");
        const fallbackExt = kind === "rec" ? "webm" : (rec.ext || "mp3").toLowerCase();
        return {
          id: rec.id,
          title: rec.title,
          ext: rec.ext,
          fileExt: rec.fileExt || fallbackExt,
          kind,
          blob: rec.blob,
          url: URL.createObjectURL(rec.blob)
        };
      });
      statusText.textContent = `${library.length} saved in RK Music`;
      renderList();
    };
  } catch (e) {
    console.warn("DB load skipped:", e);
  }
}

clearSavedBtn.addEventListener("click", async () => {
  if (!confirm("Clear all saved songs, movie audio, and recordings from RK Music?")) return;
  audio.pause();
  library.forEach((item) => URL.revokeObjectURL(item.url));
  library = [];
  currentIndex = -1;
  const db = await openMediaDB();
  const tx = db.transaction(STORE_NAME, "readwrite");
  tx.objectStore(STORE_NAME).clear();
  trackTitle.textContent = "List cleared";
  trackSub.textContent = "Add files, record audio, or save songs online";
  statusText.textContent = "0 saved in RK Music";
  settingsModal.classList.add("hidden");
  renderList();
});

// ==========================================
// 4. EXPORT / DOWNLOAD TO DEVICE FOLDER
// ==========================================
function exportTrackToDevice(item) {
  const safeName = item.title.replace(/[\\/:*?"<>|]/g, "_").trim() || "RK_Music_Track";
  const ext = (item.fileExt || (item.kind === "rec" ? "webm" : "mp3")).replace(/^\./, "");
  const downloadUrl = item.blob ? URL.createObjectURL(item.blob) : item.url;

  const a = document.createElement("a");
  a.href = downloadUrl;
  a.download = `${safeName}.${ext}`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);

  if (item.blob) {
    setTimeout(() => URL.revokeObjectURL(downloadUrl), 2000);
  }
  statusText.textContent = `Exported "${safeName}.${ext}" to Downloads`;
}

// ==========================================
// 5. STARTUP PERMISSIONS & EXTERNAL MIC SCAN
// ==========================================
async function populateMicrophones() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const mics = devices.filter((d) => d.kind === "audioinput");
    micDeviceSelect.innerHTML = `<option value="">Default / Auto Microphone</option>`;
    mics.forEach((mic, i) => {
      const opt = document.createElement("option");
      opt.value = mic.deviceId;
      opt.textContent = mic.label || `External / Internal Mic ${i + 1}`;
      micDeviceSelect.appendChild(opt);
    });
  } catch (e) {
    console.warn("Mic list unavailable:", e);
  }
}

async function requestDevicePermissions() {
  statusText.textContent = "Requesting device permissions...";
  try {
    if ("Notification" in window && Notification.permission === "default") {
      await Notification.requestPermission();
    }
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      s.getTracks().forEach((t) => t.stop());
      await populateMicrophones();
    }
    if (navigator.bluetooth && navigator.bluetooth.getAvailability) {
      const btAvail = await navigator.bluetooth.getAvailability();
      btStatus.textContent = btAvail ? "📡 Bluetooth Ready" : "📡 Offline Ready";
    }
  } catch (err) {
    console.warn("Permission notice:", err);
  }
  localStorage.setItem("rk_music_perms", "true");
  permModal.classList.add("hidden");
  statusText.textContent = "Permissions Ready • RK Music";
}

if (localStorage.getItem("rk_music_perms") === "true") {
  permModal.classList.add("hidden");
  populateMicrophones();
}

grantPermBtn.addEventListener("click", requestDevicePermissions);
skipPermBtn.addEventListener("click", () => permModal.classList.add("hidden"));
refreshMicBtn.addEventListener("click", async () => {
  await requestDevicePermissions();
  await populateMicrophones();
});

// ==========================================
// 6. WEB AUDIO GRAPH, GAIN BOOST & EQUALIZER
// ==========================================
function initAudioGraph() {
  if (audioCtx) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  audioCtx = new AC();
  const source = audioCtx.createMediaElementSource(audio);
  analyser = audioCtx.createAnalyser();
  analyser.fftSize = 128;

  gainNode = audioCtx.createGain();
  gainNode.gain.value = Number(volumeBar.value) / 100;

  filters = EQ_FREQS.map((f, i) => {
    const bq = audioCtx.createBiquadFilter();
    bq.type = i === 0 ? "lowshelf" : i === 4 ? "highshelf" : "peaking";
    bq.frequency.value = f;
    bq.gain.value = 0;
    return bq;
  });

  source.connect(filters[0]);
  for (let i = 0; i < filters.length - 1; i++) filters[i].connect(filters[i + 1]);
  filters[4].connect(gainNode);
  gainNode.connect(analyser);
  analyser.connect(audioCtx.destination);

  applyVolume(volumeBar.value);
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
    const item = library[currentIndex];
    ctx.fillStyle = mediaRecorder && mediaRecorder.state === "recording"
      ? "#10b981"
      : item && item.kind === "movie"
      ? "#f43f5e"
      : "#38bdf8";
    ctx.fillRect(x, canvas.height - h, w - 2, h);
    x += w;
  }
}

// ==========================================
// 7. LOAD LOCAL SONGS & MOVIES (AUDIO-ONLY)
// ==========================================
mediaInput.addEventListener("change", async (e) => {
  const files = Array.from(e.target.files);
  if (!files.length) return;

  const startIdx = library.length;
  for (const file of files) {
    const isVideo = file.type.startsWith("video/") || /\.(mp4|mkv|webm|avi|mov)$/i.test(file.name);
    const kind = isVideo ? "movie" : "song";
    const title = file.name.replace(/\.[^/.]+$/, "");
    const rawExt = file.name.split(".").pop() || "mp3";
    const id = await addTrackToDB({ title, ext: rawExt.toUpperCase(), fileExt: rawExt.toLowerCase(), kind, blob: file });
    library.push({
      id,
      title,
      ext: rawExt.toUpperCase(),
      fileExt: rawExt.toLowerCase(),
      kind,
      blob: file,
      url: URL.createObjectURL(file)
    });
  }

  statusText.textContent = `${library.length} saved in RK Music`;
  renderList();
  playIndex(startIdx);
});

// ==========================================
// 8. RECORD AUDIO (BUILT-IN & EXTERNAL MIC)
// ==========================================
startRecBtn.addEventListener("click", async () => {
  try {
    audio.pause();
    initAudioGraph();
    if (audioCtx.state === "suspended") await audioCtx.resume();

    const selectedMicId = micDeviceSelect.value;
    const constraints = {
      audio: selectedMicId
        ? { deviceId: { exact: selectedMicId }, echoCancellation: false, noiseSuppression: false }
        : { echoCancellation: false, noiseSuppression: false }
    };

    recStream = await navigator.mediaDevices.getUserMedia(constraints);
    const micSource = audioCtx.createMediaStreamSource(recStream);
    micSource.connect(analyser);

    recordedChunks = [];
    mediaRecorder = new MediaRecorder(recStream);
    mediaRecorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) recordedChunks.push(ev.data);
    };

    mediaRecorder.onstop = async () => {
      const mime = mediaRecorder.mimeType || "audio/webm";
      const fileExt = mime.includes("mp4") || mime.includes("m4a") ? "m4a" : mime.includes("ogg") ? "ogg" : "webm";
      const blob = new Blob(recordedChunks, { type: mime });
      const customName = recNameInput.value.trim();
      const stamp = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      const title = customName || `RK Recording (${stamp})`;

      const id = await addTrackToDB({ title, ext: "REC", fileExt, kind: "rec", blob });
      const newIdx = library.length;
      library.push({
        id,
        title,
        ext: "REC",
        fileExt,
        kind: "rec",
        blob,
        url: URL.createObjectURL(blob)
      });

      recNameInput.value = "";
      statusText.textContent = `Saved "${title}" to Lists`;
      switchMode("lists");
      playIndex(newIdx);
    };

    mediaRecorder.start();
    startRecBtn.disabled = true;
    stopRecBtn.disabled = false;
    recTimer.classList.add("recording");
    mediaTypeBadge.textContent = "🎙️ RECORDING MIC...";
    mediaTypeBadge.className = "type-badge rec";
    trackTitle.textContent = "Recording from Microphone...";
    trackSub.textContent = "Tap 'Save to List' when finished";

    recSeconds = 0;
    recTimer.textContent = "00:00";
    recInterval = setInterval(() => {
      recSeconds++;
      const m = String(Math.floor(recSeconds / 60)).padStart(2, "0");
      const s = String(recSeconds % 60).padStart(2, "0");
      recTimer.textContent = `${m}:${s}`;
    }, 1000);
  } catch (err) {
    alert("Could not access microphone. Check mic connection and permission.");
  }
});

stopRecBtn.addEventListener("click", () => {
  if (mediaRecorder && mediaRecorder.state !== "inactive") {
    mediaRecorder.stop();
  }
  if (recStream) {
    recStream.getTracks().forEach((t) => t.stop());
    recStream = null;
  }
  clearInterval(recInterval);
  startRecBtn.disabled = false;
  stopRecBtn.disabled = true;
  recTimer.classList.remove("recording");
});

// ==========================================
// 9. ONLINE SONG SEARCH & DIRECT LINK DOWNLOADER
// ==========================================
function updateNetworkStatus() {
  if (navigator.onLine) {
    netBanner.textContent = "🟢 Internet Connected — Search Songs or Paste Direct Audio URL";
    netBanner.classList.remove("offline");
    btStatus.textContent = "🌐 Online";
  } else {
    netBanner.textContent = "🔴 Offline Mode — Connect to internet to search or download songs";
    netBanner.classList.add("offline");
    btStatus.textContent = "📡 Offline";
  }
}
window.addEventListener("online", updateNetworkStatus);
window.addEventListener("offline", updateNetworkStatus);
updateNetworkStatus();

async function saveRemoteAudioToList(url, customTitle) {
  if (!navigator.onLine) {
    alert("Internet connection required to download songs.");
    return;
  }
  try {
    statusText.textContent = "Downloading audio to list...";
    const res = await fetch(url);
    if (!res.ok) throw new Error("Download failed");
    const blob = await res.blob();
    const urlPath = decodeURIComponent(url.split("/").pop().split("?")[0]);
    const detectedExt = (urlPath.includes(".") ? urlPath.split(".").pop() : "m4a").toLowerCase();
    const title = customTitle || urlPath.replace(/\.[^/.]+$/, "") || "Downloaded Song";

    const id = await addTrackToDB({ title, ext: detectedExt.toUpperCase(), fileExt: detectedExt, kind: "song", blob });
    const newIdx = library.length;
    library.push({
      id,
      title,
      ext: detectedExt.toUpperCase(),
      fileExt: detectedExt,
      kind: "song",
      blob,
      url: URL.createObjectURL(blob)
    });
    statusText.textContent = `Saved "${title}" to Lists`;
    switchMode("lists");
    playIndex(newIdx);
  } catch (err) {
    statusText.textContent = "Download blocked by website CORS";
    alert("Could not fetch directly due to website security (CORS) or invalid link. Paste a direct .mp3/.m4a file link or use Search.");
  }
}

downloadUrlBtn.addEventListener("click", () => {
  const url = directUrlInput.value.trim();
  if (!url) return;
  saveRemoteAudioToList(url, "");
  directUrlInput.value = "";
});

onlineSearchBtn.addEventListener("click", async () => {
  const term = onlineSearchInput.value.trim();
  if (!term) return;
  if (!navigator.onLine) {
    alert("Connect to the internet first to search songs.");
    return;
  }
  onlineResults.innerHTML = `<li class="empty">Searching "${term}"...</li>`;
  try {
    const res = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=music&limit=15`);
    const data = await res.json();
    if (!data.results || !data.results.length) {
      onlineResults.innerHTML = `<li class="empty">No results found for "${term}".</li>`;
      return;
    }
    onlineResults.innerHTML = "";
    data.results.forEach((song) => {
      if (!song.previewUrl) return;
      const fullTitle = `${song.trackName} - ${song.artistName}`;
      const li = document.createElement("li");
      li.innerHTML = `
        <span class="track-label">🎵 ${fullTitle}</span>
        <button class="btn-primary">⬇ Save</button>
      `;
      li.querySelector("button").addEventListener("click", () => {
        saveRemoteAudioToList(song.previewUrl, fullTitle);
      });
      onlineResults.appendChild(li);
    });
  } catch {
    onlineResults.innerHTML = `<li class="empty">Search failed. Check your internet connection.</li>`;
  }
});

// ==========================================
// 10. PLAYLIST RENDERING & PLAYBACK
// ==========================================
function renderList() {
  const q = searchInput.value.trim().toLowerCase();
  playlistEl.innerHTML = "";

  const filtered = library
    .map((item, idx) => ({ ...item, idx }))
    .filter((item) => {
      const matchesQuery = item.title.toLowerCase().includes(q);
      if (currentMode === "movie") return matchesQuery && item.kind === "movie";
      if (listFilter !== "all") return matchesQuery && item.kind === listFilter;
      return matchesQuery;
    });

  if (!filtered.length) {
    playlistEl.innerHTML = `<li class="empty">No tracks in this list yet. Tap <strong>+ Add Files</strong>, <strong>🎙️ Record</strong>, or <strong>🌐 Online</strong>.</li>`;
    return;
  }

  filtered.forEach((item) => {
    const li = document.createElement("li");
    if (item.idx === currentIndex) li.classList.add("active");

    const icon = item.kind === "movie" ? "🎬" : item.kind === "rec" ? "🎙️" : "🎵";
    const pillClass = item.kind === "movie" ? "movie-pill" : item.kind === "rec" ? "rec-pill" : "";
    const badgeLabel = item.kind === "movie" ? "MOVIE AUDIO" : item.kind === "rec" ? "RECORDING" : item.ext;

    li.innerHTML = `
      <span class="track-label">${icon} ${item.title}</span>
      <div class="item-right">
        <span class="pill ${pillClass}">${badgeLabel}</span>
        <button class="export-btn" title="Export to Downloads">⬇</button>
        <button class="del-btn" title="Remove">✕</button>
      </div>
    `;

    li.querySelector(".track-label").addEventListener("click", () => playIndex(item.idx));
    li.querySelector(".export-btn").addEventListener("click", (ev) => {
      ev.stopPropagation();
      exportTrackToDevice(item);
    });
    li.querySelector(".del-btn").addEventListener("click", async (ev) => {
      ev.stopPropagation();
      await deleteTrackFromDB(item.id);
      URL.revokeObjectURL(item.url);
      library.splice(item.idx, 1);
      if (currentIndex === item.idx) {
        audio.pause();
        currentIndex = -1;
      } else if (currentIndex > item.idx) {
        currentIndex--;
      }
      statusText.textContent = `${library.length} saved in RK Music`;
      renderList();
    });

    playlistEl.appendChild(li);
  });
}

searchInput.addEventListener("input", renderList);

filterPills.forEach((pill) => {
  pill.addEventListener("click", () => {
    filterPills.forEach((p) => p.classList.remove("active"));
    pill.classList.add("active");
    listFilter = pill.dataset.filter;
    renderList();
  });
});

function playIndex(idx) {
  if (idx < 0 || idx >= library.length) return;
  initAudioGraph();
  if (audioCtx.state === "suspended") audioCtx.resume();

  currentIndex = idx;
  const item = library[idx];
  audio.src = item.url;
  audio.playbackRate = Number(speedSelect.value);
  audio.play();

  trackTitle.textContent = item.title;
  if (item.kind === "movie") {
    trackSub.textContent = "Movie Audio-Only Mode • Video disabled to save battery";
    mediaTypeBadge.textContent = "🎬 MOVIE AUDIO-ONLY";
    mediaTypeBadge.className = "type-badge movie";
  } else if (item.kind === "rec") {
    trackSub.textContent = "Saved Microphone Recording";
    mediaTypeBadge.textContent = "🎙️ SAVED RECORDING";
    mediaTypeBadge.className = "type-badge rec";
  } else {
    trackSub.textContent = "RK Music Offline Audio";
    mediaTypeBadge.textContent = "🎵 RK MUSIC AUDIO";
    mediaTypeBadge.className = "type-badge";
  }

  playBtn.textContent = "⏸";
  renderList();

  if ("mediaSession" in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: item.title,
      artist: "RK Music",
      artwork: [{ src: "logo.jpg", sizes: "512x512", type: "image/jpeg" }]
    });
    navigator.mediaSession.setActionHandler("play", () => { audio.play(); playBtn.textContent = "⏸"; });
    navigator.mediaSession.setActionHandler("pause", () => { audio.pause(); playBtn.textContent = "▶"; });
    navigator.mediaSession.setActionHandler("nexttrack", () => playIndex((currentIndex + 1) % library.length));
    navigator.mediaSession.setActionHandler("previoustrack", () => playIndex((currentIndex - 1 + library.length) % library.length));
  }
}

// Mode Switching
function switchMode(mode) {
  currentMode = mode;
  tabs.forEach((t) => t.classList.toggle("active", t.dataset.mode === mode));
  listsHeaderBtn.classList.toggle("active", mode === "lists");

  const isListView = mode === "lists" || mode === "movie";
  playlistContainer.classList.toggle("hidden", !isListView);
  loaderBar.classList.toggle("hidden", !isListView);
  filterRow.classList.toggle("hidden", mode !== "lists");
  recordContainer.classList.toggle("hidden", mode !== "record");
  onlineContainer.classList.toggle("hidden", mode !== "online");
  appsContainer.classList.toggle("hidden", mode !== "apps");

  if (mode === "record") populateMicrophones();
  if (mode === "online") updateNetworkStatus();
  if (isListView) renderList();
}

tabs.forEach((tab) => tab.addEventListener("click", () => switchMode(tab.dataset.mode)));
listsHeaderBtn.addEventListener("click", () => switchMode("lists"));

// Transport & Seek
playBtn.addEventListener("click", () => {
  if (!library.length) return;
  if (currentIndex === -1) { playIndex(0); return; }
  if (audio.paused) { audio.play(); playBtn.textContent = "⏸"; }
  else { audio.pause(); playBtn.textContent = "▶"; }
});

nextBtn.addEventListener("click", () => {
  if (!library.length) return;
  const next = isShuffle ? Math.floor(Math.random() * library.length) : (currentIndex + 1) % library.length;
  playIndex(next);
});

prevBtn.addEventListener("click", () => {
  if (!library.length) return;
  if (audio.currentTime > 3) { audio.currentTime = 0; return; }
  playIndex((currentIndex - 1 + library.length) % library.length);
});

shuffleBtn.addEventListener("click", () => { isShuffle = !isShuffle; shuffleBtn.classList.toggle("active", isShuffle); });
repeatBtn.addEventListener("click", () => { repeatMode = repeatMode === "all" ? "one" : "all"; repeatBtn.textContent = repeatMode === "one" ? "↻1" : "↻"; });
audio.addEventListener("ended", () => repeatMode === "one" ? audio.play() : nextBtn.click());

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
eqBtn.addEventListener("click", () => { eqPanel.classList.toggle("hidden"); eqBtn.classList.toggle("active"); });
eqSliders.forEach((s) => s.addEventListener("input", () => { initAudioGraph(); filters[s.dataset.band].gain.value = Number(s.value); }));
eqPreset.addEventListener("change", () => {
  initAudioGraph();
  (PRESETS[eqPreset.value] || PRESETS.flat).forEach((v, i) => { eqSliders[i].value = v; filters[i].gain.value = v; });
});

// Boot
loadSavedLibrary();
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}
