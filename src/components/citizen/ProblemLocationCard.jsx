import React, { useState, useEffect, useRef, useCallback } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  MapPin,
  Compass,
  Mic,
  MicOff,
  Search,
  Check,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { Button } from '../common/Button';
import { locationService } from '../../services/locationService.js';
import { naturalSpeechService } from '../../services/naturalSpeechService.js';
import { sarvamSpeechService } from '../../services/sarvamSpeechService.js';

// Fix default Leaflet marker icons when bundled with Vite
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

export const ProblemLocationCard = ({
  locationData = null,
  onLocationChange,
  onBack,
  onContinue,
  showNavigation = false,
  disabled = false,
}) => {
  const { t, currentLanguage } = useLanguage();

  const [addressInput, setAddressInput] = useState(locationData?.address || '');
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  const [gpsLoading, setGpsLoading] = useState(false);
  const [geocodeLoading, setGeocodeLoading] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markerRef = useRef(null);
  const debounceTimerRef = useRef(null);
  const abortControllerRef = useRef(null);
  const skipNextAutocompleteRef = useRef(false);

  // Voice recording refs
  const mediaRecorderRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const liveSpeechRef = useRef(null);
  const audioChunksRef = useRef([]);
  const voiceTimeoutRef = useRef(null);

  useEffect(() => {
    if (locationData?.address && !addressInput) {
      skipNextAutocompleteRef.current = true;
      setAddressInput(locationData.address);
    }
  }, [locationData?.address]);

  // Cleanup voice/abort resources on unmount
  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      if (abortControllerRef.current) abortControllerRef.current.abort();
      if (voiceTimeoutRef.current) clearTimeout(voiceTimeoutRef.current);
      if (liveSpeechRef.current) {
        try { liveSpeechRef.current.stop(); } catch (_) {}
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try { mediaRecorderRef.current.stop(); } catch (_) {}
      }
      if (mediaStreamRef.current) {
        try { mediaStreamRef.current.getTracks().forEach((tr) => tr.stop()); } catch (_) {}
      }
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
        markerRef.current = null;
      }
    };
  }, []);

  const hasValidCoords = locationService.validateCoordinates(
    locationData?.latitude,
    locationData?.longitude
  );

  // Initialize / update Leaflet map preview whenever resolved coordinates change
  useEffect(() => {
    if (!hasValidCoords || !mapContainerRef.current) return;

    const lat = Number(locationData.latitude);
    const lng = Number(locationData.longitude);

    if (!mapInstanceRef.current) {
      const map = L.map(mapContainerRef.current, {
        center: [lat, lng],
        zoom: 16,
        scrollWheelZoom: false,
      });

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
      }).addTo(map);

      const marker = L.marker([lat, lng], { draggable: true }).addTo(map);

      marker.on('dragend', async () => {
        const pos = marker.getLatLng();
        await handleMapPinMoved(pos.lat, pos.lng);
      });

      map.on('click', async (e) => {
        marker.setLatLng(e.latlng);
        await handleMapPinMoved(e.latlng.lat, e.latlng.lng);
      });

      mapInstanceRef.current = map;
      markerRef.current = marker;

      setTimeout(() => {
        try { map.invalidateSize(); } catch (_) {}
      }, 100);
    } else {
      mapInstanceRef.current.setView([lat, lng], Math.max(mapInstanceRef.current.getZoom(), 15));
      if (markerRef.current) {
        markerRef.current.setLatLng([lat, lng]);
      }
    }
  }, [hasValidCoords, locationData?.latitude, locationData?.longitude]);

  const handleMapPinMoved = async (newLat, newLng) => {
    setErrorMsg('');
    setGeocodeLoading(true);
    try {
      const updated = await locationService.reverseGeocode(newLat, newLng, {
        locationSource: locationData?.locationSource || 'geocoded',
        language: currentLanguage,
      });
      skipNextAutocompleteRef.current = true;
      setAddressInput(updated.address);
      onLocationChange?.({ ...updated, isLocationConfirmed: false });
      setStatusMsg('Pin adjusted. Please review the updated address and confirm the issue location.');
    } catch (err) {
      setErrorMsg(err.message || 'Could not resolve adjusted map pin.');
    } finally {
      setGeocodeLoading(false);
    }
  };

  // Debounced address autocomplete (respects provider rate limits)
  useEffect(() => {
    if (skipNextAutocompleteRef.current) {
      skipNextAutocompleteRef.current = false;
      return;
    }

    const q = addressInput.trim();
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);

    if (q.length < 4 || q === locationData?.address) {
      setSuggestions([]);
      return;
    }

    debounceTimerRef.current = setTimeout(async () => {
      if (abortControllerRef.current) abortControllerRef.current.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        const results = await locationService.forwardGeocode(q, {
          limit: 5,
          signal: controller.signal,
          language: currentLanguage,
        });
        setSuggestions(results);
        setShowSuggestions(true);
      } catch (err) {
        if (err.name !== 'AbortError') {
          setSuggestions([]);
        }
      }
    }, 650);

    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, [addressInput]);

  const handleUseCurrentLocation = useCallback(async () => {
    setErrorMsg('');
    setStatusMsg('');
    setGpsLoading(true);
    setSuggestions([]);
    setShowSuggestions(false);

    try {
      const pos = await locationService.getCurrentPosition();
      const resolved = await locationService.reverseGeocode(pos.latitude, pos.longitude, {
        accuracy: pos.accuracy,
        locationSource: 'GPS',
        language: currentLanguage,
      });
      skipNextAutocompleteRef.current = true;
      setAddressInput(resolved.address);
      onLocationChange?.({ ...resolved, isLocationConfirmed: false });
      setStatusMsg('GPS coordinates resolved. Please verify on the map and confirm this is the issue site.');
    } catch (err) {
      setErrorMsg(err.message || 'Unable to acquire GPS location.');
    } finally {
      setGpsLoading(false);
    }
  }, [onLocationChange]);

  const handleResolveAddress = useCallback(async (queryText) => {
    const q = (queryText ?? addressInput).trim();
    if (q.length < 3) {
      setErrorMsg('Please enter a full address, landmark, village, or district (at least 3 characters).');
      return;
    }

    setErrorMsg('');
    setStatusMsg('');
    setGeocodeLoading(true);
    setShowSuggestions(false);

    try {
      const results = await locationService.forwardGeocode(q, { limit: 5, language: currentLanguage });
      const best = results[0];
      skipNextAutocompleteRef.current = true;
      setAddressInput(best.address);
      onLocationChange?.({ ...best, isLocationConfirmed: false });
      if (results.length > 1) {
        setSuggestions(results.slice(1));
      } else {
        setSuggestions([]);
      }
      setStatusMsg('Address resolved to coordinates. Adjust the map pin if needed, then confirm.');
    } catch (err) {
      setErrorMsg(err.message || 'Address not found. Please refine the address or try again.');
    } finally {
      setGeocodeLoading(false);
    }
  }, [addressInput, onLocationChange]);

  const handleSelectSuggestion = (item) => {
    skipNextAutocompleteRef.current = true;
    setAddressInput(item.address);
    setSuggestions([]);
    setShowSuggestions(false);
    setErrorMsg('');
    onLocationChange?.({ ...item, isLocationConfirmed: false });
    setStatusMsg('Location selected. Please confirm the issue location below.');
  };

  // Unified Voice-Based Address Entry (used by both Mic icon beside input & Speak Choice button)
  const stopVoiceCapture = useCallback(() => {
    if (voiceTimeoutRef.current) {
      clearTimeout(voiceTimeoutRef.current);
      voiceTimeoutRef.current = null;
    }
    if (liveSpeechRef.current) {
      try { liveSpeechRef.current.stop(); } catch (_) {}
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      try { mediaRecorderRef.current.stop(); } catch (_) {}
    }
  }, []);

  const handleVoiceAddressCapture = useCallback(async () => {
    if (isListening) {
      stopVoiceCapture();
      return;
    }

    setErrorMsg('');
    setStatusMsg('');
    setSuggestions([]);
    setShowSuggestions(false);

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setErrorMsg('Microphone capture is not supported in this browser. Please type the address manually.');
      return;
    }

    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
    } catch (err) {
      const msg =
        err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError'
          ? 'Microphone permission denied. Please allow microphone access or type the address manually.'
          : 'Could not access microphone. Please check your device or type the address manually.';
      setErrorMsg(msg);
      return;
    }

    setIsListening(true);
    setStatusMsg('Listening… Speak the issue address (e.g., "Near Government Hospital, Yercaud, Salem, Tamil Nadu").');
    audioChunksRef.current = [];

    let liveRecognized = '';
    let speechErrorCode = null;

    // Start live Web Speech API when available for fast English interim/final capture
    const liveSession = naturalSpeechService.createLiveBrowserSpeechSession({
      language: currentLanguage,
      onTranscriptUpdate: ({ completeTranscript }) => {
        if (completeTranscript) {
          liveRecognized = completeTranscript;
          skipNextAutocompleteRef.current = true;
          setAddressInput(completeTranscript);
        }
      },
      onError: (errCode) => {
        speechErrorCode = errCode;
      },
    });
    liveSpeechRef.current = liveSession;

    // Record audio simultaneously so Sarvam AI can transcribe Tamil/Indic or fallback cleanly
    let recorder = null;
    if (typeof MediaRecorder !== 'undefined') {
      try {
        recorder = new MediaRecorder(stream);
        mediaRecorderRef.current = recorder;
        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            audioChunksRef.current.push(ev.data);
          }
        };
        recorder.onstop = async () => {
          if (voiceTimeoutRef.current) {
            clearTimeout(voiceTimeoutRef.current);
            voiceTimeoutRef.current = null;
          }
          if (liveSpeechRef.current) {
            try { liveSpeechRef.current.stop(); } catch (_) {}
          }
          if (mediaStreamRef.current) {
            try { mediaStreamRef.current.getTracks().forEach((tr) => tr.stop()); } catch (_) {}
            mediaStreamRef.current = null;
          }

          const browserText = (liveSpeechRef.current?.getAccumulatedTranscript?.() || liveRecognized || '').trim();
          liveSpeechRef.current = null;

          let finalTranscript = browserText;

          // Prefer Sarvam AI for Tamil/non-English or when browser speech recognition was unsupported/empty
          const shouldUseSarvam =
            currentLanguage !== 'en' || !liveSession?.supported || !finalTranscript;

          if (shouldUseSarvam && audioChunksRef.current.length > 0) {
            try {
              const audioBlob = new Blob(audioChunksRef.current, {
                type: recorder.mimeType || 'audio/webm',
              });
              if (audioBlob.size > 0) {
                const sarvamRes = await sarvamSpeechService.transcribeAudio(audioBlob, {
                  language: currentLanguage,
                });
                if (sarvamRes?.transcript && sarvamRes.transcript.trim()) {
                  finalTranscript = sarvamRes.transcript.trim();
                }
              }
            } catch (sarvamErr) {
              if (!finalTranscript) {
                setIsListening(false);
                if (!liveSession?.supported) {
                  setErrorMsg('Browser speech recognition is unavailable and voice transcription failed. Please type the address manually.');
                } else {
                  setErrorMsg(sarvamErr.message || 'Speech recognition failed. Please type the address manually.');
                }
                return;
              }
            }
          }

          setIsListening(false);

          if (!finalTranscript) {
            if (!liveSession?.supported && audioChunksRef.current.length === 0) {
              setErrorMsg('Speech recognition is not supported in this browser. Please type the address manually.');
            } else if (speechErrorCode === 'not-allowed') {
              setErrorMsg('Microphone permission denied. Please type the address manually.');
            } else {
              setErrorMsg('No speech detected. Please speak clearly or type the address manually.');
            }
            return;
          }

          skipNextAutocompleteRef.current = true;
          setAddressInput(finalTranscript);
          setStatusMsg('Speech recognized. Resolving address to coordinates…');
          await handleResolveAddress(finalTranscript);
        };
        recorder.start(250);
      } catch (_) {
        recorder = null;
      }
    }

    // Auto-stop after 5.5 seconds if user doesn't manually click stop
    voiceTimeoutRef.current = setTimeout(() => {
      if (recorder && recorder.state === 'recording') {
        try { recorder.stop(); } catch (_) {}
      } else {
        if (liveSpeechRef.current) {
          const fallbackTxt = (liveSpeechRef.current.getAccumulatedTranscript?.() || liveRecognized || '').trim();
          try { liveSpeechRef.current.stop(); } catch (_) {}
          liveSpeechRef.current = null;
          if (mediaStreamRef.current) {
            try { mediaStreamRef.current.getTracks().forEach((tr) => tr.stop()); } catch (_) {}
            mediaStreamRef.current = null;
          }
          setIsListening(false);
          if (fallbackTxt) {
            skipNextAutocompleteRef.current = true;
            setAddressInput(fallbackTxt);
            handleResolveAddress(fallbackTxt);
          } else {
            setErrorMsg(
              !liveSession?.supported
                ? 'Browser speech recognition is not supported. Please type the address manually.'
                : 'No speech detected. Please type the address manually.'
            );
          }
        }
      }
    }, 5500);
  }, [isListening, currentLanguage, stopVoiceCapture, handleResolveAddress]);

  const handleToggleConfirm = () => {
    if (!hasValidCoords) {
      setErrorMsg('Please resolve a location on the map using GPS, address search, or voice before confirming.');
      return;
    }
    onLocationChange?.({
      ...locationData,
      isLocationConfirmed: !locationData.isLocationConfirmed,
    });
  };

  return (
    <div
      style={{
        background: '#ffffff',
        border: '1px solid #d1fae5',
        borderRadius: '1rem',
        padding: '1.5rem',
        boxShadow: '0 4px 20px rgba(16, 185, 129, 0.08)',
      }}
    >
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', marginBottom: '1rem' }}>
        <div
          style={{
            width: 40,
            height: 40,
            borderRadius: '50%',
            background: 'linear-gradient(135deg,#10b981 0%,#059669 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <MapPin size={20} color="#fff" />
        </div>
        <div>
          <h3 style={{ margin: 0, fontSize: '1.1rem', color: '#065f46', fontWeight: 700 }}>
            {t('review.locationStep', 'Problem Location')}
          </h3>
          <p style={{ margin: 0, fontSize: '0.8rem', color: '#047857' }}>
            {t('review.locationStepSubtitle', 'Use GPS, type an address, or speak the issue location')}
          </p>
        </div>
      </div>

      {/* Warning */}
      <div
        style={{
          display: 'flex',
          gap: '0.65rem',
          padding: '0.75rem',
          background: '#fef3c7',
          border: '1px solid #fde68a',
          borderRadius: '0.5rem',
          marginBottom: '1rem',
          fontSize: '0.83rem',
          color: '#92400e',
        }}
      >
        <AlertCircle size={17} style={{ flexShrink: 0, marginTop: 2 }} />
        <span>
          {t(
            'review.locationConfirmationPrompt',
            'Your current GPS location may differ from the problem site. Resolve and confirm the actual issue location on the map.'
          )}
        </span>
      </div>

      {/* Action Buttons: GPS & Speak Choice */}
      <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
        <Button
          type="button"
          variant="primary"
          onClick={handleUseCurrentLocation}
          disabled={gpsLoading || disabled}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
        >
          {gpsLoading ? <Loader2 size={15} className="animate-spin" /> : <Compass size={15} />}
          {gpsLoading ? 'Acquiring GPS…' : t('review.useCurrentLocation', 'Use Current Location')}
        </Button>

        <Button
          type="button"
          variant="outline"
          onClick={handleVoiceAddressCapture}
          disabled={disabled}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.4rem',
            borderColor: isListening ? '#ef4444' : undefined,
            color: isListening ? '#dc2626' : undefined,
          }}
        >
          {isListening ? <MicOff size={15} /> : <Mic size={15} />}
          {isListening
            ? t('common.listening', 'Listening… (Tap to stop)')
            : t('voice.speakChoice', 'Speak Choice')}
        </Button>
      </div>

      {/* Large Address Input with Microphone & Find on Map */}
      <div style={{ position: 'relative', marginBottom: '1rem' }}>
        <label
          htmlFor="problem-location-address-input"
          style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: '#065f46', marginBottom: '0.35rem' }}
        >
          Issue Address / Landmark
        </label>
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'stretch' }}>
          <textarea
            id="problem-location-address-input"
            rows={2}
            value={addressInput}
            onChange={(e) => {
              setAddressInput(e.target.value);
              setErrorMsg('');
            }}
            placeholder="Enter the issue location, e.g. Near Government Hospital, Yercaud, Salem, Tamil Nadu."
            disabled={disabled}
            style={{
              flex: 1,
              padding: '0.65rem 0.75rem',
              borderRadius: '0.5rem',
              border: '1px solid #a7f3d0',
              fontSize: '0.9rem',
              resize: 'vertical',
              minHeight: '3.25rem',
              background: '#ffffff',
              color: '#0f172a',
            }}
          />
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', flexShrink: 0 }}>
            <button
              type="button"
              onClick={handleVoiceAddressCapture}
              disabled={disabled}
              aria-label="Speak issue address"
              title="Speak issue address"
              style={{
                padding: '0.45rem 0.65rem',
                borderRadius: '0.5rem',
                border: `1px solid ${isListening ? '#ef4444' : '#a7f3d0'}`,
                background: isListening ? '#fef2f2' : '#ecfdf5',
                color: isListening ? '#dc2626' : '#059669',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {isListening ? <MicOff size={17} /> : <Mic size={17} />}
            </button>
            <button
              type="button"
              onClick={() => handleResolveAddress(addressInput)}
              disabled={geocodeLoading || disabled}
              aria-label="Find on Map"
              title="Find address on map"
              style={{
                padding: '0.45rem 0.65rem',
                borderRadius: '0.5rem',
                border: '1px solid #059669',
                background: '#059669',
                color: '#ffffff',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {geocodeLoading ? <Loader2 size={17} className="animate-spin" /> : <Search size={17} />}
            </button>
          </div>
        </div>

        {/* Autocomplete Suggestions Dropdown */}
        {showSuggestions && suggestions.length > 0 && (
          <div
            role="listbox"
            style={{
              position: 'absolute',
              zIndex: 30,
              left: 0,
              right: 0,
              marginTop: '0.25rem',
              background: '#ffffff',
              border: '1px solid #cbd5e1',
              borderRadius: '0.5rem',
              boxShadow: '0 10px 25px rgba(15, 23, 42, 0.12)',
              maxHeight: '220px',
              overflowY: 'auto',
            }}
          >
            {suggestions.map((item, idx) => (
              <button
                key={`${item.latitude}-${item.longitude}-${idx}`}
                type="button"
                role="option"
                onClick={() => handleSelectSuggestion(item)}
                style={{
                  width: '100%',
                  textAlign: 'left',
                  padding: '0.6rem 0.8rem',
                  border: 'none',
                  borderBottom: idx < suggestions.length - 1 ? '1px solid #f1f5f9' : 'none',
                  background: '#ffffff',
                  cursor: 'pointer',
                  fontSize: '0.84rem',
                  color: '#1e293b',
                }}
              >
                <div style={{ fontWeight: 600 }}>{item.address}</div>
                <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                  {[item.village, item.district, item.state].filter(Boolean).join(', ')}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Status / Error Messages */}
      {statusMsg && !errorMsg && (
        <div style={{ fontSize: '0.82rem', color: '#047857', marginBottom: '0.75rem', fontWeight: 500 }}>
          {statusMsg}
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          style={{
            color: '#b91c1c',
            background: '#fef2f2',
            border: '1px solid #fecaca',
            borderRadius: '0.5rem',
            padding: '0.6rem 0.75rem',
            fontSize: '0.84rem',
            marginBottom: '0.85rem',
            display: 'flex',
            gap: '0.5rem',
            alignItems: 'flex-start',
          }}
        >
          <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Map Preview & Resolved Details */}
      {hasValidCoords && (
        <div style={{ marginBottom: '1rem', spaceY: '0.75rem' }}>
          <div
            ref={mapContainerRef}
            aria-label="Issue location map preview"
            style={{
              width: '100%',
              height: '230px',
              borderRadius: '0.65rem',
              border: '1px solid #a7f3d0',
              overflow: 'hidden',
              marginBottom: '0.75rem',
            }}
          />
          <div
            style={{
              background: '#f0fdf4',
              border: '1px solid #bbf7d0',
              borderRadius: '0.5rem',
              padding: '0.75rem',
              fontSize: '0.82rem',
              color: '#14532d',
            }}
          >
            <div style={{ fontWeight: 700, marginBottom: '0.25rem' }}>
              Resolved Location ({locationData.locationSource}) — Drag pin or tap map to adjust
            </div>
            <div style={{ marginBottom: '0.25rem' }}>{locationData.address}</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', fontSize: '0.76rem', color: '#166534' }}>
              <span>Lat: {Number(locationData.latitude).toFixed(5)}</span>
              <span>Lng: {Number(locationData.longitude).toFixed(5)}</span>
              {locationData.district && <span>District: {locationData.district}</span>}
              {locationData.village && <span>Area: {locationData.village}</span>}
              {locationData.state && <span>State: {locationData.state}</span>}
            </div>
          </div>
        </div>
      )}

      {/* Explicit Confirmation Checkbox */}
      <label
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.65rem',
          padding: '0.7rem 0.85rem',
          borderRadius: '0.5rem',
          background: locationData?.isLocationConfirmed ? '#f0fdf4' : '#f8fafc',
          border: locationData?.isLocationConfirmed ? '1px solid #86efac' : '1px solid #e2e8f0',
          cursor: hasValidCoords ? 'pointer' : 'not-allowed',
          marginBottom: showNavigation ? '1rem' : 0,
        }}
      >
        <input
          type="checkbox"
          checked={Boolean(locationData?.isLocationConfirmed)}
          disabled={!hasValidCoords || disabled}
          onChange={handleToggleConfirm}
          style={{ width: 17, height: 17, accentColor: '#10b981' }}
        />
        <span style={{ fontSize: '0.88rem', fontWeight: 600, color: '#1e293b', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
          {locationData?.isLocationConfirmed && <Check size={15} color="#16a34a" />}
          {t('review.confirmLocationLabel', 'Confirm Issue Location')}
        </span>
      </label>

      {showNavigation && (
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem' }}>
          <Button type="button" variant="outline" onClick={onBack} disabled={disabled}>
            {t('common.back', 'Back')}
          </Button>
          <Button
            type="button"
            variant="primary"
            disabled={!hasValidCoords || !locationData?.isLocationConfirmed || disabled}
            onClick={onContinue}
          >
            {t('common.continue', 'Continue')}
          </Button>
        </div>
      )}
    </div>
  );
};

export default ProblemLocationCard;
