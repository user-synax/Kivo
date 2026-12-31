import logger from "../lib/logger.js";

// Request logging via pino. Skips health checks to reduce noise.
export function requestLogger(req, res, next) {
  if (req.url === "/health") return next();
  const start = Date.now();
  res.on("finish", () => {
    logger.info(
      {
        method: req.method,
        url: req.originalUrl,
        status: res.statusCode,
        responseTime: Date.now() - start,
        userId: req.user?.userId || "anonymous",
        contentLength: req.headers["content-length"] || 0,
        userAgent: req.headers["user-agent"],
        ip: req.ip,
      },
      "request",
    );
  });
  next();
}
