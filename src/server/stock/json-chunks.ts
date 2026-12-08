import 'server-only';

const MAX_CHUNK_ROWS = 1000;
const MAX_CHUNK_BYTES = 512 * 1024;
const encoder = new TextEncoder();

export class JsonTupleChunker {
  private parts: string[] = [];
  private rowCount = 0;
  private byteLength = 2; // '[' + ']'
  private readonly chunks: string[] = [];

  push(tuple: unknown[]): void {
    const serialized = JSON.stringify(tuple);
    const itemBytes = encoder.encode(serialized).byteLength;
    const commaBytes = this.rowCount > 0 ? 1 : 0;
    if (
      this.rowCount > 0 &&
      (this.rowCount >= MAX_CHUNK_ROWS ||
        this.byteLength + commaBytes + itemBytes > MAX_CHUNK_BYTES)
    ) {
      this.flush();
    }
    const nextCommaBytes = this.rowCount > 0 ? 1 : 0;
    this.parts.push(serialized);
    this.byteLength += nextCommaBytes + itemBytes;
    this.rowCount++;
  }

  flush(): void {
    if (this.rowCount === 0) return;
    this.chunks.push(`[${this.parts.join(',')}]`);
    this.parts = [];
    this.rowCount = 0;
    this.byteLength = 2;
  }

  finish(): string[] {
    this.flush();
    return this.chunks;
  }
}
