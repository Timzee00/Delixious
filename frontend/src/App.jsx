import { lazy, Suspense, useState } from 'react';
import { Navigate, Routes, Route, useLocation } from 'react-router-dom';
import Navbar from './components/Navbar.jsx';
import Footer from './components/Footer.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import PageLoader from './components/PageLoader.jsx';
import EntrySplash, { ENTRY_SEEN_KEY } from './components/EntrySplash.jsx';

const Home = lazy(() => import('./pages/Home.jsx'));
const AccountHub = lazy(() => import('./pages/AccountHub.jsx'));
const Restaurants = lazy(() => import('./pages/Restaurants.jsx'));
const Favorites = lazy(() => import('./pages/Favorites.jsx'));
const Login = lazy(() => import('./pages/Login.jsx'));
const ResetPassword = lazy(() => import('./pages/ResetPassword.jsx'));
const Signup = lazy(() => import('./pages/Signup.jsx'));
const RestaurantDetail = lazy(() => import('./pages/RestaurantDetail.jsx'));
const Cart = lazy(() => import('./pages/Cart.jsx'));
const Checkout = lazy(() => import('./pages/Checkout.jsx'));
const OrderConfirmation = lazy(() => import('./pages/OrderConfirmation.jsx'));
const OrderHistory = lazy(() => import('./pages/OrderHistory.jsx'));
const OrderTrackingPage = lazy(() => import('./pages/OrderTrackingPage.jsx'));
const Profile = lazy(() => import('./pages/Profile.jsx'));
const Notifications = lazy(() => import('./pages/Notifications.jsx'));
const Dashboard = lazy(() => import('./pages/Dashboard.jsx'));
const About = lazy(() => import('./pages/About.jsx'));
const FAQ = lazy(() => import('./pages/FAQ.jsx'));
const Contact = lazy(() => import('./pages/Contact.jsx'));
const LegalPage = lazy(() => import('./pages/LegalPage.jsx'));
const NotFound = lazy(() => import('./pages/NotFound.jsx'));
const Admin = lazy(() => import('./pages/Admin.jsx'));
const RiderDashboard = lazy(() => import('./pages/RiderDashboard.jsx'));
const Wallet = lazy(() => import('./pages/Wallet.jsx'));
const Welcome = lazy(() => import('./pages/Welcome.jsx'));
const Onboarding = lazy(() => import('./pages/Onboarding.jsx'));

export default function App() {
  const { pathname } = useLocation();
  const isEntryFlow = pathname === '/welcome' || pathname.startsWith('/onboarding/');
  const [showEntry, setShowEntry] = useState(() => {
    try { return pathname === '/' && !window.sessionStorage.getItem(ENTRY_SEEN_KEY); }
    catch { return false; }
  });
  return (
    <div className="flex min-h-screen flex-col bg-sand">
      {showEntry && <EntrySplash onDone={() => setShowEntry(false)} />}
      <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-pepper focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white">Skip to main content</a>
      {!isEntryFlow && <Navbar />}
      <main id="main-content" className={isEntryFlow ? 'flex-1' : 'flex-1 pb-[calc(6rem+env(safe-area-inset-bottom))] lg:pb-0'}>
        <ErrorBoundary>
          <Suspense fallback={<PageLoader />}>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/welcome" element={<Welcome />} />
              <Route path="/onboarding/:role" element={<Onboarding />} />
              <Route path="/explore" element={<Home explore />} />
              <Route path="/account" element={<AccountHub />} />
              <Route path="/restaurants" element={<Restaurants />} />
              <Route path="/restaurants/:id" element={<RestaurantDetail />} />
              <Route path="/login" element={<Login />} />
              <Route path="/reset-password" element={<ResetPassword />} />
              <Route path="/signup" element={<Signup />} />
              <Route path="/about" element={<About />} />
              <Route path="/faq" element={<FAQ />} />
              <Route path="/contact" element={<Contact />} />
              <Route path="/legal/:slug" element={<LegalPage />} />
              <Route path="/cart" element={<ProtectedRoute><Cart /></ProtectedRoute>} />
              <Route path="/checkout" element={<ProtectedRoute><Checkout /></ProtectedRoute>} />
              <Route path="/order-confirmation" element={<ProtectedRoute><OrderConfirmation /></ProtectedRoute>} />
              <Route path="/orders" element={<ProtectedRoute><OrderHistory /></ProtectedRoute>} />
              <Route path="/orders/:id" element={<ProtectedRoute><OrderTrackingPage /></ProtectedRoute>} />
              <Route path="/notifications" element={<ProtectedRoute><Notifications /></ProtectedRoute>} />
              <Route path="/wallet" element={<ProtectedRoute><Wallet /></ProtectedRoute>} />
              <Route path="/favorites" element={<ProtectedRoute roles={['customer', 'restaurant_owner', 'delivery_agent', 'admin']}><Favorites /></ProtectedRoute>} />
              <Route path="/hq" element={<ProtectedRoute roles={['admin']}><Admin /></ProtectedRoute>} />
              <Route path="/admin" element={<ProtectedRoute roles={['admin']}><Admin /></ProtectedRoute>} />
              <Route path="/rider" element={<ProtectedRoute roles={['delivery_agent', 'admin']}><RiderDashboard /></ProtectedRoute>} />
              <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
              <Route path="/dashboard" element={<ProtectedRoute roles={['restaurant_owner', 'admin']}><Dashboard /></ProtectedRoute>} />
              <Route path="/menu" element={<Navigate to="/restaurants" replace />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </ErrorBoundary>
      </main>
      {!isEntryFlow && <Footer />}
    </div>
  );
}
