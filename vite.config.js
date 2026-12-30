import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const PROD_CSP = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; media-src blob:; style-src 'unsafe-inline'; script-src 'unsafe-inline' blob:; worker-src 'self' blob:; connect-src https: http://127.0.0.1:* http://localhost:*; frame-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'">`;

export default defineConfig({
  root: 'src',
  base: './',
  plugins: [
    viteSingleFile({
      removeViteModuleLoader: true,
    }),
    {
      name: 'inject-prod-csp',
      apply: 'build',
      enforce: 'post',
      transformIndexHtml(html) {
        return html.replace('<!--__PROD_CSP__-->', PROD_CSP);
      },
    },
  ],
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    assetsInlineLimit: 100_000_000,
    cssCodeSplit: false,
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
      },
    },
  },
});
