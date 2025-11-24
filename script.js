
const AUDIUS_BASE = "https://discoveryprovider.audius.co";
const APP_NAME = "mahendra_music";
const TRENDING_LIMIT = 24;

// ----- ELEMENTS -----
const playlistGrid = document.getElementById("playlistGrid");
const searchInput = document.getElementById("searchInput");
const searchGo = document.getElementById("searchGo");
const searchResults = document.getElementById("searchResults");
const userPlaylists = document.getElementById("userPlaylists");
const libraryContent = document.getElementById("libraryContent");

const audioEl = document.getElementById("audio");
const playBtn = document.getElementById("play");
const nextBtn = document.getElementById("next");
const prevBtn = document.getElementById("prev");
const shuffleBtn = document.getElementById("shuffleBtn");
const repeatBtn = document.getElementById("repeatBtn");

const progress = document.getElementById("progress");
const currentTimeEl = document.getElementById("current");
const durationEl = document.getElementById("duration");
const volumeEl = document.getElementById("volume");

const coverImg = document.getElementById("cover");
const titleEl = document.getElementById("title");
const artistEl = document.getElementById("artist");

const canvas = document.getElementById("waveform");

// pages
const homePage = document.getElementById("homePage");
const searchPage = document.getElementById("searchPage");
const libraryPage = document.getElementById("libraryPage");
const homeBtn = document.getElementById("homeBtn");
const searchBtn = document.getElementById("searchBtn");
const libraryBtn = document.getElementById("libraryBtn");
const createPlaylistBtn = document.getElementById("createPlaylistBtn");
const likedBtn = document.getElementById("likedBtn");

// ----- STATE -----
let songs = [];         // trending list
let queue = [];         // current queue
let idx = 0;            // current index in queue
let isPlaying = false;
let shuffle = false;
let repeatMode = "off"; // off | one | all

let liked = JSON.parse(localStorage.getItem("likedSongs") || "[]");
let playlists = JSON.parse(localStorage.getItem("playlists") || "[]");

// waveform
let audioCtx, analyser, dataArray, sourceNode, rafId;

// pwa
let deferredPrompt = null;

// ----- UTIL -----
function formatTime(s){
  if (!s || isNaN(s)) return "0:00";
  const m = Math.floor(s/60);
  const ss = Math.floor(s%60);
  return `${m}:${ss<10?"0":""}${ss}`;
}
function saveState(){ localStorage.setItem("likedSongs", JSON.stringify(liked)); localStorage.setItem("playlists", JSON.stringify(playlists)); }

// ----- FETCH -----
async function loadTrending(){
  try{
    const res = await fetch(`${AUDIUS_BASE}/v1/tracks/trending?limit=${TRENDING_LIMIT}&app_name=${APP_NAME}`);
    const data = await res.json();
    songs = (data.data || []).map(t => ({
      id: t.id,
      title: t.title,
      artist: t.user?.name || "Unknown",
      cover: t.artwork?.["150x150"] || t.user?.avatar || "cover1.jpg",
      src: `${AUDIUS_BASE}/v1/tracks/${t.id}/stream?app_name=${APP_NAME}`
    }));
    renderTrending();
    if (!queue.length) {
      queue = songs.slice(0, 12);
      setTrack(0, false);
      renderQueue();
    }
  }catch(err){
    console.error("Trending fetch failed", err);
    playlistGrid.innerHTML = `<div class="error">Failed to load trending. Try again later.</div>`;
  }
}

async function doSearch(q){
  if (!q) { searchResults.innerHTML = "<div class='muted'>Type a query and press Search</div>"; return; }
  try{
    searchResults.innerHTML = "<div class='muted'>Searching…</div>";
    const res = await fetch(`${AUDIUS_BASE}/v1/tracks/search?query=${encodeURIComponent(q)}&app_name=${APP_NAME}&limit=24`);
    const data = await res.json();
    const mapped = (data.data || []).map(t => ({
      id: t.id,
      title: t.title,
      artist: t.user?.name || "Unknown",
      cover: t.artwork?.["150x150"] || t.user?.avatar || "cover1.jpg",
      src: `${AUDIUS_BASE}/v1/tracks/${t.id}/stream?app_name=${APP_NAME}`
    }));
    renderSearchResults(mapped);
  }catch(err){
    console.error("Search failed", err);
    searchResults.innerHTML = "<div class='error'>Search failed.</div>";
  }
}

// ----- RENDER -----
function renderTrending(){
  playlistGrid.innerHTML = "";
  if (!songs.length) { playlistGrid.innerHTML = "<div class='muted'>No songs</div>"; return; }
  songs.slice(0,12).forEach((s,i)=>{
    const card = document.createElement("div");
    card.className = "card";
    card.innerHTML = `<img src="${s.cover}" alt=""><div class="title">${escapeHtml(s.title)}</div><div class="artist">${escapeHtml(s.artist)}</div>`;
    card.onclick = ()=>{
      queue = songs.slice(0,12);
      setTrack(queue.findIndex(x=>x.id===s.id), true);
      renderQueue();
    };
    playlistGrid.appendChild(card);
  });
}

function renderSearchResults(list){
  searchResults.innerHTML = "";
  if (!list.length) { searchResults.innerHTML = "<div class='muted'>No results</div>"; return; }
  list.forEach(s=>{
    const el = document.createElement("div");
    el.className = "result";
    el.innerHTML = `
      <img src="${s.cover}" alt="cover" />
      <div class="meta"><div class="title">${escapeHtml(s.title)}</div><div class="artist muted">${escapeHtml(s.artist)}</div></div>
      <div class="actions">
        <button class="btn small" data-action="queue">Queue</button>
        <button class="btn small" data-action="play">Play</button>
        <button class="btn small like">${liked.find(x=>x.id===s.id) ? "♥" : "♡"}</button>
      </div>
    `;
    el.querySelector('[data-action="queue"]').onclick = ()=>{ queue.push(s); renderQueue();};
    el.querySelector('[data-action="play"]').onclick = ()=>{
      queue.push(s);
      setTrack(queue.length-1, true);
      renderQueue();
    };
    el.querySelector('.like').onclick = ()=>{
      toggleLike(s); el.querySelector('.like').textContent = liked.find(x=>x.id===s.id) ? "♥" : "♡";
      renderPlaylistsPanel();
    };
    searchResults.appendChild(el);
  });
}

function renderQueue(){
  // render in library area as queue for simplicity
  libraryContent.innerHTML = "";
  queue.forEach((q,i)=>{
    const row = document.createElement("div");
    row.className = "result";
    row.innerHTML = `
      <img src="${q.cover}" alt="cover" />
      <div class="meta"><div class="title">${escapeHtml(q.title)}</div><div class="artist muted">${escapeHtml(q.artist)}</div></div>
      <div class="actions">
        <button class="btn small" data-play>Play</button>
        <button class="btn small" data-up>▲</button>
        <button class="btn small" data-down>▼</button>
        <button class="btn small" data-remove>Remove</button>
        <button class="btn small like">${liked.find(x=>x.id===q.id) ? "♥" : "♡"}</button>
      </div>
    `;
    row.querySelector('[data-play]').onclick = ()=> setTrack(i,true);
    row.querySelector('[data-up]').onclick = ()=> { if(i>0){ moveInQueue(i,i-1); } };
    row.querySelector('[data-down]').onclick = ()=> { if(i<queue.length-1){ moveInQueue(i,i+1); } };
    row.querySelector('[data-remove]').onclick = ()=> { removeFromQueue(i); };
    row.querySelector('.like').onclick = ()=> { toggleLike(q); row.querySelector('.like').textContent = liked.find(x=>x.id===q.id) ? "♥":"♡"; renderPlaylistsPanel(); };
    libraryContent.appendChild(row);
  });
}

// playlists in sidebar
function renderPlaylistsPanel(){
  userPlaylists.innerHTML = "";
  if (!playlists.length) { userPlaylists.innerHTML = "<div class='muted'>No playlists</div>"; return; }
  playlists.forEach(pl=>{
    const div = document.createElement("div");
    div.className = "playlist-item";
    div.innerHTML = `<div>${escapeHtml(pl.name)}</div><div class="muted">${pl.songs.length} songs</div>`;
    div.onclick = ()=>{
      // open playlist into queue
      if (pl.songs.length) { queue = pl.songs.slice(); setTrack(0,false); renderQueue(); showPage(libraryPage); }
      else alert("Playlist empty");
    };
    const del = document.createElement("button");
    del.textContent = "Delete";
    del.onclick = (e)=>{ e.stopPropagation(); if (confirm("Delete playlist?")) { playlists = playlists.filter(x=>x.name!==pl.name); saveState(); renderPlaylistsPanel(); } };
    div.appendChild(del);
    userPlaylists.appendChild(div);
  });
}

// escape for safety
function escapeHtml(s){ return (s+"").replace(/[&<>"']/g, c=>({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c])); }

// ----- QUEUE HELPERS -----
function setTrack(i, autoplay=true){
  if (!queue.length) return;
  if (i<0) i = 0; if (i>=queue.length) i = queue.length-1;
  idx = i;
  const s = queue[idx];
  audioEl.src = s.src;
  coverImg.src = s.cover;
  titleEl.textContent = s.title;
  artistEl.textContent = s.artist;
  // update progress UI
  progress.value = 0;
  currentTimeEl.textContent = "0:00";
  durationEl.textContent = "0:00";

  if (autoplay) {
    audioEl.play().then(()=>{ isPlaying=true; updatePlayButton(); }).catch(()=>{});
  }
  renderQueue();
}
function handleNext(){
  if (!queue.length) return;
  if (shuffle) {
    const next = Math.floor(Math.random()*queue.length);
    setTrack(next, true);
    return;
  }
  let next = idx+1;
  if (next >= queue.length){
    if (repeatMode === "all") next = 0;
    else { audioEl.pause(); isPlaying=false; updatePlayButton(); return; }
  }
  setTrack(next, true);
}
function handlePrev(){
  if (!queue.length) return;
  let prev = idx-1;
  if (prev < 0) prev = queue.length-1;
  setTrack(prev, true);
}
function addToQueue(song){ queue.push(song); renderQueue(); }
function removeFromQueue(i){ queue.splice(i,1); if (i<=idx) idx = Math.max(0, idx-1); renderQueue(); }
function moveInQueue(from,to){
  if (from===to) return;
  const [it] = queue.splice(from,1);
  queue.splice(to,0,it);
  if (from === idx) idx = to;
  else if (from < idx && to >= idx) idx--;
  else if (from > idx && to <= idx) idx++;
  renderQueue();
}

// ----- LIKES & PLAYLISTS -----
function toggleLike(song){
  const exists = liked.find(s=>s.id===song.id);
  if (exists) liked = liked.filter(s=>s.id!==song.id);
  else liked.push(song);
  saveState();
}
function createPlaylist(name){
  if (!name) return;
  playlists.push({ name, songs: [] });
  saveState(); renderPlaylistsPanel();
}
function addSongToPlaylist(name, song){
  playlists = playlists.map(pl => pl.name===name ? { ...pl, songs: (pl.songs||[]).concat([song]) } : pl);
  saveState(); renderPlaylistsPanel();
}
function removeSongFromPlaylist(name, songId){
  playlists = playlists.map(pl => pl.name===name ? { ...pl, songs: pl.songs.filter(s=>s.id!==songId) } : pl);
  saveState(); renderPlaylistsPanel();
}

// ----- AUDIO EVENTS -----
audioEl.addEventListener("timeupdate", ()=>{
  if (!audioEl.duration) return;
  currentTimeEl.textContent = formatTime(audioEl.currentTime);
  durationEl.textContent = formatTime(audioEl.duration);
  progress.max = Math.floor(audioEl.duration);
  progress.value = Math.floor(audioEl.currentTime);
});
audioEl.addEventListener("ended", ()=>{
  if (repeatMode === "one") { audioEl.currentTime = 0; audioEl.play(); return; }
  handleNext();
});

// play/pause
function updatePlayButton(){
  playBtn.innerHTML = `<i class="fa ${isPlaying ? "fa-pause-circle" : "fa-play-circle"}"></i>`;
}
playBtn.onclick = ()=>{
  if (!audioEl.src && queue.length) setTrack(0,true);
  else if (isPlaying){ audioEl.pause(); isPlaying=false; updatePlayButton(); }
  else { audioEl.play().then(()=>{ isPlaying=true; updatePlayButton(); }).catch(()=>{}); }
};
nextBtn.onclick = handleNext;
prevBtn.onclick = handlePrev;
shuffleBtn.onclick = ()=>{ shuffle = !shuffle; shuffleBtn.style.color = shuffle ? "#1db954" : ""; };
repeatBtn.onclick = ()=>{ repeatMode = repeatMode==="off" ? "one" : repeatMode==="one" ? "all" : "off"; repeatBtn.style.color = repeatMode==="off" ? "" : "#1db954"; };

// progress & volume
progress.oninput = (e)=>{ audioEl.currentTime = e.target.value; };
volumeEl.oninput = (e)=>{ audioEl.volume = e.target.value; };

// ----- WAVEFORM -----
function initWaveform(){
  try {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 2048;
    const source = audioCtx.createMediaElementSource(audioEl);
    source.connect(analyser);
    analyser.connect(audioCtx.destination);
    dataArray = new Uint8Array(analyser.fftSize);
    drawWave();
    sourceNode = source;
  } catch(err){
    console.warn("Waveform init failed", err);
  }
}
function drawWave(){
  if (!analyser) return;
  const ctx = canvas.getContext("2d");
  const WIDTH = canvas.clientWidth * (window.devicePixelRatio || 1);
  const HEIGHT = canvas.clientHeight * (window.devicePixelRatio || 1);
  canvas.width = WIDTH; canvas.height = HEIGHT;
  const bufferLength = analyser.fftSize;
  analyser.getByteTimeDomainData(dataArray);
  ctx.clearRect(0,0,WIDTH,HEIGHT);
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#1db954";
  ctx.beginPath();
  const sliceWidth = WIDTH / bufferLength;
  let x = 0;
  for (let i=0;i<bufferLength;i++){
    const v = dataArray[i] / 128.0;
    const y = v * HEIGHT/2;
    if (i === 0) ctx.moveTo(x,y);
    else ctx.lineTo(x,y);
    x += sliceWidth;
  }
  ctx.stroke();
  rafId = requestAnimationFrame(drawWave);
}

// ----- PWA: register service worker + install prompt -----
if ('serviceWorker' in navigator){
  window.addEventListener('load', ()=> {
    navigator.serviceWorker.register('sw.js').then(reg => {
      console.log("SW registered", reg);
    }).catch(err => console.warn("SW register failed", err));
  });
}
window.addEventListener('beforeinstallprompt', (e)=>{
  e.preventDefault();
  deferredPrompt = e;
  // show a subtle UI — we'll add a listener to the createPlaylist button to show install
  createPlaylistBtn.title = "Click to create playlist or long-press to install PWA";
});

// helper to show/install
function tryInstallPWA(){
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  deferredPrompt.userChoice.then(choice => {
    if (choice.outcome === 'accepted') console.log('PWA installed');
    deferredPrompt = null;
  });
}

// ----- UI wiring & page navigation -----
function showPage(page){
  [homePage, searchPage, libraryPage].forEach(p=>p.classList.remove('active'));
  page.classList.add('active');
}
homeBtn.onclick = ()=> showPage(homePage);
searchBtn.onclick = ()=> showPage(searchPage);
libraryBtn.onclick = ()=> showPage(libraryPage);

// create playlist button: prompt for install if user holds ctrl (fun)
createPlaylistBtn.onclick = ()=>{
  const name = prompt("New playlist name:");
  if (name) createPlaylist(name);
};
// quick PWA install on right-click (or long-press)
createPlaylistBtn.oncontextmenu = (e)=>{ e.preventDefault(); tryInstallPWA(); };

// liked button: open liked songs in library
likedBtn.onclick = ()=>{
  queue = liked.slice(); setTrack(0,false); renderQueue(); showPage(libraryPage);
};

// ----- misc helpers -----
function removeAllChildren(el){ while(el.firstChild) el.removeChild(el.firstChild); }

// escape for safety (client-only)
function htmlDecode(input) { const e=document.createElement('div'); e.innerHTML = input; return e.innerText; }

// ----- INIT -----
function init(){
  // wire search
  searchGo.onclick = ()=> { doSearch(searchInput.value.trim()); showPage(searchPage); };
  searchInput.addEventListener("keydown", e => { if (e.key === "Enter") { doSearch(searchInput.value.trim()); showPage(searchPage); }});

  // audio context/waveform init when play starts (resume on user gesture)
  document.addEventListener("click", function once(){
    if (!analyser) initWaveform();
    document.removeEventListener("click", once);
  }, { once:true });

  // audio ended handled above

  // load trending
  loadTrending();

  // render playlists from storage
  renderPlaylistsPanel();

}
init();
