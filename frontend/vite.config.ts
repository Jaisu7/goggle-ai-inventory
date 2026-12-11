import {defineConfig} from 'vite';
export default defineConfig({
 server:{proxy:{'/api':{target:'http://localhost:3001',ws:true}}},
 // The animation library marks its files "use client" for server-rendering frameworks; that note means nothing here.
 build:{rollupOptions:{onwarn(w,warn){if(w.code==='MODULE_LEVEL_DIRECTIVE')return;warn(w)}}}
});
