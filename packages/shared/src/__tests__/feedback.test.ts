import { describe, it, expect } from 'bun:test';
import { FeedbackPostBodySchema, type FeedbackPostBody, type FeedbackResponse } from '../feedback';

describe('FeedbackPostBodySchema', () => {
  const validPayload: FeedbackPostBody = {
    experienceId: 'track_123',
    message: 'La app funciona muy bien!',
    idempotencyKey: 'uuid-abc-123',
    createdAt: '2026-06-15T10:00:00Z',
  };

  describe('valid inputs', () => {
    it('accepts a valid payload', () => {
      const result = FeedbackPostBodySchema.safeParse(validPayload);
      expect(result.success).toBe(true);
    });

    it('preserves all fields on parse', () => {
      const result = FeedbackPostBodySchema.parse(validPayload);
      expect(result).toEqual(validPayload);
    });
  });

  describe('experienceId', () => {
    it('rejects missing experienceId', () => {
      const { experienceId, ...rest } = validPayload;
      const result = FeedbackPostBodySchema.safeParse(rest);
      expect(result.success).toBe(false);
    });

    it('rejects empty experienceId', () => {
      const result = FeedbackPostBodySchema.safeParse({ ...validPayload, experienceId: '' });
      expect(result.success).toBe(false);
    });
  });

  describe('message', () => {
    it('rejects missing message', () => {
      const { message, ...rest } = validPayload;
      const result = FeedbackPostBodySchema.safeParse(rest);
      expect(result.success).toBe(false);
    });

    it('rejects empty message', () => {
      const result = FeedbackPostBodySchema.safeParse({ ...validPayload, message: '' });
      expect(result.success).toBe(false);
    });
  });

  describe('idempotencyKey', () => {
    it('rejects missing idempotencyKey', () => {
      const { idempotencyKey, ...rest } = validPayload;
      const result = FeedbackPostBodySchema.safeParse(rest);
      expect(result.success).toBe(false);
    });

    it('rejects empty idempotencyKey', () => {
      const result = FeedbackPostBodySchema.safeParse({ ...validPayload, idempotencyKey: '' });
      expect(result.success).toBe(false);
    });
  });

  describe('createdAt', () => {
    it('rejects missing createdAt', () => {
      const { createdAt, ...rest } = validPayload;
      const result = FeedbackPostBodySchema.safeParse(rest);
      expect(result.success).toBe(false);
    });

    it('rejects empty createdAt', () => {
      const result = FeedbackPostBodySchema.safeParse({ ...validPayload, createdAt: '' });
      expect(result.success).toBe(false);
    });
  });

  describe('type coercion', () => {
    it('rejects non-string experienceId', () => {
      const result = FeedbackPostBodySchema.safeParse({ ...validPayload, experienceId: 123 });
      expect(result.success).toBe(false);
    });
  });

  describe('error messages', () => {
    it('uses the custom required message for a missing field', () => {
      const result = FeedbackPostBodySchema.safeParse({});
      expect(result.success).toBe(false);
      if (!result.success) {
        const messageFor = (field: string) =>
          result.error.issues.find((issue) => issue.path.includes(field))?.message;

        expect(messageFor('experienceId')).toBe(
          'experienceId is required and must be a non-empty string',
        );
        expect(messageFor('message')).toBe('message is required and must be a non-empty string');
      }
    });

    it('does not call a present but wrong value "required"', () => {
      const result = FeedbackPostBodySchema.safeParse({ ...validPayload, experienceId: null });
      expect(result.success).toBe(false);
      if (!result.success) {
        // The helper applies its message only when the value is missing; a null is
        // present and wrong, so zod's own text has to survive.
        expect(result.error.issues[0]?.message).toBe(
          'Invalid input: expected string, received null',
        );
      }
    });

    it('includes field name in required error', () => {
      const result = FeedbackPostBodySchema.safeParse({});
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues.some((i) => i.path.includes('experienceId'))).toBe(true);
        expect(result.error.issues.some((i) => i.path.includes('message'))).toBe(true);
        expect(result.error.issues.some((i) => i.path.includes('idempotencyKey'))).toBe(true);
        expect(result.error.issues.some((i) => i.path.includes('createdAt'))).toBe(true);
      }
    });
  });
});

describe('FeedbackResponse', () => {
  it('is a valid TypeScript interface (compile-time check)', () => {
    const ok: FeedbackResponse = { status: 'ok' };
    const duplicate: FeedbackResponse = { status: 'duplicate' };
    const error: FeedbackResponse = { status: 'error', errors: ['something went wrong'] };
    expect(ok.status).toBe('ok');
    expect(duplicate.status).toBe('duplicate');
    expect(error.errors).toHaveLength(1);
  });
});
