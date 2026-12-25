import {useState} from 'react';
export default function Img({src,alt='',fallbackText,frameClassName,imgClassName='h-full w-full object-cover'}){
 const [loaded,setLoaded]=useState(false);
 return(<div className={frameClassName}>
  {src?(<>{!loaded&&<div aria-hidden="true" className="skeleton absolute inset-0"/>}
   <img src={src} alt={alt} loading="lazy" decoding="async" onLoad={()=>setLoaded(true)} onError={()=>setLoaded(true)} className={imgClassName+(loaded?' opacity-100':' opacity-0')+' transition-opacity duration-500'}/></>)
  :(<div className="flex h-full w-full items-center justify-center font-display text-ink-soft/40">{fallbackText}</div>)}
 </div>)}
