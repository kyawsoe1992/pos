import { db } from './db.js';
import { generateMarketingPlan } from './ai.js';
import { connectGoogleDrive, uploadBackupToDrive, downloadLocalBackup } from './drive.js';

let products = [];
let cart = [];
let activeCat = 'All';
let searchQ = '';
let selectedPay = 'Cash';
let tipFilter = 'all';

async function init() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
  await db.seedIfEmpty();
  await reloadAll();
  updateNetworkUI();

  window.addEventListener('online', async () => {
    updateNetworkUI();
    const connected = await db.getSetting('googleConnected', false);
    if (connected) {
      uploadBackupToDrive().then((ts) => {
        document.getElementById('lastBackupText').textContent = ts;
      }).catch(() => {});
    }
  });
  window.addEventListener('offline', updateNetworkUI);
}

async function reloadAll() {
  products = await db.getAll('products');
  renderCatalog();
  renderCart();
  renderInventory();
  await renderAIStudio();
  await renderTips();
  await loadSettingsUI();
}

function updateNetworkUI() {
  const online = navigator.onLine;
  const dot = document.getElementById('netDot');
  const label = document.getElementById('netLabel');
  const pill = document.getElementById('topSyncPill');
  const warn = document.getElementById('aiOfflineWarn');
  const genBtn = document.getElementById('genAiBtn');

  dot.className = online ? 'dot' : 'dot offline';
  label.textContent = online ? 'Online · Ready' : 'Offline · Local Mode';
  pill.className = online ? 'pill online' : 'pill offline';
  pill.textContent = online ? '● Online · Local DB' : '● Offline (Saved Locally)';
  if (warn) warn.style.display = online ? 'none' : 'block';
  if (genBtn) genBtn.disabled = !online;
}

window.switchView = function (id) {
  document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
  document.getElementById(`view-${id}`).classList.add('active');
  document.querySelectorAll('[data-nav]').forEach((b) => {
    b.classList.toggle('active', b.dataset.nav === id);
  });
  if (id === 'ai') renderAIStudio();
};

function renderCatalog() {
  const cats = ['All', ...new Set(products.map((p) => p.category))];
  document.getElementById('catTabs').innerHTML = cats
    .map((c) => `<button class="cat ${activeCat === c ? 'active' : ''}" onclick="setCat('${c}')">${c}</button>`)
    .join('');

  const filtered = products.filter(
    (p) => (activeCat === 'All' || p.category === activeCat) &&
      (p.name.toLowerCase().includes(searchQ) || p.sku.toLowerCase().includes(searchQ))
  );

  document.getElementById('productGrid').innerHTML = filtered
    .map((p) => {
      const isLow = p.stock <= (p.lowThreshold || 5);
      return `
        <div class="card" onclick="addToCart(${p.id})">
          <div class="thumb">${p.category}</div>
          <h3>${p.name}</h3>
          <div class="stock ${isLow ? 'low' : ''}">${isLow ? 'Low Stock: ' : 'Stock: '}${p.stock} pcs</div>
          <div class="price">${Number(p.price).toLocaleString()} MMK</div>
        </div>
      `;
    })
    .join('');
}

window.setCat = (c) => { activeCat = c; renderCatalog(); };
window.onSearch = (q) => { searchQ = q.toLowerCase(); renderCatalog(); };

window.addToCart = (id) => {
  const prod = products.find((p) => p.id === id);
  if (!prod || prod.stock <= 0) return alert('Out of stock!');
  const existing = cart.find((c) => c.id === id);
  if (existing) {
    if (existing.qty >= prod.stock) return alert('Reached available stock limit.');
    existing.qty++;
  } else {
    cart.push({ id: prod.id, name: prod.name, price: prod.price, qty: 1 });
  }
  renderCart();
};

window.chgQty = (id, delta) => {
  const item = cart.find((c) => c.id === id);
  if (!item) return;
  item.qty += delta;
  if (item.qty <= 0) cart = cart.filter((c) => c.id !== id);
  renderCart();
};

window.selectPay = (method, btn) => {
  selectedPay = method;
  document.querySelectorAll('.pay-btn').forEach((b) => b.classList.remove('active'));
  btn.classList.add('active');
};

function renderCart() {
  const el = document.getElementById('cartItems');
  if (!cart.length) {
    el.innerHTML = '<p style="color:var(--muted); font-size:13px; padding:24px 0;">Tap a product to start an order.</p>';
  } else {
    el.innerHTML = cart
      .map(
        (c) => `
      <div class="cart-item">
        <div>
          <div style="font-size:13px; font-weight:600;">${c.name}</div>
          <div style="font-size:12px; color:var(--muted);">${c.price.toLocaleString()} MMK × ${c.qty}</div>
        </div>
        <div class="qty-ctrl">
          <button onclick="chgQty(${c.id}, -1)">-</button>
          <span>${c.qty}</span>
          <button onclick="chgQty(${c.id}, 1)">+</button>
        </div>
      </div>`
      )
      .join('');
  }
  const total = cart.reduce((s, c) => s + c.price * c.qty, 0);
  document.getElementById('subtotal').textContent = `${total.toLocaleString()} MMK`;
  document.getElementById('total').textContent = `${total.toLocaleString()} MMK`;
}

window.completeSale = async () => {
  if (!cart.length) return alert('Cart is empty!');
  const total = cart.reduce((s, c) => s + c.price * c.qty, 0);
  const receiptNo = 'INV-' + Date.now().toString().slice(-6);

  await db.add('sales', {
    receiptNo,
    items: cart,
    total,
    paymentMethod: selectedPay,
    createdAt: new Date().toISOString(),
    synced: false
  });

  for (const item of cart) {
    const prod = products.find((p) => p.id === item.id);
    if (prod) {
      prod.stock = Math.max(0, prod.stock - item.qty);
      await db.put('products', prod);
    }
  }

  cart = [];
  await reloadAll();
  alert(`Receipt ${receiptNo} saved to IndexedDB (${total.toLocaleString()} MMK · ${selectedPay}).`);
};

function renderInventory() {
  const totalVal = products.reduce((s, p) => s + p.price * p.stock, 0);
  const lowCount = products.filter((p) => p.stock <= (p.lowThreshold || 5)).length;
  document.getElementById('kpiTotalProducts').textContent = products.length;
  document.getElementById('kpiInvValue').textContent = `${totalVal.toLocaleString()} MMK`;
  document.getElementById('kpiLowStock').textContent = `${lowCount} items`;

  document.getElementById('invTableBody').innerHTML = products
    .map((p) => {
      const low = p.stock <= (p.lowThreshold || 5);
      return `
      <tr>
        <td><strong>${p.name}</strong></td>
        <td>${p.sku}</td>
        <td>${Number(p.cost).toLocaleString()} MMK</td>
        <td>${Number(p.price).toLocaleString()} MMK</td>
        <td style="color:${low ? 'var(--red)' : 'inherit'}; font-weight:700;">${p.stock} pcs</td>
        <td><span class="pill ${low ? 'offline' : 'online'}">${low ? 'Low Stock' : 'In Stock'}</span></td>
        <td><button class="btn danger" style="padding:5px 10px; font-size:11px;" onclick="deleteProduct(${p.id})">Delete</button></td>
      </tr>`;
    })
    .join('');
}

window.addProductForm = async (e) => {
  e.preventDefault();
  const f = e.target;
  await db.add('products', {
    name: f.name.value.trim(),
    sku: f.sku.value.trim(),
    category: f.category.value.trim() || 'General',
    cost: Number(f.cost.value),
    price: Number(f.price.value),
    stock: Number(f.stock.value),
    lowThreshold: 5
  });
  f.reset();
  await reloadAll();
};

window.deleteProduct = async (id) => {
  if (!confirm('Delete this product?')) return;
  await db.delete('products', id);
  await reloadAll();
};

async function renderAIStudio() {
  const analytics = await db.getSalesAnalytics(30);
  document.getElementById('aiStats').innerHTML = `
    <div class="idea-card" style="background:var(--emerald-soft); border-color:#A7F3D0;">
      <strong>30-Day Orders: ${analytics.orderCount} · Revenue: ${analytics.totalRevenue.toLocaleString()} MMK</strong>
      <p style="font-size:12px; margin-top:4px;">Top Sellers: ${analytics.topSellers.length ? analytics.topSellers.map(t => `${t.name} (${t.qty})`).join(', ') : 'Record a few sales first'}</p>
    </div>
    <div class="idea-card" style="background:var(--amber-soft); border-color:#FCD34D;">
      <strong>Slow-Moving Stock</strong>
      <p style="font-size:12px; margin-top:4px;">${analytics.slowMovers.length ? analytics.slowMovers.map(s => `${s.name} (${s.stock} left)`).join(', ') : 'None'}</p>
    </div>
  `;

  const plans = (await db.getAll('aiPlans')).reverse();
  document.getElementById('aiPlansList').innerHTML = plans.length
    ? plans
        .map(
          (p) => `
      <div class="idea-card">
        <div style="display:flex; justify-content:space-between; margin-bottom:8px;">
          <span class="pill info">${p.title}</span>
          <span style="font-size:11px; color:var(--muted);">${new Date(p.createdAt).toLocaleString()}</span>
        </div>
        <div class="pre-plan">${p.content}</div>
      </div>`
        )
        .join('')
    : '<p style="color:var(--muted); font-size:13px;">No AI plans generated yet. Add your API key in Settings and click Generate!</p>';
}

window.onGeneratePlan = async () => {
  const btn = document.getElementById('genAiBtn');
  const platform = document.getElementById('aiPlatform').value;
  const language = document.getElementById('aiLang').value;
  btn.disabled = true;
  btn.textContent = 'Analyzing sales & generating...';
  try {
    await generateMarketingPlan({ platform, language });
    await renderAIStudio();
  } catch (err) {
    alert(err.message);
  } finally {
    btn.disabled = !navigator.onLine;
    btn.textContent = 'Generate 7-Day Content Plan';
  }
};

window.setTipFilter = (f) => {
  tipFilter = f;
  renderTips();
};

async function renderTips() {
  const tips = await db.getAll('tips');
  const list = tipFilter === 'all' ? tips : tips.filter((t) => t.frequency === tipFilter);
  document.getElementById('tipsList').innerHTML = list
    .map(
      (t) => `
    <div class="panel">
      <span class="pill ${t.frequency === 'daily' ? 'online' : 'offline'}" style="margin-bottom:10px;">${t.tag} · ${t.frequency.toUpperCase()}</span>
      <h4 style="margin-bottom:6px;">${t.title}</h4>
      <p style="font-size:13px; color:var(--muted); line-height:1.5;">${t.body}</p>
    </div>`
    )
    .join('');
}

async function loadSettingsUI() {
  document.getElementById('setShopName').value = await db.getSetting('shopName', "May's Boutique");
  document.getElementById('setAiProvider').value = await db.getSetting('aiProvider', 'gemini');
  document.getElementById('setAiKey').value = await db.getSetting('aiApiKey', '');
  document.getElementById('setGoogleClientId').value = await db.getSetting('googleClientId', '');
  document.getElementById('lastBackupText').textContent = await db.getSetting('lastBackupAt', 'Not backed up yet');
}

window.saveAISettings = async (e) => {
  e.preventDefault();
  await db.setSetting('shopName', document.getElementById('setShopName').value.trim());
  await db.setSetting('aiProvider', document.getElementById('setAiProvider').value);
  await db.setSetting('aiApiKey', document.getElementById('setAiKey').value.trim());
  alert('Settings saved locally in IndexedDB!');
};

window.onConnectGoogle = async () => {
  const clientId = document.getElementById('setGoogleClientId').value.trim();
  await db.setSetting('googleClientId', clientId);
  try {
    await connectGoogleDrive(clientId);
    const ts = await uploadBackupToDrive();
    document.getElementById('lastBackupText').textContent = ts;
    alert('Connected to Google Drive & backed up successfully!');
  } catch (err) {
    alert(err.message);
  }
};

window.onDriveBackupNow = async () => {
  try {
    const ts = await uploadBackupToDrive();
    document.getElementById('lastBackupText').textContent = ts;
    alert('Uploaded backup to Google Drive!');
  } catch (err) {
    alert(err.message);
  }
};

window.onDownloadBackup = downloadLocalBackup;

window.onRestoreFile = async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    await db.importAllData(JSON.parse(text));
    await reloadAll();
    alert('Backup restored into IndexedDB!');
  } catch (err) {
    alert('Restore failed: ' + err.message);
  }
};

init();
