import React, { useEffect, useState, useRef } from 'react';
import { motion } from 'framer-motion';
import { Camera, X } from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { Camera as CapCamera, CameraResultType, CameraSource } from '@capacitor/camera';
import { fetchPhotos, subscribeToPhotoChanges, getDisplayUrl } from '../services/photoService';

const IconAddPhoto: React.FC<{ size?: number }> = ({ size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 15V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h9" />
    <circle cx="8.5" cy="8.5" r="1.5" />
    <path d="M21 15l-4-4L7 21" />
    <line x1="19" y1="16" x2="19" y2="22" />
    <line x1="16" y1="19" x2="22" y2="19" />
  </svg>
);

interface InboxModalProps {
  onClose: () => void;
  onSelectPhoto: (photoUrl: string) => void;
  // Optional legacy callback; the modal now opens the device camera / picker itself.
  onUploadFromDevice?: () => void;
}

const InboxModal: React.FC<InboxModalProps> = ({ onClose, onSelectPhoto }) => {
  const [photos, setPhotos] = useState<string[]>([]);
  const [devicePhotos, setDevicePhotos] = useState<string[]>([]); // taken/picked this session (data URLs)
  const [loading, setLoading] = useState(true);
  const cleanupRef = useRef<(() => void) | null>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const deviceInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetchPhotos().then(p => { setPhotos(p); setLoading(false); }).catch(() => setLoading(false));
    cleanupRef.current = subscribeToPhotoChanges((updatedPhotos) => setPhotos(updatedPhotos));
    return () => { if (cleanupRef.current) cleanupRef.current(); };
  }, []);

  const addPhoto = (url: string) => {
    if (url) setDevicePhotos(prev => (prev.includes(url) ? prev : [url, ...prev]));
  };

  // Gallery picker (and web camera fallback): each file becomes a data URL in the grid.
  const handleFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    files.forEach(file => {
      const reader = new FileReader();
      reader.onload = ev => addPhoto(ev.target?.result as string);
      reader.readAsDataURL(file);
    });
    e.target.value = '';
  };

  // Take Photo: native in-app camera via @capacitor/camera; on web/desktop fall back
  // to the capture file input. The plugin requests the CAMERA permission the first time.
  const takePhoto = async () => {
    if (!Capacitor.isNativePlatform()) { cameraInputRef.current?.click(); return; }
    try {
      const photo = await CapCamera.getPhoto({
        source: CameraSource.Camera,
        resultType: CameraResultType.DataUrl,
        quality: 90,
        correctOrientation: true,
      });
      if (photo.dataUrl) addPhoto(photo.dataUrl);
    } catch {
      // user cancelled or denied permission — nothing to do
    }
  };

  const total = devicePhotos.length + photos.length;

  const PhotoCard: React.FC<{ src: string }> = ({ src }) => (
    <div onClick={() => onSelectPhoto(src)} className="inbox-photo-card"
      style={{ aspectRatio: '1', borderRadius: '12px', overflow: 'hidden', cursor: 'pointer', position: 'relative', border: '1px solid var(--color-border)', backgroundColor: 'var(--color-beige)' }}>
      <img src={src} alt="photo" loading="lazy" decoding="async" style={{ width: '100%', height: '100%', objectFit: 'cover', transition: 'transform 0.3s ease' }} />
      <div className="hover-overlay" style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(118,47,67,0.35)', opacity: 0, transition: 'opacity 0.2s ease', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <span style={{ backgroundColor: 'var(--color-primary)', color: '#fff', padding: '6px 12px', borderRadius: '20px', fontSize: '0.8rem', fontWeight: 700, boxShadow: '0 4px 12px rgba(118,47,67,0.4)' }}>Use Photo</span>
      </div>
    </div>
  );

  return (
    <div style={{
      position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
      backgroundColor: 'rgba(40,36,34,0.45)', backdropFilter: 'blur(6px)',
      zIndex: 10000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px',
    }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      {/* Web/desktop camera fallback (native uses @capacitor/camera instead) */}
      <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" onChange={handleFiles} style={{ display: 'none' }} />
      {/* Native photo picker — shows all device photos, allows multi-select */}
      <input ref={deviceInputRef} type="file" accept="image/*" multiple onChange={handleFiles} style={{ display: 'none' }} />

      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        style={{
          width: '100%', maxWidth: '800px', height: '80vh', maxHeight: '800px',
          backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-border)',
          borderRadius: '24px', boxShadow: '0 25px 60px rgba(40,36,34,0.25)',
          display: 'flex', flexDirection: 'column', overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div style={{ padding: '20px 24px', borderBottom: '1px solid var(--color-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{ width: '40px', height: '40px', borderRadius: '12px', backgroundColor: 'var(--color-beige)', color: 'var(--color-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Camera size={20} />
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: '1.2rem', color: 'var(--color-text)' }} className="heading-font">Photos</h2>
              <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: 'var(--color-muted)' }}>Take a photo or pick from your gallery</p>
            </div>
          </div>
          <button onClick={onClose} aria-label="Close" style={{ background: 'var(--color-beige)', border: 'none', borderRadius: '50%', width: '36px', height: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-muted)', cursor: 'pointer' }}>
            <X size={18} />
          </button>
        </div>

        {/* Content */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '24px' }} className="hide-scrollbar">
          {loading && total === 0 ? (
            <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-muted)' }}>Loading photos...</div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: '16px' }}>
              {/* Take Photo tile (primary) */}
              <button onClick={takePhoto}
                style={{ aspectRatio: '1', borderRadius: '12px', border: 'none', background: 'var(--color-primary)', color: '#fff', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '8px', fontWeight: 600 }}>
                <Camera size={28} />
                <span style={{ fontSize: '0.8rem', textAlign: 'center' }}>Take Photo</span>
              </button>
              {/* Choose from gallery tile */}
              <button onClick={() => deviceInputRef.current?.click()}
                style={{ aspectRatio: '1', borderRadius: '12px', border: '2px dashed var(--color-champagne)', background: 'var(--color-beige)', color: 'var(--color-primary)', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '8px', fontWeight: 600 }}>
                <IconAddPhoto size={28} />
                <span style={{ fontSize: '0.8rem', textAlign: 'center' }}>Choose from Phone</span>
              </button>
              {devicePhotos.map((src, i) => <PhotoCard key={`d${i}`} src={src} />)}
              {photos.map((url, i) => <PhotoCard key={`p${i}`} src={getDisplayUrl(url)} />)}
            </div>
          )}

          {!loading && total === 0 && (
            <div style={{ marginTop: '18px', textAlign: 'center', color: 'var(--color-muted)', fontSize: '0.85rem', lineHeight: 1.5 }}>
              Tap <strong style={{ color: 'var(--color-primary)' }}>Take Photo</strong> to use your camera, or <strong style={{ color: 'var(--color-primary)' }}>Choose from Phone</strong> to pick from your gallery.
            </div>
          )}
        </div>

        {/* Footer */}
        <div style={{ padding: '16px 24px', borderTop: '1px solid var(--color-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', backgroundColor: 'var(--color-beige)' }}>
          <span style={{ fontSize: '0.85rem', color: 'var(--color-muted)', whiteSpace: 'nowrap' }}>{total} {total === 1 ? 'photo' : 'photos'}</span>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button onClick={takePhoto} style={{ display: 'flex', alignItems: 'center', gap: '6px', backgroundColor: 'var(--color-primary)', border: 'none', color: '#fff', padding: '10px 14px', borderRadius: '8px', cursor: 'pointer', fontSize: '0.88rem', fontWeight: 600 }}>
              <Camera size={16} />
              Take Photo
            </button>
            <button onClick={() => deviceInputRef.current?.click()} style={{ display: 'flex', alignItems: 'center', gap: '6px', backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-border)', color: 'var(--color-text)', padding: '10px 14px', borderRadius: '8px', cursor: 'pointer', fontSize: '0.88rem', fontWeight: 600 }}>
              <IconAddPhoto size={16} />
              Choose
            </button>
          </div>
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
