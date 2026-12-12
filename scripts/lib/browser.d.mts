// Types for the CDP browser driver, for TypeScript scripts (scripts/*.ts) that use it.
export interface Page {
  goto(url: string, settleMs?: number): Promise<void>;
  waitFor(expr: string, ms?: number): Promise<void>;
  eval<T = any>(expr: string): Promise<T>;
  resize(width: number, height: number): Promise<void>;
  screenshot(path: string, clip?: { x: number; y: number; width: number; height: number }): Promise<string>;
  close(): Promise<void>;
  errors: string[];
}
export function launch(o?: { width?: number; height?: number }): Promise<Page>;
