import { useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import FormField from '../components/FormField.jsx';
import Icon from '../components/ui/Icon.jsx';
import { CUISINES, ONBOARDING_ROLES, WEEKDAYS, saveOnboardingDraft, clearOnboardingDraft } from '../lib/onboarding.js';
import api from '../lib/api.js';

const inputSelectClass = 'min-h-11 w-full rounded-xl border border-hairline bg-paper px-3 py-2.5 text-base text-ink focus:border-pepper focus:outline-none focus:ring-2 focus:ring-pepper/20';

function Chips({ label, options, value, onToggle }) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium text-ink">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => {
          const active = value.includes(option);
          return (
            <button
              key={option}
              type="button"
              aria-pressed={active}
              onClick={() => onToggle(option)}
              className={`min-h-11 rounded-full border px-4 text-sm font-semibold transition ${active ? 'border-pepper bg-pepper text-white' : 'border-hairline bg-paper text-ink-soft hover:border-pepper hover:text-pepper'}`}
            >
              {option}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

function SelectField({ label, value, onChange, children }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-ink">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className={inputSelectClass}>
        {children}
      </select>
    </label>
  );
}

export default function Onboarding() {
  const { role: slug } = useParams();
  const config = ONBOARDING_ROLES[slug];
  const { signup } = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    full_name: '', email: '', phone: '', password: '',
    city: 'Lagos', area: '', cuisines: [], spice: 'Medium',
    address: '', landmark: '', instructions: '',
    restaurant_name: '', restaurant_cuisine: 'Nigerian', restaurant_address: '',
    open_time: '09:00', close_time: '22:00', prep_minutes: '25', delivery_radius_km: '5', min_order: '',
    vehicle: 'Motorcycle', plate: '', zones: '', experience: '1-3 years',
    days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], shift: 'Day (8am-6pm)',
    legal_name: '', date_of_birth: '', verify_address: '', cac_number: '',
    agree: false,
  });

  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));
  const toggleList = (key) => (option) => setForm((f) => ({
    ...f,
    [key]: f[key].includes(option) ? f[key].filter((x) => x !== option) : [...f[key], option],
  }));

  const summary = useMemo(() => {
    if (!config) return [];
    const rows = [
      ['Role', config.label],
      ['Name', form.full_name || '—'],
      ['Email', form.email || '—'],
      ['Phone', form.phone || '—'],
      ['City', form.city || '—'],
    ];
    if (slug === 'customer') rows.push(['Area', form.area || '—'], ['Favourites', form.cuisines.join(', ') || '—'], ['Delivery address', form.address || '—']);
    if (slug === 'restaurant') rows.push(['Restaurant', form.restaurant_name || '—'], ['Cuisine', form.restaurant_cuisine], ['Hours', `${form.open_time} - ${form.close_time}`]);
    if (slug === 'rider') rows.push(['Vehicle', form.vehicle], ['Zones', form.zones || '—'], ['Days', form.days.join(', ') || '—'], ['Shift', form.shift]);
    return rows;
  }, [config, form, slug]);

  if (!config) return <Navigate to="/welcome" replace />;

  function validateStep() {
    if (step === 0) {
      if (!form.full_name.trim()) return 'Enter your full name.';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) return 'Enter a valid email address.';
      if (form.password.length < 8) return 'Password must be at least 8 characters.';
    }
    if (step === 1 && slug === 'restaurant' && !form.restaurant_name.trim()) return 'Enter your restaurant name.';
    if (step === 1 && slug === 'rider' && !form.zones.trim()) return 'Tell us the areas you can deliver in.';
    if (step === 2 && slug === 'customer' && !form.address.trim()) return 'Enter your delivery address.';
    if (step === 3) {
      if (!form.legal_name.trim()) return 'Enter your full legal name.';
      if (slug === 'rider' && !form.date_of_birth) return 'Enter your date of birth.';
      if (!form.verify_address.trim()) return 'Enter your address.';
      if (!form.agree) return 'Please agree to the Terms and Privacy Policy to finish.';
    }
    return '';
  }

  function next() {
    const problem = validateStep();
    if (problem) { setError(problem); return; }
    setError('');
    setStep((s) => Math.min(3, s + 1));
    window.scrollTo({ top: 0 });
  }

  async function finish() {
    const problem = validateStep();
    if (problem) { setError(problem); return; }
    setError('');
    setSubmitting(true);
    // Setup answers beyond the account fields have no backend endpoint yet;
    // keep them on this device so nothing the user typed is lost.
    const { password, ...draft } = form;
    saveOnboardingDraft(slug, draft);
    try {
      const data = await signup({
        full_name: form.full_name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        password: form.password,
        role: config.backendRole,
      });
      if (data.user) {
        try { const {full_name,email,phone,agree,...setup}=draft; await api.post('/onboarding', { ...setup, role: slug, prep_minutes: Number(draft.prep_minutes)||undefined, delivery_radius_km: Number(draft.delivery_radius_km)||undefined, min_order: draft.min_order?Number(draft.min_order):undefined }); clearOnboardingDraft(slug); }
        catch { /* draft stays on device; account exists and setup can be resubmitted */ }
        navigate(config.homePath, { replace: true });
      } else {
        setMessage(data.message || 'Account created. Please check your email to confirm your account, then log in.');
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Could not create your account. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  const stepMeta = config.steps[step];

  return (
    <div className="min-h-[100dvh] bg-sand text-ink lg:bg-ink">
      <div className="mx-auto grid min-h-[100dvh] w-full max-w-7xl lg:grid-cols-[1fr_420px]">
        <main className="relative flex flex-col px-5 pb-44 pt-[calc(1rem+env(safe-area-inset-top))] sm:px-8 lg:mx-10 lg:my-10 lg:rounded-[2rem] lg:bg-sand lg:pb-10 lg:shadow-2xl">
          <div className="flex items-center gap-3">
            {step > 0 ? (
              <button type="button" aria-label="Back to previous step" onClick={() => { setError(''); setStep((s) => s - 1); }} className="grid h-11 w-11 place-items-center rounded-full border border-hairline bg-paper text-ink transition hover:border-pepper hover:text-pepper">
                <Icon name="arrow-left" size={20} />
              </button>
            ) : (
              <Link to="/welcome" aria-label="Back to role chooser" className="grid h-11 w-11 place-items-center rounded-full border border-hairline bg-paper text-ink transition hover:border-pepper hover:text-pepper">
                <Icon name="arrow-left" size={20} />
              </Link>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-pepper">
                {config.label} · Step {step + 1} of 4
              </p>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-hairline" role="progressbar" aria-valuenow={step + 1} aria-valuemin={1} aria-valuemax={4} aria-label={`Setup step ${step + 1} of 4`}>
                <div className="h-full rounded-full bg-gradient-to-r from-pepper to-gold transition-all duration-500" style={{ width: `${((step + 1) / 4) * 100}%` }} />
              </div>
            </div>
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-pepper text-white">
              <Icon name={config.icon} size={21} />
            </span>
          </div>

          <div key={step} className="entry-rise mx-auto w-full max-w-xl flex-1 pt-8">
            <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">{stepMeta.title}</h1>
            <p className="mt-2 text-sm leading-relaxed text-ink-soft">{stepMeta.text}</p>

            {message ? (
              <div role="status" className="mt-8 rounded-2xl border border-jade/30 bg-jade-soft p-5 text-sm leading-relaxed text-jade">
                <p className="font-semibold">{message}</p>
                <Link to="/login" className="mt-3 inline-flex min-h-11 items-center rounded-full bg-jade px-5 font-semibold text-white">Go to log in</Link>
              </div>
            ) : (
              <form noValidate className="mt-8 space-y-5" onSubmit={(e) => { e.preventDefault(); if (step < 3) next(); else finish(); }}>
                {step === 0 && (
                  <>
                    <FormField label="Full name" value={form.full_name} onChange={set('full_name')} required autoComplete="name" placeholder="e.g. Adaeze Okafor" />
                    <FormField label="Email" type="email" value={form.email} onChange={set('email')} required autoComplete="email" placeholder="you@example.com" />
                    <FormField label="Phone" type="tel" value={form.phone} onChange={set('phone')} autoComplete="tel" placeholder="+234 ..." />
                    <FormField label="Password" type="password" value={form.password} onChange={set('password')} required autoComplete="new-password" helpText="At least 8 characters." />
                    <p className="text-center text-sm text-ink-soft">
                      Already have an account? <Link to="/login" className="font-semibold text-pepper hover:underline">Log in</Link>
                    </p>
                  </>
                )}

                {step === 1 && slug === 'customer' && (
                  <>
                    <div className="grid gap-5 sm:grid-cols-2">
                      <FormField label="City" value={form.city} onChange={set('city')} required />
                      <FormField label="Area / neighbourhood" value={form.area} onChange={set('area')} placeholder="e.g. Yaba" />
                    </div>
                    <Chips label="Foods you love" options={CUISINES} value={form.cuisines} onToggle={toggleList('cuisines')} />
                    <SelectField label="Spice level" value={form.spice} onChange={set('spice')}>
                      {['No pepper', 'Mild', 'Medium', 'Hot', 'Extra hot'].map((x) => <option key={x}>{x}</option>)}
                    </SelectField>
                  </>
                )}

                {step === 1 && slug === 'restaurant' && (
                  <>
                    <FormField label="Restaurant name" value={form.restaurant_name} onChange={set('restaurant_name')} required placeholder="e.g. Mama T Kitchen" />
                    <div className="grid gap-5 sm:grid-cols-2">
                      <SelectField label="Main cuisine" value={form.restaurant_cuisine} onChange={set('restaurant_cuisine')}>
                        {CUISINES.map((x) => <option key={x}>{x}</option>)}
                      </SelectField>
                      <FormField label="City" value={form.city} onChange={set('city')} required />
                    </div>
                    <FormField label="Restaurant address" value={form.restaurant_address} onChange={set('restaurant_address')} placeholder="Street, area, city" />
                  </>
                )}

                {step === 1 && slug === 'rider' && (
                  <>
                    <div className="grid gap-5 sm:grid-cols-2">
                      <SelectField label="Vehicle" value={form.vehicle} onChange={set('vehicle')}>
                        {['Motorcycle', 'Bicycle', 'Car', 'On foot'].map((x) => <option key={x}>{x}</option>)}
                      </SelectField>
                      <FormField label="Plate number (if any)" value={form.plate} onChange={set('plate')} placeholder="e.g. LAG-123-XY" />
                    </div>
                    <FormField label="City" value={form.city} onChange={set('city')} required />
                    <FormField label="Delivery zones" value={form.zones} onChange={set('zones')} required placeholder="e.g. Yaba, Surulere, Ebute Metta" helpText="Areas you know well enough to deliver in." />
                  </>
                )}

                {step === 2 && slug === 'customer' && (
                  <>
                    <FormField label="Delivery address" value={form.address} onChange={set('address')} required placeholder="House, street, area" />
                    <FormField label="Nearest landmark" value={form.landmark} onChange={set('landmark')} placeholder="e.g. Opposite the filling station" />
                    <FormField label="Delivery instructions" as="textarea" value={form.instructions} onChange={set('instructions')} placeholder="Call on arrival, gate code, floor..." />
                  </>
                )}

                {step === 2 && slug === 'restaurant' && (
                  <>
                    <div className="grid gap-5 sm:grid-cols-2">
                      <FormField label="Opens" type="time" value={form.open_time} onChange={set('open_time')} />
                      <FormField label="Closes" type="time" value={form.close_time} onChange={set('close_time')} />
                      <FormField label="Average prep time (minutes)" type="number" value={form.prep_minutes} onChange={set('prep_minutes')} min="5" max="180" />
                      <FormField label="Delivery radius (km)" type="number" value={form.delivery_radius_km} onChange={set('delivery_radius_km')} min="1" max="50" />
                    </div>
                    <FormField label="Minimum order (NGN, optional)" type="number" value={form.min_order} onChange={set('min_order')} min="0" placeholder="e.g. 1500" />
                  </>
                )}

                {step === 2 && slug === 'rider' && (
                  <>
                    <Chips label="Days you ride" options={WEEKDAYS} value={form.days} onToggle={toggleList('days')} />
                    <SelectField label="Preferred shift" value={form.shift} onChange={set('shift')}>
                      {['Morning (6am-12pm)', 'Day (8am-6pm)', 'Evening (4pm-11pm)', 'Flexible'].map((x) => <option key={x}>{x}</option>)}
                    </SelectField>
                    <SelectField label="Delivery experience" value={form.experience} onChange={set('experience')}>
                      {['New to delivery', 'Less than 1 year', '1-3 years', '3+ years'].map((x) => <option key={x}>{x}</option>)}
                    </SelectField>
                  </>
                )}

                {step === 3 && (
                  <>
                    <dl className="divide-y divide-hairline rounded-2xl border border-hairline bg-paper px-5">
                      {summary.map(([label, value]) => (
                        <div key={label} className="flex items-baseline justify-between gap-6 py-3 text-sm">
                          <dt className="shrink-0 font-medium text-ink-soft">{label}</dt>
                          <dd className="text-right font-semibold text-ink">{value}</dd>
                        </div>
                      ))}
                    </dl>
                    <FormField label="Full legal name" value={form.legal_name} onChange={set('legal_name')} required autoComplete="name" helpText="Private. Used to verify your account, never shown publicly." />
                    {slug === 'rider' && (
                      <FormField label="Date of birth" type="date" value={form.date_of_birth} onChange={set('date_of_birth')} required />
                    )}
                    {slug === 'restaurant' && (
                      <FormField label="CAC registration number (optional)" value={form.cac_number} onChange={set('cac_number')} placeholder="Add now or during approval" />
                    )}
                    <FormField label="Address" value={form.verify_address} onChange={set('verify_address')} required placeholder="Street, city, state" />
                    <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-hairline bg-paper p-4 text-sm leading-relaxed text-ink-soft">
                      <input
                        type="checkbox"
                        checked={form.agree}
                        onChange={(e) => set('agree')(e.target.checked)}
                        className="mt-0.5 h-5 w-5 shrink-0 accent-[#E1461D]"
                      />
                      <span>
                        I agree to the{' '}
                        <Link to="/legal/terms" className="font-semibold text-pepper hover:underline">Terms of Service</Link>
                        {' '}and{' '}
                        <Link to="/legal/privacy" className="font-semibold text-pepper hover:underline">Privacy Policy</Link>.
                      </span>
                    </label>
                  </>
                )}

                {error && (
                  <p role="alert" className="rounded-xl bg-danger/10 px-4 py-3 text-sm font-medium text-danger">{error}</p>
                )}

                <div className="fixed inset-x-0 bottom-0 z-40 border-t border-hairline bg-sand/95 px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur lg:static lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
                  <div className="mx-auto max-w-xl">
                    <button
                      type="submit"
                      disabled={submitting}
                      className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full bg-pepper font-display text-base font-bold text-white shadow-lg shadow-pepper/25 transition hover:bg-pepper-dark disabled:opacity-60"
                    >
                      {step < 3 ? 'Next' : submitting ? 'Setting up your Delixious...' : 'Finish setup'}
                      <Icon name="arrow-right" size={19} />
                    </button>
                    <p className="mt-2 text-center text-xs text-ink-soft">Step {step + 1} of 4 · {config.tagline}</p>
                  </div>
                </div>
              </form>
            )}
          </div>
        </main>

        <aside aria-label={`${config.label} app preview`} className="relative hidden items-center justify-center overflow-hidden px-8 py-12 lg:flex">
          <div aria-hidden="true" className="pointer-events-none absolute -right-24 top-10 h-80 w-80 rounded-full bg-pepper/30 blur-3xl" />
          <div aria-hidden="true" className="pointer-events-none absolute -left-16 bottom-10 h-72 w-72 rounded-full bg-gold/20 blur-3xl" />
          <div className="relative w-[320px]">
            <p className="mb-5 text-center font-display text-2xl font-bold text-white">
              Deli<span className="text-pepper">xious</span><span className="text-gold">.</span>
            </p>
            <div className="rounded-[2.6rem] border border-white/20 bg-white/10 p-3 shadow-2xl backdrop-blur-xl">
              <div className="overflow-hidden rounded-[2rem] bg-sand">
                <div className="bg-ink px-5 pb-6 pt-5 text-white">
                  <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-gold">{config.label} home</p>
                  <p className="mt-2 font-display text-2xl font-bold leading-tight">
                    {slug === 'customer' && 'What are you craving?'}
                    {slug === 'restaurant' && 'Your kitchen, live.'}
                    {slug === 'rider' && 'Deliveries near you.'}
                  </p>
                  <p className="mt-2 text-sm text-white/70">{config.tagline}</p>
                </div>
                <div className="space-y-3 px-5 py-5">
                  {config.steps.map((s, i) => (
                    <div key={s.title} className={`flex items-center gap-3 rounded-2xl border p-3 text-sm font-semibold ${i === step ? 'border-pepper bg-pepper/10 text-pepper' : i < step ? 'border-jade/30 bg-jade-soft text-jade' : 'border-hairline bg-paper text-ink-soft'}`}>
                      <Icon name={i < step ? 'check' : 'circle-dot'} size={18} />
                      {s.title}
                    </div>
                  ))}
                </div>
                <nav aria-label="Bottom navigation preview" className="grid border-t border-hairline bg-paper px-2 py-2" style={{ gridTemplateColumns: `repeat(${config.navPreview.length}, minmax(0,1fr))` }}>
                  {config.navPreview.map((item, i) => (
                    <span key={item.label} className={`flex flex-col items-center gap-1 rounded-xl py-1.5 text-[10px] font-semibold ${i === 0 ? 'text-pepper' : 'text-ink-soft'}`}>
                      <Icon name={item.icon} size={19} />
                      {item.label}
                    </span>
                  ))}
                </nav>
              </div>
            </div>
            <p className="mt-5 text-center text-sm text-white/70">This is the home you land on after setup.</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
