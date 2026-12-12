// Types for the throwaway Vite server, for TypeScript scripts (scripts/*.ts) that use it.
export const ROOT: string;
export function startServer(): Promise<{ url: string; close: () => Promise<void> }>;
