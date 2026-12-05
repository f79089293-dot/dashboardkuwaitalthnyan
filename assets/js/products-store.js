/**
 * products-store.js — طبقة مزامنة المنتجات مع Cloud Firestore
 * -----------------------------------------------------------
 * Firestore هو المصدر الوحيد للمنتجات. لا يوجد احتياطي محلي
 * حتى لا تُستبدل بيانات حقيقية بقائمة قديمة أو افتراضية.
 * تعتمد على firebase-config.js (يجب تحميله قبلها).
 */
(function () {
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

  /** قراءة المنتجات: يرجع null عند فشل الاتصال، و[] عند فراغ المجموعة */
  window.storeGetProducts = async function () {
    if (!firestoreAvailable()) return null;
    try {
      const snapshot = await window.db.collection('products').orderBy('order', 'asc').get();
      return mapDocs(snapshot);
    } catch (e) {
      console.error('Firestore products read failed:', e);
      return null;
    }
  };

  /** حفظ القائمة كاملة (إضافة/تعديل/حذف/إعادة ترتيب) */
  window.storeSaveProducts = async function (products) {
    if (!Array.isArray(products) || products.length === 0) {
      console.error('Refusing to save an empty product list.');
      return false;
    }
    if (!firestoreAvailable()) return false;

    try {
      const col = window.db.collection('products');
      const existing = await col.get();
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

      await batch.commit();
      return true;
    } catch (e) {
      console.error('Firestore products save failed:', e);
      return false;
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
