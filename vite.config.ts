import { defineConfig } from 'vite-plus';
import type { OxfmtConfig } from 'oxfmt';

import fmtConfig from './.oxfmtrc.json' with { type: 'json' };

export default defineConfig({
  optimizeDeps: {
    force: true,
  },
  pack: [
    {
      entry: 'src/index.ts',
      outDir: 'dist',
      format: ['esm', 'umd'],
      globalName: 'vanillaRequest',
      target: 'es2022',
      platform: 'browser',
      minify: true,
      clean: true,
      css: {
        minify: true,
      },
      outExtensions({ format }) {
        return {
          js: format === 'es' ? '.js' : '.js',
        };
      },
      dts: true,
      exports: true,
      sourcemap: false,
    },
  ],

  test: {
    include: ['tests/**/*.test.ts'],
    exclude: [''],
  },

  lint: {
    ignorePatterns: ['dist/**', 'node_modules/**'],
    options: {
      typeAware: true,
      typeCheck: true,
    },
    rules: {
      'no-console': ['error', { allow: ['error', 'warn'] }],
    },
  },

  fmt: fmtConfig as OxfmtConfig,
});
