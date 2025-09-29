import { z } from "zod";

const tokenReturnConfigSchema = z.object({
  adminReturnAddress: z
    .string()
    .min(1, "KAS_ADMIN_RETURN_ADDRESS is required")
    .regex(/^[CG][A-Z0-9]{55}$/i, "KAS_ADMIN_RETURN_ADDRESS must be a valid Stellar address"),
  minimumAmountKas: z
    .string()
    .regex(/^[0-9]+(\.[0-9]{1,7})?$/, "TOKEN_RETURN_MIN_AMOUNT must be a decimal with up to 7 places"),
  launchtubeUrl: z
    .string()
    .url("LAUNCHTUBE_URL must be a valid URL")
    .optional()
    .nullable(),
  launchtubeJwt: z
    .string()
    .min(1, "LAUNCHTUBE_JWT is required when LAUNCHTUBE_URL is set")
    .optional()
    .nullable(),
  launchtubeTimeoutMs: z.coerce.number().int().positive().optional(),
  submissionMode: z
    .enum(['rpc', 'launchtube', 'cli', 'mock'])
    .default('rpc'),
  submissionModeSource: z.enum(['KAS_RPC_MODE', 'TOKEN_RETURN_SUBMIT_MODE', 'default']).default('default'),
});

export type TokenReturnConfig = z.infer<typeof tokenReturnConfigSchema> & {
  launchtubeTimeoutMs?: number;
};

export type LaunchtubeConfig = {
  url: string;
  jwt: string;
  timeoutMs: number;
};

let cachedConfig: TokenReturnConfig | null = null;

function normalizeSubmissionMode(): { mode: TokenReturnConfig['submissionMode']; source: TokenReturnConfig['submissionModeSource']; rawValue?: string } {
  const alias = (process.env.TOKEN_RETURN_SUBMIT_MODE || '').trim();
  const primary = (process.env.KAS_RPC_MODE || '').trim();

  if (primary) {
    const normalized = normalizeMode(primary);
    if (normalized) {
      return { mode: normalized, source: 'KAS_RPC_MODE', rawValue: primary };
    }
  }

  if (alias) {
    const normalized = normalizeMode(alias);
    if (normalized) {
      console.warn('[token-return][config] TOKEN_RETURN_SUBMIT_MODE is deprecated; use KAS_RPC_MODE instead');
      return { mode: normalized, source: 'TOKEN_RETURN_SUBMIT_MODE', rawValue: alias };
    }
  }

  return { mode: 'rpc', source: 'default' };
}

function normalizeMode(value: string): TokenReturnConfig['submissionMode'] | null {
  const normalized = value.trim().toLowerCase();
  if (normalized === 'rpc' || normalized === 'launchtube' || normalized === 'cli' || normalized === 'mock') {
    return normalized;
  }
  return null;
}

export function getTokenReturnConfig(): TokenReturnConfig {
  if (!cachedConfig) {
    const modeInfo = normalizeSubmissionMode();
    const parsed = tokenReturnConfigSchema.safeParse({
      adminReturnAddress: process.env.KAS_ADMIN_RETURN_ADDRESS,
      minimumAmountKas: process.env.TOKEN_RETURN_MIN_AMOUNT,
      launchtubeUrl: process.env.LAUNCHTUBE_URL,
      launchtubeJwt: process.env.LAUNCHTUBE_JWT,
      launchtubeTimeoutMs: process.env.LAUNCHTUBE_TIMEOUT_MS,
      submissionMode: modeInfo.mode,
      submissionModeSource: modeInfo.source,
    });

    if (!parsed.success) {
      const message = parsed.error.errors
        .map((err) => `${err.path.join(".") || "value"}: ${err.message}`)
        .join(", ");
      throw new Error(`token-return config invalid: ${message}`);
    }

    const data = parsed.data;
    const timeoutMs = data.launchtubeTimeoutMs ?? 15000;
    cachedConfig = Object.freeze({ ...data, launchtubeTimeoutMs: timeoutMs });
  }

  return cachedConfig;
}

export function getLaunchtubeConfig(): LaunchtubeConfig | null {
  const config = getTokenReturnConfig();
  const requirePairing = config.submissionMode === 'launchtube';
  if (requirePairing || config.launchtubeUrl || config.launchtubeJwt) {
    if (config.launchtubeUrl && !config.launchtubeJwt) {
      throw new Error('LAUNCHTUBE_JWT must be set when LAUNCHTUBE_URL is provided');
    }
    if (config.launchtubeJwt && !config.launchtubeUrl) {
      throw new Error('LAUNCHTUBE_URL must be set when LAUNCHTUBE_JWT is provided');
    }
  }
  if (config.launchtubeUrl && config.launchtubeJwt) {
    return {
      url: config.launchtubeUrl,
      jwt: config.launchtubeJwt,
      timeoutMs: config.launchtubeTimeoutMs ?? 15000,
    };
  }
  return null;
}

export function getTokenReturnMinimumAmountMinimal(): string {
  const { minimumAmountKas } = getTokenReturnConfig();
  const [ints, frac = ""] = minimumAmountKas.split(".");
  const normalizedInts = (ints || "0").replace(/^0+/, "") || "0";
  const normalizedFrac = (frac + "0000000").slice(0, 7);
  const combined = `${normalizedInts}${normalizedFrac}`.replace(/^0+/, "") || "0";
  return combined;
}

export function getTokenReturnAdminAddress(): string {
  return getTokenReturnConfig().adminReturnAddress;
}

export function resetTokenReturnConfigCache() {
  cachedConfig = null;
}

export function getResolvedSubmissionMode(): TokenReturnConfig['submissionMode'] {
  return getTokenReturnConfig().submissionMode;
}

export function getResolvedSubmissionModeSource(): TokenReturnConfig['submissionModeSource'] {
  return getTokenReturnConfig().submissionModeSource;
}
