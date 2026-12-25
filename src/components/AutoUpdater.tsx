import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { DownloadCloud, RefreshCw, X } from 'lucide-react';

export default function AutoUpdater() {
  const [status, setStatus] = useState<string | null>(null);
  const [progress, setProgress] = useState<number>(0);
  const [releaseNotes, setReleaseNotes] = useState<string>('');
  const [version, setVersion] = useState<string>('');

  const isElectron = typeof window !== 'undefined' && !!(window as any).electronAPI?.updater;

  useEffect(() => {
    if (!isElectron) return;

    const cleanup = (window as any).electronAPI.updater.onEvent(({ type, data }: any) => {
      console.log('Updater Event:', type, data);

      switch (type) {
        case 'checking':
          break;
        case 'update-available':
          setStatus('available');
          setVersion(data.version || 'New Version');
          setReleaseNotes(data.releaseNotes || 'Bug fixes and performance improvements.');
          break;
        case 'update-not-available':
          if (status === 'checking') {
            setStatus('not-available');
            setTimeout(() => setStatus(null), 3000);
          }
          break;
        case 'download-progress':
          setStatus('downloading');
          setProgress(Math.round(data.percent));
          break;
        case 'update-downloaded':
          setStatus('downloaded');
          break;
        case 'error':
          console.error('Update error:', data);
          setStatus(null);
          break;
      }
    });

    return cleanup;
  }, [isElectron, status]);

  if (!isElectron || !status || status === 'not-available' || status === 'checking') return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, y: -50, scale: 0.95 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -50, scale: 0.95 }}
        style={{
          position: 'fixed',
          top: '24px',
          right: '24px',
          zIndex: 9999,
          width: '320px',
          background: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
          borderRadius: '16px',
          padding: '20px',
          color: 'var(--color-text)',
          boxShadow: '0 20px 48px rgba(40,36,34,0.22)',
          fontFamily: 'Inter, sans-serif'
        }}
      >
        <button
          onClick={() => setStatus(null)}
          style={{ position: 'absolute', top: '12px', right: '12px', background: 'transparent', border: 'none', color: 'var(--color-muted)', cursor: 'pointer' }}
        >
          <X size={16} />
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '12px' }}>
          <div style={{
            width: '40px', height: '40px', borderRadius: '10px',
            background: 'linear-gradient(135deg, #762F43, #B99A65)',
            display: 'flex', alignItems: 'center', justifyContent: 'center'
          }}>
            {status === 'downloaded' ? <RefreshCw size={20} color="#fff" /> : <DownloadCloud size={20} color="#fff" />}
          </div>
          <div>
            <h4 style={{ margin: 0, fontSize: '1rem', fontWeight: 600 }}>Update Available</h4>
            <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--color-muted)' }}>Version {version}</p>
          </div>
        </div>

        {status === 'available' && (
          <>
            <div style={{
              background: 'var(--color-beige)', borderRadius: '8px', padding: '12px',
              fontSize: '0.85rem', color: 'var(--color-muted)', marginBottom: '16px', maxHeight: '80px', overflowY: 'auto'
            }}>
              <div dangerouslySetInnerHTML={{ __html: releaseNotes.replace(/\\n/g, '<br/>') }} />
            </div>
            <button
              onClick={() => {
                setStatus('downloading');
                (window as any).electronAPI.updater.download();
              }}
              style={{
                width: '100%', padding: '11px', borderRadius: '8px', border: 'none',
                background: 'var(--color-primary)', color: '#fff', fontWeight: 600, cursor: 'pointer',
                transition: 'background 0.2s'
              }}
              onMouseEnter={(e) => e.currentTarget.style.background = 'var(--color-primary-hover)'}
              onMouseLeave={(e) => e.currentTarget.style.background = 'var(--color-primary)'}
            >
              Download Update
            </button>
          </>
        )}

        {status === 'downloading' && (
          <div style={{ marginTop: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', color: 'var(--color-muted)', marginBottom: '8px' }}>
              <span>Downloading...</span>
              <span>{progress}%</span>
            </div>
            <div style={{ width: '100%', height: '6px', background: 'var(--color-beige)', borderRadius: '3px', overflow: 'hidden' }}>
              <div style={{ width: `${progress}%`, height: '100%', background: 'linear-gradient(90deg, #762F43, #B99A65)', transition: 'width 0.2s ease' }} />
            </div>
          </div>
        )}

        {status === 'downloaded' && (
          <div style={{ marginTop: '8px' }}>
            <p style={{ fontSize: '0.85rem', color: 'var(--color-muted)', marginBottom: '16px' }}>
              The update is ready. Restart the application to apply the changes.
            </p>
            <button
              onClick={() => {
                (window as any).electronAPI.updater.install();
              }}
              style={{
                width: '100%', padding: '11px', borderRadius: '8px', border: 'none',
                background: 'var(--color-primary)', color: '#fff',
                fontWeight: 600, cursor: 'pointer',
              }}
            >
              Restart & Install
            </button>
          </div>
        )}
      </motion.div>
    </AnimatePresence>
  );
}
