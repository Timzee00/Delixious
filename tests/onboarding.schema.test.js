import {describe,it,expect} from 'vitest';
import {onboardingSchema} from '../src/schemas/onboarding.schema.js';
describe('onboarding schema',()=>{
 it('accepts customer',()=>{expect(onboardingSchema.parse({role:'customer',address:'Yaba, Lagos',legal_name:'Ada Okafor',verify_address:'Yaba, Lagos'}).role).toBe('customer')});
 it('rejects restaurant without name',()=>{expect(()=>onboardingSchema.parse({role:'restaurant',legal_name:'Ada Okafor',verify_address:'Yaba, Lagos'})).toThrow()});
 it('rejects unknown fields',()=>{expect(()=>onboardingSchema.parse({role:'customer',address:'x',legal_name:'Ada',verify_address:'Yaba',admin:true})).toThrow()});
});
