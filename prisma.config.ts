import { defineConfig } from "@prisma/config";

export default defineConfig({
  schema: "server/prisma/schema.prisma",
  datasource: {
    url: "postgresql://postgres:k0rd1stan%40GMC@localhost:5432/erp_db",
  },
});