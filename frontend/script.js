// ===== 1. API KEY (Browser localStorage only) =====
let API_KEY = localStorage.getItem('jarvis_key');
if (!API_KEY) {
  API_KEY = prompt('Enter your Gemini API Key:');
  if (API_KEY) localStorage.setItem('jarvis_key', API_KEY.trim());
}

// ===== 2. SMART MODELS (auto-fallback) =====
const MODELS = ['gemini-3.6-flash', 'gemini-flash-latest'];
const chat = document.getElementById('chat');
const input = document.getElementById('msg');
const micBtn = document.getElementById('mic-btn');
const sendBtn = document.getElementById('send');

// ===== 3. GEMINI BRAIN (auto-fallback) =====
async function callGemini(promptText) {
  if (!API_KEY) throw new Error('Missing Gemini API Key');

  let lastErr;
  for (const model of MODELS) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(API_KEY)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: promptText }] }]
        })
      });

      const data = await res.json();
      if (!res.ok || data.error) {
        const msg = data?.error?.message || `HTTP ${res.status}`;
        lastErr = new Error(msg);
        if (/high demand|temporar|quota|rate|unavailable|no longer available|deprecated|not found/i.test(msg)) {
          continue;
        }
        throw lastErr;
      }

      const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!reply) throw new Error('Empty response from model');
      return reply;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error('All models failed');
}

async function askGemini(promptText) {
  const aiMsg = add('J.A.R.V.I.S: Thinking...', 'ai');
  try {
    const reply = await callGemini(promptText);
    if (aiMsg) aiMsg.innerText = 'J.A.R.V.I.S: ' + reply;
    speak(reply);
  } catch (err) {
    if (aiMsg) aiMsg.innerText = 'J.A.R.V.I.S: ERROR - ' + err.message;
  }
}

// ===== 4. SPEECH RECOGNITION =====
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null;
if (SR && micBtn) {
  rec = new SR();
  rec.lang = 'en-US'; // Use 'te-IN' for Telugu
  rec.onresult = (e) => {
    const transcript = e.results[0][0].transcript;
    add('YOU: ' + transcript, 'user');
    askGemini(transcript);
  };
  rec.onerror = (e) => {
    add('J.A.R.V.I.S: MIC ERROR - ' + e.error, 'ai');
  };
  micBtn.onclick = () => {
    rec.start();
    micBtn.innerText = 'LISTENING...';
  };
  rec.onend = () => {
    micBtn.innerText = '🎙️';
  };
} else if (micBtn) {
  micBtn.title = 'Speech recognition not supported in this browser';
}

// ===== 5. TEXT-TO-SPEECH =====
let voices = [];
function loadVoices() {
  voices = speechSynthesis.getVoices();
}
loadVoices();
if ('onvoiceschanged' in speechSynthesis) {
  speechSynthesis.onvoiceschanged = loadVoices;
}

function speak(text) {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.rate = 1.05;
  u.pitch = 0.85;
  const v = voices.find((voice) => voice.lang.startsWith('en'));
  if (v) u.voice = v;
  speechSynthesis.speak(u);
}

// ===== 6. TEXT SEND BUTTON =====
function handleSend() {
  if (!input) return;
  const t = input.value.trim();
  if (!t) return;
  add('YOU: ' + t, 'user');
  input.value = '';
  askGemini(t);
}

if (sendBtn) sendBtn.onclick = handleSend;
if (input) {
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') handleSend();
  });
}

function add(text, who) {
  if (!chat) return null;
  const d = document.createElement('div');
  d.className = `msg ${who}`;
  d.innerText = text;
  chat.appendChild(d);
  chat.scrollTop = chat.scrollHeight;
  return d;
}
