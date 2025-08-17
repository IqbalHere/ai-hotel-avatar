import express from 'express';
import logger from '../utils/logger.js';
import { SheetsService } from '../services/sheets-service.js';
import { TTSService } from '../services/tts-service.js';

const router = express.Router();

// Initialize services
let sheetsService, ttsService;

try {
  sheetsService = new SheetsService();
  ttsService = new TTSService();
} catch (error) {
  logger.error('Failed to initialize admin services', {
    error: error.message
  });
}

// Authentication middleware (x-admin-key only)
const authenticateAdmin = (req, res, next) => {
  const apiKey = req.headers['x-admin-key'] || req.headers['x-api-key'];
  if (apiKey && apiKey === process.env.ADMIN_API_KEY) {
    req.admin = { type: 'api_key' };
    return next();
  }
  logger.warn('Unauthorized admin access attempt', {
    ip: req.ip,
    userAgent: req.get('User-Agent'),
    path: req.path
  });
  return res.status(401).json({ error: 'Unauthorized', message: 'x-admin-key required' });
};

// Apply authentication to all admin routes
router.use(authenticateAdmin);

// Get recent orders
router.get('/orders', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 20;
    const maxLimit = 100;
    
    const effectiveLimit = Math.min(limit, maxLimit);
    
    logger.info('Admin orders request', {
      admin: req.admin.type,
      limit: effectiveLimit,
      ip: req.ip
    });
    
    const orders = await sheetsService.getRecentOrders(effectiveLimit);
    
    res.json({
      orders,
      count: orders.length,
      limit: effectiveLimit,
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    logger.error('Failed to fetch orders for admin', {
      error: error.message,
      admin: req.admin.type
    });
    
    res.status(500).json({
      error: 'Failed to fetch orders',
      message: error.message
    });
  }
});

// Update order status
router.post('/update-status', async (req, res) => {
  try {
    const { order_id, status } = req.body;
    
    if (!order_id || !status) {
      return res.status(400).json({
        error: 'Bad Request',
        message: 'order_id and status are required'
      });
    }
    
    const validStatuses = ['received', 'preparing', 'ready', 'delivered', 'cancelled'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({
        error: 'Bad Request',
        message: `Invalid status. Must be one of: ${validStatuses.join(', ')}`
      });
    }
    
    logger.info('Admin status update request', {
      orderId: order_id,
      newStatus: status,
      admin: req.admin.type,
      ip: req.ip
    });
    
    const updatedOrder = await sheetsService.updateOrder(order_id, {
      status,
      last_updated_by: 'admin',
      last_updated_at: new Date().toISOString()
    });
    
    res.json({
      success: true,
      order: updatedOrder,
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    logger.error('Failed to update order status', {
      error: error.message,
      orderId: req.body.order_id,
      admin: req.admin.type
    });
    
    res.status(500).json({
      error: 'Failed to update status',
      message: error.message
    });
  }
});

// Get order by ID
router.get('/orders/:orderId', async (req, res) => {
  try {
    const { orderId } = req.params;
    
    logger.info('Admin order lookup request', {
      orderId,
      admin: req.admin.type,
      ip: req.ip
    });
    
    const order = await sheetsService.findOrderById(orderId);
    
    if (!order) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Order not found'
      });
    }
    
    res.json({
      order,
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    logger.error('Failed to fetch order by ID', {
      error: error.message,
      orderId: req.params.orderId,
      admin: req.admin.type
    });
    
    res.status(500).json({
      error: 'Failed to fetch order',
      message: error.message
    });
  }
});

// Get service statistics
router.get('/stats', async (req, res) => {
  try {
    logger.info('Admin stats request', {
      admin: req.admin.type,
      ip: req.ip
    });
    
    const stats = {
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      memory: process.memoryUsage(),
      services: {}
    };
    
    // Get service stats
    if (sheetsService) {
      stats.services.sheets = sheetsService.getStats();
    }
    
    if (ttsService) {
      stats.services.tts = ttsService.getStats();
    }
    
    // Add system metrics
    stats.system = {
      platform: process.platform,
      nodeVersion: process.version,
      environment: process.env.NODE_ENV
    };
    
    res.json(stats);
    
  } catch (error) {
    logger.error('Failed to fetch admin stats', {
      error: error.message,
      admin: req.admin.type
    });
    
    res.status(500).json({
      error: 'Failed to fetch stats',
      message: error.message
    });
  }
});

// Cleanup old TTS audio files
router.post('/cleanup', async (req, res) => {
  try {
    const { maxAgeHours = 1 } = req.body;
    const maxAgeMs = maxAgeHours * 60 * 60 * 1000;
    
    logger.info('Admin cleanup request', {
      maxAgeHours,
      admin: req.admin.type,
      ip: req.ip
    });
    
    let cleanupResults = {};
    
    if (ttsService) {
      const cleanedCount = ttsService.cleanupOldAudio(maxAgeMs);
      cleanupResults.ttsAudioFiles = cleanedCount;
    }
    
    res.json({
      success: true,
      cleanup: cleanupResults,
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    logger.error('Failed to perform cleanup', {
      error: error.message,
      admin: req.admin.type
    });
    
    res.status(500).json({
      error: 'Cleanup failed',
      message: error.message
    });
  }
});

// Get audio file (for debugging)
router.get('/audio/:audioId', (req, res) => {
  try {
    const { audioId } = req.params;
    
    if (!ttsService) {
      return res.status(503).json({
        error: 'Service Unavailable',
        message: 'TTS service not available'
      });
    }
    
    const audioData = ttsService.getAudioData(audioId);
    
    if (!audioData) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Audio file not found'
      });
    }
    
    logger.info('Admin audio file access', {
      audioId,
      admin: req.admin.type,
      ip: req.ip
    });
    
    res.set({
      'Content-Type': audioData.contentType,
      'Content-Length': audioData.data.length,
      'Cache-Control': 'public, max-age=3600'
    });
    
    res.send(Buffer.from(audioData.data));
    
  } catch (error) {
    logger.error('Failed to serve audio file', {
      error: error.message,
      audioId: req.params.audioId,
      admin: req.admin.type
    });
    
    res.status(500).json({
      error: 'Failed to serve audio',
      message: error.message
    });
  }
});

// Create test order (for testing)
router.post('/test-order', async (req, res) => {
  try {
    const {
      customer_name = 'Test Customer',
      phone = '+1234567890',
      language = 'en',
      items = [{ item: 'Test Item', qty: 1 }]
    } = req.body;
    
    logger.info('Admin test order creation', {
      admin: req.admin.type,
      ip: req.ip
    });
    
    const testOrder = {
      customer_name,
      phone,
      language,
      items,
      status: 'received',
      notes: 'Test order created by admin'
    };
    
    const createdOrder = await sheetsService.createOrder(testOrder);
    
    res.json({
      success: true,
      order: createdOrder,
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    logger.error('Failed to create test order', {
      error: error.message,
      admin: req.admin.type
    });
    
    res.status(500).json({
      error: 'Failed to create test order',
      message: error.message
    });
  }
});

// Error handler for admin routes
router.use((error, req, res, next) => {
  logger.error('Admin route error', {
    error: error.message,
    stack: error.stack,
    path: req.path,
    method: req.method,
    admin: req.admin?.type
  });
  
  res.status(500).json({
    error: 'Internal Server Error',
    message: process.env.NODE_ENV === 'development' ? error.message : 'Something went wrong'
  });
});

export default router;
