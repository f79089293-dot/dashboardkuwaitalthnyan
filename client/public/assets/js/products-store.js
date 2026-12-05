/**
 * products-store.js — طبقة مزامنة المنتجات مع Cloud Firestore
 * -----------------------------------------------------------
 * Firestore هو المصدر الوحيد للمنتجات. لا يوجد احتياطي محلي
 * حتى لا تُستبدل بيانات حقيقية بقائمة قديمة أو افتراضية.
 * تعتمد على firebase-config.js (يجب تحميلها قبلها).
 */
(function () {
  const READ_TIMEOUT_MS = 25000;
  const WRITE_TIMEOUT_MS = 30000;

  function firestoreAvailable() {
    return !!(window.db && typeof window.db.collection === 'function');
  }

  function normalizeImg(img) {
    if (!img) return '';
    if (/^(https?:|data:|\/)/.test(img)) return img;
    return '/' + img.replace(/^\.?\//, '');
  }

  function mapDocs(snapshot) {
    return snapshot.docs.map(doc => ({ _id: doc.id, ...doc.data() }));
  }

  // Firestore SDK يعيد المحاولة بصمت عند نفاد الحصة أو انقطاع الشبكة فيبدو
  // الطلب معلّقاً بلا نهاية؛ نفرض سقفاً زمنياً ورسالة واضحة بدلاً من ذلك.
  function withTimeout(promise, ms, message) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(message)), ms);
      promise.then(
        value => { clearTimeout(timer); resolve(value); },
        error => { clearTimeout(timer); reject(error); },
      );
    });
  }

  function describeError(error) {
    const code = (error && (error.code || '')) + '';
    if (code.includes('resource-exhausted')) {
      return 'تم استهلاك حصة Firestore اليومية. أعد المحاولة بعد تجدد الحصة.';
    }
    if (code.includes('permission-denied')) {
      return 'لا تملك صلاحية الكتابة في Firestore. سجّل الدخول بحساب المدير.';
    }
    if (code.includes('unauthenticated')) {
      return 'انتهت جلسة الدخول. أعد تسجيل الدخول ثم حاول مجدداً.';
    }
    if (code.includes('unavailable') || code.includes('network')) {
      return 'تعذر الوصول إلى Firestore. تحقق من اتصال الإنترنت.';
    }
    if (code.includes('deadline-exceeded')) {
      return 'انتهت مهلة الاتصال بـ Firestore. أعد المحاولة.';
    }
    return (error && error.message) || 'خطأ غير معروف في Firestore.';
  }

  /** قراءة المنتجات: يرجع null عند فشل الاتصال، و[] عند فراغ المجموعة */
  window.storeGetProducts = async function () {
    if (!firestoreAvailable()) return null;
    try {
      const snapshot = await withTimeout(
        window.db.collection('products').orderBy('order', 'asc').get(),
        READ_TIMEOUT_MS,
        'انتهت مهلة قراءة المنتجات من Firestore.',
      );
      return mapDocs(snapshot);
    } catch (e) {
      console.error('Firestore products read failed:', e);
      return null;
    }
  };

  /**
   * حفظ القائمة كاملة (إضافة/تعديل/حذف/إعادة ترتيب).
   * onStage('read'|'write') تُستدعى لإظهار تقدّم العملية للمستخدم.
   * يرجع { ok: true } أو { ok: false, error: 'سبب الفشل' }.
   */
  window.storeSaveProducts = async function (products, onStage) {
    const stage = typeof onStage === 'function' ? onStage : function () {};

    if (!Array.isArray(products) || products.length === 0) {
      return { ok: false, error: 'لا يمكن حفظ قائمة منتجات فارغة.' };
    }
    if (!firestoreAvailable()) {
      return { ok: false, error: 'Firestore غير مهيأ. أعد تحميل الصفحة.' };
    }

    try {
      const col = window.db.collection('products');

      stage('read');
      const existing = await withTimeout(
        col.get(),
        READ_TIMEOUT_MS,
        'انتهت مهلة قراءة المنتجات الحالية من Firestore (25 ثانية).',
      );

      stage('write');
      const batch = window.db.batch();
      const keepIds = new Set(products.filter(p => p._id).map(p => p._id));

      existing.docs.forEach(doc => {
        if (!keepIds.has(doc.id)) batch.delete(doc.ref);
      });

      products.forEach((p, i) => {
        const data = {
          name: p.name,
          desc: p.desc,
          price: p.price,
          img: normalizeImg(p.img),
          order: i,
          updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        };
        if (p._id) {
          batch.set(col.doc(p._id), data, { merge: true });
        } else {
          batch.set(col.doc(), { ...data, createdAt: firebase.firestore.FieldValue.serverTimestamp() });
        }
      });

      await withTimeout(
        batch.commit(),
        WRITE_TIMEOUT_MS,
        'انتهت مهلة الحفظ في Firestore (30 ثانية). لم يتم تأكيد الحفظ.',
      );
      return { ok: true };
    } catch (e) {
      console.error('Firestore products save failed:', e);
      return { ok: false, error: describeError(e) };
    }
  };

  /** الاستماع اللحظي لتغييرات المنتجات */
  window.storeWatchProducts = function (onChange) {
    if (!firestoreAvailable()) return function () {};
    try {
      return window.db.collection('products').orderBy('order', 'asc')
        .onSnapshot(
          snapshot => onChange(mapDocs(snapshot)),
          err => console.warn('products watch error:', err),
        );
    } catch (e) {
      return function () {};
    }
  };
})();
