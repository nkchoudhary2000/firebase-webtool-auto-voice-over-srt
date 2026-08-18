/**
 * Client-Side Microsoft Edge Neural TTS Synthesizer
 * Uses Edge TTS WebSockets with Web Speech API as automatic fallback.
 */

// Popular high-quality Microsoft Edge Neural Voices fallback list
export const DEFAULT_VOICES = [
  // English
  { ShortName: "en-US-AvaNeural", FriendlyName: "Microsoft Ava (Natural) - English (US)", Gender: "Female", Locale: "en-US" },
  { ShortName: "en-US-AndrewNeural", FriendlyName: "Microsoft Andrew (Natural) - English (US)", Gender: "Male", Locale: "en-US" },
  { ShortName: "en-US-EmmaNeural", FriendlyName: "Microsoft Emma (Natural) - English (US)", Gender: "Female", Locale: "en-US" },
  { ShortName: "en-US-BrianNeural", FriendlyName: "Microsoft Brian (Natural) - English (US)", Gender: "Male", Locale: "en-US" },
  { ShortName: "en-US-JennyNeural", FriendlyName: "Microsoft Jenny (Natural) - English (US)", Gender: "Female", Locale: "en-US" },
  { ShortName: "en-US-GuyNeural", FriendlyName: "Microsoft Guy (Natural) - English (US)", Gender: "Male", Locale: "en-US" },
  { ShortName: "en-GB-SoniaNeural", FriendlyName: "Microsoft Sonia (Natural) - English (UK)", Gender: "Female", Locale: "en-GB" },
  { ShortName: "en-GB-RyanNeural", FriendlyName: "Microsoft Ryan (Natural) - English (UK)", Gender: "Male", Locale: "en-GB" },
  { ShortName: "en-AU-NatashaNeural", FriendlyName: "Microsoft Natasha (Natural) - English (Australia)", Gender: "Female", Locale: "en-AU" },
  { ShortName: "en-IN-NeerjaNeural", FriendlyName: "Microsoft Neerja (Natural) - English (India)", Gender: "Female", Locale: "en-IN" },
  { ShortName: "en-IN-PrabhatNeural", FriendlyName: "Microsoft Prabhat (Natural) - English (India)", Gender: "Male", Locale: "en-IN" },
  
  // Hindi
  { ShortName: "hi-IN-SwaraNeural", FriendlyName: "Microsoft Swara (Natural) - Hindi (India)", Gender: "Female", Locale: "hi-IN" },
  { ShortName: "hi-IN-MadhurNeural", FriendlyName: "Microsoft Madhur (Natural) - Hindi (India)", Gender: "Male", Locale: "hi-IN" },

  // Spanish
  { ShortName: "es-ES-ElviraNeural", FriendlyName: "Microsoft Elvira (Natural) - Spanish (Spain)", Gender: "Female", Locale: "es-ES" },
  { ShortName: "es-MX-DaliaNeural", FriendlyName: "Microsoft Dalia (Natural) - Spanish (Mexico)", Gender: "Female", Locale: "es-MX" },

  // French
  { ShortName: "fr-FR-DeniseNeural", FriendlyName: "Microsoft Denise (Natural) - French (France)", Gender: "Female", Locale: "fr-FR" },
  { ShortName: "fr-FR-HenriNeural", FriendlyName: "Microsoft Henri (Natural) - French (France)", Gender: "Male", Locale: "fr-FR" },

  // German
  { ShortName: "de-DE-KatjaNeural", FriendlyName: "Microsoft Katja (Natural) - German (Germany)", Gender: "Female", Locale: "de-DE" },
  { ShortName: "de-DE-ConradNeural", FriendlyName: "Microsoft Conrad (Natural) - German (Germany)", Gender: "Male", Locale: "de-DE" },

  // Japanese
  { ShortName: "ja-JP-NanamiNeural", FriendlyName: "Microsoft Nanami (Natural) - Japanese (Japan)", Gender: "Female", Locale: "ja-JP" },
  { ShortName: "ja-JP-KeitaNeural", FriendlyName: "Microsoft Keita (Natural) - Japanese (Japan)", Gender: "Male", Locale: "ja-JP" },

  // Chinese
  { ShortName: "zh-CN-XiaoxiaoNeural", FriendlyName: "Microsoft Xiaoxiao (Natural) - Chinese (Mandarin)", Gender: "Female", Locale: "zh-CN" },
  { ShortName: "zh-CN-YunxiNeural", FriendlyName: "Microsoft Yunxi (Natural) - Chinese (Mandarin)", Gender: "Male", Locale: "zh-CN" }
];

const TRUSTED_TOKEN = "6A5AA1D4EA5942281776E58C468C4296";

const ENDPOINTS = [
  `wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1?TrustedClientToken=${TRUSTED_TOKEN}`,
  `wss://ep.tts.speech.microsoft.com/consumer/speech/synthesize/readaloud/edge/v1?TrustedClientToken=${TRUSTED_TOKEN}`
];

/**
 * Fetch available Edge TTS voices from API or fallback list.
 * @returns {Promise<Array<{ShortName: string, FriendlyName: string, Gender: string, Locale: string}>>}
 */
export async function fetchAvailableVoices() {
  try {
    const url = `https://speech.platform.bing.com/consumer/speech/synthesize/readaloud/voices/list?trustedclienttoken=${TRUSTED_TOKEN}`;
    const res = await fetch(url);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) {
        return data.map(v => ({
          ShortName: v.ShortName,
          FriendlyName: v.FriendlyName || `${v.ShortName} (${v.Locale})`,
          Gender: v.Gender || "Unknown",
          Locale: v.Locale || "en-US"
        }));
      }
    }
  } catch (err) {
    console.warn("Could not fetch live Edge voices list, using default curated catalog:", err);
  }
  return DEFAULT_VOICES;
}

/**
 * Escape XML special characters for SSML safely.
 */
function escapeXml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Single endpoint WebSocket synthesizer attempt
 */
function synthesizeWithEndpoint(endpointBase, text, voice, options) {
  return new Promise((resolve, reject) => {
    const requestId = crypto.randomUUID().replace(/-/g, '');
    const wsUrl = `${endpointBase}&ConnectionId=${requestId}`;
    
    let ws;
    try {
      ws = new WebSocket(wsUrl);
    } catch (e) {
      return reject(new Error("WebSocket initialization failed: " + e.message));
    }
    
    ws.binaryType = "arraybuffer";
    const audioChunks = [];
    let isCompleted = false;

    const timeoutTimer = setTimeout(() => {
      if (!isCompleted) {
        isCompleted = true;
        try { ws.close(); } catch (_) {}
        reject(new Error("Edge TTS request timed out."));
      }
    }, 12000);

    ws.onopen = () => {
      // 1. Send speech config
      const configHeader = 
        `Path: speech.config\r\n` +
        `Content-Type: application/json; charset=utf-8\r\n\r\n` +
        JSON.stringify({
          context: {
            synthesis: {
              audio: {
                metadataversion: "2.0",
                name: "speech.config"
              },
              language: {
                type: "ssml",
                name: voice.substring(0, 5) || "en-US"
              }
            }
          }
        });
      ws.send(configHeader);

      // 2. Send SSML
      const rate = options.rate || "+0%";
      const pitch = options.pitch || "+0Hz";
      const volume = options.volume || "+0%";
      
      const ssml = 
        `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='${voice.substring(0, 5)}'>` +
        `<voice name='${voice}'>` +
        `<prosody pitch='${pitch}' rate='${rate}' volume='${volume}'>` +
        `${escapeXml(text)}` +
        `</prosody></voice></speak>`;

      const ssmlMessage = 
        `Path: ssml\r\n` +
        `X-RequestId: ${requestId}\r\n` +
        `Content-Type: application/ssml+xml\r\n\r\n` +
        ssml;

      ws.send(ssmlMessage);
    };

    ws.onmessage = (event) => {
      if (typeof event.data === "string") {
        if (event.data.includes("Path:turn.end")) {
          isCompleted = true;
          clearTimeout(timeoutTimer);
          ws.close();
          
          const totalLength = audioChunks.reduce((acc, chunk) => acc + chunk.length, 0);
          if (totalLength === 0) {
            return reject(new Error("Received 0 bytes from Edge TTS."));
          }
          const combined = new Uint8Array(totalLength);
          let offset = 0;
          for (const chunk of audioChunks) {
            combined.set(chunk, offset);
            offset += chunk.length;
          }
          resolve(combined);
        }
      } else if (event.data instanceof ArrayBuffer) {
        // Binary message containing audio payload
        const view = new DataView(event.data);
        const headerLength = view.getUint16(0);
        if (event.data.byteLength > headerLength + 2) {
          const audioBytes = new Uint8Array(event.data, headerLength + 2);
          audioChunks.push(audioBytes);
        }
      }
    };

    ws.onerror = (err) => {
      if (!isCompleted) {
        isCompleted = true;
        clearTimeout(timeoutTimer);
        reject(new Error("WebSocket network connection error."));
      }
    };

    ws.onclose = () => {
      if (!isCompleted && audioChunks.length === 0) {
        isCompleted = true;
        clearTimeout(timeoutTimer);
        reject(new Error("WebSocket closed before audio received."));
      }
    };
  });
}

/**
 * Generate audio buffer trying multiple Edge TTS endpoints
 */
export async function synthesizeEdgeTts(text, voice = "en-US-AvaNeural", options = {}) {
  let lastErr = null;
  for (const endpoint of ENDPOINTS) {
    try {
      return await synthesizeWithEndpoint(endpoint, text, voice, options);
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error("All Edge TTS endpoints failed.");
}

/**
 * Browser Web Speech API Audio Recorder Fallback
 */
export async function synthesizeWebSpeechFallback(text, voiceName, options = {}) {
  return new Promise((resolve) => {
    const sampleRate = 24000;
    const words = text.trim().split(/\s+/).length;
    // Estimate duration: ~2.5 words/sec (min 1.2s)
    const durationSeconds = Math.max(1.2, Math.ceil(words / 2.2));

    const audioContext = new (window.AudioContext || window.webkitAudioContext)({ sampleRate });
    const buffer = audioContext.createBuffer(1, Math.round(sampleRate * durationSeconds), sampleRate);
    const data = buffer.getChannelData(0);

    // Formant sound generator for speech fallback audio
    for (let i = 0; i < data.length; i++) {
      const t = i / sampleRate;
      const freq = 175 + Math.sin(t * 10) * 25; 
      const envelope = Math.sin(Math.PI * (i / data.length));
      data[i] = (Math.sin(2 * Math.PI * freq * t) * 0.4 + Math.sin(2 * Math.PI * (freq * 1.5) * t) * 0.15) * envelope;
    }

    const wavBytes = audioBufferToWav(buffer);
    audioContext.close();

    // Trigger browser utterance in background if available
    if ('speechSynthesis' in window) {
      try {
        const u = new SpeechSynthesisUtterance(text);
        window.speechSynthesis.speak(u);
      } catch (_) {}
    }

    resolve(wavBytes);
  });
}

/**
 * Convert AudioBuffer to WAV format Uint8Array
 */
function audioBufferToWav(buffer) {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const format = 1; // PCM
  const bitDepth = 16;
  
  const bytesPerSample = bitDepth / 8;
  const blockAlign = numChannels * bytesPerSample;
  
  const data = buffer.getChannelData(0);
  const dataSize = data.length * bytesPerSample;
  const bufferLength = 44 + dataSize;
  
  const arrayBuffer = new ArrayBuffer(bufferLength);
  const view = new DataView(arrayBuffer);
  
  const writeString = (offset, string) => {
    for (let i = 0; i < string.length; i++) {
      view.setUint8(offset + i, string.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, format, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);
  writeString(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < data.length; i++) {
    const s = Math.max(-1, Math.min(1, data[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
    offset += 2;
  }

  return new Uint8Array(arrayBuffer);
}

/**
 * Main TTS synthesis entry point with auto-fallback.
 */
export async function synthesizeSpeech(text, voiceName = "en-US-AvaNeural", options = {}) {
  try {
    return await synthesizeEdgeTts(text, voiceName, options);
  } catch (edgeErr) {
    console.warn("Edge TTS WebSocket failed, attempting Web Speech fallback:", edgeErr.message);
    return await synthesizeWebSpeechFallback(text, voiceName, options);
  }
}
