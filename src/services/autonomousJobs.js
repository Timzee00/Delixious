import {supabaseAdmin} from '../config/supabase.js';import logger from '../utils/logger.js';
let timer=null,running=false;
export async function runAutonomousJobs(now=new Date()){
 if(running)return{skipped:true};running=true;const result={stalePendingOrders:0,oldNotifications:0};
 try{
  const pendingCutoff=new Date(now.getTime()-(Number(process.env.ORDER_PAYMENT_TIMEOUT_MINUTES)||45)*60000).toISOString();
  const {data:stale}=await supabaseAdmin.from('orders').select('id,user_id').eq('status','pending').eq('payment_status','pending').lt('created_at',pendingCutoff).limit(200);
  for(const o of stale||[]){
   const {data}=await supabaseAdmin.from('orders').update({status:'cancelled',payment_status:'failed'}).eq('id',o.id).eq('status','pending').eq('payment_status','pending').select('id');
   if(data?.length){result.stalePendingOrders++;await supabaseAdmin.from('notifications').insert({user_id:o.user_id,title:'Order timed out',body:'Your unpaid order was cancelled automatically. You can order again anytime.',type:'order_update'});}
  }
  const notifCutoff=new Date(now.getTime()-90*86400000).toISOString();
  const {data:deleted}=await supabaseAdmin.from('notifications').delete().eq('is_read',true).lt('created_at',notifCutoff).select('id');
  result.oldNotifications=deleted?.length||0;
  logger.info('Autonomous jobs complete',result);return result;
 }catch(e){logger.warn('Autonomous jobs failed',{message:String(e.message||e).slice(0,160)});return{...result,error:true}}
 finally{running=false}
}
export function startAutonomousJobs(){
 if(process.env.AUTONOMOUS_JOBS==='false'||timer)return timer;
 const mins=Math.max(5,Number(process.env.AUTONOMOUS_JOBS_INTERVAL_MINUTES)||15);
 timer=setInterval(()=>runAutonomousJobs(),mins*60000);timer.unref?.();
 setTimeout(()=>runAutonomousJobs(),30000).unref?.();return timer;
}
