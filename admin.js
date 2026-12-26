/* لوحة الإدارة — إضافة/تعديل/حذف منتجات + معاينة فورية + استيراد/تصدير.
   الحفظ محلي (localStorage) للمعاينة بس؛ النشر المركزي بيكون بتبديل
   products.json على الموقع أو بالربط مع Google Sheet / Apps Script. */
(function () {
  "use strict";
  var CFG = window.STORE_CONFIG || {};
  var products = [];
  var editingId = null;

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function money(n) { return Number(n || 0).toLocaleString("ar-EG") + " " + (CFG.currency || "ج.م"); }
  var toastTimer;
  function toast(msg) {
    var t = $("toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove("show"); }, 2800);
  }
  function splitList(v) {
    return String(v || "").split(/[,،]/).map(function (s) { return s.trim(); }).filter(Boolean);
  }
  function savePreview() {
    try { localStorage.setItem("clothing_products_preview", JSON.stringify(products)); } catch (e) {}
  }

  function load() {
    var preview = null;
    try { preview = JSON.parse(localStorage.getItem("clothing_products_preview") || "null"); } catch (e) {}
    if (Array.isArray(preview) && preview.length) {
      products = preview; render(); return;
    }
    fetch("products.json").then(function (r) { return r.json(); })
      .then(function (list) { products = Array.isArray(list) ? list : []; render(); })
      .catch(function () {
        products = []; render();
        toast("مش قادر أقرا products.json — استورده من الزرار اللي فوق");
      });
  }

  function formProduct() {
    var oldPrice = $("pOldPrice").value.trim();
    return {
      id: editingId || "p-" + Date.now().toString(36),
      name: $("pName").value.trim(),
      category: $("pCategory").value.trim(),
      price: Number($("pPrice").value || 0),
      oldPrice: oldPrice ? Number(oldPrice) : null,
      image: $("pImage").value.trim() || "assets/placeholder.svg",
      sizes: splitList($("pSizes").value),
      colors: splitList($("pColors").value),
      stock: $("pStock").value === "" ? null : Number($("pStock").value || 0),
      available: $("pAvailable").checked,
      featured: $("pFeatured").checked,
      material: $("pMaterial").value.trim(),
      description: $("pDesc").value.trim()
    };
  }

  function renderPreview() {
    var p = formProduct();
    var pct = p.oldPrice && p.oldPrice > p.price ? Math.round((1 - p.price / p.oldPrice) * 100) : 0;
    var avail = p.available && (p.stock == null || p.stock > 0);
    $("previewCard").innerHTML =
      '<article class="card"><div class="thumb">' +
      '<img src="' + esc(p.image) + '" alt="" onerror="this.src=\'assets/placeholder.svg\'">' +
      (p.featured ? '<span class="featured-badge">مميز</span>' : "") +
      (pct ? '<span class="discount' + (p.featured ? " discount-below" : "") + '">خصم ' + pct + "٪</span>" : "") +
      (avail ? "" : '<span class="soldout">نفد مؤقتًا</span>') +
      '</div><div class="body"><span class="cat">' + esc(p.category || "القسم") + "</span>" +
      "<h3>" + esc(p.name || "اسم المنتج") + "</h3>" +
      '<div class="price-row"><span class="price">' + money(p.price) + "</span>" +
      (pct ? '<span class="old-price">' + money(p.oldPrice) + "</span>" : "") + "</div>" +
      '<button type="button" class="add-btn"' + (avail ? "" : " disabled") + ">اختار المقاس واللون</button>" +
      "</div></article>";
  }

  function render() {
    $("countVal").textContent = products.length;
    $("adminList").innerHTML = products.length ? products.map(function (p) {
      var avail = p.available !== false && (p.stock == null || Number(p.stock) > 0);
      return '<div class="admin-item">' +
        '<img src="' + esc(p.image || "assets/placeholder.svg") + '" alt="" onerror="this.src=\'assets/placeholder.svg\'">' +
        '<div class="info"><h4>' + esc(p.name) + '</h4>' +
        '<div class="meta">' + esc(p.category || "") + " — " + money(p.price) +
        " — " + (p.stock == null ? "مخزون غير محدد" : "مخزون " + Number(p.stock)) +
        (p.featured ? " — <b>⭐ مميز</b>" : "") +
        (p.wholesale ? " — <b>⚠️ سعر جملة</b>" : "") + (avail ? "" : " — <b>غير متاح</b>") + "</div></div>" +
        '<button type="button" class="mini-btn" data-edit="' + esc(p.id) + '">تعديل</button>' +
        '<button type="button" class="mini-btn danger" data-del="' + esc(p.id) + '">حذف</button>' +
        "</div>";
    }).join("") : '<p style="color:var(--muted)">مفيش منتجات لسه. ضيف أول منتج من النموذج.</p>';

    Array.prototype.forEach.call(document.querySelectorAll("[data-edit]"), function (b) {
      b.addEventListener("click", function () { startEdit(b.dataset.edit); });
    });
    Array.prototype.forEach.call(document.querySelectorAll("[data-del]"), function (b) {
      b.addEventListener("click", function () {
        var p = products.filter(function (x) { return String(x.id) === String(b.dataset.del); })[0];
        if (!confirm("متأكد إنك عاوز تمسح «" + (p ? p.name : "") + "»؟")) return;
        products = products.filter(function (x) { return String(x.id) !== String(b.dataset.del); });
        if (editingId === b.dataset.del) resetForm();
        savePreview(); render(); toast("اتمسح المنتج (معاينة محلية)");
      });
    });
    renderPreview();
    renderStats();
  }

  function fillForm(p) {
    $("pName").value = p.name || "";
    $("pCategory").value = p.category || "";
    $("pPrice").value = p.price != null ? p.price : "";
    $("pOldPrice").value = p.oldPrice != null ? p.oldPrice : "";
    $("pImage").value = p.image || "";
    $("pSizes").value = (p.sizes || []).join(", ");
    $("pColors").value = (p.colors || []).join(", ");
    $("pStock").value = p.stock != null ? p.stock : "";
    $("pAvailable").checked = p.available !== false;
    $("pFeatured").checked = !!p.featured;
    $("pDesc").value = p.description || "";
    $("pMaterial").value = p.material || "";
    renderPreview();
  }
  function resetForm() {
    editingId = null;
    $("productForm").reset();
    $("pStock").value = ""; $("pAvailable").checked = true; $("pFeatured").checked = false;
    $("formTitle").textContent = "إضافة منتج";
    $("saveBtn").textContent = "احفظ المنتج (معاينة محلية)";
    $("cancelEditBtn").classList.add("hidden");
    renderPreview();
  }
  function startEdit(id) {
    var p = products.filter(function (x) { return String(x.id) === String(id); })[0];
    if (!p) return;
    editingId = p.id;
    fillForm(p);
    $("formTitle").textContent = "تعديل: " + p.name;
    $("saveBtn").textContent = "احفظ التعديل (معاينة محلية)";
    $("cancelEditBtn").classList.remove("hidden");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }


  /* ---------- صورة المنتج: رفع + قص + تحسين فوري بالكانفس ---------- */
  var originalBitmap = null; // ImageBitmap/HTMLImageElement للأصل
  function drawImage() {
    var canvas = $("imgCanvas");
    if (!originalBitmap) return;
    var square = $("squareCrop").checked;
    var sw = originalBitmap.width, sh = originalBitmap.height;
    var sx = 0, sy = 0;
    if (square) { var side = Math.min(sw, sh); sx = (sw - side) / 2; sy = (sh - side) / 2; sw = sh = side; }
    var maxSide = 1000, scale = Math.min(1, maxSide / Math.max(sw, sh));
    canvas.width = Math.round(sw * scale); canvas.height = Math.round(sh * scale);
    var ctx = canvas.getContext("2d");
    ctx.filter = "brightness(" + $("slBright").value + "%) contrast(" + $("slContrast").value +
      "%) saturate(" + $("slSat").value + "%)";
    ctx.drawImage(originalBitmap, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    ctx.filter = "none";
    var sharp = Number($("slSharp").value || 0);
    if (sharp > 0) applySharpen(ctx, canvas.width, canvas.height, sharp / 100);
  }
  function applySharpen(ctx, w, h, amount) {
    try {
      var src = ctx.getImageData(0, 0, w, h), out = ctx.createImageData(w, h);
      var d = src.data, o = out.data, k = amount;
      var kernel = [0, -k, 0, -k, 1 + 4 * k, -k, 0, -k, 0];
      for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
        var i = (y * w + x) * 4;
        for (var c = 0; c < 3; c++) {
          var sum = 0, ki = 0;
          for (var ky = -1; ky <= 1; ky++) for (var kx = -1; kx <= 1; kx++) {
            var px = Math.min(w - 1, Math.max(0, x + kx)), py = Math.min(h - 1, Math.max(0, y + ky));
            sum += d[(py * w + px) * 4 + c] * kernel[ki++];
          }
          o[i + c] = Math.max(0, Math.min(255, sum));
        }
        o[i + 3] = d[i + 3];
      }
      ctx.putImageData(out, 0, 0);
    } catch (e) { /* صورة من مصدر خارجي ممكن تمنع القراءة — نتجاهل الحدة بس */ }
  }
  function setSliders(b, c, s, sh) {
    $("slBright").value = b; $("slContrast").value = c; $("slSat").value = s; $("slSharp").value = sh;
    drawImage();
  }
  function initImageTools() {
    $("uploadImgBtn").addEventListener("click", function () { $("imgFile").click(); });
    $("imgFile").addEventListener("change", function (e) {
      var file = e.target.files[0]; if (!file) return;
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        originalBitmap = img;
        $("imgCanvas").classList.remove("hidden");
        $("enhanceBox").classList.remove("hidden");
        setSliders(100, 100, 100, 0);
        toast("اترفعت الصورة — حسّنها وبعدين دوس «استخدمها صورة للمنتج»");
      };
      img.onerror = function () { toast("مش قادر أفتح الصورة دي"); };
      img.src = url;
      e.target.value = "";
    });
    ["slBright","slContrast","slSat","slSharp"].forEach(function (id) {
      $(id).addEventListener("input", drawImage);
    });
    $("squareCrop").addEventListener("change", drawImage);
    $("autoEnhanceBtn").addEventListener("click", function () {
      setSliders(108, 112, 118, 35); toast("اتعمل تحسين تلقائي ✨");
    });
    $("resetImgBtn").addEventListener("click", function () { setSliders(100, 100, 100, 0); });
    $("useImgBtn").addEventListener("click", function () {
      if (!originalBitmap) { toast("ارفع صورة الأول"); return; }
      $("pImage").value = $("imgCanvas").toDataURL("image/jpeg", 0.85);
      renderPreview();
      toast("بقت صورة المنتج ✅ احفظ المنتج وصدّر products.json عشان تتنشر");
    });
    $("downloadImgBtn").addEventListener("click", function () {
      if (!originalBitmap) { toast("ارفع صورة الأول"); return; }
      var a = document.createElement("a");
      a.href = $("imgCanvas").toDataURL("image/jpeg", 0.9);
      a.download = "product-photo.jpg";
      document.body.appendChild(a); a.click(); a.remove();
    });
  }

  /* ---------- مولّد شرح تسويقي من حقول المنتج (بدون أي API) ---------- */
  function generateDescription() {
    var name = $("pName").value.trim(), cat = $("pCategory").value.trim(),
        mat = $("pMaterial").value.trim(), price = Number($("pPrice").value || 0),
        sizes = splitList($("pSizes").value), colors = splitList($("pColors").value),
        tone = $("descTone").value;
    if (!name) { toast("اكتب اسم المنتج الأول عشان أكتب الشرح"); $("pName").focus(); return; }
    var facts = [];
    if (mat) facts.push("الخامة " + mat);
    if (sizes.length) facts.push("المقاسات " + sizes.join(" و"));
    if (colors.length) facts.push("الألوان " + colors.join(" و"));
    var text;
    if (tone === "short") {
      text = name + (cat ? " (" + cat + ")" : "") + ". " +
        (facts.length ? facts.join("، ") + ". " : "") +
        (price ? "السعر " + price + " جنيه، والدفع عند الاستلام." : "الدفع عند الاستلام.");
    } else if (tone === "fancy") {
      text = "قطعة تليق بذوقك الرفيع: " + name + ". " +
        (mat ? "مصنوعة من " + mat + " بعناية في كل تفصيلة. " : "") +
        (sizes.length ? "متوفرة بمقاسات " + sizes.join(" و") + ". " : "") +
        (colors.length ? "وبألوان راقية: " + colors.join(" و") + ". " : "") +
        (price ? "بسعر " + price + " جنيه فقط، والدفع عند الاستلام." : "والدفع عند الاستلام.");
    } else {
      text = "يا سلام على الشياكة! 😍 " + name + " وصل وبيخطف العين من أول نظرة. " +
        (mat ? "خامته " + mat + " يعني راحة وشكل في نفس الوقت. " : "") +
        (sizes.length ? "المقاسات من " + sizes[0] + " لحد " + sizes[sizes.length - 1] + "، اختار اللي يناسبك. " : "") +
        (colors.length ? "والألوان: " + colors.join(" و") + ". " : "") +
        (price ? "وكل ده بـ" + price + " جنيه بس، والدفع عند الاستلام — اطلب دلوقتي قبل ما يخلص! 🔥" : "اطلب دلوقتي والدفع عند الاستلام! 🔥");
    }
    $("pDesc").value = text;
    renderPreview();
    toast("اتكتب الشرح 🤖 راجعه وعدّل عليه براحتك قبل الحفظ");
  }

  function init() {
    ["pName","pCategory","pPrice","pOldPrice","pImage","pSizes","pColors","pStock","pDesc","pMaterial"]
      .forEach(function (id) { $(id).addEventListener("input", renderPreview); });
    $("pAvailable").addEventListener("change", renderPreview);
    $("pFeatured").addEventListener("change", renderPreview);

    $("productForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var p = formProduct();
      if (!p.name) { toast("اكتب اسم المنتج"); $("pName").focus(); return; }
      if (!p.category) { toast("اكتب القسم"); $("pCategory").focus(); return; }
      if (!(p.price > 0)) { toast("اكتب سعر صح أكبر من صفر"); $("pPrice").focus(); return; }
      if (p.oldPrice && p.oldPrice <= p.price) {
        toast("السعر قبل الخصم لازم يكون أكبر من السعر الحالي"); $("pOldPrice").focus(); return;
      }
      if (editingId) {
        products = products.map(function (x) {
          if (String(x.id) !== String(editingId)) return x;
          ["code","source_url","wholesale"].forEach(function (k) { if (x[k] != null) p[k] = x[k]; });
          return p;
        });
        toast("اتعدّل المنتج ✅ (معاينة محلية — صدّر أو اربط الشيت عشان يتنشر)");
      } else {
        products.unshift(p);
        toast("اتضاف المنتج ✅ (معاينة محلية — صدّر أو اربط الشيت عشان يتنشر)");
      }
      savePreview(); resetForm(); render();
    });

    $("newProductBtn").addEventListener("click", function () {
      resetForm(); $("pName").focus();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
    $("cancelEditBtn").addEventListener("click", resetForm);

    $("exportBtn").addEventListener("click", function () {
      var blob = new Blob([JSON.stringify(products, null, 2)], { type: "application/json" });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = "products.json";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
      toast("نزل ملف products.json — بدّله بالملف اللي على الموقع عشان التعديل يتنشر");
    });

    $("importBtn").addEventListener("click", function () { $("importFile").click(); });
    $("importFile").addEventListener("change", function (e) {
      var file = e.target.files[0]; if (!file) return;
      file.text().then(function (text) {
        var list = JSON.parse(text);
        if (!Array.isArray(list)) throw new Error("not array");
        products = list; savePreview(); resetForm(); render();
        toast("اتستورد " + list.length + " منتج (معاينة محلية)");
      }).catch(function () { toast("الملف ده مش products.json سليم"); });
      e.target.value = "";
    });

    $("resetBtn").addEventListener("click", function () {
      if (!confirm("هنشيل المعاينة المحلية ونرجع لمنتجات الجروب الأصلية. متأكد؟")) return;
      localStorage.removeItem("clothing_products_preview");
      editingId = null; load(); resetForm();
      toast("رجعنا لمنتجات الجروب");
    });

    renderOrders();
    initImageTools();
    $("genDescBtn").addEventListener("click", generateDescription);
    load();
    renderPreview();
  }
  /* ---------- الطلبات وحالة التتبع (localStorage على نفس الجهاز) ---------- */
  var ORDER_STATUSES = [
    ["received", "تم استلام الطلب"],
    ["confirmed", "تم التأكيد بالتليفون"],
    ["shipped", "تم الشحن"],
    ["delivered", "تم التوصيل"],
    ["cancelled", "ملغي"]
  ];
  function loadOrders() {
    var orders = [];
    try { orders = JSON.parse(localStorage.getItem("clothing_orders") || "[]"); } catch (e) {}
    var legacy = [];
    try { legacy = JSON.parse(localStorage.getItem("clothing_orders_preview") || "[]"); } catch (e) {}
    legacy.forEach(function (o) {
      if (!o.orderNumber) return;
      if (orders.some(function (x) { return x.code === o.orderNumber; })) return;
      orders.push({
        code: o.orderNumber, phone: o.customer && o.customer.phone,
        name: o.customer && o.customer.name, status: o.status || "received",
        total: o.total, createdAt: o.createdAt, legacy: true,
        items: (o.items || []).map(function (i) { return i.name + " × " + i.qty; })
      });
    });
    return orders;
  }
  function saveOrderStatus(code, status) {
    ["clothing_orders", "clothing_orders_preview"].forEach(function (key) {
      var list = [];
      try { list = JSON.parse(localStorage.getItem(key) || "[]"); } catch (e) {}
      var changed = false;
      list.forEach(function (o) {
        if ((o.code || o.orderNumber) === code) { o.status = status; changed = true; }
      });
      if (changed) { try { localStorage.setItem(key, JSON.stringify(list)); } catch (e) {} }
    });
  }

  /* إحصائيات محلية على الجهاز ده بس (مشاهدات / نقرات واتساب) */
  function renderStats() {
    var box = $("adminStats");
    if (!box) return;
    var stats = { views: {}, whatsapp: {} };
    try { stats = JSON.parse(localStorage.getItem("clothing_stats") || "{}") || stats; } catch (e) {}
    var nameOf = function (id) {
      var p = products.filter(function (x) { return String(x.id) === String(id); })[0];
      return p ? p.name : ("منتج " + id);
    };
    var listHTML = function (obj, emptyText) {
      var rows = Object.keys(obj || {}).map(function (id) {
        return { id: id, n: Number(obj[id]) || 0 };
      }).filter(function (r) { return r.n > 0; })
        .sort(function (a, b) { return b.n - a.n; }).slice(0, 10);
      if (!rows.length) return '<p style="color:var(--muted)">' + emptyText + "</p>";
      return "<ol>" + rows.map(function (r) {
        return "<li>" + esc(nameOf(r.id)) + " — <b>" + r.n + "</b></li>";
      }).join("") + "</ol>";
    };
    box.innerHTML = '<div class="stats-cols">' +
      "<div><h3>الأكتر مشاهدة على الجهاز ده</h3>" +
      listHTML(stats.views, "لسه مفيش مشاهدات مسجلة على الجهاز ده.") + "</div>" +
      "<div><h3>الأكتر نقرًا على واتساب على الجهاز ده</h3>" +
      listHTML(stats.whatsapp, "لسه مفيش نقرات واتساب مسجلة على الجهاز ده.") + "</div></div>";
    var reset = $("resetStatsBtn");
    if (reset && !reset.dataset.bound) {
      reset.dataset.bound = "1";
      reset.addEventListener("click", function () {
        try {
          localStorage.removeItem("clothing_stats");
          localStorage.removeItem("clothing_views");
        } catch (e) {}
        renderStats();
        toast("اتصفّرت إحصائيات الجهاز ده");
      });
    }
  }

  function renderOrders() {
    var box = $("adminOrders"); if (!box) return;
    var orders = loadOrders();
    $("ordersCount").textContent = orders.length;
    if (!orders.length) {
      box.innerHTML = '<p style="color:var(--muted)">لسه مفيش طلبات محفوظة على الجهاز ده. ' +
        "أي طلب يتعمل من الموقع على نفس المتصفح هيظهر هنا وتقدر تغيّر حالته.</p>";
      return;
    }
    box.innerHTML = orders.map(function (o) {
      var when = o.createdAt ? new Date(o.createdAt).toLocaleString("ar-EG") : "";
      var opts = ORDER_STATUSES.map(function (st) {
        return '<option value="' + st[0] + '"' +
          ((o.status || "received") === st[0] ? " selected" : "") + ">" + st[1] + "</option>";
      }).join("");
      return '<div class="order-row"><div class="order-main">' +
        '<span class="order-code" dir="ltr">' + esc(o.code) + "</span> — " + esc(o.name || "") +
        ' <span dir="ltr">' + esc(o.phone || "") + "</span>" +
        '<div class="order-meta">' + esc((o.items || []).join("، ")) + "</div>" +
        '<div class="order-meta">الإجمالي عند الاستلام: <b>' + money(o.total) + "</b>" +
        (when ? " — " + esc(when) : "") + "</div></div>" +
        '<label style="margin:0">الحالة <select data-order-status="' + esc(o.code) + '">' +
        opts + "</select></label></div>";
    }).join("");
    Array.prototype.forEach.call(box.querySelectorAll("[data-order-status]"), function (sel) {
      sel.addEventListener("change", function () {
        saveOrderStatus(sel.dataset.orderStatus, sel.value);
        toast("اتغيّرت حالة الطلب " + sel.dataset.orderStatus);
      });
    });
  }

  document.addEventListener("DOMContentLoaded", init);
})();
