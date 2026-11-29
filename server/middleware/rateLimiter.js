/**
 * @file rateLimiter.js
 * @description Production in-memory sliding-window rate limiting middleware.
 * Protects Express API endpoints from denial-of-service, brute force, and runaway client requests.
 * Zero external dependencies; includes automated memory pruning to prevent memory leaks.
 */

export function createRateLimiter(options = {}) {
  const {
    windowMs = 60 * 1000, // 1 minute default
    max = 120, // 120 requests per minute default
    message = 'Too many requests from this IP, please try again later.',
    keyGenerator = (req) => {
      return req.ip || req.socket?.remoteAddress || 'unknown-client';
    },
    skip = (req) => {
      // In automated test runs, allow bypass if header x-test-bypass-rate-limit is provided
      if (process.env.NODE_ENV === 'test' && req.headers['x-test-bypass-rate-limit'] === 'true') {
        return true;
      }
      return false;
    }
  } = options;

  // Store: Map<IP, { count: number, resetTime: number }>
  const hits = new Map();

  // Prune expired records every 2 minutes
  const pruneTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, record] of hits.entries()) {
      if (now > record.resetTime) {
        hits.delete(key);
      }
    }
  }, 2 * 60 * 1000);

  // Unref timer so it doesn't block Node process exit
  if (pruneTimer.unref) {
    pruneTimer.unref();
  }

  const rateLimiterMiddleware = (req, res, next) => {
    if (skip(req)) {
      return next();
    }

    const key = keyGenerator(req);
    const now = Date.now();

    let record = hits.get(key);

    if (!record || now > record.resetTime) {
      record = {
        count: 1,
        resetTime: now + windowMs
      };
      hits.set(key, record);
    } else {
      record.count += 1;
    }

    const remaining = Math.max(0, max - record.count);
    const resetSeconds = Math.ceil((record.resetTime - now) / 1000);

    // Standard RFC RateLimit headers
    res.setHeader('RateLimit-Limit', max);
    res.setHeader('RateLimit-Remaining', remaining);
    res.setHeader('RateLimit-Reset', resetSeconds);

    if (record.count > max) {
      res.setHeader('Retry-After', resetSeconds);
      return res.status(429).json({
        success: false,
        error: 'Too Many Requests',
        message,
        retryAfterSeconds: resetSeconds
      });
    }

    next();
  };

  rateLimiterMiddleware.reset = () => {
    hits.clear();
  };

  return rateLimiterMiddleware;
}

// Global API limiter: 180 requests per minute
export const apiLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 180,
  message: 'API rate limit exceeded. Please wait 60 seconds before making additional requests.'
});

// Stricter limiter for AI/ML inference routes: 60 requests per minute
export const aiLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 60,
  message: 'AI inference rate limit exceeded. Please wait before submitting more AI requests.'
});

// Limiter for Voice Gateway (STT and TTS) routes: 60 requests per minute
export const voiceLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 60,
  message: 'Voice service rate limit exceeded. Please wait a moment before sending more speech requests.'
});

export default { createRateLimiter, apiLimiter, aiLimiter, voiceLimiter };

