import { createHash, randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { transportBytes, transportId, transportPurpose } from "./transport-contract";
import { RND_WORKER_LEASE_SECONDS } from "./worker-auth";

type Database = Pick<PrismaClient, "$queryRaw" | "$executeRaw">;
type Lease = { owner: string; generation: string };
type Receipt = { id: string; purpose: string; state: string; generation: string | null;
  artifact_key: string | null; checksum: string | null; completed_at: Date | null };
export const transportChecksum = createHash("sha256").update(transportBytes).digest("hex");

export async function readTransport(db: Database) {
  const rows = await db.$queryRaw<Receipt[]>`SELECT id,purpose,state,generation,artifact_key,checksum,completed_at
    FROM rnd_transport_job WHERE id = ${transportId}`;
  return rows[0] ?? null;
}

export async function enqueueTransport(db: Database, admin: string) {
  await db.$executeRaw`INSERT INTO rnd_transport_job (id,purpose,created_by)
    VALUES (${transportId},${transportPurpose},${admin}) ON CONFLICT (id) DO NOTHING`;
  return readTransport(db);
}

export async function claimTransport(db: Database, owner: string) {
  const rows = await db.$queryRaw<{id: string; purpose: string; generation: string}[]>`
    UPDATE rnd_transport_job SET state='PROCESSING', owner=${owner}, generation=${randomUUID()}::uuid,
      expires_at=clock_timestamp() + ${RND_WORKER_LEASE_SECONDS} * interval '1 second', artifact_key=NULL, checksum=NULL
    WHERE id=${transportId} AND (state='QUEUED' OR (state='PROCESSING' AND expires_at <= clock_timestamp()))
    RETURNING id,purpose,generation`;
  if (rows[0]) return rows[0];
  // A retry after a lost claim response can recover its own live lease.
  const current = await db.$queryRaw<typeof rows>`SELECT id,purpose,generation FROM rnd_transport_job
    WHERE id=${transportId} AND owner=${owner} AND state='PROCESSING' AND expires_at > clock_timestamp()`;
  return current[0] ?? null;
}

export async function heartbeatTransport(db: Database, {owner, generation}: Lease) {
  return (await db.$executeRaw`UPDATE rnd_transport_job SET
    expires_at=clock_timestamp() + ${RND_WORKER_LEASE_SECONDS} * interval '1 second'
    WHERE id=${transportId} AND owner=${owner} AND generation=${generation}::uuid
    AND state='PROCESSING' AND expires_at > clock_timestamp()`) === 1;
}

export async function recordTransportArtifact(db: Database, lease: Lease,
  storeAndRead: (key: string) => Promise<Uint8Array>) {
  const {owner, generation} = lease;
  if (!await heartbeatTransport(db, lease)) return false;
  const key = `rnd/transport/${transportId}/${generation}.json`;
  const bytes = await storeAndRead(key);
  if (createHash("sha256").update(bytes).digest("hex") !== transportChecksum) return false;
  return (await db.$executeRaw`UPDATE rnd_transport_job SET artifact_key=${key}, checksum=${transportChecksum}
    WHERE id=${transportId} AND owner=${owner} AND generation=${generation}::uuid
    AND state='PROCESSING' AND expires_at > clock_timestamp()`) === 1;
}

export async function finishTransport(db: Database, {owner, generation}: Lease) {
  const rows = await db.$queryRaw<Receipt[]>`UPDATE rnd_transport_job SET state='COMPLETED',
    completed_at=COALESCE(completed_at,clock_timestamp()), expires_at=NULL
    WHERE id=${transportId} AND owner=${owner} AND generation=${generation}::uuid AND checksum=${transportChecksum}
    AND (state='COMPLETED' OR (state='PROCESSING' AND expires_at > clock_timestamp()))
    RETURNING id,purpose,state,generation,artifact_key,checksum,completed_at`;
  return rows[0] ?? null;
}
