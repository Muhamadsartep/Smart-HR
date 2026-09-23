import { Router } from 'express';
import { requirePermissionOrAdmin, requireStrictAdmin } from '../middleware/rbac.js';
import { createItem, updateItem, getAllItems, getItemById, recordMovement, deleteItem, deleteAllItems, createCategory, getCategories, deleteCategoryByName, bulkCreateItems } from '../controllers/inventoryController.js';

const router = Router();

// Protect GET routes with 'action:inventory:read'
router.get('/', requirePermissionOrAdmin(['action:inventory:read']), getAllItems);
router.get('/categories', requirePermissionOrAdmin(['action:inventory:read']), getCategories);
router.get('/:id', requirePermissionOrAdmin(['action:inventory:read']), getItemById);

// Protect POST routes with 'action:inventory:create'
router.post('/', requirePermissionOrAdmin(['action:inventory:create']), createItem);
router.post('/bulk', requirePermissionOrAdmin(['action:inventory:create']), bulkCreateItems);
router.post('/categories', requirePermissionOrAdmin(['action:inventory:create']), createCategory);

// Protect PUT/movement routes with 'action:inventory:update'
router.put('/:id', requirePermissionOrAdmin(['action:inventory:update']), updateItem);
router.post('/movement', requirePermissionOrAdmin(['action:inventory:update']), recordMovement);

// Protect DELETE routes with 'action:inventory:delete'
router.delete('/all', requirePermissionOrAdmin(['action:inventory:delete']), deleteAllItems);
router.delete('/:id', requirePermissionOrAdmin(['action:inventory:delete']), deleteItem);
router.delete('/categories/:name', requirePermissionOrAdmin(['action:inventory:delete']), deleteCategoryByName);

export default router;
