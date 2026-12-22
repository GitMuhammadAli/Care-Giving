/**
 * Centralized Configuration Module
 * =================================
 * Single source of truth for all environment configuration.
 *
 * SWITCHING LOCAL VS THIRD-PARTY:
 * - Open your .env file
 * - Comment/uncomment the appropriate blocks (Local Stack vs Third-Party Stack)
 * - Restart the application
 * - Active providers are determined by: STORAGE_PROVIDER, MAIL_PROVIDER, and service connection details
 *
 * This module supports both configurations without code changes.
 */

import { registerAs } from "@nestjs/config";
import {
  optionalString,
  int,
  bool,
  optionalPassword,
  isDevelopment,
  isProduction,
} from "./env.helpers";

// =============================================================================
// APP CONFIG
// =============================================================================
export const appConfig = registerAs("app", () => ({
  nodeEnv: optionalString("NODE_ENV", "development"),
  port: int("PORT", 4000),
  apiPrefix: optionalString("API_PREFIX", "api/v1"),
  frontendUrl: optionalString("FRONTEND_URL", "http://localhost:4173"),
  isDevelopment: isDevelopment(),
  isProduction: isProduction(),
  // Scalability flags
  enableCronJobs: bool("ENABLE_CRON_JOBS", true),
  enableQueues: bool("ENABLE_QUEUES", true),
  enableRabbitMQ: bool("ENABLE_RABBITMQ", true),
}));

// =============================================================================
// DATABASE CONFIG
// Supports: DATABASE_URL (preferred) or individual DB_* variables
// =============================================================================
export const databaseConfig = registerAs("database", () => {
  const databaseUrl = optionalString("DATABASE_URL");
  const dbSsl = bool("DB_SSL", false);
  const isProd = isProduction();
  // Allow overriding SSL cert validation (default: true for security)
  // Set DB_SSL_REJECT_UNAUTHORIZED=false only if your DB provider requires it
  const rejectUnauthorized = bool("DB_SSL_REJECT_UNAUTHORIZED", true);

  const sslConfig = dbSsl || isProd ? { rejectUnauthorized } : false;

  // Use DATABASE_URL if provided, otherwise build from components
  if (databaseUrl) {
    return {
      type: "postgres" as const,
      url: databaseUrl,
      ssl: sslConfig,
      synchronize: false,
      logging: isDevelopment(),
    };
  }

  return {
    type: "postgres" as const,
    host: optionalString("DB_HOST", "localhost"),
    port: int("DB_PORT", 5432),
    username: optionalString("DB_USERNAME", "postgres"),
    password: optionalString("DB_PASSWORD", ""),
    database: optionalString("DB_DATABASE", "carecircle"),
    ssl: sslConfig,
    synchronize: false,
    logging: isDevelopment(),
  };
});

// =============================================================================
// REDIS CONFIG
// Supports: Local (no TLS/password) or Third-party (TLS + password like Upstash)
// =============================================================================
export const redisConfig = registerAs("redis", () => {
  const host = optionalString("REDIS_HOST", "localhost");
  const port = int("REDIS_PORT", 6379);
  const password = optionalPassword("REDIS_PASSWORD");
  const tls = bool("REDIS_TLS", false);

  // Upstash REST API support (optional, only used if your code needs it)
  const upstashRestUrl = optionalString("UPSTASH_REDIS_REST_URL");
  const upstashRestToken = optionalString("UPSTASH_REDIS_REST_TOKEN");

  return {
    host,
    port,
    password,
    tls,
    // Upstash REST API (optional)
    upstash:
      upstashRestUrl && upstashRestToken
        ? {
            url: upstashRestUrl,
            token: upstashRestToken,
          }
        : null,
  };
});

// =============================================================================
// AMQP/RABBITMQ CONFIG
// Supports: AMQP_URL (preferred) or individual AMQP_* variables
// FREE-TIER OPTIMIZATION (CloudAMQP Little Lemur: 1M messages/month, 20 connections)
// =============================================================================
export const rabbitmqConfig = registerAs("rabbitmq", () => {
  const amqpUrl = optionalString("AMQP_URL");

  // If AMQP_URL is provided, use it directly
  if (amqpUrl) {
    return {
      url: amqpUrl,
      // FREE-TIER: Reduced prefetch to minimize connection usage
      prefetchCount: int("RABBITMQ_PREFETCH", 5), // Reduced from 10
      reconnectTimeInSeconds: int("RABBITMQ_RECONNECT_TIME", 10), // Slower reconnect
      heartbeatIntervalInSeconds: int("RABBITMQ_HEARTBEAT", 60), // Increased from 30
    };
  }

  // Build URL from components
  const host = optionalString("AMQP_HOST", "localhost");
  const user = optionalString("AMQP_USER", "guest");
  const password = optionalString("AMQP_PASSWORD", "guest");
  const vhost = optionalString("AMQP_VHOST", "/");
  const useTls = bool("AMQP_TLS", false);
  const port = useTls ? int("AMQP_TLS_PORT", 5671) : int("AMQP_PORT", 5672);
  const protocol = useTls ? "amqps" : "amqp";

  // Encode vhost properly (/ becomes empty in URL)
  const encodedVhost = vhost === "/" ? "" : encodeURIComponent(vhost);
  const url = `${protocol}://${user}:${password}@${host}:${port}/${encodedVhost}`;

  return {
    url,
    prefetchCount: int("RABBITMQ_PREFETCH", 5),
    reconnectTimeInSeconds: int("RABBITMQ_RECONNECT_TIME", 10),
    heartbeatIntervalInSeconds: int("RABBITMQ_HEARTBEAT", 60),
  };
});

// =============================================================================
// MQTT CONFIG
// Supports: Local or third-party MQTT brokers
// =============================================================================
export const mqttConfig = registerAs("mqtt", () => {
  const host = optionalString("MQTT_HOST", "localhost");
  const useTls = bool("MQTT_TLS", false);
  const port = useTls ? int("MQTT_TLS_PORT", 8883) : int("MQTT_PORT", 1883);
  const username = optionalString("MQTT_USERNAME", "guest");
  const password = optionalString("MQTT_PASSWORD", "guest");

  return {
    host,
    port,
    tls: useTls,
    username,
    password,
  };
});

// =============================================================================
// JWT CONFIG
// =============================================================================
const UNSAFE_JWT_DEFAULTS = [
  "REPLACE_ME_MIN_32_CHARS",
  "your-super-secret-jwt-key-min-32-chars-change-in-production",
  "your-super-secret-refresh-key-min-32-chars-change-in-production",
  "generate-a-strong-64-char-minimum-secret-for-production",
  "generate-another-strong-64-char-minimum-secret-here",
];

export const jwtConfig = registerAs("jwt", () => {
  const secret = optionalString("JWT_SECRET", "REPLACE_ME_MIN_32_CHARS");
  const refreshSecret = optionalString(
    "JWT_REFRESH_SECRET",
    "REPLACE_ME_MIN_32_CHARS"
  );

  // SECURITY: Fail fast in production if using unsafe default secrets
  if (isProduction()) {
    if (UNSAFE_JWT_DEFAULTS.includes(secret)) {
      throw new Error(
        "SECURITY ERROR: JWT_SECRET is using an unsafe default value. " +
          "Generate a secure secret with: node -e \"console.log(require('crypto').randomBytes(64).toString('hex'))\""
      );
    }
    if (UNSAFE_JWT_DEFAULTS.includes(refreshSecret)) {
      throw new Error(
        "SECURITY ERROR: JWT_REFRESH_SECRET is using an unsafe default value. " +
          "Generate a secure secret with: node -e \"console.log(require('crypto').randomBytes(64).toString('hex'))\""
      );
    }
    if (secret.length < 32) {
      throw new Error(
        "SECURITY ERROR: JWT_SECRET must be at least 32 characters long in production."
      );
    }
    if (refreshSecret.length < 32) {
      throw new Error(
        "SECURITY ERROR: JWT_REFRESH_SECRET must be at least 32 characters long in production."
      );
    }
  }

  return {
    secret,
    refreshSecret,
    expiresIn: optionalString("JWT_EXPIRES_IN", "15m"),
    refreshExpiresIn: optionalString("JWT_REFRESH_EXPIRES_IN", "7d"),
  };
});

// =============================================================================
// SECURITY CONFIG
// =============================================================================
const UNSAFE_ENCRYPTION_DEFAULTS = [
  "0123456789abcdef0123456789abcdef",
  "generate-a-32-char-hex-key-here",
];

export const securityConfig = registerAs("security", () => {
  const encryptionKey = optionalString(
    "ENCRYPTION_KEY",
    "0123456789abcdef0123456789abcdef"
  );

  // SECURITY: Fail fast in production if using unsafe default encryption key
  if (isProduction()) {
    if (UNSAFE_ENCRYPTION_DEFAULTS.includes(encryptionKey)) {
      throw new Error(
        "SECURITY ERROR: ENCRYPTION_KEY is using an unsafe default value. " +
          "Generate a secure key with: node -e \"console.log(require('crypto').randomBytes(16).toString('hex'))\""
      );
    }
    if (encryptionKey.length !== 32) {
      throw new Error(
        "SECURITY ERROR: ENCRYPTION_KEY must be exactly 32 hex characters (16 bytes) in production."
      );
    }
  }

  return {
    encryptionKey,
    otpExpiresIn: int("OTP_EXPIRES_IN", 300),
    maxLoginAttempts: int("MAX_LOGIN_ATTEMPTS", 5),
    lockoutDuration: int("LOCKOUT_DURATION", 1800),
  };
});

// =============================================================================
// STORAGE CONFIG
// Provider-aware: Only validates keys for the selected STORAGE_PROVIDER
// =============================================================================
export const storageConfig = registerAs("storage", () => {
  const provider = optionalString("STORAGE_PROVIDER", "cloudinary");

  const config: any = {
    provider,
  };

  // Cloudinary configuration
  if (provider === "cloudinary") {
    config.cloudinary = {
      cloudName: optionalString("CLOUDINARY_CLOUD_NAME"),
      apiKey: optionalString("CLOUDINARY_API_KEY"),
      apiSecret: optionalString("CLOUDINARY_API_SECRET"),
      folder: optionalString("CLOUDINARY_FOLDER", "carecircle"),
      url: optionalString("CLOUDINARY_URL"),
    };
  }

  // S3/MinIO configuration
  if (provider === "s3") {
    config.s3 = {
      accessKeyId: optionalString("AWS_ACCESS_KEY_ID"),
      secretAccessKey: optionalString("AWS_SECRET_ACCESS_KEY"),
      region: optionalString("AWS_REGION", "us-east-1"),
      bucket: optionalString("S3_BUCKET", "carecircle-documents"),
      endpoint: optionalString("S3_ENDPOINT"),
    };
  }

  // Uploadthing configuration
  if (provider === "uploadthing") {
    config.uploadthing = {
      secret: optionalString("UPLOADTHING_SECRET"),
      appId: optionalString("UPLOADTHING_APP_ID"),
    };
  }

  return config;
});

// =============================================================================
// MAIL CONFIG
// Provider-aware: Only validates keys for the selected MAIL_PROVIDER
// EMAIL_FROM/EMAIL_FROM_NAME are fallbacks for MAIL_FROM/MAIL_FROM_NAME
// =============================================================================
export const mailConfig = registerAs("mail", () => {
  const provider = optionalString("MAIL_PROVIDER", "mailtrap");

  // Support EMAIL_FROM as fallback for backward compatibility
  const from =
    optionalString("MAIL_FROM") ||
    optionalString("EMAIL_FROM", "noreply@carecircle.com");
  const fromName =
    optionalString("MAIL_FROM_NAME") ||
    optionalString("EMAIL_FROM_NAME", "CareCircle");

  const config: any = {
    provider,
    from,
    fromName,
  };

  // Mailtrap SMTP configuration
  if (provider === "mailtrap") {
    config.mailtrap = {
      host: optionalString("MAILTRAP_HOST", "sandbox.smtp.mailtrap.io"),
      port: int("MAILTRAP_PORT", 2525),
      user: optionalString("MAILTRAP_USER"),
      pass: optionalString("MAILTRAP_PASS"),
      // Legacy API token support
      token: optionalString("MAILTRAP_TOKEN"),
      inboxId: optionalString("MAILTRAP_INBOX_ID"),
    };
  }

  // Generic SMTP configuration (supports both MAIL_* and SMTP_* naming conventions)
  // This allows compatibility with Brevo, SendGrid, and other SMTP providers
  if (provider === "smtp") {
    config.smtp = {
      host: optionalString("MAIL_HOST") || optionalString("SMTP_HOST"),
      port: int("MAIL_PORT", 0) || int("SMTP_PORT", 587),
      user: optionalString("MAIL_USER") || optionalString("SMTP_USER"),
      password: optionalString("MAIL_PASSWORD") || optionalString("SMTP_PASS"),
      secure: bool("MAIL_SECURE", false) || bool("SMTP_SECURE", false),
    };
  }

  // Resend configuration
  if (provider === "resend") {
    config.resend = {
      apiKey: optionalString("RESEND_API_KEY"),
    };
  }

  // Brevo configuration
  if (provider === "brevo") {
    config.brevo = {
      apiKey: optionalString("BREVO_API_KEY"),
    };
  }

  return config;
});

// =============================================================================
// PUSH NOTIFICATIONS CONFIG
// Only required if your app uses web-push
// =============================================================================
export const pushConfig = registerAs("push", () => {
  const vapidPublicKey = optionalString("NEXT_PUBLIC_VAPID_PUBLIC_KEY");
  const vapidPrivateKey = optionalString("VAPID_PRIVATE_KEY");
  const vapidSubject = optionalString(
    "VAPID_SUBJECT",
    "mailto:admin@carecircle.com"
  );

  return {
    enabled: !!(vapidPublicKey && vapidPrivateKey),
    vapid: {
      publicKey: vapidPublicKey,
      privateKey: vapidPrivateKey,
      subject: vapidSubject,
    },
  };
});

// =============================================================================
// Note: Firebase removed - using Web Push (VAPID) for push notifications
// See pushConfig above for VAPID configuration
// =============================================================================

// =============================================================================
// ANALYTICS CONFIG (Optional)
// =============================================================================
export const analyticsConfig = registerAs("analytics", () => ({
  sentry: {
    dsn: optionalString("SENTRY_DSN"),
  },
  posthog: {
    apiKey: optionalString("POSTHOG_API_KEY"),
    host: optionalString("POSTHOG_HOST", "https://app.posthog.com"),
  },
  mixpanel: {
    token: optionalString("MIXPANEL_TOKEN"),
  },
}));

// =============================================================================
// WEBSOCKET CONFIG
// =============================================================================
export const websocketConfig = registerAs("websocket", () => ({
  url: optionalString("NEXT_PUBLIC_WS_URL", "http://localhost:4000"),
}));

// =============================================================================
// AI CONFIG (Google Gemini)
// =============================================================================
export const aiConfig = registerAs("ai", () => ({
  geminiApiKey: optionalString("GEMINI_API_KEY"),
  enabled: !!optionalString("GEMINI_API_KEY"),
  model: optionalString("GEMINI_MODEL", "gemini-flash-latest"),
  embeddingModel: optionalString("GEMINI_EMBEDDING_MODEL", "gemini-embedding-001"),
}));

// =============================================================================
// EXPORT ALL CONFIGS
// =============================================================================
export default [
  appConfig,
  databaseConfig,
  redisConfig,
  rabbitmqConfig,
  mqttConfig,
  jwtConfig,
  securityConfig,
  storageConfig,
  mailConfig,
  pushConfig,
  analyticsConfig,
  websocketConfig,
  aiConfig,
];
