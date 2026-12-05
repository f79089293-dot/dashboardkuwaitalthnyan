// products.js — إدارة المنتجات داخل لوحة التحكم
(function () {
  const FALLBACK_IMG = '/assets/images/nfc2.png';
  const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

  let productsCache = [];
  let editingProductIndex = null;

  function $(id) { return document.getElementById(id); }

  function normalizeImg(img) {
    if (!img) return '';
    if (/^(https?:|data:|\/)/.test(img)) return img;
    return '/' + img.replace(/^\.?\//, '');
  }

  function absImg(img) {
    return normalizeImg(img) || FALLBACK_IMG;
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getProducts() {
    return productsCache.slice();
  }

  async function persistProducts(products) {
    if (typeof window.storeSaveProducts !== 'function') {
      showError('تعذر الوصول إلى طبقة البيانات. أعد تحميل الصفحة.');
      return false;
    }
    const ok = await window.storeSaveProducts(products);
    if (ok) {
      productsCache = products.slice();
    } else {
      showError('تعذر حفظ المنتجات في Firestore. تحقق من الاتصال وحاول مجدداً.');
    }
    return ok;
  }

  function showSuccess(msg) {
    const el = $('pform-success');
    if (!el) return;
    el.textContent = '✓ ' + msg;
    el.classList.remove('hidden');
    setTimeout(() => el.classList.add('hidden'), 3000);
  }

  function showError(msg) {
    const el = $('pform-error');
    if (!el) return;
    el.textContent = '✗ ' + msg;
    el.classList.remove('hidden');
    setTimeout(() => el.classList.add('hidden'), 5000);
  }

  function resetForm() {
    $('product-form').reset();
    $('product-image-preview').classList.add('hidden');
    $('pform-title').textContent = 'إضافة منتج جديد';
    $('product-submit').textContent = 'حفظ المنتج';
    $('product-submit').classList.remove('bg-amber-600', 'hover:bg-amber-700');
    $('product-submit').classList.add('bg-emerald-600', 'hover:bg-emerald-700');
    $('product-cancel').classList.add('hidden');
    editingProductIndex = null;
  }

  function displayProducts() {
    const grid = $('products-grid');
    if (!grid) return;
    const products = getProducts();
    $('product-count').textContent = products.length;

    if (products.length === 0) {
      grid.innerHTML = '<tr><td colspan="5" class="text-center py-10 text-slate-500">لا توجد منتجات</td></tr>';
      return;
    }

    grid.innerHTML = products.map((product, index) => `
      <tr class="border-b border-slate-800/50 hover:bg-slate-800/30 transition-colors">
        <td class="px-4 py-3">
          <div class="w-12 h-12 bg-slate-800 rounded-lg overflow-hidden flex-shrink-0">
            <img src="${escapeHtml(absImg(product.img))}" alt="${escapeHtml(product.name)}" class="w-full h-full object-cover" onerror="this.onerror=null;this.src='${FALLBACK_IMG}'">
          </div>
        </td>
        <td class="px-4 py-3">
          <span class="font-bold text-white text-sm">${escapeHtml(product.name)}</span>
        </td>
        <td class="px-4 py-3">
          <span class="text-slate-400 text-sm line-clamp-1">${escapeHtml(product.desc)}</span>
        </td>
        <td class="px-4 py-3">
          <span class="font-extrabold text-emerald-400 text-sm whitespace-nowrap">${escapeHtml(product.price)} د.ك</span>
        </td>
        <td class="px-4 py-3">
          <div class="flex items-center gap-2 justify-center">
            <button class="px-2 py-1.5 rounded-md text-xs font-bold bg-slate-700/70 text-slate-200 border border-slate-600 hover:bg-slate-600 transition-colors disabled:opacity-30 disabled:cursor-not-allowed" onclick="window.adminProducts.move(${index}, -1)" ${index === 0 ? 'disabled' : ''} title="تحريك للأعلى">↑</button>
            <button class="px-2 py-1.5 rounded-md text-xs font-bold bg-slate-700/70 text-slate-200 border border-slate-600 hover:bg-slate-600 transition-colors disabled:opacity-30 disabled:cursor-not-allowed" onclick="window.adminProducts.move(${index}, 1)" ${index === products.length - 1 ? 'disabled' : ''} title="تحريك للأسفل">↓</button>
            <button class="px-3 py-1.5 rounded-md text-xs font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-600 hover:text-white transition-colors" onclick="window.adminProducts.edit(${index})">✏️ تعديل</button>
            <button class="px-3 py-1.5 rounded-md text-xs font-bold bg-red-500/10 text-red-400 border border-red-500/30 hover:bg-red-600 hover:text-white transition-colors" onclick="window.adminProducts.remove(${index})">🗑️ حذف</button>
          </div>
        </td>
      </tr>
    `).join('');
  }

  function editProduct(index) {
    const product = getProducts()[index];
    if (!product) return;
    editingProductIndex = index;
    $('product-name').value = product.name || '';
    $('product-desc').value = product.desc || '';
    $('product-price').value = product.price || '';
    $('product-preview-img').src = absImg(product.img);
    $('product-image-preview').classList.remove('hidden');
    $('pform-title').textContent = 'تعديل المنتج';
    $('product-submit').textContent = 'تحديث المنتج';
    $('product-submit').classList.remove('bg-emerald-600', 'hover:bg-emerald-700');
    $('product-submit').classList.add('bg-amber-600', 'hover:bg-amber-700');
    $('product-cancel').classList.remove('hidden');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function deleteProduct(index) {
    const products = getProducts();
    const product = products[index];
    if (!product) return;
    if (!confirm(`هل تريد حذف "${product.name}"؟`)) return;
    if (products.length === 1) {
      showError('لا يمكن حذف آخر منتج. أضف منتجاً بديلاً أولاً.');
      return;
    }
    products.splice(index, 1);
    if (await persistProducts(products)) {
      showSuccess('تم حذف المنتج بنجاح');
    }
    displayProducts();
  }

  async function moveProduct(index, direction) {
    const products = getProducts();
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= products.length) return;
    [products[index], products[targetIndex]] = [products[targetIndex], products[index]];
    if (await persistProducts(products)) {
      showSuccess('تم حفظ ترتيب المنتجات');
    }
    displayProducts();
  }

  async function uploadProductImage(file) {
    if (!window.storage) {
      throw new Error('Firebase Storage غير مهيأ. تعذر رفع الصورة.');
    }
    const safeName = file.name.replace(/[^\w.\-]+/g, '_');
    const ref = window.storage.ref().child(`products/${Date.now()}_${safeName}`);
    const snapshot = await ref.put(file);
    return snapshot.ref.getDownloadURL();
  }

  async function saveProduct(event) {
    event.preventDefault();
    const name = $('product-name').value.trim();
    const desc = $('product-desc').value.trim();
    const price = parseFloat($('product-price').value);

    if (!name || !desc || !Number.isFinite(price)) {
      showError('يرجى ملء جميع الحقول');
      return;
    }

    const wasEditing = editingProductIndex !== null;
    const products = getProducts();
    const current = wasEditing ? products[editingProductIndex] : null;
    const file = $('product-image').files[0];

    let img = current ? normalizeImg(current.img) : '';
    if (file) {
      if (file.size > MAX_IMAGE_BYTES) {
        showError('حجم الصورة أكبر من 2 ميجابايت. اختر صورة أصغر.');
        return;
      }
      try {
        img = await uploadProductImage(file);
      } catch (err) {
        showError(err.message || 'تعذر رفع الصورة إلى Firebase Storage.');
        return;
      }
    }
    if (!img) {
      showError('يرجى إضافة صورة للمنتج');
      return;
    }

    const newProduct = { name, desc, price: price.toFixed(3), img };
    if (current && current._id) newProduct._id = current._id;

    if (wasEditing) {
      products[editingProductIndex] = newProduct;
    } else {
      products.unshift(newProduct);
    }

    if (!(await persistProducts(products))) {
      displayProducts();
      return;
    }

    showSuccess(wasEditing ? 'تم تحديث المنتج بنجاح' : 'تم إضافة المنتج بنجاح');
    resetForm();
    displayProducts();
  }

  // ── التهيئة ──────────────────────────────────────────────
  function init() {
    const fileInput = $('product-image');
    if (!fileInput) return;

    fileInput.addEventListener('change', function (e) {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = function (ev) {
        $('product-preview-img').src = ev.target.result;
        $('product-image-preview').classList.remove('hidden');
      };
      reader.readAsDataURL(file);
    });

    $('product-form').addEventListener('submit', saveProduct);
    $('product-cancel').addEventListener('click', resetForm);

    (async function load() {
      if (typeof window.storeGetProducts !== 'function') {
        showError('تعذر الوصول إلى طبقة البيانات. أعد تحميل الصفحة.');
        displayProducts();
        return;
      }
      const items = await window.storeGetProducts();
      if (items === null) {
        showError('تعذر تحميل المنتجات من Firestore. تحقق من الاتصال ثم أعد تحميل الصفحة.');
      } else {
        productsCache = items;
      }
      displayProducts();

      if (typeof window.storeWatchProducts === 'function') {
        window.storeWatchProducts(function (items) {
          productsCache = items || [];
          displayProducts();
        });
      }
    })();
  }

  // واجهة عامة لأزرار التعديل/الحذف
  window.adminProducts = { edit: editProduct, remove: deleteProduct, move: moveProduct };

  // التهيئة عند جاهزية DOM
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
