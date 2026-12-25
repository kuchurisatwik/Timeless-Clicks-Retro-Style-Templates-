import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Zap, Sparkles } from 'lucide-react';
import { templateCategories, getCategoryIcon, AI_OPTIMIZED } from '../data/templateData';

interface AutoModePickerModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const AutoModePickerModal: React.FC<AutoModePickerModalProps> = ({ isOpen, onClose }) => {
  const navigate = useNavigate();
  const [activeCategory, setActiveCategory] = useState('All Templates');

  const activeTemplates = templateCategories.find(c => c.name === activeCategory)?.templates || templateCategories[0].templates;

  const handleSelectTemplate = (templateId: string) => {
    localStorage.setItem('auto_mode_template', templateId);
    onClose();
    navigate(`/auto/${templateId}`);
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          style={{
            position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
            backgroundColor: 'rgba(40,36,34,0.5)',
            backdropFilter: 'blur(6px)',
            zIndex: 10000,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            padding: '20px',
          }}
          onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 30 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 30 }}
            transition={{ type: 'spring', bounce: 0.2, duration: 0.5 }}
            style={{
              width: '100%', maxWidth: '1100px', height: '85vh', maxHeight: '900px',
              background: 'var(--color-surface)',
              border: '1px solid var(--color-border)',
              borderRadius: '24px',
              boxShadow: '0 30px 80px rgba(40,36,34,0.3)',
              display: 'flex', flexDirection: 'column', overflow: 'hidden',
            }}
          >
            {/* Header */}
            <div style={{
              padding: '20px 24px',
              borderBottom: '1px solid var(--color-border)',
              display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0,
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                <div style={{
                  width: '44px', height: '44px', borderRadius: '14px',
                  background: 'var(--color-beige)', color: 'var(--color-primary)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                  <Zap size={22} />
                </div>
                <div>
                  <h2 style={{ margin: 0, fontSize: '1.35rem', color: 'var(--color-text)', fontWeight: 700 }} className="heading-font">Auto Mode</h2>
                  <p style={{ margin: '2px 0 0', fontSize: '0.85rem', color: 'var(--color-muted)', fontWeight: 500 }}>Select a template for one-click printing</p>
                </div>
              </div>
              <button onClick={onClose} aria-label="Close" style={{
                background: 'var(--color-beige)', border: 'none', borderRadius: '50%',
                width: '40px', height: '40px', display: 'flex', alignItems: 'center', justifyContent: 'center',
                color: 'var(--color-muted)', cursor: 'pointer',
              }}>
                <X size={20} />
              </button>
            </div>

            {/* Category Tabs */}
            <div style={{
              padding: '14px 24px', display: 'flex', gap: '8px', flexWrap: 'wrap', flexShrink: 0,
              borderBottom: '1px solid var(--color-border)',
            }}>
              {templateCategories.map(cat => {
                const isActive = activeCategory === cat.name;
                return (
                  <button key={cat.name} onClick={() => setActiveCategory(cat.name)}
                    style={{
                      display: 'flex', alignItems: 'center', gap: '6px',
                      background: isActive ? 'var(--color-primary)' : 'var(--color-surface)',
                      color: isActive ? '#fff' : 'var(--color-muted)',
                      border: `1px solid ${isActive ? 'var(--color-primary)' : 'var(--color-border)'}`,
                      padding: '8px 14px', borderRadius: '24px', fontSize: '0.82rem', cursor: 'pointer',
                      fontWeight: isActive ? 600 : 500, outline: 'none',
                    }}>
                    {getCategoryIcon(cat.name)}
                    <span>{cat.name}</span>
                    <span style={{ background: isActive ? 'rgba(255,255,255,0.2)' : 'var(--color-beige)', padding: '1px 6px', borderRadius: '10px', fontSize: '0.7rem' }}>{cat.templates.length}</span>
                  </button>
                );
              })}
            </div>

            {/* Template Grid */}
            <div style={{ flex: 1, overflowY: 'auto', padding: '20px 24px' }} className="hide-scrollbar">
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: '18px' }}>
                {activeTemplates.map((id) => {
                  const isAI = AI_OPTIMIZED.has(id);
                  return (
                    <motion.div key={id} whileHover={{ scale: 1.03, y: -4 }} whileTap={{ scale: 0.97 }} onClick={() => handleSelectTemplate(id)}
                      className="auto-pick-card"
                      style={{
                        borderRadius: '16px', overflow: 'hidden', cursor: 'pointer', position: 'relative',
                        border: '1px solid var(--color-border)', background: 'var(--color-surface)',
                        boxShadow: '0 8px 20px rgba(40,36,34,0.08)', display: 'flex', flexDirection: 'column',
                      }}>
                      <div style={{ position: 'relative', aspectRatio: '794 / 1123', background: 'var(--color-beige)' }}>
                        <img src={`./previews/${id}.webp`} alt={`${id} preview`} loading="lazy" decoding="async"
                          style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'top center', display: 'block' }} />
                        {isAI && (
                          <div style={{ position: 'absolute', top: '10px', left: '10px', background: 'var(--color-champagne)', color: '#fff', padding: '4px 10px', borderRadius: '16px', fontSize: '0.7rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '3px' }}>
                            <Sparkles size={10} /> AI
                          </div>
                        )}
                        <div className="auto-pick-overlay" style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(118,47,67,0.6) 0%, rgba(118,47,67,0.15) 50%, transparent 100%)', opacity: 0, transition: 'opacity 0.25s', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', padding: '16px' }}>
                          <div style={{ background: 'rgba(255,255,255,0.9)', borderRadius: '12px', padding: '9px 14px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', color: 'var(--color-primary)', fontWeight: 700, fontSize: '0.85rem' }}>
                            <Zap size={16} /> Use in Auto Mode
                          </div>
                        </div>
                      </div>
                      <div style={{ padding: '10px 12px' }}>
                        <h4 style={{ margin: 0, fontSize: '0.85rem', fontWeight: 600, color: 'var(--color-text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {id.replace('_', ' ').replace(/\b\w/g, l => l.toUpperCase())}
                        </h4>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            </div>

            {/* Footer */}
            <div style={{
              padding: '14px 24px', borderTop: '1px solid var(--color-border)', background: 'var(--color-beige)',
              display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0,
            }}>
              <span style={{ color: 'var(--color-muted)', fontSize: '0.85rem' }}>{activeTemplates.length} templates available</span>
              <span style={{ color: 'var(--color-muted)', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Zap size={14} color="var(--color-primary)" /> Select a template to start auto-printing
              </span>
            </div>
          </motion.div>

          <style>{`
            .auto-pick-overlay { opacity: 0; transition: opacity 0.25s; }
            .auto-pick-card:hover .auto-pick-overlay { opacity: 1; }
          `}</style>
        </div>
      )}
    </AnimatePresence>
  );
};

export default AutoModePickerModal;
