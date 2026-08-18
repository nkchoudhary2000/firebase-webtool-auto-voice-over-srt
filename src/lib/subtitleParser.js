/**
 * Utility functions for parsing SRT and VTT subtitle files in the browser.
 */

/**
 * Convert subtitle timestamp string (00:00:01,500 or 00:00:01.500 or 01:30.500) to milliseconds.
 * @param {string} timeStr
 * @returns {number}
 */
export function timeToMs(timeStr) {
  if (!timeStr) return 0;
  
  // Clean up and replace comma with dot
  const cleanStr = timeStr.trim().replace(',', '.');
  const parts = cleanStr.split(':');
  
  let hours = 0;
  let minutes = 0;
  let seconds = 0;
  
  if (parts.length === 3) {
    hours = parseFloat(parts[0]) || 0;
    minutes = parseFloat(parts[1]) || 0;
    seconds = parseFloat(parts[2]) || 0;
  } else if (parts.length === 2) {
    minutes = parseFloat(parts[0]) || 0;
    seconds = parseFloat(parts[2]) || 0;
  } else {
    seconds = parseFloat(parts[0]) || 0;
  }
  
  return Math.round((hours * 3600 + minutes * 60 + seconds) * 1000);
}

/**
 * Format milliseconds back to HH:MM:SS,mmm format.
 * @param {number} ms
 * @returns {string}
 */
export function msToTime(ms) {
  if (isNaN(ms) || ms < 0) ms = 0;
  
  const totalSeconds = Math.floor(ms / 1000);
  const milliseconds = Math.floor(ms % 1000);
  
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  
  const pad = (num, size = 2) => String(num).padStart(size, '0');
  
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)},${pad(milliseconds, 3)}`;
}

/**
 * Parse SRT or VTT content string into an array of subtitle objects.
 * @param {string} rawContent
 * @returns {Array<{id: number, startTime: number, endTime: number, duration: number, text: string, startString: string, endString: string}>}
 */
export function parseSubtitles(rawContent) {
  if (!rawContent || typeof rawContent !== 'string') return [];
  
  // Strip UTF-8 BOM if present
  let text = rawContent.replace(/^\uFEFF/, '');
  // Normalize line endings
  text = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  
  // Remove VTT headers and styles if present
  text = text.replace(/^WEBVTT.*?\n\n/i, '');
  text = text.replace(/^STYLE[\s\S]*?\n\n/gm, '');
  text = text.replace(/^NOTE[\s\S]*?\n\n/gm, '');

  const blocks = text.split(/\n\n+/);
  const subtitles = [];
  let idCounter = 1;

  // Regex for timestamp lines: 00:00:01,500 --> 00:00:04,000 or 00:01.500 --> 00:04.000
  const timestampRegex = /((?:\d{1,2}:)?\d{2}:\d{2}[.,]\d{3})\s*-->\s*((?:\d{1,2}:)?\d{2}:\d{2}[.,]\d{3})/;

  for (const block of blocks) {
    const lines = block.split('\n').map(l => l.trim()).filter(Boolean);
    if (lines.length === 0) continue;

    let timeLineIndex = -1;
    let match = null;

    for (let i = 0; i < lines.length; i++) {
      const found = lines[i].match(timestampRegex);
      if (found) {
        timeLineIndex = i;
        match = found;
        break;
      }
    }

    if (!match || timeLineIndex === -1) continue;

    const startString = match[1];
    const endString = match[2];
    const startTime = timeToMs(startString);
    const endTime = timeToMs(endString);
    const duration = Math.max(0, endTime - startTime);

    // Everything after timestamp line is sub text
    const textLines = lines.slice(timeLineIndex + 1);
    let subText = textLines.join(' ')
      // Strip formatting tags like <i>, <b>, <font>, <v Voice>
      .replace(/<[^>]*>/g, '')
      // Replace multiple spaces
      .replace(/\s+/g, ' ')
      .trim();

    if (subText.length > 0) {
      subtitles.push({
        id: idCounter++,
        startTime,
        endTime,
        duration,
        text: subText,
        startString,
        endString
      });
    }
  }

  // Sort by startTime
  return subtitles.sort((a, b) => a.startTime - b.startTime);
}

/**
 * Convert subtitle array to plain text paragraph with pause tags e.g. [pause: X.XXsec]
 * @param {Array<{startTime: number, endTime: number, text: string}>} subtitles
 * @param {object} options { includeInitialPause: boolean, minPauseMs: number }
 * @returns {string}
 */
export function convertToTextWithPauses(subtitles, options = { includeInitialPause: true, minPauseMs: 100 }) {
  if (!subtitles || subtitles.length === 0) return '';
  
  let result = '';
  
  // Optional initial pause if first subtitle starts after 0ms
  if (options?.includeInitialPause && subtitles[0].startTime >= (options?.minPauseMs || 100)) {
    const initialPauseSec = (subtitles[0].startTime / 1000).toFixed(2);
    result += `[pause: ${initialPauseSec}sec] `;
  }

  for (let i = 0; i < subtitles.length; i++) {
    const current = subtitles[i];
    result += current.text;

    if (i < subtitles.length - 1) {
      const next = subtitles[i + 1];
      // Pause is time between current subtitle end and next subtitle start
      const pauseMs = next.startTime - current.endTime;
      
      if (pauseMs >= (options?.minPauseMs || 100)) {
        const pauseSec = (pauseMs / 1000).toFixed(2);
        result += ` [pause: ${pauseSec}sec] `;
      } else {
        result += ' ';
      }
    }
  }

  return result.trim();
}
