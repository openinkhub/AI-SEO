import { Logger, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { createConnection } from 'mysql2/promise';

// Columns that used the native `json` type before and are now LONGTEXT (see json-column.ts). On a real MySQL server they are still JSON: they are converted in place
// (the content is kept) BEFORE TypeORM compares the schema, otherwise TypeORM would drop and re-create them. MariaDB already holds them as LONGTEXT: nothing to do.
const JSON_COLUMNS: [string, string][] = [['layer31_posts', 'metrics'], ['layer31_posts', 'live'], ['layer31_posts', 'sheet'], ['website_blogs', 'comments']];

async function keepJsonColumns(host: string | undefined, port: number, user: string | undefined, password: string | undefined, database: string | undefined): Promise<void> {
  const log = new Logger('Database');
  try {
    const c = await createConnection({ host, port, user, password, database, connectTimeout: 15000 });
    try {
      for (const [table, column] of JSON_COLUMNS) {
        const [rows] = await c.query('SELECT DATA_TYPE AS t FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?', [table, column]);
        const t = String((rows as { t?: string }[])[0]?.t || '').toLowerCase();
        if (t === 'json') {
          await c.query(`ALTER TABLE \`${table}\` MODIFY \`${column}\` LONGTEXT NULL`);
          log.log(`Converted ${table}.${column} from JSON to LONGTEXT (data kept).`);
        }
      }
    } finally { await c.end().catch(() => undefined); }
  } catch (e) {
    log.warn(`JSON column check skipped (${(e as Error).message}).`);
  }
}

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: async (config: ConfigService) => {
        const host = config.get<string>('DB_HOST');
        const port = Number(config.get<string>('DB_PORT', '3306')) || 3306;
        const username = config.get<string>('DB_USER');
        const password = config.get<string>('DB_PASS');
        const database = config.get<string>('DB_NAME');
        await keepJsonColumns(host, port, username, password, database);
        return {
          type: 'mysql' as const,
          host, port, username, password, database,
          autoLoadEntities: true,
          // Fresh, empty database with no production data yet — safe to let
          // TypeORM create tables from entities. Switch to migrations before
          // this DB holds real customer data.
          synchronize: true,
          logging: process.env.DB_LOG ? ['schema' as const] : false,
        };
      },
    }),
  ],
})
export class DatabaseModule {}
