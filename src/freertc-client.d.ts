declare module 'freertc/client' {
  /** A peer's identity: its peer ID is a hash of its public key (freertc src/peer-identity.js). */
  export interface PeerIdentity { peerId: string; publicKey: string; privateKey: string }
  export function createPeerIdentity(pair?: { pub: string; priv: string } | null): Promise<PeerIdentity>;
  export function isPeerIdentity(identity: unknown): Promise<boolean>;
  export function peerIdOf(publicKey: string): Promise<string>;
  export function createSignalingClient(options?: any): any;
  export function withdrawSignalingIdentity(options?: any): { close(): void };
  export function isDirectRelayUrl(value: string): boolean;
  export function lookupDirectRelays(options?: {
    name?: string;
    network?: string;
    room?: string;
    dohUrls?: string[];
    fetchImpl?: typeof fetch;
  }): Promise<Array<{ node_id: string; direct: string; tunnel: string | null; capacity: number; name: string | null; lan?: string[] }>>;
  export function directoryRecordUrl(record: { direct: string; tunnel?: string | null; lan?: string[] }): string;
  export const DEFAULT_DIRECTORY_NAME: string;
  export function directRelayChannel(url: string, options?: { timeoutMs?: number; PeerConnection?: any; label?: string }): Promise<{ pc: any; channel: any }>;
}
