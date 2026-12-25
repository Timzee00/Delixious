import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import api from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import MovieHero from '../components/MovieHero.jsx';
import FavoriteButton from '../components/FavoriteButton.jsx';
import Img from '../components/Img.jsx';
import ConfirmModal from '../components/ConfirmModal.jsx';
import Modal from '../components/Modal.jsx';
import { EmptyState, ErrorState } from '../components/StateViews.jsx';
import { PosterRowSkeleton } from '../components/Skeleton.jsx';
import { SearchField } from '../components/ui/Primitives.jsx';
import Icon from '../components/ui/Icon.jsx';
import { formatNaira } from '../lib/format.js';
import { BUSINESS_TYPES } from '../data/businessTypes.js';
import { FOOD_IMAGES } from '../lib/foodImages.js';

const CUISINES = ['All', 'Nigerian', 'Continental', 'Chinese', 'Fast Food', 'Grills', 'Seafood', 'Pastries'];
const CATEGORIES = [
  { name: 'Jollof', search: 'jollof', icon: 'cooking-pot', photo: FOOD_IMAGES.jollof, pattern: /jollof/i },
  { name: 'Rice', photo: FOOD_IMAGES.friedRice, search: 'rice', icon: 'cooking-pot', pattern: /rice|jollof/i },
  { name: 'Shawarma', photo: FOOD_IMAGES.shawarma, search: 'shawarma', icon: 'sandwich', pattern: /shawarma|wrap/i },
  { name: 'Swallow', photo: FOOD_IMAGES.swallow, search: 'swallow', icon: 'soup', pattern: /amala|eba|fufu|pounded|swallow|semo/i },
  { name: 'Grills', photo: FOOD_IMAGES.suya, search: 'grill', icon: 'flame', pattern: /grill|asun|suya|barbecue/i },
];

const ACTIVE_STATUSES = new Set(['pending', 'confirmed', 'preparing', 'out_for_delivery']);

function Row({ title, action, children }) {
  return (
    <section className="mt-8">
      <div className="mb-3 flex items-end justify-between gap-3">
        <h2 className="font-display text-lg font-bold tracking-tight text-white sm:text-xl">{title}</h2>
        {action}
      </div>
      <div className="no-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6">{children}</div>
    </section>
  );
}

function Poster({ img, photo, name, sub, price, to, onClick, active, wide }) {
  const inner = (<>
    <img src={photo?.src || img} srcSet={photo?.srcSet} sizes="(max-width: 640px) 40vw, 340px" alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-105"/>
    <span className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-transparent"/>
    {price && <span className="absolute right-2 top-2 rounded-full bg-white px-2 py-0.5 text-[11px] font-bold text-ink">{price}</span>}
    <span className="absolute inset-x-0 bottom-0 p-3">
      <strong className="block truncate font-display text-sm font-bold text-white">{name}</strong>
      {sub && <span className="block truncate text-[11px] text-white/75">{sub}</span>}
    </span>
  </>);
  const cls = 'group relative block shrink-0 snap-start overflow-hidden rounded-2xl bg-[#241a16] skeleton text-left ' +
    (wide ? 'aspect-[16/10] w-[78vw] max-w-[340px] sm:w-[340px]' : 'aspect-[2/3] w-[132px] sm:w-[168px]') +
    (active ? ' ring-2 ring-pepper' : '');
  return to
    ? <Link to={to} className={cls} aria-label={name}>{inner}</Link>
    : <button type="button" onClick={onClick} aria-pressed={active} className={cls}>{inner}</button>;
}

function PosterDish({ item, onAdd, adding }) {
  const restaurant = item.restaurants;
  const to = '/restaurants/' + (restaurant?.id || item.restaurant_id);
  const closed = restaurant?.is_open === false || item.is_available === false;
  const rating = Number(restaurant?.rating_avg || 0);
  return (
    <article className="group relative aspect-[2/3] w-[160px] shrink-0 snap-start overflow-hidden rounded-2xl bg-[#241a16] sm:w-[196px]">
      <Link to={to} aria-label={'View ' + item.name} className="absolute inset-0">
        <Img src={item.image_url} alt={item.name} fallbackText={item.name?.[0]}
          frameClassName="absolute inset-0 overflow-hidden bg-[#2b1d16]"
          imgClassName="h-full w-full object-cover transition duration-500 group-hover:scale-105"/>
        <span className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/15 to-transparent"/>
      </Link>
      {rating > 0 && <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-bold text-white backdrop-blur-md"><Icon name="star" size={12} className="fill-[#FFC46B] text-[#FFC46B]"/>{rating.toFixed(1)}</span>}
      <div className="absolute inset-x-0 bottom-0 p-3">
        <Link to={to} className="block truncate font-display text-sm font-bold text-white">{item.name}</Link>
        <p className="truncate text-[11px] text-white/70">{restaurant?.name || ''}</p>
        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="font-display text-sm font-bold text-[#FFC46B]">{formatNaira(item.price)}</span>
          {item.extras?.length
            ? <Link to={to} className="inline-flex min-h-8 items-center rounded-full bg-pepper px-3 text-[11px] font-bold text-white">Options</Link>
            : <button type="button" onClick={() => onAdd?.(item)} disabled={adding || closed}
                aria-label={'Add ' + item.name + ' to cart'}
                className="inline-flex min-h-8 items-center gap-1 rounded-full bg-pepper px-3 text-[11px] font-bold text-white disabled:bg-white/25">
                {closed ? 'Closed' : adding ? '…' : <>Add <Icon name="plus" size={12}/></>}
              </button>}
        </div>
      </div>
    </article>
  );
}

function PosterRestaurant({ restaurant, isFavorite, favoriteBusy, onToggleFavorite }) {
  const to = '/restaurants/' + (restaurant.slug || restaurant.id);
  const rating = Number(restaurant.rating_avg || 0);
  return (
    <article className="group relative aspect-[16/10] w-[78vw] max-w-[340px] shrink-0 snap-start overflow-hidden rounded-2xl bg-[#241a16] sm:w-[340px]">
      <Link to={to} aria-label={restaurant.name} className="absolute inset-0">
        <Img src={restaurant.cover_image_url || restaurant.logo_url} alt={restaurant.name} fallbackText={restaurant.name?.[0]}
          frameClassName="absolute inset-0 overflow-hidden bg-[#2b1d16]"
          imgClassName="h-full w-full object-cover transition duration-500 group-hover:scale-105"/>
        <span className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/15 to-transparent"/>
      </Link>
      {onToggleFavorite && <div className="absolute right-2.5 top-2.5"><FavoriteButton active={isFavorite} onClick={onToggleFavorite} disabled={favoriteBusy}/></div>}
      <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-3.5">
        <div className="min-w-0">
          <Link to={to} className="block truncate font-display text-base font-bold text-white">{restaurant.name}</Link>
          <p className="truncate text-[11px] text-white/70">{restaurant.cuisine_type || restaurant.address || ''}</p>
        </div>
        <span className="flex shrink-0 items-center gap-2 text-[11px] font-bold text-white">
          {rating > 0 && <span className="inline-flex items-center gap-1"><Icon name="star" size={12} className="fill-[#FFC46B] text-[#FFC46B]"/>{rating.toFixed(1)}</span>}
          <span className={'h-2 w-2 rounded-full ' + (restaurant.is_open ? 'bg-emerald-400' : 'bg-white/40')} aria-label={restaurant.is_open ? 'Open' : 'Closed'}/>
        </span>
      </div>
    </article>
  );
}

export default function Home({ explore = false }) {
  const location = useLocation();
  const { isAuthenticated } = useAuth();
  const { refreshCart, itemCount, cart, cartError } = useCart();
  const [query, setQuery] = useState(() => new URLSearchParams(location.search).get('q') || '');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [cuisine, setCuisine] = useState('All');
  const [businessType, setBusinessType] = useState('All');
  const [openOnly, setOpenOnly] = useState(false);
  const [maxPrice, setMaxPrice] = useState(false);
  const [filterMinPrice, setFilterMinPrice] = useState('');
  const [filterMaxPrice, setFilterMaxPrice] = useState('');
  const [minRating, setMinRating] = useState('');
  const [sort, setSort] = useState('newest');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filterDraft, setFilterDraft] = useState({ minPrice: '', maxPrice: '', minRating: '', sort: 'newest', businessType: 'All' });
  const [filterError, setFilterError] = useState('');
  const [foodRetry, setFoodRetry] = useState(0);
  const [restaurantRetry, setRestaurantRetry] = useState(0);
  const [foods, setFoods] = useState([]);
  const [foodPage, setFoodPage] = useState(1);
  const [foodTotal, setFoodTotal] = useState(0);
  const [foodLoadingMore, setFoodLoadingMore] = useState(false);
  const [foodMoreError, setFoodMoreError] = useState('');
  const moreFoodsController = useRef(null);
  const [restaurants, setRestaurants] = useState([]);
  const [favoriteFoods, setFavoriteFoods] = useState([]);
  const [favoriteIds, setFavoriteIds] = useState(new Set());
  const [foodLoading, setFoodLoading] = useState(true);
  const [restaurantLoading, setRestaurantLoading] = useState(true);
  const [foodError, setFoodError] = useState('');
  const [restaurantError, setRestaurantError] = useState('');
  const [favoriteError, setFavoriteError] = useState('');
  const [favoriteBusy, setFavoriteBusy] = useState(new Set());
  const [addBusy, setAddBusy] = useState(null);
  const [cartConflict, setCartConflict] = useState(null);
  const [activeOrder, setActiveOrder] = useState(null);
  const [pastOrder, setPastOrder] = useState(null);

  useEffect(() => {
    setQuery(new URLSearchParams(location.search).get('q') || '');
  }, [location.search]);

  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => window.clearTimeout(timeout);
  }, [query]);

  useEffect(() => {
    const controller = new AbortController();
    moreFoodsController.current?.abort();
    setFoodLoadingMore(false);
    setFoodLoading(true);
    setFoodError('');
    setFoodMoreError('');
    setFoodPage(1);
    setFoodTotal(0);
    api.get('/menu-items/feed', {
      params: {
        page: 1, limit: 12,
        ...(debouncedQuery ? { q: debouncedQuery } : {}),
        ...(cuisine !== 'All' ? { cuisine } : {}),
        ...(businessType !== 'All' ? { business_type: businessType } : {}),
        ...(openOnly ? { open_only: 'true' } : {}),
        ...(filterMinPrice !== '' ? { min_price: filterMinPrice } : {}),
        ...(maxPrice ? { max_price: '3000' } : filterMaxPrice !== '' ? { max_price: filterMaxPrice } : {}),
        ...(minRating !== '' ? { min_rating: minRating } : {}),
        sort,
      },
      signal: controller.signal,
    }).then(({ data }) => {
      setFoods(data.menu_items || []);
      setFoodTotal(Number(data.total || 0));
      setFoodPage(1);
    }).catch(err => {
      if (err.code !== 'ERR_CANCELED') setFoodError(err.response?.data?.error || 'Could not load dishes. Check your connection and retry.');
    }).finally(() => {
      if (!controller.signal.aborted) setFoodLoading(false);
    });
    return () => controller.abort();
  }, [debouncedQuery, cuisine, businessType, openOnly, maxPrice, filterMinPrice, filterMaxPrice, minRating, sort, foodRetry]);

  async function loadMoreFoods() {
    if (foodLoadingMore || foodLoading || foods.length >= foodTotal) return;
    const controller = new AbortController();
    moreFoodsController.current = controller;
    setFoodLoadingMore(true);
    setFoodMoreError('');
    try {
      const { data } = await api.get('/menu-items/feed', {
        params: {
          page: foodPage + 1, limit: 12,
          ...(debouncedQuery ? { q: debouncedQuery } : {}),
          ...(cuisine !== 'All' ? { cuisine } : {}),
          ...(businessType !== 'All' ? { business_type: businessType } : {}),
          ...(openOnly ? { open_only: 'true' } : {}),
          ...(filterMinPrice !== '' ? { min_price: filterMinPrice } : {}),
          ...(maxPrice ? { max_price: '3000' } : filterMaxPrice !== '' ? { max_price: filterMaxPrice } : {}),
          ...(minRating !== '' ? { min_rating: minRating } : {}),
          sort,
        },
        signal: controller.signal,
      });
      if (!controller.signal.aborted) {
        setFoods(current => [...current, ...(data.menu_items || [])]);
        setFoodPage(foodPage + 1);
        setFoodTotal(Number(data.total || foodTotal));
      }
    } catch (err) {
      if (err.code !== 'ERR_CANCELED') setFoodMoreError(err.response?.data?.error || 'Could not load more dishes. Please retry.');
    } finally {
      if (moreFoodsController.current === controller) {
        moreFoodsController.current = null;
        setFoodLoadingMore(false);
      }
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    setRestaurantLoading(true);
    setRestaurantError('');
    api.get('/restaurants', { params: { page: 1, limit: 8, ...(debouncedQuery ? { search: debouncedQuery } : {}), ...(openOnly ? { is_open: 'true' } : {}) }, signal: controller.signal })
      .then(({ data }) => setRestaurants(data.restaurants || []))
      .catch(err => {
        if (err.code !== 'ERR_CANCELED') setRestaurantError(err.response?.data?.error || 'Could not load restaurants.');
      })
      .finally(() => { if (!controller.signal.aborted) setRestaurantLoading(false); });
    return () => controller.abort();
  }, [debouncedQuery, openOnly, restaurantRetry]);

  useEffect(() => {
    const controller = new AbortController();
    if (!isAuthenticated) {
      setFavoriteIds(new Set());
      setFavoriteFoods([]);
      setActiveOrder(null);
      setPastOrder(null);
      return () => controller.abort();
    }
    setFavoriteError('');
    api.get('/favorites/restaurants', { params: { page: 1, limit: 12 }, signal: controller.signal })
      .then(async ({ data }) => {
        const ids = data.restaurant_ids || [];
        if (!ids.length) { setFavoriteFoods([]); return; }
        const response = await api.get('/menu-items/feed', {
          params: { page: 1, limit: 8, restaurant_ids: ids.join(',') },
          signal: controller.signal,
        });
        setFavoriteFoods(response.data.menu_items || []);
      }).catch(err => {
        if (err.code !== 'ERR_CANCELED') setFavoriteError('Could not load saved restaurants right now.');
      });
    api.get('/orders', { params: { page: 1, limit: 8 }, signal: controller.signal })
      .then(({ data }) => {
        const orders = data.orders || [];
        setActiveOrder(orders.find(order => ACTIVE_STATUSES.has(order.status)) || null);
        setPastOrder(orders.find(order => order.status === 'delivered') || null);
      }).catch(() => {});
    return () => controller.abort();
  }, [isAuthenticated]);

  useEffect(() => {
    const controller = new AbortController();
    if (!isAuthenticated || !restaurants.length) {
      if (!isAuthenticated) setFavoriteIds(new Set());
      return () => controller.abort();
    }
    setFavoriteIds(new Set());
    api.get('/favorites/restaurants', {
      params: { restaurant_ids: restaurants.map(restaurant => restaurant.id).join(',') },
      signal: controller.signal,
    }).then(({ data }) => {
      if (!controller.signal.aborted) setFavoriteIds(new Set(data.restaurant_ids || []));
    }).catch(err => {
      if (!controller.signal.aborted && err.code !== 'ERR_CANCELED') setFavoriteError('Saved status could not be checked right now.');
    });
    return () => controller.abort();
  }, [isAuthenticated, restaurants]);

  async function toggleFavorite(id) {
    if (!isAuthenticated || favoriteBusy.has(id)) return;
    setFavoriteBusy(current => new Set(current).add(id));
    setFavoriteError('');
    try {
      if (favoriteIds.has(id)) await api.delete('/favorites/restaurants/' + id);
      else await api.post('/favorites/restaurants/' + id);
      setFavoriteIds(current => {
        const next = new Set(current);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
    } catch (err) {
      setFavoriteError(err.response?.data?.error || 'Could not update your favorites.');
    } finally {
      setFavoriteBusy(current => { const next = new Set(current); next.delete(id); return next; });
    }
  }

  async function addToCart(item, replace = false) {
    if (!isAuthenticated) {
      setFoodError('Sign in to add dishes to your cart.');
      return;
    }
    if (addBusy !== null) return;
    setAddBusy(item.id);
    setFoodError('');
    try {
      await api.post('/cart/items', { menu_item_id: item.id, quantity: 1, replace });
      await refreshCart();
      setCartConflict(null);
    } catch (err) {
      if (err.response?.status === 409) {
        setCartConflict({ item, message: err.response.data.error });
      } else {
        setFoodError(err.response?.data?.error || 'Could not add this dish. Please try again.');
      }
    } finally {
      setAddBusy(null);
    }
  }

  const categoryPhotos = useMemo(() => CATEGORIES.map(cat =>
    foods.find(food => cat.pattern.test([food.name, food.category].filter(Boolean).join(' ')) && food.image_url)
  ), [foods]);
  const hasFilters = Boolean(debouncedQuery || cuisine !== 'All' || openOnly || maxPrice || filterMinPrice !== '' || filterMaxPrice !== '' || minRating !== '' || sort !== 'newest');
  const activeFilterCount = [cuisine !== 'All', businessType !== 'All', openOnly, maxPrice, filterMinPrice !== '', filterMaxPrice !== '', minRating !== '', sort !== 'newest'].filter(Boolean).length;
  const openFilterPanel = () => {
    setFilterDraft({ minPrice: filterMinPrice, maxPrice: filterMaxPrice, minRating, sort, businessType });
    setFilterError('');
    setFiltersOpen(true);
  };
  const applyFilterPanel = () => {
    if (filterDraft.minPrice !== '' && filterDraft.maxPrice !== '' && Number(filterDraft.minPrice) > Number(filterDraft.maxPrice)) {
      setFilterError('Minimum price cannot be higher than maximum price.');
      return;
    }
    setBusinessType(filterDraft.businessType || 'All');
    setFilterMinPrice(filterDraft.minPrice);
    setFilterMaxPrice(filterDraft.maxPrice);
    setMaxPrice(false);
    setMinRating(filterDraft.minRating);
    setSort(filterDraft.sort);
    setFiltersOpen(false);
    setFilterError('');
  };
  const heroSlides = useMemo(() => {
    const fromFoods = foods.filter(f => f.image_url).slice(0, 5).map(f => ({
      img: f.image_url, name: f.name, sub: f.restaurants?.name || '',
      price: formatNaira(f.price), rating: Number(f.restaurants?.rating_avg || 0),
      tag: f.category || '', to: '/restaurants/' + (f.restaurants?.id || f.restaurant_id),
    }));
    if (fromFoods.length >= 2) return fromFoods;
    return [
      { img: FOOD_IMAGES.swallow.src, srcSet: FOOD_IMAGES.swallow.srcSet, name: 'Amala & abula', to: '/explore?q=amala' },
      { img: FOOD_IMAGES.jollof.src, srcSet: FOOD_IMAGES.jollof.srcSet, name: 'Jollof & chicken', to: '/explore?q=jollof' },
      { img: FOOD_IMAGES.suya.src, srcSet: FOOD_IMAGES.suya.srcSet, name: 'Suya & grills', to: '/explore?q=suya' },
      { img: FOOD_IMAGES.shawarma.src, srcSet: FOOD_IMAGES.shawarma.srcSet, name: 'Shawarma', to: '/explore?q=shawarma' },
      { img: FOOD_IMAGES.soups.src, srcSet: FOOD_IMAGES.soups.srcSet, name: 'Egusi & soups', to: '/explore?q=egusi' },
    ];
  }, [foods]);
  const resetFilters = () => { setQuery(''); setCuisine('All'); setBusinessType('All'); setOpenOnly(false); setMaxPrice(false); setFilterMinPrice(''); setFilterMaxPrice(''); setMinRating(''); setSort('newest'); setFilterDraft({ minPrice: '', maxPrice: '', minRating: '', sort: 'newest', businessType: 'All' }); setFilterError(''); };
  const chip = (active, label, action) => (
    <button key={label} type="button" onClick={action} aria-pressed={active}
      className={'min-h-10 shrink-0 rounded-full border px-4 py-2 text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pepper sm:text-sm ' +
        (active ? 'border-pepper bg-pepper text-white' : 'border-white/20 bg-white/10 text-white hover:border-pepper')}>
      {label}
    </button>
  );

  return (
    <div className="mx-auto max-w-7xl px-4 pb-10 pt-4 sm:px-6 sm:pt-6">
      <div className="rounded-[32px] bg-[#161110] px-4 py-4 text-white shadow-[0_24px_70px_rgba(22,17,16,0.35)] sm:px-6 sm:py-6">
      {!explore && activeOrder && (
        <Link to={'/orders/' + activeOrder.id} className="mb-4 flex items-center justify-between gap-4 rounded-2xl bg-white/10 p-4 backdrop-blur-md">
          <span className="flex min-w-0 items-center gap-3">
            <Icon name="receipt" size={22}/>
            <strong className="truncate text-sm">Order {activeOrder.status.replace(/_/g, ' ')}</strong>
          </span>
          <span className="flex shrink-0 items-center gap-1 text-xs font-bold text-[#FFC46B]">Track <Icon name="chevron" size={16}/></span>
        </Link>
      )}

      {!explore && <MovieHero slides={heroSlides} loading={foodLoading && !foods.length} />}

      <section id="discover" className="mt-4 flex scroll-mt-24 items-center gap-2 sm:gap-3">
        <SearchField id="discover-dishes" label="Search dishes or ingredients" value={query} onChange={setQuery}
          placeholder="Search food, restaurants…" className="min-w-0 flex-1" />
        <button type="button" onClick={openFilterPanel} aria-haspopup="dialog" aria-expanded={filtersOpen}
          className="relative inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl bg-white/10 px-3.5 text-sm font-semibold text-white backdrop-blur-md transition hover:bg-white/20 sm:min-h-12 sm:px-5">
          <Icon name="filter" size={18}/><span>Filter</span>
          {activeFilterCount > 0 && <span className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-pepper px-1 text-[10px] font-bold text-white">{activeFilterCount}</span>}
        </button>
      </section>

      {!explore && (
        <Row title="Tonight" action={<Link to="/explore" className="text-sm font-semibold text-[#FFC46B]">See all</Link>}>
          <Poster photo={FOOD_IMAGES.puffPuff} name="Under ₦3,000" to="/explore?max=3000" />
          <Poster photo={FOOD_IMAGES.suya} name="Grills & suya" to="/explore?q=suya" />
          <Poster photo={FOOD_IMAGES.shawarma} name="Shawarma" to="/explore?q=shawarma" />
          <Poster photo={FOOD_IMAGES.soups} name="Choose your role" sub="Eat · Sell · Deliver" to="/welcome" />
        </Row>
      )}

      {!explore && (
        <Row title="Categories">
          {CATEGORIES.map((cat, idx) => (
            <Poster key={cat.name} img={categoryPhotos[idx]?.image_url} photo={categoryPhotos[idx]?.image_url ? undefined : cat.photo} name={cat.name}
              active={query.trim().toLowerCase() === cat.search} onClick={() => setQuery(cat.search)} />
          ))}
          {BUSINESS_TYPES.map(type => (
            <Poster key={type.value} photo={FOOD_IMAGES.jollof} name={type.label}
              to={'/restaurants?business_type=' + encodeURIComponent(type.value)} />
          ))}
        </Row>
      )}

      <section aria-label="Quick filters" className="mt-5 flex flex-wrap gap-2">
        {chip(openOnly, 'Open now', () => setOpenOnly(v => !v))}
        {chip(maxPrice, 'Under ₦3,000', () => { setMaxPrice(v => !v); setFilterMaxPrice(''); })}
        {hasFilters && chip(false, 'Clear', resetFilters)}
      </section>

      {isAuthenticated && favoriteFoods.length > 0 && !hasFilters && !explore && (
        <Row title="Your favourites" action={<Link to="/favorites" className="text-sm font-semibold text-[#FFC46B]">Manage</Link>}>
          {favoriteFoods.slice(0, 8).map(item => <PosterDish key={item.id} item={item} onAdd={addToCart} adding={addBusy === item.id}/>)}
        </Row>
      )}
      {favoriteError && <p role="alert" className="mt-3 text-sm text-red-300">{favoriteError}</p>}

      <div aria-live="polite">
        <Row title={debouncedQuery ? '“' + debouncedQuery + '”' : explore ? 'Dishes' : 'Popular now'}
          action={<Link to="/restaurants" className="text-sm font-semibold text-[#FFC46B]">Restaurants</Link>}>
          {foodLoading ? <PosterRowSkeleton label="Loading dishes"/>
            : foodError ? <div className="py-6"><ErrorState message={foodError} onRetry={() => setFoodRetry(v => v + 1)} /></div>
            : foods.length ? foods.map(item => <PosterDish key={item.id} item={item} onAdd={addToCart} adding={addBusy === item.id}/>)
            : <div className="py-6"><EmptyState message="Nothing here yet." />
                <button type="button" onClick={resetFilters} className="mt-2 text-sm font-semibold text-[#FFC46B] underline">Clear filters</button></div>}
        </Row>
        {foods.length > 0 && foods.length < foodTotal && (
          <div className="mt-2 flex items-center gap-3">
            <button type="button" onClick={loadMoreFoods} disabled={foodLoadingMore}
              className="min-h-10 rounded-full bg-white/10 px-5 text-sm font-semibold backdrop-blur-md hover:bg-white/20 disabled:opacity-50">
              {foodLoadingMore ? 'Loading…' : 'More'}
            </button>
            <span className="text-xs text-white/50">{foods.length} / {foodTotal}</span>
            {foodMoreError && <span role="alert" className="text-xs text-red-300">{foodMoreError}</span>}
          </div>
        )}
      </div>

      <Row title="Restaurants" action={<Link to="/restaurants" className="text-sm font-semibold text-[#FFC46B]">See all</Link>}>
        {restaurantLoading ? <PosterRowSkeleton wide label="Loading restaurants"/>
          : restaurantError ? <div className="py-6"><ErrorState message={restaurantError} onRetry={() => setRestaurantRetry(v => v + 1)}/></div>
          : restaurants.length ? restaurants.map(r => (
              <PosterRestaurant key={r.id} restaurant={r} isFavorite={favoriteIds.has(r.id)}
                favoriteBusy={favoriteBusy.has(r.id)}
                onToggleFavorite={isAuthenticated ? () => toggleFavorite(r.id) : undefined}/>))
          : <div className="py-6"><EmptyState message="No restaurants yet."/></div>}
      </Row>

      {!explore && (
        <Link to="/signup" className="group relative mt-8 block overflow-hidden rounded-[24px]">
          <img src={FOOD_IMAGES.soups.src} srcSet={FOOD_IMAGES.soups.srcSet} sizes="100vw" alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-105"/>
          <span className="absolute inset-0 bg-gradient-to-r from-black/85 to-black/20"/>
          <span className="relative flex min-h-[110px] items-center justify-between gap-4 px-6 py-6">
            <strong className="font-display text-xl font-bold sm:text-2xl">Sell on Delixious</strong>
            <span className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-white px-5 text-sm font-bold text-ink">Join</span>
          </span>
        </Link>
      )}
      </div>

      {isAuthenticated && itemCount > 0 && <Link to="/cart" className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] left-4 right-4 z-30 mx-auto flex max-w-lg items-center justify-between rounded-2xl bg-ink px-5 py-3.5 text-sm font-semibold text-white shadow-xl sm:bottom-5 lg:hidden">
        <span>Cart · {itemCount}</span>
        <span>{cartError ? 'Review' : formatNaira(cart?.subtotal || 0)} <Icon name="chevron" size={16} className="ml-1 inline-block"/></span>
      </Link>}
      {filtersOpen && <Modal onClose={() => setFiltersOpen(false)} labelledBy="food-filter-title" className="max-w-lg">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-pepper">Personalise your search</p>
            <h2 id="food-filter-title" className="mt-1 font-display text-2xl font-bold text-ink">Filter dishes</h2>
            <p className="mt-1 text-sm text-ink-soft">Set a budget, choose a restaurant rating and sort your results.</p>
          </div>
          <button type="button" onClick={() => setFiltersOpen(false)} aria-label="Close filters" className="rounded-full p-2 text-ink-soft hover:bg-sand"><Icon name="x" size={19}/></button>
        </div>
        <div className="mt-6 space-y-5">
          <div>
            <label className="mb-2 block text-sm font-semibold text-ink">Cuisine</label>
            <div className="flex flex-wrap gap-2">
              {CUISINES.map(item => <button key={item} type="button" onClick={() => setCuisine(item)} className={'rounded-full border px-3 py-2 text-xs font-semibold ' + (cuisine === item ? 'border-pepper bg-pepper text-white' : 'border-hairline bg-white text-ink-soft hover:border-pepper')}>{item}</button>)}
            </div>
          </div>
          <div>
            <label htmlFor="business-type-filter" className="mb-2 block text-sm font-semibold text-ink">Business category</label>
            <select id="business-type-filter" value={filterDraft.businessType || 'All'} onChange={event => setFilterDraft(current => ({ ...current, businessType: event.target.value }))} className="min-h-11 w-full rounded-xl border border-hairline bg-white px-3 text-sm text-ink focus:border-pepper focus:outline-none">
              <option value="All">All food businesses</option>
              {BUSINESS_TYPES.map(type => <option key={type.value} value={type.value}>{type.label}</option>)}
            </select>
          </div>
          <div>
            <label className="mb-2 block text-sm font-semibold text-ink">Price range (₦)</label>
            <div className="grid grid-cols-2 gap-3">
              <input type="number" min="0" step="100" inputMode="numeric" value={filterDraft.minPrice} onChange={event => setFilterDraft(current => ({ ...current, minPrice: event.target.value }))} placeholder="Minimum" className="min-h-11 w-full rounded-xl border border-hairline bg-white px-3 text-sm text-ink focus:border-pepper focus:outline-none"/>
              <input type="number" min="0" step="100" inputMode="numeric" value={filterDraft.maxPrice} onChange={event => setFilterDraft(current => ({ ...current, maxPrice: event.target.value }))} placeholder="Maximum" className="min-h-11 w-full rounded-xl border border-hairline bg-white px-3 text-sm text-ink focus:border-pepper focus:outline-none"/>
            </div>
          </div>
          <div>
            <label htmlFor="dish-min-rating" className="mb-2 block text-sm font-semibold text-ink">Minimum restaurant rating</label>
            <select id="dish-min-rating" value={filterDraft.minRating} onChange={event => setFilterDraft(current => ({ ...current, minRating: event.target.value }))} className="min-h-11 w-full rounded-xl border border-hairline bg-white px-3 text-sm text-ink focus:border-pepper focus:outline-none">
              <option value="">Any rating</option><option value="3">3.0 and above</option><option value="3.5">3.5 and above</option><option value="4">4.0 and above</option><option value="4.5">4.5 and above</option>
            </select>
          </div>
          <div>
            <label htmlFor="dish-sort" className="mb-2 block text-sm font-semibold text-ink">Sort results</label>
            <select id="dish-sort" value={filterDraft.sort} onChange={event => setFilterDraft(current => ({ ...current, sort: event.target.value }))} className="min-h-11 w-full rounded-xl border border-hairline bg-white px-3 text-sm text-ink focus:border-pepper focus:outline-none">
              <option value="newest">Recently added</option><option value="price_low">Price: low to high</option><option value="price_high">Price: high to low</option><option value="rating">Top-rated restaurants</option>
            </select>
          </div>
          {filterError && <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{filterError}</p>}
          <div className="flex items-center justify-between gap-3 border-t border-hairline pt-4">
            <button type="button" onClick={resetFilters} className="min-h-11 rounded-xl px-3 text-sm font-semibold text-ink-soft hover:bg-sand hover:text-pepper">Clear all</button>
            <button type="button" onClick={applyFilterPanel} className="min-h-11 rounded-xl bg-pepper px-6 text-sm font-bold text-white hover:bg-pepper-dark">Apply filters</button>
          </div>
        </div>
      </Modal>}
      {cartConflict && <ConfirmModal title="Switch restaurants?" message={cartConflict.message}
        confirmLabel="Replace cart" onCancel={() => setCartConflict(null)} onConfirm={() => addToCart(cartConflict.item, true)}/>}
    </div>
  );
}
