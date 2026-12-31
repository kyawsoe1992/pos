const DB_NAME = 'ShopPulseDB';
const DB_VERSION = 1;

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains('products')) {
        db.createObjectStore('products', { keyPath: 'id', autoIncrement: true });
      }
      if (!db.objectStoreNames.contains('sales')) {
        db.createObjectStore('sales', { keyPath: 'id', autoIncrement: true });
      }
      if (!db.objectStoreNames.contains('aiPlans')) {
        db.createObjectStore('aiPlans', { keyPath: 'id', autoIncrement: true });
      }
      if (!db.objectStoreNames.contains('tips')) {
        db.createObjectStore('tips', { keyPath: 'id', autoIncrement: true });
      }
      if (!db.objectStoreNames.contains('settings')) {
        db.createObjectStore('settings', { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function withStore(storeName, mode, fn) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    const result = fn(store);
    tx.oncomplete = () => resolve(result?.result !== undefined ? result.result : result);
    tx.onerror = () => reject(tx.error);
  });
}

export const db = {
  async getAll(storeName) {
    const database = await openDB();
    return new Promise((resolve, reject) => {
      const tx = database.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  },

  async put(storeName, item) {
    return withStore(storeName, 'readwrite', (store) => store.put(item));
  },

  async add(storeName, item) {
    return withStore(storeName, 'readwrite', (store) => store.add(item));
  },

  async delete(storeName, key) {
    return withStore(storeName, 'readwrite', (store) => store.delete(key));
  },

  async getSetting(key, fallback = null) {
    const database = await openDB();
    return new Promise((resolve) => {
      const tx = database.transaction('settings', 'readonly');
      const req = tx.objectStore('settings').get(key);
      req.onsuccess = () => resolve(req.result ? req.result.value : fallback);
      req.onerror = () => resolve(fallback);
    });
  },

  async setSetting(key, value) {
    return this.put('settings', { key, value });
  },

  async seedIfEmpty() {
    const products = await this.getAll('products');
    if (products.length === 0) {
      const initialProducts = [
        { name: 'Vitamin C Serum 30ml', sku: 'SKN-001', category: 'Skincare', cost: 12000, price: 18500, stock: 24, lowThreshold: 5 },
        { name: 'Matcha Latte Bottle', sku: 'BEV-012', category: 'Beverages', cost: 2800, price: 4500, stock: 42, lowThreshold: 10 },
        { name: 'Sunscreen SPF 50+', sku: 'SKN-004', category: 'Skincare', cost: 14500, price: 22000, stock: 3, lowThreshold: 5 },
        { name: 'Silk Hair Scrunchie Set', sku: 'ACC-003', category: 'Accessories', cost: 3500, price: 6000, stock: 19, lowThreshold: 5 },
        { name: 'Lip Balm Berry Tint', sku: 'SKN-008', category: 'Skincare', cost: 5000, price: 8500, stock: 31, lowThreshold: 6 },
        { name: 'Canvas Tote Bag', sku: 'ACC-009', category: 'Accessories', cost: 7500, price: 12000, stock: 14, lowThreshold: 4 }
      ];
      for (const p of initialProducts) await this.add('products', p);
    }

    const tips = await this.getAll('tips');
    if (tips.length === 0) {
      const initialTips = [
        {
          frequency: 'daily',
          tag: 'TODAY FEATURED',
          title: '15-Second Packing Videos Win Organic Reach in 2026',
          body: 'Small shops showing real order packing + thank-you notes get 2.4x more organic reach on Facebook & TikTok without paid ads.',
          date: 'Today'
        },
        {
          frequency: 'daily',
          tag: 'QUICK TIP',
          title: 'QR Receipt Stickers for Repeat Orders',
          body: 'Place a small QR sticker on takeaway bags linking to your Facebook Page or Telegram Channel with "Show this for 5% off next visit."',
          date: 'Today'
        },
        {
          frequency: 'weekly',
          tag: 'WEEKLY TRICK',
          title: 'The "Payday Bundle" Pricing Strategy',
          body: 'Between the 25th and 5th of each month, bundle 2 high-margin bestsellers with 1 slow-moving item at a clean round price.',
          date: 'This Week'
        },
        {
          frequency: 'weekly',
          tag: 'LOCAL TREND',
          title: 'Messenger Quick-Reply Buttons That Convert',
          body: 'Set 3 instant buttons: "Check Price", "Delivery Fee", and "KBZPay / WavePay" so busy buyers never drop off while waiting.',
          date: 'This Week'
        }
      ];
      for (const t of initialTips) await this.add('tips', t);
    }

    const shopName = await this.getSetting('shopName');
    if (!shopName) {
      await this.setSetting('shopName', "May's Boutique");
      await this.setSetting('aiProvider', 'gemini');
      await this.setSetting('tipFrequency', 'daily');
    }
  },

  async getSalesAnalytics(days = 30) {
    const sales = await this.getAll('sales');
    const products = await this.getAll('products');
    const cutoff = Date.now() - days * 86400000;
    const recent = sales.filter((s) => new Date(s.createdAt).getTime() >= cutoff);

    const itemCounts = {};
    let totalRevenue = 0;
    for (const sale of recent) {
      totalRevenue += sale.total || 0;
      for (const item of sale.items || []) {
        itemCounts[item.name] = (itemCounts[item.name] || 0) + item.qty;
      }
    }

    const sorted = Object.entries(itemCounts).sort((a, b) => b[1] - a[1]);
    const topSellers = sorted.slice(0, 3).map(([name, qty]) => ({ name, qty }));
    const slowMovers = products
      .filter((p) => (itemCounts[p.name] || 0) <= 2)
      .slice(0, 3)
      .map((p) => ({ name: p.name, stock: p.stock, sold: itemCounts[p.name] || 0 }));

    return {
      orderCount: recent.length,
      totalRevenue,
      topSellers,
      slowMovers,
      lowStock: products.filter((p) => p.stock <= (p.lowThreshold || 5))
    };
  },

  async exportAllData() {
    const [products, sales, aiPlans, tips, settings] = await Promise.all([
      this.getAll('products'),
      this.getAll('sales'),
      this.getAll('aiPlans'),
      this.getAll('tips'),
      this.getAll('settings')
    ]);
    return {
      app: 'ShopPulsePOS',
      version: 1,
      exportedAt: new Date().toISOString(),
      data: { products, sales, aiPlans, tips, settings: settings.filter((s) => s.key !== 'aiApiKey') }
    };
  },

  async importAllData(snapshot) {
    if (!snapshot?.data) throw new Error('Invalid backup file format');
    const stores = ['products', 'sales', 'aiPlans', 'tips', 'settings'];
    const database = await openDB();
    for (const storeName of stores) {
      const items = snapshot.data[storeName];
      if (!Array.isArray(items)) continue;
      await new Promise((resolve, reject) => {
        const tx = database.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);
        if (storeName !== 'settings') store.clear();
        for (const item of items) store.put(item);
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
    }
  }
};
