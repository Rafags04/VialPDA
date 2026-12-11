import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';

function injectServiceWorkerManifest() {
  return {
    name: 'inject-sw-manifest',
    apply: 'build',
    writeBundle(options, bundle) {
      const outDir = options.dir || 'dist';
      const swPath = path.join(outDir, 'sw.js');
      if (!fs.existsSync(swPath)) return;

      const coreAssets = Object.keys(bundle)
        .filter((file) => file.startsWith('assets/') && (file.endsWith('.js') || file.endsWith('.css')))
        .filter((file) => !file.includes('html2canvas') && !file.includes('purify') && !file.includes('index.es'))
        .map((file) => `  ,'./${file}'`)
        .join('\n');

      const version = `permiso-b-v1.0.0-${Date.now().toString(36)}`;
      let swContent = fs.readFileSync(swPath, 'utf8');
      swContent = swContent
        .replace('__SW_CACHE_VERSION__', version)
        .replace('  /* __SW_EXTRA_ASSETS__ */', coreAssets);
      fs.writeFileSync(swPath, swContent, 'utf8');
    }
  };
}

export default defineConfig({
  root: 'frontend',
  base: './',
  publicDir: 'public',
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    sourcemap: false
  },
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:8090',
      '/health': 'http://127.0.0.1:8090'
    }
  },
  plugins: [injectServiceWorkerManifest()]
});
