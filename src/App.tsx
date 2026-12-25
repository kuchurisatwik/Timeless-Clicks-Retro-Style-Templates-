import { useEffect, useRef } from 'react';
import { HashRouter as Router, Routes, Route, useNavigate, useLocation } from 'react-router-dom';
import TemplatesPage from './pages/TemplatesPage';
import EditorPage from './pages/EditorPage';
import AutoModePage from './pages/AutoModePage';
import AutoUpdater from './components/AutoUpdater';
import './index.css';

// Mobile navigation gesture: swipe in from the left or right screen edge to go back.
function EdgeSwipeBack() {
  const navigate = useNavigate();
  const location = useLocation();
  const st = useRef<{ edge: 'l' | 'r' | null; x: number; y: number; done: boolean }>({ edge: null, x: 0, y: 0, done: false });

  useEffect(() => {
    const EDGE = 30;       // px from the screen edge where a back-swipe may start
    const THRESHOLD = 70;  // px of horizontal travel needed to trigger

    const onStart = (e: TouchEvent) => {
      // Only when there is somewhere to go back to (i.e. not on the home route).
      if (location.pathname === '/' || e.touches.length !== 1) { st.current.edge = null; return; }
      const t = e.touches[0];
      if (t.clientX <= EDGE) st.current = { edge: 'l', x: t.clientX, y: t.clientY, done: false };
      else if (t.clientX >= window.innerWidth - EDGE) st.current = { edge: 'r', x: t.clientX, y: t.clientY, done: false };
      else st.current.edge = null;
    };
    const onMove = (e: TouchEvent) => {
      const s = st.current;
      if (!s.edge || s.done || e.touches.length !== 1) return;
      const t = e.touches[0];
      const dx = t.clientX - s.x;
      const dy = t.clientY - s.y;
      // Mostly-horizontal travel inward from the edge triggers a single back navigation.
      if (Math.abs(dx) > Math.abs(dy) * 1.3 && ((s.edge === 'l' && dx > THRESHOLD) || (s.edge === 'r' && dx < -THRESHOLD))) {
        s.done = true;
        s.edge = null;
        navigate(-1);
      }
    };
    const onEnd = () => { st.current.edge = null; };

    window.addEventListener('touchstart', onStart, { passive: true, capture: true });
    window.addEventListener('touchmove', onMove, { passive: true, capture: true });
    window.addEventListener('touchend', onEnd, true);
    window.addEventListener('touchcancel', onEnd, true);
    return () => {
      window.removeEventListener('touchstart', onStart, true);
      window.removeEventListener('touchmove', onMove, true);
      window.removeEventListener('touchend', onEnd, true);
      window.removeEventListener('touchcancel', onEnd, true);
    };
  }, [location.pathname, navigate]);

  return null;
}

function App() {
  return (
    <>
      <AutoUpdater />
      <Router>
        <EdgeSwipeBack />
        <Routes>
          <Route path="/" element={<TemplatesPage />} />
          <Route path="/editor/:templateId" element={<EditorPage />} />
          <Route path="/auto/:templateId" element={<AutoModePage />} />
        </Routes>
      </Router>
    </>
  );
}

export default App;
