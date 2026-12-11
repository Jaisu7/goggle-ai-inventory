import 'dotenv/config';import pg from 'pg';import{hashPassword}from'../src/security.js';
const{BOOTSTRAP_USERNAME,BOOTSTRAP_PASSWORD,BOOTSTRAP_NAME}=process.env;
if(!BOOTSTRAP_USERNAME||!BOOTSTRAP_PASSWORD||BOOTSTRAP_PASSWORD.length<12){console.error('Set BOOTSTRAP_USERNAME and BOOTSTRAP_PASSWORD (12+ characters) in the terminal, never in Git.');process.exit(1)}
const pool=new pg.Pool({connectionString:process.env.DATABASE_URL});
try{const existing=await pool.query('SELECT 1 FROM users LIMIT 1');if(existing.rowCount){console.error('Bootstrap disabled because users already exist');process.exitCode=1}else{await pool.query('INSERT INTO users(username,display_name,role,password_hash) VALUES($1,$2,$3,$4)',[BOOTSTRAP_USERNAME,BOOTSTRAP_NAME||'System Administrator','admin',hashPassword(BOOTSTRAP_PASSWORD)]);console.log('Administrator created')}}catch(e){console.error(e.message);process.exitCode=1}finally{await pool.end()}
