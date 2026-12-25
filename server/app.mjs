import express from 'express';
import cookieParser from 'cookie-parser';
import {rateLimit} from 'express-rate-limit';
import pg from 'pg';
import {randomBytes} from 'node:crypto';
import {hashPassword} from './password.mjs';
import {registerAuthRoutes} from './routes.mjs';
const {DATABASE_URL,APP_ORIGIN,PORT='3000'}=process.env;
if(!DATABASE_URL||!APP_ORIGIN||new URL(APP_ORIGIN).origin!==APP_ORIGIN||!APP_ORIGIN.startsWith('https://')) throw new Error('Database and HTTPS origin required');
const db=new pg.Pool({connectionString:DATABASE_URL});
await db.query('SELECT 1');
const dummyHash=await hashPassword(randomBytes(32).toString('hex'));
const app=express();
app.disable('x-powered-by');
app.use(express.json({limit:'8kb'}),cookieParser());
app.use((req,res,next)=>{res.set({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'});next();});
const loginLimiter=rateLimit({windowMs:15*60*1000,limit:10,standardHeaders:'draft-8',legacyHeaders:false});
registerAuthRoutes(app,{db,origin:APP_ORIGIN,dummyHash,loginLimiter});
app.get('/login',(req,res)=>res.sendFile(new URL('./login.html',import.meta.url).pathname));
app.get('/healthz',(req,res)=>res.json({ok:true}));
app.use((err,req,res,next)=>{if(res.headersSent)return next(err);res.status(500).json({error:'Server error'});});
app.listen(Number(PORT),'0.0.0.0');
// Prototype: configure trusted proxy topology and distributed rate limits before production.
// No public dossier routes or static demo assets are served here.
