import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  schema: './src/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env.OPENBOT_DATABASE_URL ?? 'postgres://openbot:openbot@localhost:5432/openbot',
  },
});
