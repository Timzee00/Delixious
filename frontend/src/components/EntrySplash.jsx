import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

/**
 * Delixious entry animation — original top-down delivery-map sequence.
 *
 * A rider follows a winding road across a stylised neighbourhood map,
 * leaving a red route trail: Order in → Picked up → On the way →
 * Delivered. The camera then zooms out to the whole map and the
 * DELIXIOUS wordmark/tagline reveal before the overlay lifts to the
 * food role chooser underneath.
 *
 * Inspired by the *pattern* of map-route delivery intros; all artwork,
 * geometry, colours and copy here are original to Delixious.
 * Skippable, plays once per browser session on `/`, always on
 * `/welcome`, and honours prefers-reduced-motion (static final frame).
 */
export const ENTRY_SEEN_KEY = 'delixious-entry-seen';

const ROUTE_PATH =
  'M 170 660 C 170 560, 170 500, 170 430 C 170 350, 210 300, 300 272 ' +
  'C 400 240, 470 268, 540 228 C 620 182, 700 210, 742 150 ' +
  'C 765 118, 765 92, 765 58';

const STAGES = [
  { label: 'Order in', until: 0.24 },
  { label: 'Picked up', until: 0.46 },
  { label: 'On the way', until: 0.82 },
  { label: 'Delivered', until: 1.01 },
];

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (v) => { const t = clamp01(v); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

/* Deterministic neighbourhood blocks / trees so every load matches. */
const BLOCKS = [
  [40, 60, 120, 92], [205, 42, 150, 104], [405, 58, 118, 88], [565, 36, 132, 96],
  [812, 64, 140, 100], [36, 205, 104, 118], [330, 150, 128, 92], [828, 218, 126, 112],
  [52, 378, 86, 108], [292, 356, 142, 104], [520, 330, 126, 112], [806, 386, 148, 104],
  [300, 512, 150, 112], [540, 500, 138, 118], [790, 548, 150, 104], [36, 548, 88, 96],
];
const TREES = [
  [188, 176], [224, 196], [386, 128], [548, 168], [806, 188], [118, 346],
  [262, 452], [486, 442], [700, 356], [742, 392], [238, 604], [492, 622],
  [716, 584], [884, 510], [650, 96], [96, 118],
];

function stageFor(progress) {
  return STAGES.findIndex((s) => progress < s.until);
}

export default function EntrySplash({ onDone, duration = 5200 }) {
  const [leaving, setLeaving] = useState(false);
  const [progress, setProgress] = useState(0);
  const [reduced, setReduced] = useState(false);
  const [aspect, setAspect] = useState(() =>
    typeof window !== 'undefined' && window.innerHeight ? window.innerWidth / window.innerHeight : 1.6);
  const doneRef = useRef(false);
  const pathRef = useRef(null);
  const [routeLength, setRouteLength] = useState(1200);

  const finish = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    try { window.sessionStorage.setItem(ENTRY_SEEN_KEY, '1'); } catch { /* private mode */ }
    setLeaving(true);
    window.setTimeout(() => onDone?.(), 550);
  }, [onDone]);

  useEffect(() => {
    const onResize = () => setAspect(window.innerWidth / Math.max(1, window.innerHeight));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    setReduced(Boolean(prefersReduced));
    if (pathRef.current?.getTotalLength) {
      try { setRouteLength(pathRef.current.getTotalLength()); } catch { /* jsdom */ }
    }
    if (prefersReduced) {
      setProgress(1);
      const timer = window.setTimeout(finish, 900);
      return () => window.clearTimeout(timer);
    }
    let frame;
    const start = performance.now();
    const tick = (now) => {
      const t = clamp01((now - start) / duration);
      setProgress(t);
      if (t < 1) frame = requestAnimationFrame(tick);
      else finish();
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [duration, finish]);

  /* Rider travels the route during the first 84% of the timeline,
     easing gently at pickup and arrival; the rest is zoom-out/logo. */
  const travel = smooth(clamp01(progress / 0.84));
  const rider = useMemo(() => {
    const path = pathRef.current;
    if (!path?.getPointAtLength || !routeLength) return { x: 170, y: 660, angle: -90 };
    try {
      const at = travel * routeLength;
      const p = path.getPointAtLength(at);
      const ahead = path.getPointAtLength(Math.min(routeLength, at + 2));
      const behind = path.getPointAtLength(Math.max(0, at - 2));
      const angle = (Math.atan2(ahead.y - behind.y, ahead.x - behind.x) * 180) / Math.PI;
      return { x: p.x, y: p.y, angle };
    } catch {
      return { x: 170, y: 660, angle: -90 };
    }
    // routeLength settles after mount; progress drives re-render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [travel, routeLength, progress]);

  /* Camera: follow the rider zoomed-in, then zoom out to whole map.
     Portrait phones slice-crop the 1000x700 map, so they follow wider
     (rider centred) and zoom out further until the full route fits. */
  const portrait = aspect < 1;
  const visibleWidth = Math.min(1000, 700 * aspect);
  const followScale = portrait ? 1.05 : 1.55;
  const finalScale = portrait ? visibleWidth / 1040 : 1;
  const zoomOut = smooth(clamp01((progress - 0.8) / 0.18));
  const scale = reduced ? finalScale : lerp(followScale, finalScale, zoomOut);
  const focusX = reduced ? 500 : lerp(rider.x, 500, zoomOut);
  const focusY = reduced ? 330 : lerp(rider.y, portrait ? 320 : 350, zoomOut);
  const camera = `translate(500 350) scale(${scale.toFixed(3)}) translate(${(-focusX).toFixed(1)} ${(-focusY).toFixed(1)})`;

  const stageIndex = stageFor(progress);
  const logoIn = reduced ? 1 : smooth(clamp01((progress - 0.84) / 0.13));

  return (
    <div
      role="dialog"
      aria-label="Delixious is loading"
      data-testid="entry-splash"
      data-stage={STAGES[stageIndex].label}
      className={`fixed inset-0 z-[90] overflow-hidden bg-[#F7EFE0] text-ink transition-transform duration-[550ms] ease-[cubic-bezier(.76,0,.24,1)] ${leaving ? '-translate-y-full' : 'translate-y-0'}`}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 1000 700"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 h-full w-full"
      >
        <defs>
          <pattern id="delixious-map-grid" width="72" height="72" patternUnits="userSpaceOnUse">
            <path d="M72 0H0V72" fill="none" stroke="#E9DCC4" strokeWidth="2" />
          </pattern>
        </defs>
        <rect width="1000" height="700" fill="#F7EFE0" />
        <g transform={camera}>
          <rect x="-400" y="-300" width="1800" height="1300" fill="url(#delixious-map-grid)" />
          {BLOCKS.map(([x, y, w, h], i) => (
            <rect key={i} x={x} y={y} width={w} height={h} rx="18"
              fill={i % 3 === 0 ? '#F3DFC2' : i % 3 === 1 ? '#EFE6D2' : '#F6E8CF'} />
          ))}
          {TREES.map(([x, y], i) => (
            <g key={i} fill="#7FB069">
              <circle cx={x} cy={y} r="11" opacity="0.85" />
              <circle cx={x + 13} cy={y + 7} r="8" opacity="0.65" />
              <circle cx={x - 12} cy={y + 8} r="7" opacity="0.55" />
            </g>
          ))}

          {/* Road */}
          <path d={ROUTE_PATH} fill="none" stroke="#2B211C" strokeWidth="46" strokeLinecap="round" />
          <path d={ROUTE_PATH} fill="none" stroke="#FFF7E8" strokeWidth="3"
            strokeDasharray="16 18" strokeLinecap="round" opacity="0.75" />
          {/* Red route trail already travelled */}
          <path
            ref={pathRef}
            d={ROUTE_PATH}
            fill="none"
            stroke="#E1461D"
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={routeLength}
            strokeDashoffset={routeLength * (1 - travel)}
          />

          {/* Restaurant (pickup) */}
          <g transform="translate(66 392)">
            <rect x="0" y="26" width="76" height="58" rx="8" fill="#FFFFFF" stroke="#E8DCC8" strokeWidth="3" />
            <path d="M-6 30 L8 4 H68 L82 30 Z" fill="#E1461D" />
            <path d="M14 4 L22 30 M38 4 L38 30 M62 4 L54 30" stroke="#F2A93B" strokeWidth="9" />
            <rect x="28" y="48" width="20" height="36" rx="4" fill="#2B211C" />
            <circle cx="38" cy="42" r="5" fill="#F2A93B" />
          </g>

          {/* Home (delivery) */}
          <g transform="translate(806 66)">
            <rect x="0" y="34" width="82" height="62" rx="8" fill="#FFFFFF" stroke="#E8DCC8" strokeWidth="3" />
            <path d="M-8 38 L41 2 L90 38 Z" fill="#B8330F" />
            <rect x="31" y="58" width="20" height="38" rx="4" fill="#2B211C" />
            <rect x="8" y="52" width="14" height="14" rx="3" fill="#F2A93B" />
            <rect x="60" y="52" width="14" height="14" rx="3" fill="#F2A93B" />
          </g>
          <circle cx="765" cy="58" r="13" fill="#2F8F5B" stroke="#FFFFFF" strokeWidth="5" />

          {/* Rider, top-down, pointing along +x before rotation */}
          <g transform={`translate(${rider.x.toFixed(1)} ${rider.y.toFixed(1)}) rotate(${rider.angle.toFixed(1)})`}>
            <ellipse cx="0" cy="4" rx="34" ry="17" fill="#000000" opacity="0.18" />
            <rect x="-30" y="-15" width="26" height="30" rx="7" fill="#E1461D" stroke="#FFFFFF" strokeWidth="3" />
            <path d="M-24 -6 h14 M-24 2 h14" stroke="#F2A93B" strokeWidth="4" strokeLinecap="round" />
            <rect x="-6" y="-7" width="30" height="14" rx="7" fill="#2B211C" />
            <circle cx="27" cy="0" r="9" fill="#2B211C" />
            <circle cx="27" cy="0" r="4" fill="#F2A93B" />
            <circle cx="-8" cy="0" r="8" fill="#2B211C" />
            {/* rider body + helmet */}
            <ellipse cx="6" cy="0" rx="13" ry="10" fill="#241512" />
            <circle cx="13" cy="0" r="8.5" fill="#FFFFFF" stroke="#E1461D" strokeWidth="3.5" />
            <path d="M8 -8 a8.5 8.5 0 0 1 10 0" fill="none" stroke="#F2A93B" strokeWidth="3" strokeLinecap="round" />
            <path d="M4 -9 L16 -13 M4 9 L16 13" stroke="#241512" strokeWidth="5" strokeLinecap="round" />
          </g>
        </g>
      </svg>

      {/* Status pill */}
      <div className="absolute left-1/2 top-[calc(1.25rem+env(safe-area-inset-top))] -translate-x-1/2">
        <p
          aria-live="polite"
          className="flex items-center gap-2.5 whitespace-nowrap rounded-full bg-ink px-6 py-3 font-display text-base font-bold text-white shadow-xl shadow-black/25 sm:text-lg"
        >
          <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-gold" />
          {STAGES[stageIndex].label}
        </p>
        <div aria-hidden="true" className="mt-3 flex justify-center gap-2">
          {STAGES.map((stage, i) => (
            <span key={stage.label}
              className={`h-1.5 rounded-full transition-all duration-500 ${i <= stageIndex ? 'w-8 bg-pepper' : 'w-4 bg-ink/20'}`} />
          ))}
        </div>
      </div>

      {/* Logo reveal after zoom-out */}
      <div
        aria-hidden={logoIn < 0.5}
        className="pointer-events-none absolute inset-x-0 bottom-[calc(2.25rem+env(safe-area-inset-bottom))] flex flex-col items-center px-5 text-center"
        style={{
          opacity: logoIn,
          transform: `translateY(${((1 - logoIn) * 26).toFixed(1)}px) scale(${(0.94 + logoIn * 0.06).toFixed(3)})`,
        }}
      >
        <p className="font-display text-[13vw] font-bold leading-none tracking-[-0.03em] drop-shadow-[0_3px_16px_rgba(247,239,224,0.9)] sm:text-7xl lg:text-8xl">
          Deli<span className="text-pepper">xious</span><span className="text-gold">.</span>
        </p>
        <p className="mt-3 text-sm font-semibold tracking-wide text-ink/80 sm:text-base">
          Good food, close to home.
        </p>
      </div>

      <button
        type="button"
        onClick={finish}
        className="absolute bottom-[calc(1.25rem+env(safe-area-inset-bottom))] right-5 min-h-11 rounded-full border border-ink/20 bg-white/80 px-5 text-sm font-semibold text-ink shadow-lg backdrop-blur transition hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-pepper"
      >
        Skip
      </button>
    </div>
  );
}
