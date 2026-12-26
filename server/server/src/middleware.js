import jwt from 'jsonwebtoken';
import {User} from './models.js';

export async function auth(req,res,next){
  try{
    const token=(req.headers.authorization||'').replace(/^Bearer\s+/i,'');
    if(!token) return res.status(401).json({message:'Silakan login terlebih dahulu.'});
    const payload=jwt.verify(token,process.env.JWT_SECRET);
    const user=await User.findById(payload.sub).select('-passwordHash');
    if(!user || !user.active) return res.status(401).json({message:'Akun tidak aktif.'});
    req.user=user; next();
  }catch{return res.status(401).json({message:'Sesi login tidak valid atau kedaluwarsa.'});}
}
export const allow=(...roles)=>(req,res,next)=>roles.includes(req.user?.role)?next():res.status(403).json({message:'Akses tidak diizinkan.'});
