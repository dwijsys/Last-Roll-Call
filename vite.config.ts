import { defineConfig } from 'vite';
export default defineConfig({root:'client',server:{port:5173,proxy:{'/socket.io':{target:'http://127.0.0.1:3000',ws:true},'/health':'http://127.0.0.1:3000'}},build:{outDir:'../dist/client',emptyOutDir:true,chunkSizeWarningLimit:1600,rollupOptions:{output:{manualChunks:{phaser:['phaser']}}}}});
