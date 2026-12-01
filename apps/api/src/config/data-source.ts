import 'reflect-metadata';
import { DataSource, DataSourceOptions } from 'typeorm';
import { SnakeNamingStrategy } from 'typeorm-naming-strategies';
import { config as loadEnv } from 'dotenv';

loadEnv();

const isProd = process.env.NODE_ENV === 'production';

export const dataSourceOptions: DataSourceOptions = {
  type: 'postgres',
  url: process.env.DATABASE_URL,

  // ─────────────────────────────────────────────────────────────
  //  NEVER SET THIS TO true — NOT EVEN IN DEVELOPMENT.
  //
  //  This is TypeORM's biggest footgun. `synchronize: true` is convenient
  //  early on, but one day it will drop a column holding real attendance
  //  data. Use migration:generate from day one, however tedious.
  // ─────────────────────────────────────────────────────────────
  synchronize: false,

  // Apply pending migrations automatically on boot (idempotent: no-op when up to date).
  // Enables a self-contained deploy without a separate migration step.
  migrationsRun: true,

  // Snake case: you will read a lot of SQL logs while debugging attendance
  // reports, and `academic_year_id` is easier to read than `academicYearId`.
  namingStrategy: new SnakeNamingStrategy(),

  logging: isProd ? ['error', 'warn'] : ['error', 'warn', 'query'],
  entities: [__dirname + '/../entities/*.entity{.ts,.js}'],
  migrations: [__dirname + '/../migrations/*{.ts,.js}'],

  // SSL is on in production by default (managed DBs like Neon require it).
  // Set DATABASE_SSL=false to talk to a plaintext Postgres (e.g. self-hosted).
  ssl:
    process.env.DATABASE_SSL === 'false'
      ? false
      : isProd
        ? { rejectUnauthorized: false }
        : false,

  // The backend runs continuously (Fly.io, min_machines_running=1), so it can
  // hold a stable pool. This is an advantage over serverless, which needs a
  // pooler in front of the database to avoid a connection explosion.
  extra: {
    max: 10,
    idleTimeoutMillis: 30_000,
  },
};

export const AppDataSource = new DataSource(dataSourceOptions);
