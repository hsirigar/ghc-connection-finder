// SQLite has no array/vector types, so tag lists are stored as JSON strings
// and embeddings as raw Float32 bytes. These helpers keep that conversion in
// one place.

export function toJson(arr: string[] | undefined | null): string {
  return JSON.stringify(arr ?? []);
}

export function fromJson(s: string | null | undefined): string[] {
  if (!s) return [];
  try {
    const v = JSON.parse(s);
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
}

export function embeddingToBytes(vec: Float32Array): Uint8Array<ArrayBuffer> {
  // Copy into a fresh ArrayBuffer-backed array (Prisma's Bytes type rejects
  // views over ArrayBufferLike).
  const out = new Uint8Array(vec.byteLength);
  out.set(new Uint8Array(vec.buffer, vec.byteOffset, vec.byteLength));
  return out;
}

export function bytesToEmbedding(buf: Uint8Array | Buffer | null): Float32Array | null {
  if (!buf || buf.length === 0) return null;
  const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
  return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4);
}
