import express from 'express';
import logger from '../utils/logger.js';
import { SpeechService } from '../services/speech-service.js';
import { LLMService } from '../services/llm-service.js';
import { SheetsService } from '../services/sheets-service.js';
import { TTSService } from '../services/tts-service.js';

const router = express.Router();

// Initialize services for health checks
let speechService, llmService, sheetsService, ttsService;

try {
  speechService = new SpeechService('health-check');
  llmService = new LLMService();
  sheetsService = new SheetsService();
  ttsService = new TTSService();
} catch (error) {
  logger.error('Failed to initialize services for health check', {
    error: error.message
  });
}

// Basic health check
router.get('/', async (req, res) => {
  const startTime = Date.now();
  
  try {
    const healthStatus = {
      status: 'ok',
      timestamp: new Date().toISOString(),
      environment: process.env.NODE_ENV,
      version: process.env.npm_package_version || '1.0.0',
      uptime: process.uptime(),
      memory: process.memoryUsage(),
      responseTime: 0,
      services: {}
    };

    // Quick service availability checks
    const serviceChecks = await Promise.allSettled([
      checkSpeechService(),
      checkLLMService(),
      checkSheetsService(),
      checkTTSService()
    ]);

    const svc = {
      speech: serviceChecks[0].status === 'fulfilled' ? serviceChecks[0].value : { status: 'error' },
      llm: serviceChecks[1].status === 'fulfilled' ? serviceChecks[1].value : { status: 'error' },
      sheets: serviceChecks[2].status === 'fulfilled' ? serviceChecks[2].value : { status: 'error' },
      tts: serviceChecks[3].status === 'fulfilled' ? serviceChecks[3].value : { status: 'error' }
    };
    // Acceptance format: booleans for services
    healthStatus.services = {
      sheets: svc.sheets.status === 'ok',
      llm: svc.llm.status === 'ok',
      speech: svc.speech.status === 'ok',
      tts: svc.tts.status === 'ok'
    };

    // Determine overall status
  const failed = Object.values(healthStatus.services).filter(v => v === false);
  if (failed.length > 0) {
      healthStatus.status = 'degraded';
    }

    healthStatus.responseTime = Date.now() - startTime;

    logger.info('Health check completed', {
      status: healthStatus.status,
      responseTime: healthStatus.responseTime,
      failedCount: failed.length
    });

  res.status(healthStatus.status === 'ok' ? 200 : 503).json(healthStatus);
    
  } catch (error) {
    logger.error('Health check failed', {
      error: error.message,
      responseTime: Date.now() - startTime
    });

    res.status(500).json({
      status: 'error',
      timestamp: new Date().toISOString(),
      error: 'Health check failed',
      responseTime: Date.now() - startTime
    });
  }
});

// Detailed health check
router.get('/detailed', async (req, res) => {
  const startTime = Date.now();
  
  try {
    const detailedHealth = {
      status: 'ok',
      timestamp: new Date().toISOString(),
      environment: process.env.NODE_ENV,
      version: process.env.npm_package_version || '1.0.0',
      uptime: process.uptime(),
      system: {
        memory: process.memoryUsage(),
        cpuUsage: process.cpuUsage(),
        platform: process.platform,
        nodeVersion: process.version
      },
      services: {},
      configuration: {
        maxSessionsPerIP: process.env.MAX_SESSIONS_PER_IP,
        logLevel: process.env.LOG_LEVEL,
        maskPII: process.env.MASK_PII
      }
    };

    // Comprehensive service checks
    const serviceResults = await Promise.allSettled([
      performDetailedSpeechCheck(),
      performDetailedLLMCheck(),
      performDetailedSheetsCheck(),
      performDetailedTTSCheck()
    ]);

    detailedHealth.services = {
      speech: serviceResults[0].status === 'fulfilled' ? serviceResults[0].value : { status: 'error', error: serviceResults[0].reason?.message },
      llm: serviceResults[1].status === 'fulfilled' ? serviceResults[1].value : { status: 'error', error: serviceResults[1].reason?.message },
      sheets: serviceResults[2].status === 'fulfilled' ? serviceResults[2].value : { status: 'error', error: serviceResults[2].reason?.message },
      tts: serviceResults[3].status === 'fulfilled' ? serviceResults[3].value : { status: 'error', error: serviceResults[3].reason?.message }
    };

    // Determine overall status
    const failedServices = Object.values(detailedHealth.services).filter(service => service.status === 'error');
    if (failedServices.length > 0) {
      detailedHealth.status = 'degraded';
    }

    detailedHealth.responseTime = Date.now() - startTime;

    res.status(detailedHealth.status === 'ok' ? 200 : 503).json(detailedHealth);
    
  } catch (error) {
    logger.error('Detailed health check failed', {
      error: error.message,
      responseTime: Date.now() - startTime
    });

    res.status(500).json({
      status: 'error',
      timestamp: new Date().toISOString(),
      error: 'Detailed health check failed',
      responseTime: Date.now() - startTime
    });
  }
});

// Readiness probe (for Kubernetes)
router.get('/ready', async (req, res) => {
  try {
    // Check if all critical services are ready
    const criticalServices = await Promise.allSettled([
      checkSheetsService(), // Critical for order processing
      checkLLMService()     // Critical for intent processing
    ]);

    const failedCritical = criticalServices.filter(result => result.status === 'rejected');
    
    if (failedCritical.length > 0) {
      return res.status(503).json({
        status: 'not ready',
        timestamp: new Date().toISOString(),
        reason: 'Critical services not ready'
      });
    }

    res.json({
      status: 'ready',
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    res.status(503).json({
      status: 'not ready',
      timestamp: new Date().toISOString(),
      error: error.message
    });
  }
});

// Liveness probe (for Kubernetes)
router.get('/live', (req, res) => {
  res.json({
    status: 'alive',
    timestamp: new Date().toISOString(),
    uptime: process.uptime()
  });
});

// Service-specific health checks
async function checkSpeechService() {
  if (!speechService) {
    return { status: 'error', error: 'Service not initialized' };
  }
  
  try {
    return {
      status: 'ok',
      region: process.env.AZURE_SPEECH_REGION,
      initialized: true
    };
  } catch (error) {
    return { status: 'error', error: error.message };
  }
}

async function checkLLMService() {
  if (!llmService) {
    return { status: 'error', error: 'Service not initialized' };
  }
  
  try {
    const stats = llmService.getStats();
    return {
      status: 'ok',
      ...stats
    };
  } catch (error) {
    return { status: 'error', error: error.message };
  }
}

async function checkSheetsService() {
  if (!sheetsService) {
    return { status: 'error', error: 'Service not initialized' };
  }
  
  try {
    const isHealthy = await sheetsService.healthCheck();
    const stats = sheetsService.getStats();
    
    return {
      status: isHealthy ? 'ok' : 'error',
      ...stats
    };
  } catch (error) {
    return { status: 'error', error: error.message };
  }
}

async function checkTTSService() {
  if (!ttsService) {
    return { status: 'error', error: 'Service not initialized' };
  }
  
  try {
    const stats = ttsService.getStats();
    return {
      status: 'ok',
      ...stats
    };
  } catch (error) {
    return { status: 'error', error: error.message };
  }
}

// Detailed service checks (with actual API calls)
async function performDetailedSpeechCheck() {
  const basicCheck = await checkSpeechService();
  if (basicCheck.status === 'error') {
    return basicCheck;
  }
  
  // Add more detailed checks here if needed
  return {
    ...basicCheck,
    lastCheck: new Date().toISOString()
  };
}

async function performDetailedLLMCheck() {
  const basicCheck = await checkLLMService();
  if (basicCheck.status === 'error') {
    return basicCheck;
  }
  
  try {
    // Perform actual health check call
    const isHealthy = await llmService.healthCheck();
    
    return {
      ...basicCheck,
      healthCheckPassed: isHealthy,
      lastCheck: new Date().toISOString()
    };
  } catch (error) {
    return { status: 'error', error: error.message };
  }
}

async function performDetailedSheetsCheck() {
  const basicCheck = await checkSheetsService();
  if (basicCheck.status === 'error') {
    return basicCheck;
  }
  
  return {
    ...basicCheck,
    lastCheck: new Date().toISOString()
  };
}

async function performDetailedTTSCheck() {
  const basicCheck = await checkTTSService();
  if (basicCheck.status === 'error') {
    return basicCheck;
  }
  
  try {
    // Perform actual health check
    const isHealthy = await ttsService.healthCheck();
    
    return {
      ...basicCheck,
      healthCheckPassed: isHealthy,
      lastCheck: new Date().toISOString()
    };
  } catch (error) {
    return { status: 'error', error: error.message };
  }
}

export default router;
