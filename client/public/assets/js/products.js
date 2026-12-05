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

  // ── دائرة تقدّم ديناميكية (0–100%) لعملية الحفظ ────────────────
  // التقدّم الحقيقي متاح فقط لرفع الصورة (bytesTransferred/totalBytes)؛
  // عمليات Firestore لا تُصدر تقدّماً، لذلك نمزج بين خطوات معروفة وتقدّم
  // زمني بطيء يتوقف عند 90% حتى تتأكد النتيجة، فلا يبدو الطلب معلّقاً.
  const progress = (function () {
    const CIRC = 2 * Math.PI * 52;
    const CREEP_LIMIT = 90;
    let host, ring, pctEl, titleEl, detailEl, closeBtn;
    let value = 0, target = 0, timer = null, settled = false, startedAt = 0;

    function build() {
      if (host) return;
      host = document.createElement('div');
      host.id = 'product-progress';
      host.setAttribute('dir', 'rtl');
      host.style.cssText = 'position:fixed;inset:0;z-index:300;display:none;align-items:center;justify-content:center;background:rgba(2,6,23,.72);backdrop-filter:blur(4px);';
      host.innerHTML = `
        <div style="background:#0f172a;border:1px solid #1e293b;border-radius:18px;padding:26px 28px;width:320px;max-width:90vw;text-align:center;box-shadow:0 24px 60px rgba(0,0,0,.5)">
          <div style="position:relative;width:132px;height:132px;margin:0 auto 14px">
            <svg viewBox="0 0 120 120" style="width:132px;height:132px;transform:rotate(-90deg)">
              <circle cx="60" cy="60" r="52" fill="none" stroke="#1e293b" stroke-width="10"></circle>
              <circle data-ring cx="60" cy="60" r="52" fill="none" stroke="#10b981" stroke-width="10" stroke-linecap="round"
                stroke-dasharray="${CIRC}" stroke-dashoffset="${CIRC}"
                style="transition:stroke-dashoffset .3s linear,stroke .25s"></circle>
            </svg>
            <div data-pct style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font:800 26px Tajawal,sans-serif;color:#fff">0%</div>
          </div>
          <div data-title style="font:700 14px Tajawal,sans-serif;color:#e2e8f0;margin-bottom:6px"></div>
          <div data-detail style="font:500 11px Tajawal,sans-serif;color:#94a3b8;line-height:1.8;min-height:34px"></div>
          <button data-close style="display:none;margin-top:14px;width:100%;background:#1e293b;color:#e2e8f0;border:0;border-radius:8px;padding:10px;font:700 12px Tajawal,sans-serif;cursor:pointer">إغلاق</button>
        </div>`;
      document.body.appendChild(host);
      ring = host.querySelector('[data-ring]');
      pctEl = host.querySelector('[data-pct]');
      titleEl = host.querySelector('[data-title]');
      detailEl = host.querySelector('[data-detail]');
      closeBtn = host.querySelector('[data-close]');
      closeBtn.addEventListener('click', () => { if (settled) hide(); });
    }

    function paint() {
      const shown = Math.round(value);
      pctEl.textContent = shown + '%';
      ring.style.strokeDashoffset = String(CIRC * (1 - value / 100));
    }

    function tick() {
      if (value < target) {
        value = Math.min(target, value + Math.max(0.6, (target - value) * 0.2));
      } else if (!settled && target < CREEP_LIMIT) {
        target = Math.min(CREEP_LIMIT, target + 0.5);
        value = Math.min(target, value + 0.25);
      }
      if (!settled && startedAt) {
        const secs = Math.round((Date.now() - startedAt) / 1000);
        if (secs >= 3) {
          const base = detailEl.dataset.base || '';
          detailEl.textContent = `${base} — ${secs} ثانية`;
        }
      }
      paint();
    }

    function hide() {
      if (timer) { clearInterval(timer); timer = null; }
      if (host) host.style.display = 'none';
    }

    return {
      start(title, detail) {
        build();
        value = 0; target = 0; settled = false; startedAt = Date.now();
        host.style.display = 'flex';
        ring.style.stroke = '#10b981';
        pctEl.style.color = '#fff';
        titleEl.textContent = title;
        detailEl.dataset.base = detail || '';
        detailEl.textContent = detail || '';
        closeBtn.style.display = 'none';
        paint();
        if (timer) clearInterval(timer);
        timer = setInterval(tick, 120);
      },
      set(pct, detail) {
        if (!host) return;
        target = Math.max(target, Math.min(100, pct));
        if (detail !== undefined) {
          detailEl.dataset.base = detail;
          detailEl.textContent = detail;
        }
      },
      succeed(title, detail) {
        settled = true; target = 100;
        titleEl.textContent = title;
        detailEl.dataset.base = detail || '';
        detailEl.textContent = detail || '';
        ring.style.stroke = '#10b981';
        const wait = setInterval(() => {
          if (value >= 99.5) { clearInterval(wait); setTimeout(hide, 900); }
        }, 80);
      },
      fail(title, detail) {
        settled = true;
        titleEl.textContent = title;
        detailEl.dataset.base = detail || '';
        detailEl.textContent = detail || '';
        ring.style.stroke = '#ef4444';
        pctEl.style.color = '#fca5a5';
        closeBtn.style.display = 'block';
      },
      hide,
    };
  })();

  async function persistProducts(products, opts) {
    const options = opts || {};
    const stages = options.stages || { read: 70, write: 85 };
    if (typeof window.storeSaveProducts !== 'function') {
      showError('تعذر الوصول إلى طبقة البيانات. أعد تحميل الصفحة.');
      return false;
    }
    const result = await window.storeSaveProducts(products, stage => {
      if (stage === 'read') progress.set(stages.read, 'قراءة المنتجات الحالية من قاعدة البيانات…');
      if (stage === 'write') progress.set(stages.write, 'كتابة التغييرات في Firestore…');
    });
    const ok = result === true || !!(result && result.ok);
    if (ok) {
      productsCache = products.slice();
    } else {
      showError((result && result.error) || 'تعذر حفظ المنتجات في Firestore. تحقق من الاتصال وحاول مجدداً.');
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
    progress.start('جاري حذف المنتج…', 'بدء العملية…');
    const ok = await persistProducts(products, { stages: { read: 65, write: 82 } });
    if (ok) {
      progress.succeed('تم الحذف بنجاح', `تم حذف «${product.name}» من قاعدة البيانات.`);
      showSuccess('تم حذف المنتج بنجاح');
    } else {
      progress.fail('فشل حذف المنتج', $('pform-error')?.textContent || 'تعذر إتمام العملية.');
    }
    displayProducts();
  }

  async function moveProduct(index, direction) {
    const products = getProducts();
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= products.length) return;
    [products[index], products[targetIndex]] = [products[targetIndex], products[index]];
    progress.start('جاري حفظ الترتيب…', 'بدء العملية…');
    const ok = await persistProducts(products, { stages: { read: 65, write: 82 } });
    if (ok) {
      progress.succeed('تم حفظ الترتيب', 'تم تحديث ترتيب المنتجات في قاعدة البيانات.');
      showSuccess('تم حفظ ترتيب المنتجات');
    } else {
      progress.fail('فشل حفظ الترتيب', $('pform-error')?.textContent || 'تعذر إتمام العملية.');
    }
    displayProducts();
  }

  // رفع الصورة مع تقدّم حقيقي (بايتات مرفوعة / الحجم الكلي) وسقف زمني،
  // لأن Firebase Storage لا يُفشل الطلب تلقائياً عند بطء الشبكة.
  const UPLOAD_TIMEOUT_MS = 90000;

  function uploadProductImage(file, onProgress) {
    if (!window.storage) {
      return Promise.reject(new Error('Firebase Storage غير مهيأ. تعذر رفع الصورة.'));
    }
    const safeName = file.name.replace(/[^\w.\-]+/g, '_');
    const ref = window.storage.ref().child(`products/${Date.now()}_${safeName}`);
    const task = ref.put(file);

    return new Promise((resolve, reject) => {
      let timer = setTimeout(() => {
        try { task.cancel(); } catch (e) { /* ignore */ }
        reject(new Error('انتهت مهلة رفع الصورة (90 ثانية). تحقق من سرعة الإنترنت.'));
      }, UPLOAD_TIMEOUT_MS);

      task.on('state_changed',
        snap => {
          const pct = snap.totalBytes ? snap.bytesTransferred / snap.totalBytes : 0;
          if (onProgress) onProgress(pct, snap.bytesTransferred, snap.totalBytes);
        },
        err => {
          clearTimeout(timer);
          reject(new Error(
            (err && err.code === 'storage/unauthorized')
              ? 'لا تملك صلاحية الرفع إلى Firebase Storage. تحقق من قواعد التخزين.'
              : (err && err.message) || 'تعذر رفع الصورة إلى Firebase Storage.',
          ));
        },
        async () => {
          try {
            const url = await task.snapshot.ref.getDownloadURL();
            clearTimeout(timer);
            resolve(url);
          } catch (err) {
            clearTimeout(timer);
            reject(new Error('تم الرفع لكن تعذر الحصول على رابط الصورة.'));
          }
        },
      );
    });
  }

  function humanSize(bytes) {
    if (!bytes) return '0';
    if (bytes < 1024) return bytes + ' بايت';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(0) + ' كيلوبايت';
    return (bytes / (1024 * 1024)).toFixed(1) + ' ميجابايت';
  }

  async function saveProduct(event) {
    event.preventDefault();
    const submitBtn = $('product-submit');
    if (submitBtn && submitBtn.disabled) return;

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

    const setBusy = busy => {
      if (!submitBtn) return;
      submitBtn.disabled = busy;
      submitBtn.classList.toggle('opacity-60', busy);
      submitBtn.classList.toggle('cursor-progress', busy);
    };

    progress.start(
      wasEditing ? 'جاري تحديث المنتج…' : 'جاري إضافة المنتج…',
      'بدء العملية…',
    );
    setBusy(true);

    try {
      let img = current ? normalizeImg(current.img) : '';

      if (file) {
        if (file.size > MAX_IMAGE_BYTES) {
          progress.fail('لم يتم الحفظ', 'حجم الصورة أكبر من 2 ميجابايت. اختر صورة أصغر.');
          showError('حجم الصورة أكبر من 2 ميجابايت. اختر صورة أصغر.');
          return;
        }
        progress.set(3, `رفع الصورة (${humanSize(file.size)})…`);
        img = await uploadProductImage(file, (ratio, done, total) => {
          progress.set(
            3 + ratio * 62,
            `رفع الصورة ${Math.round(ratio * 100)}% — ${humanSize(done)} من ${humanSize(total)}`,
          );
        });
        progress.set(68, 'تم رفع الصورة. تجهيز البيانات…');
      } else {
        progress.set(15, 'لا توجد صورة جديدة — سيتم استخدام الصورة الحالية.');
      }

      if (!img) {
        progress.fail('لم يتم الحفظ', 'يرجى إضافة صورة للمنتج.');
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

      const ok = await persistProducts(products, {
        stages: file ? { read: 76, write: 88 } : { read: 45, write: 72 },
      });

      if (ok) {
        progress.succeed(
          wasEditing ? 'تم تحديث المنتج بنجاح' : 'تمت إضافة المنتج بنجاح',
          `تم حفظ «${name}» في قاعدة البيانات.`,
        );
        showSuccess(wasEditing ? 'تم تحديث المنتج بنجاح' : 'تم إضافة المنتج بنجاح');
        resetForm();
        displayProducts();
      } else {
        const inline = ($('pform-error') && $('pform-error').textContent) || '';
        progress.fail(
          wasEditing ? 'فشل تحديث المنتج' : 'فشل إضافة المنتج',
          inline.replace(/^✗\s*/, '') || 'تعذر حفظ المنتج في قاعدة البيانات.',
        );
        displayProducts();
      }
    } catch (err) {
      const msg = (err && err.message) || 'خطأ غير متوقع أثناء الحفظ.';
      progress.fail(wasEditing ? 'فشل تحديث المنتج' : 'فشل إضافة المنتج', msg);
      showError(msg);
    } finally {
      setBusy(false);
    }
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
