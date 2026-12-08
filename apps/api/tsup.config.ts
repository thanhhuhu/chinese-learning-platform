import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/server.ts'],
  format: ['esm'],
  platform: 'node',
  target: 'node22',
  // Bundle the workspace package (shipped as TypeScript source); keep npm deps external.
  noExternal: ['@clp/shared'],
  sourcemap: true,
  clean: true,
});
