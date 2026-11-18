import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Capacitor } from '@capacitor/core';
import { BarcodeScanner } from '@capacitor-community/barcode-scanner';
import { inventoryApi, employeesApi } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { PermissionGate } from '../components/PermissionGate';
import { toast } from 'sonner';
import { 
  Package, Plus, ScanLine, Camera, X, ArrowRightLeft, 
  AlertTriangle, CheckCircle, Tag, HardDrive, Car, Wrench, 
  History, Pen, Clock, Search, ChevronDown, ChevronUp, MapPin, DollarSign,
  Trash2, ChevronLeft, ChevronRight, Settings, Upload, QrCode, Printer
} from 'lucide-react';
import * as XLSX from 'xlsx';
import QRCode from 'react-qr-code';
import { format } from 'date-fns';
import QRScanner from '../components/QRScanner';

interface InventoryMovement {
  id: string;
  type: string;
  quantity: number;
  notes?: string;
  createdAt: string;
  user?: { name: string };
  assignedToUser?: { name: string };
}

interface InventoryItem {
  id: string;
  name: string;
  category: string | null;
  receiptNumber: string | null;
  barcode: string;
  quantity: number;
  minStock: number;
  location: string | null;
  serialNumber: string | null;
  purchaseDate: string | null;
  condition: string | null;
  isOwned: boolean;
  itemNumber: string | null;
  value: number | null;
  currency: string;
  estimatedTotal: number | null;
  addedBy?: { firstName: string; lastName: string } | null;
  movements?: InventoryMovement[];
}

export default function Inventory() {
  const { user, hasPermission } = useAuth();
  const role = typeof (user as any)?.role === 'string' ? (user as any).role : (user as any)?.role?.name ?? '';
  const roleName = (user as any)?.roleName ?? '';
  const currentRole = (role || roleName).toUpperCase();
  const isHr = ['HR_MANAGER', 'HR', 'HR MANAGER', 'سەرچاوە مرۆییەکان', 'بەڕێوەبەری سەرچاوە مرۆییەکان'].includes(currentRole) || ['سەرچاوە مرۆییەکان', 'بەڕێوەبەری سەرچاوە مرۆییەکان'].includes(roleName);
  const isSuperUser = !isHr && (['SUPER_ADMIN', 'ADMIN', 'TENANT_ADMIN', 'بەڕێوەبەری گشتی', 'سەرپەرشتیار'].includes(currentRole) || (user as any)?.isTenantAdmin);

  const [items, setItems] = useState<InventoryItem[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  
  const [activeTab, setActiveTab] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCondition, setFilterCondition] = useState('All');
  const [filterOwnership, setFilterOwnership] = useState('All');
  const [filterLocation, setFilterLocation] = useState('All');
  const [filterCategory, setFilterCategory] = useState('All');
  const [filterAddedBy, setFilterAddedBy] = useState('All');

  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  // Form State
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editItemId, setEditItemId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [receiptNumber, setReceiptNumber] = useState('');
  const [barcode, setBarcode] = useState('');
  const [quantity, setQuantity] = useState('');
  const [minStock, setMinStock] = useState('');
  const [location, setLocation] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [purchaseDate, setPurchaseDate] = useState('');
  const [condition, setCondition] = useState('NEW');
  const [isOwned, setIsOwned] = useState(true);
  const [itemNumber, setItemNumber] = useState('');
  const [value, setValue] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [estimatedTotal, setEstimatedTotal] = useState('');
  const [isAdvancedOpen, setIsAdvancedOpen] = useState(false);

  // Movement Modal State
  const [isMovementModalOpen, setIsMovementModalOpen] = useState(false);
  const [movementItemId, setMovementItemId] = useState('');
  const [movementType, setMovementType] = useState('CHECK_IN');
  const [movementQuantity, setMovementQuantity] = useState('');
  const [movementNotes, setMovementNotes] = useState('');
  const [assignedToUserId, setAssignedToUserId] = useState('');

  // History Modal State
  const [historyItem, setHistoryItem] = useState<InventoryItem | null>(null);

  // Category Management State
  const [dbCategories, setDbCategories] = useState<any[]>([]);
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');

  // Bulk Import State
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);

  // Native Scanning State
  const [isScanning, setIsScanning] = useState(false);
  const isNative = Capacitor.isNativePlatform();
  const [isWebScanning, setIsWebScanning] = useState(false);

  // QR Modal State
  const [qrModalItem, setQrModalItem] = useState<InventoryItem | null>(null);

  // Scanned Asset State
  const [scanMode, setScanMode] = useState<'FORM' | 'SEARCH'>('FORM');
  const [scannedAsset, setScannedAsset] = useState<InventoryItem | null>(null);

  // Print Settings State
  const [printWidth, setPrintWidth] = useState<number>(() => Number(localStorage.getItem('printWidth')) || 50);
  const [printHeight, setPrintHeight] = useState<number>(() => Number(localStorage.getItem('printHeight')) || 50);

  const handlePrintWidthChange = (val: string) => {
    const num = Number(val);
    setPrintWidth(num);
    localStorage.setItem('printWidth', num.toString());
  };
  const handlePrintHeightChange = (val: string) => {
    const num = Number(val);
    setPrintHeight(num);
    localStorage.setItem('printHeight', num.toString());
  };

  const categories = useMemo(() => {
    const allCat = { id: 'All', label: 'هەمووی', icon: <Package size={16} /> };
    
    // Combine items categories and explicit db categories
    const itemsCats = items.map(i => i.category).filter(Boolean) as string[];
    const dbCats = dbCategories.map(c => c.name) as string[];
    
    const activeCats = Array.from(new Set([...itemsCats, ...dbCats]));
    
    const dynamicCats = activeCats.map(c => {
      if (c === 'Vehicles') return { id: c, label: 'سەیارەکان', icon: <Car size={16} /> };
      if (c === 'IT Equipment') return { id: c, label: 'ئامێرەکانی IT', icon: <HardDrive size={16} /> };
      if (c === 'General/Tools') return { id: c, label: 'گشتی / ئامرازەکان', icon: <Wrench size={16} /> };
      if (c === 'Office Supplies') return { id: c, label: 'پێداویستی ئۆفیس', icon: <Package size={16} /> };
      return { id: c, label: c, icon: <Package size={16} /> };
    });
    
    return [allCat, ...dynamicCats];
  }, [items, dbCategories]);

  useEffect(() => {
    if (!hasPermission('action:inventory:read')) {
      setLoading(false);
      return;
    }
    fetchItems();
    fetchEmployees();
    fetchCategories();
  }, [hasPermission]);

  // Auto-calculate estimatedTotal when quantity or value changes
  useEffect(() => {
    const q = Number(quantity) || 0;
    const v = Number(value) || 0;
    if (q > 0 && v > 0) {
      setEstimatedTotal((q * v).toFixed(2));
    } else if (q === 0 || v === 0) {
      setEstimatedTotal('');
    }
  }, [quantity, value]);

  const fetchItems = useCallback(async () => {
    try {
      setLoading(true);
      const data = await inventoryApi.getAll();
      setItems(data);
    } catch (err) {
      toast.error('سەرنەکەوت لە هێنانی زانیارییەکانی جەرد');
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchEmployees = async () => {
    try {
      const data = await employeesApi.getAll();
      setEmployees(data);
    } catch (err) {
      console.error('Failed to fetch employees', err);
    }
  };

  const fetchCategories = async () => {
    try {
      const data = await inventoryApi.getCategories();
      setDbCategories(data);
    } catch (err) {
      console.error('Failed to fetch categories', err);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setIsUploading(true);
      const data = await file.arrayBuffer();
      const workbook = XLSX.read(data);
      let allMappedItems: any[] = [];

      for (const sheetName of workbook.SheetNames) {
        const sheet = workbook.Sheets[sheetName];
        const rows: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1 });
        
        let nameIdx = -1, qtyIdx = -1, valueIdx = -1, locIdx = -1;
        
        for (let i = 0; i < rows.length; i++) {
          const row = rows[i];
          if (!Array.isArray(row)) continue;
          
          // Check if this row is a header row
          const isHeader = row.some(cell => typeof cell === 'string' && (cell.includes('جۆری مکائن') || cell.includes('جۆری مەواد')));
          
          if (isHeader) {
            nameIdx = row.findIndex(cell => typeof cell === 'string' && (cell.includes('جۆری مکائن') || cell.includes('جۆری مەواد')));
            valueIdx = row.findIndex(cell => typeof cell === 'string' && cell.includes('تەخمین'));
            qtyIdx = row.findIndex(cell => typeof cell === 'string' && cell.includes('عدەد'));
            locIdx = row.findIndex(cell => typeof cell === 'string' && cell.includes('تێبینی'));
            continue; // Move to the next row (the data)
          }
          
          // If we found a header previously, process the row
          if (nameIdx !== -1) {
            const name = row[nameIdx];
            const nameStr = name ? String(name).trim() : '';
            
            // Skip if name is empty, or if it's purely a number (like an accidental ID column)
            if (!nameStr || nameStr === '' || !isNaN(Number(nameStr))) {
              continue;
            }
            
            const quantityRaw = qtyIdx !== -1 ? row[qtyIdx] : 0;
            const valueRaw = valueIdx !== -1 ? row[valueIdx] : 0;
            const quantity = parseInt(String(quantityRaw)) || 0;
            const value = parseFloat(String(valueRaw)) || 0;
            const location = locIdx !== -1 ? (row[locIdx] ? String(row[locIdx]) : null) : null;
            
            allMappedItems.push({
              name: nameStr,
              quantity,
              value,
              location,
              estimatedTotal: quantity * value,
              category: 'ئامێرەکان',
              condition: 'OLD'
            });
          }
        }
      }

      if (allMappedItems.length === 0) {
        toast.error('هیچ داتایەک نەدۆزرایەوە (پێویستە ستوونەکانی جۆری مکائن، تەخمین بوونیان هەبێت)');
        return;
      }

      await inventoryApi.bulkCreateItems({ items: allMappedItems });
      toast.success(`${allMappedItems.length} کاڵا بە سەرکەوتوویی هاوردەکران`);
      fetchItems();
    } catch (err) {
      console.error(err);
      toast.error('سەرنەکەوت لە هاوردەکردنی فایل');
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCategoryName) return;
    try {
      await inventoryApi.createCategory(newCategoryName);
      toast.success('پۆلێنەکە تۆمارکرا');
      setNewCategoryName('');
      fetchCategories();
    } catch (err: any) {
      toast.error(err.message || 'سەرنەکەوت لە تۆمارکردنی پۆلێن');
    }
  };

  const handleDeleteCategory = async (name: string) => {
    if (window.confirm('دڵنیایت لە سڕینەوەی ئەم پۆلێنە؟ (ئەو کاڵایانەی ئەم پۆلێنەیان هەیە پۆلێنەکەیان دەبێتە بەتاڵ)')) {
      try {
        await inventoryApi.deleteCategory(name);
        toast.success('پۆلێنەکە سڕایەوە');
        fetchCategories();
        fetchItems(); // refresh items as their categories might have changed
      } catch (err: any) {
        toast.error('سەرنەکەوت لە سڕینەوەی پۆلێن');
      }
    }
  };

  const handleCreateItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !barcode) {
      toast.error('ناو و بارکۆد پێویستن');
      return;
    }
    
    try {
      const payload = {
        name, category, receiptNumber, barcode, quantity: Number(quantity) || 0, 
        minStock: Number(minStock) || 0, location, serialNumber, purchaseDate,
        condition, isOwned, itemNumber, value: Number(value) || null, currency, estimatedTotal: Number(estimatedTotal) || null
      };

      if (editItemId) {
        await inventoryApi.updateItem(editItemId, payload);
        toast.success('زانیارییەکان بە سەرکەوتوویی نوێ کرانەوە');
      } else {
        await inventoryApi.createItem(payload);
        toast.success('کاڵاکە بە سەرکەوتوویی تۆمارکرا');
      }

      // Reset form
      setEditItemId(null);
      setName(''); setCategory(''); setReceiptNumber(''); setBarcode('');
      setQuantity(''); setMinStock(''); setLocation('');
      setSerialNumber(''); setPurchaseDate('');
      setCondition('NEW'); setIsOwned(true); setItemNumber(''); setValue(''); setCurrency('USD'); setEstimatedTotal('');
      setIsFormOpen(false);
      fetchItems();
    } catch (err: any) {
      toast.error(err.message || 'سەرنەکەوت لە تۆمارکردنی کاڵا');
    }
  };

  const handleRecordMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!movementItemId || !movementQuantity) {
      toast.error('بڕ پێویستە');
      return;
    }
    
    try {
      await inventoryApi.recordMovement({
        itemId: movementItemId,
        type: movementType,
        quantity: movementQuantity,
        notes: movementNotes,
        assignedToUserId: movementType === 'CHECK_OUT' && assignedToUserId ? assignedToUserId : undefined
      });
      toast.success('جوڵەکە بە سەرکەوتوویی تۆمارکرا');
      setIsMovementModalOpen(false);
      setMovementQuantity(''); setMovementNotes(''); setAssignedToUserId('');
      fetchItems();
    } catch (err: any) {
      toast.error(err.message || 'سەرنەکەوت لە تۆمارکردنی جوڵەکە');
    }
  };

  const openMovementModal = (item: InventoryItem, type: 'CHECK_IN' | 'CHECK_OUT') => {
    setMovementItemId(item.id);
    setMovementType(type);
    setMovementQuantity('');
    setMovementNotes('');
    setAssignedToUserId('');
    setIsMovementModalOpen(true);
  };

  const openWebScan = (mode: 'FORM' | 'SEARCH' = 'FORM') => {
    setScanMode(mode);
    setIsWebScanning(true);
  };

  const startNativeScan = async (mode: 'FORM' | 'SEARCH' = 'FORM') => {
    try {
      setScanMode(mode);
      const status = await BarcodeScanner.checkPermission({ force: true });
      if (!status.granted) {
        toast.error('مۆڵەتی کامێرا ڕەتکرایەوە');
        return;
      }
      BarcodeScanner.hideBackground();
      document.body.style.opacity = '0';
      document.body.style.background = 'transparent';
      setIsScanning(true);
      const result = await BarcodeScanner.startScan();
      if (result.hasContent) {
        if (mode === 'FORM') {
          const sanitizedText = result.content.trim();
          setBarcode(sanitizedText);
          toast.success('بارکۆدەکە بە سەرکەوتوویی سکان کرا');
        } else {
          // SEARCH mode
          const rawContent = result.content || '';
          const extractedId = rawContent.includes('/') ? rawContent.split('/').pop()?.trim().toLowerCase() || '' : rawContent.trim().toLowerCase();
          
          const match = items.find(i => {
            const fields = [i.id, i.barcode, i.receiptNumber, i.itemNumber, i.serialNumber];
            return fields.some(field => field && (field.trim().toLowerCase().includes(extractedId) || extractedId.includes(field.trim().toLowerCase())));
          });
          console.log('Native Scanner Match Result:', match);
          if (match) {
            setScannedAsset(match);
            toast.success('کاڵاکە دۆزرایەوە');
          } else {
            toast.error('هیچ کاڵایەک نەدۆزرایەوە بەم بارکۆدە');
          }
        }
      }
    } catch (error) {
      toast.error('سەرنەکەوت لە کارپێکردنی سکانەر');
      console.error(error);
    } finally {
      stopNativeScan();
    }
  };

  const stopNativeScan = () => {
    BarcodeScanner.showBackground();
    BarcodeScanner.stopScan();
    document.body.style.opacity = '1';
    document.body.style.background = '';
    setIsScanning(false);
  };

  const openAddForm = () => {
    setEditItemId(null);
    setName(''); setCategory(''); setReceiptNumber(''); setBarcode('');
    setQuantity(''); setMinStock(''); setLocation('');
    setSerialNumber(''); setPurchaseDate('');
    setCondition('NEW'); setIsOwned(true); setValue(''); setCurrency('USD'); setEstimatedTotal('');
    setIsFormOpen(true);
    // Generate a random 6-digit item number
    setItemNumber(`ITM-${Math.floor(100000 + Math.random() * 900000)}`);
  };

  const handleEditClick = useCallback((item: InventoryItem) => {
    setEditItemId(item.id);
    setName(item.name);
    setCategory(item.category || '');
    setReceiptNumber(item.receiptNumber || '');
    setBarcode(item.barcode);
    setQuantity(item.quantity?.toString() || '');
    setMinStock(item.minStock?.toString() || '');
    setLocation(item.location || '');
    setSerialNumber(item.serialNumber || '');
    setPurchaseDate(item.purchaseDate || '');
    setCondition(item.condition || 'NEW');
    setIsOwned(item.isOwned);
    setItemNumber(item.itemNumber || '');
    setValue(item.value?.toString() || '');
    setCurrency(item.currency || 'USD');
    setEstimatedTotal(item.estimatedTotal?.toString() || '');
    setIsFormOpen(true);
  }, []);

  const handleDeleteItem = useCallback(async (id: string) => {
    if (window.confirm('دڵنیایت لە سڕینەوەی ئەم کاڵایە؟')) {
      try {
        await inventoryApi.deleteItem(id);
        toast.success('کاڵاکە بە سەرکەوتوویی سڕایەوە');
        fetchItems();
      } catch (err: any) {
        toast.error(err.message || 'سەرنەکەوت لە سڕینەوەی کاڵا');
      }
    }
  }, [fetchItems]);

  const handleDeleteAllItems = async () => {
    if (window.confirm('دڵنیایت لە سڕینەوەی تەواوی داتاکانی جەرد بە یەکجاری؟ ئەم کردارە ناگەڕێتەوە!')) {
      try {
        await inventoryApi.deleteAllItems();
        toast.success('سەرجەم داتاکان بە سەرکەوتوویی سڕانەوە');
        fetchItems();
      } catch (err) {
        console.error('Failed to delete all items', err);
        toast.error('سەرنەکەوت لە سڕینەوەی سەرجەم داتاکان');
      }
    }
  };

  // Metrics calculation
  const totalItems = useMemo(() => items.length, [items]);
  const lowStockCount = useMemo(() => items.filter(i => i.quantity <= i.minStock).length, [items]);
  const uniqueCategories = useMemo(() => new Set(items.map(i => i.category).filter(Boolean)).size, [items]);
  // Calculate recent checkouts from loaded movements
  const recentCheckouts = useMemo(() => items.reduce((acc, item) => {
    return acc + (item.movements?.filter(m => m.type === 'CHECK_OUT').length || 0);
  }, 0), [items]);
  
  const totalUsdValue = useMemo(() => items.reduce((acc, item) => {
    return item.currency === 'USD' ? acc + (Number(item.estimatedTotal) || 0) : acc;
  }, 0), [items]);

  const totalIqdValue = useMemo(() => items.reduce((acc, item) => {
    return item.currency === 'IQD' ? acc + (Number(item.estimatedTotal) || 0) : acc;
  }, 0), [items]);

  const uniqueLocations = useMemo(() => Array.from(new Set(items.map(i => i.location).filter(Boolean))) as string[], [items]);
  const uniqueAddedBys = useMemo(() => Array.from(new Set(items.map(i => i.addedBy ? `${i.addedBy.firstName} ${i.addedBy.lastName}` : 'نەناسراو').filter(Boolean))) as string[], [items]);

  // Filtering
  const filteredItems = useMemo(() => {
    return items.filter(item => {
      const matchesSearch = item.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
                            item.barcode.toLowerCase().includes(searchQuery.toLowerCase()) ||
                            (item.receiptNumber && item.receiptNumber.toLowerCase().includes(searchQuery.toLowerCase())) ||
                            (item.itemNumber && item.itemNumber.toLowerCase().includes(searchQuery.toLowerCase()));
      
      let matchesTab = true;
      if (activeTab === 'Vehicles') matchesTab = item.category === 'Vehicles';
      else if (activeTab === 'IT Equipment') matchesTab = item.category === 'IT Equipment';
      else if (activeTab === 'General/Tools') matchesTab = item.category === 'General/Tools';
      else if (activeTab !== 'All') matchesTab = item.category === activeTab;

      let matchesCondition = true;
      if (filterCondition !== 'All') matchesCondition = item.condition === filterCondition;

      let matchesOwnership = true;
      if (filterOwnership === 'Owned') matchesOwnership = item.isOwned === true;
      else if (filterOwnership === 'Leased') matchesOwnership = item.isOwned === false;

      let matchesLocation = true;
      if (filterLocation !== 'All') matchesLocation = item.location === filterLocation;

      let matchesCategoryDrop = true;
      if (filterCategory !== 'All') matchesCategoryDrop = item.category === filterCategory;

      let matchesAddedBy = true;
      if (filterAddedBy !== 'All') {
        const addedByName = item.addedBy ? `${item.addedBy.firstName} ${item.addedBy.lastName}` : 'نەناسراو';
        matchesAddedBy = addedByName === filterAddedBy;
      }

      return matchesSearch && matchesTab && matchesCondition && matchesOwnership && matchesLocation && matchesCategoryDrop && matchesAddedBy;
    });
  }, [items, activeTab, searchQuery, filterCondition, filterOwnership, filterLocation, filterCategory, filterAddedBy]);

  // Reset to first page when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, activeTab, filterCondition, filterOwnership, filterLocation, filterCategory, filterAddedBy]);

  const totalPages = Math.ceil(filteredItems.length / itemsPerPage);
  const paginatedItems = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return filteredItems.slice(start, start + itemsPerPage);
  }, [filteredItems, currentPage]);

  const displayedTotalUsd = useMemo(() => {
    return filteredItems.reduce((acc, item) => item.currency === 'USD' ? acc + (Number(item.estimatedTotal) || 0) : acc, 0);
  }, [filteredItems]);

  const displayedTotalIqd = useMemo(() => {
    return filteredItems.reduce((acc, item) => item.currency === 'IQD' ? acc + (Number(item.estimatedTotal) || 0) : acc, 0);
  }, [filteredItems]);

  if (isScanning) {
    return (
      <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-transparent">
        <button
          onClick={stopNativeScan}
          className="absolute bottom-10 px-6 py-3 bg-red-600 text-white font-bold rounded-full shadow-lg flex items-center gap-2"
        >
          <X size={24} /> ڕاگرتنی سکانکردن
        </button>
      </div>
    );
  }

  return (
    <PermissionGate permission="action:inventory:read">
      <div className="p-4 md:p-6 w-full space-y-8 font-sans print:p-0 print:m-0 print:space-y-0" dir="rtl">
      <div className="print:hidden space-y-8">
        {/* Header */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-indigo-100 dark:bg-indigo-900/30 text-indigo-600 flex items-center justify-center">
            <Package className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">بەرێوەبردنی جەرد و دارایی</h1>
          </div>
        </div>
        <div className="flex flex-col sm:flex-row flex-wrap gap-3 w-full md:w-auto mt-4 md:mt-0">
          <button 
            onClick={() => isNative ? startNativeScan('SEARCH') : openWebScan('SEARCH')}
            className="px-5 py-3 bg-indigo-100 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-400 hover:bg-indigo-200 dark:hover:bg-indigo-900/50 font-bold rounded-xl shadow-sm flex items-center justify-center gap-2 transition-colors w-full sm:w-auto"
          >
            <ScanLine size={20} />
            سکانکردنی QR / بارکۆد
          </button>

          <button 
            onClick={() => fileInputRef.current?.click()} 
            disabled={isUploading}
            className="px-5 py-3 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold rounded-xl flex items-center justify-center gap-2 transition-colors shadow-sm disabled:opacity-50 w-full sm:w-auto"
          >
            <Upload size={20} />
            {isUploading ? 'هاوردەدەکرێت...' : 'هاوردەکردنی ئێکسڵ'}
          </button>
          <input type="file" ref={fileInputRef} onChange={handleFileUpload} accept=".xlsx, .xls" className="hidden" />
          
          <button 
            onClick={() => setIsFormOpen(true)}
            className="px-5 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl transition-colors shadow-sm flex items-center justify-center gap-2 w-full sm:w-auto"
          >
            <Plus size={20} />
            تۆمارکردنی مڵک یان کاڵای نوێ
          </button>
        </div>
      </div>

      {/* Metrics Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white dark:bg-slate-800 p-5 rounded-3xl border border-slate-200 dark:border-slate-700 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center"><Package size={24} /></div>
          <div><p className="text-sm text-slate-500 font-medium">کۆی گشتی مڵک و کاڵاکان</p><p className="text-2xl font-bold text-slate-900 dark:text-white">{totalItems}</p></div>
        </div>
        <div className="bg-white dark:bg-slate-800 p-5 rounded-3xl border border-slate-200 dark:border-slate-700 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-full bg-red-100 text-red-600 flex items-center justify-center"><AlertTriangle size={24} /></div>
          <div><p className="text-sm text-slate-500 font-medium">ئاگاداری کەمبوونی کاڵا</p><p className="text-2xl font-bold text-slate-900 dark:text-white">{lowStockCount}</p></div>
        </div>
        <div className="bg-white dark:bg-slate-800 p-5 rounded-3xl border border-slate-200 dark:border-slate-700 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-full bg-purple-100 text-purple-600 flex items-center justify-center"><Tag size={24} /></div>
          <div><p className="text-sm text-slate-500 font-medium">پۆلێنەکان</p><p className="text-2xl font-bold text-slate-900 dark:text-white">{uniqueCategories}</p></div>
        </div>
        <div className="bg-white dark:bg-slate-800 p-5 rounded-3xl border border-slate-200 dark:border-slate-700 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center"><DollarSign size={24} /></div>
          <div><p className="text-sm text-slate-500 font-medium">کۆی گشتی بەها (دۆلار)</p><p className="text-2xl font-bold text-slate-900 dark:text-white">${totalUsdValue.toLocaleString()}</p></div>
        </div>
        <div className="bg-white dark:bg-slate-800 p-5 rounded-3xl border border-slate-200 dark:border-slate-700 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center"><span className="font-bold text-lg">د.ع</span></div>
          <div><p className="text-sm text-slate-500 font-medium">کۆی گشتی بەها (دینار)</p><p className="text-2xl font-bold text-slate-900 dark:text-white">{totalIqdValue.toLocaleString()} د.ع</p></div>
        </div>
      </div>

      {/* Add Item Form Modal */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-slate-800 rounded-3xl p-6 md:p-8 shadow-xl border border-slate-200 dark:border-slate-700 w-full max-w-4xl max-h-[90vh] overflow-y-auto custom-scrollbar">
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-xl font-bold flex items-center gap-2 text-slate-900 dark:text-white">
                <Package className="text-indigo-500" />
                {editItemId ? 'دەستکاریکردنی کاڵا' : 'تۆمارکردنی کاڵای نوێ'}
              </h3>
              <button type="button" onClick={() => { setIsFormOpen(false); setEditItemId(null); }} className="text-slate-400 hover:text-slate-600 dark:hover:text-white transition-colors">
                <X size={24} />
              </button>
            </div>
          <form onSubmit={handleCreateItem} className="flex flex-col gap-6">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 items-end">
              
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">ناوی کاڵا / مڵک *</label>
                <input 
                  type="text" 
                  value={name} 
                  onChange={(e) => setName(e.target.value)} 
                  required 
                  list="name-options"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 p-3 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500" 
                  placeholder="e.g. Dell XPS 15" 
                />
                <datalist id="name-options">
                  {Array.from(new Set(items.map(i => i.name))).map((n, idx) => (
                    <option key={idx} value={n} />
                  ))}
                </datalist>
              </div>

              <div className="w-full">
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">پۆلێن *</label>
                <input 
                  type="text" 
                  value={category} 
                  onChange={(e) => setCategory(e.target.value)} 
                  required 
                  list="category-options"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 p-3 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500" 
                  placeholder="جۆری پۆلێن بنووسە یان هەڵبژێرە"
                />
                <datalist id="category-options">
                  {categories.filter(c => c.id !== 'All').map(c => (
                    <option key={c.id} value={c.id} />
                  ))}
                </datalist>
              </div>

              <div className="w-full">
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">بارکۆد / ناسنامە *</label>
                <div className="flex gap-2">
                  <input type="text" value={barcode} onChange={(e) => setBarcode(e.target.value)} required className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 p-3 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 font-mono text-sm" placeholder="سکان بکە..." />
                  <button type="button" onClick={() => isNative ? startNativeScan('FORM') : openWebScan('FORM')} className="p-3 bg-indigo-100 text-indigo-700 rounded-xl hover:bg-indigo-200 shrink-0"><Camera size={20} /></button>
                </div>
              </div>

              <div className="w-full">
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">رقم (Item Number)</label>
                <input type="text" value={itemNumber} onChange={(e) => setItemNumber(e.target.value)} className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 p-3 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500" />
              </div>

              <div className="w-full">
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">عدد / بڕی سەرەتایی *</label>
                <input type="number" value={quantity} onChange={(e) => setQuantity(e.target.value)} required className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 p-3 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500" />
              </div>
            </div>

            <div>
              <button 
                type="button" 
                onClick={() => setIsAdvancedOpen(!isAdvancedOpen)}
                className="flex items-center gap-2 text-sm font-bold text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300 transition-colors"
              >
                {isAdvancedOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                زانیاری زیاتر
              </button>
              
              {isAdvancedOpen && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 items-end mt-4 pt-4 border-t border-slate-100 dark:border-slate-700/50 animate-in fade-in slide-in-from-top-2">
                  <div className="w-full">
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">ژمارەی ڤاسڵ / پسوولە</label>
                    <input type="text" value={receiptNumber} onChange={(e) => setReceiptNumber(e.target.value)} className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 p-3 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500" placeholder="e.g. REC-1029" />
                  </div>

                  <div className="w-full">
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">کەمترین بڕ</label>
                    <input type="number" value={minStock} onChange={(e) => setMinStock(e.target.value)} className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 p-3 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500" />
                  </div>

                  <div className="w-full">
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">شوێن / مکان</label>
                    <input type="text" value={location} onChange={(e) => setLocation(e.target.value)} className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 p-3 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500" />
                  </div>

                  <div className="w-full">
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">سەریاڵ نەمبەر</label>
                    <input type="text" value={serialNumber} onChange={(e) => setSerialNumber(e.target.value)} className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 p-3 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 font-mono text-sm" />
                  </div>

                  <div className="w-full">
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">دۆخ (کۆن / تازە)</label>
                    <select value={condition} onChange={(e) => setCondition(e.target.value)} className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 p-3 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500">
                      <option value="NEW">تازە</option>
                      <option value="OLD">کۆن</option>
                    </select>
                  </div>

                  <div className="w-full">
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">جۆری خاوەندارێتی</label>
                    <div className="flex items-center gap-3 mt-2">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input type="radio" name="ownership" checked={isOwned === true} onChange={() => setIsOwned(true)} className="text-indigo-600 focus:ring-indigo-500 w-4 h-4" />
                        <span className="text-sm text-slate-700 dark:text-slate-300">مڵک</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input type="radio" name="ownership" checked={isOwned === false} onChange={() => setIsOwned(false)} className="text-indigo-600 focus:ring-indigo-500 w-4 h-4" />
                        <span className="text-sm text-slate-700 dark:text-slate-300">مڵک نییە / کرێ</span>
                      </label>
                    </div>
                  </div>

                  <div className="w-full">
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">جۆری دراو</label>
                    <select value={currency} onChange={(e) => setCurrency(e.target.value)} className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 p-3 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500">
                      <option value="USD">دۆلار (USD)</option>
                      <option value="IQD">دینار (IQD)</option>
                    </select>
                  </div>

                  <div className="w-full">
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">بەهای یەکە</label>
                    <input type="number" step="0.01" value={value} onChange={(e) => setValue(e.target.value)} className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 p-3 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500" placeholder="e.g. 500.00" />
                  </div>

                  <div className="w-full">
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">کۆی تەخمینکراو</label>
                    <input type="number" step="0.01" value={estimatedTotal} onChange={(e) => setEstimatedTotal(e.target.value)} className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-3 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500" placeholder="e.g. 1500.00" readOnly title="ئۆتۆماتیکی هەژماردەکرێت" />
                  </div>

                  <div className="w-full">
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">مێژووی کڕین</label>
                    <input type="date" value={purchaseDate} onChange={(e) => setPurchaseDate(e.target.value)} className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 p-3 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500" />
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-end mt-2">
              <button type="button" onClick={() => { setIsFormOpen(false); setEditItemId(null); }} className="px-6 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl transition-colors shadow-sm ml-3">
                پاشگەزبوونەوە
              </button>
              <button type="submit" className="px-8 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl transition-colors shadow-sm">
                {editItemId ? 'پاشەکەوتکردنی گۆڕانکارییەکان' : 'پاشەکەوتکردنی کاڵا'}
              </button>
            </div>
          </form>
          </div>
        </div>
      )}

      {/* Filter Control Panel */}
      <div className="bg-white dark:bg-slate-800 p-4 rounded-3xl border border-slate-200 dark:border-slate-700 shadow-sm flex flex-col md:flex-row justify-between gap-4">
        <div className="flex overflow-x-auto pb-2 md:pb-0 gap-2 hide-scrollbar flex-1">
          {categories.map(cat => (
            <button
              key={cat.id}
              onClick={() => setActiveTab(cat.id)}
              className={`flex items-center gap-2 px-5 py-2.5 rounded-full font-medium whitespace-nowrap transition-colors ${activeTab === cat.id ? 'bg-indigo-600 text-white shadow-sm' : 'bg-slate-50 dark:bg-slate-900/50 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'}`}
            >
              {cat.icon}
              {cat.label}
            </button>
          ))}
          <button
            onClick={() => setIsCategoryModalOpen(true)}
            className="flex items-center gap-2 px-5 py-2.5 rounded-full font-medium whitespace-nowrap transition-colors bg-indigo-50 dark:bg-indigo-900/20 text-indigo-700 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100 dark:hover:bg-indigo-900/40 mr-2"
          >
            <Settings size={16} />
            بەڕێوەبردنی پۆلێنەکان
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-3 w-full">
          <div className="flex-1 min-w-[200px] relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
            <input 
              type="text" 
              placeholder="گەران بەدوای مڵک و کاڵاکان..." 
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 text-sm focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <select value={filterCondition} onChange={(e) => setFilterCondition(e.target.value)} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 py-2.5 px-3 text-sm text-slate-700 dark:text-slate-300 focus:ring-2 focus:ring-indigo-500">
            <option value="All">هەموو دۆخەکان</option>
            <option value="NEW">تازە</option>
            <option value="OLD">کۆن</option>
          </select>
          <select value={filterOwnership} onChange={(e) => setFilterOwnership(e.target.value)} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 py-2.5 px-3 text-sm text-slate-700 dark:text-slate-300 focus:ring-2 focus:ring-indigo-500">
            <option value="All">خاوەندارێتی</option>
            <option value="Owned">مڵک</option>
            <option value="Leased">کرێ</option>
          </select>
          <select value={filterLocation} onChange={(e) => setFilterLocation(e.target.value)} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 py-2.5 px-3 text-sm text-slate-700 dark:text-slate-300 focus:ring-2 focus:ring-indigo-500">
            <option value="All">شوێن</option>
            {uniqueLocations.map(loc => (
              <option key={loc} value={loc}>{loc}</option>
            ))}
          </select>
          <select value={filterCategory} onChange={(e) => setFilterCategory(e.target.value)} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 py-2.5 px-3 text-sm text-slate-700 dark:text-slate-300 focus:ring-2 focus:ring-indigo-500">
            <option value="All">پۆلێن</option>
            {categories.filter(c => c.id !== 'All').map(cat => (
              <option key={cat.id} value={cat.id}>{cat.label}</option>
            ))}
          </select>
          <select value={filterAddedBy} onChange={(e) => setFilterAddedBy(e.target.value)} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 py-2.5 px-3 text-sm text-slate-700 dark:text-slate-300 focus:ring-2 focus:ring-indigo-500">
            <option value="All">کەسی تۆمارکەر</option>
            {uniqueAddedBys.map(user => (
              <option key={user} value={user}>{user}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Inventory Table */}
      <div className="bg-white dark:bg-slate-800 rounded-3xl shadow-sm border border-slate-200 dark:border-slate-700 overflow-hidden">
        <div className="md:overflow-x-auto">
          <table className="w-full text-start text-sm block md:table">
            <thead className="bg-slate-50 dark:bg-slate-900/50 text-slate-600 dark:text-slate-400 hidden md:table-header-group">
              <tr className="md:table-row">
                <th className="px-6 py-4 font-semibold rounded-tr-3xl w-16 text-start">#</th>
                <th className="px-6 py-4 font-semibold text-start">رقم و ناوی کاڵا</th>
                <th className="px-6 py-4 font-semibold text-start">زانیاری و خاوەندارێتی</th>
                <th className="px-6 py-4 font-semibold text-start">کەسی تۆمارکەر</th>
                <th className="px-6 py-4 font-semibold text-start">بڕ و شوێن</th>
                <th className="px-6 py-4 font-semibold text-start">دارایی</th>
                <th className="px-6 py-4 font-semibold text-end rounded-tl-3xl">کردارەکان</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700/50 block md:table-row-group">
              {loading ? (
                <tr><td colSpan={7} className="text-center py-12 text-slate-500">کاڵاکان باردەکرێن...</td></tr>
              ) : filteredItems.length === 0 ? (
                <tr><td colSpan={7} className="text-center py-12 text-slate-500">هیچ کاڵایەک نەدۆزرایەوە کە لەگەڵ گەڕانەکەتدا بگونجێت.</td></tr>
              ) : (
                paginatedItems.map((item, index) => (
                  <tr key={item.id} className="block md:table-row mb-4 md:mb-0 bg-white dark:bg-slate-800 md:bg-transparent p-4 md:p-0 rounded-2xl md:rounded-none border border-slate-200 dark:border-slate-700/50 md:border-none hover:bg-slate-50 dark:hover:bg-slate-900/20 transition-colors group shadow-sm md:shadow-none">
                    <td className="hidden md:table-cell px-6 py-4 text-slate-500 font-medium">
                      {(currentPage - 1) * itemsPerPage + index + 1}
                    </td>
                    <td className="block md:table-cell px-2 py-3 md:px-6 md:py-4 border-b border-slate-100 dark:border-slate-700/50 md:border-none">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg bg-indigo-50 dark:bg-indigo-900/20 flex items-center justify-center text-indigo-500 shrink-0">
                          {item.category === 'Vehicles' ? <Car size={20}/> : item.category === 'IT Equipment' ? <HardDrive size={20}/> : <Package size={20}/>}
                        </div>
                        <div>
                          <p className="font-bold text-slate-900 dark:text-white">{item.name}</p>
                          <div className="flex items-center gap-2 mt-1">
                            {item.itemNumber && <span className="font-mono text-xs text-indigo-600 dark:text-indigo-400 font-bold bg-indigo-50 dark:bg-indigo-900/30 px-1.5 py-0.5 rounded">#{item.itemNumber}</span>}
                            <span className="font-mono text-xs text-slate-400">{item.barcode}</span>
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="block md:table-cell px-2 py-3 md:px-6 md:py-4 border-b border-slate-100 dark:border-slate-700/50 md:border-none">
                      <div className="flex flex-col gap-1.5 items-start">
                        <span className="px-2 py-0.5 rounded text-[10px] uppercase tracking-wider font-bold bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300">{item.category || 'بێ پۆلێن'}</span>
                        <div className="flex gap-1.5">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${item.condition === 'NEW' ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}>{item.condition === 'NEW' ? 'تازە' : 'کۆن'}</span>
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${item.isOwned ? 'bg-blue-100 text-blue-700' : 'bg-purple-100 text-purple-700'}`}>{item.isOwned ? 'مڵک' : 'کرێ / نەخێر'}</span>
                        </div>
                      </div>
                    </td>
                    <td className="block md:table-cell px-2 py-3 md:px-6 md:py-4 border-b border-slate-100 dark:border-slate-700/50 md:border-none">
                      {item.addedBy ? (
                        <div className="flex items-center gap-2">
                          <div className="w-6 h-6 rounded-full bg-slate-200 dark:bg-slate-700 flex items-center justify-center text-xs font-bold text-slate-600 dark:text-slate-300">
                            {item.addedBy.firstName[0]}
                          </div>
                          <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                            {item.addedBy.firstName} {item.addedBy.lastName}
                          </span>
                        </div>
                      ) : (
                        <span className="text-sm text-slate-400">نەناسراو</span>
                      )}
                    </td>
                    <td className="block md:table-cell px-2 py-3 md:px-6 md:py-4 border-b border-slate-100 dark:border-slate-700/50 md:border-none">
                      <div className="flex flex-col gap-1">
                        <span className={`inline-flex items-center gap-1.5 w-fit px-2.5 py-1 rounded-full text-xs font-bold ${item.quantity <= item.minStock ? 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400' : 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'}`}>
                          {item.quantity <= item.minStock ? <AlertTriangle size={12}/> : <CheckCircle size={12}/>}
                          {item.quantity} لە کۆگا هەیە
                        </span>
                        <span className="text-xs text-slate-500 flex items-center gap-1 mt-1">
                          <MapPin size={12}/> {item.location || 'شوێن دیارینەکراوە'}
                        </span>
                      </div>
                    </td>
                    <td className="block md:table-cell px-2 py-3 md:px-6 md:py-4 border-b border-slate-100 dark:border-slate-700/50 md:border-none">
                      <div className="text-xs space-y-1">
                        <p className="text-slate-600 dark:text-slate-300 font-medium">بەها: <span className="text-slate-900 dark:text-white font-bold">{item.currency === 'IQD' ? `${item.value?.toLocaleString() || '0'} د.ع` : `$${item.value?.toLocaleString() || '0.00'}`}</span></p>
                        <p className="text-slate-600 dark:text-slate-300 font-medium">کۆی گشتی: <span className="text-slate-900 dark:text-white font-bold">{item.currency === 'IQD' ? `${item.estimatedTotal?.toLocaleString() || '0'} د.ع` : `$${item.estimatedTotal?.toLocaleString() || '0.00'}`}</span></p>
                      </div>
                    </td>
                    <td className="block md:table-cell px-2 py-3 md:px-6 md:py-4 text-end mt-4 md:mt-0 pt-4 md:pt-4 border-t md:border-t-0 border-slate-100 dark:border-slate-700/50">
                      <div className="flex flex-wrap items-center justify-end gap-2 md:opacity-0 md:group-hover:opacity-100 transition-opacity">
                        <button onClick={() => setQrModalItem(item)} className="p-1.5 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-900/20 dark:hover:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400 rounded-lg transition-colors" title="QR کۆد">
                          <QrCode size={16} />
                        </button>
                        <PermissionGate permission="action:inventory:update" fallback={null}>
                          <button onClick={() => handleEditClick(item)} className="p-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-600 dark:text-slate-300 rounded-lg transition-colors" title="دەستکاری">
                            <Pen size={16} />
                          </button>
                        </PermissionGate>
                        <PermissionGate permission="action:inventory:delete" fallback={null}>
                          <button onClick={() => handleDeleteItem(item.id)} className="p-2 text-slate-400 hover:text-red-600 dark:hover:text-red-400 transition-colors tooltip-trigger" title="سڕینەوە">
                            <Trash2 size={18} />
                          </button>
                        </PermissionGate>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {filteredItems.length > 0 && (
              <tfoot className="bg-slate-50 dark:bg-slate-900/50 border-t border-slate-200 dark:border-slate-700 hidden md:table-footer-group">
                <tr className="md:table-row">
                  <td colSpan={5} className="px-6 py-4 text-end font-bold text-slate-700 dark:text-slate-300">
                    کۆی گشتی بەهای دارایی کاڵا پیشاندراوەکان:
                  </td>
                  <td colSpan={2} className="px-6 py-4 font-bold text-indigo-600 dark:text-indigo-400 text-start">
                    <div className="flex flex-col gap-1">
                      <span>${displayedTotalUsd.toLocaleString()} (دۆلار)</span>
                      <span>{displayedTotalIqd.toLocaleString()} د.ع (دینار)</span>
                    </div>
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        
        {/* Pagination Footer */}
        {totalPages > 1 && (
          <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between bg-white dark:bg-slate-800">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              پیشاندانی {((currentPage - 1) * itemsPerPage) + 1} تا {Math.min(currentPage * itemsPerPage, filteredItems.length)} لە کۆی {filteredItems.length}
            </p>
            <div className="flex items-center gap-2">
              <button 
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                <ChevronRight size={18} />
              </button>
              <span className="text-sm font-medium text-slate-700 dark:text-slate-300 px-4">
                پەڕەی {currentPage} لە {totalPages}
              </span>
              <button 
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                <ChevronLeft size={18} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Movement Modal */}
      {isMovementModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-800 rounded-3xl p-6 w-full max-w-md shadow-xl">
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-lg font-bold flex items-center gap-2 text-slate-900 dark:text-white">
                {movementType === 'CHECK_IN' ? <span className="text-green-500 flex items-center gap-2"><ArrowRightLeft size={20}/> گەڕاندنەوەی کاڵا</span> : <span className="text-amber-500 flex items-center gap-2"><ArrowRightLeft size={20}/> دەرچوونی کاڵا</span>}
              </h3>
              <button onClick={() => setIsMovementModalOpen(false)} className="text-slate-400 hover:text-slate-600 dark:hover:text-white"><X size={20}/></button>
            </div>
            
            <form onSubmit={handleRecordMovement} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">بڕ *</label>
                <input type="number" min="1" value={movementQuantity} onChange={(e) => setMovementQuantity(e.target.value)} required className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 p-3 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500" />
              </div>

              {movementType === 'CHECK_OUT' && (
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">دیاریکردن بۆ کارمەند</label>
                  <select value={assignedToUserId} onChange={(e) => setAssignedToUserId(e.target.value)} className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 p-3 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500">
                    <option value="">بێ دیاریکردن (دەرچوونی گشتی)</option>
                    {employees.map(emp => (
                      <option key={emp.id} value={emp.userId}>{emp.name}</option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">تێبینییەکان</label>
                <textarea value={movementNotes} onChange={(e) => setMovementNotes(e.target.value)} className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 p-3 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500" rows={3} placeholder="دۆخ، هۆکار، هتد." />
              </div>

              <div className="pt-2 flex gap-3">
                <button type="button" onClick={() => setIsMovementModalOpen(false)} className="flex-1 py-3 bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-white font-bold rounded-xl transition-colors">پاشگەزبوونەوە</button>
                <button type="submit" className={`flex-1 py-3 text-white font-bold rounded-xl transition-colors ${movementType === 'CHECK_IN' ? 'bg-green-600 hover:bg-green-700' : 'bg-amber-600 hover:bg-amber-700'}`}>پەسەندکردن</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* History Modal */}
      {historyItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-800 rounded-3xl p-6 w-full max-w-lg shadow-xl">
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-lg font-bold flex items-center gap-2 text-slate-900 dark:text-white">
                <History size={20} className="text-indigo-500"/> مێژووی جوڵەکان
              </h3>
              <button onClick={() => setHistoryItem(null)} className="text-slate-400 hover:text-slate-600 dark:hover:text-white"><X size={20}/></button>
            </div>
            
            <div className="mb-4">
              <p className="font-bold text-slate-900 dark:text-white">{historyItem.name}</p>
              <p className="text-xs text-slate-500 font-mono">بارکۆد: {historyItem.barcode}</p>
            </div>

            <div className="space-y-3 max-h-96 overflow-y-auto pr-2 custom-scrollbar">
              {!historyItem.movements || historyItem.movements.length === 0 ? (
                <p className="text-center text-slate-500 py-8">هیچ مێژوویەکی جوڵە بەردەست نییە بۆ ئەم کاڵایە.</p>
              ) : (
                historyItem.movements.map((mov) => (
                  <div key={mov.id} className="flex gap-4 p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-slate-100 dark:border-slate-700/50">
                    <div className={`mt-1 shrink-0 w-8 h-8 rounded-full flex items-center justify-center ${mov.type === 'CHECK_IN' ? 'bg-green-100 text-green-600' : 'bg-amber-100 text-amber-600'}`}>
                      {mov.type === 'CHECK_IN' ? <ArrowRightLeft size={14} className="rotate-90"/> : <ArrowRightLeft size={14} className="-rotate-90"/>}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className={`font-bold text-sm ${mov.type === 'CHECK_IN' ? 'text-green-600 dark:text-green-400' : 'text-amber-600 dark:text-amber-400'}`}>
                          {mov.type === 'CHECK_IN' ? 'گەڕێندراوەتەوە' : 'دەرچووە'}
                        </span>
                        <span className="text-xs font-bold text-slate-500 bg-slate-200 dark:bg-slate-700 px-2 rounded-full">{mov.quantity} یەکە</span>
                      </div>
                      <p className="text-xs text-slate-500 mt-1 flex items-center gap-1"><Clock size={12}/> {format(new Date(mov.createdAt), 'MMM dd, yyyy HH:mm')}</p>
                      
                      {mov.assignedToUser && (
                        <p className="text-sm mt-2 text-slate-700 dark:text-slate-300">
                          <span className="text-slate-500 text-xs">دیاریکراوە بۆ:</span> {mov.assignedToUser.name}
                        </p>
                      )}
                      {mov.notes && (
                        <p className="text-sm mt-1 text-slate-600 dark:text-slate-400 italic">"{mov.notes}"</p>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
            
            <button onClick={() => setHistoryItem(null)} className="w-full mt-6 py-3 bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-white font-bold rounded-xl transition-colors">
              داخستن
            </button>
          </div>
        </div>
      )}

      {/* Category Management Modal */}
      {isCategoryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-800 rounded-3xl p-6 w-full max-w-md shadow-xl">
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-lg font-bold flex items-center gap-2 text-slate-900 dark:text-white">
                <Settings size={20} className="text-indigo-500" /> بەڕێوەبردنی پۆلێنەکان
              </h3>
              <button onClick={() => setIsCategoryModalOpen(false)} className="text-slate-400 hover:text-slate-600 dark:hover:text-white"><X size={20}/></button>
            </div>
            
            <form onSubmit={handleCreateCategory} className="flex gap-2 mb-6">
              <input 
                type="text" 
                value={newCategoryName} 
                onChange={(e) => setNewCategoryName(e.target.value)} 
                placeholder="ناوی پۆلێنی نوێ..." 
                required 
                className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 p-2.5 text-sm text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500"
              />
              <button type="submit" className="bg-indigo-600 hover:bg-indigo-700 text-white p-2.5 rounded-xl transition-colors">
                <Plus size={20} />
              </button>
            </form>

            <div className="max-h-64 overflow-y-auto space-y-2 pr-1">
              {categories.filter(c => c.id !== 'All').map(cat => (
                <div key={cat.id} className="flex items-center justify-between p-3 bg-slate-50 dark:bg-slate-900/50 rounded-xl border border-slate-200 dark:border-slate-700">
                  <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300 font-medium text-sm">
                    {cat.icon}
                    {cat.label}
                  </div>
                  <button 
                    onClick={() => handleDeleteCategory(cat.id)}
                    className="p-1.5 text-red-500 hover:bg-red-100 dark:hover:bg-red-900/30 rounded-lg transition-colors"
                    title="سڕینەوەی پۆلێن"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}
              {categories.length === 1 && (
                <p className="text-center text-slate-500 text-sm py-4">هیچ پۆلێنێک نییە</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Scanned Asset Modal */}
      {scannedAsset && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in print:static print:inset-auto print:bg-white print:block print:w-full print:h-full">
          <div className="bg-white dark:bg-slate-800 rounded-3xl p-6 w-full max-w-sm shadow-xl flex flex-col items-center print:shadow-none print:w-full print:max-w-none print:p-0">
            <div className="w-full flex justify-between items-center mb-6 print:hidden">
              <h3 className="text-lg font-bold flex items-center gap-2 text-slate-900 dark:text-white">
                <ScanLine size={20} className="text-indigo-500" /> زانیاری کاڵا
              </h3>
              <button onClick={() => setScannedAsset(null)} className="text-slate-400 hover:text-slate-600 dark:hover:text-white"><X size={20}/></button>
            </div>
            
            <div id="asset-print-area" className="flex flex-col items-center w-full print:break-inside-avoid">
              <div className="bg-white p-4 rounded-2xl shadow-inner border border-slate-100 flex justify-center print:border-none print:shadow-none print:p-0">
                  <QRCode 
                    value={`${window.location.origin}/inventory/view/${scannedAsset.id}`} 
                    size={160}
                    level="H"
                  />
              </div>
              
              <h4 className="text-center font-bold text-slate-800 dark:text-slate-200 mt-4 print:mt-8 print:text-black print:text-2xl">{scannedAsset.name}</h4>
              <p className="text-sm text-slate-500 mt-1 font-mono print:hidden">{scannedAsset.receiptNumber || scannedAsset.barcode}</p>
              
              <div className="w-full mt-4 space-y-2 text-start print:hidden">
                <div className="flex justify-between text-sm border-b border-slate-100 dark:border-slate-700/50 pb-2">
                  <span className="text-slate-500">پۆلێن:</span>
                  <span className="font-bold text-slate-900 dark:text-white">{scannedAsset.category || 'بێ پۆلێن'}</span>
                </div>
                <div className="flex justify-between text-sm border-b border-slate-100 dark:border-slate-700/50 pb-2">
                  <span className="text-slate-500">لە کۆگا ماوە:</span>
                  <span className={`font-bold ${scannedAsset.quantity <= scannedAsset.minStock ? 'text-red-500' : 'text-green-500'}`}>{scannedAsset.quantity} عدەد</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-slate-500">شوێن:</span>
                  <span className="font-bold text-slate-900 dark:text-white">{scannedAsset.location || '-'}</span>
                </div>
              </div>
            </div>

            {/* Print Settings */}
            <div className="w-full flex gap-4 mt-6 bg-slate-100 dark:bg-slate-900/50 p-4 rounded-xl border border-slate-200 dark:border-slate-700/50">
              <div className="flex-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-2 block text-center">پانی - Width (mm)</label>
                <input type="number" value={printWidth} onChange={e => handlePrintWidthChange(e.target.value)} className="w-full p-2.5 border-2 border-slate-300 rounded-lg text-center bg-white dark:bg-slate-800 dark:border-slate-600 dark:text-white text-slate-900 font-bold text-lg" />
              </div>
              <div className="flex-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-2 block text-center">بەرزی - Height (mm)</label>
                <input type="number" value={printHeight} onChange={e => handlePrintHeightChange(e.target.value)} className="w-full p-2.5 border-2 border-slate-300 rounded-lg text-center bg-white dark:bg-slate-800 dark:border-slate-600 dark:text-white text-slate-900 font-bold text-lg" />
              </div>
            </div>

            <button onClick={() => {
              const qrContainer = document.getElementById('asset-print-area');
              if (!qrContainer) return;
              const svgEl = qrContainer.querySelector('svg');
              const qrHtml = svgEl ? svgEl.outerHTML : '';
              const itemName = scannedAsset.name;

              const iframe = document.createElement('iframe');
              iframe.style.display = 'none';
              document.body.appendChild(iframe);

              const doc = iframe.contentWindow?.document;
              if (!doc) return;

              doc.open();
              doc.write(`
                <html>
                  <head>
                    <title>Print Asset QR</title>
                    <style>
                      body { text-align: center; padding-top: 10px; font-family: sans-serif; width: ${printWidth}mm; height: ${printHeight}mm; margin: 0; box-sizing: border-box; overflow: hidden; }
                      @page { size: ${printWidth}mm ${printHeight}mm; margin: 0; }
                      svg, img { width: ${printWidth - 15}mm; height: ${printWidth - 15}mm; margin: 0 auto; display: block; max-height: ${printHeight - 15}mm; }
                      h4 { font-size: 14px; margin-top: 5px; margin-bottom: 0; color: #000; font-weight: bold; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
                    </style>
                  </head>
                  <body>
                    ${qrHtml}
                    <h4>${itemName}</h4>
                  </body>
                </html>
              `);
              doc.close();

              setTimeout(() => {
                iframe.contentWindow?.print();
                setTimeout(() => {
                  if (document.body.contains(iframe)) {
                    document.body.removeChild(iframe);
                  }
                }, 1000);
              }, 250);
            }} className="mt-4 w-full bg-indigo-600 hover:bg-indigo-700 text-white p-3 rounded-xl flex items-center justify-center gap-2 transition-colors print:hidden">
              <Printer size={20} />
              پرینتکردنی لەیبڵ
            </button>
          </div>
        </div>
      )}

      {/* QR Code Modal */}
      {qrModalItem && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in print:static print:inset-auto print:bg-white print:block print:w-full print:h-full">
          <div className="bg-white dark:bg-slate-800 rounded-3xl p-6 w-full max-w-sm shadow-xl flex flex-col items-center print:shadow-none print:w-full print:max-w-none print:p-0">
            <div className="w-full flex justify-between items-center mb-6 print:hidden">
              <h3 className="text-lg font-bold flex items-center gap-2 text-slate-900 dark:text-white">
                <QrCode size={20} className="text-indigo-500" /> QR کۆد
              </h3>
              <button onClick={() => setQrModalItem(null)} className="text-slate-400 hover:text-slate-600 dark:hover:text-white"><X size={20}/></button>
            </div>
            <div id="qr-print-area" className="flex flex-col items-center w-full print:break-inside-avoid">
              <div className="bg-white p-4 rounded-2xl shadow-inner border border-slate-100 flex justify-center print:border-none print:shadow-none print:p-0">
                  <QRCode 
                    value={`${window.location.origin}/inventory/view/${qrModalItem.id}`} 
                    size={200}
                    level="H"
                  />
              </div>
              
              <h4 className="text-center font-bold text-slate-800 dark:text-slate-200 mt-4 print:mt-8 print:text-black print:text-2xl">{qrModalItem.name}</h4>
              <p className="text-sm text-slate-500 mt-1 font-mono print:hidden">{qrModalItem.receiptNumber || qrModalItem.barcode}</p>
            </div>

            {/* Print Settings */}
            <div className="w-full flex gap-4 mt-6 bg-slate-100 dark:bg-slate-900/50 p-4 rounded-xl border border-slate-200 dark:border-slate-700/50">
              <div className="flex-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-2 block text-center">پانی - Width (mm)</label>
                <input type="number" value={printWidth} onChange={e => handlePrintWidthChange(e.target.value)} className="w-full p-2.5 border-2 border-slate-300 rounded-lg text-center bg-white dark:bg-slate-800 dark:border-slate-600 dark:text-white text-slate-900 font-bold text-lg" />
              </div>
              <div className="flex-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-2 block text-center">بەرزی - Height (mm)</label>
                <input type="number" value={printHeight} onChange={e => handlePrintHeightChange(e.target.value)} className="w-full p-2.5 border-2 border-slate-300 rounded-lg text-center bg-white dark:bg-slate-800 dark:border-slate-600 dark:text-white text-slate-900 font-bold text-lg" />
              </div>
            </div>

            <button onClick={() => {
              const qrContainer = document.getElementById('qr-print-area');
              if (!qrContainer) return;
              const svgEl = qrContainer.querySelector('svg');
              const qrHtml = svgEl ? svgEl.outerHTML : '';
              const itemName = qrModalItem.name;

              const iframe = document.createElement('iframe');
              iframe.style.display = 'none';
              document.body.appendChild(iframe);

              const doc = iframe.contentWindow?.document;
              if (!doc) return;

              doc.open();
              doc.write(`
                <html>
                  <head>
                    <title>Print QR</title>
                    <style>
                      body { text-align: center; padding-top: 10px; font-family: sans-serif; width: ${printWidth}mm; height: ${printHeight}mm; margin: 0; box-sizing: border-box; overflow: hidden; }
                      @page { size: ${printWidth}mm ${printHeight}mm; margin: 0; }
                      svg, img { width: ${printWidth - 15}mm; height: ${printWidth - 15}mm; margin: 0 auto; display: block; max-height: ${printHeight - 15}mm; }
                      h4 { font-size: 14px; margin-top: 5px; margin-bottom: 0; color: #000; font-weight: bold; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
                    </style>
                  </head>
                  <body>
                    ${qrHtml}
                    <h4>${itemName}</h4>
                  </body>
                </html>
              `);
              doc.close();

              setTimeout(() => {
                iframe.contentWindow?.print();
                setTimeout(() => {
                  if (document.body.contains(iframe)) {
                    document.body.removeChild(iframe);
                  }
                }, 1000);
              }, 250);
            }} className="mt-4 w-full bg-indigo-600 hover:bg-indigo-700 text-white p-3 rounded-xl flex items-center justify-center gap-2 transition-colors print:hidden">
              <Printer size={20} />
              پرینتکردن
            </button>
          </div>
        </div>
      )}
      </div>
    </div>
      {/* Web QR Scanner Modal */}
      {isWebScanning && (
        <div className="fixed inset-0 z-[9999] flex flex-col items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-800 rounded-3xl p-6 shadow-xl w-full max-w-md">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-xl font-bold text-slate-900 dark:text-white">سکانکردنی QR</h3>
              <button onClick={() => setIsWebScanning(false)} className="text-slate-400 hover:text-slate-600 dark:hover:text-white transition-colors">
                <X size={24} />
              </button>
            </div>
            <QRScanner 
              onScan={(decodedText) => {
                setIsWebScanning(false);
                const sanitizedText = decodedText.trim();
                
                if (scanMode === 'FORM') {
                  setBarcode(sanitizedText);
                  toast.success('بارکۆدەکە بە سەرکەوتوویی سکان کرا');
                } else {
                  const rawContent = decodedText || '';
                  const extractedId = rawContent.includes('/') ? rawContent.split('/').pop()?.trim().toLowerCase() || '' : rawContent.trim().toLowerCase();
                  
                  setSearchQuery(extractedId);
                  const match = items.find(i => {
                    const fields = [i.id, i.barcode, i.receiptNumber, i.itemNumber, i.serialNumber];
                    return fields.some(field => field && (field.trim().toLowerCase().includes(extractedId) || extractedId.includes(field.trim().toLowerCase())));
                  });
                  console.log('Web Scanner Match Result:', match);
                  if (match) {
                    setScannedAsset(match);
                    toast.success('کاڵاکە دۆزرایەوە');
                  } else {
                    toast.error('هیچ کاڵایەک نەدۆزرایەوە بەم بارکۆدە');
                  }
                }
              }}
            />
            <p className="text-center text-sm text-slate-500 mt-4">کامێراکە بەرامبەر بارکۆد یان QR کۆدەکە دابنێ</p>
          </div>
        </div>
      )}
    </PermissionGate>
  );
}
