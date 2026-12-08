// Minimal ambient declarations for Node.js built-ins used in the trusted-worker runtime.
// Orca's generated .orca/types/tsconfig.json omits @types/node so plugins stay dependency-free.

declare const process: {
  readonly env: Record<string, string | undefined>
  readonly platform: string
}

interface Buffer extends Uint8Array {
  toString(encoding?: string, start?: number, end?: number): string
  indexOf(value: string | Uint8Array | number, byteOffset?: number): number
  subarray(start?: number, end?: number): Buffer
  readUIntBE(offset: number, byteLength: number): number
}

declare const Buffer: {
  from(input: string, encoding?: string): Buffer
  from(input: Uint8Array | ArrayBuffer | number[]): Buffer
  concat(list: readonly Uint8Array[], totalLength?: number): Buffer
}

declare module 'node:child_process' {
  export interface ExecFileOptions {
    cwd?: string
    env?: Record<string, string | undefined>
    timeout?: number
    maxBuffer?: number
    signal?: AbortSignal
  }
  export function execFile(
    file: string,
    args: readonly string[],
    options: ExecFileOptions,
    callback: (error: (Error & { code?: number | string; stdout?: string; stderr?: string }) | null, stdout: string, stderr: string) => void
  ): { kill(signal?: string): void }
}

declare module 'node:crypto' {
  export function createHash(algorithm: string): {
    update(data: string | Uint8Array): { digest(encoding: 'hex'): string }
  }
  export function randomBytes(size: number): Buffer
  export function randomUUID(): string
}

declare module 'node:fs/promises' {
  export function mkdir(path: string, options?: { recursive?: boolean }): Promise<string | undefined>
  export function readFile(path: string): Promise<Buffer>
  export function readFile(path: string, encoding: 'utf8'): Promise<string>
  export function writeFile(path: string, data: string | Uint8Array): Promise<void>
  export function stat(path: string): Promise<{ size: number; isFile(): boolean }>
  export function access(path: string): Promise<void>
  export function readdir(path: string): Promise<string[]>
}

declare module 'node:os' {
  export function homedir(): string
}

declare module 'node:path' {
  export function join(...paths: string[]): string
  export function basename(path: string): string
  export function extname(path: string): string
  export function dirname(path: string): string
}

declare module 'node:http' {
  export interface IncomingMessage {
    statusCode?: number
    statusMessage?: string
    headers: Record<string, string | string[] | undefined>
    on(event: 'data', listener: (chunk: Buffer) => void): this
    on(event: 'end', listener: () => void): this
    on(event: 'error', listener: (err: Error) => void): this
  }
  export interface ClientRequest {
    on(event: 'connect', listener: (res: IncomingMessage, socket: unknown) => void): this
    on(event: 'error', listener: (err: Error) => void): this
    on(event: 'timeout', listener: () => void): this
    write(chunk: string | Uint8Array): void
    end(): void
    destroy(error?: Error): void
  }
  export interface RequestOptions {
    host?: string
    hostname?: string
    port?: number | string
    method?: string
    path?: string
    headers?: Record<string, string | number>
    timeout?: number
    agent?: unknown
  }
  export function request(
    options: RequestOptions,
    callback?: (res: IncomingMessage) => void
  ): ClientRequest
}

declare module 'node:https' {
  import type { ClientRequest, IncomingMessage, RequestOptions } from 'node:http'
  export interface HttpsRequestOptions extends RequestOptions {
    socket?: unknown
    servername?: string
    createConnection?: () => unknown
  }
  export function request(
    options: HttpsRequestOptions,
    callback?: (res: IncomingMessage) => void
  ): ClientRequest
}

declare module 'node:tls' {
  export function connect(options: { socket: unknown; servername: string }): unknown
}
