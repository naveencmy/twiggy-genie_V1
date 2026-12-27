import { createRequire } from "node:module";
import { defineConfig } from "prisma/config";

try {
  createRequire(import.meta.url)("dotenv/config");
} catch {
  // Optional in CI where DATABASE_URL is already set in environment
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: process.env["DATABASE_URL"],
  },
});
