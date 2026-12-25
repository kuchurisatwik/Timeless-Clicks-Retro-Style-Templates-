import React, { useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { GoogleGenerativeAI } from '@google/generative-ai';
import html2canvas from 'html2canvas';
import { Capacitor } from '@capacitor/core';
import { injectBrandingOverlay, stripBrandingOverlay } from '../brandingOverlay';
import InboxModal from '../components/InboxModal';
import { motion, AnimatePresence } from 'framer-motion';

// Prioritized fallback model list — tried in order when the primary model hits a 429 rate limit
const FALLBACK_MODELS = [
  'gemini-3.0-flash',
  'gemini-2.5-flash',
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash-lite',
];

// A4 poster dimensions — must match the template .poster-scale-container.
// The editor never changes these; zoom/pan are purely visual transforms.
const POSTER_W = 794;
const POSTER_H = 1123;

const zoomBtnStyle: React.CSSProperties = {
  width: 34, height: 34, border: 'none', borderRadius: '50%',
  background: 'transparent', color: '#fff', cursor: 'pointer',
  display: 'flex', alignItems: 'center', justifyContent: 'center',
  transition: 'background 0.15s',
};

const stepBtn: React.CSSProperties = {
  width: 36, height: 36, borderRadius: 10, border: '1px solid rgba(255,255,255,0.1)',
  background: 'rgba(255,255,255,0.05)', color: '#fff', fontSize: '1.1rem', fontWeight: 700,
  cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
};

const toggleBtn = (active: boolean): React.CSSProperties => ({
  minWidth: 38, height: 36, borderRadius: 10,
  border: '1px solid ' + (active ? 'rgba(118,47,67,0.6)' : 'rgba(255,255,255,0.1)'),
  background: active ? 'rgba(118,47,67,0.2)' : 'rgba(255,255,255,0.05)',
  color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
  padding: '0 8px',
});

// Reusable expandable bottom sheet for the compact editing panels.
// It deliberately has no dimming backdrop so the poster stays visible for live preview.
const BottomSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  icon?: React.ReactNode;
  heightVh?: number;
  children: React.ReactNode;
}> = ({ open, onClose, title, icon, heightVh, children }) => (
  <AnimatePresence>
    {open && (
      <motion.div
        initial={{ y: '110%' }}
        animate={{ y: 0 }}
        exit={{ y: '110%' }}
        transition={{ type: 'spring', damping: 32, stiffness: 320 }}
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          zIndex: 45,
          background: 'rgba(18,12,26,0.97)',
          backdropFilter: 'blur(28px)',
          WebkitBackdropFilter: 'blur(28px)',
          borderTopLeftRadius: '22px',
          borderTopRightRadius: '22px',
          borderTop: '1px solid rgba(255,255,255,0.12)',
          boxShadow: '0 -16px 50px rgba(0,0,0,0.5)',
          padding: '10px 16px calc(16px + env(safe-area-inset-bottom))',
          maxHeight: heightVh ? `${heightVh}vh` : '52vh',
          overflowY: 'auto',
        }}
      >
        <div style={{ width: 40, height: 4, borderRadius: 2, background: 'rgba(255,255,255,0.2)', margin: '2px auto 12px' }} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
          {icon}
          <span className="heading-font" style={{ fontSize: '1rem', fontWeight: 600, color: '#fff' }}>{title}</span>
          <button
            onClick={onClose}
            aria-label="Close panel"
            style={{
              marginLeft: 'auto', background: 'rgba(255,255,255,0.06)', border: 'none',
              borderRadius: '50%', width: 30, height: 30, color: '#aaa', cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>
        {children}
      </motion.div>
    )}
  </AnimatePresence>
);

const EditorPage: React.FC = () => {
  const { templateId } = useParams<{ templateId: string }>();
  const navigate = useNavigate();
  
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const selectedElementRef = useRef<HTMLElement | null>(null);
  
  const [aiPrompt, setAiPrompt] = useState("");
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [showInboxModal, setShowInboxModal] = useState(false);
  const [isMobile, setIsMobile] = useState(typeof window !== 'undefined' ? window.innerWidth <= 768 : false);

  // Which compact editing panel is expanded. 'none' keeps the poster unobstructed.
  const [activePanel, setActivePanel] = useState<'none' | 'type' | 'color' | 'ai'>('none');

  // ── Zoom & pan state (shared by the on-screen controls AND touch gestures) ──
  const MIN_ZOOM = 0.1;
  const MAX_ZOOM = 4;
  const [zoom, setZoom] = useState(0.4);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isGesturing, setIsGesturing] = useState(false);
  const zoomRef = useRef(0.4);
  const panRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const workspaceRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const gestureRef = useRef<{
    mode: 'none' | 'pinch' | 'pan';
    startDist: number;
    prevMid: { x: number; y: number };
    prevPoint: { x: number; y: number };
    moved: boolean;
  }>({ mode: 'none', startDist: 1, prevMid: { x: 0, y: 0 }, prevPoint: { x: 0, y: 0 }, moved: false });
  const gestureHandlersRef = useRef<{
    start: (e: TouchEvent, fromIframe: boolean) => void;
    move: (e: TouchEvent, fromIframe: boolean) => void;
    end: (e: TouchEvent) => void;
    wheel: (e: WheelEvent, fromIframe: boolean) => void;
  } | null>(null);

  // Typography state for the currently selected text element
  const [selectedFontFamily, setSelectedFontFamily] = useState<string>('');
  const [selectedBold, setSelectedBold] = useState(false);
  const [selectedItalic, setSelectedItalic] = useState(false);
  const [selectedAlign, setSelectedAlign] = useState<'left' | 'center' | 'right' | 'justify'>('left');

  React.useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth <= 768);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Undo/Redo State
  interface EditorState {
    bodyHtml: string;
    cssText: string;
  }
  const historyRef = useRef<EditorState[]>([]);
  const historyIndexRef = useRef(-1);
  const autoSaveTimeoutRef = useRef<number | null>(null);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  // API config is read once on mount; it is configured on the Home → Settings page
  // and shared through localStorage, so the editor has no API inputs of its own.
  const [apiKey] = useState(() => localStorage.getItem('gemini_api_key') || '');
  const [apiModel] = useState(() => localStorage.getItem('gemini_model') || 'gemini-2.5-flash');
  const [recentPrompts, setRecentPrompts] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem('recent_prompts') || '[]'); } catch { return []; }
  });
  const [selectedFontSize, setSelectedFontSize] = useState<number | null>(null);
  const [selectedFontColor, setSelectedFontColor] = useState<string>('#000000');
  const [isExporting, setIsExporting] = useState(false);

  // Keep the scaled poster from being dragged fully off-screen.
  const clampPan = (z: number, x: number, y: number) => {
    const ws = workspaceRef.current;
    if (!ws) return { x, y };
    const r = ws.getBoundingClientRect();
    const scaledW = POSTER_W * z;
    const scaledH = POSTER_H * z;
    const limitX = Math.max(0, (scaledW - r.width) / 2);
    const limitY = Math.max(0, (scaledH - r.height) / 2);
    const padX = scaledW > r.width ? 60 : 0;
    const padY = scaledH > r.height ? 60 : 0;
    return {
      x: Math.max(-(limitX + padX), Math.min(limitX + padX, x)),
      y: Math.max(-(limitY + padY), Math.min(limitY + padY, y)),
    };
  };

  // Single source of truth for the visual transform. Clamps zoom + pan and
  // mirrors into refs so gesture handlers always read the latest values.
  const applyTransform = (z: number, x: number, y: number) => {
    const cz = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z));
    const cp = clampPan(cz, x, y);
    zoomRef.current = cz;
    panRef.current = cp;
    setZoom(cz);
    setPan(cp);
  };

  // Scale the whole poster to fit the workspace and re-center it (default view).
  const fitToScreen = () => {
    const ws = workspaceRef.current;
    if (!ws) return;
    const r = ws.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return;
    const pad = (typeof window !== 'undefined' && window.innerWidth <= 768) ? 24 : 72;
    const fit = Math.min((r.width - pad) / POSTER_W, (r.height - pad) / POSTER_H);
    applyTransform(fit > 0 ? fit : 0.3, 0, 0);
  };

  const zoomIn = () => applyTransform(zoomRef.current * 1.2, panRef.current.x, panRef.current.y);
  const zoomOut = () => applyTransform(zoomRef.current / 1.2, panRef.current.x, panRef.current.y);
  const zoomReset = () => fitToScreen();

  // Convert a touch/pointer coordinate into main-document screen pixels.
  // Touches that land inside the iframe arrive in the iframe's own (unscaled)
  // coordinate space, so we remap them through the iframe's on-screen rect.
  const screenFromClient = (cx: number, cy: number, fromIframe: boolean) => {
    if (!fromIframe) return { x: cx, y: cy };
    const r = iframeRef.current?.getBoundingClientRect();
    if (!r) return { x: cx, y: cy };
    return { x: r.left + cx * (r.width / POSTER_W), y: r.top + cy * (r.height / POSTER_H) };
  };

  const onGestureStart = (e: TouchEvent, fromIframe: boolean) => {
    const g = gestureRef.current;
    if (e.touches.length === 2) {
      const a = screenFromClient(e.touches[0].clientX, e.touches[0].clientY, fromIframe);
      const b = screenFromClient(e.touches[1].clientX, e.touches[1].clientY, fromIframe);
      g.mode = 'pinch';
      g.startDist = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      g.prevMid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      g.moved = true;
      setIsGesturing(true);
      e.preventDefault();
      return;
    }
    if (e.touches.length === 1) {
      // One finger pans only on "empty" poster/margin areas, never on text or
      // images, so direct text editing and image replacement keep working.
      let eligible = !fromIframe;
      if (fromIframe) {
        const el = e.target as HTMLElement;
        const interactive = el && el.closest && el.closest('[data-editable], img, a, button, input, textarea, select');
        eligible = !interactive;
      }
      if (eligible) {
        g.mode = 'pan';
        g.prevPoint = screenFromClient(e.touches[0].clientX, e.touches[0].clientY, fromIframe);
        g.moved = false;
      } else {
        g.mode = 'none';
      }
    }
  };

  const onGestureMove = (e: TouchEvent, fromIframe: boolean) => {
    const g = gestureRef.current;
    if (g.mode === 'pinch' && e.touches.length >= 2) {
      e.preventDefault();
      const a = screenFromClient(e.touches[0].clientX, e.touches[0].clientY, fromIframe);
      const b = screenFromClient(e.touches[1].clientX, e.touches[1].clientY, fromIframe);
      const dist = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const ws = workspaceRef.current;
      if (!ws) return;
      const r = ws.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const newZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoomRef.current * (dist / g.startDist)));
      const k = newZoom / zoomRef.current;
      // Keep the point under the finger midpoint fixed while scaling (zoom around midpoint).
      const nx = mid.x - cx - k * (g.prevMid.x - cx - panRef.current.x);
      const ny = mid.y - cy - k * (g.prevMid.y - cy - panRef.current.y);
      applyTransform(newZoom, nx, ny);
      g.startDist = dist;
      g.prevMid = mid;
    } else if (g.mode === 'pan' && e.touches.length === 1) {
      const p = screenFromClient(e.touches[0].clientX, e.touches[0].clientY, fromIframe);
      const dx = p.x - g.prevPoint.x;
      const dy = p.y - g.prevPoint.y;
      if (!g.moved && Math.hypot(dx, dy) < 6) return; // ignore micro-movement so taps still register
      if (!g.moved) { g.moved = true; setIsGesturing(true); }
      e.preventDefault();
      applyTransform(zoomRef.current, panRef.current.x + dx, panRef.current.y + dy);
      g.prevPoint = p;
    }
  };

  const onGestureEnd = (e: TouchEvent) => {
    const g = gestureRef.current;
    if (!e.touches || e.touches.length === 0) {
      g.mode = 'none';
      setIsGesturing(false);
    } else if (e.touches.length < 2 && g.mode === 'pinch') {
      g.mode = 'none';
      setIsGesturing(false);
    }
  };

  const onWheelZoom = (e: WheelEvent, fromIframe: boolean) => {
    e.preventDefault();
    const ws = workspaceRef.current;
    if (!ws) return;
    const r = ws.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
    const newZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoomRef.current * factor));
    const k = newZoom / zoomRef.current;
    const m = screenFromClient(e.clientX, e.clientY, fromIframe);
    const nx = m.x - cx - k * (m.x - cx - panRef.current.x);
    const ny = m.y - cy - k * (m.y - cy - panRef.current.y);
    applyTransform(newZoom, nx, ny);
  };

  gestureHandlersRef.current = {
    start: onGestureStart,
    move: onGestureMove,
    end: onGestureEnd,
    wheel: onWheelZoom,
  };

  // Attach gesture listeners to a target (the workspace, and the iframe document).
  // Non-passive so preventDefault can block native page zoom/scroll during gestures.
  const attachGestureListeners = (target: Document | HTMLElement, fromIframe: boolean) => {
    const tagged = target as unknown as { __tcGesture?: boolean };
    if (tagged.__tcGesture) return () => {};
    tagged.__tcGesture = true;
    const start = (e: Event) => gestureHandlersRef.current?.start(e as TouchEvent, fromIframe);
    const move = (e: Event) => gestureHandlersRef.current?.move(e as TouchEvent, fromIframe);
    const end = (e: Event) => gestureHandlersRef.current?.end(e as TouchEvent);
    const wheel = (e: Event) => gestureHandlersRef.current?.wheel(e as WheelEvent, fromIframe);
    target.addEventListener('touchstart', start, { passive: false });
    target.addEventListener('touchmove', move, { passive: false });
    target.addEventListener('touchend', end);
    target.addEventListener('touchcancel', end);
    target.addEventListener('wheel', wheel, { passive: false });
    return () => {
      tagged.__tcGesture = false;
      target.removeEventListener('touchstart', start);
      target.removeEventListener('touchmove', move);
      target.removeEventListener('touchend', end);
      target.removeEventListener('touchcancel', end);
      target.removeEventListener('wheel', wheel);
    };
  };

  React.useEffect(() => {
    const ws = workspaceRef.current;
    if (!ws) return;
    const detach = attachGestureListeners(ws, false);
    const t = window.setTimeout(fitToScreen, 60);
    const onResize = () => applyTransform(zoomRef.current, panRef.current.x, panRef.current.y);
    window.addEventListener('resize', onResize);
    return () => {
      detach();
      window.clearTimeout(t);
      window.removeEventListener('resize', onResize);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const updateUndoRedoUI = () => {
    setCanUndo(historyIndexRef.current > 0);
    setCanRedo(historyIndexRef.current < historyRef.current.length - 1);
  };

  const saveTemplateToServer = () => {
    if (autoSaveTimeoutRef.current) clearTimeout(autoSaveTimeoutRef.current);
    autoSaveTimeoutRef.current = window.setTimeout(() => {
      const iframeDoc = iframeRef.current?.contentDocument;
      if (!iframeDoc) return;
      const clone = iframeDoc.cloneNode(true) as Document;
      const editorStyles = clone.getElementById('editor-styles');
      if (editorStyles) editorStyles.remove();
      // Strip branding overlay from saved HTML
      clone.querySelectorAll('.tc-branding-overlay').forEach(el => el.remove());
      const brandingStyles = clone.getElementById('tc-branding-styles');
      if (brandingStyles) brandingStyles.remove();
      const editableElements = clone.querySelectorAll('[data-editable="text"]');
      editableElements.forEach(el => {
        el.removeAttribute('contenteditable');
        (el as HTMLElement).style.outline = '';
        el.classList.remove('editor-selected');
      });
      const editableImages = clone.querySelectorAll('[data-editable="image"], img');
      editableImages.forEach(el => {
        el.classList.remove('editor-selected');
      });
      const htmlContent = "<!DOCTYPE html>\\n" + clone.documentElement.outerHTML;
      fetch('/api/save-template', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ templateId, html: htmlContent })
      }).catch(e => console.error("Auto-save failed", e));
    }, 1000);
  };

  const loadImageElement = (src: string): Promise<HTMLImageElement> => {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Image load failed'));
      img.src = src;
    });
  };

  const getElementSize = (el: HTMLElement) => {
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      return { width: rect.width, height: rect.height };
    }
    const styles = window.getComputedStyle(el);
    return {
      width: parseFloat(styles.width) || 1,
      height: parseFloat(styles.height) || 1
    };
  };

  const drawImageCover = (ctx: CanvasRenderingContext2D, image: HTMLImageElement, width: number, height: number) => {
    const imageRatio = image.naturalWidth / image.naturalHeight;
    const targetRatio = width / height;
    let drawWidth = width;
    let drawHeight = height;
    let offsetX = 0;
    let offsetY = 0;

    if (imageRatio > targetRatio) {
      drawHeight = height;
      drawWidth = height * imageRatio;
      offsetX = (width - drawWidth) / 2;
    } else {
      drawWidth = width;
      drawHeight = width / imageRatio;
      offsetY = (height - drawHeight) / 2;
    }

    ctx.drawImage(image, offsetX, offsetY, drawWidth, drawHeight);
  };

  const drawImageContain = (ctx: CanvasRenderingContext2D, image: HTMLImageElement, width: number, height: number) => {
    const imageRatio = image.naturalWidth / image.naturalHeight;
    const targetRatio = width / height;
    let drawWidth = width;
    let drawHeight = height;
    let offsetX = 0;
    let offsetY = 0;

    if (imageRatio > targetRatio) {
      drawWidth = width;
      drawHeight = width / imageRatio;
      offsetY = (height - drawHeight) / 2;
    } else {
      drawHeight = height;
      drawWidth = height * imageRatio;
      offsetX = (width - drawWidth) / 2;
    }

    ctx.drawImage(image, offsetX, offsetY, drawWidth, drawHeight);
  };

  const getRenderedImageSource = async (sourceUrl: string, targetElement: HTMLElement) => {
    try {
      const image = await loadImageElement(sourceUrl);
      const { width, height } = getElementSize(targetElement);
      const pixelWidth = Math.max(1, Math.round(width));
      const pixelHeight = Math.max(1, Math.round(height));
      const dpr = window.devicePixelRatio || 1;
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(pixelWidth * dpr));
      canvas.height = Math.max(1, Math.round(pixelHeight * dpr));
      const ctx = canvas.getContext('2d');
      if (!ctx) return sourceUrl;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      const objectFit = window.getComputedStyle(targetElement).objectFit || 'cover';
      if (objectFit === 'contain') {
        drawImageContain(ctx, image, pixelWidth, pixelHeight);
      } else {
        drawImageCover(ctx, image, pixelWidth, pixelHeight);
      }
      return canvas.toDataURL('image/png');
    } catch {
      return sourceUrl;
    }
  };

  const saveState = () => {
    const iframeDoc = iframeRef.current?.contentDocument;
    if (!iframeDoc || !iframeDoc.body) return;

    // Strip branding before capturing state so it stays out of undo history
    stripBrandingOverlay(iframeDoc);

    if (selectedElementRef.current) {
      selectedElementRef.current.classList.remove('editor-selected');
    }

    const state: EditorState = {
      bodyHtml: iframeDoc.body.innerHTML,
      cssText: iframeDoc.documentElement.style.cssText
    };

    if (selectedElementRef.current) {
      selectedElementRef.current.classList.add('editor-selected');
    }

    // Re-inject branding after capturing state
    injectBrandingOverlay(iframeDoc);

    const currentIndex = historyIndexRef.current;
    if (currentIndex >= 0 && currentIndex < historyRef.current.length) {
      const currentState = historyRef.current[currentIndex];
      if (currentState.bodyHtml === state.bodyHtml && currentState.cssText === state.cssText) {
        return; // No change
      }
    }

    const newHistory = historyRef.current.slice(0, historyIndexRef.current + 1);
    newHistory.push(state);
    historyRef.current = newHistory;
    historyIndexRef.current = newHistory.length - 1;
    
    updateUndoRedoUI();
    saveTemplateToServer();
  };

  const applyState = (state: EditorState) => {
    const iframeDoc = iframeRef.current?.contentDocument;
    if (!iframeDoc) return;
    
    selectedElementRef.current = null;
    iframeDoc.body.innerHTML = state.bodyHtml;
    iframeDoc.documentElement.style.cssText = state.cssText;

    setupIframeNodeInteractivity(iframeDoc);
    // Re-inject branding after restoring state
    injectBrandingOverlay(iframeDoc);
  };

  const undo = () => {
    if (historyIndexRef.current > 0) {
      historyIndexRef.current -= 1;
      applyState(historyRef.current[historyIndexRef.current]);
      updateUndoRedoUI();
    }
  };

  const redo = () => {
    if (historyIndexRef.current < historyRef.current.length - 1) {
      historyIndexRef.current += 1;
      applyState(historyRef.current[historyIndexRef.current]);
      updateUndoRedoUI();
    }
  };

  // ── Typography / colour actions (operate on the selected poster element) ──
  const applyToSelected = (fn: (el: HTMLElement) => void) => {
    const el = selectedElementRef.current;
    if (!el) return;
    fn(el);
    saveState();
  };
  const changeFontSize = (size: number) => {
    if (isNaN(size)) return;
    const next = Math.max(1, size);
    setSelectedFontSize(next);
    applyToSelected((el) => { el.style.fontSize = `${next}px`; });
  };
  const toggleBold = () => {
    const nb = !selectedBold;
    setSelectedBold(nb);
    applyToSelected((el) => { el.style.fontWeight = nb ? '700' : '400'; });
  };
  const toggleItalic = () => {
    const ni = !selectedItalic;
    setSelectedItalic(ni);
    applyToSelected((el) => { el.style.fontStyle = ni ? 'italic' : 'normal'; });
  };
  const setAlign = (a: 'left' | 'center' | 'right' | 'justify') => {
    setSelectedAlign(a);
    applyToSelected((el) => { el.style.textAlign = a; });
  };
  const setFontFamily = (f: string) => {
    setSelectedFontFamily(f);
    applyToSelected((el) => { el.style.fontFamily = f; });
  };
  const applyColor = (c: string) => {
    setSelectedFontColor(c);
    applyToSelected((el) => { el.style.color = c; });
  };

  const setupIframeNodeInteractivity = (iframeDoc: Document) => {
    const textElements = iframeDoc.querySelectorAll('[data-editable="text"]');
    textElements.forEach((el) => {
      (el as HTMLElement).contentEditable = 'true';
      (el as HTMLElement).style.outline = 'none';
      
      // We must handle blur using a bound function that calls the latest saveState
      el.addEventListener('blur', () => {
        saveState();
      });
    });

    const internalInputs = iframeDoc.querySelectorAll('.image-file-input');
    internalInputs.forEach(input => {
      input.addEventListener('change', async (e) => {
        const inputTarget = e.target as HTMLInputElement;
        const file = inputTarget.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = async (ev) => {
          const dataUrl = ev.target?.result as string;
          const container = inputTarget.closest('[data-editable="image"]');
          if (container) {
            const previewEl = container.querySelector('img, .image-preview') as HTMLElement;
            if (previewEl) {
              const renderedUrl = await getRenderedImageSource(dataUrl, previewEl);
              if (previewEl.tagName === 'IMG') {
                (previewEl as HTMLImageElement).src = renderedUrl;
              } else {
                previewEl.style.backgroundImage = `url("${renderedUrl}")`;
              }
              previewEl.style.filter = 'none';
              previewEl.style.mixBlendMode = 'normal';
              previewEl.style.opacity = '1';
            }
            // Also reset on the container just in case the filter is applied there
            (container as HTMLElement).style.filter = 'none';
            (container as HTMLElement).style.mixBlendMode = 'normal';
            
            const placeholder = container.querySelector('.placeholder-state');
            if (placeholder) (placeholder as HTMLElement).style.display = 'none';
            saveState();
          }
        };
        reader.readAsDataURL(file);
      });
    });
  };

  // Setup Iframe Interactivity
  const handleIframeLoad = () => {
    const iframe = iframeRef.current;
    if (!iframe || !iframe.contentDocument) return;

    const iframeDoc = iframe.contentDocument;

    // Inject styles for selected element highlighting
    if (!iframeDoc.getElementById('editor-styles')) {
      const style = iframeDoc.createElement('style');
      style.id = 'editor-styles';
      style.innerHTML = `
        .editor-selected {
          outline: 3px solid #3b82f6 !important;
          outline-offset: -3px;
          cursor: text;
        }
        img.editor-selected {
          outline-offset: 2px;
          cursor: pointer;
        }
        [data-editable="text"] {
          min-width: 0;
          word-break: break-word;
        }
        div[class*="-col"], div[class*="-section"], div[class*="-row"] {
          min-width: 0;
        }
      `;
      iframeDoc.head.appendChild(style);
    }

    // Handle clicks to select elements
    iframeDoc.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;

      // Only prevent default for links to avoid navigating away
      if (target.closest('a')) {
        e.preventDefault();
      }

      // Remove previous selection
      if (selectedElementRef.current) {
        selectedElementRef.current.classList.remove('editor-selected');
      }

      // Find if they clicked an editable text block or an image
      const textBlock = target.closest('[data-editable="text"]');
      const imageContainer = target.closest('[data-editable="image"]');
      const isImage = target.tagName === 'IMG';

      if (textBlock) {
        textBlock.classList.add('editor-selected');
        selectedElementRef.current = textBlock as HTMLElement;
        const computed = iframeDoc.defaultView?.getComputedStyle(textBlock);
        if (computed?.fontSize) {
          setSelectedFontSize(parseFloat(computed.fontSize));
        }
        if (computed?.color) {
          const rgb = computed.color.match(/\d+/g);
          if (rgb && rgb.length >= 3) {
            const hex = '#' + rgb.slice(0, 3).map(x => parseInt(x).toString(16).padStart(2, '0')).join('');
            setSelectedFontColor(hex);
          }
        }
        if (computed) {
          setSelectedBold(parseInt(computed.fontWeight, 10) >= 600);
          setSelectedItalic(computed.fontStyle === 'italic');
          const ta = computed.textAlign;
          setSelectedAlign(ta === 'center' || ta === 'right' || ta === 'justify' ? ta : 'left');
        }
        setSelectedFontFamily((textBlock as HTMLElement).style.fontFamily || '');
      } else if (imageContainer || isImage) {
        const imgTarget = (imageContainer || target) as HTMLElement;
        imgTarget.classList.add('editor-selected');
        selectedElementRef.current = imgTarget;
        
        // Trigger the iframe's internal file input
        if (imageContainer) {
          setShowInboxModal(true);
        } else {
          setShowInboxModal(true);
        }
        setSelectedFontSize(null);
        setSelectedFontColor('#000000');
        setSelectedBold(false);
        setSelectedItalic(false);
        setSelectedAlign('left');
        setSelectedFontFamily('');
      } else {
        selectedElementRef.current = null;
        setSelectedFontSize(null);
        setSelectedFontColor('#000000');
        setSelectedBold(false);
        setSelectedItalic(false);
        setSelectedAlign('left');
        setSelectedFontFamily('');
      }
    });

    setupIframeNodeInteractivity(iframeDoc);

    // An iframe captures its own touch/wheel events, so the same gesture
    // controller is attached here too — this is what makes pinch-zoom and pan
    // work when the fingers land directly on the poster.
    attachGestureListeners(iframeDoc, true);
    window.setTimeout(fitToScreen, 60);

    // Inject branding overlay (QR, logo, watermark, capture date)
    injectBrandingOverlay(iframeDoc);
    
    // Save initial state if history is empty
    if (historyRef.current.length === 0) {
      saveState();
    }
  };

  const processImageReplacement = async (dataUrl: string) => {
    const iframeDoc = iframeRef.current?.contentDocument;
    if (!iframeDoc) return;
    const target = selectedElementRef.current;
    let imgToReplace: HTMLElement | null = null;
    
    if (target) {
      if (target.tagName === 'IMG' || target.classList.contains('image-preview')) {
        imgToReplace = target as HTMLElement;
      } else {
        const container = target.closest('[data-editable="image"]');
        if (container) {
          imgToReplace = container.querySelector('img, .image-preview') as HTMLElement;
        }
      }
    }

    if (imgToReplace) {
      const renderedUrl = await getRenderedImageSource(dataUrl, imgToReplace);
      if (imgToReplace.tagName === 'IMG') {
        (imgToReplace as HTMLImageElement).src = renderedUrl;
      } else {
        imgToReplace.style.backgroundImage = `url("${renderedUrl}")`;
      }
      imgToReplace.style.filter = 'none';
      imgToReplace.style.mixBlendMode = 'normal';
      imgToReplace.style.opacity = '1';
      
      const container = imgToReplace.closest('[data-editable="image"]');
      if (container) {
        (container as HTMLElement).style.filter = 'none';
        (container as HTMLElement).style.mixBlendMode = 'normal';
      }

      // Hide placeholder state if it exists
      const placeholder = imgToReplace.closest('[data-editable="image"]')?.querySelector('.placeholder-state');
      if (placeholder) {
        (placeholder as HTMLElement).style.display = 'none';
      }
    } else {
      // Otherwise replace the first image in the document
      const firstImg = iframeDoc.querySelector('img, .image-preview') as HTMLElement;
      if (firstImg) {
        const renderedUrl = await getRenderedImageSource(dataUrl, firstImg);
        if (firstImg.tagName === 'IMG') {
          (firstImg as HTMLImageElement).src = renderedUrl;
        } else {
          firstImg.style.backgroundImage = `url("${renderedUrl}")`;
        }
        firstImg.style.filter = 'none';
        firstImg.style.mixBlendMode = 'normal';
        firstImg.style.opacity = '1';

        const container = firstImg.closest('[data-editable="image"]');
        if (container) {
          (container as HTMLElement).style.filter = 'none';
          (container as HTMLElement).style.mixBlendMode = 'normal';
        }

        const placeholder = firstImg.closest('[data-editable="image"]')?.querySelector('.placeholder-state');
        if (placeholder) {
          (placeholder as HTMLElement).style.display = 'none';
        }
      } else {
        alert("No image found in template to replace.");
      }
    }
    
    saveState();
  };

  const handleInboxPhotoSelect = async (photoUrl: string) => {
    setShowInboxModal(false);
    await processImageReplacement(photoUrl);
  };

  // Upload Photo logic
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (ev) => {
      const dataUrl = ev.target?.result as string;
      await processImageReplacement(dataUrl);
    };
    reader.readAsDataURL(file);
    
    // Reset file input
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const autoFitText = (iframeDoc: Document) => {
    const container = iframeDoc.querySelector('.poster-scale-container') as HTMLElement;
    if (!container) return;

    const editableElements = iframeDoc.querySelectorAll('[data-editable="text"]');
    
    // 1. Fit headlines horizontally
    editableElements.forEach((el) => {
      const htmlEl = el as HTMLElement;
      const computedStyle = iframeDoc.defaultView?.getComputedStyle(htmlEl);
      const isHeadline = htmlEl.classList.contains('headline-text') || computedStyle?.whiteSpace === 'nowrap';
      
      if (isHeadline) {
        let fontSize = parseFloat(htmlEl.style.fontSize || computedStyle?.fontSize || '16');
        
        // 1. Clean up any corrupted inline styles from previous failed runs so the grid heals
        htmlEl.style.whiteSpace = '';
        htmlEl.style.maxWidth = '';
        
        const parent = htmlEl.parentElement;
        if (parent) {
          // 2. Hide element temporarily to measure how much space the parent has available naturally
          const originalDisplay = htmlEl.style.display;
          htmlEl.style.display = 'none';
          const targetWidth = parent.clientWidth;
          htmlEl.style.display = originalDisplay;
          
          if (targetWidth > 0) {
            // 3. Force single line to measure true text width
            htmlEl.style.whiteSpace = 'nowrap';
            
            // 4. Shrink until the text width fits the parent's target width
            while (htmlEl.scrollWidth > targetWidth && fontSize > 4) {
              fontSize -= 1;
              htmlEl.style.fontSize = `${fontSize}px`;
            }
            
            // 5. Restore cleanly
            htmlEl.style.whiteSpace = '';
          }
        }
      }
    });

    // 2. Fit vertically (if the container is stretching beyond 1123px)
    // Temporarily remove overflow:hidden from sections so they can accurately stretch the container's scrollHeight
    const layoutSections = iframeDoc.querySelectorAll('.upper-body-section, .main-body-section, .bottom-body-section, .story-split-row');
    layoutSections.forEach(sec => (sec as HTMLElement).style.overflow = 'visible');

    let loopCount = 0;
    while (container.scrollHeight > container.clientHeight && loopCount < 150) {
      loopCount++;
      editableElements.forEach((el) => {
        const htmlEl = el as HTMLElement;
        const fontSize = parseFloat(htmlEl.style.fontSize || iframeDoc.defaultView?.getComputedStyle(htmlEl).fontSize || '16');
        if (fontSize > 4) {
          htmlEl.style.fontSize = `${fontSize - 0.5}px`;
        }
      });
    }

    layoutSections.forEach(sec => (sec as HTMLElement).style.overflow = '');
  };

  // AI Director Logic
  const handleAiSubmit = async () => {
    if (!aiPrompt.trim()) return;
    
    if (!apiKey) {
      alert("No Gemini API Key found. Open the Home page, tap Settings, and add your Gemini API key to use the AI Director.");
      return;
    }
    
    const target = selectedElementRef.current;
    
    // If something is selected but it's not a text block, warn the user
    const isTargetTextBlock = target?.closest('[data-editable="text"]') !== null;
    if (target && !isTargetTextBlock) {
      alert("Please select a text element for targeted editing, or click outside to deselect and give global instructions.");
      return;
    }

    setRecentPrompts(prev => {
      const updated = [aiPrompt, ...prev.filter(p => p !== aiPrompt)].slice(0, 5);
      localStorage.setItem('recent_prompts', JSON.stringify(updated));
      return updated;
    });

    setIsAiLoading(true);
    try {
      const iframeDoc = iframeRef.current?.contentDocument;
      if (!iframeDoc) throw new Error("Iframe not accessible");

      const genAI = new GoogleGenerativeAI(apiKey);

      // Build ordered model list: user-selected first, then fallbacks (deduplicated)
      const modelsToTry = [apiModel, ...FALLBACK_MODELS.filter(m => m !== apiModel)];

      // Helper: try generateContent with automatic fallback on 429
      const generateWithFallback = async (prompt: string) => {
        let lastError: unknown = null;
        for (const modelName of modelsToTry) {
          try {
            console.log(`[AI Director] Trying model: ${modelName}`);
            const model = genAI.getGenerativeModel({ model: modelName });
            const result = await model.generateContent(prompt);
            if (modelName !== apiModel) {
              console.log(`[AI Director] Succeeded with fallback model: ${modelName}`);
            }
            return result;
          } catch (err: unknown) {
            lastError = err;
            const errMsg = err instanceof Error ? err.message : String(err);
            // Only fallback on rate-limit (429) errors
            if (errMsg.includes('429') || errMsg.toLowerCase().includes('quota') || errMsg.toLowerCase().includes('rate')) {
              console.warn(`[AI Director] Model ${modelName} rate-limited, trying next fallback...`);
              continue;
            }
            // For non-rate-limit errors, throw immediately
            throw err;
          }
        }
        // All models exhausted
        throw lastError || new Error('All models exhausted due to rate limits. Please wait a moment and try again.');
      };

      if (target) {
        // --- MODE A: TARGETED EDIT ---
        const currentText = target.innerText;
        const prompt = `You are an expert editorial writer. The user wants to modify a text block in a fixed A4 poster layout.
        Current text: "${currentText}"
        User instructions: "${aiPrompt}"
        
        CRITICAL REQUIREMENT: The original text is exactly ${currentText.length} characters long. 
        Your new text MUST be strictly LESS THAN OR EQUAL TO ${currentText.length} characters! 
        Do not make it longer. You MUST condense, summarize, and prioritize the core meaning so it fits the strict physical bounds of the layout.
        
        Return ONLY the final modified text. Do not include markdown, explanations, or quotes around the output.`;

        const result = await generateWithFallback(prompt);
        const newText = result.response.text().trim();
        
        if (newText) {
          target.innerText = newText;
          autoFitText(iframeDoc);
          saveState();
        }
      } else {
        // --- MODE B: GLOBAL EDIT ---
        // 1. Scrape text nodes
        const textElements = Array.from(iframeDoc.querySelectorAll('[data-editable="text"]'));
        const textDict: Record<string, { currentText: string, characterLength: number }> = {};
        textElements.forEach(el => {
          if (el.id) {
            const text = (el as HTMLElement).innerText.trim();
            textDict[el.id] = { currentText: text, characterLength: text.length };
          }
        });

        // 2. Scrape CSS variables from :root stylesheet
        const themeDict: Record<string, string> = {};
        try {
          // Iterate over stylesheets to find :root variables
          for (let s = 0; s < iframeDoc.styleSheets.length; s++) {
            const styleSheet = iframeDoc.styleSheets[s];
            try {
              for (const rule of Array.from(styleSheet.cssRules)) {
                if (rule instanceof CSSStyleRule && rule.selectorText === ':root') {
                  for (let i = 0; i < rule.style.length; i++) {
                    const prop = rule.style[i];
                    if (prop.startsWith('--')) {
                      themeDict[prop] = rule.style.getPropertyValue(prop).trim();
                    }
                  }
                }
              }
            } catch { /* ignore cross-origin stylesheet errors if any */ }
          }
        } catch (e) {
          console.warn("Could not parse stylesheet variables", e);
        }

        // Add any inline styles currently on the document element
        const rootStyle = iframeDoc.documentElement.style;
        for (let i = 0; i < rootStyle.length; i++) {
           const prop = rootStyle[i];
           if (prop.startsWith('--')) {
             themeDict[prop] = rootStyle.getPropertyValue(prop).trim();
           }
        }

        const prompt = `You are an expert AI Art Director. The user wants to modify an HTML poster template globally.
        You can change text content, themes (CSS variables), and element visibility.
        
        Current Text Content:
        ${JSON.stringify(textDict, null, 2)}
        
        Current CSS Variables (Theme):
        ${JSON.stringify(themeDict, null, 2)}
        
        Available Fonts: Use only fonts already defined in the CSS variables (e.g., var(--font-serif), var(--font-sans)). Do not introduce new font names.
        
        User Instructions: "${aiPrompt}"
        
        CRITICAL LAYOUT RULES FOR A4 POSTER: 
        1. For every text element you modify, your new text MUST NOT EXCEED the original "characterLength".
        2. If the user asks for a long message, you MUST still summarize it to fit the original character length limit.
        3. Do NOT cut off information abruptly, but use extreme summarizing if necessary to ensure all core points fit inside the physical space limit.
        4. Any text longer than the original length will physically break the layout and ruin the poster.

        Return ONLY a JSON object representing the updates. Do NOT include markdown blocks like \`\`\`json. The format must be exactly:
        {
          "text": {
            "element-id": "new text content matching the original character length"
          },
          "theme": {
            "--variable-name": "new value"
          },
          "visibility": {
            "element-id": false
          }
        }
        Only include keys in the JSON that need to be changed. If no theme changes, omit "theme". For visibility, set false to hide an element, true to show.`;

        const result = await generateWithFallback(prompt);
        const responseText = result.response.text().trim();
        
        // Clean up markdown if Gemini adds it
        let cleanText = responseText;
        if (cleanText.startsWith('```')) {
          cleanText = cleanText.replace(/^```(json)?\n?/, '').replace(/\n?```$/, '');
        }

        // Fallback: extract substring between first { and last }
        const startIndex = cleanText.indexOf('{');
        const endIndex = cleanText.lastIndexOf('}');
        if (startIndex !== -1 && endIndex !== -1) {
          cleanText = cleanText.substring(startIndex, endIndex + 1);
        }

        const updates = JSON.parse(cleanText);

        if (updates.text) {
          for (const [id, newText] of Object.entries(updates.text)) {
            const el = iframeDoc.getElementById(id);
            if (el) el.innerText = String(newText);
          }
        }

        if (updates.theme) {
          for (const [key, value] of Object.entries(updates.theme)) {
            iframeDoc.documentElement.style.setProperty(key, String(value));
          }
        }

        if (updates.visibility) {
          for (const [id, isVisible] of Object.entries(updates.visibility)) {
            const el = iframeDoc.getElementById(id);
            if (el) {
              el.style.display = isVisible === false ? 'none' : '';
            }
          }
        }
        
        autoFitText(iframeDoc);
        saveState();
      }
      setAiPrompt("");
    } catch (error) {
      console.error("AI Error:", error);
      const msg = error instanceof Error ? error.message : String(error);
      alert(`Failed to generate AI content.\n\nReason: ${msg}\n\nCheck console for more details.`);
    } finally {
      setIsAiLoading(false);
    }
  };

  // Export Poster Logic
  const handleExport = async () => {
    if (isExporting) return;
    const iframeDoc = iframeRef.current?.contentDocument;
    if (!iframeDoc || !iframeDoc.body) return;

    setIsExporting(true);

    // Remove selection outline temporarily
    if (selectedElementRef.current) {
      selectedElementRef.current.classList.remove('editor-selected');
    }

    try {
      // Capture the poster container specifically, or fallback to body
      const posterEl = iframeDoc.querySelector('.poster-scale-container') || iframeDoc.body;
      
      // On native mobile, rendering a 14-Megapixel canvas crashes the CPU. Use 1.5x scale.
      // On PC, use higher scale for maximum quality.
      let exportScale = Capacitor.isNativePlatform() ? 1.5 : 4;
      if (!Capacitor.isNativePlatform() && typeof window !== 'undefined' && window.devicePixelRatio) {
        exportScale = Math.max(window.devicePixelRatio * 2, 4);
      }
      
      // Pre-load Google Fonts into main document to warm browser font cache
      const iframeFontLinks = iframeDoc.querySelectorAll('link[rel="stylesheet"]');
      for (const link of Array.from(iframeFontLinks)) {
        const href = (link as HTMLLinkElement).href;
        if (href && href.includes('fonts.googleapis.com')) {
          if (!document.querySelector(`link[href="${href}"]`)) {
            const mainLink = document.createElement('link');
            mainLink.rel = 'stylesheet';
            mainLink.href = href;
            document.head.appendChild(mainLink);
          }
        }
      }
      await document.fonts.ready;

      const canvas = await html2canvas(posterEl as HTMLElement, {
        useCORS: true,
        allowTaint: true,
        backgroundColor: '#ffffff',
        scale: exportScale,
        width: 794,
        height: 1123,
        onclone: async (clonedDoc) => {
          // Wait for ALL stylesheet <link> elements in cloned doc to finish loading
          // (html2canvas clones the full document including <link> tags, but they
          //  need to be re-fetched; fonts.ready resolves prematurely if CSS isn't parsed yet)
          const allLinks = clonedDoc.querySelectorAll('link[rel="stylesheet"]');
          await Promise.all(
            Array.from(allLinks).map(
              (link) =>
                new Promise<void>((resolve) => {
                  const el = link as HTMLLinkElement;
                  if (el.sheet) { resolve(); return; }
                  el.addEventListener('load', () => resolve());
                  el.addEventListener('error', () => resolve());
                  setTimeout(() => resolve(), 5000);
                })
            )
          );
          // Now CSS is parsed and @font-face rules are known — wait for font files
          await clonedDoc.fonts.ready;
        },
      });
      
      // Use JPEG format to dramatically reduce base64 string size for mobile native bridge
      const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
      if (Capacitor.isNativePlatform()) {
        // Native Android / iOS Print Spooler using cordova-plugin-printer
        const base64Data = dataUrl.split('base64,')[1];
        
        const cordova = (window as any).cordova;
        if (cordova && cordova.plugins && cordova.plugins.printer) {
          cordova.plugins.printer.print(`base64://${base64Data}`, { name: 'Timeless_Clicks' });
        } else {
          alert('Printer plugin not available on this device.');
        }
        setIsExporting(false);
      } else if (window.electronAPI?.silentPrint) {
        // Silently print using the globally saved printer
        const selectedPrinter = localStorage.getItem('auto_mode_printer') || undefined;
        const result = await window.electronAPI.silentPrint(dataUrl, selectedPrinter);
        if (result.success) {
          setIsExporting(false);
          // Optional: Add a success toast if you have one
        } else {
          alert('Failed to print: ' + (result.error || 'Unknown error'));
          setIsExporting(false);
        }
      } else {
        // Web fallback (just open it in a new window)
        const win = window.open();
        if (win) {
          win.document.write(`<img src="${dataUrl}" style="width:100%" />`);
          win.print();
        }
        setIsExporting(false);
      }
    } catch (error) {
      console.error("Export Error:", error);
      alert("Failed to export poster.");
      setIsExporting(false);
    }

    // Restore selection outline
    if (selectedElementRef.current) {
      selectedElementRef.current.classList.add('editor-selected');
    }
  };

  return (
    <div style={{ position: 'relative', height: '100dvh', width: '100vw', overflow: 'hidden', background: 'var(--editor-bg)' }}>
      <style>{`
        @keyframes floatParticle {
          0% { transform: translateY(0) translateX(0); opacity: 0; }
          20% { opacity: 0.5; }
          80% { opacity: 0.5; }
          100% { transform: translateY(-20vh) translateX(20px); opacity: 0; }
        }
        .particle {
          position: absolute;
          border-radius: 50%;
          background: rgba(255,255,255,0.8);
          box-shadow: 0 0 8px rgba(255,255,255,0.8);
        }
        .premium-input:focus {
          border-color: rgba(118, 47, 67, 0.5) !important;
          box-shadow: 0 0 0 2px rgba(118, 47, 67, 0.2) !important;
        }
        .btn-gradient {
          background: linear-gradient(135deg, #762F43, #B99A65);
          color: white;
          border: none;
          transition: all 0.3s ease;
          position: relative;
          overflow: hidden;
        }
        .btn-gradient:hover {
          transform: translateY(-2px);
          box-shadow: 0 8px 20px rgba(118, 47, 67, 0.4);
        }
        .btn-gradient::after {
          content: '';
          position: absolute;
          top: -50%;
          left: -50%;
          width: 200%;
          height: 200%;
          background: linear-gradient(to right, rgba(255,255,255,0) 0%, rgba(255,255,255,0.3) 50%, rgba(255,255,255,0) 100%);
          transform: rotate(45deg);
          transition: all 0.3s ease;
          opacity: 0;
        }
        .btn-gradient:hover::after {
          animation: shine 1.5s ease-out infinite;
          opacity: 1;
        }
        @keyframes shine {
          0% { transform: translateX(-100%) rotate(45deg); }
          100% { transform: translateX(100%) rotate(45deg); }
        }
        .dropzone-hover:hover {
          border-color: rgba(185, 154, 101, 0.8) !important;
          background: rgba(185, 154, 101, 0.1) !important;
          box-shadow: 0 0 15px rgba(185, 154, 101, 0.2) !important;
        }
        .color-swatch:hover {
          transform: scale(1.15) translateY(-2px) !important;
          box-shadow: 0 4px 12px rgba(0,0,0,0.3) !important;
        }
        .canvas-frame {
          box-shadow: 0 0 80px rgba(118,47,67,0.25);
        }
        .tc-spin { animation: tc-spin 0.8s linear infinite; }
        @keyframes tc-spin { to { transform: rotate(360deg); } }
        .editor-sidebar::-webkit-scrollbar {
          width: 6px;
        }
        .editor-sidebar::-webkit-scrollbar-track {
          background: rgba(255,255,255,0.02);
          border-radius: 4px;
        }
        .editor-sidebar::-webkit-scrollbar-thumb {
          background: rgba(255,255,255,0.15);
          border-radius: 4px;
        }
        .editor-sidebar::-webkit-scrollbar-thumb:hover {
          background: rgba(255,255,255,0.25);
        }
      `}</style>

      {/* Hidden file input */}
      <input 
        type="file" 
        accept="image/*" 
        ref={fileInputRef} 
        onChange={handleFileChange} 
        style={{ display: 'none' }} 
      />

      {/* Background Layers */}
      <div className="bg-layer blob blob-1" />
      <div className="bg-layer blob blob-2" />
      <div className="bg-layer blob blob-3" />
      <div className="bg-layer aurora-waves" />
      
      {/* Particles Layer */}
      <div className="bg-layer" style={{ zIndex: 0 }}>
        {Array.from({ length: 30 }).map((_, i) => (
          <div
            key={i}
            className="particle"
            style={{
              left: `${(i * 13) % 100}vw`,
              top: `${(i * 27) % 100}vh`,
              width: `${(i % 3) + 1}px`,
              height: `${(i % 3) + 1}px`,
              animation: `floatParticle ${(i % 15) + 15}s linear ${i % 5}s infinite`,
              opacity: 0 // handled by animation keyframes
            }}
          />
        ))}
      </div>
      
      <div className="bg-layer noise-overlay" />

      {/* Main Canvas Area — poster workspace fills the entire screen */}
      <main style={{ 
        position: 'absolute',
        inset: 0,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden'
      }}>
        {/* Back to templates */}
        <button
          onClick={() => navigate('/')}
          title="Back to templates"
          style={{
            position: 'absolute', top: isMobile ? '12px' : '20px', left: isMobile ? '12px' : '20px', zIndex: 20,
            width: '40px', height: '40px', borderRadius: '50%',
            border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(18,12,26,0.7)',
            backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)', color: '#fff',
            display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
            boxShadow: '0 6px 20px rgba(0,0,0,0.3)',
          }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>
        </button>

        {/* Top Status Bar */}
        <div style={{
          position: 'absolute',
          top: '24px',
          left: '50%',
          transform: 'translateX(-50%)',
          display: isMobile ? 'none' : 'flex',
          alignItems: 'center',
          gap: '12px',
          background: 'rgba(255,255,255,0.04)',
          backdropFilter: 'blur(20px)',
          padding: '8px 20px',
          borderRadius: '20px',
          border: '1px solid rgba(255,255,255,0.08)',
          zIndex: 10,
          color: 'var(--text-secondary)',
          fontSize: '0.85rem',
          fontWeight: 500
        }}>
          <span style={{ color: '#fff' }}>Template {templateId?.split('_')[1] || ''}</span>
          <span style={{ width: '4px', height: '4px', borderRadius: '50%', background: 'rgba(255,255,255,0.2)' }} />
          <span>Timeless Clicks Studio</span>
          <span style={{ width: '4px', height: '4px', borderRadius: '50%', background: 'rgba(255,255,255,0.2)' }} />
          <span style={{ color: '#10b981', display: 'flex', alignItems: 'center', gap: '4px' }}>
            Auto Saved <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><polyline points="20 6 9 17 4 12"></polyline></svg>
          </span>
        </div>

        {/* Undo/Redo Controls - Floating Top Right */}
        <div style={{
          position: 'absolute',
          top: isMobile ? '12px' : '24px',
          right: isMobile ? '12px' : '24px',
          zIndex: 10,
          display: 'flex',
          gap: '8px',
          background: 'rgba(255,255,255,0.04)',
          backdropFilter: 'blur(20px)',
          borderRadius: '12px',
          padding: '6px',
          border: '1px solid rgba(255,255,255,0.08)',
        }}>
          <button 
            onClick={undo} 
            disabled={!canUndo} 
            style={{ 
              padding: '8px 12px',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              border: 'none',
              borderRadius: '8px',
              background: 'transparent',
              color: canUndo ? '#fff' : 'rgba(255,255,255,0.3)',
              cursor: canUndo ? 'pointer' : 'not-allowed',
              transition: 'all 0.2s',
              fontSize: '0.85rem',
              fontWeight: 500
            }}
            onMouseEnter={e => { if(canUndo) { e.currentTarget.style.background = 'rgba(255,255,255,0.1)'; e.currentTarget.style.transform = 'translateY(-1px)'; }}}
            onMouseLeave={e => { if(canUndo) { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.transform = 'translateY(0)'; }}}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/></svg>
            <span className="hide-on-mobile">Undo</span>
          </button>
          <div style={{ width: '1px', background: 'rgba(255,255,255,0.1)', margin: '4px 0' }} />
          <button 
            onClick={redo} 
            disabled={!canRedo} 
            style={{ 
              padding: '8px 12px',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              border: 'none',
              borderRadius: '8px',
              background: 'transparent',
              color: canRedo ? '#fff' : 'rgba(255,255,255,0.3)',
              cursor: canRedo ? 'pointer' : 'not-allowed',
              transition: 'all 0.2s',
              fontSize: '0.85rem',
              fontWeight: 500
            }}
            onMouseEnter={e => { if(canRedo) { e.currentTarget.style.background = 'rgba(255,255,255,0.1)'; e.currentTarget.style.transform = 'translateY(-1px)'; }}}
            onMouseLeave={e => { if(canRedo) { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.transform = 'translateY(0)'; }}}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M21 7v6h-6"/><path d="M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3l3 2.7"/></svg>
            <span className="hide-on-mobile">Redo</span>
          </button>
        </div>

        {/* Zoom Controls — floating right-edge cluster, shares state with pinch gestures */}
        <div style={{
          position: 'absolute',
          top: '50%',
          right: isMobile ? '8px' : '16px',
          transform: 'translateY(-50%)',
          zIndex: 20,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '2px',
          background: 'rgba(18,12,26,0.7)',
          backdropFilter: 'blur(20px)',
          WebkitBackdropFilter: 'blur(20px)',
          borderRadius: '22px',
          padding: '6px',
          border: '1px solid rgba(255,255,255,0.1)',
          boxShadow: '0 10px 30px rgba(0,0,0,0.35)',
        }}>
          <button onClick={zoomIn} title="Zoom in" style={zoomBtnStyle}
            onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.1)'}
            onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          </button>
          <button onClick={zoomReset} title="Reset / fit to screen" style={{
            minWidth: '42px', height: '24px', border: 'none', borderRadius: '10px',
            background: 'transparent', color: 'var(--text-secondary)', cursor: 'pointer',
            fontSize: '0.72rem', fontWeight: 700,
          }}>
            {Math.round(zoom * 100)}%
          </button>
          <button onClick={zoomOut} title="Zoom out" style={zoomBtnStyle}
            onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.1)'}
            onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="5" y1="12" x2="19" y2="12"/></svg>
          </button>
          <div style={{ height: '1px', width: '70%', background: 'rgba(255,255,255,0.12)', margin: '3px 0' }} />
          <button onClick={fitToScreen} title="Fit to screen" style={zoomBtnStyle}
            onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.1)'}
            onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M16 3h3a2 2 0 0 1 2 2v3"/><path d="M8 21H5a2 2 0 0 1-2-2v-3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/></svg>
          </button>
          <button onClick={zoomReset} title="Reset zoom" style={zoomBtnStyle}
            onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.1)'}
            onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 2v6h6"/><path d="M3 13a9 9 0 1 0 3-7.7L3 8"/></svg>
          </button>
        </div>

        {/* Gesture workspace — pinch to zoom, drag to pan. The poster stays at
            its true A4 size; zoom/pan are applied as a visual transform only. */}
        <div
          ref={workspaceRef}
          style={{
            flex: 1,
            overflow: 'hidden',
            position: 'relative',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            touchAction: 'none',
          }}
        >
          <div
            ref={stageRef}
            className="canvas-frame"
            style={{
              width: `${POSTER_W}px`,
              height: `${POSTER_H}px`,
              background: '#fff',
              borderRadius: '8px',
              overflow: 'hidden',
              flexShrink: 0,
              border: '1px solid rgba(255,255,255,0.1)',
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: 'center center',
              transition: isGesturing ? 'none' : 'transform 0.18s ease-out',
              willChange: 'transform',
            }}
          >
            <iframe 
              ref={iframeRef}
              src={`./templates/${templateId}/template.html`}
              title="Template Preview"
              onLoad={handleIframeLoad}
              style={{
                width: `${POSTER_W}px`,
                height: `${POSTER_H}px`,
                border: 'none',
                background: '#fff',
                display: 'block',
              }}
            />
          </div>
        </div>
      </main>

      {/* ─── Compact floating toolbar (bottom-center) ─── */}
      <div
        style={{
          position: 'absolute',
          bottom: `calc(${isMobile ? '14px' : '22px'} + env(safe-area-inset-bottom))`,
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 30,
          display: 'flex',
          alignItems: 'center',
          gap: '2px',
          padding: '6px',
          borderRadius: '20px',
          background: 'rgba(18,12,26,0.78)',
          backdropFilter: 'blur(24px)',
          WebkitBackdropFilter: 'blur(24px)',
          border: '1px solid rgba(255,255,255,0.1)',
          boxShadow: '0 12px 40px rgba(0,0,0,0.45)',
          maxWidth: 'calc(100vw - 20px)',
        }}
      >
        {[
          { key: 'type', label: 'Text', icon: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="4 7 4 4 20 4 20 7"/><line x1="9" y1="20" x2="15" y2="20"/><line x1="12" y1="4" x2="12" y2="20"/></svg> },
          { key: 'color', label: 'Color', icon: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="3"/></svg> },
          { key: 'image', label: 'Image', icon: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg> },
          { key: 'ai', label: 'AI', icon: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 3l1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3L12 3z"/></svg> },
          { key: 'export', label: 'Print', icon: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg> },
        ].map((t) => {
          const active = activePanel === t.key;
          const hero = t.key === 'ai';
          const disabled = t.key === 'export' && isExporting;
          return (
            <button
              key={t.key}
              disabled={disabled}
              onClick={() => {
                if (t.key === 'image') { setShowInboxModal(true); return; }
                if (t.key === 'export') { handleExport(); return; }
                setActivePanel(active ? 'none' : (t.key as 'type' | 'color' | 'ai'));
              }}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '2px',
                minWidth: isMobile ? '58px' : '68px',
                padding: '8px 6px',
                border: 'none',
                borderRadius: '14px',
                cursor: disabled ? 'not-allowed' : 'pointer',
                color: active || hero ? '#fff' : 'var(--text-secondary)',
                background: hero
                  ? 'linear-gradient(135deg, #762F43, #B99A65)'
                  : active ? 'rgba(255,255,255,0.12)' : 'transparent',
                opacity: disabled ? 0.6 : 1,
                transition: 'all 0.18s',
              }}
            >
              {t.key === 'export' && isExporting
                ? <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="tc-spin"><path d="M21 12a9 9 0 1 1-6.2-8.5"/></svg>
                : t.icon}
              <span style={{ fontSize: '0.62rem', fontWeight: 600 }}>
                {t.key === 'export' && isExporting ? '...' : t.label}
              </span>
            </button>
          );
        })}
      </div>

      {/* ─── Typography panel ─── */}
      <BottomSheet
        open={activePanel === 'type'}
        onClose={() => setActivePanel('none')}
        title="Typography"
        icon={<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#762F43" strokeWidth="2"><polyline points="4 7 4 4 20 4 20 7"/><line x1="9" y1="20" x2="15" y2="20"/><line x1="12" y1="4" x2="12" y2="20"/></svg>}
      >
        {selectedFontSize === null ? (
          <div style={{ padding: '18px 12px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.85rem', background: 'rgba(255,255,255,0.03)', borderRadius: '12px' }}>
            Tap a text element on the poster to edit it.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>Size</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <button onClick={() => changeFontSize((selectedFontSize || 16) - 1)} style={stepBtn}>−</button>
                <input
                  type="number"
                  value={selectedFontSize ?? ''}
                  onChange={(e) => changeFontSize(parseFloat(e.target.value))}
                  style={{ width: '64px', textAlign: 'center', padding: '8px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(0,0,0,0.3)', color: '#fff', fontSize: '0.9rem', fontWeight: 600, outline: 'none' }}
                />
                <span style={{ color: 'var(--text-secondary)', fontSize: '0.8rem' }}>px</span>
                <button onClick={() => changeFontSize((selectedFontSize || 16) + 1)} style={stepBtn}>+</button>
              </div>
            </div>
            <div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>Style &amp; alignment</div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                <button onClick={toggleBold} style={toggleBtn(selectedBold)}><span style={{ fontWeight: 800, fontSize: '0.95rem' }}>B</span></button>
                <button onClick={toggleItalic} style={toggleBtn(selectedItalic)}><span style={{ fontStyle: 'italic', fontSize: '0.95rem', fontFamily: 'Georgia, serif' }}>I</span></button>
                <div style={{ width: '1px', height: '28px', background: 'rgba(255,255,255,0.12)', margin: '0 2px' }} />
                <button onClick={() => setAlign('left')} style={toggleBtn(selectedAlign === 'left')}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="15" y2="12"/><line x1="3" y1="18" x2="18" y2="18"/></svg></button>
                <button onClick={() => setAlign('center')} style={toggleBtn(selectedAlign === 'center')}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="3" y1="6" x2="21" y2="6"/><line x1="7" y1="12" x2="17" y2="12"/><line x1="5" y1="18" x2="19" y2="18"/></svg></button>
                <button onClick={() => setAlign('right')} style={toggleBtn(selectedAlign === 'right')}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="3" y1="6" x2="21" y2="6"/><line x1="9" y1="12" x2="21" y2="12"/><line x1="6" y1="18" x2="21" y2="18"/></svg></button>
              </div>
            </div>
            <div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>Font family</div>
              <select
                value={selectedFontFamily}
                onChange={(e) => setFontFamily(e.target.value)}
                style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(0,0,0,0.3)', color: '#fff', fontSize: '0.85rem', outline: 'none' }}
              >
                <option value="">Template default</option>
                <option value="'Inter', sans-serif">Inter (Sans)</option>
                <option value="'Clash Display', sans-serif">Clash Display</option>
                <option value="Georgia, 'Times New Roman', serif">Georgia (Serif)</option>
                <option value="'Courier New', monospace">Courier (Mono)</option>
                <option value="Arial, Helvetica, sans-serif">Arial</option>
              </select>
            </div>
          </div>
        )}
      </BottomSheet>

      {/* ─── Color panel ─── */}
      <BottomSheet
        open={activePanel === 'color'}
        onClose={() => setActivePanel('none')}
        title="Color"
        icon={<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#762F43" strokeWidth="2"><circle cx="13.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="10.5" r="2.5"/><circle cx="6.5" cy="12.5" r="2.5"/><path d="M12 2a10 10 0 1 0 0 20c1.7 0 3-1.3 3-3 0-.8-.3-1.5-.8-2a3 3 0 0 1 2.2-5H18a4 4 0 0 0 4-4c0-3.9-4.5-6-10-6z"/></svg>}
      >
        {selectedFontSize === null ? (
          <div style={{ padding: '18px 12px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.85rem', background: 'rgba(255,255,255,0.03)', borderRadius: '12px' }}>
            Tap a text element on the poster to recolor it.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Current</span>
              <span style={{ fontFamily: 'monospace', fontSize: '0.85rem', background: 'rgba(255,255,255,0.1)', padding: '3px 8px', borderRadius: '6px' }}>{selectedFontColor.toUpperCase()}</span>
            </div>
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              {['#000000','#ffffff','#e62429','#f59e0b','#10b981','#3b82f6','#8b5cf6','#ec4899','#6b7280'].map(c => (
                <button
                  key={c}
                  title={c}
                  onClick={() => applyColor(c)}
                  style={{
                    width: '30px', height: '30px', borderRadius: '50%', border: 'none', background: c, cursor: 'pointer',
                    boxShadow: selectedFontColor.toLowerCase() === c ? '0 0 0 3px rgba(255,255,255,0.85)' : 'inset 0 0 0 1px rgba(0,0,0,0.2)',
                    transform: selectedFontColor.toLowerCase() === c ? 'scale(1.1)' : 'scale(1)', transition: 'all 0.15s',
                  }}
                />
              ))}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <label style={{ position: 'relative', width: '40px', height: '40px', flexShrink: 0, cursor: 'pointer' }}>
                <input type="color" value={/^#[0-9a-fA-F]{6}$/.test(selectedFontColor) ? selectedFontColor : '#000000'} onChange={(e) => applyColor(e.target.value)} style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer' }} />
                <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: 'conic-gradient(from 0deg, #f87171, #fbbf24, #34d399, #60a5fa, #a78bfa, #f472b6, #f87171)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontWeight: 700, textShadow: '0 0 4px rgba(0,0,0,0.7)' }}>+</div>
              </label>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>Custom HEX</div>
                <input
                  type="text"
                  value={selectedFontColor}
                  placeholder="#RRGGBB"
                  onChange={(e) => {
                    let v = e.target.value.trim();
                    if (v && !v.startsWith('#')) v = '#' + v;
                    setSelectedFontColor(v);
                    if (/^#[0-9a-fA-F]{6}$/.test(v)) applyColor(v);
                  }}
                  style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(0,0,0,0.3)', color: '#fff', fontFamily: 'monospace', fontSize: '0.85rem', outline: 'none' }}
                />
              </div>
            </div>
          </div>
        )}
      </BottomSheet>

      {/* ─── AI Director panel (compact — keeps the poster visible) ─── */}
      <BottomSheet
        open={activePanel === 'ai'}
        onClose={() => setActivePanel('none')}
        title="AI Director"
        heightVh={25}
        icon={<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#762F43" strokeWidth="2"><path d="M12 3l1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3L12 3z"/></svg>}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {!apiKey && (
            <div style={{ fontSize: '0.75rem', color: '#FFD166', background: 'rgba(247,201,72,0.1)', border: '1px solid rgba(247,201,72,0.3)', borderRadius: '8px', padding: '8px 10px' }}>
              Add your Gemini API key in Home → Settings to enable AI editing.
            </div>
          )}
          <textarea
            placeholder="✨ e.g. Make this headline more emotional, or shift the theme to warm tones..."
            value={aiPrompt}
            onChange={(e) => setAiPrompt(e.target.value)}
            style={{ width: '100%', minHeight: '46px', resize: 'none', padding: '9px', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(0,0,0,0.3)', color: '#fff', fontSize: '0.85rem', outline: 'none', lineHeight: 1.3 }}
          />
          {recentPrompts.length > 0 && (
            <div style={{ display: 'flex', gap: '6px', overflowX: 'auto', paddingBottom: '2px' }}>
              {recentPrompts.map((p, i) => (
                <button
                  key={i}
                  onClick={() => setAiPrompt(p)}
                  title={p}
                  style={{ flexShrink: 0, maxWidth: '160px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', padding: '6px 10px', borderRadius: '14px', border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.05)', color: '#d1d5db', fontSize: '0.72rem', cursor: 'pointer' }}
                >
                  {p}
                </button>
              ))}
            </div>
          )}
          <button
            onClick={handleAiSubmit}
            disabled={isAiLoading}
            className="btn-gradient"
            style={{ width: '100%', padding: '11px', borderRadius: '10px', fontSize: '0.88rem', fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', cursor: isAiLoading ? 'not-allowed' : 'pointer', opacity: isAiLoading ? 0.75 : 1 }}
          >
            {isAiLoading ? (
              <><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="tc-spin"><path d="M21 12a9 9 0 1 1-6.2-8.5"/></svg> Generating...</>
            ) : (
              <><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 3l1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3L12 3z"/></svg> AI Generate</>
            )}
          </button>
        </div>
      </BottomSheet>

      {showInboxModal && (
        <InboxModal 
          onClose={() => setShowInboxModal(false)}
          onSelectPhoto={handleInboxPhotoSelect}
          onUploadFromDevice={() => {
            setShowInboxModal(false);
            fileInputRef.current?.click();
          }}
        />
      )}
    </div>
  );
};

export default EditorPage;
