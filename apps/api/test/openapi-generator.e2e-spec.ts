import { describe, expect, it } from 'vitest';
import { generateOpenApiDocument, sortObjectKeysDeep } from '../src/swagger/openapi-document.js';

describe('OpenAPI generator (e2e)', () => {
  it('sortObjectKeysDeep sorts nested object keys deterministically while preserving array order', () => {
    const input = {
      z: 1,
      a: {
        d: [
          { b: 2, a: 1 },
          { z: 9, c: 3 },
        ],
        b: 'value',
      },
      m: null,
    };

    const sorted = sortObjectKeysDeep(input);
    expect(JSON.stringify(sorted)).toBe(
      JSON.stringify({
        a: {
          b: 'value',
          d: [
            { a: 1, b: 2 },
            { c: 3, z: 9 },
          ],
        },
        m: null,
        z: 1,
      }),
    );
  });

  it('generates a deterministic OpenAPI document without Docker', async () => {
    const firstDoc = await generateOpenApiDocument();
    const secondDoc = await generateOpenApiDocument();

    expect(JSON.stringify(firstDoc)).toBe(JSON.stringify(secondDoc));
    expect(firstDoc.info).toMatchObject({
      title: 'Alfahd EMS API',
      description: 'The Alfahd EMS API documentation',
      version: '1.0',
    });
    expect(firstDoc.components?.securitySchemes).toHaveProperty('bearer');

    // Verify expected routes are present (Phase 2 + Phase 3)
    expect(firstDoc.paths).toHaveProperty('/auth/login');
    expect(firstDoc.paths).toHaveProperty('/users');
    expect(firstDoc.paths).toHaveProperty('/attendance');
    expect(firstDoc.paths).toHaveProperty('/attendance/me');
    expect(firstDoc.paths).toHaveProperty('/employees');
    expect(firstDoc.paths).toHaveProperty('/customers');
    expect(firstDoc.paths).toHaveProperty('/tickets');
    expect(firstDoc.paths).toHaveProperty('/dispatch/batches/morning/run');
    expect(firstDoc.paths).toHaveProperty('/dispatch/batches/{id}/confirm');
    expect(firstDoc.paths).toHaveProperty('/dispatch/suggestions/{id}/decision');
    expect(firstDoc.paths).toHaveProperty('/dispatch/redistribute/{technicianId}/preview');
    expect(firstDoc.paths).toHaveProperty('/tracking/live');
    expect(firstDoc.paths).toHaveProperty('/notifications/device-tokens');

    // Verify expected DTO schemas are present
    const schemas = firstDoc.components?.schemas ?? {};
    expect(schemas).toHaveProperty('LoginRequestDto');
    expect(schemas).toHaveProperty('CreateUserRequestDto');
    expect(schemas).toHaveProperty('UserResponseDto');
    expect(schemas).toHaveProperty('AttendanceListResponseDto');
    expect(schemas).toHaveProperty('AttendanceMeResponseDto');
    expect(schemas).toHaveProperty('TicketResponseDto');
    const ticketSchema = schemas['TicketResponseDto'] as {
      properties?: Record<string, unknown>;
    };
    expect(ticketSchema.properties).toHaveProperty('assignedRouterSerial');
    expect(ticketSchema.properties).toHaveProperty('assignedIpAddress');
  });
});
