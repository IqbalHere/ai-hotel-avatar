import { google } from 'googleapis';
import { GoogleAuth } from 'google-auth-library';
import { v4 as uuidv4 } from 'uuid';
import fs from 'fs/promises';
import logger from '../utils/logger.js';
import { validateOrder, sanitizeCustomerName, sanitizePhoneNumber, sanitizeItemName } from '../utils/validation.js';

export class SheetsService {
  constructor() {
    this.sheetsId = process.env.GOOGLE_SHEETS_ID;
    this.serviceAccountPath = process.env.GOOGLE_SERVICE_ACCOUNT_JSON_PATH;
    this.auth = null;
    this.sheets = null;
    this.retryQueue = new Map();
    
    if (!this.sheetsId) {
      throw new Error('Google Sheets ID is not configured');
    }
    
    this.initializeGoogleSheets();
  }

  async initializeGoogleSheets() {
    try {
      // Load service account credentials
      const credentials = await this.loadServiceAccount();
      
      // Create auth client
      this.auth = new GoogleAuth({
        credentials,
        scopes: [
          'https://www.googleapis.com/auth/spreadsheets',
          'https://www.googleapis.com/auth/drive.file'
        ]
      });

      // Initialize sheets API
      this.sheets = google.sheets({ version: 'v4', auth: this.auth });
      
      // Verify sheet access
      await this.verifySheetAccess();
      
      logger.info('Google Sheets service initialized', {
        sheetsId: this.sheetsId
      });
      
    } catch (error) {
      logger.error('Failed to initialize Google Sheets service', {
        error: error.message,
        sheetsId: this.sheetsId
      });
      throw error;
    }
  }

  async loadServiceAccount() {
    try {
      const credentialsData = await fs.readFile(this.serviceAccountPath, 'utf8');
      return JSON.parse(credentialsData);
    } catch (error) {
      // Try from environment variable as fallback
      if (process.env.GOOGLE_SERVICE_ACCOUNT_JSON) {
        return JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON);
      }
      throw new Error(`Could not load service account from ${this.serviceAccountPath}`);
    }
  }

  async verifySheetAccess() {
    try {
      const response = await this.sheets.spreadsheets.get({
        spreadsheetId: this.sheetsId
      });
      
      // Check if 'Orders' sheet exists
      const ordersSheet = response.data.sheets.find(
        sheet => sheet.properties.title === 'Orders'
      );
      
      if (!ordersSheet) {
        logger.warn('Orders sheet not found, creating it');
        await this.createOrdersSheet();
      }
      
      logger.info('Sheet access verified', {
        sheetName: response.data.properties.title,
        sheetsCount: response.data.sheets.length
      });
      
    } catch (error) {
      throw new Error(`Cannot access Google Sheet: ${error.message}`);
    }
  }

  async createOrdersSheet() {
    try {
      // Create the Orders sheet
      await this.sheets.spreadsheets.batchUpdate({
        spreadsheetId: this.sheetsId,
        requestBody: {
          requests: [
            {
              addSheet: {
                properties: {
                  title: 'Orders',
                  gridProperties: {
                    rowCount: 1000,
                    columnCount: 12
                  }
                }
              }
            }
          ]
        }
      });

      // Add header row
      const headers = [
        'order_id',
        'created_at', 
        'customer_name',
        'phone',
        'language',
        'items_json',
        'quantities',
        'status',
        'eta_minutes',
        'notes',
        'last_updated_by',
        'last_updated_at'
      ];

      await this.sheets.spreadsheets.values.update({
        spreadsheetId: this.sheetsId,
        range: 'Orders!A1:L1',
        valueInputOption: 'RAW',
        requestBody: {
          values: [headers]
        }
      });

      logger.info('Orders sheet created with headers');
      
    } catch (error) {
      throw new Error(`Failed to create Orders sheet: ${error.message}`);
    }
  }

  async createOrder(orderData) {
    const timer = logger.startTimer('sheets-create-order');
    
    try {
      // Validate and sanitize order data
      const validatedOrder = validateOrder(orderData);
      
      // Sanitize fields
      validatedOrder.customer_name = sanitizeCustomerName(validatedOrder.customer_name);
      if (validatedOrder.phone) {
        validatedOrder.phone = sanitizePhoneNumber(validatedOrder.phone);
      }
      validatedOrder.items = validatedOrder.items.map(item => ({
        item: sanitizeItemName(item.item),
        qty: item.qty
      }));

      // Generate order ID if not provided
      if (!validatedOrder.order_id) {
        validatedOrder.order_id = `${new Date().toISOString().split('T')[0]}-${uuidv4()}`;
      }

      // Prepare row data
      const rowData = this.formatOrderForSheet(validatedOrder);
      
      // Use retry mechanism for reliability
  const result = await this.withRetry(
        () => this.appendRowToSheet(rowData),
        `create-order-${validatedOrder.order_id}`
      );

      logger.logSheetOperation(
        'unknown', // sessionId not available here
        'create',
        validatedOrder.order_id,
        true,
        timer.end()
      );

      const updatedRows = result?.data?.updates?.updatedRows ?? 1;
      return {
        ...validatedOrder,
        rowNumber: updatedRows
      };
      
    } catch (error) {
      logger.logSheetOperation(
        'unknown',
        'create',
        orderData.order_id,
        false,
        timer.end(),
        error
      );
      throw error;
    }
  }

  async updateOrder(orderId, updateData) {
    const timer = logger.startTimer('sheets-update-order');
    
    try {
      // Find the order row
      const existingOrder = await this.findOrderById(orderId);
      if (!existingOrder) {
        throw new Error(`Order not found: ${orderId}`);
      }

      // Merge update data with existing order
      const updatedOrder = {
        ...existingOrder,
        ...updateData,
        last_updated_by: 'user_voice',
        last_updated_at: new Date().toISOString()
      };

      // Sanitize updated fields
      if (updatedOrder.customer_name) {
        updatedOrder.customer_name = sanitizeCustomerName(updatedOrder.customer_name);
      }
      if (updatedOrder.phone) {
        updatedOrder.phone = sanitizePhoneNumber(updatedOrder.phone);
      }
      if (updatedOrder.items) {
        updatedOrder.items = updatedOrder.items.map(item => ({
          item: sanitizeItemName(item.item),
          qty: item.qty
        }));
      }

      // Format for sheet
      const rowData = this.formatOrderForSheet(updatedOrder);
      
      // Update the specific row
      const result = await this.withRetry(
        () => this.updateSheetRow(existingOrder.rowNumber, rowData),
        `update-order-${orderId}`
      );

      logger.logSheetOperation(
        'unknown',
        'update',
        orderId,
        true,
        timer.end()
      );

      return updatedOrder;
      
    } catch (error) {
      logger.logSheetOperation(
        'unknown',
        'update',
        orderId,
        false,
        timer.end(),
        error
      );
      throw error;
    }
  }

  async findOrderById(orderId) {
    try {
      const orders = await this.getAllOrders();
      return orders.find(order => order.order_id === orderId);
    } catch (error) {
      logger.error('Error finding order by ID', {
        orderId,
        error: error.message
      });
      throw error;
    }
  }

  async findLatestOrder(phone) {
    if (!phone) {
      throw new Error('Phone number is required to find order');
    }

    try {
      const sanitizedPhone = sanitizePhoneNumber(phone);
      const orders = await this.getAllOrders();
      
      // Find orders for this phone number, sorted by creation date
      const userOrders = orders
        .filter(order => order.phone === sanitizedPhone)
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

      return userOrders.length > 0 ? userOrders[0] : null;
      
    } catch (error) {
      logger.error('Error finding latest order', {
        phone: phone.substring(0, 4) + '****', // Mask phone in logs
        error: error.message
      });
      throw error;
    }
  }

  async getAllOrders(limit = 100) {
    try {
      const response = await this.sheets.spreadsheets.values.get({
        spreadsheetId: this.sheetsId,
        range: `Orders!A2:L${limit + 1}` // Skip header row
      });

      if (!response.data.values) {
        return [];
      }

      return response.data.values.map((row, index) => this.parseOrderFromSheet(row, index + 2));
      
    } catch (error) {
      logger.error('Error fetching orders from sheet', {
        error: error.message
      });
      throw error;
    }
  }

  formatOrderForSheet(order) {
    const now = new Date().toISOString();
    
    return [
      order.order_id,
      order.created_at || now,
      order.customer_name,
      order.phone || '',
      order.language,
      JSON.stringify(order.items),
      this.formatQuantitiesReadable(order.items),
      order.status || 'received',
      order.eta_minutes || '',
      order.notes || '',
      order.last_updated_by || 'system',
      order.last_updated_at || now
    ];
  }

  parseOrderFromSheet(row, rowNumber) {
    if (!row || row.length < 12) {
      return null;
    }

    try {
      return {
        order_id: row[0],
        created_at: row[1],
        customer_name: row[2],
        phone: row[3],
        language: row[4],
        items: row[5] ? JSON.parse(row[5]) : [],
        quantities: row[6],
        status: row[7],
        eta_minutes: row[8] ? parseInt(row[8]) : null,
        notes: row[9],
        last_updated_by: row[10],
        last_updated_at: row[11],
        rowNumber
      };
    } catch (error) {
      logger.error('Error parsing order from sheet row', {
        rowNumber,
        error: error.message
      });
      return null;
    }
  }

  formatQuantitiesReadable(items) {
    return items
      .map(item => `${item.qty} ${item.item}`)
      .join(', ');
  }

  async appendRowToSheet(rowData) {
    return await this.sheets.spreadsheets.values.append({
      spreadsheetId: this.sheetsId,
      range: 'Orders!A:L',
      valueInputOption: 'RAW',
      insertDataOption: 'INSERT_ROWS',
      requestBody: {
        values: [rowData]
      }
    });
  }

  async updateSheetRow(rowNumber, rowData) {
    return await this.sheets.spreadsheets.values.update({
      spreadsheetId: this.sheetsId,
      range: `Orders!A${rowNumber}:L${rowNumber}`,
      valueInputOption: 'RAW',
      requestBody: {
        values: [rowData]
      }
    });
  }

  async withRetry(operation, operationId, maxRetries = 3) {
    let lastError;
    
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const result = await operation();
        
        // Remove from retry queue on success
        this.retryQueue.delete(operationId);
        
        return result;
        
      } catch (error) {
        lastError = error;
        
        logger.warn('Sheet operation failed, retrying', {
          operationId,
          attempt,
          maxRetries,
          error: error.message
        });

        // Add to retry queue
        this.retryQueue.set(operationId, {
          operation,
          attempt,
          lastError: error,
          timestamp: Date.now()
        });

        // Exponential backoff: 1s, 3s, 9s
        const delayMs = Math.pow(3, attempt - 1) * 1000;
        
        if (attempt < maxRetries) {
          await new Promise(resolve => setTimeout(resolve, delayMs));
        }
      }
    }

    throw new Error(`Sheet operation failed after ${maxRetries} attempts: ${lastError.message}`);
  }

  // Health check method
  async healthCheck() {
    try {
      await this.sheets.spreadsheets.get({
        spreadsheetId: this.sheetsId
      });
      return true;
    } catch (error) {
      logger.error('Sheets health check failed', {
        error: error.message
      });
      return false;
    }
  }

  // Get service statistics
  getStats() {
    return {
      retryQueueSize: this.retryQueue.size,
      sheetsId: this.sheetsId,
      authInitialized: !!this.auth,
      sheetsInitialized: !!this.sheets
    };
  }

  // Admin method to get recent orders
  async getRecentOrders(limit = 20) {
    try {
      const orders = await this.getAllOrders(limit);
      
      // Sort by creation date (newest first)
      return orders
        .filter(order => order) // Remove null entries
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
        .slice(0, limit);
        
    } catch (error) {
      logger.error('Error fetching recent orders', {
        error: error.message
      });
      throw error;
    }
  }
}
