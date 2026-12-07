/**
 * Share links: the whole project, compressed, in the URL hash (`#p=…`). The hash never reaches
 * a server, so sharing uploads nothing. Pure (no DOM): CompressionStream exists in browsers and
 * in Node ≥ 18, so this is unit-tested in Vitest.
 *
 * Format: `p=` + base64url(deflate-raw(compact project .json)). The .json is the same format as
 * file export (`projectToJson`), so there is one project format, versioned in one place.
 */

import { projectFromJson, projectToJson, type ProjectData } from './projects';

export const SHARE_KEY = 'p=';
/** Links longer than this get a warning: some chat apps and browsers cut very long links. */
export const LONG_LINK_CHARS = 8000;
/** Refuse to unpack more than this (a damaged or hostile link must not exhaust memory). */
const MAX_JSON_BYTES = 20_000_000;

const DAMAGED = "This share link is damaged or incomplete. Ask for the link again, or for a .json file.";

async function compress(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function decompress(bytes: Uint8Array): Promise<Uint8Array> {
  const reader = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_JSON_BYTES) {
      await reader.cancel();
      throw new Error('This share link holds more data than a project can have.');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(s: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) throw new Error(DAMAGED);
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/** The hash payload (without `#`) that recreates the project. */
export async function encodeProject(p: ProjectData): Promise<string> {
  const json = JSON.stringify(JSON.parse(projectToJson(p))); // compact: smaller links
  return SHARE_KEY + toBase64Url(await compress(new TextEncoder().encode(json)));
}

/** True if a location hash (with or without `#`) is a share link. */
export const isShareHash = (hash: string) => hash.replace(/^#/, '').startsWith(SHARE_KEY);

/** Reads a share hash (with or without `#`). Throws an Error with a readable message. */
export async function decodeProject(hash: string): Promise<ProjectData> {
  const h = hash.replace(/^#/, '');
  if (!h.startsWith(SHARE_KEY)) throw new Error("This link doesn't contain a shared project.");
  let json: string;
  try {
    json = new TextDecoder('utf-8', { fatal: true }).decode(await decompress(fromBase64Url(h.slice(SHARE_KEY.length))));
  } catch (e) {
    throw e instanceof Error && e.message.startsWith('This share link holds') ? e : new Error(DAMAGED);
  }
  return projectFromJson(json); // validates, with its own readable errors
}

/** The full link for a page URL (any existing hash is replaced). */
export const shareUrl = (pageUrl: string, payload: string) => `${pageUrl.replace(/#.*$/, '')}#${payload}`;
