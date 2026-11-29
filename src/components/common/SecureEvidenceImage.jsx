import React, { useState, useEffect } from 'react';
import { storageService } from '../../services/firebase/storageService.js';
import { getApiUrl } from '../../config/apiConfig.js';
import { ShieldAlert, Image as ImageIcon } from 'lucide-react';

/**
 * Custom React hook for securely resolving and managing the lifecycle of evidence URLs.
 * For Storage paths (private/sensitive evidence), fetches the authenticated blob and creates
 * a local object URL, automatically revoking it when the component unmounts or path changes.
 *
 * @param {string} urlOrPath
 * @returns {{ url: string, loading: boolean, error: Error | null }}
 */
export function useSecureEvidenceUrl(urlOrPath) {
  const [resolvedUrl, setResolvedUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!urlOrPath) {
      setResolvedUrl('');
      setError(null);
      return;
    }

    if (!storageService.isStoragePath(urlOrPath)) {
      setResolvedUrl(urlOrPath.startsWith('/api/') ? getApiUrl(urlOrPath) : urlOrPath);
      setError(null);
      return;
    }

    let isMounted = true;
    let cleanupFn = null;
    setLoading(true);
    setError(null);

    storageService
      .resolveEvidenceUrl(urlOrPath)
      .then(({ url, cleanup }) => {
        if (!isMounted) {
          if (cleanup) cleanup();
          return;
        }
        cleanupFn = cleanup;
        setResolvedUrl(url);
        setLoading(false);
      })
      .catch((err) => {
        if (!isMounted) return;
        console.warn('Secure evidence load notice:', err.message);
        setError(err);
        setLoading(false);
      });

    return () => {
      isMounted = false;
      if (cleanupFn) {
        cleanupFn();
      }
    };
  }, [urlOrPath]);

  return { url: resolvedUrl, loading, error };
}

/**
 * Reusable component for rendering public and private evidence images.
 * Automatically handles authenticated SDK retrieval, temporary object URL lifecycle,
 * and error fallbacks for restricted access.
 */
export const SecureEvidenceImage = ({
  src,
  alt = 'Evidence',
  className = '',
  style = {},
  fallbackMessage = 'Evidence restricted',
  onError,
  ...props
}) => {
  const { url, loading, error } = useSecureEvidenceUrl(src);

  if (loading) {
    return (
      <div
        className={className}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'var(--slate-100, #f1f5f9)',
          color: 'var(--slate-400, #94a3b8)',
          width: '100%',
          height: '100%',
          ...style,
        }}
      >
        <ImageIcon size={20} className="animate-pulse" />
      </div>
    );
  }

  if (error || !url) {
    return (
      <div
        className={className}
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '0.5rem',
          background: 'var(--slate-100, #f1f5f9)',
          color: 'var(--slate-500, #64748b)',
          fontSize: '0.75rem',
          textAlign: 'center',
          width: '100%',
          height: '100%',
          ...style,
        }}
      >
        <ShieldAlert size={18} style={{ color: 'var(--warning-solid, #f59e0b)', marginBottom: '0.25rem' }} />
        <span>{fallbackMessage}</span>
      </div>
    );
  }

  return (
    <img
      src={url}
      alt={alt}
      className={className}
      style={style}
      onError={(e) => {
        if (onError) onError(e);
      }}
      {...props}
    />
  );
};
