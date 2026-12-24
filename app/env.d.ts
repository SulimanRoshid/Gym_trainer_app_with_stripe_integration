type AppEnv = {
  DB: D1Database;
  BOOK_LIMIT: RateLimit;
  EMAIL_LIMIT: RateLimit;
  EMAIL: SendEmail;
  /** Signs one-time codes and login tokens. */
  CODE_SECRET: string;
  STRIPE_SECRET_KEY: string;
  STRIPE_PUBLISHABLE_KEY: string;
  STRIPE_WEBHOOK_SECRET: string;
};
interface Env extends AppEnv {}
declare namespace Cloudflare { interface Env extends AppEnv {} }
