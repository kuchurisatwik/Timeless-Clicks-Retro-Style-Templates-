import React, { useEffect, useState, useRef } from 'react';
import { motion } from 'framer-motion';
import { Camera, X, Upload } from 'lucide-react';
import { fetchPhotos, subscribeToPhotoChanges, getDisplayUrl } from '../services/photoService';

interface InboxModalProps {
  onClose: () => void;
  onSelectPhoto: (photoUrl: string) => void;
  onUploadFromDevice: () => void;
}

const InboxModal: React.FC<InboxModalProps> = ({ onClose, onSelectPhoto, onUploadFromDevice }) => {
  const [photos, setPhotos] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const cleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    fetchPhotos().then(p => { setPhotos(p); setLoading(false); }).catch(() => setLoading(false));
    cleanupRef.current = subscribeToPhotoChanges((updatedPhotos) => {
      setPhotos(updatedPhotos);
    });
    return () => {
      if (cleanupRef.current) cleanupRef.current();
    };
  }, []);

  return (
    <div style={{
      position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
      backgroundColor: 'rgba(40,36,34,0.45)',
      backdropFilter: 'blur(6px)',
      zIndex: 10000,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: '20px',
    }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        style={{
          width: '100%', maxWidth: '800px', height: '80vh', maxHeight: '800px',
          backgroundColor: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
          borderRadius: '24px',
          boxShadow: '0 25px 60px rgba(40,36,34,0.25)',
          display: 'flex', flexDirection: 'column', overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div style={{
          padding: '20px 24px',
          borderBottom: '1px solid var(--color-border)',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{
              width: '40px', height: '40px', borderRadius: '12px',
              backgroundColor: 'var(--color-beige)', color: 'var(--color-primary)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              <Camera size={20} />
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: '1.2rem', color: 'var(--color-text)' }} className="heading-font">Camera Inbox</h2>
              <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: 'var(--color-muted)' }}>Your Photo Library</p>
            </div>
          </div>
          <button onClick={onClose} aria-label="Close" style={{
            background: 'var(--color-beige)', border: 'none', borderRadius: '50%',
            width: '36px', height: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: 'var(--color-muted)', cursor: 'pointer',
          }}>
            <X size={18} />
          </button>
        </div>

        {/* Content */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '24px' }} className="hide-scrollbar">
          {loading ? (
            <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-muted)' }}>
              Loading photos...
            </div>
          ) : photos.length === 0 ? (
            <div style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'var(--color-muted)', gap: '16px' }}>
              <Camera size={48} opacity={0.3} />
              <p>No photos found.</p>
              <p style={{ fontSize: '0.85rem', maxWidth: '300px', textAlign: 'center' }}>Add images to your <strong>Pictures</strong> folder, or upload from your device.</p>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: '16px' }}>
              {photos.map((url, i) => {
                const displayUrl = getDisplayUrl(url);
                return (
                  <div key={i} onClick={() => onSelectPhoto(displayUrl)} className="inbox-photo-card"
                    style={{ aspectRatio: '1', borderRadius: '12px', overflow: 'hidden', cursor: 'pointer', position: 'relative', border: '1px solid var(--color-border)', backgroundColor: 'var(--color-beige)' }}>
                    <img src={displayUrl} alt={`Photo ${i + 1}`} style={{ width: '100%', height: '100%', objectFit: 'cover', transition: 'transform 0.3s ease' }} />
                    <div className="hover-overlay" style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(118,47,67,0.35)', opacity: 0, transition: 'opacity 0.2s ease', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <span style={{ backgroundColor: 'var(--color-primary)', color: '#fff', padding: '6px 12px', borderRadius: '20px', fontSize: '0.8rem', fontWeight: 700, boxShadow: '0 4px 12px rgba(118,47,67,0.4)' }}>Use Photo</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div style={{
          padding: '16px 24px', borderTop: '1px solid var(--color-border)',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          backgroundColor: 'var(--color-beige)',
        }}>
          <span style={{ fontSize: '0.85rem', color: 'var(--color-muted)' }}>{photos.length} photos in inbox</span>
          <button onClick={onUploadFromDevice} style={{
            display: 'flex', alignItems: 'center', gap: '8px',
            backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-border)',
            color: 'var(--color-text)', padding: '10px 16px', borderRadius: '8px', cursor: 'pointer', fontSize: '0.9rem',
          }}>
            <Upload size={16} />
            Upload from Device
          </button>
        </div>
      </motion.div>
      <style>{`
        .inbox-photo-card:hover img { transform: scale(1.05); }
        .inbox-photo-card:hover .hover-overlay { opacity: 1 !important; }
      `}</style>
    </div>
  );
};

export default InboxModal;
