import { Router } from 'express';
import prisma from '../prisma.js';

const router = Router();

// GET /api/inventory/scan/:barcode
router.get('/scan/:barcode', async (req, res) => {
  try {
    const { barcode } = req.params;
    const material = await prisma.material.findUnique({
      where: { barcode }
    });
    
    if (!material) {
      return res.status(404).json({ error: 'Material not found' });
    }
    
    res.json(material);
  } catch (err) {
    console.error('Error scanning material:', err);
    res.status(500).json({ error: 'Failed to scan material' });
  }
});

// POST /api/inventory
router.post('/', async (req, res) => {
  try {
    const { name, barcode, quantity } = req.body;
    
    if (!name || !barcode) {
      return res.status(400).json({ error: 'Name and barcode are required' });
    }

    const material = await prisma.material.create({
      data: {
        name,
        barcode,
        quantity: quantity ? parseInt(quantity, 10) : 0
      }
    });
    
    res.status(201).json(material);
  } catch (err: any) {
    console.error('Error creating material:', err);
    if (err.code === 'P2002') {
      return res.status(400).json({ error: 'Barcode already exists' });
    }
    res.status(500).json({ error: 'Failed to create material' });
  }
});

export default router;
