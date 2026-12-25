export function Skeleton({className=''}){return <div aria-hidden="true" className={`skeleton ${className}`}/>}
export function HeroSkeleton(){return(<section role="status" aria-label="Loading featured food" className="relative overflow-hidden rounded-[28px] bg-[#241a16] sm:rounded-[36px]">
 <div className="relative h-[68svh] min-h-[440px] max-h-[640px] sm:h-[72svh]">
  <Skeleton className="absolute inset-0"/>
  <div className="absolute inset-x-4 top-4 flex gap-1.5 sm:inset-x-8 sm:top-6">{[0,1,2,3].map(i=><Skeleton key={i} className="h-1 flex-1 rounded-full"/>)}</div>
  <div className="absolute bottom-24 left-4 right-4 space-y-3 sm:bottom-28 sm:left-20 sm:max-w-xl">
   <Skeleton className="h-6 w-24 rounded-full"/><Skeleton className="h-14 w-4/5 rounded-2xl"/><Skeleton className="h-5 w-2/5 rounded-full"/><Skeleton className="h-12 w-32 rounded-full"/>
  </div>
  <div className="absolute inset-x-4 bottom-4 flex gap-2.5 sm:inset-x-8 sm:bottom-6 sm:justify-end">{[0,1,2,3,4].map(i=><Skeleton key={i} className="aspect-[2/3] w-12 shrink-0 rounded-lg sm:w-16"/>)}</div>
 </div></section>)}
export function PosterRowSkeleton({wide=false,count=6,label='Loading'}){return(<>
 <span className="sr-only" role="status">{label}</span>
 {Array.from({length:count}).map((_,i)=>(<div key={i} aria-hidden="true" className={`relative shrink-0 snap-start overflow-hidden rounded-2xl ${wide?'aspect-[16/10] w-[78vw] max-w-[340px] sm:w-[340px]':'aspect-[2/3] w-[160px] sm:w-[196px]'}`}>
  <Skeleton className="absolute inset-0"/><div className="absolute inset-x-0 bottom-0 space-y-2 p-3"><Skeleton className="h-4 w-3/4 rounded"/><Skeleton className="h-3 w-1/2 rounded"/><Skeleton className="h-8 w-20 rounded-full"/></div>
 </div>))}</>)}
export function ListSkeleton({count=3,label='Loading'}){return(<div className="space-y-3" role="status" aria-label={label}>{Array.from({length:count}).map((_,i)=>(<div key={i} className="flex gap-3 rounded-2xl border border-hairline bg-paper p-4"><Skeleton className="h-14 w-14 shrink-0 rounded-xl"/><div className="flex-1 space-y-2"><Skeleton className="h-4 w-2/3 rounded"/><Skeleton className="h-3 w-1/3 rounded"/><Skeleton className="h-3 w-1/2 rounded"/></div></div>))}</div>)}
export function PageSkeleton({label='Loading page…'}){return(<div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6" role="status" aria-label={label}>
 <Skeleton className="h-10 w-56 rounded-xl"/><Skeleton className="mt-3 h-4 w-72 max-w-full rounded"/>
 <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{[0,1,2,3,4,5].map(i=>(<div key={i} className="overflow-hidden rounded-2xl border border-hairline bg-paper"><Skeleton className="h-36 w-full"/><div className="space-y-2 p-4"><Skeleton className="h-4 w-2/3 rounded"/><Skeleton className="h-3 w-1/3 rounded"/></div></div>))}</div>
</div>)}
