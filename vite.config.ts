import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const rawEdition = (env.VITE_APP_EDITION ?? mode).toLowerCase();
  const isTrial = rawEdition === 'trial';
  const isExplicitFull = mode === 'full' || rawEdition === 'full';

  const outDir = isTrial ? 'dist-trial' : mode === 'full' ? 'dist-full' : 'dist';
  const pageTitle = isTrial
    ? 'CORP3D MP Trial — Versión de prueba · META PIXEL'
    : 'CORP3D MP — Estudio Digital de Fabricación · META PIXEL';

  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'corp3d-edition-title',
        transformIndexHtml(html: string) {
          if (!isTrial && !isExplicitFull) return html;
          return html.replace(/<title>[\s\S]*?<\/title>/, `<title>${pageTitle}</title>`);
        },
      },
    ],
    build: {
      outDir,
      emptyOutDir: true,
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true,
    },
    optimizeDeps: {
      exclude: ['manifold-3d'],
    },
    worker: {
      format: 'es',
    },
    assetsInclude: ['**/*.wasm'],
  };
});
