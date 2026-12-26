import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { isIP } from 'class-validator';
import { and, asc, count, desc, eq, ilike, inArray, or, sql, type SQL } from 'drizzle-orm';
import type {
  AllocateTicketIpResponseDto,
  IpAddressDto,
  IpHistoryDto,
  IpImportResultDto,
} from '@alfahd/types';
import { DRIZZLE, type Db, type DbOrTx } from '../../database/database.module.js';
import * as schema from '../../database/schema/index.js';
import type { CreateIpDto, UpdateIpDto, IpQueryDto } from './dto/index.js';

const IMPORT_BATCH_SIZE = 500;

function isIpAddressUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const wrapped = error as {
    code?: string;
    constraint?: string;
    cause?: { code?: string; constraint?: string };
  };
  const constraint = wrapped.constraint ?? wrapped.cause?.constraint;
  const code = wrapped.code ?? wrapped.cause?.code;
  return constraint === 'ip_addresses_address_unique' && (!code || code === '23505');
}

@Injectable()
export class IpService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    @Optional() @InjectQueue('ip-imports') private readonly ipImportsQueue?: Queue,
  ) {}

  async create(dto: CreateIpDto, actorId: string): Promise<IpAddressDto> {
    const trimmedAddress = dto.address.trim();

    // Strict IPv4 validation (reject CIDR, range, or IPv6)
    if (!isIP(trimmedAddress, '4') || trimmedAddress.includes('/')) {
      throw new BadRequestException(
        'Address must be a valid individual IPv4 host address (no CIDR ranges or IPv6)',
      );
    }

    const [existing] = await this.db
      .select()
      .from(schema.ipAddresses)
      .where(eq(schema.ipAddresses.address, trimmedAddress))
      .limit(1);
    if (existing) {
      throw new ConflictException(`IP address "${trimmedAddress}" already exists`);
    }

    try {
      return await this.db.transaction(async (tx) => {
        const [created] = await tx
          .insert(schema.ipAddresses)
          .values({
            address: trimmedAddress,
            status: 'FREE',
            isArchived: false,
            notes: dto.notes,
          })
          .returning();

        await tx
          .insert(schema.ipHistory)
          .values({
            ipId: created.id,
            fromStatus: 'FREE',
            toStatus: 'FREE',
            action: 'CREATE',
            reason: 'Initial creation',
            metadataBefore: null,
            metadataAfter: { notes: created.notes },
            actorId,
          })
          .returning();

        return this.mapToDto(created);
      });
    } catch (error) {
      if (isIpAddressUniqueViolation(error)) {
        throw new ConflictException(`IP address "${trimmedAddress}" already exists`);
      }
      throw error;
    }
  }

  async findById(id: string, dbOrTx: DbOrTx = this.db): Promise<IpAddressDto> {
    const [ip] = await dbOrTx
      .select()
      .from(schema.ipAddresses)
      .where(eq(schema.ipAddresses.id, id))
      .limit(1);
    if (!ip) {
      throw new NotFoundException(`IP address with ID "${id}" was not found`);
    }
    return this.mapToDto(ip);
  }

  async findAll(query: IpQueryDto): Promise<{ items: IpAddressDto[]; total: number }> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const offset = (page - 1) * limit;

    const conditions: (SQL | undefined)[] = [];

    if (query.status) {
      conditions.push(eq(schema.ipAddresses.status, query.status));
    }
    if (query.isArchived !== undefined) {
      conditions.push(eq(schema.ipAddresses.isArchived, query.isArchived));
    }
    if (query.search) {
      const s = `%${query.search.trim()}%`;
      conditions.push(
        or(sql`host(${schema.ipAddresses.address}) ilike ${s}`, ilike(schema.ipAddresses.notes, s)),
      );
    }

    const whereClause = conditions.length ? and(...conditions) : undefined;

    const [items, [{ total }]] = await Promise.all([
      this.db
        .select()
        .from(schema.ipAddresses)
        .where(whereClause)
        .orderBy(desc(schema.ipAddresses.createdAt))
        .limit(limit)
        .offset(offset),
      this.db.select({ total: count() }).from(schema.ipAddresses).where(whereClause),
    ]);

    return {
      items: items.map((ip) => this.mapToDto(ip)),
      total: Number(total),
    };
  }

  async update(
    id: string,
    dto: UpdateIpDto,
    actorId: string,
    externalTx?: DbOrTx,
  ): Promise<IpAddressDto> {
    const run = async (tx: DbOrTx) => {
      const existing = await this.findByIdForUpdate(id, tx);
      if (!existing) {
        throw new NotFoundException(`IP address with ID "${id}" was not found`);
      }

      const normalizedDtoNotes = dto.notes !== undefined ? dto.notes.trim() || null : undefined;
      const normalizedExistingNotes =
        existing.notes !== null ? existing.notes.trim() || null : null;

      if (normalizedDtoNotes !== undefined && normalizedDtoNotes !== normalizedExistingNotes) {
        const [updated] = await tx
          .update(schema.ipAddresses)
          .set({ notes: normalizedDtoNotes, updatedAt: new Date() })
          .where(eq(schema.ipAddresses.id, id))
          .returning();

        let reason: string;
        if (existing.notes === null) {
          reason = `Set notes to "${normalizedDtoNotes}"`;
        } else if (normalizedDtoNotes === null) {
          reason = `Cleared notes (was "${existing.notes}")`;
        } else {
          reason = `Updated notes from "${existing.notes}" to "${normalizedDtoNotes}"`;
        }

        await tx
          .insert(schema.ipHistory)
          .values({
            ipId: id,
            fromStatus: existing.status,
            toStatus: existing.status,
            action: 'UPDATE_METADATA',
            reason,
            metadataBefore: { notes: existing.notes },
            metadataAfter: { notes: normalizedDtoNotes },
            actorId,
          })
          .returning();

        return this.mapToDto(updated);
      }

      return this.mapToDto(existing);
    };

    return externalTx ? run(externalTx) : this.db.transaction(run);
  }

  async reserve(
    id: string,
    reason: string | undefined,
    actorId: string,
    externalTx?: DbOrTx,
  ): Promise<IpAddressDto> {
    const run = async (tx: DbOrTx) => {
      const existing = await this.findByIdForUpdate(id, tx);
      if (!existing) {
        throw new NotFoundException(`IP address with ID "${id}" was not found`);
      }

      if (existing.isArchived) {
        throw new BadRequestException('Cannot reserve an archived IP address');
      }

      if (existing.status === 'RESERVED') {
        throw new ConflictException(`IP address "${existing.address}" is already reserved`);
      }

      const [updated] = await tx
        .update(schema.ipAddresses)
        .set({ status: 'RESERVED', updatedAt: new Date() })
        .where(eq(schema.ipAddresses.id, id))
        .returning();

      await tx
        .insert(schema.ipHistory)
        .values({
          ipId: id,
          fromStatus: 'FREE',
          toStatus: 'RESERVED',
          action: 'RESERVE',
          reason: reason ?? 'Manual admin reservation',
          actorId,
        })
        .returning();

      return this.mapToDto(updated);
    };

    return externalTx ? run(externalTx) : this.db.transaction(run);
  }

  async release(
    id: string,
    reason: string | undefined,
    actorId: string,
    externalTx?: DbOrTx,
  ): Promise<IpAddressDto> {
    const run = async (tx: DbOrTx) => {
      const existing = await this.findByIdForUpdate(id, tx);
      if (!existing) {
        throw new NotFoundException(`IP address with ID "${id}" was not found`);
      }

      if (existing.status === 'FREE') {
        throw new ConflictException(`IP address "${existing.address}" is already free`);
      }

      const [updated] = await tx
        .update(schema.ipAddresses)
        .set({
          status: 'FREE',
          customerId: null,
          updatedAt: new Date(),
        })
        .where(eq(schema.ipAddresses.id, id))
        .returning();

      await tx
        .insert(schema.ipHistory)
        .values({
          ipId: id,
          fromStatus: 'RESERVED',
          toStatus: 'FREE',
          action: 'RELEASE',
          reason: reason ?? 'Manual admin release',
          actorId,
        })
        .returning();

      return this.mapToDto(updated);
    };

    return externalTx ? run(externalTx) : this.db.transaction(run);
  }

  async archive(
    id: string,
    reason: string | undefined,
    actorId: string,
    externalTx?: DbOrTx,
  ): Promise<IpAddressDto> {
    const run = async (tx: DbOrTx) => {
      const existing = await this.findByIdForUpdate(id, tx);
      if (!existing) {
        throw new NotFoundException(`IP address with ID "${id}" was not found`);
      }

      if (existing.status === 'RESERVED') {
        throw new ConflictException(
          `Cannot archive a RESERVED IP address (${existing.address}). Release it first.`,
        );
      }

      if (existing.isArchived) {
        return this.mapToDto(existing);
      }

      const [updated] = await tx
        .update(schema.ipAddresses)
        .set({ isArchived: true, updatedAt: new Date() })
        .where(eq(schema.ipAddresses.id, id))
        .returning();

      await tx
        .insert(schema.ipHistory)
        .values({
          ipId: id,
          fromStatus: existing.status,
          toStatus: existing.status,
          action: 'ARCHIVE',
          reason: reason ?? 'Archived by admin',
          actorId,
        })
        .returning();

      return this.mapToDto(updated);
    };

    return externalTx ? run(externalTx) : this.db.transaction(run);
  }

  async unarchive(
    id: string,
    reason: string | undefined,
    actorId: string,
    externalTx?: DbOrTx,
  ): Promise<IpAddressDto> {
    const run = async (tx: DbOrTx) => {
      const existing = await this.findByIdForUpdate(id, tx);
      if (!existing) {
        throw new NotFoundException(`IP address with ID "${id}" was not found`);
      }

      if (!existing.isArchived) {
        return this.mapToDto(existing);
      }

      const [updated] = await tx
        .update(schema.ipAddresses)
        .set({ isArchived: false, updatedAt: new Date() })
        .where(eq(schema.ipAddresses.id, id))
        .returning();

      await tx
        .insert(schema.ipHistory)
        .values({
          ipId: id,
          fromStatus: existing.status,
          toStatus: existing.status,
          action: 'UNARCHIVE',
          reason: reason ?? 'Restored by admin',
          actorId,
        })
        .returning();

      return this.mapToDto(updated);
    };

    return externalTx ? run(externalTx) : this.db.transaction(run);
  }

  async getHistory(ipId: string): Promise<IpHistoryDto[]> {
    const [existing] = await this.db
      .select()
      .from(schema.ipAddresses)
      .where(eq(schema.ipAddresses.id, ipId))
      .limit(1);
    if (!existing) {
      throw new NotFoundException(`IP address with ID "${ipId}" was not found`);
    }

    const history = await this.db
      .select()
      .from(schema.ipHistory)
      .where(eq(schema.ipHistory.ipId, ipId))
      .orderBy(desc(schema.ipHistory.createdAt));

    return history.map((h) => ({
      id: h.id,
      ipId: h.ipId,
      fromStatus: h.fromStatus,
      toStatus: h.toStatus,
      action: h.action,
      reason: h.reason,
      metadataBefore: (h.metadataBefore as Record<string, unknown> | null) ?? null,
      metadataAfter: (h.metadataAfter as Record<string, unknown> | null) ?? null,
      actorId: h.actorId,
      createdAt: h.createdAt.toISOString(),
    }));
  }

  async enqueueImportCsv(
    fileBuffer: Buffer | undefined,
    actorId: string,
  ): Promise<{ jobId: string }> {
    if (!fileBuffer || fileBuffer.length === 0) {
      throw new BadRequestException('A non-empty CSV file is required');
    }

    if (fileBuffer.length > 5 * 1024 * 1024) {
      throw new BadRequestException('CSV file exceeds maximum size limit of 5MB');
    }

    const text = fileBuffer.toString('utf-8').replace(/^\uFEFF/, '');
    const lines = text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    if (lines.length <= 1) {
      throw new BadRequestException('CSV must contain a header and at least one data row');
    }

    if (lines.length - 1 > 5000) {
      throw new BadRequestException('CSV exceeds maximum limit of 5,000 rows');
    }

    const headerLine = lines[0].toLowerCase();
    const headers = headerLine.split(',').map((h) => h.trim().replace(/^["']|["']$/g, ''));
    if (!headers.includes('address')) {
      throw new BadRequestException('CSV must contain an "address" column header');
    }

    if (!this.ipImportsQueue) {
      throw new BadRequestException('Import queue is not configured');
    }

    const job = await this.ipImportsQueue.add(
      'ip-csv-import',
      {
        type: 'IP_CSV_IMPORT',
        csvContent: text,
        requestedBy: actorId,
      },
      {
        jobId: randomUUID(),
        attempts: 3,
        backoff: { type: 'exponential', delay: 1000 },
      },
    );

    return { jobId: String(job.id) };
  }

  async processImportJob(
    csvContent: string,
    actorId: string,
    jobId: string,
  ): Promise<IpImportResultDto> {
    const clean = csvContent.replace(/^\uFEFF/, '');
    const lines = clean.split(/\r?\n/).map((line) => line.trim());
    while (lines.length > 0 && !lines[lines.length - 1]) lines.pop();

    const headerIndex = lines.findIndex((line) => line.length > 0);
    if (headerIndex < 0 || lines.slice(headerIndex + 1).every((line) => !line)) {
      return { total: 0, inserted: 0, skipped: 0, errors: [] };
    }

    // Header check
    const headerLine = lines[headerIndex].toLowerCase();
    const headers = headerLine.split(',').map((h) => h.trim().replace(/^["']|["']$/g, ''));
    const addressColIndex = headers.indexOf('address');

    if (addressColIndex === -1) {
      throw new BadRequestException('CSV must contain an "address" column header');
    }

    const notesColIndex = headers.indexOf('notes');

    const result: IpImportResultDto = {
      total: lines.slice(headerIndex + 1).filter(Boolean).length,
      inserted: 0,
      skipped: 0,
      errors: [],
    };

    const seenInFile = new Set<string>();
    const candidates: Array<{ address: string; notes: string | null }> = [];

    for (let i = headerIndex + 1; i < lines.length; i++) {
      const rowNum = i + 1; // 1-based physical line index (including header and blank lines)
      if (!lines[i]) {
        continue;
      }
      const parts = lines[i].split(',').map((p) => p.trim().replace(/^["']|["']$/g, ''));
      const rawAddress = parts[addressColIndex];
      const rawNotes = notesColIndex !== -1 ? parts[notesColIndex] : undefined;

      if (!rawAddress) {
        result.errors.push({
          row: rowNum,
          address: '',
          reason: 'Empty address field',
        });
        continue;
      }

      if (!isIP(rawAddress, '4') || rawAddress.includes('/')) {
        result.errors.push({
          row: rowNum,
          address: rawAddress,
          reason: 'Invalid IPv4 host address format (no CIDR or IPv6 allowed)',
        });
        continue;
      }

      if (seenInFile.has(rawAddress)) {
        result.skipped += 1;
        continue;
      }
      seenInFile.add(rawAddress);
      candidates.push({
        address: rawAddress,
        notes: rawNotes || null,
      });
    }

    if (candidates.length === 0) {
      return result;
    }

    const jobReason = `Bulk CSV import (job:${jobId})`;

    await this.db.transaction(async (tx) => {
      for (let offset = 0; offset < candidates.length; offset += IMPORT_BATCH_SIZE) {
        const chunk = candidates.slice(offset, offset + IMPORT_BATCH_SIZE);

        const insertedRows = await tx
          .insert(schema.ipAddresses)
          .values(
            chunk.map((row) => ({
              address: row.address,
              status: 'FREE' as const,
              isArchived: false,
              notes: row.notes,
            })),
          )
          .onConflictDoNothing({ target: schema.ipAddresses.address })
          .returning({
            id: schema.ipAddresses.id,
            address: schema.ipAddresses.address,
            notes: schema.ipAddresses.notes,
          });

        if (insertedRows.length > 0) {
          await tx.insert(schema.ipHistory).values(
            insertedRows.map((row) => ({
              ipId: row.id,
              fromStatus: 'FREE' as const,
              toStatus: 'FREE' as const,
              action: 'CREATE' as const,
              reason: jobReason,
              metadataBefore: null,
              metadataAfter: { notes: row.notes },
              actorId,
            })),
          );
        }

        const insertedAddresses = new Set(insertedRows.map((row) => row.address.split('/')[0]));
        const conflictingAddresses = chunk
          .map((row) => row.address)
          .filter((addr) => !insertedAddresses.has(addr));

        result.inserted += insertedRows.length;

        if (conflictingAddresses.length > 0) {
          const existingJobRows = await tx
            .select({ address: schema.ipAddresses.address })
            .from(schema.ipHistory)
            .innerJoin(schema.ipAddresses, eq(schema.ipHistory.ipId, schema.ipAddresses.id))
            .where(
              and(
                eq(schema.ipHistory.action, 'CREATE'),
                eq(schema.ipHistory.reason, jobReason),
                inArray(schema.ipAddresses.address, conflictingAddresses),
              ),
            );

          const previouslyInsertedByJob = new Set(
            existingJobRows.map((row) => row.address.split('/')[0]),
          ).size;

          result.inserted += previouslyInsertedByJob;
          result.skipped += conflictingAddresses.length - previouslyInsertedByJob;
        }
      }
    });

    return result;
  }

  async importCsv(csvContent: string, actorId: string): Promise<IpImportResultDto> {
    return this.processImportJob(csvContent, actorId, randomUUID());
  }

  /** Allocates the next non-archived FREE IP (`FREE -> RESERVED`) inside the caller-owned transaction. */
  async allocateForTicket(
    ticketId: string,
    ticketNumber: string,
    actorId: string,
    tx: DbOrTx,
  ): Promise<AllocateTicketIpResponseDto> {
    const [candidate] = await tx
      .select()
      .from(schema.ipAddresses)
      .where(and(eq(schema.ipAddresses.status, 'FREE'), eq(schema.ipAddresses.isArchived, false)))
      .orderBy(asc(schema.ipAddresses.address))
      .limit(1)
      .for('update', { skipLocked: true });

    if (!candidate) {
      throw new ConflictException({
        code: 'IP_POOL_EXHAUSTED',
        message: 'No FREE non-archived IP addresses available',
      });
    }

    const [updated] = await tx
      .update(schema.ipAddresses)
      .set({ status: 'RESERVED', updatedAt: new Date() })
      .where(eq(schema.ipAddresses.id, candidate.id))
      .returning();

    if (!updated) {
      throw new ConflictException({
        code: 'IP_POOL_EXHAUSTED',
        message: 'Selected IP address could not be reserved',
      });
    }

    await tx.insert(schema.ipHistory).values({
      ipId: updated.id,
      fromStatus: 'FREE',
      toStatus: 'RESERVED',
      action: 'RESERVE',
      actorId,
      reason: `Allocated for ticket ${ticketNumber}`,
      metadataAfter: { ticketId, ticketNumber },
    });

    return {
      ticketId,
      ipAddress: this.mapToDto(updated),
      alreadyAllocated: false,
    };
  }

  /** Binds a customer UUID onto a RESERVED IP inside the caller-owned transaction (used at install close in A5). */
  async bindCustomer(
    ipId: string,
    customerId: string,
    ticketNumber: string,
    actorId: string,
    tx: DbOrTx,
  ): Promise<IpAddressDto> {
    const existing = await this.findByIdForUpdate(ipId, tx);

    if (!existing) {
      throw new NotFoundException(`IP address ${ipId} not found`);
    }

    if (existing.status !== 'RESERVED') {
      throw new ConflictException({
        code: 'IP_NOT_RESERVED',
        message: `Cannot bind customer to IP "${existing.address}" with status ${existing.status}; IP must be RESERVED`,
      });
    }

    const [updated] = await tx
      .update(schema.ipAddresses)
      .set({ customerId, updatedAt: new Date() })
      .where(eq(schema.ipAddresses.id, existing.id))
      .returning();

    if (!updated) {
      throw new NotFoundException(`IP address ${ipId} not found`);
    }

    await tx.insert(schema.ipHistory).values({
      ipId: updated.id,
      fromStatus: existing.status,
      toStatus: existing.status,
      action: 'UPDATE_METADATA',
      actorId,
      reason: `Bound to customer on ticket ${ticketNumber}`,
    });

    return this.mapToDto(updated);
  }

  private async findByIdForUpdate(id: string, tx: DbOrTx): Promise<schema.IpAddress | null> {
    const [row] = await tx
      .select()
      .from(schema.ipAddresses)
      .where(eq(schema.ipAddresses.id, id))
      .limit(1)
      .for('update');

    return row ?? null;
  }

  private mapToDto(ip: schema.IpAddress): IpAddressDto {
    return {
      id: ip.id,
      address: ip.address,
      status: ip.status,
      isArchived: ip.isArchived,
      customerId: ip.customerId,
      notes: ip.notes,
      createdAt: ip.createdAt.toISOString(),
      updatedAt: ip.updatedAt.toISOString(),
    };
  }
}
