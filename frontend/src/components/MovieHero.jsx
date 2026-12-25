import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from './ui/Icon.jsx';
import {HeroSkeleton} from './Skeleton.jsx';

/* Movie-site hero: full-bleed slide crossfades on a timer while the
   poster thumbnail strip and progress bars change at the same time. */
export default function MovieHero({ slides = [], loading = false }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const touchX = useRef(null);
  const count = slides.length;

  useEffect(() => { setIndex(0); }, [slides[0]?.img]);

  useEffect(() => {
    if (paused || count < 2) return undefined;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      setIndex(i => (i + 1) % count);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [paused, count, index]);

  if (loading || !count) return <HeroSkeleton/>;
  const slide = slides[index % count];
  const go = d => setIndex(i => (i + d + count) % count);

  return (
    <section
      aria-roledescription="carousel" aria-label="Featured food"
      className="relative isolate overflow-hidden rounded-[28px] bg-black text-white shadow-[0_24px_70px_rgba(0,0,0,0.45)] sm:rounded-[36px]"
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={e => { if (!e.currentTarget.contains(e.relatedTarget)) setPaused(false); }}
      onTouchStart={e => { touchX.current = e.touches[0].clientX; setPaused(true); }}
      onTouchEnd={e => {
        const dx = e.changedTouches[0].clientX - (touchX.current ?? 0);
        if (Math.abs(dx) > 42) go(dx < 0 ? 1 : -1);
        touchX.current = null; setPaused(false);
      }}
    >
      <div className="skeleton absolute inset-0" aria-hidden="true"/>
      <div className="relative h-[68svh] min-h-[440px] max-h-[640px] sm:h-[72svh]">
        {slides.map((s, i) => (
          <img key={s.img + i} src={s.img} srcSet={s.srcSet} sizes="(max-width: 640px) 100vw, 1200px" alt={i === index ? s.name : ''} aria-hidden={i !== index}
            loading={i === 0 ? 'eager' : 'lazy'} decoding="async" draggable="false"
            className={'absolute inset-0 h-full w-full select-none object-cover transition-opacity duration-1000 ' +
              (i === index ? 'opacity-100 movie-kenburns' : 'opacity-0')} />
        ))}
        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/25 to-black/10" />
        <div className="absolute inset-0 bg-gradient-to-r from-black/55 via-transparent to-transparent" />

        {/* progress bars */}
        <div className="absolute inset-x-4 top-4 z-20 flex gap-1.5 sm:inset-x-8 sm:top-6" aria-hidden="true">
          {slides.map((s, i) => (
            <span key={i} className="h-1 flex-1 overflow-hidden rounded-full bg-white/30">
              <span className={'block h-full rounded-full bg-white ' +
                (i < index ? 'w-full' : i === index ? (paused ? 'w-1/2' : 'movie-progress w-full') : 'w-0')} />
            </span>
          ))}
        </div>

        {/* title block — name, price, one button. Nothing else. */}
        <div key={index} className="movie-rise absolute bottom-24 left-4 right-4 z-10 sm:bottom-28 sm:left-20 sm:right-auto sm:max-w-xl">
          {slide.tag && <p className="mb-2 inline-flex rounded-full bg-pepper px-3 py-1 text-[11px] font-bold uppercase tracking-wider">{slide.tag}</p>}
          <h1 className="font-display text-[clamp(2.4rem,8vw,4.6rem)] font-bold leading-[0.98] tracking-tight drop-shadow-lg">{slide.name}</h1>
          <div className="mt-3 flex items-center gap-3 text-sm font-semibold">
            {slide.price && <span className="rounded-full bg-white px-3 py-1 text-ink">{slide.price}</span>}
            {slide.rating > 0 && <span className="inline-flex items-center gap-1"><Icon name="star" size={15} className="fill-[#FFC46B] text-[#FFC46B]"/>{slide.rating.toFixed(1)}</span>}
            {slide.sub && <span className="truncate text-white/85">{slide.sub}</span>}
          </div>
          <Link to={slide.to} className="mt-5 inline-flex min-h-12 items-center gap-2 rounded-full bg-pepper px-7 py-3 text-sm font-bold shadow-lg shadow-pepper/40 transition hover:-translate-y-0.5">
            Order <Icon name="chevron" size={17}/>
          </Link>
        </div>

        {/* poster thumbnails, in sync with the big slide */}
        <div className="no-scrollbar absolute inset-x-4 bottom-4 z-20 flex gap-2.5 overflow-x-auto pb-1 sm:inset-x-8 sm:bottom-6 sm:justify-end">
          {slides.map((s, i) => (
            <button key={i} type="button" onClick={() => setIndex(i)}
              aria-label={'Show ' + s.name} aria-current={i === index}
              className={'relative aspect-[2/3] w-12 shrink-0 overflow-hidden rounded-lg transition-all duration-500 sm:w-16 ' +
                (i === index ? 'ring-2 ring-white scale-105' : 'opacity-55 hover:opacity-90')}>
              <img src={s.img} srcSet={s.srcSet} sizes="64px" alt="" loading="lazy" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>

        {count > 1 && <>
          <button type="button" onClick={() => go(-1)} aria-label="Previous"
            className="absolute left-3 top-1/2 z-20 hidden h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-black/45 backdrop-blur-md transition hover:bg-black/70 sm:grid">
            <Icon name="chevron" size={18} className="rotate-180"/>
          </button>
          <button type="button" onClick={() => go(1)} aria-label="Next"
            className="absolute right-3 top-1/2 z-20 hidden h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-black/45 backdrop-blur-md transition hover:bg-black/70 sm:grid">
            <Icon name="chevron" size={18}/>
          </button>
        </>}
        <span className="sr-only" aria-live="polite">{slide.name}, {index + 1} of {count}</span>
      </div>
    </section>
  );
}
