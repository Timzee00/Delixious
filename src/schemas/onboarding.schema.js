import { z } from 'zod';
const text=(max)=>z.string().trim().max(max).optional().default('');
export const onboardingSchema=z.object({
 role:z.enum(['customer','restaurant','rider']),
 city:text(80),area:text(120),cuisines:z.array(z.string().trim().max(60)).max(12).optional().default([]),
 spice:text(30),address:text(300),landmark:text(160),instructions:text(500),
 restaurant_name:text(160),restaurant_cuisine:text(80),restaurant_address:text(300),
 open_time:text(10),close_time:text(10),prep_minutes:z.coerce.number().int().min(1).max(240).optional(),
 delivery_radius_km:z.coerce.number().min(0).max(100).optional(),min_order:z.coerce.number().min(0).max(1000000).optional(),
 vehicle:text(60),plate:text(30),zones:text(500),experience:text(40),
 days:z.array(z.enum(['Mon','Tue','Wed','Thu','Fri','Sat','Sun'])).max(7).optional().default([]),
 shift:text(60),legal_name:z.string().trim().min(2).max(160),
 date_of_birth:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal('')),
 verify_address:z.string().trim().min(5).max(300),cac_number:text(40),
}).strict().superRefine((v,ctx)=>{
 if(v.role==='restaurant'&&!v.restaurant_name)ctx.addIssue({code:'custom',path:['restaurant_name'],message:'Restaurant name is required'});
 if(v.role==='rider'&&!v.zones)ctx.addIssue({code:'custom',path:['zones'],message:'Delivery zones are required'});
 if(v.role==='rider'&&!v.date_of_birth)ctx.addIssue({code:'custom',path:['date_of_birth'],message:'Date of birth is required'});
 if(v.role==='customer'&&!v.address)ctx.addIssue({code:'custom',path:['address'],message:'Delivery address is required'});
});
export const onboardingListSchema=z.object({status:z.enum(['pending','approved','rejected','completed']).optional(),role:z.enum(['customer','restaurant','rider']).optional(),page:z.coerce.number().int().min(1).default(1),limit:z.coerce.number().int().min(1).max(100).default(25)});
