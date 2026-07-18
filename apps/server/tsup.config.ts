import { defineConfig } from 'tsup';

export default defineConfig({
  entry: [
    'src/main.ts', 
    'src/worker.ts', 
    'src/db/seed.ts', 
    'src/db/migrate.ts', 
    'src/db/service-seed.ts',
    'src/scripts/run-maintenance.ts', // Entry point для скрипта ручного запуска планировщика
  ],
  format: ['esm'],
  target: 'node20',
  clean: true,
  sourcemap: true,
  minify: false,
  splitting: false,
  external: ['dotenv'],
});
