import express, { type Express } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { createDatabase } from './db/connection.js';
import { seedDatabase } from './db/seed.js';
import { SqliteSiteRepository } from './repositories/siteRepository.js';
import { SqliteLayerRepository } from './repositories/layerRepository.js';
import { SqliteSourceRepository } from './repositories/sourceRepository.js';
import { SiteService } from './services/siteService.js';
import { ComparisonService } from './services/comparisonService.js';
import { IngestionService } from './services/ingestionService.js';
import { applySecurityMiddleware } from './middleware/security.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createV1Router } from './routes/v1/index.js';

export interface AppOptions {
  db?: DatabaseSync;
}

let cachedDefaultApp: Express | null = null;

export function createApp(options?: AppOptions): Express {
  const db = options?.db ?? createDatabase();
  if (!options?.db) {
    seedDatabase(db);
  }

  const app = express();
  app.set('trust proxy', 1);
  applySecurityMiddleware(app);
  app.use(express.json({ limit: '512kb' }));

  const siteRepo = new SqliteSiteRepository(db);
  const layerRepo = new SqliteLayerRepository(db);
  const sourceRepo = new SqliteSourceRepository(db);

  const siteService = new SiteService(siteRepo);
  const comparisonService = new ComparisonService(siteRepo);
  const ingestionService = new IngestionService(siteRepo);

  app.use(
    '/api/v1',
    createV1Router({
      siteRepo,
      layerRepo,
      sourceRepo,
      siteService,
      comparisonService,
      ingestionService,
    }),
  );

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export function getApp(): Express {
  if (!cachedDefaultApp) {
    cachedDefaultApp = createApp();
  }
  return cachedDefaultApp;
}
