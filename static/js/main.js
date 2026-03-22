// ── Floating stars decoration ──
(function spawnStars() {
  const container = document.getElementById("stars");
  const emojis = ["⭐", "✨", "🌟", "💫", "🌸", "🦋", "🌈", "🍀"];
  for (let i = 0; i < 18; i++) {
    const s = document.createElement("span");
    s.className = "star";
    s.textContent = emojis[Math.floor(Math.random() * emojis.length)];
    s.style.left = Math.random() * 100 + "vw";
    s.style.top = Math.random() * 100 + "vh";
    s.style.animationDelay = (Math.random() * 6) + "s";
    s.style.animationDuration = (3 + Math.random() * 4) + "s";
    s.style.fontSize = (0.8 + Math.random() * 1.2) + "rem";
    container.appendChild(s);
  }
})();

// ── TTS State ──
let utterance = null;
let isPaused = false;

// ── Voices ──
function populateVoices() {
  const select = document.getElementById("voice-select");
  const voices = speechSynthesis.getVoices();
  select.innerHTML = "";
  voices.forEach((v, i) => {
    const opt = document.createElement("option");
    opt.value = i;
    opt.textContent = `${v.name} (${v.lang})`;
    select.appendChild(opt);
  });
  const preferred = voices.findIndex(
    (v) => v.lang.startsWith("en") && /female|zira|hazel|samantha|karen/i.test(v.name)
  );
  if (preferred >= 0) select.value = preferred;
}
if (speechSynthesis.onvoiceschanged !== undefined) {
  speechSynthesis.onvoiceschanged = populateVoices;
}
populateVoices();

// ── Suggestion chips ──
function setSuggestion(text) {
  document.getElementById("keywords").value = text;
  document.getElementById("keywords").focus();
}

// ── Generate Story ──
async function generateStory() {
  const keywords = document.getElementById("keywords").value.trim();
  if (!keywords) { showError("Please enter some keywords first!"); return; }

  setLoading(true);
  hideError();
  stopStory();

  try {
    const res = await fetch("/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ keywords }),
    });
    const data = await res.json();

    if (!res.ok) {
      showError(data.error || "Something went wrong. Please try again.");
      return;
    }

    displayStory(data.title, data.story, data.image_prompt, data.warning);
  } catch (err) {
    showError("Network error. Please check your connection and try again.");
  } finally {
    setLoading(false);
  }
}

// ── Word highlight helpers ──
let wordRanges = []; // [{start, end}] relative to textContent (TTS string)

function buildWordSpans(story) {
  const storyEl = document.getElementById("story-text");
  // Wrap each non-whitespace token in a span; convert newlines to <br>
  const regex = /(\S+)/g;
  let match;
  let parts = [];
  let lastIndex = 0;
  let wordIdx = 0;
  while ((match = regex.exec(story)) !== null) {
    if (match.index > lastIndex) {
      parts.push(story.slice(lastIndex, match.index).replace(/\n/g, "<br>"));
    }
    parts.push(`<span class="story-word" id="word-${wordIdx++}">${match[0]}</span>`);
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < story.length) {
    parts.push(story.slice(lastIndex).replace(/\n/g, "<br>"));
  }
  storyEl.innerHTML = parts.join("");

  // Compute word ranges from textContent — this is what TTS receives
  const ttsText = storyEl.textContent;
  wordRanges = [];
  let searchFrom = 0;
  storyEl.querySelectorAll(".story-word").forEach(span => {
    const word = span.textContent;
    const pos = ttsText.indexOf(word, searchFrom);
    if (pos >= 0) {
      wordRanges.push({ start: pos, end: pos + word.length });
      searchFrom = pos + word.length;
    } else {
      wordRanges.push({ start: searchFrom, end: searchFrom });
    }
  });
}

function highlightAt(charIndex) {
  const idx = wordRanges.findIndex(r => charIndex >= r.start && charIndex < r.end);
  document.querySelectorAll(".story-word").forEach((el, i) => {
    el.classList.toggle("reading-highlight", i === idx);
  });
  if (idx >= 0) {
    const el = document.getElementById(`word-${idx}`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
}

function clearHighlights() {
  document.querySelectorAll(".story-word").forEach(el => el.classList.remove("reading-highlight"));
}

// ── Display Story ──
function displayStory(title, story, imagePrompt, warning) {
  // Title
  const titleEl = document.getElementById("story-generated-title");
  titleEl.textContent = title || "";

  // Story text — wrapped in word spans for highlighting
  buildWordSpans(story);

  // Warning
  const warningEl = document.getElementById("warning-msg");
  if (warning) { warningEl.textContent = warning; warningEl.classList.remove("hidden"); }
  else { warningEl.classList.add("hidden"); }

  // Illustration
  loadIllustration(imagePrompt || "children book illustration colorful cute", title);

  document.getElementById("story-section").classList.remove("hidden");
  document.getElementById("story-section").scrollIntoView({ behavior: "smooth", block: "start" });
}

// ── Canvas Illustration ──
const KEYWORD_EMOJIS = {
  // Animals
  cat:"🐱", kitten:"🐱", dog:"🐶", puppy:"🐶", rabbit:"🐰", bunny:"🐰",
  bear:"🐻", panda:"🐼", fox:"🦊", wolf:"🐺", lion:"🦁", tiger:"🐯",
  elephant:"🐘", giraffe:"🦒", horse:"🐴", unicorn:"🦄", dragon:"🐉",
  dinosaur:"🦕", dino:"🦕", bird:"🐦", owl:"🦉", penguin:"🐧",
  fish:"🐟", whale:"🐋", dolphin:"🐬", turtle:"🐢", frog:"🐸",
  butterfly:"🦋", bee:"🐝", duck:"🦆", chicken:"🐔", cow:"🐮",
  pig:"🐷", sheep:"🐑", monkey:"🐵", robot:"🤖", mermaid:"🧜",
  // Nature
  forest:"🌳", tree:"🌲", flower:"🌸", rainbow:"🌈", sun:"☀️",
  moon:"🌙", star:"⭐", ocean:"🌊", sea:"🌊", river:"💧",
  mountain:"⛰️", snow:"❄️", cloud:"☁️", rain:"🌧️", wind:"🌬️",
  island:"🏝️", garden:"🌻", jungle:"🌴", cave:"🪨", desert:"🏜️",
  // Objects / themes
  treasure:"💎", crown:"👑", magic:"✨", wand:"🪄", potion:"🧪",
  castle:"🏰", house:"🏠", rocket:"🚀", spaceship:"🛸", moon:"🌙",
  book:"📚", music:"🎵", cake:"🎂", candy:"🍬", apple:"🍎",
  sword:"⚔️", shield:"🛡️", map:"🗺️", key:"🗝️", lantern:"🏮",
  balloon:"🎈", gift:"🎁", heart:"❤️", friendship:"🤝", adventure:"🗺️",
  princess:"👸", prince:"🤴", fairy:"🧚", wizard:"🧙", knight:"🧝",
  time:"⏰", travel:"✈️", space:"🚀", dream:"💭", wish:"⭐",
};

const THEMES = [
  { sky: ["#87CEEB","#B0E2FF"], ground: "#90EE90", groundLine: "#228B22" },
  { sky: ["#FFD6E7","#FFF0C0"], ground: "#98FB98", groundLine: "#32CD32" },
  { sky: ["#C8F0E0","#E0F8FF"], ground: "#7EC8A4", groundLine: "#2E8B57" },
  { sky: ["#E8D5FF","#FFD6E7"], ground: "#B5EAD7", groundLine: "#5DBB8A" },
  { sky: ["#FFF0C0","#FFD6A5"], ground: "#F0E68C", groundLine: "#DAA520" },
];

function pickEmojis(prompt) {
  const words = prompt.toLowerCase().split(/[\s,]+/);
  const found = [];
  for (const w of words) {
    if (KEYWORD_EMOJIS[w] && !found.includes(KEYWORD_EMOJIS[w])) {
      found.push(KEYWORD_EMOJIS[w]);
    }
  }
  // Fill up to 3 main characters
  const defaults = ["🌟","✨","🎈","🌸","🦋","🌈"];
  while (found.length < 2) found.push(defaults[found.length % defaults.length]);
  return found.slice(0, 4);
}

function drawIllustration(prompt, title) {
  const canvas = document.getElementById("story-canvas");
  const ctx = canvas.getContext("2d");
  const W = canvas.width, H = canvas.height;

  // Pick theme deterministically from prompt
  const themeIdx = prompt.length % THEMES.length;
  const theme = THEMES[themeIdx];
  const emojis = pickEmojis(prompt);

  // Sky gradient
  const skyGrad = ctx.createLinearGradient(0, 0, 0, H * 0.7);
  skyGrad.addColorStop(0, theme.sky[0]);
  skyGrad.addColorStop(1, theme.sky[1]);
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, W, H);

  // Clouds
  ctx.font = "52px serif";
  ctx.globalAlpha = 0.6;
  ctx.fillText("☁️", 50, 60);
  ctx.fillText("☁️", 240, 40);
  ctx.fillText("☁️", W - 160, 65);
  ctx.globalAlpha = 1;

  // Sun / Moon
  ctx.font = "48px serif";
  ctx.fillText(prompt.includes("night") || prompt.includes("moon") ? "🌙" : "☀️", W - 80, 55);

  // Stars sprinkled around
  ctx.font = "22px serif";
  const starPositions = [[80,100],[W/2-60,80],[W-120,110],[W/2+80,95],[30,140]];
  for (const [x,y] of starPositions) ctx.fillText("✨", x, y);

  // Ground strip
  const groundY = H * 0.68;
  ctx.fillStyle = theme.ground;
  ctx.beginPath();
  ctx.ellipse(W / 2, H + 10, W * 0.7, H * 0.38, 0, 0, Math.PI * 2);
  ctx.fill();

  // Grass line
  ctx.strokeStyle = theme.groundLine;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, groundY);
  for (let x = 0; x <= W; x += 14) {
    ctx.lineTo(x, groundY - (Math.sin(x * 0.3) * 5 + 5));
  }
  ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath();
  ctx.fillStyle = theme.ground;
  ctx.fill();
  ctx.stroke();

  // Flowers along ground
  ctx.font = "22px serif";
  const flowerRow = groundY - 8;
  for (let fx = 40; fx < W - 40; fx += 90) ctx.fillText("🌸", fx, flowerRow);

  // Trees on sides
  ctx.font = "64px serif";
  ctx.fillText("🌲", 20, groundY + 10);
  ctx.fillText("🌳", W - 90, groundY + 10);

  // Main emoji characters - centered, large
  const mainEmojis = emojis.slice(0, 3);
  const spacing = W / (mainEmojis.length + 1);
  ctx.font = "88px serif";
  mainEmojis.forEach((e, i) => {
    const x = spacing * (i + 1) - 44;
    const y = groundY - 10;
    // Slight bobbing offset
    const yOff = [0, -10, 5][i] || 0;
    ctx.fillText(e, x, y + yOff);
  });

  // 4th emoji as small floating element
  if (emojis[3]) {
    ctx.font = "48px serif";
    ctx.fillText(emojis[3], W / 2 - 24, groundY - 110);
  }

  // Decorative sparkles at top
  ctx.font = "20px serif";
  ctx.globalAlpha = 0.7;
  [[120,30],[W/2,25],[W-100,35]].forEach(([x,y]) => ctx.fillText("⭐", x, y));
  ctx.globalAlpha = 1;

  // Soft border vignette
  const vignette = ctx.createRadialGradient(W/2, H/2, H*0.3, W/2, H/2, H*0.9);
  vignette.addColorStop(0, "rgba(255,255,255,0)");
  vignette.addColorStop(1, "rgba(255,255,255,0.25)");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, W, H);

  // Title banner at bottom of canvas
  if (title) {
    const bannerH = 52;
    const bannerY = H - bannerH;
    // Semi-transparent banner background
    ctx.fillStyle = "rgba(255, 255, 255, 0.82)";
    ctx.beginPath();
    ctx.roundRect(16, bannerY - 4, W - 32, bannerH, 14);
    ctx.fill();
    // Title text
    ctx.fillStyle = "#e05c99";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    // Fit font size to canvas width
    let fontSize = 28;
    ctx.font = `bold ${fontSize}px 'Fredoka One', 'Segoe UI', cursive`;
    while (ctx.measureText(title).width > W - 64 && fontSize > 14) {
      fontSize -= 2;
      ctx.font = `bold ${fontSize}px 'Fredoka One', 'Segoe UI', cursive`;
    }
    ctx.fillText(title, W / 2, bannerY + bannerH / 2 - 2);
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
  }
}

function loadIllustration(prompt, title) {
  drawIllustration(prompt, title);
}

// ── TTS ──
function playStory() {
  const text = document.getElementById("story-text").textContent;
  if (!text) return;

  if (isPaused && utterance) {
    speechSynthesis.resume();
    isPaused = false;
    togglePlayPause(true);
    return;
  }

  stopStory();

  const voices = speechSynthesis.getVoices();
  const selectedIndex = parseInt(document.getElementById("voice-select").value, 10);
  const speed = parseFloat(document.getElementById("speed-range").value);

  utterance = new SpeechSynthesisUtterance(text);
  utterance.rate = speed;
  utterance.pitch = 1.1;
  if (voices[selectedIndex]) utterance.voice = voices[selectedIndex];

  utterance.onstart = () => togglePlayPause(true);
  utterance.onboundary = (e) => { if (e.name === "word") highlightAt(e.charIndex); };
  utterance.onend = () => { isPaused = false; togglePlayPause(false); clearHighlights(); };
  utterance.onerror = () => { togglePlayPause(false); clearHighlights(); };

  speechSynthesis.speak(utterance);
}

function pauseStory() {
  if (speechSynthesis.speaking && !isPaused) {
    speechSynthesis.pause();
    isPaused = true;
    togglePlayPause(false);
  }
}

function stopStory() {
  speechSynthesis.cancel();
  isPaused = false;
  utterance = null;
  togglePlayPause(false);
  clearHighlights();
}

function togglePlayPause(playing) {
  document.getElementById("play-btn").classList.toggle("hidden", playing);
  document.getElementById("pause-btn").classList.toggle("hidden", !playing);
}

// ── Reset ──
function resetForm() {
  stopStory();
  document.getElementById("story-section").classList.add("hidden");
  document.getElementById("keywords").value = "";
  hideError();
  // Clear canvas
  const canvas = document.getElementById("story-canvas");
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  window.scrollTo({ top: 0, behavior: "smooth" });
}

// ── Helpers ──
function setLoading(loading) {
  const btn = document.getElementById("generate-btn");
  const btnText = document.getElementById("btn-text");
  const spinner = document.getElementById("btn-spinner");
  const loader = document.getElementById("magic-loader");
  btn.disabled = loading;
  btnText.textContent = loading ? "Creating..." : "✨ Create My Story!";
  spinner.classList.toggle("hidden", !loading);
  loader.classList.toggle("hidden", !loading);
}

function showError(msg) {
  const el = document.getElementById("error-msg");
  el.textContent = msg;
  el.classList.remove("hidden");
}
function hideError() {
  document.getElementById("error-msg").classList.add("hidden");
}

// Enter key
document.getElementById("keywords").addEventListener("keydown", (e) => {
  if (e.key === "Enter") generateStory();
});
