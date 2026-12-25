import { Link } from 'react-router-dom';
export default function Footer(){
 const year=new Date().getFullYear();
 const col=(t,links)=>(<div><h3 className="font-display text-sm font-semibold text-white">{t}</h3><ul className="mt-3 space-y-2 text-sm text-white/70">{links.map(([to,l])=><li key={to}><Link to={to} className="hover:text-white">{l}</Link></li>)}</ul></div>);
 return (<footer className="mt-14 bg-ink pb-[calc(4.5rem+env(safe-area-inset-bottom))] text-white lg:pb-0">
  <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
   <div className="grid gap-10 lg:grid-cols-[1.3fr_2fr]">
    <div><p className="font-display text-3xl font-bold tracking-tight">Deli<span className="text-pepper">xious</span><span className="text-pepper">.</span></p>
    <p className="mt-3 max-w-sm text-sm leading-relaxed text-white/70">Good food, close to home. Order from local kitchens, sell your food, or deliver with Delixious.</p>
    <Link to="/welcome" className="mt-5 inline-flex min-h-11 items-center rounded-full bg-pepper px-5 py-2.5 text-sm font-bold text-white">Choose your role</Link></div>
    <div className="grid grid-cols-2 gap-8 sm:grid-cols-4">
     {col('Explore',[['/','Home'],['/explore','Explore dishes'],['/restaurants','Restaurants'],['/welcome','Get started']])}
     {col('Company',[['/about','About'],['/contact','Contact'],['/faq','FAQ']])}
     {col('Account',[['/login','Sign in'],['/signup','Create account'],['/orders','Orders'],['/wallet','Wallet']])}
     {col('Legal',[['/legal/terms','Terms'],['/legal/privacy','Privacy'],['/legal/cookies','Cookies'],['/legal/refunds','Refunds']])}
    </div>
   </div>
   <p className="mt-10 border-t border-white/10 pt-6 text-xs text-white/55">© {year} Delixious. Lagos · Abuja · Port Harcourt.</p>
  </div></footer>);
}
