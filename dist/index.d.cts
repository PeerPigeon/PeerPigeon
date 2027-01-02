import { PeerIdentity } from 'freertc/client';

/**
 * A storage server's history of its rooms: how many peers were in each room it keeps, over time. A room's
 * peers link to its closest storage servers and ask to hear of its changes (they 'watch' it), so a server
 * knows who is in each of its rooms. Once a minute it writes down how many: people, and peers with a role
 * (bots and the like). Each hour and each day it also counts how many different people it saw: by a visitor id each peer
 * gives (a hash of its key and the room), so someone who comes back with a new peer id counts once.
 *
 * Kept per room (the room's hashed id; a server never knows which app a room is): a sample a minute for the
 * last 26 hours, an hour's summary for 400 days, a day's for 400 days. Counts only: no peer ids are kept,
 * apart from the current hour's and day's, in memory, to count the different ones.
 */
interface MinuteSample {
    at: number;
    people: number;
    roles: number;
}
interface HourSummary {
    at: number;
    avg: number;
    peak: number;
    roles: number;
    visitors: number;
}
interface DaySummary {
    at: number;
    avg: number;
    peak: number;
    roles: number;
    visitors: number;
}
interface RoomHistory {
    minutes: MinuteSample[];
    hours: HourSummary[];
    days: DaySummary[];
}
/** Where a server keeps its rooms' history (PigeonFS: a file per room). */
interface RoomStatsStore {
    load(room: string): Promise<RoomHistory | null>;
    save(room: string, history: RoomHistory): Promise<void>;
}
declare class MemoryRoomStatsStore implements RoomStatsStore {
    private readonly rooms;
    load(room: string): Promise<RoomHistory | null>;
    save(room: string, history: RoomHistory): Promise<void>;
}
type RoomStatsPoint = {
    at: number;
    people: number;
    peak: number;
    roles: number;
    visitors?: number;
};
declare class RoomStats {
    private readonly store;
    private readonly live;
    constructor(store?: RoomStatsStore);
    private open;
    /**
     * One minute's look at a room: who is in it (people: a visitor id each, the same person once however
     * many tabs), and how many peers with a role (bots and the like).
     */
    sample(room: string, people: string[], roles: number, now?: number): Promise<void>;
    /** The summary for the period starting at `at`, from its minutes (or, for a day, also its earlier hours). */
    private summarize;
    /**
     * A room's history from `from` to `to` (ms), in steps that keep it to a few hundred points: a minute for
     * up to 2 hours, 5 minutes for up to 26 hours, an hour for up to 35 days, else a day. A step's `people`
     * is its average, `peak` its most; `visitors` (hours and days) the different peers seen in it.
     */
    read(room: string, from: number, to: number): Promise<{
        step: number;
        points: RoomStatsPoint[];
    }>;
    /**
     * The room's newest point in each step a reader can be showing (a minute, 5 minutes, an hour, a day),
     * as read() gives them: sent to a page that follows the room, after each sample, so it needs no asking.
     */
    current(room: string, now?: number): Promise<Record<'minute' | 'five' | 'hour' | 'day', RoomStatsPoint | null>>;
    /** The rooms with a history so far, in memory. */
    rooms(): string[];
}
/** Points, compact for sending: [at, people, peak, roles, visitors?]. */
type PackedPoint = [number, number, number, number] | [number, number, number, number, number];
declare const packPoints: (points: RoomStatsPoint[]) => PackedPoint[];
declare const unpackPoints: (packed: unknown) => RoomStatsPoint[];

declare const STORAGE_SERVER_NETWORK = "peerpigeon-storage";
declare const STORAGE_SERVER_ROOM = "servers";
declare const STORAGE_SERVER_ROLE = "storage";
/** Servers per room. */
declare const STORAGE_REPLICAS = 3;
/** Reserved messages between neighbours on an app's mesh, for blobs (never seen by the app). */
declare const BLOB_SWARM_TYPE = "pp-blob-swarm";
/** One record as a server keeps it. Every field is a hash or ciphertext, except `at` and `once`. */
interface ServerRecord {
    /** sha256 of the room's secret: which room. */
    room: string;
    /** sha256 of the room's secret, space and key: which record. */
    slot: string;
    /** sha256 of the room's secret and space (16 hex): which space, for listing. */
    tag: string;
    /** When it was written (the mutation's timestamp, ms): a newer one replaces it. */
    at: number;
    /** The room-encrypted mutation. */
    blob: unknown;
    /** sha256 of the slot's write token. */
    wh: string;
    /** Write-once (frozen). */
    once?: boolean;
    /**
     * When this server took it (its own clock, ms): a reader that has a room's pages store asks only for what came
     * after the pages store was folded (list `since`), whatever clocks the writers keep.
     */
    seen?: number;
    /** A user record's owner (its signing key): only writes it signs replace it. */
    owner?: string;
    /** The owner's signature of ownerText(this record). */
    osig?: string;
    /** The room of its writer's list (spec §20.8): it is replaced only by a record that list proves. */
    wl?: string;
}
/** Largest blob: one message, base64, under a data channel's limit. */
declare const MAX_BLOB_BYTES: number;
/** Where a blob with this SHA-256 is kept (what servers see). */
declare function blobAddress(hash: string): Promise<string>;
/** Seals content for the servers: its address, and the bytes a server keeps. */
declare function sealBlob(bytes: Uint8Array): Promise<{
    hash: string;
    address: string;
    sealed: Uint8Array;
}>;
/** Opens a sealed blob; null unless it is the content with that SHA-256. */
declare function openBlob(hash: string, sealed: Uint8Array): Promise<Uint8Array | null>;
/**
 * A room only one key writes to (a person's own records): 'o' and the hash of that key. A server
 * takes a record for it only when the record carries that key as its owner, signed by it; so
 * nobody else, knowing the key or not, can put anything in it.
 */
declare function ownedRoomOf(owner: string): Promise<string>;
/** A room id: 64 hex (a shared room), or 'o' and 64 hex (an owned room). */
declare function validRoom(v: unknown): v is string;
/** The app's own node, as the swarm uses it (see StorageServerLink.swarm). */
interface SwarmHost {
    getConnectedPeers(): string[];
    /** A reserved message to a linked neighbour; false when it can't go. */
    sendDirect(peerId: string, data: Record<string, unknown>): boolean;
    /** Bytes in one binary frame to a linked neighbour (it arrives with `bytes` in the data). */
    sendBytes(peerId: string, meta: Record<string, unknown>, bytes: Uint8Array): boolean;
    /** Reserved swarm messages from neighbours (BLOB_SWARM_TYPE). */
    onMessage(handler: (from: string, data: Record<string, unknown>) => void): void;
    onPeerGone(handler: (peerId: string) => void): void;
}
/** Blobs a page has had, sealed as the servers keep them, by address. */
interface BlobCache {
    get(address: string): Promise<Uint8Array | null>;
    put(address: string, sealed: Uint8Array): Promise<void>;
}
/** In memory, the most recently used kept up to `maxBytes`. */
declare class MemoryBlobCache implements BlobCache {
    private readonly maxBytes;
    private readonly map;
    private bytes;
    constructor(maxBytes?: number);
    get(address: string): Promise<Uint8Array | null>;
    put(address: string, sealed: Uint8Array): Promise<void>;
}
/**
 * In the browser's IndexedDB, so a page opened again has them at once (and gives them to neighbours):
 * up to `maxBlobs`, the oldest kept going first, with a small memory cache in front.
 */
declare class IndexedDbBlobCache implements BlobCache {
    private readonly dbName;
    private readonly maxBlobs;
    private db;
    private readonly memory;
    private puts;
    constructor(dbName?: string, maxBlobs?: number);
    private open;
    get(address: string): Promise<Uint8Array | null>;
    put(address: string, sealed: Uint8Array): Promise<void>;
    /** The oldest go once there are more than maxBlobs. */
    private trim;
}
type LinkListener = (event: {
    type: 'servers';
    room: string;
    servers: string[];
} | {
    type: 'changed';
    rec: Omit<ServerRecord, 'wh'>;
} | {
    type: 'cleared';
    server: string;
    room: string;
    slots: string[];
    at: number;
    sig: string;
    by: string;
    erase?: boolean;
    qpub?: string;
    qsig?: string;
}) => void;
/**
 * A peer's link to the storage servers: a small PeerPigeon node in the
 * servers' scope that dials no one on its own, only the servers closest to the
 * rooms it keeps.
 */
declare class StorageServerLink {
    private readonly node;
    private readonly hashed;
    private readonly pending;
    /** Servers that have sent us bytes (a blob, as bytes): they read them too. */
    private readonly readsBytes;
    private readonly listings;
    private readonly rooms;
    private readonly visitors;
    /** This peer's role in its own network (a bot's 'bot'), told to the servers with each watch. */
    role: string | null;
    private readonly listeners;
    /** Servers whose own numbers this peer follows. */
    private readonly statsFollowing;
    /** What to call when a follow ends because the link to its server dropped, by server (and room). */
    private readonly followEnds;
    private endFollowing;
    /** Rooms whose history this peer follows, by server and room. */
    private readonly following;
    private timer;
    private closed;
    /** The link's own relay socket closed, links kept (PeerPigeonNode.pauseRelay), and back. */
    pauseRelay(): void;
    resumeRelay(): void;
    constructor(node: PeerPigeonNode);
    start(): Promise<void>;
    close(): Promise<void>;
    on(listener: LinkListener): () => void;
    /**
     * Keep this room: link to its closest servers, and hear of changes to it. `visitor` (see visitorOf) lets
     * the servers count the same person once, from visit to visit, though the peer id is new each time.
     */
    keep(room: string, visitor?: string): void;
    /** The linked servers that keep this room, closest first. */
    serversFor(room: string): string[];
    /** Every server listed in the servers' scope. */
    knownServers(): Promise<string[]>;
    private refreshing;
    private refreshAgain;
    /** Looks again at the servers; one asked for while a look is under way runs after it. */
    private refresh;
    private refreshNow;
    private emit;
    private send;
    private ask;
    private failPending;
    private onMessage;
    /**
     * Who runs a server, and its stats when `sign` (the owner's signer, given the text to sign) is that
     * owner's. Links to the server first if needed (waiting up to `waitMs`); null if it cannot be reached.
     */
    serverStats(serverId: string, sign?: (text: string) => Promise<string>, waitMs?: number, pass?: StatsPass): Promise<{
        owner: string | null;
        stats?: StorageServerStats & {
            uptimeMs: number;
        };
        machine?: Record<string, unknown>;
    } | null>;
    /**
     * How many were in `room` (a storage room id) from `from` to `to`, as one server saw it, asked as the
     * owner or with the owner's pass (signed the same way as serverStats). Null if it cannot be reached or
     * the ask is refused.
     */
    roomStats(serverId: string, room: string, from: number, to: number, sign: (text: string) => Promise<string>, pass?: StatsPass, waitMs?: number): Promise<{
        step: number;
        points: RoomStatsPoint[];
    } | null>;
    /**
     * Follow a server's own numbers: `onStats` gets them now and again whenever they change. Asked as
     * serverStats is (the owner, or a pass). Resolves to { startedAt, stop }, or null if refused or not
     * reached. Ends by itself when the link to the server drops.
     */
    followServerStats(serverId: string, sign: (text: string) => Promise<string>, onStats: (stats: StorageServerStats) => void, pass?: StatsPass, onEnd?: () => void, waitMs?: number): Promise<{
        startedAt: number;
        stop: () => void;
    } | null>;
    /**
     * Follow a room's history at a server: after each minute's count, `onNow` gets the room's newest point in
     * each step. Asked as roomStats is (the owner, or a pass). Resolves to a function that stops it, or null
     * if the server refused or could not be reached. Ends by itself when the link to the server drops.
     */
    followRoomStats(serverId: string, room: string, sign: (text: string) => Promise<string>, onNow: (now: RoomNow) => void, pass?: StatsPass, waitMs?: number, onEnd?: () => void): Promise<(() => void) | null>;
    /**
     * The owner takes `member`'s pass back at a server (restore: gives it back); `sign` signs as the owner.
     * Resolves true once the server has it, false if it refused or could not be reached.
     */
    revokePass(serverId: string, member: string, sign: (text: string) => Promise<string>, restore?: boolean, waitMs?: number): Promise<boolean>;
    /** Links to a server if it is not linked yet, waiting up to `waitMs`; whether it is linked. */
    private linkTo;
    /** Every record one server holds for a room (links to it first if needed); null if it cannot be reached. */
    listAt(serverId: string, room: string, waitMs?: number): Promise<Omit<ServerRecord, 'wh'>[] | null>;
    /**
     * The owner clears records (by slot) of a room off one of its servers; `sign` signs as the owner. The
     * server moves them aside and takes no copy of them as old or older again, and tells the peers watching
     * the room. Resolves with how many it moved, or null if it refused or could not be reached.
     */
    /**
     * Clears records off one server, signed by `sign`: as its owner (the default), or as an owned room's owner
     * (options.by, their key). options.erase: the server deletes them outright instead of setting them aside.
     * options.hybrid: the signer's post-quantum public key, and a hybrid signature by the whole pair (§9.4); a server
     * in `required` clears nothing of a person with a list without it.
     */
    clearAt(serverId: string, room: string, slots: string[], sign: (text: string) => Promise<string>, waitMs?: number, options?: {
        erase?: boolean;
        by?: string;
        hybrid?: {
            qpub: string;
            sign: (text: string) => Promise<string>;
        };
    }): Promise<number | null>;
    /** Writes a record to the servers closest to its room (linking to them if needed): what each answered. */
    putEach(rec: Omit<ServerRecord, 'wh'>, write: string): Promise<{
        ok: boolean;
        why?: string;
    }[]>;
    /**
     * A record as each server closest to its room has it (linking to them if needed; the room need not be
     * kept): how many there are to ask, and the answers of those that gave one (null: it has none).
     */
    getEach(room: string, slot: string): Promise<{
        asked: number;
        answers: (Omit<ServerRecord, 'wh'> | null)[];
    }>;
    /** Writes a record to the room's servers; resolves with how many took it. */
    put(rec: Omit<ServerRecord, 'wh'>, write: string): Promise<number>;
    /** put, and whether a server refused it for want of its writer's list (§20.12): worth sending again once that is there. */
    putAnswers(rec: Omit<ServerRecord, 'wh'>, write: string): Promise<{
        took: number;
        unlisted: boolean;
    }>;
    /** The newest copy of a record the room's servers hold, or null. */
    get(room: string, slot: string): Promise<Omit<ServerRecord, 'wh'> | null>;
    /** The servers closest to a blob's address, linked (waits up to `waitMs` for new links). */
    private serversForBlob;
    /** Whether any server is known in the scope (linked or not). */
    hasServers(): Promise<boolean>;
    /**
     * Keeps content on the servers closest to it; resolves with how many took it. It resolves once one has
     * taken it and the others have had a moment more (the servers pass it on among themselves), not after
     * the slowest: a server whose answer was lost held each piece of a picture up to 20 s.
     */
    putBlob(bytes: Uint8Array, options?: {
        lease?: boolean;
    }): Promise<number>;
    /**
     * Room pages-store pages still in use (by their content hash, as getBlob takes them): each of their servers
     * starts their time again. Pages put without a lease aren't affected.
     */
    renewBlobs(hashes: string[]): Promise<void>;
    /** One server takes a blob: asked again when its answer does not come (a frame lost on the way). */
    private putOn;
    /** Servers that answered this page's recent blob reads, newest first. */
    private readonly blobHolders;
    private heldBy;
    /** Blob asks in a row that a linked server did not answer at all, by server. */
    private readonly silent;
    private answered;
    /**
     * A linked server that answers no blob ask, twice over, has a link that only looks alive (after a
     * computer slept, say): it is dropped, so the link is made again (refresh) instead of every piece
     * waiting it out.
     */
    private unanswered;
    /** A blob from one server (linking to it first, a while at most); the sealed bytes, or null. */
    private blobFrom;
    /**
     * Content by its SHA-256, checked; null if nobody has it. From this page's own copy first, else asked
     * of the neighbours (pages that have had it: see swarm) and of the servers at once, the first that has
     * it wins. Then kept here, for this page and for neighbours that ask.
     */
    getBlob(hash: string): Promise<Uint8Array | null>;
    private swarmHost;
    /** Where this page keeps the blobs it has had (sealed, as the servers keep them). */
    cache: BlobCache;
    /**
     * Share blobs with the neighbours on the app's own mesh (`host`: the app's node): this page answers
     * their asks for blobs it has had, and asks them as it asks the servers. A blob is sealed by its hash
     * and checked against it on arrival, so a neighbour can neither read one it was not given the hash of
     * nor pass off anything else.
     */
    swarm(host: SwarmHost): void;
    /** The neighbours to ask, a few at most. */
    private swarmPeers;
    private askPeer;
    private onSwarm;
    /**
     * What the room's servers took after the times given (by server: their own clocks, as an earlier answer
     * gave them), of one space (`tag`), the newest copy of each; and each server's time now. A server not in
     * `since`, or one from before `since` existed, answers with everything it holds.
     */
    listSince(room: string, tag: string | undefined, since: Record<string, number>): Promise<{
        recs: Omit<ServerRecord, 'wh'>[];
        now: Record<string, number>;
    }>;
    /** Every record the room's servers hold (of one space, with `tag`), the newest copy of each. */
    list(room: string, tag?: string): Promise<Omit<ServerRecord, 'wh'>[]>;
}
/** Where a server keeps records: memory by default, a disk or a database in a real server. */
interface ServerRecordStore {
    get(room: string, slot: string): Promise<ServerRecord | null>;
    /** May reject (full, as putBlob): the record is answered not ok, why "full". */
    put(rec: ServerRecord): Promise<void>;
    list(room: string, tag?: string): Promise<ServerRecord[]>;
    rooms(): Promise<string[]>;
    /** Sealed blobs by address (a store without them keeps records only). */
    getBlob?(address: string): Promise<Uint8Array | null>;
    /** May reject (a server keeping no more than it was set to, and full): the put is answered not ok. */
    putBlob?(address: string, sealed: Uint8Array): Promise<void>;
    blobs?(): Promise<string[]>;
    /** Which of these blobs are here, without reading them (§17.2). A store without it is asked for its whole list. */
    hasBlobs?(addresses: string[]): Promise<boolean[]>;
    blobUsage?(): Promise<{
        count: number;
        bytes: number;
    }>;
    /**
     * Blobs that expire (a room pages store's pages): `at` is when each was put or last renewed. A blob put once
     * without a lease is kept for good (another use of the same bytes). A store without these keeps every
     * blob for good.
     */
    leaseBlob?(address: string, at: number): Promise<void>;
    keepBlob?(address: string): Promise<void>;
    /** Whether a blob expires, and when it was last renewed (null: kept for good, or not here). */
    blobLease?(address: string): Promise<number | null>;
    /** The expiring blobs not renewed since `before`, taken out of the store. */
    dropExpiredBlobs?(before: number): Promise<string[]>;
    /**
     * Clearing (asked by the server's owner): takes these slots' records out (a real server moves them aside
     * rather than deleting them), keeps that they were cleared at `at`, and resolves with how many it had.
     * A store without it can't be cleared.
     */
    remove?(room: string, slots: string[], at: number, options?: {
        erase?: boolean;
    }): Promise<number>;
    /** When a slot was last cleared (0: never); a record as old or older is not taken again. */
    clearedAt?(room: string, slot: string): Promise<number>;
}
declare class MemoryServerRecordStore implements ServerRecordStore {
    private readonly byRoom;
    get(room: string, slot: string): Promise<ServerRecord | null>;
    put(rec: ServerRecord): Promise<void>;
    list(room: string, tag?: string): Promise<ServerRecord[]>;
    rooms(): Promise<string[]>;
    private readonly blobMap;
    getBlob(address: string): Promise<Uint8Array<ArrayBufferLike> | null>;
    putBlob(address: string, sealed: Uint8Array): Promise<void>;
    blobs(): Promise<string[]>;
    hasBlobs(addresses: string[]): Promise<boolean[]>;
    blobUsage(): Promise<{
        count: number;
        bytes: number;
    }>;
    private readonly leases;
    leaseBlob(address: string, at: number): Promise<void>;
    keepBlob(address: string): Promise<void>;
    blobLease(address: string): Promise<number | null>;
    dropExpiredBlobs(before: number): Promise<string[]>;
    private readonly clearedMap;
    remove(room: string, slots: string[], at: number, _options?: {
        erase?: boolean;
    }): Promise<number>;
    clearedAt(room: string, slot: string): Promise<number>;
}
/**
 * What a server's owner signs to ask it for its stats: the server's peer id and the time, so the ask is
 * good for that server only, for five minutes. Signed with the owner's P-256 key (an unsea signature).
 */
/**
 * Who someone is in a room, for counting them once from visit to visit (their peer id is new each time):
 * a hash of the room and their key, so a server cannot tell them in one room from another, nor who they are.
 */
declare const visitorOf: (room: string, key: string) => Promise<string>;
declare const statsText: (serverId: string, at: number) => string;
/**
 * A pass a server's owner gives someone on their team (console.peerpigeon.io): `member` may ask for the
 * stats as the owner may; `until` is 0 for a pass that holds until the owner takes it back, else a time
 * (ms). Signed by the owner; the member signs each ask itself.
 */
declare const grantText: (owner: string, member: string, until: number) => string;
/** What the owner signs to take a pass back from `member` at this server (restore: to give it back). */
declare const revokeText: (serverId: string, member: string, at: number, restore: boolean) => string;
/** A member's pass, sent with an ask. */
interface StatsPass {
    by: string;
    until: number;
    gsig: string;
}
interface StorageServerOptions {
    /**
     * How many days a room pages store's page is kept after it was last put or renewed (7 by default). Readers and
     * folders renew the pages of the pages stores they use; a room whose pages store went is read from its records, and
     * its next fold makes a new pages store. Other blobs (files, media) are kept for good.
     */
    pageDays?: number;
    /**
     * 'required': what a person with a list (§20) writes, clears or erases is taken only when that list, or its
     * post-quantum key, says so (spec §9.4, §20.8, §20.11). Readers can still be in 'transition' (§20.12), but every app
     * that writes must give storage the whole key pair. 'transition' (the default): nothing is refused for it, so apps
     * can go back to an earlier version and still write over their records.
     */
    proofs?: 'transition' | 'required';
    /**
     * Where the server keeps whose list is whose (§20.11): a person's P-256 key, and the first list seen of it. Must
     * outlast a restart (PigeonFS: lists.json in its folder). In memory when not given, learned again from its records.
     */
    lists?: {
        get(pub: string): string | null | undefined | Promise<string | null | undefined>;
        set(pub: string, list: string): void | Promise<void>;
    };
    /**
     * The signing key of the account that runs this server (a PigeonIdP account's `pub`), or a function
     * giving it. Anyone can ask a server who its owner is; only the owner gets its stats.
     */
    owner?: string | null | (() => string | null);
    /**
     * Where the server keeps the keys whose passes its owner took back. Kept in memory when not given; a
     * server that restarts should keep them (PigeonFS: revoked.json in its folder).
     */
    revoked?: {
        has(member: string): boolean | Promise<boolean>;
        set(member: string, revoked: boolean): void | Promise<void>;
    };
    /**
     * Where the server keeps its rooms' history: how many peers were in each room, a minute at a time (see
     * RoomStats). In memory when not given; PigeonFS keeps it in its folder.
     */
    roomStats?: RoomStatsStore;
    /**
     * What the server tells its owner about the machine it runs on (storage spec §10.4), with its stats and only
     * to an ask §10.1 allows: PigeonFS gives the relay on its machine, so a relay that only its own network can
     * reach still shows in the Console. Small and JSON; a throw or a non-object sends nothing.
     */
    machine?: () => Record<string, unknown> | null | Promise<Record<string, unknown> | null>;
}
/** A room's newest point in each step (see RoomStats.current), as a following page gets it. */
interface RoomNow {
    minute: RoomStatsPoint | null;
    five: RoomStatsPoint | null;
    hour: RoomStatsPoint | null;
    day: RoomStatsPoint | null;
}
interface StorageServerStats {
    rooms: number;
    records: number;
    blobs: number;
    blobBytes: number;
    servers: number;
    clients: number;
}
/**
 * A storage server: keeps the records of the rooms it is among the closest
 * servers for, answers the peers linked to it, tells the peers watching a room
 * what changed in it, and hands each room's records to whichever servers are
 * closest to it as servers come and go.
 */
declare class StorageServer {
    private readonly node;
    private readonly store;
    private readonly options;
    private readonly hashed;
    /** For each room: the peers watching it, who each is (its visitor id, else the peer id), and its role. */
    private readonly watchers;
    /** §19.1: for each room, the servers closest to it that are owed its records, or have them. */
    private readonly placed;
    /**
     * §19.1: for each server, the records it is still owed: by room, 'all' of them or each slot with the time
     * (`at`) of the record owed. Taken out only once that server has them.
     */
    private readonly owed;
    /** §19.4: the servers being handed what they are owed right now. */
    private readonly handing;
    /** §19.2: servers that said they are full, and until when they are left alone. */
    private readonly fullUntil;
    /** For each blob: the servers last given it. */
    private readonly placedBlobs;
    private selfHash;
    private timer;
    private onChange;
    private readonly startedAt;
    private readonly revoked;
    private readonly history;
    /** The peers following this server's own numbers, and whose pass each came with (null: the owner's). */
    private readonly statsFollowers;
    private statsTimer;
    private statsSent;
    /** For each room: the peers following its history, and whose pass each came with (null: the owner's). */
    private readonly followers;
    private sampler;
    private sweeper;
    constructor(node: PeerPigeonNode, store?: ServerRecordStore, options?: StorageServerOptions);
    /** Called with each record this server takes (a write, or one handed to it). */
    onRecord(listener: (rec: ServerRecord) => void): void;
    start(): Promise<void>;
    /** Room pages-store pages nobody renewed for pageDays: dropped. Resolves with how many. */
    dropOldPages(now?: number): Promise<number>;
    /** The server's numbers to those following them, when they changed. */
    private sendStats;
    /** Once a minute: how many are in each room watched here (people, and peers with a role). */
    sampleRooms(now?: number): Promise<void>;
    /**
     * One room's count now (the minute's, replaced as it changes), sent at once to the pages following it.
     * Taken each minute, and also the moment someone starts or stops watching the room, so a page sees a
     * peer come and go within seconds, not at the next minute.
     */
    sampleRoom(room: string, now?: number): Promise<void>;
    close(): Promise<void>;
    stats(): Promise<StorageServerStats>;
    /** What this server tells its owner about the machine it runs on (options.machine; storage spec §10.4), or null. */
    machine(): Promise<Record<string, unknown> | null>;
    /** The owner this server was given, or null. */
    owner(): string | null;
    private self;
    /** Every server known in the scope, this one included. */
    private servers;
    /** §15.4: each peer's listing parts not yet in its link, in order, and whether they are being sent. */
    private readonly listingQueues;
    /**
     * §15.4: a listing's parts, put into the link one at a time and only while its send buffer is low, so
     * other answers to that peer (sent at once by send) never wait behind more than about one part.
     */
    private sendListing;
    private pumpListing;
    private send;
    /** Takes a record if it is new or newer, and its write token (or hash) is the slot's. */
    private take;
    private readonly taking;
    private takeNow;
    /**
     * A list's root (§20.4): it proves itself, so it is taken on that alone, over anything in its slot that is not
     * one. null: neither this record nor the one in its slot is a root.
     */
    private takeRoot;
    /**
     * §20.11: the list this server knows for a key: the first it saw, kept for good. `seen`: one whose root just held
     * with both of its keys, which is the known one from now on when there was none.
     */
    private knownList;
    private learning;
    private readonly lists;
    /** §20.11: the list a record names for its owner, when this server knows none: read where it is kept, and known once it holds. */
    private learnFrom;
    private readonly askedFor;
    /** The lists whose roots are here already, for keys with none known: the oldest root first. Resolves with how many lists. */
    private learnLists;
    /**
     * How ready this server's records are for `required`: of those with an owner, how many their owner's list proves
     * (`proven`), does not hold (`unproven`: their owner's device has not listed them, §20.13), could not be told
     * (`unknown`), and how many are of owners with no list (`noList`: taken as before). Nothing is changed.
     */
    checkProofs(): Promise<{
        proven: number;
        unproven: number;
        unknown: number;
        noList: number;
    }>;
    /** This server as someone who reads lists: its own copy first, then the other servers'. */
    private asReader;
    private readonly required;
    private reads;
    private readonly writers;
    /** §20.8: why a record may not be taken for want of its writer's proof; null when it may. */
    private unproven;
    /** The list kept in a room (§20.2), to read from; null when no server gave its root. */
    private listOf;
    /** §20.5: the pages of every list whose root is here, their leases started again. Resolves with how many lists. */
    renewLists(): Promise<number>;
    /** An ask signed, for this server and recently, by its owner or by someone holding the owner's pass. */
    private askedByOwner;
    private onMessage;
    /** Set by close(): a copy under way stops at its next blob. */
    private stopped;
    private rebalancing;
    private rebalanceAgain;
    rebalance(): Promise<void>;
    private placing;
    private placeAgain;
    /**
     * §19.1: each room's records owed to the servers now closest to it that weren't before (a server that joins
     * gets the rooms it is now closest for, and when one leaves, the next closest gets its rooms), and whatever
     * is owed to a linked server handed to it.
     */
    private placeRecords;
    /** The other servers closest to a room now; one that wasn't before is owed all of it, one that no longer is, nothing. */
    private place;
    /** A record just taken: owed to that server, and sent to it at once (§19.4: not behind what else it is owed). */
    private oweRecord;
    /** These records are with that server now. One written again meanwhile (a later `at`) is still owed. */
    private settle;
    /** Hands a linked server what it is owed, a part at a time, until it has it all or stops answering (§19.4). */
    private handOver;
    /** Whether another server has a record this one asked it about, by req: its `at` there, 0 for none (§19.3). */
    private asked;
    /** One message whose answer comes back under its req, or null when none does in time. */
    private answered;
    /** Records handed to a linked server: 'kept' once it says so or has them, 'full', or 'unknown' when it doesn't answer. */
    private syncPart;
    /** Which of these blobs this server has. */
    private holds;
    /** Asks about blobs waiting for the other server's answer ('bhas'), by req. */
    private held;
    /** Asks in a row that a server did not answer, by server. */
    private readonly unheard;
    /**
     * The blobs that every one of their servers linked now has, for these servers and links (§17.3): a look with
     * nothing to do costs next to nothing, however many blobs there are.
     */
    private readonly settled;
    private settledFor;
    /** Each blob to the closest servers that don't have it: asked first (§17.2), then one at a time (§17). */
    private copyBlobs;
    /** Copies waiting for the receiving server's answer ('back'), by req. */
    private copies;
    /** One blob to another server, true once it says it kept it (BLOB_PUT_MS at most). */
    private copyBlob;
    /** One message to a linked peer, waiting (up to 15 s) while its send buffer is full; false if it didn't go. */
    private sendInTurn;
}

/**
 * A path for signaling frames that does not go through the relay: the
 * mesh itself. `canRoute` says whether a frame for that peer has somewhere
 * to go; `send` hands the complete PSP envelope to the mesh and reports
 * whether it was taken. Any frame the mesh declines falls back to the relay.
 */
interface MeshSignaling {
    canRoute(peerId: string): boolean;
    send(envelope: Record<string, unknown>): boolean;
}

type SigningIdentity = {
    peerId: string;
    publicKey: string;
    privateKey: string;
};

type GossipProtocolOptions = {
    /** Maximum number of re-propagation hops for a message. */
    maxHops?: number;
    /** Maximum hops for a direct/routed message before it is dropped. Default 256. */
    maxDirectHops?: number;
    /** Relative weight of coordinate-space distance in CECR hybrid routing (0..1). */
    cecrCoordinateWeight?: number;
    /** Maximum age of extrema snapshot before coordinate weight is reduced. */
    cecrExtremaMaxAgeMs?: number;
    /** @deprecated CECR v1 uses readiness gating instead of a claimed drift threshold. */
    cecrMaxAcceptedDrift?: number;
    /** Require canonical global-set/extrema agreement across connected peers before coordinate routing. */
    cecrRequireConsensus?: boolean;
    /** Consecutive state rounds required before coordinate routing. Default 3. */
    cecrConvergenceRounds?: number;
    /** Default deadline for opt-in tracked gossip delivery. Default 30 seconds. */
    deliveryTimeoutMs?: number;
    /** @deprecated Initial targeted repair is immediate; retained for API compatibility. */
    deliveryRepairDelayMs?: number;
    /** Minimum delay between repeated repair attempts for the same target. Default 5 seconds. */
    deliveryRepairIntervalMs?: number;
    /** Maximum recent broadcast IDs advertised per epidemic anti-entropy summary. Default 256. */
    antiEntropySummarySize?: number;
    /** Maximum missing broadcasts requested or served per anti-entropy exchange. Default 64. */
    antiEntropyRequestSize?: number;
    /**
     * Learn routes from broadcasts (CECR v1.2, Section 8.5): a broadcast that
     * arrives proves the link it came over leads back to its sender, and a
     * small route ack sent back up the broadcast's path proves the forward
     * links. Direct messages try a fresh learned route before the greedy
     * order. Default true.
     */
    learnRoutes?: boolean;
    /** How long a learned route stays usable. Default 30 seconds. */
    learnedRouteMaxAgeMs?: number;
};
type CecrConfigSnapshot = {
    protocol: 'cecr/1';
    configId: string;
    idWidthBits: 256;
    hashProfile: 'fnv1a64-compat';
    signatureProfile: 'unsigned-partial';
    coordinateWeightNumerator: number;
    coordinateWeightDenominator: number;
    extremaMaxAgeMs: number;
    requireConsensus: boolean;
    maxDirectHops: number;
    membershipLeaseMs: number;
    membershipGossipIntervalMs: number;
    membershipTombstoneRetentionMs: number;
    membershipClockSkewMs: number;
    convergenceRounds: number;
    xorBucketRedundancy: 1;
};
type CecrOverlaySnapshot = {
    xorBucketCoverage: boolean;
    coordinateAdjacency: boolean;
    missingXorBuckets: number[];
    missingCoordinatePeerIds: string[];
    degraded: boolean;
};
type CecrStateSnapshot = {
    protocol: 'cecr/1';
    conformance: 'partial';
    configId: string;
    peerId: string | null;
    livePeerIds: string[];
    viewId: string;
    viewStableForMs: number;
    requiredStableForMs: number;
    size: number;
    /** Largest fresh CECR/aggregate observation of total live network size. */
    networkSizeEstimate: number;
    minHex: string | null;
    maxHex: string | null;
    coordinateReady: boolean;
    connectedDegree: number;
    fanout: number;
    membershipRecords: Array<{
        peerId: string;
        incarnation: number;
        sequence: number;
        state: 'alive' | 'left';
        issuedAt: number;
        validUntil: number | null;
    }>;
    membershipEquivocations: string[];
    overlay: CecrOverlaySnapshot;
    limitations: string[];
};
type GossipBroadcastOptions = {
    /** Track delivery to the canonical known-peer snapshot captured at send time. */
    trackDelivery?: boolean;
    /**
     * Confirm reach with a reverse convergecast. Each peer reports one aggregate
     * subtree count to its first-arrival parent; no peer list or per-peer bitset
     * is attached to the message or collected by the sender.
     */
    aggregateDelivery?: boolean;
    /** Override the deadline for this message's initial dissemination and delivery inference. */
    deliveryTimeoutMs?: number;
};
type GossipDeliveryStatus = {
    messageId: string;
    sender: string;
    membershipHash: string;
    audiencePeerIds: string[];
    deliveredPeerIds: string[];
    pendingPeerIds: string[];
    audienceCount: number;
    deliveredCount: number;
    complete: boolean;
    timedOut: boolean;
    createdAt: number;
    updatedAt: number;
    deadlineAt: number;
};
type GossipAggregateDeliveryStatus = {
    messageId: string;
    sender: string;
    /** Confirmed remote holders, excluding the sender. */
    confirmedPeerCount: number;
    /** Larger of current CECR membership and confirmed holders. */
    inferredAudienceCount: number;
    /** Deepest first-arrival hop represented by the aggregate. */
    maxConfirmedHops: number;
    /** True when the current dissemination tree has returned every branch. */
    settled: boolean;
    createdAt: number;
    updatedAt: number;
    deadlineAt: number;
};
type GossipDeliveryEnvelope = {
    setHash: string;
    size: number;
    bits: string;
    deadlineAt: number;
};
type GossipAggregateEnvelope = {
    protocol: 'gossip-echo/1';
    deadlineAt: number;
};
type GossipSpreadEnvelope = {
    protocol: 'gossip-spread/1';
    /** Initial CECR membership view. Payload repair is invalid after this view changes. */
    setHash: string;
    size: number;
    /** Hard cutoff after which this payload must never be replayed. */
    deadlineAt: number;
};
type GossipMessage = {
    id: string;
    timestamp: number;
    hops: number;
    maxHops: number;
    sender: string | null;
    data: unknown;
    metadata: Record<string, unknown>;
    type: 'gossip';
    /** Bounded first-arrival route trace for diagnostics. */
    path?: string[];
    /** When each peer on the path sent it on (ms since epoch, its own clock), bounded like path. */
    sentAt?: number[];
    /**
     * How long the message has been on its way, in ms, from local measurements
     * only: at each hop the time it waited in that peer plus half the round
     * trip of the link it then crossed. Unlike receivedAt - timestamp it does
     * not depend on the sender's and receiver's clocks agreeing.
     */
    transitMs?: number;
    spread?: GossipSpreadEnvelope;
    delivery?: GossipDeliveryEnvelope;
    aggregate?: GossipAggregateEnvelope;
    /** The sender's public key (its peer ID is a hash of it) and its signature over what does not change on the way. */
    senderKey?: string;
    sig?: string;
};
type DirectMessage = {
    id: string;
    type: 'direct';
    from: string;
    to: string;
    data: unknown;
    hops: number;
    maxHops: number;
    timestamp: number;
    /** Bounded routed path, including source and current destination. */
    path?: string[];
    originConfigId?: string;
    originViewId?: string;
    /** The sender's public key (its peer ID is a hash of it) and its signature over what does not change on the way. */
    fromKey?: string;
    sig?: string;
};
type GossipStats = {
    totalMessagesTracked: number;
    recentMessages: Array<{
        id: string;
        timestamp: number;
        sender: string | null;
        hops: number;
        age: number;
    }>;
    connectedPeers: number;
    discoveredPeers: number;
};
interface MeshLike {
    on(event: 'peer:data', handler: (data: {
        peerId: string;
        data: any;
    }) => void): void;
    on(event: 'peer:connected' | 'peer:disconnected', handler: (peerId: string) => void): void;
    getClientId(): string | null;
    /** This peer's identity (its peer ID is a hash of its key): it signs what this peer originates. */
    getPeerIdentity?(): SigningIdentity | null;
    /** 'transition' (default): unsigned messages from peers that have never signed are still taken. */
    getIdentityMode?(): 'transition' | 'required';
    getConnectedPeers(): string[];
    /** Smoothed round trip of the link to a neighbour, ms; null when not measured yet. */
    getLinkRttMs?(peerId: string): number | null;
    getDiscoveredPeers(): string[];
    getGlobalPeers(): string[];
    getCecrMembershipConfig?(): {
        leaseMs: number;
        gossipIntervalMs: number;
        tombstoneRetentionMs: number;
        clockSkewMs: number;
    };
    getCecrMembershipRecords?(): Array<{
        peerId: string;
        incarnation: number;
        sequence: number;
        state: 'alive' | 'left';
        issuedAt: number;
        validUntil: number | null;
    }>;
    getCecrMembershipEquivocations?(): string[];
    send(peerId: string, data: string | ArrayBuffer | ArrayBufferView): void;
}
type GossipEvents = {
    messageReceived: (data: {
        message: GossipMessage;
        local: boolean;
        fromPeer?: string;
        receivedAt: number;
    }) => void;
    peerConnected: (data: {
        peerId: string;
    }) => void;
    peerDisconnected: (data: {
        peerId: string;
    }) => void;
    directMessageReceived: (data: {
        message: DirectMessage;
    }) => void;
    deliveryProgress: (status: GossipDeliveryStatus) => void;
    deliveryComplete: (status: GossipDeliveryStatus) => void;
    deliveryTimeout: (status: GossipDeliveryStatus) => void;
    aggregateProgress: (status: GossipAggregateDeliveryStatus) => void;
    aggregateSettled: (status: GossipAggregateDeliveryStatus) => void;
    cecrStateChanged: (state: CecrStateSnapshot) => void;
};
/**
 * GossipProtocol
 *
 * A small, application-level gossip/epidemic message propagation helper.
 *
 * - De-duplicates messages by `id`
 * - Re-broadcasts unseen messages to connected peers until `maxHops`
 * - Repairs missed broadcasts only during their bounded initial CECR spread
 */
declare class GossipProtocol {
    private mesh;
    private messageLog;
    private readonly maxTrackedMessages;
    private readonly maxTrackedDirectIds;
    private readonly maxRetainedBytes;
    private readonly maxRetainedMessageBytes;
    private retainedBytes;
    private readonly trackingRetentionMs;
    private antiEntropySummarySize;
    private antiEntropyRequestSize;
    private maxHops;
    private maxDirectHops;
    private cecrCoordinateWeight;
    private cecrExtremaMaxAgeMs;
    private cecrRequireConsensus;
    private cecrConvergenceRounds;
    private cecrViewChangedAtMs;
    private deliveryTimeoutMs;
    private deliveryRepairIntervalMs;
    private cecrCurrentExtrema;
    private cecrRemoteStates;
    private cecrSyncTimer;
    private trackingCleanupTimer;
    private seenDirectIds;
    private learnRoutes;
    private learnedRouteMaxAgeMs;
    private learnedRoutes;
    private routeAckParents;
    private pendingRouteAcks;
    private deliveryStates;
    private aggregateStates;
    private retainedMessages;
    private dirtyDeliveryReceiptIds;
    private gossipFanoutCursor;
    private cecrFanoutCursor;
    private antiEntropyFanoutCursor;
    private initialSpreadRepairQueued;
    private destroyed;
    private callbacks;
    private peers;
    constructor(mesh: MeshLike, options?: GossipProtocolOptions);
    private setupMeshListeners;
    private startCecrSyncLoop;
    private startTrackingCleanupLoop;
    /**
     * Broadcast an application payload using gossip-style re-propagation.
     */
    private ownIdentity;
    private static gossipText;
    private static directText;
    /** Messages refused because the peer they name did not sign them. */
    private forgedMessages;
    getForgedMessageCount(): number;
    /** Peers that have signed: from then on nothing unsigned is taken "from" them. */
    private readonly signers;
    /**
     * Whether this peer should take a message said to be from `sender`, signed as given. In transition an
     * unsigned one (an older peer's) is taken unless its sender has signed before; a bad signature never is.
     */
    private signatureHolds;
    broadcast(data: unknown, metadata?: Record<string, unknown>, options?: GossipBroadcastOptions): string;
    /**
     * Broadcast with delivery tracking enabled for the known-peer snapshot.
     */
    broadcastReliable(data: unknown, metadata?: Record<string, unknown>, options?: Omit<GossipBroadcastOptions, 'trackDelivery'>): string;
    /**
     * Return the sender-visible delivery state for a tracked gossip message.
     */
    getDeliveryStatus(messageId: string): GossipDeliveryStatus | null;
    /**
     * Propagate to the CECR v1 fan-out budget. Selection rotates over the
     * sorted neighbor set so every eligible connection is chosen fairly.
     */
    propagate(message: GossipMessage, exceptPeerId?: string): string[];
    /**
     * Handle an incoming message from the mesh.
     */
    handleIncomingMessage(message: GossipMessage, fromPeerId: string): void;
    private retainGossipMessage;
    private dropRetained;
    /** Bytes of message copies currently held for repair. */
    getRetainedBytes(): number;
    private extendRoutePath;
    private compactRoutePeerId;
    private static readonly INITIAL_SPREAD_REPAIR_MIN_INTERVAL_MS;
    private static readonly MAX_REPLAYS_PER_PEER;
    private static readonly ANTI_ENTROPY_RESEND_MS;
    private readonly lastSummaryByPeer;
    private initialSpreadRepairAtMs;
    private scheduleInitialSpreadRepair;
    private validSpreadEnvelope;
    private initialSpreadDeadlineAt;
    private canContinueInitialSpread;
    private initialSpreadComplete;
    private recentRetainedMessageIds;
    private publishGossipAntiEntropy;
    private handleGossipAntiEntropy;
    private registerAggregateDelivery;
    private refreshAggregateState;
    private aggregateStatusForState;
    /** Return the sender's constant-size reverse aggregate for a broadcast. */
    getAggregateDeliveryStatus(messageId: string): GossipAggregateDeliveryStatus | null;
    private emitAggregateStatus;
    private sendAggregateResponse;
    private publishAggregateState;
    private handleIncomingAggregate;
    private maintainAggregateDeliveries;
    private createDeliveryBits;
    private setDeliveryBit;
    private hasDeliveryBit;
    private deliveryBitsToHex;
    private deliveryBitsFromHex;
    private mergeDeliveryBits;
    private deliveryEnvelopeForState;
    private deliveryReceiptForState;
    private validateDeliveryEnvelope;
    private reconstructDeliveryPeers;
    private registerTrackedDelivery;
    private mergeDeliveryReceipt;
    private deliveryStatusForState;
    private emitDeliveryStatus;
    private selectRepairOwner;
    private maintainTrackedDeliveries;
    private reliableRepairMessage;
    private peerIdToNumeric;
    private canonicalPeerSet;
    private canonicalSetHash;
    private cecrConfigId;
    private cecrFanout;
    private selectFanoutPeers;
    private updateCecrExtremaSnapshot;
    private effectiveCecrCoordinateWeight;
    private hasCecrConsensus;
    private cecrNetworkSizeEstimate;
    private publishCecrState;
    private publishCecrDeliveryState;
    private handleIncomingCecrState;
    private handleIncomingCecrDeliveryState;
    private bucketRank;
    private hybridScore;
    private orderedRouteCandidates;
    private getCecrOverlaySnapshot;
    /**
     * Send a direct message to a specific peer, routed through the mesh via XOR distance.
     * Delivers even if there is no direct connection to the target.
     */
    /**
     * Whether a direct frame for this peer has somewhere to go right now: the
     * peer is a connected neighbour, or it is in the live membership and at
     * least one neighbour makes XOR progress toward it. Signaling asks this
     * before choosing the mesh over a relay for a negotiation frame.
     */
    canRouteDirect(targetPeerId: string): boolean;
    /**
     * `connectedOnly` addresses a peer this node is connected to right now, whatever the converged
     * membership view says. The key exchange that runs the moment two peers connect needs it: the
     * view takes a few membership rounds to include a new neighbour, and refusing the frame
     * meant encrypted direct messages waited for the next ten-second announce.
     */
    sendDirect(targetPeerId: string, data: unknown, options?: {
        connectedOnly?: boolean;
    }): string | null;
    private routeDirect;
    private learnRoute;
    private learnCompactRoute;
    private learnedRouteFor;
    private forgetRoutesVia;
    /** Learned routes, for diagnostics: compact target id -> { via, hops, ageMs }. */
    getLearnedRoutes(): Array<{
        target: string;
        via: string;
        hops: number;
        ageMs: number;
    }>;
    private queueRouteAck;
    private flushRouteAck;
    private handleIncomingRouteAck;
    /**
     * CECR v1.3: how many paths a direct message for a non-neighbour takes.
     *   estimatedHops = ceil(log2(estimated network size)) - leading ID bits shared with the target
     *   paths         = 1 + ceil(log2(1 + estimatedHops)), at least 2, at most `available`
     * A target sharing a longer prefix sits in a smaller part of the ID space,
     * so it is fewer hops away and needs fewer paths.
     */
    directPathCount(targetPeerId: string, available: number): number;
    /** Neighbours ordered by raw XOR distance to the target (unknown IDs last). */
    private neighboursNearest;
    private handleIncomingDirect;
    getCecrConfig(): Readonly<CecrConfigSnapshot>;
    getCecrState(): CecrStateSnapshot;
    /** The peers linked to this one now (storage rooms opened later send them a digest, storage spec §16.2). */
    connectedPeers(): string[];
    getStats(): GossipStats;
    cleanup(maxAgeMs?: number): void;
    private pruneRouteLearning;
    private markDirectSeen;
    private pruneTracking;
    on<K extends keyof GossipEvents>(event: K, callback: GossipEvents[K]): void;
    off<K extends keyof GossipEvents>(event: K, callback: GossipEvents[K]): void;
    destroy(): void;
    private emit;
    private tryParseGossipMessage;
    private generateMessageId;
}

type RelayKind = 'cloud' | 'local';
interface RelayInfo {
    url: string;
    nodeId: string;
    kind: RelayKind;
    connections?: number;
    capacity?: number;
    /** True when the relay can only be reached through a tunnel home (no punch). */
    tunnelOnly?: boolean;
}
interface RelayMeasurement {
    /** Exponential moving average of connect-to-registered time, ms. */
    joinMs: number | null;
    attempts: number;
    failures: number;
    /** When this was last measured (ms since epoch). */
    at: number;
}
declare const RELAY_CANDIDATES = 5;
declare const RELAY_VIRTUAL_IDS = 4;
declare const RELAY_SWITCH_MARGIN = 0.3;
/** The key FreeRTC relays publish a room under. */
declare function roomRoutingKey(network: string, room: string): Promise<Uint8Array>;
declare function isHealthy(relay: RelayInfo, m: RelayMeasurement | null | undefined): boolean;
declare function relayScore(relay: RelayInfo, m: RelayMeasurement | null | undefined): number;
interface ChooseRelaysOptions {
    peerId: string;
    network: string;
    room: string;
    relays: readonly RelayInfo[];
    measurements?: (nodeId: string) => RelayMeasurement | null | undefined;
    /** The relay URL this peer used last, if any. */
    previousUrl?: string | null;
    candidates?: number;
    virtualIds?: number;
}
/** Relay URLs in the order to try them. */
declare function chooseRelays(options: ChooseRelaysOptions): Promise<string[]>;
interface SharedRelayScore {
    nodeId: string;
    joinMs: number | null;
    attempts: number;
    failures: number;
    at: number;
}
interface StorageLike {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
}
declare const RELAY_SCORE_STORAGE_KEY = "peerpigeon:relay-scores:v1";
/**
 * Relay measurements: this peer's own joins, and what other peers share.
 * Kept in localStorage when there is one, so a returning peer goes straight
 * to the relay that worked last time.
 */
declare class RelayScoreBook {
    private entries;
    private storage;
    private now;
    constructor(options?: {
        storage?: StorageLike | null;
        now?: () => number;
    });
    static defaultStorage(): StorageLike | null;
    private entry;
    /** Record one of this peer's own joins through a relay. */
    recordJoin(nodeId: string, result: {
        ok: boolean;
        joinMs?: number | null;
    }): void;
    /** Merge scores another peer shared. Only its own measurements, one set per source. */
    mergeShared(sourcePeerId: string, scores: readonly SharedRelayScore[]): void;
    /** The combined measurement for a relay, own counted OWN_WEIGHT times. */
    measurement(nodeId: string): RelayMeasurement | null;
    /** This peer's own measurements, to share with others. */
    ownScores(limit?: number): SharedRelayScore[];
    private load;
    private save;
}

interface WroteKeys {
    pub: string;
    priv: string;
    qpub: string;
    qpriv: string;
}
/** The signed root of a list, as a record's blob on the servers (§20.2). */
interface WroteRoot {
    pp: 'pp-wrote-v1';
    pub: string;
    qpub: string;
    seq: number;
    prev: number;
    near: string;
    root: unknown;
    qsig: string;
}
/** Whether a record is proven by its writer's list (§20.6). Only 'proven' proves anything. */
type Proof = 'proven' | 'unproven' | 'unknown';
/** One entry to put in a list: K, V and the change's time (§20.1). done: it was seen in a root from the servers. */
interface WroteItem {
    k: string;
    v: string;
    at: number;
    done?: () => void;
}
/** SHA-256 as unpadded base64url (43 characters). */
declare const wroteHash: (text: string) => Promise<string>;
declare const wroteRoomOf: (pub: string, qpub: string) => Promise<string>;
declare const wroteSlotOf: (room: string) => Promise<string>;
declare const wroteTag: () => Promise<string>;
/** The entry key of a slot a server can work out too: a `user` record's, or one of an owned room (§20.1, §20.8). */
declare const wroteSlotKey: (room: string, slot: string) => Promise<string>;
/** The root a server record holds, when everything about it does (§20.2); else null. */
declare function wroteRootOf(rec: Pick<ServerRecord, 'room' | 'slot' | 'tag' | 'at' | 'blob'> | null | undefined): Promise<WroteRoot | null>;
/** What a peer gives of a list (§20.10). */
interface WroteGiven {
    roots?: unknown[];
    blobs?: Record<string, Uint8Array>;
}
/** The mesh as a reader of one change uses it: who to ask, nearest to the change first, and how. */
interface WroteMesh {
    peers: string[];
    ask(peer: string, list: string, q: {
        have?: Record<string, number>;
        addrs?: string[];
    }): Promise<WroteGiven | null>;
}
/** The part of a link to the servers a list uses. */
type WroteLink = Pick<StorageServerLink, 'getEach' | 'putEach' | 'getBlob' | 'putBlob' | 'renewBlobs' | 'on' | 'keep' | 'cache'>;
/** One person's list, read by anyone who has their two public keys, and written with their private ones. */
declare class WroteList {
    private readonly link;
    readonly pub: string;
    readonly qpub: string;
    /** The newest root seen (never gone back from: §20.6), and its record's place. */
    private current;
    private readonly pages;
    private place;
    private keys;
    private readAt;
    private reading;
    private readNext;
    /** Entries not yet seen in a root from the servers, by K. */
    private readonly waiting;
    private writing;
    private writeAgain;
    private renewedAt;
    private refused;
    /** The root a write under way started from. */
    private base;
    /** Bytes of roots sent (for measuring). */
    sent: number;
    constructor(link: WroteLink, pub: string, qpub: string);
    private where;
    /** Roots of this writer's devices that were away from the servers, by `near`, the newest last. */
    private readonly nears;
    private readonly meshes;
    private meshReads;
    private meshDone;
    /** Pages from the link (this page's own, its neighbours', the servers'), or from the peer asked now. */
    private blobs;
    private reader;
    /** A root a peer gave: kept when it holds and is newer than the one had. */
    private takeGiven;
    /** Whether any root had so far proves it. */
    private had;
    /** Asks the mesh, the peer nearest the change first, until one's list proves it. */
    private fromMesh;
    /** What this node has of the list that is newer than `have`, for a peer that asks. */
    give(have?: Record<string, unknown>): Promise<Omit<ServerRecord, 'wh'>[]>;
    /** Whether this node has anything of it to give. */
    get held(): boolean;
    /** A page of this device's own list, as sealed. */
    page(address: string): Uint8Array | undefined;
    private record;
    /** This device's own list of what the servers have not been seen to have: its pages, kept while it is used. */
    private readonly ownPages;
    private readonly nearId;
    private nearPages;
    private nearRoot;
    private readonly nearHas;
    private makingNear;
    private nearMade;
    private makeNear;
    /** Entries in the list as last read. */
    get seq(): number;
    get root(): WroteRoot | null;
    size(): Promise<number>;
    private take;
    /** The newest root the servers have, asked now; asks made meanwhile share the next one. */
    refresh(): Promise<'ok' | 'none' | 'unreached'>;
    private readRoot;
    private entry;
    /**
     * Whether the list holds this entry (§20.6). v null: only that the slot was written at that time (§20.8).
     * mesh: peers to ask too; `first` when the change came from them, else after the servers.
     */
    holds(k: string, v: string | null, at: number, mesh?: {
        via: WroteMesh;
        first: boolean;
    }): Promise<Proof>;
    private fromServers;
    /** Whether its root has been read (from the servers, or kept from them). */
    get read(): boolean;
    /** Writes with these keys from now on (this person's own list). */
    own(keys: WroteKeys): this;
    /** Whether everything given to add is in the list on the servers as last written. */
    settled(): Promise<boolean>;
    /** Puts entries in the list; resolves true once a server has the root that holds them. */
    add(items: WroteItem[]): Promise<boolean>;
    /** Writes what waits, now; changes made during a write go together in the next one. */
    flush(): Promise<boolean>;
    private write;
    private putRoot;
    /** §20.5: the pages' leases start again, once a day at most. */
    private renew;
    renewPages(): Promise<{
        renewed: number;
        whole: boolean;
    }>;
}
/** The lists read and written over one link to the servers: one of each person, whatever rooms use it. */
declare class WroteBook {
    private readonly link;
    private static readonly books;
    static of(link: WroteLink): WroteBook;
    private readonly lists;
    private readonly mine;
    private constructor();
    /** The lists by their room (§20.2), for a peer that asks. */
    private readonly byRoom;
    private made;
    list(room: string): WroteList | null;
    /** A page a peer asks for by address, sealed. */
    page(address: string): Promise<Uint8Array | null>;
    /** Someone's list, to read. */
    reader(pub: string, qpub: string): WroteList;
    /** One's own list, to write. */
    writer(keys: WroteKeys): WroteList;
}

type StorageSpace = 'public' | 'user' | 'frozen' | 'private' | 'epublic';
type StorageVersion = string | number;
type StorageChangeOrigin = 'local' | 'remote';
interface StorageRecord<T = unknown> {
    space: StorageSpace;
    key: string;
    value: T;
    ownerId: string | null;
    /** Mesh peer ID that most recently changed this record. */
    modifiedBy: string | null;
    /**
     * The key that signed this record (checked before it was taken), with signed storage.
     * For a frozen record it is who wrote it: an account's key, when it was written after signAs.
     */
    signer?: string | null;
    createdAt: number;
    updatedAt: number;
    version: StorageVersion;
    /** With put's waitForServers or requireServers: how many storage servers took this write (§14.1). */
    servers?: number;
}
interface StoragePutOptions {
    /**
     * Override owner for first write in user-space records.
     */
    ownerId?: string;
    /**
     * Store the record and serve it on request, but announce nothing: no
     * mutation is gossiped to the room. For content-addressed records that
     * nobody subscribes to in advance — a watcher re-seeding every chunk of
     * every snapshot at start gossiped each one to every peer in the room,
     * hundreds of megabytes that no peer had asked for.
     */
    silent?: boolean;
    /**
     * Wait for the room's storage servers to take it (resolves once they have, or found none): for a page
     * that closes the room right after writing, which would otherwise drop the write on its way to them.
     * The record put resolves with carries `servers`, how many took it (spec/storage.md §14).
     */
    waitForServers?: boolean;
    /**
     * As waitForServers, and rejects (code `no-servers`) when no storage server took it: the write is then
     * in this node alone (spec/storage.md §14.2). For what must not exist only here, an account say.
     */
    requireServers?: boolean;
}
interface StorageSyncOptions {
    /**
     * Shared room scope used to derive sync encryption keys.
     */
    sessionId?: string;
    /**
     * Optional secret mixed into key derivation for stronger room privacy.
     */
    syncSecret?: string;
}
interface StorageRetrieveOptions {
    timeoutMs?: number;
}
interface StorageSyncFilterContext {
    kind: 'mutation' | 'retrieve-request' | 'retrieve-response';
    actorId: string;
}
interface StorageOptions extends StorageSyncOptions {
    /**
     * Local user identity used by ACL checks.
     */
    userId: string;
    /** Local mesh peer ID recorded as modification provenance. */
    peerId?: string;
    /**
     * Optional mesh gossip helper.
     */
    gossip?: GossipLike;
    /**
     * Optional IndexedDB name (default: peerpigeon-storage-v1).
     */
    dbName?: string;
    /**
     * Optional local gate for remote sync payloads.
     * Returning false drops remote storage updates for the given key.
     */
    syncFilter?: (space: StorageSpace, key: string, context: StorageSyncFilterContext) => boolean;
    /**
     * Key prefixes this node replicates in full (public and user spaces): it
     * keeps every change to a key under them without subscribing to the key,
     * and a neighbour that links up sends it every such record it holds (not
     * only the keys this node already knew of), so a newcomer has the whole
     * namespace at once.
     */
    replicate?: string[];
    /**
     * With storage servers: once the room's servers hold a record, drop the
     * local copy unless this node uses it (subscribed, replicated, private),
     * and read it from the servers when asked. Default: true.
     */
    moveToServers?: boolean;
    /**
     * With storage servers: how long a read of a record not kept here waits for
     * the room's servers to be linked, right after joining (ms). Default 8000.
     * Once they are linked, or the wait has run out once, reads do not wait.
     */
    serverWaitMs?: number;
    /**
     * A room of one key's own (a person's records): on the storage servers it takes only records
     * that key signs, so nobody else can put anything in it. Writes here must be signed by it
     * (signingKeys, or signAs). Give the room a sessionId of its own too.
     */
    owner?: string;
    /**
     * With storage servers: the keys (an app owner's PigeonIdP `pub`, say) whose clears this node honours.
     * When one of them clears records off a server (console.peerpigeon.io → Apps → Stored data), the server
     * tells the room, and this node drops its own copies that are as old or older and keeps a tombstone, so
     * no peer that still has them brings them back. Clears signed by any other key are ignored.
     */
    clearers?: string[];
    /**
     * Signs every change this node makes, and accepts only signed changes from
     * others: a record's signer is who made it, and a user record's owner is
     * its signer's key (its ownerId). PeerPigeonNode passes its key pair.
     * With qpub and qpriv too (a whole UnSea pair), what they write also goes in
     * their list, signed with a post-quantum signature (spec §20).
     */
    signingKeys?: {
        pub: string;
        priv: string;
        qpub?: string;
        qpriv?: string;
    } | null;
    /**
     * 'required': a change its writer's list does not prove is refused, like one with a bad signature (§20.7).
     * Only where every writer's app makes a list. 'transition' (the default): nothing is refused for want of one.
     */
    proofs?: 'transition' | 'required';
    /** How long after the room's servers link its older records go in their writer's list (§20.13): 15 s; below 0, never by itself. */
    coverAfterMs?: number;
    /** A writer's post-quantum public key, from somewhere trusted (their account, say); null when not known. */
    qpubOf?: (pub: string) => string | null | undefined | Promise<string | null | undefined>;
    /**
     * With storage servers: the room's records are also kept in a pages store (src/pages.ts, pages-storage.md), and a
     * reader lists the pages store and only what the servers took after it, not every record. Any peer in the room
     * folds the records written since into the pages store now and then (`records` of them, or `everyMs` after the
     * last fold, whichever first; by default 200 and 5 minutes). Nobody's records are removed from the
     * servers by a fold. false: this peer never folds (it still reads the pages store).
     */
    fold?: false | {
        records?: number;
        everyMs?: number;
    };
    /**
     * With storage servers: index the room's pages store for search (search()) when this peer starts it. The
     * first pages store of a room decides; a room without an indexed pages store is searched by reading it all, as list().
     */
    search?: boolean;
}
/** A record found by search(): how well it matched (BM25; higher is better). */
type StorageSearchHit<T = unknown> = StorageRecord<T> & {
    score: number;
};
type StorageEvents = {
    change: (event: {
        origin: StorageChangeOrigin;
        op: 'upsert' | 'delete';
        record: StorageRecord | null;
        space: StorageSpace;
        key: string;
        actorId: string;
    }) => void;
};
type StorageUnsubscribe = () => void;
type GossipMessageListener = (data: {
    message: {
        data: unknown;
        sender?: string;
    };
    local: boolean;
    fromPeer?: string;
}) => void;
type GossipDirectListener = (data: {
    message: {
        data: unknown;
        from?: string;
    };
}) => void;
type GossipPeerListener = (data: {
    peerId: string;
}) => void;
interface GossipLike {
    broadcast(data: unknown, metadata?: Record<string, unknown>): string;
    sendDirect?(targetPeerId: string, data: unknown): string | null;
    on(event: 'messageReceived', callback: GossipMessageListener): void;
    on(event: 'directMessageReceived', callback: GossipDirectListener): void;
    on(event: 'peerConnected', callback: GossipPeerListener): void;
    off(event: 'messageReceived', callback: GossipMessageListener): void;
    off(event: 'directMessageReceived', callback: GossipDirectListener): void;
    off(event: 'peerConnected', callback: GossipPeerListener): void;
    /** The peers linked now: a store opened after they linked sends them its digest too (§16.2). */
    connectedPeers?(): string[];
}
declare class PeerPigeonStorage {
    private readonly userId;
    private peerId;
    private readonly gossip;
    private readonly sessionId;
    private readonly syncSecret;
    private readonly dbName;
    private readonly syncFilter;
    private readonly replicate;
    private readonly storeName;
    private driver;
    private readonly listeners;
    private readonly subscribedKeys;
    private readonly subscribedEntries;
    private readonly onDirectMessageBound;
    private readonly onPeerConnectedBound;
    private readonly retrieveAnsweredAt;
    private readonly retrieveAnswerTimes;
    private readonly pendingRetrieveRequests;
    private closed;
    private readonly moveToServers;
    private signingKeys;
    private readonly required;
    private readonly qpubOption;
    private readonly coverAfterMs;
    private readonly ownSigningKeys;
    private servers;
    private serverIds;
    private serversReady;
    private readonly serverWaitMs;
    private readonly owner;
    private readonly clearers;
    private serversWait;
    private serversWaitDone;
    private migrating;
    /** The room's pages store (pages-storage.md): its records as last folded, and when each server had taken them. */
    private pages;
    private pagesSeen;
    private pagesReadAt;
    private pagesReading;
    /** What the next root written says each server's time was (set by a fold just before it writes). */
    private foldSeen;
    /** Pages store entries already checked: whether each may be read. */
    private readonly checkedEntries;
    /** How much older than the pages store a record must be to count as left out of it (clocks differ). */
    private readonly searchOption;
    private healMarginMs;
    private healEveryMs;
    private lastRenew;
    private lastHeal;
    private healSeeded;
    private folding;
    private foldTimer;
    private lastFold;
    private readonly foldOption;
    private readonly onGossipMessageBound;
    private readonly instanceId;
    private crossTabChannel;
    private readonly crossTabSeenNoticeIds;
    private readonly crossTabStorageEventBound;
    private readonly crossTabChannelMessageBound;
    constructor(options: StorageOptions);
    init(): Promise<void>;
    on(event: 'change', listener: StorageEvents['change']): void;
    subscribe(listener: StorageEvents['change']): StorageUnsubscribe;
    /** Subscribe to remote updates for one exact storage-space/key pair. */
    subscribeKey(space: StorageSpace, key: string): StorageUnsubscribe;
    /** Stop accepting remote updates for one exact storage-space/key pair. */
    unsubscribeKey(space: StorageSpace, key: string): void;
    /** Return whether this instance accepts remote updates for a key. */
    isSubscribed(space: StorageSpace, key: string): boolean;
    /** Update the mesh peer ID recorded on subsequent local mutations. */
    setPeerId(peerId: string): void;
    off(event: 'change', listener: StorageEvents['change']): void;
    put<T = unknown>(space: StorageSpace, key: string, value: T, options?: StoragePutOptions): Promise<StorageRecord<T>>;
    putSystem<T = unknown>(space: StorageSpace, key: string, value: T, options?: StoragePutOptions): Promise<StorageRecord<T>>;
    get<T = unknown>(space: StorageSpace, key: string): Promise<StorageRecord<T> | null>;
    /**
     * The record as the room's storage servers have it now (taken here when it is newer than the copy kept
     * here), else the copy kept here. get() reads the servers only when nothing is kept here, so a page that
     * read a record before goes on seeing that copy until a change reaches it; fetch() asks first.
     */
    fetch<T = unknown>(space: StorageSpace, key: string): Promise<StorageRecord<T> | null>;
    retrieve<T = unknown>(space: StorageSpace, key: string, options?: StorageRetrieveOptions): Promise<StorageRecord<T> | null>;
    /** How long to wait for a Get's answer: twice the slowest recent answer, within bounds. */
    private expectedAnswerMs;
    private noteAnswerTime;
    delete(space: StorageSpace, key: string): Promise<boolean>;
    deleteSystem(space: StorageSpace, key: string): Promise<boolean>;
    list(space: StorageSpace): Promise<StorageRecord[]>;
    /**
     * A space's records a page at a time, in key order: those after `after` (a key), at most `limit`.
     * With the room's pages store (pages-storage.md) only the pages-store pages that page needs are read, plus what the servers
     * took after the pages store; without one, the whole space is read, as list() does. next: the key to ask
     * after for the following page, or null at the end.
     */
    listPage(space: StorageSpace, options?: {
        after?: string;
        limit?: number;
    }): Promise<{
        records: StorageRecord[];
        next: string | null;
    }>;
    /**
     * Full text search over a space's values: words in any order, "a phrase", a word's start (lov*). Best
     * first. Uses the room's pages store's index where the room has one (search: true), and reads the rest:
     * what the servers took after the pages store, and, for a room without an indexed pages store, everything.
     */
    search<T = unknown>(space: StorageSpace, query: string, options?: {
        limit?: number;
    }): Promise<StorageSearchHit<T>[]>;
    /** The newest change to each of a space's keys that the servers took after the room's pages store. */
    private recentOf;
    /** A record as list() gives it. */
    private recordOf;
    close(): Promise<void>;
    /** Who this node acts as in a space: its signing key when it signs (a user record's owner), else its user id. */
    private actorFor;
    /** The id records this node owns carry: its signing key when it signs, else its user id. */
    ownerIdentity(): string;
    /** What a signature covers: everything a record says, but where it is kept. */
    private signedText;
    /** The key that signed a change, if its signature holds (and an upsert's time is its record's); else null. */
    private verifiedSigner;
    /** A change's entry in its writer's list (§20.1). */
    private entryOf;
    /** The lists read and written here: over the servers' link, or by the mesh alone. */
    private book;
    private readonly wroteAsks;
    private readonly silent;
    /** The peers a message came by: the neighbour that passed it on, then the peer it is from. */
    private cameBy;
    private isWroteAsk;
    private isWroteAnswer;
    private askWrote;
    private meshOf;
    private answerWrote;
    /** Peers on the mesh that have this list, a few at most. */
    private whoHas;
    /** This person's own list, when they have post-quantum keys. */
    private ownList;
    private unlistedPk;
    /**
     * Puts a change this node just signed in its person's list (§20.3). Resolves once this device has it kept, and
     * can give it to a peer that asks (§20.10); the list on the servers follows.
     */
    private listWritten;
    private asItem;
    /** The change kept for its list before it goes out in `required` (§20.7), beside it otherwise. */
    private listFirst;
    private listing;
    /** Once all this node signed so far is in its person's list on the servers (false: no server took that). */
    private listed;
    /** What was written while no server could be reached, or in a visit that ended first, goes in the list now. */
    private listUnlisted;
    /**
     * §20.13: what this person wrote in this room before they had a list, put in it as the servers hold it now: in
     * their own room all of it, in any other what this device keeps or noted that it wrote. Done once for each list on
     * a device; by itself, `coverAfterMs` after the room's servers link, so an app calls it only for a room it opens
     * briefly. Resolves with how many it listed, or null when it can't be done now (no keys, no server, `required`).
     */
    coverWritten(): Promise<number | null>;
    private covering;
    private coverTimer;
    private scheduleCover;
    private coverNow;
    /** The newest change the servers hold of each record of this person's own room; null when they could not all be read. */
    private ownedNow;
    /** Of a room with no owner: the change the servers hold now of each record this device keeps or noted as its own, where that is theirs still. */
    private writtenNow;
    /** The newest change the servers hold of one record, when its signature holds; else null. */
    private heldNow;
    /** Whether what this node signed here before it kept a list is put in it: its own records, as this device keeps them. */
    listOwn(): Promise<number>;
    /** A key's post-quantum half, from this node's own pair or from whoever the app trusts (qpubOf); null when not known. */
    private qpubFor;
    private prove;
    /** §20.7: in `required`, a change its writer's list does not prove counts as one with a bad signature. */
    private provenEnough;
    /**
     * Whether the record here (or on the room's servers) is proven by its writer's list, with a post-quantum
     * signature (§20.6). 'unknown' when there is no way to tell; only 'proven' proves anything.
     */
    proof(space: StorageSpace, key: string): Promise<Proof>;
    /**
     * Uses storage servers (a link from storage-servers.ts) for this room: its
     * records go to the room's closest servers, the ones already here are moved
     * to them once they are there, and changes others make arrive from them.
     */
    attachServers(link: StorageServerLink): Promise<void>;
    /**
     * The room's servers came up: what they keep under the prefixes this node
     * replicates, or of keys it watches, comes here (as changes, so a page
     * showing them updates). A peer whose servers linked only after its first
     * read (a new browser, slow to reach them) gets the room's records all the same.
     */
    private pullFromServers;
    /**
     * The owner erasing this owned room from its storage servers: every record of it they keep (and its
     * deletes) goes for good, not set aside, signed with the owner's key. Pages reading the room drop it.
     * How many records went; null when no server could be asked or none took it (an older server, say).
     */
    eraseFromServers(waitMs?: number): Promise<number | null>;
    /**
     * Sign this peer's changes as an account from now on: its keys (after the
     * person signs in), so what they write is theirs on every device they sign
     * in from. null goes back to the keys this storage started with (signing out).
     */
    signAs(keys: {
        pub: string;
        priv: string;
        qpub?: string;
        qpriv?: string;
    } | null): void;
    /** Who signs this peer's changes now (an account's key after signAs), or null when unsigned. */
    signer(): string | null;
    /**
     * Storage servers are on their way (the node is linking to them): until they
     * are linked, or serverWaitMs has passed, a read of a record not kept here
     * waits for them rather than finding nothing. A peer that comes back to a
     * room where no other peer is online reads what it left on the servers.
     */
    expectServers(): void;
    /** Whether the room's servers are linked, after waiting for them right after joining. */
    private serversLinked;
    /**
     * Whether the room's servers are linked, as the link has it now. Asked each time rather than
     * kept from the link's events, so a storage never goes on believing there are none.
     */
    private serversUp;
    /** Whether the room's servers are linked now, and how many. */
    serverCount(): number;
    /** The room's seed, and its room on the servers (§7.1). */
    private idsOf;
    private slotOf;
    /** Sends one change to the room's servers; resolves with how many took it. */
    private pushToServers;
    /**
     * Records cleared off a server by a key this node trusts to clear (clearers): its copies of them as old
     * or older go, each with a tombstone so a peer that still has one does not bring it back.
     */
    private applyServerClear;
    /** A record from a server: decrypted, checked like any change from the mesh, and kept here. */
    private applyServerRecord;
    private readFromServers;
    /** The records of a space the room's servers keep, decrypted (not kept here). */
    private listFromServers;
    /** Where the room's pages store's root is kept on the servers: a slot and space of its own, apart from records. */
    private pagesSlot;
    /** The pages store's root as a record on the servers, sealed for the room like records are. */
    private pagesRoom;
    /** The room's pages store as the servers have it now (read again at most every two seconds), or null. */
    private roomPages;
    /**
     * Once a day from here: the pages store's pages renewed on the servers (they drop pages nobody renews). A pages store
     * whose pages are gone starts again: read from the records until the next fold, which makes it anew.
     */
    private renewPages;
    /** Folds now and then while the room's servers are linked (a random wait first, so peers don't all at once). */
    private scheduleFold;
    /**
     * Folds the records the room's servers took since the pages store was last folded into it: the newest
     * change to each key, each kept as it is (with its signature), so the fold can't change anybody's.
     * Done when there are `records` of them, or `everyMs` after the last fold (force: now). Removes nothing
     * from the servers. Resolves with how many were folded, or null when there was nothing to do.
     */
    fold(force?: boolean): Promise<number | null>;
    /**
     * Whether a pages store entry may be read as a record: signed by whoever may write it (its owner for a user
     * record, the room's owner in an owned room), as a change from a peer must be. A signed room takes no
     * unsigned entry. Checked once for each signature.
     */
    private pagesEntryOk;
    /** Whether a change read in a listing passes what a change from a peer does (§3.5). */
    private entryOk;
    /**
     * A fold by someone else may have left out a record this node wrote, or put an older one in its place:
     * readers would then not see it (they ask the servers only for what came after the pages store). Once an hour
     * (and on the first fold here), every record of the room's servers that this node signed, and that the
     * pages store doesn't have as it is, is written again, so the servers take it as new and every reader lists it.
     */
    private writtenPk;
    /** pages.md §6.8: notes that this node wrote a record (not its value), for §6.4. */
    private noteWritten;
    private healOwn;
    /** Whether the pages store was folded after this time (a record written before it should be in it). */
    private pagesHasPassed;
    private foldNow;
    /**
     * The room's servers came up: everything kept here (but private) goes to
     * them, and, once they hold it, what this node does not use is dropped here.
     */
    private migrateToServers;
    /**
     * §16.1: a record this node signed, or any record of an owned room whose owner is this node's signing key
     * (an account it is signed in to). Kept here even when the servers hold it.
     */
    private isOwnRecord;
    /** Whether this node keeps a record here even when servers hold it: one it subscribes to or replicates. */
    private usesLocally;
    private applyLocalUpsert;
    private applyLocalDelete;
    private handleGossipMessage;
    /** from: the peers it came by on the mesh, the nearest first (none: from a server). */
    private applyRemoteMutation;
    private setupCrossTabSync;
    private teardownCrossTabSync;
    private crossTabChannelName;
    private crossTabStorageKey;
    private publishCrossTabNotice;
    private handleCrossTabChannelMessage;
    private handleCrossTabStorageEvent;
    private consumeCrossTabNotice;
    private applyCrossTabNotice;
    private trimSeenNoticeIds;
    private broadcastMutation;
    private syncEnvelope;
    private broadcastSyncPayload;
    private handleRetrieveRequest;
    private handleRetrieveResponse;
    /** The configured filter's verdict, or null when there is no filter. */
    private syncFilterAccepts;
    /**
     * Whether an arriving mutation, response or request concerns this node.
     *
     * A syncFilter names the namespace this node replicates, and it used to be
     * consulted only AFTER a check that the exact key was already subscribed —
     * so it could never bring anything in, only keep things out. A node that
     * had subscribed to nothing dropped every mutation for its own namespace:
     * it heard the room say a record had changed and threw the words away.
     *
     * That made a subscription the only way to learn anything, and a peer with
     * none was unreachable by the room. It sent an empty digest, so nothing was
     * pushed to it, and every mutation it heard was discarded — silence that
     * looked exactly like an empty room. A watcher publishing every ten seconds
     * was invisible to a peer sitting next to it.
     *
     * So a node that declares a namespace replicates it. A node that declares
     * none keeps the old rule and takes only what it subscribed to, which is
     * what stops a filterless node from accepting the whole room.
     */
    private shouldAcceptRemoteSync;
    private createDriver;
    private emitChange;
    private requireDriver;
    private normalizeKey;
    private makePk;
    /**
     * Whether a request or digest is this node's own. By mesh peer id when both
     * sides have one: two tabs (or devices) of the same person share an identity,
     * and each must still answer the other.
     */
    private fromSelf;
    private makeMutationId;
    private parseStorageVersion;
    private versionSourceToken;
    private normalizeStorageVersion;
    private compareStorageVersions;
    private nextStorageVersion;
    private resolveOwnerId;
    private assertCanWrite;
    private canWrite;
    private isPeerIdFormat;
    private assertCanDelete;
    private tombstonePk;
    private tombstoneOf;
    /** Keeps a delete (newer than any kept for the key) as the key's tombstone. */
    private keepTombstone;
    /** The delete a tombstone keeps, as it was sent (signed), to pass on. */
    private tombstoneMutation;
    /**
     * Whether an arriving record was deleted after it was written: its key has a tombstone newer than
     * it, by someone who may delete it (its owner, for a user record).
     */
    private deletedSince;
    private canDelete;
    private encodeValueForStore;
    private decodeValueForRead;
    private isSyncEnvelope;
    private isStorageMutation;
    private isStorageRetrieveRequest;
    private isStorageRetrieveResponse;
    private isStorageDigest;
    /**
     * Tell a neighbour that just linked up which mutable records this node
     * subscribes to and which version of each it holds. Frozen records are
     * content-addressed and fetched on demand, so they stay out of it.
     */
    private sendDigest;
    /**
     * Answer a neighbour's digest: push every record this node holds newer
     * than the version listed, and ask directly for every subscribed record
     * the neighbour holds newer than ours.
     */
    private handleDigest;
    /** Whether this node replicates a key in full (a `replicate` prefix). */
    private replicates;
    private isCrossTabNotice;
    private isCipherPayload;
    private encryptSyncPayload;
    private decryptSyncEnvelope;
    private encryptPrivateValue;
    private decryptPrivateValue;
    private deriveAesKey;
    private encryptJson;
    private decryptJson;
    private toBase64Url;
    private fromBase64Url;
}

type Importer = (name: string) => Promise<Record<string, unknown>>;
/** Where this runtime's WebRTC came from (for diagnose(), spec/mesh.md §10). */
declare function webRtcSource(): 'browser' | 'werift' | 'app' | 'none';
/** Make WebRTC (and WebSocket) available in Node; a no-op in a browser or when they are already there. */
declare function ensureNodeWebRtc(options?: {
    importModule?: Importer;
    force?: boolean;
}): Promise<void>;

type IceKind = 'host' | 'srflx' | 'prflx' | 'relay';
type PeerPigeonDiagnosis = {
    ok: boolean;
    at: string;
    runtime: {
        environment: 'browser' | 'node' | 'other';
        version: string | null;
    };
    webrtc: {
        available: boolean;
        source: 'browser' | 'werift' | 'app' | 'none';
    };
    websocket: {
        available: boolean;
    };
    relay: {
        url: string;
        name: string;
        connected: boolean;
        paused: boolean;
    };
    ice: {
        checked: boolean;
        candidates: Record<IceKind, number>;
        ms: number;
        timedOut: boolean;
        error: string | null;
    };
    encryption: {
        enabled: boolean;
        ready: boolean;
    };
    storage: {
        enabled: boolean;
    };
    peers: {
        id: string | null;
        discovered: number;
        connected: number;
        connectedIds: string[];
    };
    problems: string[];
};
/** A relay URL or name with any IP address in it replaced (§10.2); host names are kept. */
declare function withoutAddresses(text: string): string;
/** Gather ICE candidates once and count them by kind; the addresses are never kept (§10.2). */
declare function checkIce(iceServers: RTCIceServer[] | null, timeoutMs?: number): Promise<PeerPigeonDiagnosis['ice']>;

declare const ENCRYPTED_BROADCAST_TYPE = "pp-encrypted-broadcast-v1";
declare const ENCRYPTED_DIRECT_TYPE = "pp-encrypted-direct-v1";
type PeerPigeonKeyPair = {
    pub: string;
    priv: string;
    epub: string;
    epriv: string;
    qpub?: string;
    qpriv?: string;
    kpub?: string;
    kpriv?: string;
};
type PeerPublicKey = {
    peerId: string;
    pub: string;
    epub: string;
    /** ML-KEM-768 public key, when the peer has one. */
    kpub?: string;
    updatedAt: number;
    local: boolean;
};
type RoomCipher = {
    alg: 'A256GCM';
    iv: string;
    ct: string;
};
type EncryptedBroadcastPayload = {
    __ppType: typeof ENCRYPTED_BROADCAST_TYPE;
    from: string;
    roomCipher: RoomCipher;
    timestamp: number;
};
type EncryptedDirectPayload = {
    __ppType: typeof ENCRYPTED_DIRECT_TYPE;
    from: string;
    to: string;
    cipher: unknown;
    timestamp: number;
};
type PeerPigeonCryptoOptions = {
    /** Room scope mixed into the AES-GCM room key. */
    roomId: string;
    /** Optional shared secret mixed into the room key. */
    roomSecret?: string;
    /** Supply an identity (from exportIdentity() on another device) instead of the one kept here. */
    keyPair?: PeerPigeonKeyPair;
    /**
     * Where the identity is kept, so a peer is the same person when it comes back:
     * 'local' (or true, the default) keeps it in localStorage, for every tab and
     * visit of this browser; 'session' keeps it for this tab only; false keeps none.
     * The records a peer owns (its user space, its private space) stay its own
     * only while it keeps this identity.
     */
    persistKeyPair?: boolean | 'local' | 'session';
    /** Storage key prefix for the kept identity. */
    storageKey?: string;
    /** Key advertisement interval. Default 10 seconds; 0 disables it. */
    announceIntervalMs?: number;
    /** Default wait for direct-message key discovery. Default 8 seconds. */
    keyDiscoveryTimeoutMs?: number;
};
type PeerPigeonCryptoEvents = {
    keyDiscovered: (key: PeerPublicKey) => void;
    encryptedBroadcastReceived: (data: {
        plaintext: string;
        payload: EncryptedBroadcastPayload;
        message: GossipMessage;
        local: boolean;
        fromPeer?: string;
        receivedAt: number;
    }) => void;
    encryptedDirectReceived: (data: {
        plaintext: string;
        payload: EncryptedDirectPayload;
        message: DirectMessage;
    }) => void;
    error: (error: Error) => void;
};
interface CryptoMeshLike {
    on(event: 'peer:connected', handler: (peerId: string) => void): void;
    on(event: 'signaling:connected', handler: (data: {
        clientId: string;
    }) => void): void;
    off(event: 'peer:connected', handler: (peerId: string) => void): void;
    off(event: 'signaling:connected', handler: (data: {
        clientId: string;
    }) => void): void;
    getClientId(): string | null;
    getConnectedPeers(): string[];
    /** The peer's identity (freertc): its peer ID is a hash of its key. Signs which keys are this peer's. */
    getPeerIdentity?(): {
        peerId: string;
        publicKey: string;
        privateKey: string;
    } | null;
    getIdentityMode?(): 'transition' | 'required';
}
interface CryptoGossipLike {
    broadcast(data: unknown, metadata?: Record<string, unknown>, options?: GossipBroadcastOptions): string;
    broadcastReliable(data: unknown, metadata?: Record<string, unknown>, options?: Omit<GossipBroadcastOptions, 'trackDelivery'>): string;
    sendDirect(targetPeerId: string, data: unknown, options?: {
        connectedOnly?: boolean;
    }): string | null;
    on(event: 'messageReceived', callback: (data: {
        message: GossipMessage;
        local: boolean;
        fromPeer?: string;
        receivedAt?: number;
    }) => void): void;
    on(event: 'directMessageReceived', callback: (data: {
        message: DirectMessage;
    }) => void): void;
    off(event: 'messageReceived', callback: (data: {
        message: GossipMessage;
        local: boolean;
        fromPeer?: string;
        receivedAt?: number;
    }) => void): void;
    off(event: 'directMessageReceived', callback: (data: {
        message: DirectMessage;
    }) => void): void;
}
declare class PeerPigeonCryptoProtocol {
    private readonly mesh;
    private readonly gossip;
    private readonly options;
    private keyPair;
    private readonly publicKeys;
    private readonly callbacks;
    private announceTimer;
    private initialized;
    /** Broadcasts seen for other rooms, counted rather than reported as errors. */
    private foreignBroadcasts;
    private readonly onGossipMessageBound;
    private readonly onDirectMessageBound;
    private readonly keyExchangeTimers;
    private readonly onPeerConnectedBound;
    private readonly onSignalingConnectedBound;
    /** This peer's keys, signed by its identity, for the peer ID they were signed for. */
    private signedLocalInfo;
    private signLocalInfo;
    /** Peers whose keys came signed: from then on unsigned keys "from" them are not taken. */
    private readonly signedKeyPeers;
    /**
     * Keys another peer hands out count only when that peer's identity signed them. In transition an older
     * peer's unsigned keys are still taken, unless keys signed by that peer have come before.
     */
    private acceptPublicInfo;
    constructor(mesh: CryptoMeshLike, gossip: CryptoGossipLike, options: PeerPigeonCryptoOptions);
    init(): Promise<void>;
    getKeyPair(): Readonly<PeerPigeonKeyPair>;
    getPublicKey(peerId: string): PeerPublicKey | null;
    /** How many broadcasts this node has seen for rooms it is not in. */
    getForeignBroadcastCount(): number;
    getKnownPeerKeys(): PeerPublicKey[];
    announcePublicKey(): void;
    private readonly keyRequestedAt;
    requestPeerKey(peerId: string): void;
    waitForPeerKey(peerId: string, timeoutMs?: number): Promise<PeerPublicKey>;
    encryptRoom(plaintext: string): Promise<RoomCipher>;
    decryptRoom(cipher: RoomCipher): Promise<string>;
    createEncryptedBroadcast(plaintext: string): Promise<EncryptedBroadcastPayload>;
    createEncryptedDirect(peerId: string, plaintext: string, timeoutMs?: number): Promise<EncryptedDirectPayload>;
    broadcastEncrypted(plaintext: string, metadata?: Record<string, unknown>, options?: GossipBroadcastOptions): Promise<string>;
    sendEncryptedDirect(peerId: string, plaintext: string, timeoutMs?: number): Promise<string>;
    decryptEncryptedBroadcast(payload: EncryptedBroadcastPayload): Promise<string>;
    decryptEncryptedDirect(payload: EncryptedDirectPayload): Promise<string>;
    on<K extends keyof PeerPigeonCryptoEvents>(event: K, callback: PeerPigeonCryptoEvents[K]): void;
    off<K extends keyof PeerPigeonCryptoEvents>(event: K, callback: PeerPigeonCryptoEvents[K]): void;
    destroy(): void;
    static isProtocolPayload(value: unknown): boolean;
    private validateKeyPair;
    private keyStores;
    private loadStoredKeyPair;
    private persistKeyPair;
    private registerLocalKey;
    /** What this peer hands out: its keys signed by its identity (null until signed for its current ID). */
    private localPublicInfoPayload;
    /** This peer's own keys, as it keeps them for itself. */
    private ownPublicInfo;
    /** True when the neighbour took the frame. A neighbour is addressed whatever the membership view says. */
    private sendPublicInfoDirect;
    /**
     * Swap keys with a peer that has just connected, and keep trying while it is still connected and
     * either the frame was refused or its key has not arrived. The periodic announce stays as the backstop.
     */
    private exchangeKeysWithNeighbour;
    private upsertPublicKey;
    private isPublicInfo;
    private isPublicRequest;
    private isEncryptedBroadcast;
    private isEncryptedDirect;
    private handleGossipMessage;
    private handleDirectMessage;
    private deriveRoomKey;
    private cryptoApi;
    private toBase64Url;
    private fromBase64Url;
    private emitError;
    private emit;
}

/** Deterministic SHA-1 hex for compact, non-routing public display IDs. */
declare function sha1Hex(value: unknown): string;

type MediaQuality = 'auto' | 'high' | 'medium' | 'low';
interface MediaPublishOptions {
    name?: string;
    /** The high level's size; medium is half, low a quarter. */
    width?: number;
    height?: number;
    /**
     * The most the high level is, scaled down to fit (1280×720 unless set). A shared screen wants more:
     * 1920×1200, say, so its text can be read.
     */
    maxWidth?: number;
    maxHeight?: number;
    fps?: number;
    /** The high level's bitrate, bits a second. */
    bitrate?: number;
    /** Viewers fed by the source itself; more are fed by viewers. */
    maxChildren?: number;
    /** Encode medium and low as well (on by default). */
    levels?: boolean;
}
/** What to send: a camera track, or a playing <video>; a microphone track, or a playing <audio>/<video>. */
interface MediaPublishInput {
    video?: MediaStreamTrack | HTMLVideoElement;
    audio?: MediaStreamTrack | HTMLMediaElement;
}
/** A video level: 0 low, 1 medium, 2 high. */
interface MediaLevel {
    level: number;
    width: number;
    height: number;
    fps: number;
    kbps: number;
}
interface MediaStreamInfo {
    id: string;
    source: string;
    name: string;
    video: boolean;
    audio: boolean;
    /** The video's levels, low to high. */
    levels: MediaLevel[];
    width: number;
    height: number;
    fps: number;
    /** Announced in the last few seconds. */
    live: boolean;
}
interface MediaStats {
    id: string;
    role: 'source' | 'viewer';
    parent: string | null;
    children: string[];
    /** Hops from the source (1: fed by it). */
    depth: number;
    fps: number;
    kbps: number;
    /** The level shown here (viewer), or the levels being encoded (source). */
    level: string | null;
    levels: string[];
    quality: MediaQuality | null;
    audio: boolean;
    audioKbps: number;
    /** Capture to arrival, through every hop, clock-corrected (approximate). */
    delayMs: number | null;
    /** Average time a frame spends in this peer before it goes on to the children. */
    forwardMs: number | null;
    framesDropped: number;
    keyRequests: number;
    /** The last time a parent was lost and the stream came back: how long it took. */
    lastRecoveryMs: number | null;
    recoveries: number;
}
/** What MediaStreams needs of a PeerPigeonNode. */
interface MediaHost {
    mesh: {
        getClientId(): string | null;
        getConnectedPeers(): string[];
        on(event: string, handler: (...args: any[]) => void): void;
        openSideChannel(peerId: string, name: string, init?: any): RTCDataChannel | null;
    };
    gossip: {
        broadcast(data: unknown): string;
        sendDirect(peerId: string, data: unknown, options?: {
            connectedOnly?: boolean;
        }): string | null;
        on(event: string, handler: (...args: any[]) => void): void;
    };
    connectToPeer(peerId: string): void;
}
type Listener$1 = (...args: any[]) => void;
declare class MediaStreams {
    private readonly host;
    private readonly published;
    private readonly watching;
    private readonly streams;
    /** Clock offsets to sources: their clock minus ours, ms, from the quickest recent exchange. */
    private readonly offsets;
    private readonly offsetSamples;
    private readonly listeners;
    private readonly timers;
    private readonly pendingAttach;
    constructor(host: MediaHost);
    /** Whether this browser can send or receive video (WebCodecs). */
    static supported(): boolean;
    /** Whether this browser can send or receive audio (WebCodecs' AudioEncoder and AudioDecoder, and AudioWorklet). */
    static audioSupported(): boolean;
    on(event: 'streams' | 'stats', handler: Listener$1): void;
    off(event: 'streams' | 'stats', handler: Listener$1): void;
    /** The streams announced in the room (this peer's own too). */
    list(): MediaStreamInfo[];
    stats(): MediaStats[];
    /** The source's tree, as it knows it: who feeds whom. */
    tree(id: string): {
        peerId: string;
        parent: string;
        depth: number;
    }[];
    /**
     * Send video, audio or both: a camera or microphone track, or a <video>/<audio> playing a file (the
     * stream follows it: pause, seek). A track given alone is taken as video or audio by its kind.
     */
    publish(input: MediaStreamTrack | MediaPublishInput, options?: MediaPublishOptions): Promise<string>;
    unpublish(id: string): void;
    /** The levels the source's children need, and so the ones it encodes. */
    private wantedLevels;
    private encodeTick;
    private openEncoder;
    private startAudioSend;
    /** The source picks a parent for a joining viewer. */
    private pickParent;
    /**
     * Watch a stream. Video frames go to onFrame (draw them, then frame.close()); audio plays here. Call
     * it from a click or a key press: browsers start sound only then.
     */
    watch(id: string, onFrame: ((frame: any) => void) | null, options?: {
        quality?: MediaQuality;
        muted?: boolean;
    }): void;
    unwatch(id: string): void;
    /** Auto, or one level: high, medium or low (the nearest the stream has). */
    setQuality(id: string, quality: MediaQuality): void;
    setMuted(id: string, muted: boolean): void;
    /** The level nearest a quality that the stream has: the highest at or below it, else its lowest. */
    private levelFor;
    /** The stream's next level down or up from this one, or null at the end. */
    private stepLevel;
    /** The levels this peer needs from its parent: the one it shows, one it is switching to, its children's. */
    private neededMask;
    private sendWanted;
    private switchTo;
    private levelRx;
    private resetDecoder;
    private startAudioReceive;
    private join;
    /** Ask the source where to attach; null when it does not answer. */
    private ask;
    private lostParent;
    private onFragment;
    private onAudioFragment;
    private requestKey;
    private report;
    /** Auto quality, once a second: down after losses, up after a clean stretch. */
    private adapt;
    /** A child opened a side channel to this peer: feed it, if this peer has the stream. */
    private onSideChannel;
    /** A key frame of a level for a child: the source makes one, a viewer asks its own parent. */
    private upstreamKey;
    private onPeerGone;
    private onControl;
    private pingSources;
    private tick;
    destroy(): void;
    private emit;
}

interface SharedFileInfo {
    id: string;
    name: string;
    size: number;
    type: string;
    /** Peers announcing the whole file now. */
    holders: string[];
    /** Shared by this peer, or downloaded and now shared by it. */
    mine: boolean;
}
interface FileDownload {
    id: string;
    name: string;
    size: number;
    received: number;
    /** Peers it is taking pieces from now. */
    sources: string[];
    state: 'starting' | 'downloading' | 'done' | 'failed';
    error?: string;
    /** Bytes a second, over the last few seconds. */
    rate: number;
    file?: Blob;
}
interface FilesHost {
    mesh: {
        getClientId(): string | null;
        getConnectedPeers(): string[];
        on(event: string, handler: (...args: any[]) => void): void;
        openSideChannel(peerId: string, name: string, init?: any): RTCDataChannel | null;
    };
    gossip: {
        broadcast(data: unknown): string;
        on(event: string, handler: (...args: any[]) => void): void;
    };
    connectToPeer(peerId: string): void;
}
type Listener = (...args: any[]) => void;
declare class FileShares {
    private readonly host;
    private readonly held;
    private readonly known;
    private readonly active;
    private readonly listeners;
    private readonly timer;
    constructor(host: FilesHost);
    on(event: 'files' | 'progress', handler: Listener): void;
    off(event: 'files' | 'progress', handler: Listener): void;
    /** The files in the room: announced by someone in the last few seconds, or this peer's own. */
    list(): SharedFileInfo[];
    downloads(): FileDownload[];
    /** Share a file with the room. Resolves to its ID once it is hashed (a few seconds for a large one). */
    share(file: Blob, name?: string): Promise<string>;
    /** Stop sharing a file (this peer no longer announces or serves it). */
    unshare(id: string): void;
    /** The file, from this peer if it has it, else downloaded from the room's holders. */
    download(id: string): Promise<Blob>;
    /** Give up a download. */
    cancel(id: string): void;
    private hold;
    private liveHolders;
    /** Keep a download moving: sources up to MAX_SOURCES, the manifest, then pieces, a few per source. */
    private pump;
    private readonly openingSources;
    private opening;
    private addSource;
    private dropSource;
    private onReply;
    private counted;
    private finish;
    private onSideChannel;
    private onControl;
    private onPeerGone;
    private progress;
    private tick;
    destroy(): void;
    private emit;
}

/** Where a pages store's pages live (StorageServerLink): blobs named by their SHA-256. */
interface PagesBlobs {
    putBlob(bytes: Uint8Array, options?: {
        lease?: boolean;
    }): Promise<number>;
    getBlob(hash: string): Promise<Uint8Array | null>;
    /** Pages put with a lease, still in use: the servers start their time again. */
    renewBlobs?(hashes: string[]): Promise<void>;
}
/** Where a pages store's root lives (a PeerPigeonStorage room). */
interface PagesRoom {
    put(space: 'public', key: string, value: unknown, options?: {
        waitForServers?: boolean;
    }): Promise<unknown>;
    fetch?(space: 'public', key: string): Promise<{
        value: unknown;
    } | null>;
    get(space: 'public', key: string): Promise<{
        value: unknown;
    } | null>;
}
interface PagesOptions {
    /** The pages store's name (with the passphrase, it makes the key). */
    name: string;
    /** Encrypt the pages store with this passphrase (every device that reads it needs it). */
    passphrase?: string;
    /**
     * Or encrypt it with a secret that is already long and random (a storage room's): its key is made from
     * it at once, without the slow stretching a passphrase needs.
     */
    secret?: string;
    /** A page's size, roughly (bytes of JSON): 32 KB by default. */
    pageBytes?: number;
    /** Index text for search: true by default. */
    search?: boolean;
    /**
     * Pages that expire on the servers unless renewed (renew()): for a pages store whose entries are kept apart
     * too, as a storage room's are. A pages store that is its entries' only copy keeps its pages for good.
     */
    lease?: boolean;
    /** What of an entry is indexed for search (by default, the whole value): its text is found anywhere in it. */
    text?: (key: string, value: unknown) => unknown;
}
interface PagesRange {
    /** Keys from this one (included) ... */
    gte?: string;
    /** ... or after this one. */
    gt?: string;
    /** Up to this one (included) ... */
    lte?: string;
    /** ... or before this one. */
    lt?: string;
    /** Only keys starting with this. */
    prefix?: string;
    limit?: number;
}
interface PagesHit<T = unknown> {
    key: string;
    score: number;
    value?: T;
}
interface PagesSearchResult<T = unknown> {
    hits: PagesHit<T>[];
    total: number;
    ms: number;
}
interface PagesProgress {
    done: number;
    total: number;
    stage: 'reading' | 'indexing' | 'writing';
}
/** A word as it is indexed and searched: lower case, no accents, compatible forms folded (ﬁ: fi). */
declare function pagesTerm(word: string): string;
/** The words of a text, as indexed. */
declare function pagesWords(text: string): string[];
declare class PeerPigeonPages {
    readonly name: string;
    readonly encrypted: boolean;
    private readonly room;
    private readonly blobs;
    private readonly pageBytes;
    private readonly wantSearch;
    private readonly passphrase;
    private readonly secret;
    private key;
    private root;
    /** Pages and chunks by hash: they never change, so once read they are kept (a few hundred at most). */
    private readonly cache;
    /** Pages being read now: asked for twice, read once. */
    private readonly reading;
    private writing;
    private readonly textOf;
    private readonly lease;
    constructor(room: PagesRoom, blobs: PagesBlobs, options: PagesOptions);
    private cryptoKey;
    /** What leaves this device: the JSON, or (with a passphrase) its ciphertext with its IV in front. */
    private seal;
    private open;
    private putObject;
    private getObject;
    /** Pages wanted soon, asked for now (in the background): the read waits on them only if it gets there first. */
    private readAhead;
    /** The pages store's root, as the storage servers have it now (a new pages store: an empty one). */
    load(): Promise<this>;
    /**
     * Every page and chunk the pages store's root names, renewed on the servers (a pages store with a lease): resolves
     * with how many. Whether they could all be read is checked too: false when one is gone.
     */
    renew(): Promise<{
        renewed: number;
        whole: boolean;
    }>;
    /** Starts the pages store again, empty (its pages gone from the servers): written by the next change. */
    startOver(): void;
    private rootNow;
    private saveRoot;
    private pagesOf;
    /** The page a key belongs on, and its entries. */
    private pageFor;
    private treeGet;
    /** Entries in key order from where a range starts, across pages, as long as `go` says so. */
    private treeScan;
    /**
     * Changes (sorted by key, one per key) made to a tree: each page they land on is merged with them and
     * written again as one or more pages; the pages they don't touch stay as they are.
     */
    private treeApply;
    /** One write at a time: each starts from the root the last one left. */
    private serial;
    /** How big the pages store is. */
    stats(): Promise<{
        entries: number;
        pages: number;
        indexEntries: number;
        indexPages: number;
        encrypted: boolean;
        search: boolean;
        updatedAt: number;
    }>;
    /** One entry's value (undefined: no such key). */
    get<T = unknown>(key: string): Promise<T | undefined>;
    /** Entries in key order: between keys, or starting with a prefix. */
    range<T = unknown>(range?: PagesRange): AsyncGenerator<[string, T]>;
    /** Several entries' values at once (their pages read side by side), in the order asked. */
    getMany<T = unknown>(keys: string[]): Promise<(T | undefined)[]>;
    set(key: string, value: unknown): Promise<void>;
    delete(key: string): Promise<void>;
    /**
     * Many entries at once (an import): [key, value] pairs, or an object of them; a value of undefined
     * deletes its key. Much faster than one at a time: each page is written once.
     */
    setMany(entries: Iterable<[string, unknown]> | Record<string, unknown>, onProgress?: (p: PagesProgress) => void): Promise<{
        written: number;
        pages: number;
    }>;
    /**
     * Full text search. Words must all be there (in any order); "a phrase" in quotes must be there as
     * written; a word ending in * matches every word starting with it (lov*). Best first (BM25).
     */
    search<T = unknown>(query: string, options?: {
        limit?: number;
        values?: boolean;
    }): Promise<PagesSearchResult<T>>;
}

/** Payload type of a signaling envelope carried inside a gossip direct frame. */
declare const MESH_SIGNAL_PAYLOAD_TYPE = "pp-signal-v1";
declare function isMeshSignalPayload(value: unknown): value is {
    __ppType: typeof MESH_SIGNAL_PAYLOAD_TYPE;
    envelope: Record<string, unknown>;
};

declare const DEFAULT_SIGNALING_SERVERS: readonly string[];
declare const DEFAULT_CLOSE_SIGNALING_RELAY_COUNT = 4;
declare const NEGOTIATION_DEAD_TRANSPORT_DEADLINE_MS = 4000;
declare const NEGOTIATION_ACTIVE_ICE_DEADLINE_MS = 6000;
declare const NEGOTIATION_OFFER_DEADLINE_MS = 20000;
/**
 * Whether this runtime can open a direct (WebRTC Direct) relay connection.
 * Opened in Chromium, Node and Safari (27, 2026-10-31: the channel opens in
 * about 0.6 s); Firefox is untested, so it keeps using the other relays.
 */
declare function directRelaySupported(): boolean;
/** A relay to rank: its URL, and its FreeRTC node ID when known. */
type SignalingRelayCandidate = string | {
    url: string;
    nodeId?: string | null;
    node_id?: string | null;
};
/** Order relays by node-ID XOR distance to the peer ID (SHA-256(hostname) when a relay's node ID is unknown). */
declare function rankSignalingServersByDistance(peerId: string, relays: readonly SignalingRelayCandidate[]): Promise<string[]>;
/** Choose exactly one relay by node-ID XOR distance to the peer ID. */
declare function selectClosestSignalingServer(peerId: string, relayUrls: readonly SignalingRelayCandidate[]): Promise<string>;
/**
 * What a direct relay's directory record names it, for showing: its host name when it has one, else
 * "relay <the first 16 hex of its node id>". A relay with no host name yet announces a label of its
 * own making (an old one: its loopback address and port); that is never shown.
 */
declare function relayNameOf(record: {
    name?: unknown;
    node_id?: unknown;
}): string | null;
/**
 * A relay as a person reads it: the host name a direct relay goes by when it
 * has one (ef0d4c0a988ec0d2.decentralize.ooo), else its node id; any other
 * relay by the host of its URL, with its port when it is not the usual one.
 * Never an IP address: a relay reached by address alone is "direct relay",
 * and one on this machine or network "local relay".
 */
declare function relayDisplayName(url: string): string;
/**
 * Every relay a bootstrap's registry (/api/v1/relays) lists, plus the
 * bootstrap and fallbacks, with what each says about itself: node ID, kind
 * (a relay behind NAT is local), and whether it can only be reached through
 * its tunnel. The registry request is HTTP-only.
 */
declare function discoverSignalingRelays(options: {
    bootstrapServer: string;
    fallbackServers?: readonly string[];
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
    /** DNS relay directory to read direct relays from (default _relays.peer.ooo); false for none. */
    directory?: string | false;
    /** This peer's ID: the relays' registries are asked nearest first (XOR of node IDs). */
    peerId?: string;
}): Promise<RelayInfo[]>;
/** Forgets the remembered local relays (tests, or a person clearing what this device learnt). */
declare function clearRememberedLocalRelays(): void;
/**
 * Whether this page may open the relay's URL at all. An https page cannot
 * open a plain ws:// connection except to this machine (browsers block it
 * as mixed content), so a relay at ws://<public ip> is never tried there; a
 * browser reaches such a relay through its direct (WebRTC) address instead.
 */
declare function reachableFromThisPage(url: string): boolean;
/**
 * Read the public relay registry from one bootstrap, then order the relays.
 * Given a network and room, relays are chosen for the room (chooseRelays:
 * the room's relays, healthy local ones first, then by measured score);
 * otherwise they are ranked by node-ID distance to the peer ID.
 */
declare function discoverClosestSignalingServers(options: {
    bootstrapServer: string;
    peerId: string;
    fallbackServers?: readonly string[];
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
    limit?: number;
    network?: string;
    room?: string;
    measurements?: (nodeId: string) => RelayMeasurement | null | undefined;
    previousUrl?: string | null;
    onRelays?: (relays: RelayInfo[]) => void;
    directory?: string | false;
}): Promise<string[]>;
declare function discoverClosestSignalingServer(options: {
    bootstrapServer: string;
    peerId: string;
    fallbackServers?: readonly string[];
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
}): Promise<string>;
interface PartialMeshConfig {
    /**
     * What this peer is, said in its announce (capabilities.role) and listed by
     * relays with it: a short lowercase word, such as 'storage'. Default: none.
     */
    role?: string | null;
    /**
     * How strictly other peers are held to their IDs (freertc's peer identity). 'transition' (default):
     * a peer that has signed is never taken unsigned again, and an older peer's unsigned messages still
     * are. 'required': only signed ones. Switch to 'required' once every peer signs.
     */
    identityMode?: 'transition' | 'required';
    /**
     * Which roles this peer dials on its own: null (default) dials any peer;
     * ['storage'] only peers listed with that role; [] none at all (it still
     * answers dials, and connectToPeer still dials anyone).
     */
    dialRoles?: readonly string[] | null;
    /**
     * Minimum number of peers to maintain connections with
     */
    minPeers?: number;
    /**
     * Maximum number of peers to maintain connections with
     */
    maxPeers?: number;
    /**
     * Additional temporary peers allowed above maxPeers before trimming.
     */
    tolerantPeers?: number;
    /**
      * FreeRTC signaling server URL
     */
    signalingServer?: string;
    /** Known relays used if the bootstrap registry is empty or unavailable. */
    signalingServers?: readonly string[];
    /** Resolve one relay closest to the peer ID before opening signaling. */
    automaticSignalingServer?: boolean;
    /**
     * DNS relay directory to look direct relays up in (one DNS-over-HTTPS
     * lookup), with automaticSignalingServer. Default _relays.peer.ooo; false to
     * use only the bootstrap's registry.
     */
    relayDirectory?: string | false;
    /** Write PeerPigeon's own console messages (hard resets, errors thrown by event handlers). Off by default. */
    debug?: boolean;
    /**
     * FreeRTC network/application namespace. Peers must match both networkId and
     * sessionId (room) even when they use different federated relay domains.
     */
    networkId?: string;
    /**
     * Session/room ID for peer discovery
     */
    sessionId?: string;
    /**
     * Automatically discover peers through the signaling server
     */
    autoDiscover?: boolean;
    /**
     * Automatically connect to discovered peers
     */
    autoConnect?: boolean;
    /**
     * ICE servers configuration for STUN/TURN.
     * Set to null to use FreeRTC defaults.
     */
    iceServers?: RTCIceServer[] | null;
    /**
     * How long to wait for a peer connection to reach 'connect' before retrying.
     * Helps avoid peers getting stuck in 'connecting' indefinitely.
     */
    connectionTimeoutMs?: number;
    /**
     * Periodic maintenance interval for autoConnect.
      * When set, the mesh will periodically attempt to converge to the desired connection count.
     */
    maintenanceIntervalMs?: number;
    /**
     * If set (>0), refresh discovery when the mesh remains under-connected for
     * this long. Existing FreeRTC negotiations are preserved.
     */
    underConnectedResetMs?: number;
    /** @deprecated Offers are immediate from either side; retained for API compatibility. */
    nonInitiatorFallbackDialMs?: number;
    /**
     * Age after which a relayed capacity advertisement stops influencing dial
     * priority. The last advertised value remains available in API snapshots.
     */
    peerStateMaxAgeMs?: number;
    /**
     * Whether SDP should be sent before ICE gathering completes.
     * Disable to emit full offer/answer payloads after ICE gathering finishes.
     */
    trickleIce?: boolean;
    /** Lifetime of an alive CECR membership record. Default 30 seconds. */
    membershipLeaseMs?: number;
    /** Interval for renewing and disseminating membership records. Default 5 seconds. */
    membershipGossipIntervalMs?: number;
    /** Retention period for explicit-left tombstones. Default 2 minutes. */
    membershipTombstoneRetentionMs?: number;
    /** Maximum accepted clock skew for CECR membership timestamps. Default 5 seconds. */
    membershipClockSkewMs?: number;
}
interface PeerConnection {
    id: string;
    connected: boolean;
    initiator: boolean;
}
type PeerCapacityAdvertisement = {
    maxPeers: number;
    connectedPeers: number;
    updatedAt: number;
    /** The peer's own signature over it (peer-sign.ts), passed on with it. */
    sig?: string;
};
type PeerCapacitySnapshot = PeerCapacityAdvertisement & {
    peerId: string;
    availableSlots: number;
    fresh: boolean;
    local: boolean;
};
type CecrMembershipRecordSnapshot = {
    peerId: string;
    incarnation: number;
    sequence: number;
    state: 'alive' | 'left';
    issuedAt: number;
    validUntil: number | null;
};
type PeerGraphNode = {
    peerId: string;
    local: boolean;
    directlyConnected: boolean;
    discovered: boolean;
    capacity: PeerCapacitySnapshot | null;
    /** Shortest known topology path from the local peer: local=0, direct=1. */
    hopDistance: number | null;
    /** XOR-space distance from the local peer, encoded as an exact hex string. */
    xorDistance: string | null;
    /** Zero-based nearest-first rank, excluding the local peer. */
    xorDistanceRank: number | null;
    /** Relative distance in the known set: nearest=0, farthest=1. */
    xorDistanceRatio: number | null;
};
type PeerGraphEdge = {
    source: string;
    target: string;
    direct: boolean;
    observedBy: string[];
    updatedAt: number;
};
type PeerGraphSnapshot = {
    localPeerId: string | null;
    nodes: PeerGraphNode[];
    edges: PeerGraphEdge[];
    /** True once every known peer has supplied at least one adjacency snapshot. */
    complete: boolean;
    missingTopologyPeerIds: string[];
    generatedAt: number;
};
type PartialMeshRuntimeConfig = Pick<Required<PartialMeshConfig>, 'minPeers' | 'maxPeers' | 'tolerantPeers' | 'autoDiscover' | 'autoConnect' | 'connectionTimeoutMs' | 'maintenanceIntervalMs' | 'underConnectedResetMs' | 'nonInitiatorFallbackDialMs' | 'peerStateMaxAgeMs'>;
type PartialMeshEvents = {
    'identity:ready': (data: {
        clientId: string;
    }) => void;
    'signaling:connected': (data: {
        clientId: string;
        rawClientId?: string;
        signalingServer?: string;
    }) => void;
    'signaling:disconnected': () => void;
    'signaling:error': (error: any) => void;
    'signaling:log': (data: {
        message: string;
    }) => void;
    'peer:connected': (peerId: string) => void;
    'peer:disconnected': (peerId: string) => void;
    'peer:data': (data: {
        peerId: string;
        data: any;
    }) => void;
    'peer:bytes': (data: {
        peerId: string;
        meta: Record<string, unknown>;
        bytes: Uint8Array;
    }) => void;
    'peer:sidechannel': (data: {
        peerId: string;
        name: string;
        channel: RTCDataChannel;
    }) => void;
    'peer:error': (data: {
        peerId: string;
        error: any;
    }) => void;
    'peer:discovered': (peerId: string) => void;
    'mesh:ready': () => void;
    'mesh:membership': (peers: string[]) => void;
    'mesh:capacity': (capacities: PeerCapacitySnapshot[]) => void;
    'mesh:graph': (snapshot: PeerGraphSnapshot) => void;
};
declare class PartialMesh {
    private config;
    private readonly identityMode;
    /** 'transition' or 'required' (PartialMeshConfig.identityMode). */
    getIdentityMode(): 'transition' | 'required';
    private readonly role;
    private readonly dialRoles;
    private peers;
    private signalingClient;
    private discoveredPeers;
    private clientId;
    /** This peer's identity (freertc): its peer ID is a hash of its key. Set in init(). */
    private peerIdentity;
    /** This peer's identity, to sign as it (the crypto layer binds its keys to the peer ID with it). */
    getPeerIdentity(): PeerIdentity | null;
    private selfAliases;
    private retiredPeerIds;
    private relayScores;
    private relayNodeIds;
    private relayAttemptStartedAt;
    private eventHandlers;
    private connecting;
    private connectionStartedAtMs;
    private negotiationPhaseByPeerId;
    /** First local observation of FreeRTC negotiations not tracked by PartialMesh. */
    private orphanRtcFirstSeenAtMs;
    private peerConnectedAtMs;
    private linkLog;
    private discoveredAtMs;
    /** Peers present in the relay's latest un-graced discovery snapshot. */
    private activeSignalingPeers;
    private meshSignaling;
    /** Whether the relay has supplied an authoritative active snapshot yet. */
    private hasActiveSignalingSnapshot;
    private maintenanceTimer;
    private membershipTimer;
    private underConnectedSinceMs;
    private lastHardResetAtMs;
    private lastUnderConnectedRecoveryAtMs;
    private lastDiscoveryRefreshAtMs;
    private discoveryRefreshWaitMs;
    private lastSignalingReconnectAtMs;
    private dialFailureCount;
    private lastDialFailureAtMs;
    private dialBackoffUntilMs;
    private rebalanceCooldownUntilMs;
    private rebalanceCooldownMs;
    private rebalanceAttemptAtMs;
    private bridgeGraceUntilMs;
    private lastBridgeDialAtMs;
    private bridgeTrimTimer;
    private pendingRebalanceDropByTarget;
    /** Converged global peer membership — populated via in-band membership gossip. */
    private globalPeers;
    /** Versioned, expiring CECR membership records keyed by subject peer. */
    private membershipRecordsById;
    private membershipEquivocationAtById;
    private membershipIncarnation;
    private membershipSequence;
    /** Relayed per-peer capacity used to give scarce, underfilled peers priority. */
    private peerCapacityById;
    private fillBackoffMs;
    private localRelayTimer;
    private localRelayCheckRunning;
    private fillBackoffUntilMs;
    /** Relayed adjacency snapshots used to reconstruct the known network graph. */
    private peerTopologyById;
    private localCapacityUpdatedAtMs;
    private localTopologyUpdatedAtMs;
    constructor(config?: PartialMeshConfig);
    private validatePeerLimits;
    private normalizePeerId;
    private normalizeSignalingUrl;
    private addSelfAlias;
    private isSelfAlias;
    /** Real news arrived, so ask again at full speed. */
    private noteDiscoveryNews;
    /**
     * A peer that said it was leaving (its own 'left' membership record, which
     * only a newer 'alive' record from it overrides). Relay lists and gossip
     * can still name it for a while; it is not rediscovered or dialled.
     */
    private hasLeft;
    /** Drop every trace of a peer that left, so nothing dials it again. */
    private forgetDepartedPeer;
    private addDiscoveredPeer;
    private loadOrCreateBrowserPeerId;
    private rememberBrowserPeerSignalUrls;
    private retirePeerId;
    /**
     * Give the mesh a way to carry signaling frames itself. Once set, a peer
     * the mesh can route to is dialed through connected neighbours, a relay
     * snapshot that omits it cannot cancel that dial, and it counts as a dial
     * candidate whether or not this relay ever lists it.
     */
    setMeshSignaling(provider: MeshSignaling | null): void;
    private meshCanSignal;
    /**
     * A signaling envelope that arrived inside a gossip direct frame. The
     * frame's origin must be the envelope's sender: a neighbour can carry a
     * peer's offer, never author one on its behalf.
     */
    receiveMeshSignal(fromPeerId: string, envelope: Record<string, unknown>): boolean;
    private reconcileSignalingPeers;
    private handleSignalingPeerLeft;
    private trackRtcNegotiation;
    private getConnectedPeerCount;
    private getPendingPeerCount;
    private noteLocalCapacityChanged;
    private freshPeerCapacity;
    /**
     * Known underfilled peers sort first, with lower-capacity peers ahead of
     * high-capacity peers. Unknown peers remain eligible; known-full peers sort last.
     */
    private compareCapacityPriority;
    private compareDialCandidates;
    /** Direct neighbors whose local edge is the only known path to part of the mesh. */
    private localBridgeConnectedPeerIds;
    /**
     * A peer prefers a local relay (one in the DNS relay directory, reached
     * directly). While it signals through any other relay it looks the
     * directory up again every LOCAL_RELAY_CHECK_MS (a DNS-over-HTTPS lookup,
     * no relay request), and when a listed relay answers a test connection it
     * moves its signaling there; open peer channels stay up. So a peer that
     * fell back to a cloud relay while the local one was down goes back to it
     * once it is up.
     */
    private startLocalRelayReturn;
    private returnToLocalRelay;
    private trimExcessPeers;
    private getOldestPendingAgeMs;
    private isHexId;
    private fastIdHash;
    private peerDistance;
    private cecrNumericPeerId;
    private cecrBucketRank;
    private cecrCoordinateNeighbors;
    /**
     * 0: a coordinate neighbour (the next peer either side in ID order). Those
     *    links alone join every peer into one line, so they come before
     *    anything else: with maxPeers 2 they are the whole topology.
     * 1: a peer in a distance bucket none of our links covers yet.
     * 2: anyone else.
     */
    /** True while one of this peer's coordinate neighbours is not connected. */
    private missingCoordinateNeighbour;
    private cecrOverlayDialPriority;
    private cecrProtectedConnectedPeerIds;
    private maybeRebalanceForCloserPeer;
    /**
     * Initialize and connect to the signaling server
     */
    init(): Promise<void>;
    private startMaintenanceLoop;
    private startMembershipLoop;
    private maybeRefreshDiscovery;
    /**
     * Revalidate transports after browser suspension, network changes, or focus
     * restoration. Browsers do not always deliver every lifecycle event, so the
     * maintenance loop also calls the same stale-channel check.
     */
    recoverAfterInactivity(reason?: string): void;
    private recoverMeshAfterInactivity;
    private recoverStaleConnectedPeers;
    /**
     * FreeRTC can retain a half-open connection that never became a PartialMesh
     * peer. Without local peer/pending state, the normal negotiation watchdog
     * cannot see it, while connectToPeerInternal treats it as active forever.
     */
    private recoverOrphanedRtcNegotiations;
    private maybeRecoverStalledNegotiations;
    private maybeHardResetUnderConnected;
    private isPeerBackedOff;
    private noteDialFailure;
    private noteDialSuccess;
    private forgetStaleDialFailures;
    private noteLink;
    /** The last links that opened or closed, newest last: when, which peer, and why it closed. */
    getLinkLog(): Array<{
        at: number;
        peer: string;
        event: 'up' | 'down';
        by: 'local' | 'remote';
        reason: string;
        links: number;
    }>;
    private noteTransportDisconnect;
    private noteStablePeerConnections;
    private noteIntentionalShed;
    /**
     * Hard reset peer connections (keeps signaling + discovered peers).
     * Useful for recovering from rare stuck negotiation/ICE states.
     */
    hardReset(reason?: string): void;
    /**
     * Create a new peer connection
     */
    private createPeerConnection;
    /**
     * Maintain the target number of peer connections
     */
    private dialCandidatePeerIds;
    /** The role a relay listed this peer with (its announce's capabilities.role), or null. */
    getPeerRole(peerId: string): string | null;
    /** Whether this peer dials that one on its own (dialRoles). */
    private dialsRole;
    private maintainPeerConnections;
    /**
     * Connect to a specific peer
     */
    connectToPeer(peerId: string): void;
    private connectToPeerInternal;
    /**
     * Disconnect from a specific peer
     */
    disconnectFromPeer(peerId: string, reason?: string): void;
    /**
     * Remove a peer connection
     */
    private removePeer;
    /**
     * Send data to a specific peer
     */
    send(peerId: string, data: string | ArrayBuffer | ArrayBufferView): void;
    /**
     * A message with bytes to a linked neighbour, as one binary frame (no base64, no JSON escaping):
     * false when the peer is not linked or the frame is refused. The receiver must read them (it said so).
     */
    sendBytes(peerId: string, meta: Record<string, unknown>, bytes: Uint8Array): boolean;
    /**
     * Bytes waiting in the data channel to a linked neighbour, not yet sent (its send buffer); null when the
     * peer is not linked over a data channel this node can see.
     */
    sendBuffered(peerId: string): number | null;
    /**
     * Another data channel on the WebRTC link to a linked neighbour, for traffic with its own delivery
     * rules (media: unordered, no retransmits, the default). Null when the peer is not linked over WebRTC.
     * The neighbour receives it as 'peer:sidechannel'. Relays never carry these.
     */
    openSideChannel(peerId: string, name: string, init?: {
        ordered?: boolean;
        reliable?: boolean;
        maxRetransmits?: number;
        maxPacketLifeTime?: number;
    }): RTCDataChannel | null;
    /**
     * Broadcast data to all connected peers
     */
    broadcast(data: string | ArrayBuffer | ArrayBufferView): void;
    /**
     * Get list of connected peer IDs
     */
    /**
     * Ask the relay this peer is on to do something itself, such as a PigeonIdP
     * account lookup ({ action: 'idp-get', namespace, alias }). Resolves with the
     * relay's answer ({ ok: false, error: 'unsupported' } from a relay that does
     * not serve it); rejects when not on a relay or when no answer comes.
     */
    relayRequest(body: Record<string, unknown>, options?: {
        timeoutMs?: number;
    }): Promise<any>;
    /** Smoothed round trip of the link to a neighbour, ms, measured by its keepalive; null when unknown. */
    getLinkRttMs(peerId: string): number | null;
    getConnectedPeers(): string[];
    /**
     * Get list of discovered peer IDs
     */
    getDiscoveredPeers(): string[];
    /** Return peers in the relay's latest non-graced discovery snapshot. */
    getActiveSignalingPeers(): string[];
    /**
     * Get the converged global peer set (all peers known via membership gossip).
     */
    getGlobalPeers(): string[];
    getCecrMembershipRecords(): CecrMembershipRecordSnapshot[];
    getCecrMembershipEquivocations(): string[];
    getCecrMembershipConfig(): Readonly<{
        leaseMs: number;
        gossipIntervalMs: number;
        tombstoneRetentionMs: number;
        clockSkewMs: number;
    }>;
    /** Return the effective configuration, including constructor defaults. */
    /** This peer's relay measurements (own and shared), used to choose relays. */
    getRelayScores(): RelayScoreBook;
    getConfig(): Readonly<Required<PartialMeshConfig>>;
    /**
     * Update connection-policy knobs without rebuilding the node. Signaling,
     * network/session identity, ICE, and trickle settings remain constructor-time
     * values because changing them requires reconnecting the transport.
     */
    updateConfig(patch: Partial<PartialMeshRuntimeConfig>): Readonly<Required<PartialMeshConfig>>;
    /** Return capacity and available connection slots for one known peer. */
    getPeerCapacity(peerId: string): PeerCapacitySnapshot | null;
    /** Return advertised capacity for every known peer, including this node. */
    getPeerCapacities(): PeerCapacitySnapshot[];
    /** Return the exact XOR-space distance used by partial-mesh rebalancing. */
    getXorDistance(peerId: string, fromPeerId?: string | null): string | null;
    /** Return the shortest currently-known topology path from this peer. */
    getHopDistance(peerId: string): number | null;
    /** Reconstruct the complete currently-known node and undirected edge snapshot. */
    getGraphSnapshot(): PeerGraphSnapshot;
    /**
     * Get current peer count
     */
    getPeerCount(): number;
    /**
     * Get this client's ID
     */
    getClientId(): string | null;
    /**
     * Register an event handler
     */
    on<K extends keyof PartialMeshEvents>(event: K, handler: PartialMeshEvents[K]): void;
    /**
     * Unregister an event handler
     */
    off<K extends keyof PartialMeshEvents>(event: K, handler: PartialMeshEvents[K]): void;
    /**
     * Emit an event
     */
    private emit;
    private renewLocalMembership;
    /** This peer's own record, signed by its identity (when it has one). */
    private signedOwnRecord;
    /** The key each peer's verified record named (the one it signs its capacity and links with). */
    private readonly memberKeyById;
    /**
     * Whether a peer's statement about itself is its own: always, for a peer that has no identity (a test).
     * In transition an unsigned one (an older peer's) is taken unless that peer has signed before.
     */
    private signedBy;
    private isMembershipRecordNewer;
    private mergeMembershipRecord;
    private rebuildGlobalMembership;
    private pruneMembershipRecords;
    private membershipRecordsForWire;
    private lastSigned;
    private signedOnce;
    private sendMembership;
    private membershipBroadcastAtMs;
    private membershipBroadcastTimer;
    private renewalForwardIds;
    private renewalForwardTimer;
    private forwardMembershipRecords;
    private broadcastMembership;
    private tryParseMembership;
    private mergeMembership;
    /**
     * Tell our neighbours we are leaving: a CECR 'left' record for ourselves,
     * which each of them merges and forwards. Without it the network keeps us
     * as a member until our lease runs out (up to membershipLeaseMs): peers
     * keep us as a ring neighbour, keep dialling us, and keep counting the
     * links our last report listed. A peer that dies without saying goodbye
     * still ages out by its lease. Returns whether anyone was told.
     */
    announceLeave(): boolean;
    /**
     * Disconnect from all peers and close signaling connection. Neighbours are
     * told we are leaving first (see announceLeave), and the links close
     * LEAVE_FLUSH_MS later so that frame is not dropped with them. Returns how
     * long the links stay open (0 when nobody was told); a caller about to end
     * the process should wait that long.
     */
    destroy(): number;
}
type PeerPigeonNodeStorageOptions = Omit<StorageOptions, 'gossip' | 'peerId' | 'userId'> & {
    userId?: string;
    /**
     * Use storage servers when there are any (default: true): the room's
     * records go to its closest servers, are read from them, and move to them
     * from here (see storage-servers.ts). false keeps storage on the mesh alone.
     */
    servers?: boolean;
};
type PeerPigeonNodeOptions = PartialMeshConfig & {
    gossip?: GossipProtocolOptions;
    /** Enabled by default. Pass false to construct a node without crypto. */
    crypto?: false | (Omit<PeerPigeonCryptoOptions, 'roomId'> & {
        roomId?: string;
    });
    /** Disabled by default. Pass options to attach encrypted synchronized storage. */
    storage?: false | PeerPigeonNodeStorageOptions;
    /**
     * Not listed by default (spec/storage.md §13). true or { name }: in a browser, on an https site with
     * storage on, the app lists itself in the mesh's directory of apps (APPS_ROOM on the storage servers):
     * its network, its address and a name (this name, or the page's title); never a room. Once a month at
     * most, from the first visitor. Anyone can read the directory, and a listing proves nothing about who
     * owns the app.
     */
    listApp?: boolean | {
        name?: string;
    };
};
/** The storage room where apps list themselves: app/<network>/<host>/<YYYY-MM> → { network, url, name, at }. */
declare const APPS_ROOM = "pigeon-apps";
type AppListing = {
    key: string;
    value: {
        v: 1;
        network: string;
        url: string;
        name: string;
        at: number;
    };
};
/**
 * The directory record for an app, or null when it is not to be listed (spec/storage.md §13): only an app
 * that asked (listApp true or { name }), with storage on, in a page on an https address that is not a local
 * or test one. `where` is the page's location, `title` its title.
 */
declare function appListing(listApp: boolean | {
    name?: string;
} | undefined, page: {
    where?: {
        protocol?: string;
        host?: string;
        hostname?: string;
        origin?: string;
    } | null;
    title?: string;
    storage: boolean;
}, network: string, now?: number): AppListing | null;
type PeerPigeonNodeMessage = {
    kind: 'broadcast' | 'direct';
    data: unknown;
    encrypted: boolean;
    local: boolean;
    fromPeerId: string | null;
    messageId: string;
    hops: number;
    message: GossipMessage | DirectMessage;
};
type PeerPigeonNodeEvents = {
    ready: () => void;
    peerConnected: (peerId: string) => void;
    peerDisconnected: (peerId: string) => void;
    graphChanged: (snapshot: PeerGraphSnapshot) => void;
    capacityChanged: (capacities: PeerCapacitySnapshot[]) => void;
    keyDiscovered: (key: PeerPublicKey) => void;
    message: (message: PeerPigeonNodeMessage) => void;
    deliveryProgress: (status: GossipDeliveryStatus) => void;
    deliveryComplete: (status: GossipDeliveryStatus) => void;
    deliveryTimeout: (status: GossipDeliveryStatus) => void;
    aggregateProgress: (status: GossipAggregateDeliveryStatus) => void;
    aggregateSettled: (status: GossipAggregateDeliveryStatus) => void;
    cecrStateChanged: (state: CecrStateSnapshot) => void;
    error: (error: Error) => void;
};
declare class PeerPigeonNode {
    readonly mesh: PartialMesh;
    readonly gossip: GossipProtocol;
    readonly crypto: PeerPigeonCryptoProtocol | null;
    storage: PeerPigeonStorage | null;
    private readonly storageOptions;
    private readonly signalingOptions;
    private serverLink;
    private linking;
    private readonly listAppOption;
    private storageUserId;
    private readonly openedStorages;
    private readonly callbacks;
    private started;
    private relayScoreTimer;
    constructor(options?: PeerPigeonNodeOptions);
    init(): Promise<void>;
    start(): Promise<void>;
    private useServers;
    /** The relay this node is signalling through now ('' until it has one). */
    currentRelay(): string;
    /** The relay this node uses, as a person reads it (a direct relay by its name). */
    currentRelayName(): string;
    /**
     * One report of what this node has and where it is stuck: runtime, WebRTC, the relay, an ICE check,
     * encryption, storage and peers, with `problems` in plain sentences (spec/mesh.md §10). Never rejects.
     * Safe to paste anywhere: it holds no IP address and no key.
     */
    diagnose(options?: {
        ice?: boolean;
        iceTimeoutMs?: number;
    }): Promise<PeerPigeonDiagnosis>;
    /**
     * A storage room of its own (one person's records, say: name it after their key), kept on the
     * same storage servers as this node's room. Listing it reads only what is in it, however much
     * the node's room holds. It syncs on the mesh too, between the nodes that have it open (storage
     * spec §16.2), so a device that has its records gives them to another with no server up.
     * signingKeys: whose changes these are (an account's, after sign-in); by default this node's.
     * owner: a key, for a room only that key writes to (the storage servers take nothing else in it);
     * writes here must then be signed by it.
     * With a whole key pair (qpub and qpriv too), what is written goes in that person's list, signed with a
     * post-quantum signature (spec §20); proofs and qpubOf: as in StorageOptions.
     * Close it with storage.close() when done (the node closes those still open when it stops).
     */
    openStorage(sessionId: string, options?: {
        signingKeys?: {
            pub: string;
            priv: string;
            qpub?: string;
            qpriv?: string;
        } | null;
        owner?: string;
        search?: boolean;
        proofs?: StorageOptions['proofs'];
        qpubOf?: StorageOptions['qpubOf'];
    }): Promise<PeerPigeonStorage>;
    /**
     * List this app in the mesh's directory (APPS_ROOM), only if the app asked (spec/storage.md §13): one record
     * a month per network and site, written by the first visitor who finds none (a record belongs to whoever
     * wrote it first). Browsers on https sites only: not a local or test address, not Node.
     */
    private listInDirectory;
    /** Swarm messages (BLOB_SWARM_TYPE) go here, not to the app's 'message' listeners. */
    private swarmHandler;
    /** This node as the storage link's swarm uses it: reserved direct messages to linked neighbours only. */
    private swarmHost;
    /** Whether this node's relay answers now (not only being tried). */
    private relayAnswers;
    private linkServers;
    getConfig(): Readonly<Required<PartialMeshConfig>>;
    updateConfig(patch: Partial<PartialMeshRuntimeConfig>): Readonly<Required<PartialMeshConfig>>;
    getGraphSnapshot(): PeerGraphSnapshot;
    getPeerCapacity(peerId: string): PeerCapacitySnapshot | null;
    getPeerCapacities(): PeerCapacitySnapshot[];
    getXorDistance(peerId: string, fromPeerId?: string): string | null;
    getHopDistance(peerId: string): number | null;
    getCecrConfig(): Readonly<CecrConfigSnapshot>;
    getCecrState(): CecrStateSnapshot;
    getClientId(): string | null;
    getConnectedPeers(): string[];
    /**
     * A direct message with bytes to a linked neighbour, in one binary frame: it arrives as a 'message'
     * (kind 'direct') whose data is `meta` with `bytes` added. Only to a peer that reads them (one that
     * asked for bytes); false when it can't go (not linked: send without bytes instead).
     */
    sendBytes(peerId: string, meta: Record<string, unknown>, bytes: Uint8Array): boolean;
    /** Bytes waiting in the data channel to a linked neighbour (its send buffer); null when not visible. */
    sendBuffered(peerId: string): number | null;
    getLinkLog(): {
        at: number;
        peer: string;
        event: "up" | "down";
        by: "local" | "remote";
        reason: string;
        links: number;
    }[];
    getDiscoveredPeers(): string[];
    private mediaStreams;
    private fileShares;
    /**
     * Files shared in the room, peer to peer: share a file, list the room's, download one from the peers
     * that have it (checked piece by piece against its ID). Relays never carry them. Made on first use.
     */
    get files(): FileShares;
    /**
     * Media streams in the room, with peers as forwarders (a virtual SFU): publish a camera track, watch a
     * stream. Video goes over side channels on the peers' own links; relays never carry it. Made on first use.
     */
    get media(): MediaStreams;
    /** Another data channel on the WebRTC link to a neighbour (see PartialMesh.openSideChannel). */
    openSideChannel(peerId: string, name: string, init?: {
        ordered?: boolean;
        reliable?: boolean;
        maxRetransmits?: number;
        maxPacketLifeTime?: number;
    }): RTCDataChannel | null;
    /** The role a relay listed this peer with, or null. */
    getPeerRole(peerId: string): string | null;
    /** Dial this peer now, whatever its role. */
    connectToPeer(peerId: string): void;
    getActiveSignalingPeers(): string[];
    /**
     * Leave the relays without leaving the mesh: this node's relay socket is closed, and its storage
     * link's, and none is opened again until resumeRelay(). Open peer links (and the storage servers
     * already linked) stay; peers this one reaches through the mesh can still be dialed, but nobody new
     * finds the room. For showing what a room does when its relays are gone.
     */
    pauseRelay(): boolean;
    /** Back to the relays after pauseRelay(). */
    resumeRelay(): boolean;
    /** Whether pauseRelay() is in force. */
    relayPaused(): boolean;
    private relayPausedNow;
    private emitRelayPaused;
    private readonly relayPauseListeners;
    /** Told when pauseRelay() or resumeRelay() takes effect. Returns a function that stops it. */
    onRelayPaused(listener: (paused: boolean) => void): () => void;
    getGlobalPeers(): string[];
    broadcast(data: unknown, metadata?: Record<string, unknown>, options?: GossipBroadcastOptions): string;
    broadcastReliable(data: unknown, metadata?: Record<string, unknown>, options?: Omit<GossipBroadcastOptions, 'trackDelivery'>): string;
    sendDirect(peerId: string, data: unknown): string | null;
    getDeliveryStatus(messageId: string): GossipDeliveryStatus | null;
    getAggregateDeliveryStatus(messageId: string): GossipAggregateDeliveryStatus | null;
    broadcastEncrypted(plaintext: string, metadata?: Record<string, unknown>, options?: GossipBroadcastOptions): Promise<string>;
    broadcastEncryptedReliable(plaintext: string, metadata?: Record<string, unknown>, options?: Omit<GossipBroadcastOptions, 'trackDelivery'>): Promise<string>;
    sendEncryptedDirect(peerId: string, plaintext: string, timeoutMs?: number): Promise<string>;
    /**
     * This peer's identity, secret keys included: what makes it the owner of its
     * records. Kept in this browser between visits; give it as crypto.keyPair on
     * another device (or after clearing the browser) to be the same person there.
     */
    getKeyPair(): Readonly<PeerPigeonKeyPair>;
    getPublicKey(peerId: string): PeerPublicKey | null;
    getKnownPeerKeys(): PeerPublicKey[];
    requestPeerKey(peerId: string): void;
    waitForPeerKey(peerId: string, timeoutMs?: number): Promise<PeerPublicKey>;
    recoverAfterInactivity(reason?: string): void;
    on<K extends keyof PeerPigeonNodeEvents>(event: K, callback: PeerPigeonNodeEvents[K]): void;
    off<K extends keyof PeerPigeonNodeEvents>(event: K, callback: PeerPigeonNodeEvents[K]): void;
    /** This node's link to the storage servers (null with storage off, or storage.servers false). */
    get storageServers(): StorageServerLink | null;
    /**
     * A pages store (src/pages.ts): a sorted key/value store of any size with full text search, its pages kept on
     * the storage servers. name: which pages store (every device that opens the name opens the same one);
     * passphrase: encrypt it on this device (readers need the same one). Needs storage servers.
     */
    openPages(name: string, options?: Omit<PagesOptions, 'name'>): Promise<PeerPigeonPages>;
    /**
     * A node in the storage servers' scope, on the same relays as this one: for
     * a server (role 'storage', dialing other servers) or a peer's link to them.
     */
    static serverScopeNode(signaling: Pick<PartialMeshConfig, 'signalingServer' | 'signalingServers' | 'automaticSignalingServer' | 'relayDirectory' | 'iceServers'>, options?: Pick<PartialMeshConfig, 'role' | 'dialRoles' | 'maxPeers' | 'minPeers'>): PeerPigeonNode;
    /** A storage server on the same relays as this node's settings (see storage-servers.ts). */
    static storageServer(signaling?: Pick<PartialMeshConfig, 'signalingServer' | 'signalingServers' | 'automaticSignalingServer' | 'relayDirectory' | 'iceServers'>, store?: ServerRecordStore, options?: StorageServerOptions): StorageServer;
    destroy(): Promise<void>;
    private bindComponentEvents;
    private isReservedPayload;
    private emitError;
    private emit;
}

export { APPS_ROOM, type AppListing, BLOB_SWARM_TYPE, type CecrConfigSnapshot, type CecrMembershipRecordSnapshot, type CecrOverlaySnapshot, type CecrStateSnapshot, DEFAULT_CLOSE_SIGNALING_RELAY_COUNT, DEFAULT_SIGNALING_SERVERS, type DaySummary, type EncryptedBroadcastPayload, type EncryptedDirectPayload, type FileDownload, FileShares, type GossipAggregateDeliveryStatus, type GossipBroadcastOptions, type GossipDeliveryStatus, type GossipMessage, GossipProtocol, type GossipProtocolOptions, type GossipStats, type HourSummary, type IceKind, IndexedDbBlobCache, MAX_BLOB_BYTES, MESH_SIGNAL_PAYLOAD_TYPE, type MediaPublishOptions, type MediaStats, type MediaStreamInfo, MediaStreams, MemoryBlobCache, MemoryRoomStatsStore, MemoryServerRecordStore, type MinuteSample, NEGOTIATION_ACTIVE_ICE_DEADLINE_MS, NEGOTIATION_DEAD_TRANSPORT_DEADLINE_MS, NEGOTIATION_OFFER_DEADLINE_MS, type PagesBlobs, type PagesHit, type PagesOptions, type PagesProgress, type PagesRange, type PagesRoom, type PagesSearchResult, PartialMesh, type PartialMeshConfig, type PartialMeshEvents, type PartialMeshRuntimeConfig, type PeerCapacityAdvertisement, type PeerCapacitySnapshot, type PeerConnection, type PeerGraphEdge, type PeerGraphNode, type PeerGraphSnapshot, type PeerPigeonCryptoEvents, type PeerPigeonCryptoOptions, PeerPigeonCryptoProtocol, type PeerPigeonDiagnosis, type PeerPigeonKeyPair, PeerPigeonNode, type PeerPigeonNodeEvents, type PeerPigeonNodeMessage, type PeerPigeonNodeOptions, type PeerPigeonNodeStorageOptions, PeerPigeonPages, PeerPigeonStorage, type PeerPublicKey, type Proof, RELAY_CANDIDATES, RELAY_SCORE_STORAGE_KEY, RELAY_SWITCH_MARGIN, RELAY_VIRTUAL_IDS, type RelayInfo, type RelayKind, type RelayMeasurement, RelayScoreBook, type RoomCipher, type RoomHistory, type RoomNow, RoomStats, type RoomStatsPoint, type RoomStatsStore, STORAGE_REPLICAS, STORAGE_SERVER_NETWORK, STORAGE_SERVER_ROLE, STORAGE_SERVER_ROOM, type ServerRecord, type ServerRecordStore, type SharedFileInfo, type SharedRelayScore, type SignalingRelayCandidate, type StatsPass, type StorageChangeOrigin, type StorageEvents, type StorageOptions, type StoragePutOptions, type StorageRecord, type StorageRetrieveOptions, type StorageSearchHit, StorageServer, StorageServerLink, type StorageServerOptions, type StorageServerStats, type StorageSpace, type StorageSyncFilterContext, type StorageSyncOptions, type StorageUnsubscribe, WroteBook, type WroteKeys, WroteList, type WroteRoot, appListing, blobAddress, checkIce, chooseRelays, clearRememberedLocalRelays, PartialMesh as default, directRelaySupported, discoverClosestSignalingServer, discoverClosestSignalingServers, discoverSignalingRelays, ensureNodeWebRtc, grantText, isHealthy, isMeshSignalPayload, openBlob, ownedRoomOf, packPoints, pagesTerm, pagesWords, rankSignalingServersByDistance, reachableFromThisPage, relayDisplayName, relayNameOf, relayScore, revokeText, roomRoutingKey, sealBlob, selectClosestSignalingServer, sha1Hex, statsText, unpackPoints, validRoom, visitorOf, webRtcSource, withoutAddresses, wroteHash, wroteRoomOf, wroteRootOf, wroteSlotKey, wroteSlotOf, wroteTag };
