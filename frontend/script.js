// ===== 1. API KEY & SMART MODELS =====
let API_KEY = localStorage.getItem('jarvis_key');
if (!API_KEY) {
  API_KEY = prompt('Enter your Gemini API Key:')?.trim() || '';
  if (API_KEY) localStorage.setItem('jarvis_key', API_KEY);
}

const MODELS = [
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.1-flash-lite'
];

// ===== 2. MEMORY SYSTEM =====
const MEMORY_KEY = 'jarvis_memory';
let MEMORY = loadMemory();

const chat = document.getElementById('chat');
const input = document.getElementById('msg');
const sendBtn = document.getElementById('send');
const micBtn = document.getElementById('mic-btn');
const clearBtn = document.getElementById('clear-btn');
const camBtn = document.getElementById('cam-btn');
const imgInput = document.getElementById('img-input');
const coreStatus = document.getElementById('core-status');

function loadMemory() {
  try {
    const parsed = JSON.parse(localStorage.getItem(MEMORY_KEY) || '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (m) => m && (m.role === 'user' || m.role === 'model') && typeof m.text === 'string'
    );
  } catch {
    return [];
  }
}

function saveMemory() {
  localStorage.setItem(MEMORY_KEY, JSON.stringify(MEMORY));
}

function setStatus(text) {
  if (coreStatus) coreStatus.textContent = text;
}

function renderHistory() {
  if (!chat) return;
  MEMORY.forEach((m) => {
    const prefix = m.role === 'user' ? 'YOU: ' : 'J.A.R.V.I.S: ';
    add(prefix + m.text, m.role === 'user' ? 'user' : 'ai');
  });
}

renderHistory();

// ===== 3. GEMINI BRAIN (MEMORY INTEGRATED) =====
async function requestGemini(contents) {
  if (!API_KEY) {
    throw new Error('Missing Gemini API Key. Reload to enter one.');
  }

  let lastErr = new Error('All configured models failed.');

  for (const model of MODELS) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': API_KEY
        },
        body: JSON.stringify({ contents })
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok || data.error) {
        const message = data.error?.message || `HTTP ${res.status}`;
        lastErr = new Error(`${model}: ${message}`);
        if (/high demand|temporar|quota|rate|unavailable|deprecated|not found/i.test(message)) {
          continue;
        }
        throw lastErr;
      }

      const candidate = data.candidates?.[0];
      const parts = candidate?.content?.parts || [];
      const reply = parts.map((p) => p.text || '').join('').trim();

      if (!reply) {
        const reason = candidate?.finishReason || 'EMPTY_RESPONSE';
        throw new Error(`${model}: No text returned (${reason}).`);
      }

      return reply;
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(String(err));
      if (!/high demand|temporar|quota|rate|unavailable|deprecated|not found|fetch/i.test(lastErr.message)) {
        throw lastErr;
      }
    }
  }

  throw lastErr;
}

async function callGemini(promptText) {
  const history = MEMORY.slice(-12).map((m) => ({
    role: m.role,
    parts: [{ text: m.text }]
  }));

  // Ensure history starts with a 'user' turn if present, avoiding alternating-role issues
  while (history.length && history[0].role !== 'user') {
    history.shift();
  }

  history.push({ role: 'user', parts: [{ text: promptText }] });
  return requestGemini(history);
}

async function askGemini(promptText) {
  const pendingEl = add('J.A.R.V.I.S: Thinking...', 'ai');
  setStatus('PROCESSING');
  setBusy(true);

  try {
    const reply = await callGemini(promptText);
    MEMORY.push({ role: 'user', text: promptText });
    MEMORY.push({ role: 'model', text: reply });
    saveMemory();

    if (pendingEl) pendingEl.textContent = 'J.A.R.V.I.S: ' + reply;
    setStatus('SYSTEM READY');
    speak(reply);
  } catch (err) {
    if (pendingEl) pendingEl.textContent = 'J.A.R.V.I.S: ERROR - ' + err.message;
    setStatus('ERROR');
  } finally {
    setBusy(false);
  }
}

// ===== 4. VISION ENGINE (EYES) =====
if (camBtn && imgInput) {
  camBtn.addEventListener('click', () => imgInput.click());

  imgInput.addEventListener('change', () => {
    const file = imgInput.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.split(',')[1];
      if (!base64) {
        add('J.A.R.V.I.S: ERROR - Could not read image.', 'ai');
        return;
      }
      const q = (input?.value || '').trim() || 'What do you see? Describe briefly.';
      add('YOU: [IMAGE] ' + q, 'user');
      if (input) input.value = '';
      askVision(base64, file.type || 'image/jpeg', q);
    };
    reader.readAsDataURL(file);
    imgInput.value = ''; // Allow re-selecting the same file later
  });
}

async function askVision(base64, mime, promptText) {
  const pendingEl = add('J.A.R.V.I.S: Analyzing image...', 'ai');
  setStatus('VISION SCAN');
  setBusy(true);

  try {
    const contents = [
      {
        role: 'user',
        parts: [
          { text: promptText },
          { inline_data: { mime_type: mime, data: base64 } }
        ]
      }
    ];
    const reply = await requestGemini(contents);
    if (pendingEl) pendingEl.textContent = 'J.A.R.V.I.S: ' + reply;
    setStatus('SYSTEM READY');
    speak(reply);
  } catch (err) {
    if (pendingEl) pendingEl.textContent = 'J.A.R.V.I.S: ERROR - ' + err.message;
    setStatus('ERROR');
  } finally {
    setBusy(false);
  }
}

// ===== 5. VOICE & UTILS =====
function setBusy(busy) {
  if (sendBtn) sendBtn.disabled = busy;
  if (camBtn) camBtn.disabled = busy;
}

const SpeechRecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition;
if (SpeechRecognitionCtor && micBtn) {
  const rec = new SpeechRecognitionCtor();
  rec.lang = 'en-US';
  rec.interimResults = false;

  rec.onresult = (e) => {
    const transcript = e.results?.[0]?.[0]?.transcript?.trim();
    if (!transcript) return;
    add('YOU: ' + transcript, 'user');
    askGemini(transcript);
  };

  rec.onerror = (e) => {
    add('J.A.R.V.I.S: VOICE ERROR - ' + (e.error || 'unknown'), 'ai');
    micBtn.textContent = '🎙️';
    setStatus('SYSTEM READY');
  };

  rec.onend = () => {
    micBtn.textContent = '🎙️';
    if (coreStatus?.textContent === 'LISTENING') setStatus('SYSTEM READY');
  };

  micBtn.addEventListener('click', () => {
    try {
      rec.start();
      micBtn.textContent = 'LISTENING...';
      setStatus('LISTENING');
    } catch {
      // Ignore duplicate start calls while already active
    }
  });
}

let voices = [];
function loadVoices() {
  if ('speechSynthesis' in window) {
    voices = speechSynthesis.getVoices();
  }
}
loadVoices();
if ('speechSynthesis' in window) {
  speechSynthesis.onvoiceschanged = loadVoices;
}

function speak(text) {
  if (!('speechSynthesis' in window) || !text) return;
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.rate = 1.05;
  utterance.pitch = 0.85;
  const voice = voices.find((v) => v.lang.startsWith('en'));
  if (voice) utterance.voice = voice;
  speechSynthesis.speak(utterance);
}

function submitCommand() {
  const text = (input?.value || '').trim();
  if (!text) return;
  add('YOU: ' + text, 'user');
  if (input) input.value = '';
  askGemini(text);
}

if (sendBtn) sendBtn.addEventListener('click', submitCommand);
if (input) {
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submitCommand();
    }
  });
}

if (clearBtn) {
  clearBtn.addEventListener('click', () => {
    MEMORY = [];
    saveMemory();
    if (chat) chat.innerHTML = '';
    add('SYSTEM: Memory cleared.', 'ai');
    setStatus('SYSTEM READY');
  });
}

function add(text, roleClass) {
  if (!chat) return null;
  const el = document.createElement('div');
  el.className = 'msg ' + roleClass;
  el.textContent = text;
  chat.appendChild(el);
  chat.scrollTop = chat.scrollHeight;
  return el;
}

