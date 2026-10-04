import { Request, Response } from 'express';
import prisma from '../prisma.js';
import { isStrictAdmin, isHrManager } from '../middleware/rbac.js';

export const createItem = async (req: Request, res: Response) => {
  try {
    const { 
      name, category, receiptNumber, barcode, quantity, minStock, location, 
      serialNumber, purchaseDate,
      condition, isOwned, itemNumber, value, currency, estimatedTotal 
    } = req.body;

    if (!name || !barcode) {
      return res.status(400).json({ error: 'Name and barcode are required' });
    }

    const item = await prisma.inventoryItem.create({
      data: {
        name,
        category,
        receiptNumber,
        barcode,
        quantity: quantity ? parseInt(quantity, 10) : 0,
        minStock: minStock ? parseInt(minStock, 10) : 0,
        location,
        serialNumber,
        purchaseDate: purchaseDate ? new Date(purchaseDate) : null,
        condition: condition || 'NEW',
        isOwned: isOwned === undefined ? true : isOwned,
        itemNumber: itemNumber || null,
        value: value ? parseFloat(value) : null,
        currency: currency || 'USD',
        estimatedTotal: estimatedTotal ? parseFloat(estimatedTotal) : null,
        addedById: req.user?.id || null
      }
    });

    res.status(201).json(item);
  } catch (err: any) {
    console.error('Error creating inventory item:', err);
    if (err.code === 'P2002') {
      return res.status(400).json({ error: 'Barcode already exists' });
    }
    res.status(500).json({ error: 'Failed to create item' });
  }
};

export const bulkCreateItems = async (req: Request, res: Response) => {
  try {
    const { items } = req.body;
    if (!Array.isArray(items)) {
      return res.status(400).json({ error: 'Items must be an array' });
    }

    const userId = req.user?.id || null;
    const timestamp = Date.now();

    const itemsToCreate = items.map((item: any, index: number) => {
      const uniqueSuffix = Math.floor(Math.random() * 10000).toString().padStart(4, '0');
      return {
        name: item.name || 'Unknown Item',
        quantity: parseInt(item.quantity) || 0,
        value: parseFloat(item.value) || 0,
        estimatedTotal: parseFloat(item.estimatedTotal) || 0,
        location: item.location || null,
        category: item.category || 'ئامێرەکان',
        barcode: `EXCEL-${timestamp}-${uniqueSuffix}-${index}`,
        receiptNumber: `REC-EXCEL-${timestamp}-${uniqueSuffix}-${index}`,
        minStock: 0,
        condition: 'OLD',
        isOwned: true,
        addedById: userId
      };
    });

    const created = await prisma.inventoryItem.createMany({
      data: itemsToCreate
    });

    res.status(201).json({ success: true, count: created.count });
  } catch (err) {
    console.error('Error bulk creating items:', err);
    res.status(500).json({ error: 'Failed to bulk create items' });
  }
};

export const getAllItems = async (req: Request, res: Response) => {
  try {
    const items = await prisma.inventoryItem.findMany({
      include: {
        addedBy: {
          select: { firstName: true, lastName: true }
        },
        movements: {
          orderBy: { createdAt: 'desc' },
          take: 5
        }
      },
      orderBy: { createdAt: 'desc' }
    });
    res.json(items);
  } catch (err) {
    console.error('Error fetching inventory items:', err);
    res.status(500).json({ error: 'Failed to fetch items' });
  }
};

export const getItemById = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const item = await prisma.inventoryItem.findUnique({
      where: { id: id as string },
      include: {
        addedBy: {
          select: { firstName: true, lastName: true }
        },
        movements: {
          orderBy: { createdAt: 'desc' },
          take: 10
        }
      }
    });
    
    if (!item) {
      return res.status(404).json({ error: 'Item not found' });
    }
    
    res.json(item);
  } catch (err) {
    console.error('Error fetching item by id:', err);
    res.status(500).json({ error: 'Failed to fetch item' });
  }
};

export const recordMovement = async (req: Request, res: Response) => {
  try {
    const { itemId, type, quantity, notes, assignedToUserId } = req.body;
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    if (!itemId || !type || !quantity) {
      return res.status(400).json({ error: 'Missing required fields: itemId, type, quantity' });
    }

    const qty = parseInt(quantity, 10);
    if (qty <= 0) {
      return res.status(400).json({ error: 'Quantity must be greater than 0' });
    }

    // Process transaction
    const result = await prisma.$transaction(async (tx) => {
      // Get the current item to check stock if checking out
      const item = await tx.inventoryItem.findUnique({
        where: { id: itemId }
      });

      if (!item) {
        throw new Error('Item not found');
      }

      if (type === 'CHECK_OUT' && item.quantity < qty) {
        throw new Error('Insufficient stock');
      }

      const qtyChange = type === 'CHECK_IN' ? qty : -qty;

      // Create movement
      const movement = await tx.inventoryMovement.create({
        data: {
          itemId,
          userId,
          type,
          quantity: qty,
          notes,
          assignedToUserId: assignedToUserId || null
        }
      });

      // Update item quantity
      const updatedItem = await tx.inventoryItem.update({
        where: { id: itemId },
        data: {
          quantity: {
            increment: qtyChange
          }
        }
      });

      return { movement, item: updatedItem };
    });

    res.status(201).json(result);
  } catch (err: any) {
    console.error('Error recording movement:', err);
    if (err.message === 'Item not found' || err.message === 'Insufficient stock') {
      return res.status(400).json({ error: err.message });
    }
    res.status(500).json({ error: 'Failed to record movement' });
  }
};

export const deleteItem = async (req: Request, res: Response) => {
  try {
    // Only allow admins to delete items
    if (!isStrictAdmin(req) && !isHrManager(req)) {
      return res.status(403).json({ error: 'Forbidden: Only administrators can delete inventory items.' });
    }

    const { id } = req.params;
    
    // Delete movements first
    await prisma.inventoryMovement.deleteMany({
      where: { itemId: id as string }
    });

    await prisma.inventoryItem.delete({
      where: { id: id as string }
    });

    res.json({ success: true });
  } catch (err) {
    console.error('Error deleting item:', err);
    res.status(500).json({ error: 'Failed to delete item' });
  }
};

export const deleteAllItems = async (req: Request, res: Response) => {
  try {
    // Only allow admins to delete all items
    if (!isStrictAdmin(req) && !isHrManager(req)) {
      return res.status(403).json({ error: 'Forbidden: Only administrators can wipe the inventory.' });
    }

    // Delete all movements first to satisfy foreign key constraints
    await prisma.inventoryMovement.deleteMany({});
    
    // Delete all inventory items
    await prisma.inventoryItem.deleteMany({});

    res.json({ success: true, message: 'All inventory items deleted successfully.' });
  } catch (err) {
    console.error('Error deleting all items:', err);
    res.status(500).json({ error: 'Failed to delete all items' });
  }
};

export const createCategory = async (req: Request, res: Response) => {
  try {
    const { name } = req.body;
    if (!name) return res.status(400).json({ error: 'Name is required' });
    const cat = await prisma.inventoryCategory.create({ data: { name: name as string } });
    res.status(201).json(cat);
  } catch (err: any) {
    if (err.code === 'P2002') return res.status(400).json({ error: 'Category already exists' });
    res.status(500).json({ error: 'Failed to create category' });
  }
};

export const getCategories = async (req: Request, res: Response) => {
  try {
    const cats = await prisma.inventoryCategory.findMany({ orderBy: { createdAt: 'asc' } });
    res.json(cats);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch categories' });
  }
};

export const deleteCategoryByName = async (req: Request, res: Response) => {
  try {
    const { name } = req.params;
    await prisma.inventoryItem.updateMany({
      where: { category: name as string },
      data: { category: null }
    });
    try {
      await prisma.inventoryCategory.delete({ where: { name: name as string } });
    } catch(e) {}
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete category' });
  }
};

export const updateItem = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { 
      name, category, receiptNumber, barcode, quantity, minStock, location, 
      serialNumber, purchaseDate, condition, isOwned, itemNumber, value, 
      currency, estimatedTotal 
    } = req.body;

    const item = await prisma.inventoryItem.update({
      where: { id: id as string },
      data: {
        name,
        category,
        receiptNumber,
        barcode,
        quantity: quantity !== undefined ? parseInt(quantity, 10) : undefined,
        minStock: minStock !== undefined ? parseInt(minStock, 10) : undefined,
        location,
        serialNumber,
        purchaseDate: purchaseDate ? new Date(purchaseDate) : null,
        condition,
        isOwned,
        itemNumber,
        value: value !== undefined ? (value !== null && value !== '' ? parseFloat(value) : null) : undefined,
        currency: currency || undefined,
        estimatedTotal: estimatedTotal !== undefined ? (estimatedTotal !== null && estimatedTotal !== '' ? parseFloat(estimatedTotal) : null) : undefined,
      }
    });

    res.json(item);
  } catch (err: any) {
    console.error('Error updating inventory item:', err);
    if (err.code === 'P2025') {
      return res.status(404).json({ error: 'Item not found' });
    }
    if (err.code === 'P2002') {
      return res.status(400).json({ error: 'Barcode already exists' });
    }
    res.status(500).json({ error: 'Failed to update item' });
  }
};
