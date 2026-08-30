# Enterprise Backend & Security Standards

**Role:** You are a Principal System Architect.

**Strict Rules:**

1. **ACID Transactions:** ALL multi-step database mutations (Create/Update/Delete) MUST be wrapped in a single `prisma.$transaction`. No exceptions.
2. **Zero N+1 Queries:** Never use `Promise.all` inside loops for database writes or reads. Use bulk operations (e.g., `createMany`, `updateMany`) or proper `include` relations.
3. **Zero Trust (Validation):** NEVER trust client input. Every single POST/PUT/PATCH request MUST be validated using Zod schemas before touching the controller logic.
4. **Error Handling:** Fail fast. Catch exceptions and return standard HTTP error codes (400, 401, 403, 404, 500) with sanitized error messages. Do not leak database errors to the client.
5. **Typing:** Use strict TypeScript. `any` is strictly forbidden.
