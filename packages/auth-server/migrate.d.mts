import type { Client } from '@neondatabase/serverless';

export function migrate(client: Pick<Client, 'query'>): Promise<string[]>;
export function runMigrations(): Promise<void>;
