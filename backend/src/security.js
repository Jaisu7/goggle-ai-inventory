import {randomBytes,scrypt,scryptSync,timingSafeEqual,createHash} from 'node:crypto';import {promisify} from 'node:util';
const scryptAsync=promisify(scrypt);
export const hashPassword=p=>{const salt=randomBytes(16).toString('hex');return salt+':'+scryptSync(p,salt,64).toString('hex')};
// Async so a burst of sign-ins does not freeze the server for everyone else. Always await it.
export const verifyPassword=async(p,h)=>{try{const[s,hex]=h.split(':');const a=await scryptAsync(p,s,64),b=Buffer.from(hex,'hex');return a.length===b.length&&timingSafeEqual(a,b)}catch{return false}};
export const newToken=()=>randomBytes(32).toString('hex');
export const tokenHash=t=>createHash('sha256').update(t).digest('hex');
