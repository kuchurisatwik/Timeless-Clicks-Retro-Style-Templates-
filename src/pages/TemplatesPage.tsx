import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Heart, Zap, Settings, Sparkles } from 'lucide-react';
import SettingsModal from '../components/SettingsModal';
import AutoModePickerModal from '../components/AutoModePickerModal';
import InboxModal from '../components/InboxModal';
import { templateCategories, getCategoryIcon, AI_OPTIMIZED } from '../data/templateData';
import { BRAND } from '../brand';

const A4_RATIO = '794 / 1123';

// Curated featured templates — real IDs drawn from templateData (no placeholders).
const FEATURED_IDS = ['template_12', 'template_01', 'template_38', 'template_50'];

const NAMED_CATEGORIES = templateCategories.filter(c => c.name !== 'All Templates');

const prettyName = (id: string) => id.replace('_', ' ').replace(/\b\w/g, l => l.toUpperCase());
const categoryOf = (id: string) => NAMED_CATEGORIES.find(c => c.templates.includes(id))?.name || 'Premium Layout';

// ── Inline icons (keeps us independent of the pinned lucide version) ──
const IconHome = () => (<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 9.5 12 3l9 6.5"/><path d="M5 10v10h14V10"/></svg>);
const IconGrid = () => (<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>);
const IconImage = () => (<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>);
const IconSearch = () => (<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>);
const IconArrow = () => (<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>);

// ─────────────────────────────────────────────────────────
// Template card (memoized) — portrait preview, name, category
// ─────────────────────────────────────────────────────────
interface CardProps {
  id: string;
  isFavorite: boolean;
  onOpen: (id: string) => void;
  onToggleFav: (e: React.MouseEvent, id: string) => void;
}
const TemplateCard = React.memo(({ id, isFavorite, onOpen, onToggleFav }: CardProps) => {
  const isAI = AI_OPTIMIZED.has(id);
  return (
    <div className="tc-card" onClick={() => onOpen(id)} style={{
      background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: '16px',
      overflow: 'hidden', cursor: 'pointer', display: 'flex', flexDirection: 'column',
    }}>
      <div style={{ position: 'relative', width: '100%', aspectRatio: A4_RATIO, background: 'var(--color-beige)', overflow: 'hidden' }}>
        <img src={`./previews/${id}.webp`} alt={prettyName(id)} loading="lazy" decoding="async"
          style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'top center', display: 'block' }} />
        {isAI && (
          <div style={{ position: 'absolute', top: '8px', left: '8px', background: 'var(--color-champagne)', color: '#fff', padding: '3px 8px', borderRadius: '12px', fontSize: '0.62rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '3px', letterSpacing: '0.02em' }}>
            <Sparkles size={10} /> AI
          </div>
        )}
        <button aria-label="Toggle favorite" onClick={(e) => onToggleFav(e, id)}
          style={{ position: 'absolute', top: '6px', right: '6px', width: '32px', height: '32px', borderRadius: '50%', border: 'none', background: 'rgba(255,255,255,0.85)', color: isFavorite ? 'var(--color-primary)' : 'var(--color-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', backdropFilter: 'blur(4px)' }}>
          <Heart size={16} fill={isFavorite ? 'var(--color-primary)' : 'none'} />
        </button>
      </div>
      <div style={{ padding: '10px 12px' }}>
        <div style={{ fontSize: '0.86rem', fontWeight: 600, color: 'var(--color-text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{prettyName(id)}</div>
        <div style={{ fontSize: '0.72rem', color: 'var(--color-muted)', marginTop: '2px' }}>{categoryOf(id)}</div>
      </div>
    </div>
  );
});

const TemplatesPage: React.FC = () => {
  const navigate = useNavigate();

  const [view, setView] = useState<'home' | 'gallery'>('home');
  const [activeCategory, setActiveCategory] = useState('All Templates');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isInboxOpen, setIsInboxOpen] = useState(false);
  const [isAutoOpen, setIsAutoOpen] = useState(false);

  const [favorites, setFavorites] = useState<Set<string>>(() => {
    try { const s = localStorage.getItem(BRAND.favoritesKey); return s ? new Set(JSON.parse(s)) : new Set(); }
    catch { return new Set(); }
  });
  useEffect(() => { localStorage.setItem(BRAND.favoritesKey, JSON.stringify(Array.from(favorites))); }, [favorites]);

  const [recents, setRecents] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem(BRAND.recentKey) || '[]'); } catch { return []; }
  });

  const openEditor = useCallback((id: string) => {
    setRecents(prev => {
      const next = [id, ...prev.filter(p => p !== id)].slice(0, 10);
      localStorage.setItem(BRAND.recentKey, JSON.stringify(next));
      return next;
    });
    navigate(`/editor/${id}`);
  }, [navigate]);

  const toggleFavorite = useCallback((e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setFavorites(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);

  const openCategory = useCallback((name: string) => {
    setActiveCategory(name); setFavoritesOnly(false); setSearch(''); setView('gallery');
  }, []);

  const galleryTemplates = useMemo(() => {
    let base: string[];
    if (favoritesOnly) base = Array.from(favorites).sort();
    else base = templateCategories.find(c => c.name === activeCategory)?.templates || templateCategories[0].templates;
    const q = search.trim().toLowerCase();
    if (q) base = base.filter(id => prettyName(id).toLowerCase().includes(q) || categoryOf(id).toLowerCase().includes(q) || id.includes(q));
    return base;
  }, [favoritesOnly, favorites, activeCategory, search]);

  const activeNav = view === 'home' ? 'home' : (favoritesOnly ? 'favorites' : 'templates');

  const navItems = [
    { key: 'home', label: 'Home', icon: <IconHome />, onClick: () => setView('home') },
    { key: 'templates', label: 'Templates', icon: <IconGrid />, onClick: () => { setFavoritesOnly(false); setActiveCategory('All Templates'); setView('gallery'); } },
    { key: 'favorites', label: 'Favorites', icon: <Heart size={22} />, onClick: () => { setFavoritesOnly(true); setView('gallery'); } },
    { key: 'inbox', label: 'Inbox', icon: <IconImage />, onClick: () => setIsInboxOpen(true) },
    { key: 'settings', label: 'Settings', icon: <Settings size={22} />, onClick: () => setIsSettingsOpen(true) },
  ];

  return (
    <div style={{ height: '100dvh', display: 'flex', flexDirection: 'column', background: 'var(--color-bg)', color: 'var(--color-text)', overflow: 'hidden' }}>
      <style>{`
        .tc-card { transition: transform 0.2s ease, box-shadow 0.2s ease; }
        .tc-card:hover { transform: translateY(-3px); box-shadow: 0 12px 28px rgba(40,36,34,0.12); border-color: var(--color-champagne) !important; }
        .tc-chip { transition: all 0.18s ease; }
        .tc-catcard { transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease; }
        .tc-catcard:hover { transform: translateY(-2px); box-shadow: 0 10px 22px rgba(40,36,34,0.08); border-color: var(--color-champagne); }
        .tc-scroll-x { overflow-x: auto; scrollbar-width: none; -ms-overflow-style: none; }
        .tc-scroll-x::-webkit-scrollbar { display: none; }
      `}</style>

      {/* ───────────── Scrollable content ───────────── */}
      <main style={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', WebkitOverflowScrolling: 'touch' }} className="hide-scrollbar">
        <div style={{ maxWidth: '960px', margin: '0 auto', padding: '0 16px 110px', paddingTop: 'calc(16px + env(safe-area-inset-top))' }}>

          {/* ── Header ── */}
          <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 0 10px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div style={{ width: '38px', height: '38px', borderRadius: '11px', background: 'var(--color-primary)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: "'Clash Display','Inter',sans-serif", fontWeight: 600, fontSize: '1.1rem', boxShadow: '0 4px 12px rgba(118,47,67,0.25)' }}>
                {BRAND.name.charAt(0)}
              </div>
              <h1 className="logo-title" style={{ margin: 0, fontSize: '1.4rem' }}>{BRAND.name}</h1>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <button onClick={() => setIsAutoOpen(true)} title="Auto Mode" style={{ display: 'flex', alignItems: 'center', gap: '6px', background: 'transparent', border: '1px solid var(--color-border)', color: 'var(--color-muted)', borderRadius: '20px', padding: '7px 13px', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer' }}>
                <Zap size={15} /> <span className="hide-on-mobile">Auto Mode</span>
              </button>
              <button onClick={() => setIsSettingsOpen(true)} aria-label="Settings" style={{ width: '38px', height: '38px', borderRadius: '50%', border: '1px solid var(--color-border)', background: 'var(--color-surface)', color: 'var(--color-text)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                <Settings size={18} />
              </button>
            </div>
          </header>

          {view === 'home' ? (
            <>
              {/* ── Categories ── */}
              <section style={{ marginTop: '18px' }}>
                <SectionHeading title="Browse by Category" />
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '12px', marginTop: '14px' }}>
                  {NAMED_CATEGORIES.map(cat => (
                    <button key={cat.name} className="tc-catcard" onClick={() => openCategory(cat.name)}
                      style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, overflow: 'hidden', background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: '16px', padding: '13px', cursor: 'pointer', textAlign: 'left' }}>
                      <div style={{ width: '40px', height: '40px', borderRadius: '12px', background: 'var(--color-beige)', color: 'var(--color-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        {getCategoryIcon(cat.name)}
                      </div>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--color-text)', lineHeight: 1.2, wordBreak: 'break-word' }}>{cat.name}</div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--color-muted)', marginTop: '2px' }}>{cat.templates.length} templates</div>
                      </div>
                    </button>
                  ))}
                </div>
              </section>

              {/* ── Recently Used ── */}
              {recents.length > 0 && (
                <section style={{ marginTop: '26px' }}>
                  <SectionHeading title="Recently Used" />
                  <div className="tc-scroll-x" style={{ display: 'flex', gap: '12px', marginTop: '14px', paddingBottom: '4px' }}>
                    {recents.map(id => (
                      <div key={id} onClick={() => openEditor(id)} style={{ flexShrink: 0, width: '108px', cursor: 'pointer' }}>
                        <div style={{ width: '100%', aspectRatio: A4_RATIO, borderRadius: '12px', overflow: 'hidden', border: '1px solid var(--color-border)', background: 'var(--color-beige)' }}>
                          <img src={`./previews/${id}.webp`} alt={prettyName(id)} loading="lazy" decoding="async" style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'top center', display: 'block' }} />
                        </div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--color-muted)', marginTop: '6px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{prettyName(id)}</div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* ── Featured Templates ── */}
              <section style={{ marginTop: '26px' }}>
                <SectionHeading title="Featured Templates" actionLabel="View All" onAction={() => { setFavoritesOnly(false); setActiveCategory('All Templates'); setView('gallery'); }} />
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: '14px', marginTop: '14px' }}>
                  {FEATURED_IDS.map(id => (
                    <TemplateCard key={id} id={id} isFavorite={favorites.has(id)} onOpen={openEditor} onToggleFav={toggleFavorite} />
                  ))}
                </div>
              </section>
            </>
          ) : (
            <>
              {/* ── Gallery ── */}
              <section style={{ marginTop: '6px' }}>
                <h2 className="heading-font" style={{ margin: '4px 0 12px', fontSize: '1.5rem', fontWeight: 600 }}>
                  {favoritesOnly ? 'Favorites' : 'All Templates'}
                </h2>

                {/* Search */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: '12px', padding: '10px 12px', color: 'var(--color-muted)' }}>
                  <IconSearch />
                  <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search templates…"
                    style={{ flex: 1, border: 'none', outline: 'none', background: 'transparent', color: 'var(--color-text)', fontSize: '0.9rem' }} />
                </div>

                {/* Category chips (hidden in favorites view) */}
                {!favoritesOnly && (
                  <div className="tc-scroll-x" style={{ display: 'flex', gap: '8px', marginTop: '12px', paddingBottom: '4px' }}>
                    {templateCategories.map(cat => {
                      const isActive = activeCategory === cat.name;
                      return (
                        <button key={cat.name} className="tc-chip" onClick={() => setActiveCategory(cat.name)}
                          style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 13px', borderRadius: '20px', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer',
                            background: isActive ? 'var(--color-primary)' : 'var(--color-surface)',
                            color: isActive ? '#fff' : 'var(--color-muted)',
                            border: `1px solid ${isActive ? 'var(--color-primary)' : 'var(--color-border)'}` }}>
                          {getCategoryIcon(cat.name)}
                          <span>{cat.name}</span>
                          <span style={{ background: isActive ? 'rgba(255,255,255,0.2)' : 'var(--color-beige)', color: isActive ? '#fff' : 'var(--color-muted)', padding: '1px 7px', borderRadius: '10px', fontSize: '0.68rem' }}>{cat.templates.length}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                <div style={{ fontSize: '0.76rem', color: 'var(--color-muted)', margin: '14px 2px 10px' }}>
                  {galleryTemplates.length} {galleryTemplates.length === 1 ? 'template' : 'templates'}
                </div>

                {galleryTemplates.length === 0 ? (
                  <div style={{ textAlign: 'center', color: 'var(--color-muted)', padding: '48px 16px', background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: '16px' }}>
                    {favoritesOnly ? 'No favorites yet. Tap the heart on any template to save it here.' : 'No templates match your search.'}
                  </div>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: '14px' }}>
                    {galleryTemplates.map(id => (
                      <TemplateCard key={id} id={id} isFavorite={favorites.has(id)} onOpen={openEditor} onToggleFav={toggleFavorite} />
                    ))}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </main>

      {/* ───────────── Bottom navigation ───────────── */}
      <nav style={{ flexShrink: 0, display: 'flex', alignItems: 'stretch', justifyContent: 'space-around', background: 'var(--color-surface)', borderTop: '1px solid var(--color-border)', paddingBottom: 'env(safe-area-inset-bottom)', boxShadow: '0 -4px 20px rgba(40,36,34,0.06)' }}>
        {navItems.map(item => {
          const active = activeNav === item.key;
          return (
            <button key={item.key} onClick={item.onClick}
              style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '3px', padding: '9px 4px', border: 'none', background: 'transparent', color: active ? 'var(--color-primary)' : 'var(--color-muted)', cursor: 'pointer', fontWeight: active ? 700 : 500 }}>
              {item.icon}
              <span style={{ fontSize: '0.64rem' }}>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <SettingsModal isOpen={isSettingsOpen} onClose={() => setIsSettingsOpen(false)} />
      <AutoModePickerModal isOpen={isAutoOpen} onClose={() => setIsAutoOpen(false)} />
      {isInboxOpen && (
        <InboxModal
          onClose={() => setIsInboxOpen(false)}
          onSelectPhoto={() => setIsInboxOpen(false)}
          onUploadFromDevice={() => setIsInboxOpen(false)}
        />
      )}
    </div>
  );
};

// Section heading with optional "View All" action
const SectionHeading: React.FC<{ title: string; actionLabel?: string; onAction?: () => void }> = ({ title, actionLabel, onAction }) => (
  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
    <h3 className="heading-font" style={{ margin: 0, fontSize: '1.15rem', fontWeight: 600, color: 'var(--color-text)' }}>{title}</h3>
    {actionLabel && (
      <button onClick={onAction} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', background: 'transparent', border: 'none', color: 'var(--color-primary)', fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer' }}>
        {actionLabel} <IconArrow />
      </button>
    )}
  </div>
);

export default TemplatesPage;
