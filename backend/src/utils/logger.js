import winston from 'winston';

// PII masking function
const maskPII = (obj) => {
  if (!obj || typeof obj !== 'object') return obj;
  
  const masked = { ...obj };
  const piiFields = ['phone', 'phoneNumber', 'mobile', 'email', 'name', 'customerName'];
  
  for (const field of piiFields) {
    if (masked[field] && typeof masked[field] === 'string') {
      if (field === 'phone' || field === 'phoneNumber' || field === 'mobile') {
        // Mask phone numbers: show only last 4 digits
        masked[field] = masked[field].replace(/(\d{4})$/, '****$1');
      } else {
        // Mask other PII: show only first character
        masked[field] = masked[field].charAt(0) + '*'.repeat(Math.max(0, masked[field].length - 1));
      }
    }
  }
  
  return masked;
};

// Custom format for structured logging
const customFormat = winston.format.combine(
  winston.format.timestamp(),
  winston.format.errors({ stack: true }),
  winston.format.json(),
  winston.format.printf(({ timestamp, level, message, ...meta }) => {
    // Mask PII in metadata if enabled
    const maskedMeta = process.env.MASK_PII === 'true' ? maskPII(meta) : meta;
    
    return JSON.stringify({
      timestamp,
      level,
      message,
      ...maskedMeta
    });
  })
);

// Create logger instance
const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: customFormat,
  defaultMeta: {
    service: 'ai-avatar-backend',
    version: process.env.npm_package_version || '1.0.0'
  },
  transports: [
    // Console transport for development
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.simple()
      )
    })
  ]
});

// Add file transport for production
if (process.env.NODE_ENV === 'production') {
  logger.add(new winston.transports.File({
    filename: 'logs/error.log',
    level: 'error',
    maxsize: 10 * 1024 * 1024, // 10MB
    maxFiles: 5
  }));
  
  logger.add(new winston.transports.File({
    filename: 'logs/combined.log',
    maxsize: 10 * 1024 * 1024, // 10MB
    maxFiles: 10
  }));
}

// Performance timing helper
logger.startTimer = (label, metadata = {}) => {
  const start = Date.now();
  return {
    end: (additionalMetadata = {}) => {
      const duration = Date.now() - start;
      logger.info(`${label} completed`, {
        duration_ms: duration,
        ...metadata,
        ...additionalMetadata
      });
      return duration;
    }
  };
};

// Audio frame logging helper (for debugging)
logger.logAudioFrame = (sessionId, frameInfo) => {
  if (process.env.LOG_LEVEL === 'debug') {
    logger.debug('Audio frame received', {
      sessionId,
      sequence: frameInfo.sequence,
      timestamp: frameInfo.timestamp,
      size: frameInfo.size,
      format: frameInfo.format
    });
  }
};

// LLM interaction logging
logger.logLLMInteraction = (sessionId, prompt, response, duration) => {
  logger.info('LLM interaction', {
    sessionId,
    promptLength: prompt ? prompt.length : 0,
    responseLength: response ? JSON.stringify(response).length : 0,
    duration_ms: duration,
    // Don't log actual content in production for privacy
    promptPreview: process.env.NODE_ENV === 'development' ? prompt?.substring(0, 100) : '[MASKED]',
    responseIntent: response?.intent || 'unknown'
  });
};

// Sheet operation logging
logger.logSheetOperation = (sessionId, operation, orderId, success, duration, error = null) => {
  const logData = {
    sessionId,
    operation,
    orderId,
    success,
    duration_ms: duration
  };
  
  if (error) {
    logData.error = error.message;
  }
  
  if (success) {
    logger.info('Sheet operation successful', logData);
  } else {
    logger.error('Sheet operation failed', logData);
  }
};

export default logger;
