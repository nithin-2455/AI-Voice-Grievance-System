import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectAudioFormatFromBytes,
  detectAudioFormat,
  isSupportedSarvamMimeType,
  normalizeAudioForUpload,
  SARVAM_ALLOWED_MIME_TYPES,
  encodePcmToWav,
} from '../src/utils/audioUtils.js';

test('isSupportedSarvamMimeType correctly whitelists supported types', () => {
  assert.equal(isSupportedSarvamMimeType('audio/webm'), true);
  assert.equal(isSupportedSarvamMimeType('audio/wav'), true);
  assert.equal(isSupportedSarvamMimeType('audio/mpeg'), true);
  assert.equal(isSupportedSarvamMimeType('audio/mp3'), true);
  assert.equal(isSupportedSarvamMimeType('audio/ogg'), true);
  assert.equal(isSupportedSarvamMimeType('video/webm'), true);

  // Crucial: Sarvam rejects parameters like ;codecs=opus
  assert.equal(isSupportedSarvamMimeType('audio/webm;codecs=opus'), false);
  assert.equal(isSupportedSarvamMimeType('audio/ogg;codecs=opus'), false);
  assert.equal(isSupportedSarvamMimeType('text/plain'), false);
});

test('detectAudioFormatFromBytes correctly detects WebM EBML container', () => {
  // EBML Header with DocType 'webm'
  const webmHeader = new Uint8Array([
    0x1a, 0x45, 0xdf, 0xa3, 0x01, 0x00, 0x00, 0x00, 0x1f, 0x42, 0x86, 0x81, 0x01,
    0x42, 0xf7, 0x81, 0x01, 0x42, 0xf2, 0x81, 0x04, 0x42, 0xf3, 0x81, 0x08, 0x42,
    0x82, 0x84, 0x77, 0x65, 0x62, 0x6d, // 'webm'
  ]);

  const res = detectAudioFormatFromBytes(webmHeader);
  assert.ok(res);
  assert.equal(res.format, 'webm');
  assert.equal(res.mimeType, 'audio/webm');
  assert.equal(res.extension, '.webm');
  assert.equal(res.isWebM, true);
});

test('detectAudioFormatFromBytes correctly detects RIFF WAVE (WAV)', () => {
  const wavHeader = new Uint8Array([
    0x52, 0x49, 0x46, 0x46, // RIFF
    0x24, 0x00, 0x00, 0x00, // size
    0x57, 0x41, 0x56, 0x45, // WAVE
    0x66, 0x6d, 0x74, 0x20, // fmt
  ]);

  const res = detectAudioFormatFromBytes(wavHeader);
  assert.ok(res);
  assert.equal(res.format, 'wav');
  assert.equal(res.mimeType, 'audio/wav');
  assert.equal(res.extension, '.wav');
});

test('detectAudioFormatFromBytes correctly detects OGG, MP3, and MP4', () => {
  const oggHeader = new Uint8Array([0x4f, 0x67, 0x67, 0x53]);
  const oggRes = detectAudioFormatFromBytes(oggHeader);
  assert.equal(oggRes?.format, 'ogg');
  assert.equal(oggRes?.mimeType, 'audio/ogg');

  const mp3Header = new Uint8Array([0x49, 0x44, 0x33, 0x03]);
  const mp3Res = detectAudioFormatFromBytes(mp3Header);
  assert.equal(mp3Res?.format, 'mp3');
  assert.equal(mp3Res?.mimeType, 'audio/mpeg');

  const mp4Header = new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70]);
  const mp4Res = detectAudioFormatFromBytes(mp4Header);
  assert.equal(mp4Res?.format, 'mp4');
  assert.equal(mp4Res?.mimeType, 'audio/mp4');
});

test('normalizeAudioForUpload normalizes WebM blob with audio/webm;codecs=opus to audio/webm without altering bytes', async () => {
  const webmBytes = new Uint8Array([
    0x1a, 0x45, 0xdf, 0xa3, 0x01, 0x00, 0x00, 0x00, 0x1f, 0x42, 0x86, 0x81, 0x01,
    0x42, 0xf7, 0x81, 0x01, 0x42, 0xf2, 0x81, 0x04, 0x42, 0xf3, 0x81, 0x08, 0x42,
    0x82, 0x84, 0x77, 0x65, 0x62, 0x6d, // 'webm'
    0x00, 0x01, 0x02, 0x03,
  ]);

  const rawBlob = new Blob([webmBytes], { type: 'audio/webm;codecs=opus' });
  assert.equal(rawBlob.type, 'audio/webm;codecs=opus');

  const normalized = await normalizeAudioForUpload(rawBlob, 'citizen_voice.webm');

  assert.equal(normalized.mimeType, 'audio/webm');
  assert.equal(normalized.filename, 'citizen_voice.webm');
  assert.equal(normalized.size, webmBytes.length);
  assert.equal(normalized.detectedFormat, 'webm');
  assert.equal(normalized.wasConverted, false);

  // Check the resulting file type is strictly 'audio/webm' without codecs parameter
  assert.equal(normalized.file.type, 'audio/webm');

  // Verify byte-level preservation
  const resultBuf = await normalized.file.arrayBuffer();
  assert.deepEqual(new Uint8Array(resultBuf), webmBytes);
});

test('normalizeAudioForUpload preserves genuine WAV without renaming to WebM', async () => {
  const wavBytes = new Uint8Array([
    0x52, 0x49, 0x46, 0x46, // RIFF
    0x24, 0x00, 0x00, 0x00, // size
    0x57, 0x41, 0x56, 0x45, // WAVE
    0x66, 0x6d, 0x74, 0x20, // fmt
    0x10, 0x00, 0x00, 0x00,
  ]);

  const wavBlob = new Blob([wavBytes], { type: 'audio/wav' });
  const normalized = await normalizeAudioForUpload(wavBlob, 'recording.wav');

  assert.equal(normalized.mimeType, 'audio/wav');
  assert.equal(normalized.filename, 'recording.wav');
  assert.equal(normalized.detectedFormat, 'wav');
  assert.equal(normalized.file.type, 'audio/wav');
});

test('normalizeAudioForUpload rejects zero-size audio', async () => {
  const emptyBlob = new Blob([], { type: 'audio/webm' });
  await assert.rejects(
    async () => {
      await normalizeAudioForUpload(emptyBlob);
    },
    /EMPTY_AUDIO/
  );
});

test('encodePcmToWav produces valid RIFF WAVE buffer', () => {
  const samples = new Float32Array([0, 0.5, -0.5, 0]);
  const wavBuffer = encodePcmToWav(samples, 16000);
  const bytes = new Uint8Array(wavBuffer);

  const detected = detectAudioFormatFromBytes(bytes);
  assert.ok(detected);
  assert.equal(detected.format, 'wav');
  assert.equal(detected.mimeType, 'audio/wav');
  assert.equal(bytes.length, 44 + samples.length * 2);
});
