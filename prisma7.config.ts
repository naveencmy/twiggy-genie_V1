import { createRequire } from "node:module";

try {
  createRequire(import.meta.url)("dotenv/config");
} catch {
  // Optional in CI where DATABASE_URL is already set in environment
}

export default {
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: process.env["DATABASE_URL"],
  },
};
