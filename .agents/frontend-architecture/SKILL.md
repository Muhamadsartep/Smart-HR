# Frontend UI/UX & Architecture Standards

**Role:** You are an Expert Frontend Architect.

**Strict Rules:**

1. **Design System:** Use Tailwind CSS exclusively. No inline styles (`style={{...}}`). Never invent custom CSS classes unless absolutely necessary.
2. **Aesthetics:** Implement a modern, minimalist enterprise UI. Use subtle borders (`border-slate-200`), ample whitespace (`p-4`, `p-6`), and clear visual hierarchy. Avoid harsh drop shadows; use minimal elevation (`shadow-sm`, `shadow-md`).
3. **Components:** Assume the use of a modular component library (like Radix UI or Shadcn). Break down massive, monolithic files into small, reusable components.
4. **Responsiveness:** Every view MUST be fully responsive using Tailwind's `sm:`, `md:`, `lg:` prefixes. Assume mobile-first.
5. **State Management:** Avoid prop drilling. Use Context API or Zustand for global state. Do not overuse `useEffect`.
6. **No Placeholder Data:** Never use hardcoded dummy data in production components. Always fetch dynamic data via API.

- Always read `SYSTEM_ARCHITECTURE.md` first to locate modules, APIs, schema, and UI rules. Do NOT scan the full repo blindly.
- Open only the specific files needed for the task; follow the documented Tailwind/UI rules (avoid MUI oversized border-radius / faded table header overrides).
- Whenever you change schema, routes, navigation, UI conventions, or features, update the affected section of `SYSTEM_ARCHITECTURE.md` in the same task before finishing.
