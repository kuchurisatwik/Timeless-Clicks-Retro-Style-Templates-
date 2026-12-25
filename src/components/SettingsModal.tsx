import { useState, useEffect, useRef } from 'react';
import { X, Settings, RefreshCw, CheckCircle, Info, Sparkles } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

const GEMINI_MODELS = ['gemini-3.0-flash', 'gemini-2.5-flash', 'gemini-3.1-flash-lite', 'gemini-2.5-flash-lite'];

interface Printer {
  name: string;
  isDefault: boolean;
}

const fieldStyle: React.CSSProperties = {
  width: '100%',
  padding: '10px',
  borderRadius: '8px',
  border: '1px solid var(--color-border)',
  background: 'var(--color-surface)',
  color: 'var(--color-text)',
  outline: 'none',
  fontSize: '0.85rem',
};

function PrinterSelect() {
  const [printers, setPrinters] = useState<Printer[]>([]);
  const [selectedPrinter, setSelectedPrinter] = useState<string>('');

  useEffect(() => {
    if ((window as any).electronAPI?.getPrinters) {
      (window as any).electronAPI.getPrinters().then((list: Printer[]) => {
        setPrinters(list);
        const saved = localStorage.getItem('auto_mode_printer');
        if (saved && list.find(p => p.name === saved)) {
          setSelectedPrinter(saved);
        } else {
          const def = list.find(p => p.isDefault);
          if (def) setSelectedPrinter(def.name);
          else if (list.length > 0) setSelectedPrinter(list[0].name);
        }
      }).catch(console.error);
    }
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = e.target.value;
    setSelectedPrinter(val);
    localStorage.setItem('auto_mode_printer', val);
  };

  return (
    <select value={selectedPrinter} onChange={handleChange} style={fieldStyle}>
      {printers.length === 0 && <option value="">Loading printers...</option>}
      {printers.map(p => (
        <option key={p.name} value={p.name}>
          {p.name} {p.isDefault ? '(Default)' : ''}
        </option>
      ))}
    </select>
  );
}

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function SettingsModal({ isOpen, onClose }: SettingsModalProps) {
  const [version, setVersion] = useState<string>('Web Version');
  const [checking, setChecking] = useState(false);
  const [checkResult, setCheckResult] = useState<string | null>(null);
  const resultRef = useRef<string | null>(null);

  // Gemini API configuration (shared with the editor via localStorage)
  const [apiKey, setApiKey] = useState(() => localStorage.getItem('gemini_api_key') || '');
  const [apiModel, setApiModel] = useState(() => localStorage.getItem('gemini_model') || 'gemini-2.5-flash');
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);

  const handleTestApi = async () => {
    if (!apiKey) {
      setTestResult({ ok: false, msg: 'Please enter an API key first.' });
      return;
    }
    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`);
      const data = await res.json();
      if (data.error) {
        setTestResult({ ok: false, msg: `${data.error.message} (${data.error.status})` });
      } else if (data.models) {
        const textModels = data.models
          .map((m: { name: string }) => m.name.replace('models/', ''))
          .filter((name: string) => name.includes('gemini'));
        setTestResult({ ok: true, msg: `API working. ${textModels.length} Gemini models available.` });
      } else {
        setTestResult({ ok: false, msg: 'Unexpected response from Google API.' });
      }
    } catch {
      setTestResult({ ok: false, msg: 'Network error: could not reach Google API. Check internet/adblocker.' });
    } finally {
      setTesting(false);
    }
  };

  const isElectron = typeof window !== 'undefined' && !!(window as any).electronAPI?.updater;

  useEffect(() => {
    if (isElectron && isOpen) {
      (window as any).electronAPI.updater.getVersion().then((v: string) => setVersion(v));
    }
  }, [isOpen, isElectron]);

  useEffect(() => {
    if (!isElectron) return;
    const cleanup = (window as any).electronAPI.updater.onEvent(({ type }: any) => {
      if (type === 'update-available') {
        resultRef.current = 'Update available! Downloading...';
      } else if (type === 'update-not-available') {
        resultRef.current = "It's already up to date.";
      } else if (type === 'error') {
        resultRef.current = "It's already up to date.";
      }
    });
    return cleanup;
  }, [isElectron]);

  const handleCheckUpdates = () => {
    if (isElectron) {
      setChecking(true);
      setCheckResult(null);
      resultRef.current = null;
      (window as any).electronAPI.updater.check();
      setTimeout(() => {
        setChecking(false);
        setCheckResult(resultRef.current || "It's already up to date.");
      }, 10000);
    }
  };

  const cardStyle: React.CSSProperties = {
    background: 'var(--color-beige)',
    borderRadius: '12px',
    padding: '16px',
    marginBottom: '20px',
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(40,36,34,0.45)',
          backdropFilter: 'blur(4px)',
          zIndex: 10000,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          padding: '16px',
        }}
          onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            style={{
              background: 'var(--color-surface)',
              border: '1px solid var(--color-border)',
              borderRadius: '20px',
              width: '100%',
              maxWidth: '420px',
              maxHeight: '90vh',
              overflowY: 'auto',
              padding: '24px',
              color: 'var(--color-text)',
              position: 'relative',
              boxShadow: '0 30px 70px rgba(40,36,34,0.25)',
            }}
          >
            <button onClick={onClose} aria-label="Close" style={{
              position: 'absolute', top: '18px', right: '18px',
              background: 'var(--color-beige)', border: 'none', borderRadius: '50%',
              width: '32px', height: '32px', color: 'var(--color-muted)', cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              <X size={18} />
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '24px' }}>
              <Settings size={24} color="var(--color-primary)" />
              <h2 className="heading-font" style={{ margin: 0, fontSize: '1.25rem', fontWeight: 600 }}>Settings</h2>
            </div>

            {/* ── Gemini API Configuration ── */}
            <div style={{
              background: 'rgba(118,47,67,0.06)',
              border: '1px solid rgba(118,47,67,0.18)',
              borderRadius: '12px',
              padding: '16px',
              marginBottom: '20px',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                <Sparkles size={16} color="var(--color-primary)" />
                <span style={{ fontSize: '0.95rem', fontWeight: 600 }}>AI Director (Gemini)</span>
              </div>
              <p style={{ margin: '0 0 14px', fontSize: '0.75rem', color: 'var(--color-muted)', lineHeight: 1.4 }}>
                Configure your Gemini API key once here. The editor uses it automatically.
              </p>

              <label style={{ fontSize: '0.75rem', color: 'var(--color-muted)', display: 'block', marginBottom: '6px' }}>API Key</label>
              <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
                <input
                  type={showKey ? 'text' : 'password'}
                  placeholder="Enter Gemini API Key..."
                  value={apiKey}
                  onChange={(e) => { setApiKey(e.target.value); localStorage.setItem('gemini_api_key', e.target.value); setTestResult(null); }}
                  style={{ ...fieldStyle, flex: 1 }}
                />
                <button onClick={() => setShowKey(s => !s)} style={{
                  padding: '0 12px', borderRadius: '8px', border: '1px solid var(--color-border)',
                  background: 'var(--color-beige)', color: 'var(--color-muted)', cursor: 'pointer', fontSize: '0.75rem',
                }}>
                  {showKey ? 'Hide' : 'Show'}
                </button>
              </div>

              <label style={{ fontSize: '0.75rem', color: 'var(--color-muted)', display: 'block', marginBottom: '6px' }}>Model</label>
              <select
                value={apiModel}
                onChange={(e) => { setApiModel(e.target.value); localStorage.setItem('gemini_model', e.target.value); }}
                style={{ ...fieldStyle, marginBottom: '12px' }}
              >
                {GEMINI_MODELS.map(m => <option key={m} value={m}>{m}</option>)}
                {!GEMINI_MODELS.includes(apiModel) && apiModel && <option value={apiModel}>{apiModel}</option>}
              </select>

              <button onClick={handleTestApi} disabled={testing} style={{
                width: '100%', padding: '10px', borderRadius: '8px', border: 'none',
                background: 'var(--color-primary)', color: '#fff',
                cursor: testing ? 'not-allowed' : 'pointer', fontWeight: 600, fontSize: '0.85rem',
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', opacity: testing ? 0.7 : 1,
              }}>
                {testing ? <RefreshCw size={16} className="spin" /> : <Sparkles size={16} />}
                {testing ? 'Testing...' : 'Test API'}
              </button>
              {testResult && (
                <div style={{ marginTop: '10px', fontSize: '0.78rem', display: 'flex', alignItems: 'center', gap: '6px', color: testResult.ok ? '#2e7d50' : '#b3261e', lineHeight: 1.4 }}>
                  {testResult.ok ? <CheckCircle size={14} /> : <Info size={14} />}
                  <span>{testResult.msg}</span>
                </div>
              )}
            </div>

            <div style={cardStyle}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: isElectron ? '12px' : 0 }}>
                <span style={{ color: 'var(--color-muted)', fontSize: '0.9rem' }}>App Version</span>
                <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>{version}</span>
              </div>

              {isElectron ? (
                <>
                  <button onClick={handleCheckUpdates} disabled={checking} style={{
                    width: '100%', padding: '10px', borderRadius: '8px',
                    border: '1px solid var(--color-border)', background: 'var(--color-surface)',
                    color: 'var(--color-text)', cursor: checking ? 'not-allowed' : 'pointer',
                    display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '8px',
                  }}>
                    <RefreshCw size={16} className={checking ? 'spin' : ''} />
                    {checking ? 'Checking...' : 'Check for Updates'}
                  </button>
                  {checkResult && (
                    <div style={{ marginTop: '12px', fontSize: '0.8rem', color: 'var(--color-muted)', display: 'flex', alignItems: 'center', gap: '6px', justifyContent: 'center' }}>
                      {checkResult.includes('up to date') ? <CheckCircle size={14} color="#2e7d50" /> : <Info size={14} />}
                      {checkResult}
                    </div>
                  )}
                </>
              ) : (
                <div style={{ fontSize: '0.8rem', color: 'var(--color-muted)', textAlign: 'center', marginTop: '8px' }}>
                  Auto-updates are only available in the desktop app.
                </div>
              )}
            </div>

            {isElectron && (
              <div style={cardStyle}>
                <div style={{ marginBottom: '8px', fontSize: '0.9rem', fontWeight: 600 }}>Auto Mode Printer</div>
                <PrinterSelect />
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
