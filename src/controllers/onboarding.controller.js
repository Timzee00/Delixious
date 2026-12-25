import { supabaseAdmin } from '../config/supabase.js';
const backendRole={customer:'customer',restaurant:'restaurant_owner',rider:'delivery_agent'};
function slugify(s){return s.toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,60)||'restaurant'}
export async function submitOnboarding(req,res,next){
 try{
  const v=req.body;
  if(backendRole[v.role]!==req.profile.role)return res.status(403).json({error:'Onboarding role does not match your account role.'});
  const status=v.role==='customer'?'completed':'pending';
  const row={user_id:req.user.id,role:v.role,status,city:v.city||null,legal_name:v.legal_name,verify_address:v.verify_address,date_of_birth:v.date_of_birth||null,cac_number:v.cac_number||null,data:v,submitted_at:new Date().toISOString()};
  const {data,error}=await supabaseAdmin.from('onboarding_profiles').upsert(row,{onConflict:'user_id'}).select().single();
  if(error)throw error;
  let restaurant=null;
  if(v.role==='restaurant'){
   const {data:existing}=await supabaseAdmin.from('restaurants').select('id,approval_status').eq('owner_id',req.user.id).maybeSingle();
   if(!existing){
    const slug=`${slugify(v.restaurant_name)}-${req.user.id.slice(0,8)}`;
    const ins=await supabaseAdmin.from('restaurants').insert({owner_id:req.user.id,name:v.restaurant_name,cuisine_type:v.restaurant_cuisine||null,address:v.restaurant_address||v.verify_address,slug,approval_status:'pending',is_open:false}).select('id,approval_status').single();
    if(ins.error)throw ins.error; restaurant=ins.data;
   } else restaurant=existing;
  }
  await supabaseAdmin.from('notifications').insert({user_id:req.user.id,title:status==='completed'?'Welcome to Delixious':'Application received',body:status==='completed'?'Your Delixious setup is complete.':'Your Delixious application is pending review.',type:'general'}).then(()=>{},()=>{});
  res.status(201).json({onboarding:{role:data.role,status:data.status,submitted_at:data.submitted_at},restaurant});
 }catch(e){next(e)}
}
export async function getMyOnboarding(req,res,next){
 try{const {data,error}=await supabaseAdmin.from('onboarding_profiles').select('role,status,city,data,submitted_at,reviewed_at').eq('user_id',req.user.id).maybeSingle();if(error)throw error;res.json({onboarding:data})}catch(e){next(e)}
}
export async function listOnboarding(req,res,next){
 try{const {status,role,page,limit}=req.query;let q=supabaseAdmin.from('onboarding_profiles').select('user_id,role,status,city,legal_name,submitted_at,reviewed_at',{count:'exact'}).order('submitted_at',{ascending:false}).range((page-1)*limit,page*limit-1);
 if(status)q=q.eq('status',status);if(role)q=q.eq('role',role);
 const {data,error,count}=await q;if(error)throw error;res.json({items:data,total:count,page,limit})}catch(e){next(e)}
}
export async function reviewOnboarding(req,res,next){
 try{const {status}=req.body;if(!['approved','rejected'].includes(status))return res.status(400).json({error:'Invalid status'});
 const {data,error}=await supabaseAdmin.from('onboarding_profiles').update({status,reviewed_at:new Date().toISOString(),reviewed_by:req.user.id}).eq('user_id',req.params.userId).select().single();if(error)throw error;
 if(data.role==='restaurant')await supabaseAdmin.from('restaurants').update({approval_status:status}).eq('owner_id',req.params.userId);
 if(data.role==='rider')await supabaseAdmin.from('profiles').update({rider_approval_status:status}).eq('id',req.params.userId);
 await supabaseAdmin.from('notifications').insert({user_id:req.params.userId,title:`Application ${status}`,body:`Your Delixious ${data.role} application was ${status}.`,type:'general'});
 res.json({onboarding:{user_id:data.user_id,role:data.role,status:data.status}})}catch(e){next(e)}
}
