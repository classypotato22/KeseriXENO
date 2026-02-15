/**
 * Shop Admin Routes
 * 
 * API endpoints for shop management from web panel:
 * - List shop items
 * - Add/Edit/Delete items
 * - Manage user inventories
 * - View shop statistics
 * 
 * All endpoints are guild-scoped for server isolation.
 */

const express = require('express');
const router = express.Router();

const { requireAdmin } = require('../auth/session');
const { adminLimiter } = require('../middleware/rateLimiter');
const { handleValidation } = require('../middleware/validator');
const { body, param, query, validationResult } = require('express-validator');

// Import models and services
const ShopItem = require('../../models/ShopItem');
const UserInventory = require('../../models/UserInventory');
const Trade = require('../../models/Trade');

// Apply rate limiting and admin check
router.use(adminLimiter);
router.use(requireAdmin);

// ============================================================================
// VALIDATION MIDDLEWARE
// ============================================================================

const validateGuildId = param('guildId')
    .isString()
    .matches(/^\d{17,19}$/)
    .withMessage('Invalid guild ID');

const validateItemName = body('name')
    .isString()
    .trim()
    .isLength({ min: 1, max: 100 })
    .withMessage('Item name must be 1-100 characters');

const isIntCustom = (min = 0) => (value) => {
    const num = typeof value === 'number' ? value : Number(value);
    if (!Number.isInteger(num) || num < min) return false;
    return true;
};

const isBoolCustom = (value) => {
    return typeof value === 'boolean' || value === 'true' || value === 'false' || value === '0' || value === '1';
};

const validateItemData = [
    body('name').isString().trim().isLength({ min: 1, max: 100 }).withMessage('Item name must be 1-100 characters'),
    body('description').optional({ values: 'falsy' }).isString().isLength({ max: 500 }),
    body('price').custom((value) => {
        const num = Number(value);
        return Number.isInteger(num) && num >= 0;
    }).withMessage('Price must be a non-negative integer'),
    body('icon').optional({ values: 'falsy' }).isString().isLength({ max: 50 }),
    body('stockRemaining').optional().custom((value) => {
        const num = Number(value);
        return Number.isInteger(num) && num >= -1;
    }).withMessage('Stock must be -1 or greater')
];

// ============================================================================
// SHOP ITEM ENDPOINTS
// ============================================================================

/**
 * GET /api/admin/shop/:guildId/items
 * List all shop items for a guild
 */
router.get(
    '/:guildId/items',
    validateGuildId,
    handleValidation,
    async (req, res) => {
        try {
            const { guildId } = req.params;
            const { category, search } = req.query;

            let query = { guildId };
            
            if (category) {
                query.category = category;
            }
            
            if (search) {
                query.name = { $regex: search, $options: 'i' };
            }

            const items = await ShopItem.find(query)
                .sort({ category: 1, name: 1 })
                .lean();

            // Get statistics
            const totalItems = items.length;
            const inStockItems = items.filter(i => i.stockRemaining !== 0).length;
            const outOfStockItems = items.filter(i => i.stockRemaining === 0).length;

            res.json({
                success: true,
                count: totalItems,
                stats: {
                    total: totalItems,
                    inStock: inStockItems,
                    outOfStock: outOfStockItems
                },
                items
            });
        } catch (error) {
            console.error('List shop items error:', error);
            res.status(500).json({ error: 'Failed to list shop items' });
        }
    }
);

/**
 * GET /api/admin/shop/:guildId/item/:itemName
 * Get single item details
 */
router.get(
    '/:guildId/item/:itemName',
    validateGuildId,
    async (req, res) => {
        try {
            const { guildId, itemName } = req.params;

            const item = await ShopItem.findByName(guildId, itemName);
            
            if (!item) {
                return res.status(404).json({ error: 'Item not found' });
            }

            // Get inventory count for this item
            const inventoryCount = await UserInventory.aggregate([
                { $match: { guildId } },
                { $unwind: '$items' },
                { $match: { 'items.name': { $regex: new RegExp(`^${item.name}$`, 'i') } } },
                { $group: { _id: null, total: { $sum: '$items.quantity' } } }
            ]);

            const totalInInventories = inventoryCount[0]?.total || 0;

            res.json({
                success: true,
                item: {
                    ...item,
                    totalInInventories
                }
            });
        } catch (error) {
            console.error('Get shop item error:', error);
            res.status(500).json({ error: 'Failed to get item' });
        }
    }
);

/**
 * POST /api/admin/shop/:guildId/item
 * Create new shop item
 */
router.post(
    '/:guildId/item',
    validateGuildId,
    validateItemData,
    handleValidation,
    async (req, res) => {
        try {
            const { guildId } = req.params;
            const itemData = req.body;
            
            console.log('[Shop] Creating item:', { guildId, name: itemData.name, price: itemData.price });
            const existing = await ShopItem.findByName(guildId, itemData.name);
            if (existing) {
                return res.status(400).json({ error: 'Item with this name already exists' });
            }

            const item = await ShopItem.upsertItem(guildId, {
                name: itemData.name,
                description: itemData.description || 'No description',
                price: itemData.price,
                icon: itemData.icon || '🔹',
                stockRemaining: itemData.stockRemaining ?? -1,
                inventory: itemData.inventory !== false,
                usable: itemData.usable === true,
                sellable: itemData.sellable !== false,
                tradable: itemData.tradable !== false,
                roleRequired: itemData.roleRequired || null,
                roleGiven: itemData.roleGiven || null,
                roleRemoved: itemData.roleRemoved || null,
                requiredBalance: itemData.requiredBalance || 0,
                usageMessage: itemData.usageMessage || null,
                category: itemData.category || 'general'
            });

            res.status(201).json({
                success: true,
                message: `Item "${item.name}" created successfully`,
                item
            });
        } catch (error) {
            console.error('Create shop item error:', error);
            res.status(500).json({ error: 'Failed to create item' });
        }
    }
);

/**
 * PUT /api/admin/shop/:guildId/item/:itemName
 * Update existing shop item
 */
router.put(
    '/:guildId/item/:itemName',
    validateGuildId,
    async (req, res) => {
        try {
            const { guildId, itemName } = req.params;
            const updates = req.body;

            // Find existing item
            const existing = await ShopItem.findByName(guildId, itemName);
            if (!existing) {
                return res.status(404).json({ error: 'Item not found' });
            }

            // Apply updates
            const updateFields = {};
            const allowedFields = [
                'name', 'description', 'price', 'icon', 'stockRemaining',
                'inventory', 'usable', 'sellable', 'tradable',
                'roleRequired', 'roleGiven', 'roleRemoved',
                'requiredBalance', 'usageMessage', 'category'
            ];

            for (const field of allowedFields) {
                if (updates[field] !== undefined) {
                    updateFields[field] = updates[field];
                }
            }

            const item = await ShopItem.findOneAndUpdate(
                { guildId, name: existing.name },
                { $set: updateFields },
                { new: true, runValidators: true }
            );

            res.json({
                success: true,
                message: `Item "${item.name}" updated successfully`,
                item
            });
        } catch (error) {
            console.error('Update shop item error:', error);
            res.status(500).json({ error: 'Failed to update item' });
        }
    }
);

/**
 * DELETE /api/admin/shop/:guildId/item/:itemName
 * Delete shop item
 */
router.delete(
    '/:guildId/item/:itemName',
    validateGuildId,
    async (req, res) => {
        try {
            const { guildId, itemName } = req.params;

            const item = await ShopItem.findByName(guildId, itemName);
            if (!item) {
                return res.status(404).json({ error: 'Item not found' });
            }

            await ShopItem.deleteOne({ guildId, name: item.name });

            res.json({
                success: true,
                message: `Item "${item.name}" deleted successfully`
            });
        } catch (error) {
            console.error('Delete shop item error:', error);
            res.status(500).json({ error: 'Failed to delete item' });
        }
    }
);

/**
 * PATCH /api/admin/shop/:guildId/item/:itemName/stock
 * Update item stock
 */
router.patch(
    '/:guildId/item/:itemName/stock',
    validateGuildId,
    body('stockRemaining').isInt({ min: -1 }),
    handleValidation,
    async (req, res) => {
        try {
            const { guildId, itemName } = req.params;
            const { stockRemaining } = req.body;

            const item = await ShopItem.findByName(guildId, itemName);
            if (!item) {
                return res.status(404).json({ error: 'Item not found' });
            }

            await ShopItem.findOneAndUpdate(
                { guildId, name: item.name },
                { $set: { stockRemaining } }
            );

            res.json({
                success: true,
                message: `Stock updated to ${stockRemaining === -1 ? 'unlimited' : stockRemaining}`
            });
        } catch (error) {
            console.error('Update stock error:', error);
            res.status(500).json({ error: 'Failed to update stock' });
        }
    }
);

// ============================================================================
// INVENTORY ENDPOINTS
// ============================================================================

/**
 * GET /api/admin/shop/:guildId/inventories
 * List user inventories (with items)
 */
router.get(
    '/:guildId/inventories',
    validateGuildId,
    handleValidation,
    async (req, res) => {
        try {
            const { guildId } = req.params;
            const { limit = 50, skip = 0, userId } = req.query;

            let query = { guildId };
            if (userId) {
                query.discordId = userId;
            }

            const inventories = await UserInventory.find(query)
                .skip(parseInt(skip))
                .limit(parseInt(limit))
                .lean();

            const total = await UserInventory.countDocuments(query);

            // Filter out empty inventories
            const nonEmpty = inventories.filter(inv => inv.items && inv.items.length > 0);

            res.json({
                success: true,
                total,
                count: nonEmpty.length,
                inventories: nonEmpty
            });
        } catch (error) {
            console.error('List inventories error:', error);
            res.status(500).json({ error: 'Failed to list inventories' });
        }
    }
);

/**
 * GET /api/admin/shop/:guildId/inventory/:userId
 * Get specific user's inventory
 */
router.get(
    '/:guildId/inventory/:userId',
    validateGuildId,
    async (req, res) => {
        try {
            const { guildId, userId } = req.params;

            const items = await UserInventory.getInventory(guildId, userId);

            // Enrich with shop data
            const enrichedItems = await Promise.all(
                items.map(async (item) => {
                    const shopItem = await ShopItem.findByName(guildId, item.name);
                    return {
                        ...item,
                        shopData: shopItem || null
                    };
                })
            );

            res.json({
                success: true,
                userId,
                itemCount: enrichedItems.length,
                items: enrichedItems
            });
        } catch (error) {
            console.error('Get inventory error:', error);
            res.status(500).json({ error: 'Failed to get inventory' });
        }
    }
);

/**
 * POST /api/admin/shop/:guildId/inventory/:userId/give
 * Give item to user
 */
router.post(
    '/:guildId/inventory/:userId/give',
    validateGuildId,
    body('itemName').isString().trim().notEmpty(),
    body('quantity').isInt({ min: 1 }),
    handleValidation,
    async (req, res) => {
        try {
            const { guildId, userId } = req.params;
            const { itemName, quantity } = req.body;

            // Verify item exists
            const item = await ShopItem.findByName(guildId, itemName);
            if (!item) {
                return res.status(404).json({ error: 'Item not found in shop' });
            }

            await UserInventory.addItem(guildId, userId, item.name, quantity);

            res.json({
                success: true,
                message: `Gave ${quantity}x ${item.name} to user`
            });
        } catch (error) {
            console.error('Give item error:', error);
            res.status(500).json({ error: 'Failed to give item' });
        }
    }
);

/**
 * POST /api/admin/shop/:guildId/inventory/:userId/take
 * Take item from user
 */
router.post(
    '/:guildId/inventory/:userId/take',
    validateGuildId,
    body('itemName').isString().trim().notEmpty(),
    body('quantity').isInt({ min: 1 }),
    handleValidation,
    async (req, res) => {
        try {
            const { guildId, userId } = req.params;
            const { itemName, quantity } = req.body;

            const result = await UserInventory.removeItem(guildId, userId, itemName, quantity);

            if (!result.success) {
                return res.status(400).json({ error: result.error });
            }

            res.json({
                success: true,
                message: `Removed ${quantity}x ${itemName} from user`
            });
        } catch (error) {
            console.error('Take item error:', error);
            res.status(500).json({ error: 'Failed to take item' });
        }
    }
);

// ============================================================================
// STATISTICS ENDPOINTS
// ============================================================================

/**
 * GET /api/admin/shop/:guildId/stats
 * Get shop statistics for guild
 */
router.get(
    '/:guildId/stats',
    validateGuildId,
    handleValidation,
    async (req, res) => {
        try {
            const { guildId } = req.params;

            // Get item counts
            const totalItems = await ShopItem.countDocuments({ guildId });
            const outOfStock = await ShopItem.countDocuments({ guildId, stockRemaining: 0 });

            // Get category breakdown
            const categories = await ShopItem.aggregate([
                { $match: { guildId } },
                { $group: { _id: '$category', count: { $sum: 1 } } }
            ]);

            // Get total items in inventories
            const inventoryStats = await UserInventory.aggregate([
                { $match: { guildId } },
                { $unwind: '$items' },
                { $group: { 
                    _id: null, 
                    totalItems: { $sum: '$items.quantity' },
                    uniqueUsers: { $addToSet: '$discordId' }
                }}
            ]);

            const invStats = inventoryStats[0] || { totalItems: 0, uniqueUsers: [] };

            // Get active trades
            const activeTrades = await Trade.countDocuments({
                guildId,
                status: { $in: ['pending', 'negotiating'] }
            });

            // Get most popular items
            const popularItems = await UserInventory.aggregate([
                { $match: { guildId } },
                { $unwind: '$items' },
                { $group: { _id: '$items.name', count: { $sum: '$items.quantity' } } },
                { $sort: { count: -1 } },
                { $limit: 5 }
            ]);

            res.json({
                success: true,
                stats: {
                    totalItems,
                    outOfStock,
                    categories: categories.reduce((acc, c) => ({ ...acc, [c._id || 'general']: c.count }), {}),
                    totalInInventories: invStats.totalItems,
                    usersWithItems: invStats.uniqueUsers?.length || 0,
                    activeTrades,
                    popularItems: popularItems.map(p => ({ name: p._id, count: p.count }))
                }
            });
        } catch (error) {
            console.error('Get shop stats error:', error);
            res.status(500).json({ error: 'Failed to get statistics' });
        }
    }
);

/**
 * GET /api/admin/shop/:guildId/trades
 * Get trade history
 */
router.get(
    '/:guildId/trades',
    validateGuildId,
    handleValidation,
    async (req, res) => {
        try {
            const { guildId } = req.params;
            const { limit = 50, skip = 0, status } = req.query;

            let query = { guildId };
            if (status) {
                query.status = status;
            }

            const trades = await Trade.find(query)
                .sort({ createdAt: -1 })
                .skip(parseInt(skip))
                .limit(parseInt(limit))
                .lean();

            const total = await Trade.countDocuments(query);

            res.json({
                success: true,
                total,
                count: trades.length,
                trades
            });
        } catch (error) {
            console.error('Get trades error:', error);
            res.status(500).json({ error: 'Failed to get trades' });
        }
    }
);

module.exports = router;
