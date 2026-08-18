import { FFmpeg } from '@ffmpeg/ffmpeg';
import { toBlobURL } from '@ffmpeg/util';
import { synthesizeSpeech } from './edgeTts';

let ffmpegInstance = null;

/**
 * Format error object safely into clean human-readable string without returning 'undefined'.
 */
export function getCleanErrorMessage(err) {
  if (!err) return "An unknown error occurred during audio processing.";
  if (typeof err === "string") return err;
  if (err.message && typeof err.message === "string") return err.message;
  if (err.reason && typeof err.reason === "string") return err.reason;
  try {
    const str = JSON.stringify(err);
    if (str && str !== '{}') return str;
  } catch (_) {}
  return String(err) || "Unknown error";
}

/**
 * Get or initialize the shared FFmpeg WebAssembly instance.
 * @param {Function} onLogCallback 
 * @returns {Promise<FFmpeg>}
 */
export async function getFFmpeg(onLogCallback) {
  if (ffmpegInstance && ffmpegInstance.loaded) {
    return ffmpegInstance;
  }

  ffmpegInstance = new FFmpeg();

  if (onLogCallback) {
    ffmpegInstance.on('log', ({ message }) => {
      onLogCallback(message);
    });
  }

  // Load ffmpeg.wasm core files from ESM CDN
  const baseURL = 'https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm';
  
  await ffmpegInstance.load({
    coreURL: await toBlobURL(`${baseURL}/ffmpeg-core.js`, 'text/javascript'),
    wasmURL: await toBlobURL(`${baseURL}/ffmpeg-core.wasm`, 'application/wasm'),
  });

  return ffmpegInstance;
}

/**
 * Helper to get exact audio duration in seconds from Uint8Array audio buffer using Web Audio API.
 * @param {Uint8Array} audioBytes 
 * @returns {Promise<number>}
 */
async function getAudioDuration(audioBytes) {
  try {
    const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    // Decode audio buffer (make a copy of underlying ArrayBuffer to avoid detached buffer errors)
    const arrayBuffer = audioBytes.buffer.slice(audioBytes.byteOffset, audioBytes.byteOffset + audioBytes.byteLength);
    const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
    const duration = audioBuffer.duration;
    await audioCtx.close();
    return duration;
  } catch (err) {
    console.warn("Could not decode audio duration via Web Audio API, using fallback estimation:", err);
    // Fallback estimate assuming ~48kbps MP3 (6000 bytes per second)
    return Math.max(0.5, audioBytes.length / 6000);
  }
}

/**
 * Main Pipeline function to synthesize audio segments, pad silence, concat into single MP3 audio track.
 * 
 * @param {Array<{id: number, startTime: number, endTime: number, duration: number, text: string}>} subtitles 
 * @param {string} selectedVoice 
 * @param {object} voiceOptions { rate, pitch, volume }
 * @param {Function} onProgress ({ step, current, total, message })
 * @returns {Promise<{ blobUrl: string, totalDuration: number }>}
 */
export async function processVoiceOverPipeline(subtitles, selectedVoice, voiceOptions = {}, onProgress) {
  if (!subtitles || subtitles.length === 0) {
    throw new Error("No subtitle segments provided.");
  }

  const logMessages = [];
  const ffmpeg = await getFFmpeg((msg) => {
    logMessages.push(msg);
  });

  const filesToDelete = [];
  const concatListLines = [];
  let timelineCurrentLengthMs = 0;
  const totalSegments = subtitles.length;

  try {
    for (let i = 0; i < subtitles.length; i++) {
      const sub = subtitles[i];
      const targetStartTimeMs = sub.startTime;

      // 1. Calculate silence needed before this subtitle starts
      const silenceNeededMs = targetStartTimeMs - timelineCurrentLengthMs;

      if (silenceNeededMs > 10) { // If gap is greater than 10ms
        const silenceSec = (silenceNeededMs / 1000).toFixed(3);
        const silenceFileName = `silence_${i}.mp3`;

        onProgress?.({
          step: 'generating_silence',
          current: i + 1,
          total: totalSegments,
          message: `Generating ${(silenceNeededMs / 1000).toFixed(2)}s silence gap for segment #${i + 1}...`
        });

        // Use FFmpeg anullsrc to create exact silent MP3 audio segment
        await ffmpeg.exec([
          '-f', 'lavfi',
          '-i', 'anullsrc=r=24000:cl=mono',
          '-t', silenceSec,
          '-q:a', '9',
          '-acodec', 'libmp3lame',
          silenceFileName
        ]);

        concatListLines.push(`file '${silenceFileName}'`);
        filesToDelete.push(silenceFileName);
        timelineCurrentLengthMs += silenceNeededMs;
      }

      // 2. Synthesize TTS speech audio for current subtitle text
      onProgress?.({
        step: 'synthesizing_tts',
        current: i + 1,
        total: totalSegments,
        message: `Generating TTS voice for segment #${i + 1}/${totalSegments}: "${sub.text.slice(0, 30)}..."`
      });

      const speechBytes = await synthesizeSpeech(sub.text, selectedVoice, voiceOptions);
      const speechFileName = `speech_${i}.mp3`;

      await ffmpeg.writeFile(speechFileName, speechBytes);
      concatListLines.push(`file '${speechFileName}'`);
      filesToDelete.push(speechFileName);

      // Measure generated speech audio duration to update timeline
      const speechDurationSec = await getAudioDuration(speechBytes);
      const speechDurationMs = Math.round(speechDurationSec * 1000);
      timelineCurrentLengthMs += speechDurationMs;
    }

    // 3. Concat all generated silence and speech files
    onProgress?.({
      step: 'stitching_audio',
      current: totalSegments,
      total: totalSegments,
      message: 'Stitching audio timeline segments into master MP3...'
    });

    const concatTextContent = concatListLines.join('\n');
    await ffmpeg.writeFile('concat.txt', concatTextContent);
    filesToDelete.push('concat.txt');

    // Run FFmpeg concatenation with sample rate resampling (-ar 24000 -ac 1 -b:a 48k) to prevent codec mismatch exit errors
    const outputFileName = 'output_voiceover.mp3';
    await ffmpeg.exec([
      '-f', 'concat',
      '-safe', '0',
      '-i', 'concat.txt',
      '-ar', '24000',
      '-ac', '1',
      '-b:a', '48k',
      outputFileName
    ]);

    filesToDelete.push(outputFileName);

    // Read final output file
    const outputData = await ffmpeg.readFile(outputFileName);
    const audioBlob = new Blob([outputData.buffer], { type: 'audio/mp3' });
    const blobUrl = URL.createObjectURL(audioBlob);

    onProgress?.({
      step: 'completed',
      current: totalSegments,
      total: totalSegments,
      message: 'Voice-over audio processing complete!'
    });

    return {
      blobUrl,
      totalDurationMs: timelineCurrentLengthMs,
      totalDurationSec: (timelineCurrentLengthMs / 1000).toFixed(1)
    };

  } catch (pipelineErr) {
    const cleanMsg = getCleanErrorMessage(pipelineErr);
    console.error("FFmpeg pipeline error detail:", pipelineErr, "Clean message:", cleanMsg);
    throw new Error(cleanMsg);
  } finally {
    // Crucial Memory Management: Cleanup virtual filesystem to prevent browser memory leaks
    for (const fileName of filesToDelete) {
      try {
        await ffmpeg.deleteFile(fileName);
      } catch (e) {
        // Ignore deletion error if file doesn't exist
      }
    }
  }
}
