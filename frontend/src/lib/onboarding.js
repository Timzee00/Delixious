/**
 * Role onboarding configuration for the Delixious entry flow.
 * UI slugs (customer / restaurant / rider) map to the existing backend
 * roles accepted by POST /auth/signup (see src/schemas/auth.schema.js).
 * Setup answers are submitted to POST /api/onboarding after signup.
 * A device draft is kept only until that succeeds (e.g. email confirmation).
 */
export const ONBOARDING_ROLES = {
  customer: {
    slug: 'customer',
    backendRole: 'customer',
    label: 'Customer',
    heading: "I'm hungry",
    tagline: 'Order from local spots near you',
    icon: 'utensils',
    homePath: '/',
    steps: [
      { title: 'Create your account', text: 'This is how restaurants and riders reach you.' },
      { title: 'Your taste, your area', text: 'We use this to surface spots you will actually love.' },
      { title: 'Where should food land?', text: 'Your default delivery point. You can change it per order.' },
      { title: 'Check and finish', text: 'One last look before your first order.' },
    ],
    navPreview: [
      { label: 'Home', icon: 'home' },
      { label: 'Explore', icon: 'compass' },
      { label: 'Orders', icon: 'receipt' },
      { label: 'Wallet', icon: 'wallet' },
      { label: 'Account', icon: 'user' },
    ],
  },
  restaurant: {
    slug: 'restaurant',
    backendRole: 'restaurant_owner',
    label: 'Restaurant',
    heading: 'I sell food',
    tagline: 'Put your kitchen in front of hungry customers',
    icon: 'store',
    homePath: '/dashboard',
    steps: [
      { title: 'Create your owner account', text: 'The person Delixious contacts about your restaurant.' },
      { title: 'About your restaurant', text: 'What customers see when they find you.' },
      { title: 'How you operate', text: 'Hours and prep time keep orders realistic.' },
      { title: 'Verify and finish', text: 'Approval and payout setup happen after sign-up.' },
    ],
    navPreview: [
      { label: 'Workspace', icon: 'store' },
      { label: 'Wallet', icon: 'wallet' },
      { label: 'Alerts', icon: 'bell' },
      { label: 'Account', icon: 'user' },
    ],
  },
  rider: {
    slug: 'rider',
    backendRole: 'delivery_agent',
    label: 'Rider',
    heading: 'I deliver',
    tagline: 'Earn by moving food across your city',
    icon: 'bike',
    homePath: '/rider',
    steps: [
      { title: 'Create your rider account', text: 'The name and number customers see on delivery.' },
      { title: 'Your ride and zones', text: 'Where you can pick up and drop off.' },
      { title: 'When you ride', text: 'Your usual availability. You can go offline anytime.' },
      { title: 'Verify and finish', text: 'Identity and payout checks happen after sign-up.' },
    ],
    navPreview: [
      { label: 'Deliveries', icon: 'bike' },
      { label: 'Wallet', icon: 'wallet' },
      { label: 'Alerts', icon: 'bell' },
      { label: 'Account', icon: 'user' },
    ],
  },
};

export const CUISINES = ['Nigerian', 'Rice dishes', 'Grills & suya', 'Fast food', 'Pizza', 'Shawarma', 'Soups', 'Pastries', 'Healthy', 'Drinks'];
export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function saveOnboardingDraft(slug, data) {
  try {
    window.localStorage.setItem(`delixious-onboarding-${slug}`, JSON.stringify({ ...data, savedAt: new Date().toISOString() }));
  } catch { /* storage unavailable; account creation still proceeds */ }
}

export function loadOnboardingDraft(slug) {
  try {
    const raw = window.localStorage.getItem(`delixious-onboarding-${slug}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function clearOnboardingDraft(slug){try{window.localStorage.removeItem(`delixious-onboarding-${slug}`)}catch{}}
