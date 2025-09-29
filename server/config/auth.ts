import { z } from 'zod';

const participantAuthSchema = z.object({
  participantJwtSecret: z
    .string()
    .min(32, 'PARTICIPANT_JWT_SECRET must be at least 32 characters long'),
  participantJwtTtlSeconds: z.coerce.number().int().positive().default(60 * 60 * 24),
});

export type ParticipantAuthConfig = z.infer<typeof participantAuthSchema>;

let cachedParticipantAuthConfig: ParticipantAuthConfig | null = null;

export function getParticipantAuthConfig(): ParticipantAuthConfig {
  if (!cachedParticipantAuthConfig) {
    const parsed = participantAuthSchema.safeParse({
      participantJwtSecret: process.env.PARTICIPANT_JWT_SECRET,
      participantJwtTtlSeconds: process.env.PARTICIPANT_JWT_TTL_SECONDS,
    });

    if (!parsed.success) {
      const message = parsed.error.errors
        .map((err) => `${err.path.join('.') || 'value'}: ${err.message}`)
        .join(', ');
      throw new Error(`participant auth config invalid: ${message}`);
    }

    cachedParticipantAuthConfig = Object.freeze(parsed.data);
  }

  return cachedParticipantAuthConfig;
}

export function resetParticipantAuthConfigCache() {
  cachedParticipantAuthConfig = null;
}
