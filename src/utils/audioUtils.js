/**
 * @file audioUtils.js
 * @description Standards-compliant audio inspection, container verification,
 * MIME type normalization, and conversion utilities for Sarvam AI audio upload.
 *
 * Sarvam AI STT strictly accepts exact MIME types:
 * ['audio/mpeg', 'audio/mp3', 'audio/mpeg3', 'audio/x-mpeg-3', 'audio/x-mp3',
 *  'audio/wav', 'audio/x-wav', 'audio/wave', 'application/octet-stream',
 *  'audio/aac', 'audio/x-aac', 'audio/aiff', 'audio/x-aiff', 'audio/ogg',
 *  'audio/opus', 'audio/flac', 'audio/x-flac', 'audio/mp4', 'audio/x-m4a',
 *  'audio/amr', 'audio/x-ms-wma', 'audio/webm', 'video/webm']
 *
 * Browsers typically record with MediaRecorder returning 'audio/webm;codecs=opus'.
 * This module inspects genuine magic bytes, preserves valid WebM/Opus bytes without
 * transcoding, and normalizes the declared MIME type to 'audio/webm' for upload.
 */

export const SARVAM_ALLOWED_MIME_TYPES = Object.freeze([
  'audio/mpeg',
  'audio/mp3',
  'audio/mpeg3',
  'audio/x-mpeg-3',
  'audio/x-mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'application/octet-stream',
  'audio/aac',
  'audio/x-aac',
  'audio/aiff',
  'audio/x-aiff',
  'audio/ogg',
  'audio/opus',
  'audio/flac',
  'audio/x-flac',
  'audio/mp4',
  'audio/x-m4a',
  'audio/amr',
  'audio/x-ms-wma',
  'audio/webm',
  'video/webm',
]);

/**
 * Checks whether a MIME type string is within Sarvam's allowed whitelist.
 * @param {string} mimeType
 * @returns {boolean}
 */
export function isSupportedSarvamMimeType(mimeType) {
  if (!mimeType || typeof mimeType !== 'string') return false;
  return SARVAM_ALLOWED_MIME_TYPES.includes(mimeType.trim().toLowerCase());
}

/**
 * Inspects raw bytes to detect genuine audio container format via magic bytes.
 *
 * @param {Uint8Array} bytes - First 64 to 256 bytes of the audio file
 * @returns {{
 *   format: 'webm' | 'wav' | 'ogg' | 'mp3' | 'mp4' | 'aac' | 'flac',
 *   mimeType: string,
 *   extension: string,
 *   isWebM?: boolean
 * } | null}
 */
export function detectAudioFormatFromBytes(bytes) {
  if (!bytes || bytes.length < 4) return null;

  // 1. WebM / Matroska Container
  // EBML Header ID: 0x1A 0x45 0xDF 0xA3
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    // Check for "webm" DocType (0x77 0x65 0x62 0x6D) within the header slice
    const checkLen = Math.min(bytes.length, 128);
    let hasWebMDocType = false;
    for (let i = 0; i < checkLen - 3; i++) {
      if (
        bytes[i] === 0x77 &&
        bytes[i + 1] === 0x65 &&
        bytes[i + 2] === 0x62 &&
        bytes[i + 3] === 0x6d
      ) {
        hasWebMDocType = true;
        break;
      }
    }

    return {
      format: 'webm',
      mimeType: 'audio/webm',
      extension: '.webm',
      isWebM: true,
      hasWebMDocType,
    };
  }

  // 2. RIFF WAVE (WAV)
  // Starts with 'RIFF' and bytes 8..11 are 'WAVE'
  if (
    bytes[0] === 0x52 && // 'R'
    bytes[1] === 0x49 && // 'I'
    bytes[2] === 0x46 && // 'F'
    bytes[3] === 0x46 // 'F'
  ) {
    if (
      bytes.length >= 12 &&
      bytes[8] === 0x57 && // 'W'
      bytes[9] === 0x41 && // 'A'
      bytes[10] === 0x56 && // 'V'
      bytes[11] === 0x45 // 'E'
    ) {
      return {
        format: 'wav',
        mimeType: 'audio/wav',
        extension: '.wav',
      };
    }
  }

  // 3. Ogg Container ('OggS')
  if (
    bytes[0] === 0x4f && // 'O'
    bytes[1] === 0x67 && // 'g'
    bytes[2] === 0x67 && // 'g'
    bytes[3] === 0x53 // 'S'
  ) {
    return {
      format: 'ogg',
      mimeType: 'audio/ogg',
      extension: '.ogg',
    };
  }

  // 4. MP3 (ID3v2 header 'ID3' or MPEG sync word 0xFF 0xFB/F3/F2/E3)
  if (
    (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) ||
    (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)
  ) {
    return {
      format: 'mp3',
      mimeType: 'audio/mpeg',
      extension: '.mp3',
    };
  }

  // 5. MP4 / M4A (ISO Base Media 'ftyp' at bytes 4..7)
  if (bytes.length >= 8) {
    if (
      bytes[4] === 0x66 && // 'f'
      bytes[5] === 0x74 && // 't'
      bytes[6] === 0x79 && // 'y'
      bytes[7] === 0x70 // 'p'
    ) {
      return {
        format: 'mp4',
        mimeType: 'audio/mp4',
        extension: '.mp4',
      };
    }
    // ADTS AAC frame sync (0xFF 0xF1 or 0xFF 0xF9)
    if (bytes[0] === 0xff && (bytes[1] === 0xf1 || bytes[1] === 0xf9)) {
      return {
        format: 'aac',
        mimeType: 'audio/aac',
        extension: '.aac',
      };
    }
  }

  // 6. FLAC ('fLaC')
  if (
    bytes[0] === 0x66 && // 'f'
    bytes[1] === 0x4c && // 'L'
    bytes[2] === 0x61 && // 'a'
    bytes[3] === 0x43 // 'C'
  ) {
    return {
      format: 'flac',
      mimeType: 'audio/flac',
      extension: '.flac',
    };
  }

  return null;
}

/**
 * Inspects a Blob or File by reading its leading bytes and detecting the format.
 *
 * @param {Blob|File} blob
 * @returns {Promise<ReturnType<typeof detectAudioFormatFromBytes>>}
 */
export async function detectAudioFormat(blob) {
  if (!blob || typeof blob.slice !== 'function') return null;

  try {
    const headerSlice = blob.slice(0, 256);
    const arrayBuffer = await headerSlice.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    return detectAudioFormatFromBytes(bytes);
  } catch (err) {
    console.warn('[audioUtils] Error reading audio header slice:', err);
    return null;
  }
}

/**
 * Returns the best browser-supported MediaRecorder recording MIME type.
 * Prefers standard WebM/Opus or WebM.
 *
 * @returns {string}
 */
export function getSupportedRecorderMimeType() {
  if (typeof window === 'undefined' || !window.MediaRecorder) return '';

  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/wav',
  ];

  for (const candidate of candidates) {
    if (window.MediaRecorder.isTypeSupported(candidate)) {
      return candidate;
    }
  }

  return '';
}

/**
 * Encodes decoded PCM audio samples into a standard 16-bit mono 16kHz PCM WAV buffer.
 *
 * @param {Float32Array} pcmSamples - Float samples between -1.0 and 1.0
 * @param {number} sampleRate - Target sample rate (default 16000)
 * @returns {ArrayBuffer}
 */
export function encodePcmToWav(pcmSamples, sampleRate = 16000) {
  const numChannels = 1;
  const bitsPerSample = 16;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const byteRate = sampleRate * blockAlign;
  const dataSize = pcmSamples.length * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  // RIFF identifier 'RIFF'
  view.setUint32(0, 0x52494646, false);
  // File length minus 8 bytes
  view.setUint32(4, 36 + dataSize, true);
  // 'WAVE'
  view.setUint32(8, 0x57415645, false);
  // 'fmt ' chunk
  view.setUint32(12, 0x666d7420, false);
  // Subchunk1Size (16 for PCM)
  view.setUint32(16, 16, true);
  // AudioFormat (1 for PCM)
  view.setUint16(20, 1, true);
  // NumChannels
  view.setUint16(22, numChannels, true);
  // SampleRate
  view.setUint32(24, sampleRate, true);
  // ByteRate
  view.setUint32(28, byteRate, true);
  // BlockAlign
  view.setUint16(32, blockAlign, true);
  // BitsPerSample
  view.setUint16(34, bitsPerSample, true);
  // 'data' chunk
  view.setUint32(36, 0x64617461, false);
  // Subchunk2Size
  view.setUint32(40, dataSize, true);

  // Write 16-bit PCM samples with clipping
  let offset = 44;
  for (let i = 0; i < pcmSamples.length; i++, offset += 2) {
    const s = Math.max(-1, Math.min(1, pcmSamples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }

  return buffer;
}

/**
 * Converts any browser-decodable audio Blob into a real 16kHz 16-bit mono WAV File.
 * Used as a fallback if the browser records in an unusual or unsupported container.
 *
 * @param {Blob} audioBlob
 * @param {string} [filename='converted_recording.wav']
 * @returns {Promise<File>}
 */
export async function convertAudioBlobToWav(audioBlob, filename = 'converted_recording.wav') {
  if (typeof window === 'undefined') {
    throw new Error('Audio conversion via Web Audio API requires a browser environment.');
  }

  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) {
    throw new Error('Web Audio API is not supported in this browser.');
  }

  const audioContext = new AudioContextClass();
  try {
    const arrayBuffer = await audioBlob.arrayBuffer();
    const decodedAudio = await audioContext.decodeAudioData(arrayBuffer);

    // Resample to 16kHz mono using OfflineAudioContext
    const targetSampleRate = 16000;
    const targetLength = Math.ceil(decodedAudio.duration * targetSampleRate);
    const offlineCtx = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(
      1,
      targetLength,
      targetSampleRate
    );

    const source = offlineCtx.createBufferSource();
    source.buffer = decodedAudio;
    source.connect(offlineCtx.destination);
    source.start(0);

    const renderedBuffer = await offlineCtx.startRendering();
    const monoSamples = renderedBuffer.getChannelData(0);
    const wavBuffer = encodePcmToWav(monoSamples, targetSampleRate);

    const wavBlob = new Blob([wavBuffer], { type: 'audio/wav' });
    if (typeof window.File !== 'undefined') {
      return new File([wavBlob], filename, { type: 'audio/wav' });
    }
    wavBlob.name = filename;
    return wavBlob;
  } finally {
    if (audioContext.state !== 'closed' && typeof audioContext.close === 'function') {
      audioContext.close().catch(() => {});
    }
  }
}

/**
 * Inspects the input audio and produces a properly normalized File/Blob for Sarvam STT.
 *
 * Standards-aware pipeline:
 * 1. Checks that the audio is non-null and size > 0.
 * 2. Reads leading bytes to inspect actual container magic bytes.
 * 3. If genuine WebM/Opus: preserves original bytes and container, strips ';codecs=opus'
 *    parameter so the declared MIME type is strictly 'audio/webm' (accepted by Sarvam).
 * 4. If genuine WAV: preserves bytes, normalizes MIME type to 'audio/wav'.
 * 5. If genuine OGG/MP3/MP4/FLAC: preserves bytes, normalizes MIME type.
 * 6. If container cannot be detected from magic bytes, attempts Web Audio API decoding
 *    and conversion to genuine 16kHz WAV before upload.
 *
 * @param {Blob|File} audioInput
 * @param {string} [defaultName='recording.webm']
 * @returns {Promise<{
 *   file: File|Blob,
 *   mimeType: string,
 *   filename: string,
 *   size: number,
 *   detectedFormat: string,
 *   wasConverted: boolean
 * }>}
 */
export async function normalizeAudioForUpload(audioInput, defaultName = 'recording.webm') {
  if (!audioInput) {
    throw new Error('NO_AUDIO: Audio input is null or undefined.');
  }

  const originalSize = audioInput.size || 0;
  if (originalSize === 0) {
    throw new Error('EMPTY_AUDIO: Audio recording contains 0 bytes.');
  }

  // Inspect actual magic bytes
  const detected = await detectAudioFormat(audioInput);

  let finalMimeType = '';
  let finalExtension = '';
  let finalFile = null;
  let wasConverted = false;

  const baseName = (audioInput.name || defaultName).replace(/\.[^/.]+$/, '');

  if (detected) {
    // 1. Genuine WebM container detected (e.g. MediaRecorder WebM/Opus)
    if (detected.format === 'webm') {
      finalMimeType = 'audio/webm';
      finalExtension = '.webm';
    } else if (detected.format === 'wav') {
      finalMimeType = 'audio/wav';
      finalExtension = '.wav';
    } else if (detected.format === 'ogg') {
      finalMimeType = 'audio/ogg';
      finalExtension = '.ogg';
    } else if (detected.format === 'mp3') {
      finalMimeType = 'audio/mpeg';
      finalExtension = '.mp3';
    } else if (detected.format === 'mp4' || detected.format === 'aac') {
      finalMimeType = 'audio/mp4';
      finalExtension = '.mp4';
    } else if (detected.format === 'flac') {
      finalMimeType = 'audio/flac';
      finalExtension = '.flac';
    }

    const targetFilename = `${baseName}${finalExtension}`;

    // Preserve the original bytes intact without transcoding
    if (typeof window !== 'undefined' && typeof window.File !== 'undefined') {
      finalFile = new File([audioInput], targetFilename, { type: finalMimeType });
    } else if (typeof audioInput.slice === 'function') {
      finalFile = audioInput.slice(0, audioInput.size, finalMimeType);
      finalFile.name = targetFilename;
    } else {
      finalFile = audioInput;
      finalFile.name = targetFilename;
    }
  } else {
    // Magic bytes were not recognized as one of the standard audio headers
    const rawDeclaredType = (audioInput.type || '').trim().toLowerCase();

    // If browser declared audio/webm (even with codecs parameter), check if it's EBML
    if (rawDeclaredType.includes('webm')) {
      finalMimeType = 'audio/webm';
      finalExtension = '.webm';
      const targetFilename = `${baseName}${finalExtension}`;
      if (typeof window !== 'undefined' && typeof window.File !== 'undefined') {
        finalFile = new File([audioInput], targetFilename, { type: finalMimeType });
      } else if (typeof audioInput.slice === 'function') {
        finalFile = audioInput.slice(0, audioInput.size, finalMimeType);
        finalFile.name = targetFilename;
      } else {
        finalFile = audioInput;
        finalFile.name = targetFilename;
      }
    } else if (rawDeclaredType && isSupportedSarvamMimeType(rawDeclaredType)) {
      // It has an explicit Sarvam-supported MIME type already
      finalMimeType = rawDeclaredType;
      finalExtension = rawDeclaredType.includes('wav') ? '.wav' : '.audio';
      const targetFilename = `${baseName}${finalExtension}`;
      finalFile = audioInput;
    } else {
      // Format is unsupported or unknown. Attempt real audio conversion to 16kHz WAV
      try {
        const converted = await convertAudioBlobToWav(audioInput, `${baseName}.wav`);
        finalFile = converted;
        finalMimeType = 'audio/wav';
        finalExtension = '.wav';
        wasConverted = true;
      } catch (convErr) {
        throw new Error(
          `UNSUPPORTED_AUDIO_FORMAT: Unrecognized audio format (${rawDeclaredType || 'unknown'}). ` +
          `Conversion failed: ${convErr.message}`
        );
      }
    }
  }

  const finalSize = finalFile.size || originalSize;
  const finalFilename = finalFile.name || `${baseName}${finalExtension}`;

  return {
    file: finalFile,
    mimeType: finalMimeType,
    filename: finalFilename,
    size: finalSize,
    detectedFormat: detected ? detected.format : (finalMimeType || 'unknown'),
    wasConverted,
  };
}

export const audioUtils = {
  detectAudioFormatFromBytes,
  detectAudioFormat,
  isSupportedSarvamMimeType,
  getSupportedRecorderMimeType,
  encodePcmToWav,
  convertAudioBlobToWav,
  normalizeAudioForUpload,
  SARVAM_ALLOWED_MIME_TYPES,
};

export default audioUtils;
