import { useState } from 'react';
import { Link } from 'react-router-dom';
import EntrySplash from '../components/EntrySplash.jsx';
import Icon from '../components/ui/Icon.jsx';
import { ONBOARDING_ROLES } from '../lib/onboarding.js';
import { FOOD_IMAGES } from '../lib/foodImages.js';

/**
 * Entry screen: wordmark animation lifts to reveal the role chooser over a
 * full-bleed food photograph. Mobile-first, with the copy and role pills
 * anchored low like a native app welcome screen; on desktop the food stays
 * visible on the right while the chooser sits lower-left.
 */
export default function Welcome() {
  const [entered, setEntered] = useState(false);
  const roles = Object.values(ONBOARDING_ROLES);

  return (
    <div className="welcome-screen relative min-h-[100dvh] overflow-hidden bg-ink text-white">
      {!entered && <EntrySplash onDone={() => setEntered(true)} />}

      {/* Real Nigerian food photograph — credit in /image-credits.txt */}
      <img
        src={FOOD_IMAGES.soups.src}
        srcSet={FOOD_IMAGES.soups.srcSet}
        sizes="100vw"
        alt=""
        aria-hidden="true"
        fetchPriority="high"
        className="absolute inset-0 h-full w-full object-cover object-[72%_center] sm:object-[68%_center] lg:object-center"
      />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        {/* Keep the food appetising while guaranteeing text contrast. */}
        <div className="absolute inset-0 bg-black/25" />
        <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(12,7,5,0.88)_0%,rgba(12,7,5,0.68)_42%,rgba(12,7,5,0.12)_78%,rgba(12,7,5,0.28)_100%)]" />
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(12,7,5,0.58)_0%,transparent_28%,transparent_42%,rgba(12,7,5,0.88)_100%)]" />
        <div className="absolute -left-32 bottom-0 h-96 w-96 rounded-full bg-pepper/20 blur-3xl" />
      </div>

      <div className="relative mx-auto flex min-h-[100dvh] w-full max-w-7xl flex-col px-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-[calc(1.25rem+env(safe-area-inset-top))] sm:px-8 lg:pb-12">
        <header className="flex items-center justify-between">
          <p className="font-display text-2xl font-bold tracking-[-0.04em] drop-shadow-[0_2px_12px_rgba(0,0,0,0.65)]">
            Deli<span className="text-pepper">xious</span><span className="text-gold">.</span>
          </p>
          <Link
            to="/login"
            className="inline-flex min-h-11 items-center rounded-full border border-white/35 bg-black/35 px-5 text-sm font-semibold shadow-lg shadow-black/25 backdrop-blur-xl transition hover:bg-black/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold"
          >
            Log in
          </Link>
        </header>

        <div className="flex min-w-0 flex-1 items-end py-8 sm:py-10 lg:py-12 [@media(max-height:500px)]:py-3">
          <section
            aria-labelledby="welcome-heading"
            className={`welcome-copy min-w-0 max-w-2xl ${entered ? 'entry-rise' : 'opacity-0'}`}
          >
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.22em] text-gold drop-shadow-[0_2px_10px_rgba(0,0,0,0.8)]">
              Order · Sell · Deliver
            </p>
            <h1
              id="welcome-heading"
              className="mt-3 font-display text-[2.55rem] font-bold leading-[1.05] tracking-tight drop-shadow-[0_3px_18px_rgba(0,0,0,0.75)] sm:text-6xl [@media(max-height:500px)]:mt-1 [@media(max-height:500px)]:text-4xl"
            >
              Choose your role.
            </h1>
            <p className="mt-4 max-w-md text-base leading-relaxed text-white/90 [@media(max-height:500px)]:mt-2 drop-shadow-[0_2px_12px_rgba(0,0,0,0.85)]">
              Order food, sell from your kitchen, or earn delivering it — all in one place.
            </p>

            <div className="welcome-role-grid mt-8 grid max-w-xl gap-3 sm:grid-cols-2 [@media(max-height:500px)]:mt-4 [@media(max-height:500px)]:gap-2">
              {roles.map((role, index) => (
                <Link
                  key={role.slug}
                  to={`/onboarding/${role.slug}`}
                  className={`group flex min-h-[76px] items-center gap-4 [@media(max-height:500px)]:min-h-[60px] rounded-full border border-white/30 bg-black/45 py-3 pl-4 pr-5 shadow-xl shadow-black/30 backdrop-blur-xl transition hover:border-gold/70 hover:bg-black/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold ${index === 2 ? 'sm:col-span-2' : ''}`}
                >
                  <span className="welcome-role-icon grid h-12 w-12 shrink-0 place-items-center rounded-full bg-pepper text-white shadow-lg shadow-pepper/40">
                    <Icon name={role.icon} size={23} />
                  </span>
                  <span className="min-w-0 text-left">
                    <span className="block font-display text-lg font-bold leading-tight">{role.heading}</span>
                    <span className="block text-sm leading-snug text-white/80">{role.tagline}</span>
                  </span>
                  <Icon
                    name="arrow-right"
                    size={20}
                    className="ml-auto shrink-0 text-white/70 transition group-hover:translate-x-1 group-hover:text-gold"
                  />
                </Link>
              ))}
            </div>

            <p className="mt-7 text-sm text-white/85 [@media(max-height:500px)]:mt-3 drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]">
              Already have an account?{' '}
              <Link to="/login" className="font-semibold text-gold underline-offset-4 hover:underline">
                Log in
              </Link>
              {' '}·{' '}
              <Link to="/explore" className="font-semibold text-white underline-offset-4 hover:underline">
                Just browsing
              </Link>
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
