# Single-node runtime and direct indexed lookups for <100 users/day

Alfahd EMS is an internal ISP operations application serving fewer than 100 users per day total (<50 concurrent technician and CS sessions), not a high-concurrency multi-replica cluster. For this load, we run BullMQ workers in-process inside the single NestJS API container (see `docs/adr/0003-self-hosted-vps-deployment.md`), default Socket.io to single-node operation (making `@socket.io/redis-adapter` opt-in via configuration only when running more than one API replica), and use direct indexed PostgreSQL lookups instead of Redis read-through caches for low-volume operational checks such as `AttendanceService.isCheckedIn(userId)`.

## Considered Options

- **Separate worker container + mandatory `@socket.io/redis-adapter` + Redis check-in cache with Cairo-midnight TTL.** Rejected for `<100 users/day` because operating a second worker deployment doubles process overhead, mandatory Redis pub/sub adds extra connections for single-node WebSockets, and Redis check-in caching introduces 110+ lines of midnight-TTL invalidation risk to save ~3 indexed primary-key/unique-index reads per second.

## Consequences

- BullMQ async job queues (`reports`, `ip-imports`) and Redis-backed auth sessions/rate limiting remain unchanged.
- If usage ever grows beyond one API replica, set `SOCKETIO_REDIS_ADAPTER_ENABLED=true` to enable `@socket.io/redis-adapter` (with `ioredis` pub/sub clients) and split the BullMQ worker process into its own container. Note: the Redis adapter alone is not enough for `>1` replica — the load balancer must also enable **sticky sessions** (otherwise the Socket.io HTTP long-polling handshake returns `400` with `Session ID unknown`).
