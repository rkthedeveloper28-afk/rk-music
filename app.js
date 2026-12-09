const audio = document.getElementById("audioPlayer");
const folderInput = document.getElementById("folderInput");
const filesInput = document.getElementById("filesInput");
const searchInput = document.getElementById("searchInput");
const playlistEl = document.getElementById("playlist");
const trackCountEl = document.getElementById("trackCount");
const currentTitleEl = document.getElementById("currentTitle");
const currentArtistEl = document.getElementById("currentArtist");
const playPauseBtn = document.getElementById("playPauseBtn");
const prevBtn = document.getElementById("prevBtn");
const nextBtn = document.getElementById("nextBtn");
const shuffleBtn = document.getElementById("shuffleBtn");
const repeatBtn = document.getElementById("repeatBtn");
const seekBar = document.getElementById("seekBar");
const currentTimeEl = document.getElementById("currentTime");
const totalTimeEl = document.getElementById("totalTime");
const eqToggleBtn = document.getElementById("eqToggleBtn");
const eqPanel = document.getElementById("eqPanel");
const eqPreset = document.getElementById("eqPreset");
const eqSliders = document.querySelectorAll(".eq-band");
const canvas = document.getElementById("visualizer");
const ctx = canvas.getContext("2d");

let tracks = [];
let filteredIndices = [];
let currentIndex = -1;
let isShuffle = false;
let repeatMode = "all"; // "all" | "one" | "off"

// Web Audio API nodes
let audioCtx = null;
let analyser = null;
let filters = [];
const EQ_FREQS = [60, 230, 910, 3600, 14000];
const EQ_PRESETS = {
  flat: [0, 0, 0, 0, 0],
  bass: [8, 5, 0, -1, 0],
  vocal: [-2, 1, 5, 4, 1],
  treble: [0, 0, 1, 5, 8]
};

// Initialize Web Audio Graph (Visualizer + 5-Band Equalizer)
function initAudioGraph() {
  if (audioCtx) return;
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  audioCtx = new AudioContextClass();

  const source = audioCtx.createMediaElementSource(audio);
  analyser = audioCtx.createAnalyser();
  analyser.fftSize = 128;

  filters = EQ_FREQS.map((freq, idx) => {
    const filter = audioCtx.createBiquadFilter();
    filter.type = idx === 0 ? "lowshelf" : idx === EQ_FREQS.length - 1 ? "highshelf" : "peaking";
    filter.frequency.value = freq;
    filter.Q.value = 1.0;
    filter.gain.value = 0;
    return filter;
  });

  // Chain: source -> filter[0] -> ... -> filter[4] -> analyser -> destination
  source.connect(filters[0]);
  for (let i = 0; i < filters.length - 1; i++) {
    filters[i].connect(filters[i + 1]);
  }
  filters[filters.length - 1].connect(analyser);
  analyser.connect(audioCtx.destination);

  drawVisualizer();
}

// Visualizer Loop
function drawVisualizer() {
  requestAnimationFrame(drawVisualizer);
  if (!analyser) return;

  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  if (canvas.width !== rect.width * dpr || canvas.height !== rect.height * dpr) {
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
  }

  const bufferLength = analyser.frequencyBinCount;
  const dataArray = new Uint8Array(bufferLength);
  analyser.getByteFrequencyData(dataArray);

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const barWidth = (canvas.width / bufferLength) * 1.4;
  let x = 0;

  for (let i = 0; i < bufferLength; i++) {
    const barHeight = (dataArray[i] / 255) * canvas.height * 0.9;
    const gradient = ctx.createLinearGradient(0, canvas.height, 0, canvas.height - barHeight);
    gradient.addColorStop(0, "#38bdf8");
    gradient.addColorStop(1, "#818cf8");

    ctx.fillStyle = gradient;
    ctx.fillRect(x, canvas.height - barHeight, barWidth - 2, barHeight);
    x += barWidth;
  }
}

// Load Files from Folder or File Picker
function handleFileSelection(fileList) {
  const audioFiles = Array.from(fileList)
    .filter((file) => file.type.startsWith("audio/") || /\.(mp3|m4a|wav|ogg|flac|aac)$/i.test(file.name))
    .sort((a, b) => a.name.localeCompare(b.name));

  if (!audioFiles.length) {
    alert("No supported audio files found in that selection.");
    return;
  }

  // Revoke old object URLs to free RAM
  tracks.forEach((t) => URL.revokeObjectURL(t.url));

  tracks = audioFiles.map((file) => {
    const cleanName = file.name.replace(/\.[^/.]+$/, "");
    const ext = file.name.split(".").pop();
    return {
      name: cleanName,
      ext,
      folder: file.webkitRelativePath ? file.webkitRelativePath.split("/")[0] : "Local Device",
      url: URL.createObjectURL(file)
    };
  });

  searchInput.value = "";
  filteredIndices = tracks.map((_, i) => i);
  trackCountEl.textContent = `${tracks.length} song${tracks.length > 1 ? "s" : ""} ready`;
  renderPlaylist();
  playTrack(0);
}

folderInput.addEventListener("change", (e) => handleFileSelection(e.target.files));
filesInput.addEventListener("change", (e) => handleFileSelection(e.target.files));

// Render Playlist
function renderPlaylist() {
  playlistEl.innerHTML = "";
  if (!filteredIndices.length) {
    playlistEl.innerHTML = `<li class="empty-state">No matching songs found.</li>`;
    return;
  }

  filteredIndices.forEach((trackIdx) => {
    const track = tracks[trackIdx];
    const li = document.createElement("li");
    if (trackIdx === currentIndex) li.classList.add("active");
    li.innerHTML = `
      <span class="song-name">${track.name}</span>
      <span class="song-ext">${track.ext}</span>
    `;
    li.addEventListener("click", () => playTrack(trackIdx));
    playlistEl.appendChild(li);
  });
}

// Search Filter
searchInput.addEventListener("input", () => {
  const q = searchInput.value.trim().toLowerCase();
  filteredIndices = tracks
    .map((t, i) => (t.name.toLowerCase().includes(q) ? i : -1))
    .filter((i) => i !== -1);
  renderPlaylist();
});

// Play Specific Track
function playTrack(index) {
  if (index < 0 || index >= tracks.length) return;
  initAudioGraph();
  if (audioCtx && audioCtx.state === "suspended") {
    audioCtx.resume();
  }

  currentIndex = index;
  const track = tracks[currentIndex];
  audio.src = track.url;
  audio.play();

  currentTitleEl.textContent = track.name;
  currentArtistEl.textContent = track.folder;
  playPauseBtn.textContent = "⏸";
  renderPlaylist();
  updateMediaSession(track);
}

// Lock-Screen & Bluetooth Media Session Controls
function updateMediaSession(track) {
  if (!("mediaSession" in navigator)) return;

  navigator.mediaSession.metadata = new MediaMetadata({
    title: track.name,
    artist: "RK Music",
    album: track.folder
  });

  navigator.mediaSession.setActionHandler("play", () => {
    audio.play();
    playPauseBtn.textContent = "⏸";
  });
  navigator.mediaSession.setActionHandler("pause", () => {
    audio.pause();
    playPauseBtn.textContent = "▶";
  });
  navigator.mediaSession.setActionHandler("previoustrack", playPrev);
  navigator.mediaSession.setActionHandler("nexttrack", playNext);
}

// Transport Functions
function togglePlayPause() {
  if (!tracks.length) return;
  initAudioGraph();
  if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();

  if (audio.paused) {
    audio.play();
    playPauseBtn.textContent = "⏸";
  } else {
    audio.pause();
    playPauseBtn.textContent = "▶";
  }
}

function playNext() {
  if (!tracks.length) return;
  if (isShuffle) {
    const rand = Math.floor(Math.random() * tracks.length);
    playTrack(rand);
    return;
  }
  const next = currentIndex + 1;
  if (next < tracks.length) {
    playTrack(next);
  } else if (repeatMode === "all") {
    playTrack(0);
  }
}

function playPrev() {
  if (!tracks.length) return;
  if (audio.currentTime > 3) {
    audio.currentTime = 0;
    return;
  }
  const prev = (currentIndex - 1 + tracks.length) % tracks.length;
  playTrack(prev);
}

playPauseBtn.addEventListener("click", togglePlayPause);
nextBtn.addEventListener("click", playNext);
prevBtn.addEventListener("click", playPrev);

shuffleBtn.addEventListener("click", () => {
  isShuffle = !isShuffle;
  shuffleBtn.classList.toggle("active", isShuffle);
});

repeatBtn.addEventListener("click", () => {
  if (repeatMode === "all") {
    repeatMode = "one";
    repeatBtn.textContent = "↻1";
    repeatBtn.classList.add("active");
  } else if (repeatMode === "one") {
    repeatMode = "off";
    repeatBtn.textContent = "↻";
    repeatBtn.classList.remove("active");
  } else {
    repeatMode = "all";
    repeatBtn.textContent = "↻";
    repeatBtn.classList.add("active");
  }
});
repeatBtn.classList.add("active");

audio.addEventListener("ended", () => {
  if (repeatMode === "one") {
    audio.currentTime = 0;
    audio.play();
  } else {
    playNext();
  }
});

// Seek & Time Formatting
function formatTime(sec) {
  if (!isFinite(sec)) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}

audio.addEventListener("timeupdate", () => {
  if (!audio.duration) return;
  seekBar.value = (audio.currentTime / audio.duration) * 100;
  currentTimeEl.textContent = formatTime(audio.currentTime);
  totalTimeEl.textContent = formatTime(audio.duration);
});

seekBar.addEventListener("input", () => {
  if (!audio.duration) return;
  audio.currentTime = (seekBar.value / 100) * audio.duration;
});

// Equalizer UI Controls
eqToggleBtn.addEventListener("click", () => {
  eqPanel.classList.toggle("hidden");
  eqToggleBtn.classList.toggle("active");
});

eqSliders.forEach((slider) => {
  slider.addEventListener("input", () => {
    initAudioGraph();
    const bandIdx = Number(slider.dataset.band);
    filters[bandIdx].gain.value = Number(slider.value);
    eqPreset.value = "flat";
  });
});

eqPreset.addEventListener("change", () => {
  initAudioGraph();
  const values = EQ_PRESETS[eqPreset.value] || EQ_PRESETS.flat;
  values.forEach((val, idx) => {
    eqSliders[idx].value = val;
    if (filters[idx]) filters[idx].gain.value = val;
  });
});

// Register Service Worker for Offline PWA
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}
