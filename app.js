/* واجهة المتجر — قراءة المنتجات، السلة، وإتمام الطلب.
   المنتجات بتتقرا من products.json، ولو فيه معاينة محلية من لوحة الإدارة
   (localStorage) بتتعرض هي مع تنبيه واضح. الطلب بيتبعت لـ Apps Script
   لو رابطه مضبوط في config.js، غير كده بيتحفظ محليًا للتجربة بس. */
(function () {
  "use strict";
  var CFG = window.STORE_CONFIG || {};
  var GOVERNORATES = ["القاهرة","الجيزة","الإسكندرية","القليوبية","الشرقية","الدقهلية","الغربية","المنوفية","البحيرة","كفر الشيخ","دمياط","بورسعيد","الإسماعيلية","السويس","الفيوم","بني سويف","المنيا","أسيوط","سوهاج","قنا","الأقصر","أسوان","البحر الأحمر","الوادي الجديد","مطروح","شمال سيناء","جنوب سيناء"];

  var state = {
    products: [], category: "الكل", search: "", sort: "default",
    cart: loadJSON("clothing_cart", []),
    current: null, selSize: "", selColor: "", qty: 1, galleryImages: [], galleryIndex: 0
  };

  function $(id) { return document.getElementById(id); }
  function loadJSON(key, fallback) {
    try { var v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; }
    catch (e) { return fallback; }
  }
  function saveJSON(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {} }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function money(n) { return Number(n) > 0 ? Number(n).toLocaleString("ar-EG") + " " + (CFG.currency || "ج.م") : "السعر عند التأكيد بالتليفون"; }
  function isAvailable(p) { return p.available !== false && Number(p.stock == null ? 1 : p.stock) > 0; }
  function discountPct(p) {
    return p.oldPrice && Number(p.oldPrice) > Number(p.price)
      ? Math.round((1 - Number(p.price) / Number(p.oldPrice)) * 100) : 0;
  }
  var toastTimer;
  function toast(msg) {
    var t = $("toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove("show"); }, 2600);
  }

  /* ---------- تحميل المنتجات ---------- */
  function initStoreName() {
    var name = CFG.storeName || "متجر الملابس";
    document.title = name;
    $("heroTitle").textContent = name;
    if (CFG.storeTagline) $("heroTagline").textContent = CFG.storeTagline;
  }

  function loadProducts() {
    var preview = loadJSON("clothing_products_preview", null);
    if (Array.isArray(preview) && preview.length) {
      state.products = preview;
      $("previewBanner").classList.remove("hidden");
      renderAll();
      return;
    }
    // لو رابط Apps Script مضبوط، المنتجات ممكن تتقرا من Google Sheet مباشرة.
    // غير كده بنقرا products.json. لو الاتنين فشلوا بنعرض رسالة واضحة.
    var sheetUrl = CFG.appsScriptUrl ? CFG.appsScriptUrl + "?action=products" : null;
    var tryJson = function () {
      return fetch("products.json?v=13", { cache: "no-store" }).then(function (r) {
        if (!r.ok) throw new Error("products.json");
        return r.json();
      });
    };
    var first = sheetUrl
      ? fetch(sheetUrl).then(function (r) { return r.json(); })
          .then(function (d) { return Array.isArray(d) ? d : d.products; })
          .catch(tryJson)
      : tryJson();
    first.then(function (list) {
      state.products = Array.isArray(list) ? list : [];
      // الصور الحقيقية محفوظة في ملفين منفصلين عشان حجم products.json
      var needImages = state.products.some(function (p) { return String(p.image || "").indexOf("img:") === 0; });
      if (!needImages) { renderAll(); return; }
      Promise.all(["images1.json?v=13", "images2.json?v=13"].map(function (u) {
        return fetch(u, { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; });
      })).then(function (parts) {
        var map = Object.assign({}, parts[0], parts[1]);
        var resolve = function (v) { return String(v || "").indexOf("img:") === 0 ? (map[v.slice(4)] || "assets/placeholder-rokia.svg") : v; };
        state.products.forEach(function (p) {
          p.image = resolve(p.image);
          if (Array.isArray(p.images)) p.images = p.images.map(resolve);
        });
        renderAll();
      });
    }).catch(function () {
      $("productGrid").innerHTML =
        '<div class="empty">مش قادرين نحمّل المنتجات دلوقتي.<br>' +
        'لو فاتح الملف من الجهاز مباشرة، شغّل سيرفر محلي صغير زي ما هو مشروح في README.</div>';
    });
  }

  /* ---------- عرض المنتجات ---------- */
  function renderChips() {
    var cats = ["الكل"];
    state.products.forEach(function (p) {
      if (p.category && cats.indexOf(p.category) === -1) cats.push(p.category);
    });
    $("categoryChips").innerHTML = cats.map(function (c) {
      return '<button type="button" class="chip' + (c === state.category ? " active" : "") +
        '" data-cat="' + esc(c) + '">' + esc(c) + "</button>";
    }).join("");
    Array.prototype.forEach.call($("categoryChips").children, function (btn) {
      btn.addEventListener("click", function () { state.category = btn.dataset.cat; renderAll(); });
    });
  }

  function visibleProducts() {
    var list = state.products.filter(function (p) {
      var inCat = state.category === "الكل" || p.category === state.category;
      var q = state.search.trim();
      var inSearch = !q || (p.name + " " + (p.category || "") + " " + (p.description || "")).indexOf(q) !== -1;
      return inCat && inSearch;
    });
    if (state.sort === "price-asc") list.sort(function (a, b) { return a.price - b.price; });
    if (state.sort === "price-desc") list.sort(function (a, b) { return b.price - a.price; });
    if (state.sort === "discount") list.sort(function (a, b) { return discountPct(b) - discountPct(a); });
    return list;
  }

  function cardHTML(p) {
    var pct = discountPct(p), avail = isAvailable(p);
    return '<article class="card">' +
      '<div class="thumb" data-open="' + esc(p.id) + '">' +
        '<img src="' + esc(p.image || "assets/placeholder.svg") + '" alt="' + esc(p.name) + '" loading="lazy" onerror="this.src=\'assets/placeholder.svg\'">' +
        (pct ? '<span class="discount">خصم ' + pct + "٪</span>" : "") +
        (productImages(p).length > 1 ? '<span class="photo-count">' + productImages(p).length + ' صور</span>' : "") +
        (avail ? "" : '<span class="soldout">خلص من المخزون</span>') +
      "</div>" +
      '<div class="body">' +
        '<span class="cat">' + esc(p.category || "") + "</span>" +
        '<h3 data-open="' + esc(p.id) + '">' + esc(p.name) + "</h3>" +
        (p.sizes && p.sizes.length
          ? '<div class="sizes">المقاسات: <b>' + esc(p.sizes.join(" · ")) + "</b></div>" : "") +
        '<div class="price-row"><span class="price">' + money(p.price) + "</span>" +
        (pct ? '<span class="old-price">' + money(p.oldPrice) + "</span>" : "") + "</div>" +
        '<button type="button" class="add-btn" data-open="' + esc(p.id) + '"' + (avail ? "" : " disabled") + ">" +
          (avail ? "اختيار المقاس" : "غير متاح حاليًا") + "</button>" +
      "</div></article>";
  }

  function renderGrid() {
    var list = visibleProducts();
    $("productGrid").innerHTML = list.length
      ? list.map(cardHTML).join("")
      : '<div class="empty">لا توجد منتجات مطابقة لبحثك حاليًا.<br>جرّبي كلمة أخرى أو تصفحي قسمًا مختلفًا.</div>';
    Array.prototype.forEach.call(document.querySelectorAll("[data-open]"), function (el) {
      el.addEventListener("click", function () { openProduct(el.dataset.open); });
    });
  }
  function renderCatCounts() {
    Array.prototype.forEach.call(document.querySelectorAll("[data-cat-count]"), function (el) {
      var n = state.products.filter(function (p) { return p.category === el.dataset.catCount; }).length;
      el.textContent = n ? n + " منتج" : "";
    });
  }
  function renderAll() { startHeroShowcase(); renderChips(); renderGrid(); renderCart(); renderCatCounts(); }

  /* ---------- تفاصيل المنتج ---------- */
  function openSheet(id) {
    $("overlay").classList.add("open");
    var s = $(id); s.classList.add("open"); s.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
  }
  function closeSheets() {
    $("overlay").classList.remove("open");
    ["productSheet", "cartSheet"].forEach(function (id) {
      $(id).classList.remove("open"); $(id).setAttribute("aria-hidden", "true");
    });
    document.body.style.overflow = "";
  }

  function renderOpts(containerId, values, selected, onPick) {
    var box = $(containerId);
    box.innerHTML = values.map(function (v) {
      return '<button type="button" class="opt' + (v === selected ? " active" : "") +
        '" data-v="' + esc(v) + '">' + esc(v) + "</button>";
    }).join("");
    Array.prototype.forEach.call(box.children, function (btn) {
      btn.addEventListener("click", function () { onPick(btn.dataset.v); });
    });
  }


  function productImages(p) {
    var imgs = (p && Array.isArray(p.images)) ? p.images.filter(Boolean) : [];
    if (!imgs.length && p && p.image) imgs = [p.image];
    return imgs.length ? imgs : ["assets/placeholder.svg"];
  }
  function renderGallery() {
    var imgs = state.galleryImages, i = state.galleryIndex, p = state.current;
    var img = $("detailImg");
    img.src = imgs[i]; img.alt = (p ? p.name : "") + " — صورة " + (i + 1) + " من " + imgs.length;
    img.onerror = function () { img.src = "assets/placeholder.svg"; };
    $("galleryCounter").textContent = (i + 1) + " / " + imgs.length;
    var multi = imgs.length > 1;
    $("galleryPrev").classList.toggle("hidden", !multi);
    $("galleryNext").classList.toggle("hidden", !multi);
    $("galleryCounter").classList.toggle("hidden", !multi);
    $("galleryThumbs").innerHTML = multi ? imgs.map(function (src, idx) {
      return '<button type="button" class="gallery-thumb' + (idx === i ? " active" : "") +
        '" data-thumb="' + idx + '" aria-label="عرض الصورة ' + (idx + 1) + '">' +
        '<img src="' + esc(src) + '" alt="" loading="lazy"></button>';
    }).join("") : "";
    Array.prototype.forEach.call($("galleryThumbs").children, function (b) {
      b.addEventListener("click", function () { setGallery(Number(b.dataset.thumb)); });
    });
    if (!$("lightbox").classList.contains("hidden")) renderLightbox();
  }
  function setGallery(i) {
    var n = state.galleryImages.length; if (!n) return;
    state.galleryIndex = ((i % n) + n) % n; renderGallery();
  }
  function renderLightbox() {
    var imgs = state.galleryImages, i = state.galleryIndex;
    $("lightboxImg").src = imgs[i];
    $("lightboxImg").alt = (state.current ? state.current.name : "") + " — صورة " + (i + 1) + " من " + imgs.length;
    $("lightboxCounter").textContent = (i + 1) + " / " + imgs.length;
    var multi = imgs.length > 1;
    $("lightboxPrev").classList.toggle("hidden", !multi);
    $("lightboxNext").classList.toggle("hidden", !multi);
    $("lightboxCounter").classList.toggle("hidden", !multi);
  }
  function openLightbox() {
    if (!state.galleryImages.length) return;
    $("lightbox").classList.remove("hidden"); renderLightbox();
    document.body.style.overflow = "hidden";
  }
  function closeLightbox() {
    $("lightbox").classList.add("hidden");
    if (!$("productSheet").classList.contains("open") && !$("cartSheet").classList.contains("open"))
      document.body.style.overflow = "";
  }
  function addSwipe(el, onPrev, onNext) {
    var startX = null;
    el.addEventListener("touchstart", function (e) { startX = e.changedTouches[0].clientX; }, { passive: true });
    el.addEventListener("touchend", function (e) {
      if (startX == null) return;
      var dx = e.changedTouches[0].clientX - startX; startX = null;
      if (Math.abs(dx) < 42) return;
      if (dx > 0) onPrev(); else onNext();
    }, { passive: true });
  }

  function openProduct(id) {
    var p = state.products.filter(function (x) { return String(x.id) === String(id); })[0];
    if (!p) return;
    state.current = p; state.qty = 1;
    state.selSize = (p.sizes && p.sizes[0]) || "";
    state.selColor = (p.colors && p.colors[0]) || "";
    $("detailName").textContent = p.name;
    state.galleryImages = productImages(p); state.galleryIndex = 0;
    renderGallery();
    $("productSheet").scrollTop = 0;
    $("detailPrice").textContent = money(p.price);
    var old = $("detailOldPrice");
    if (discountPct(p)) { old.textContent = money(p.oldPrice); old.classList.remove("hidden"); }
    else old.classList.add("hidden");
    $("detailDesc").textContent = p.description || "";
    var stockEl = $("detailStock"), avail = isAvailable(p);
    if (!avail) { stockEl.textContent = "غير متاح حاليًا"; stockEl.className = "stock-note low"; }
    else if (p.stock != null && Number(p.stock) <= 5) { stockEl.textContent = "كمية محدودة — متبقٍ " + p.stock + " فقط"; stockEl.className = "stock-note low"; }
    else { stockEl.textContent = "متاح للطلب — الدفع عند الاستلام"; stockEl.className = "stock-note"; }
    $("sizeBlock").classList.toggle("hidden", !(p.sizes && p.sizes.length));
    $("colorBlock").classList.toggle("hidden", !(p.colors && p.colors.length));
    var draw = function () {
      renderOpts("sizeOpts", p.sizes || [], state.selSize, function (v) { state.selSize = v; draw(); });
      renderOpts("colorOpts", p.colors || [], state.selColor, function (v) { state.selColor = v; draw(); });
      $("qtyVal").textContent = state.qty;
    };
    draw();
    $("addToCartBtn").disabled = !avail;
    $("addToCartBtn").textContent = !avail ? "غير متاح حاليًا" : (Number(p.price) > 0 ? "أضيفي إلى السلة — " + money(p.price) : "اطلبي الآن — السعر عند التأكيد بالتليفون");
    openSheet("productSheet");
  }

  /* ---------- السلة ---------- */
  function cartKey(item) { return [item.id, item.size, item.color].join("|"); }
  function addToCart() {
    var p = state.current; if (!p) return;
    var item = { id: p.id, name: p.name, price: Number(p.price), image: p.image || "",
                 size: state.selSize, color: state.selColor, qty: state.qty };
    var found = state.cart.filter(function (x) { return cartKey(x) === cartKey(item); })[0];
    if (found) found.qty += item.qty; else state.cart.push(item);
    saveJSON("clothing_cart", state.cart);
    closeSheets(); renderCart();
    toast("تمت الإضافة إلى سلة الشراء");
    setTimeout(function () { openCart(); }, 350);
  }
  function cartTotals() {
    var subtotal = state.cart.reduce(function (s, i) { return s + i.price * i.qty; }, 0);
    var gov = $("fGov").value;
    var shipping = state.cart.length
      ? (CFG.shippingFees && gov && CFG.shippingFees[gov] != null
          ? Number(CFG.shippingFees[gov]) : Number(CFG.defaultShippingFee || 0))
      : 0;
    return { subtotal: subtotal, shipping: shipping, total: subtotal + shipping };
  }
  function renderCart() {
    var count = state.cart.reduce(function (s, i) { return s + i.qty; }, 0);
    var badge = $("cartCount");
    badge.textContent = count; badge.classList.toggle("hidden", count === 0);
    $("cartEmpty").classList.toggle("hidden", state.cart.length > 0);
    $("cartContent").classList.toggle("hidden", state.cart.length === 0);
    $("cartItems").innerHTML = state.cart.map(function (item, idx) {
      var meta = [item.size ? "مقاس " + item.size : "", item.color ? "لون " + item.color : ""]
        .filter(Boolean).join(" — ");
      return '<div class="cart-item">' +
        '<img src="' + esc(item.image || "assets/placeholder.svg") + '" alt="" onerror="this.src=\'assets/placeholder.svg\'">' +
        '<div class="info"><h4>' + esc(item.name) + '</h4>' +
        '<div class="meta">' + esc(meta) + "</div>" +
        '<div class="meta">' + money(item.price) + " × " + item.qty + " = <b>" + money(item.price * item.qty) + "</b></div>" +
        '<div class="row"><span class="qty">' +
          '<button type="button" data-inc="' + idx + '" aria-label="زوّد">+</button><b>' + item.qty + "</b>" +
          '<button type="button" data-dec="' + idx + '" aria-label="قلّل">−</button></span>' +
          '<button type="button" class="remove" data-remove="' + idx + '">شيل من السلة</button>' +
        "</div></div></div>";
    }).join("");
    Array.prototype.forEach.call(document.querySelectorAll("[data-inc],[data-dec],[data-remove]"), function (btn) {
      btn.addEventListener("click", function () {
        var idx = Number(btn.dataset.inc != null ? btn.dataset.inc
          : btn.dataset.dec != null ? btn.dataset.dec : btn.dataset.remove);
        if (btn.dataset.inc != null) state.cart[idx].qty++;
        else if (btn.dataset.dec != null) {
          state.cart[idx].qty--;
          if (state.cart[idx].qty <= 0) state.cart.splice(idx, 1);
        } else state.cart.splice(idx, 1);
        saveJSON("clothing_cart", state.cart); renderCart();
      });
    });
    var t = cartTotals();
    $("subtotalVal").textContent = money(t.subtotal);
    $("shippingVal").textContent = state.cart.length ? money(t.shipping) : "—";
    $("totalVal").textContent = money(t.total);
    $("whatsappOrderBtn").classList.toggle("hidden", !CFG.whatsappNumber);
  }
  function openCart() {
    $("orderSuccess").classList.add("hidden");
    renderCart(); openSheet("cartSheet");
  }

  /* ---------- إتمام الطلب ---------- */
  function normalizePhone(raw) {
    var digits = String(raw || "").replace(/[^\d]/g, "");
    if (digits.indexOf("20") === 0 && digits.length === 12) digits = "0" + digits.slice(2);
    return digits;
  }
  function validEgyptianMobile(raw) { return /^01[0125]\d{8}$/.test(normalizePhone(raw)); }

  function setInvalid(id, bad) {
    $(id).closest(".field").classList.toggle("invalid", bad);
    return !bad;
  }
  function collectOrder() {
    var name = $("fName").value.trim(), phone = $("fPhone").value.trim(),
        gov = $("fGov").value, city = $("fCity").value.trim(),
        address = $("fAddress").value.trim(), notes = $("fNotes").value.trim();
    var ok = true;
    ok = setInvalid("fName", name.length < 3) && ok;
    ok = setInvalid("fPhone", !validEgyptianMobile(phone)) && ok;
    ok = setInvalid("fGov", !gov) && ok;
    ok = setInvalid("fCity", city.length < 2) && ok;
    ok = setInvalid("fAddress", address.length < 8) && ok;
    if (!ok) { toast("راجع البيانات اللي متعلم عليها بالأحمر"); return null; }
    var t = cartTotals();
    return {
      customer: { name: name, phone: normalizePhone(phone), governorate: gov,
                  city: city, address: address, notes: notes },
      items: state.cart.map(function (i) {
        return { id: i.id, name: i.name, size: i.size, color: i.color,
                 qty: i.qty, price: i.price, lineTotal: i.price * i.qty };
      }),
      subtotal: t.subtotal, shipping: t.shipping, total: t.total,
      payment: "الدفع عند الاستلام",
      createdAt: new Date().toISOString()
    };
  }
  function orderText(order, orderNumber) {
    var lines = ["طلب جديد من " + (CFG.storeName || "المتجر")];
    if (orderNumber) lines.push("رقم الطلب: " + orderNumber);
    lines.push("الاسم: " + order.customer.name);
    lines.push("الموبايل: " + order.customer.phone);
    lines.push("العنوان: " + order.customer.governorate + " — " + order.customer.city + " — " + order.customer.address);
    if (order.customer.notes) lines.push("ملاحظات: " + order.customer.notes);
    lines.push("— المنتجات —");
    order.items.forEach(function (i) {
      lines.push("• " + i.name + (i.size ? " | مقاس " + i.size : "") +
        (i.color ? " | لون " + i.color : "") + " | عدد " + i.qty + " | " + money(i.lineTotal));
    });
    lines.push("المجموع: " + money(order.subtotal));
    lines.push("الشحن: " + money(order.shipping));
    lines.push("الإجمالي عند الاستلام: " + money(order.total));
    return lines.join("\n");
  }
  function showSuccess(title, text, testNote) {
    $("cartContent").classList.add("hidden");
    $("cartEmpty").classList.add("hidden");
    $("orderSuccess").classList.remove("hidden");
    $("successTitle").textContent = title;
    $("successText").textContent = text;
    var note = $("testNote");
    if (testNote) { note.textContent = testNote; note.classList.remove("hidden"); }
    else note.classList.add("hidden");
  }
  function finishOrder(orderNumber, isTest) {
    state.cart = []; saveJSON("clothing_cart", state.cart); renderCart();
    if (isTest) {
      showSuccess("ده طلب تجريبي — اتسجل على جهازك بس",
        "رقم الطلب التجريبي: " + orderNumber,
        "الموقع لسه مش مربوط باستقبال طلبات حقيقية (رابط Apps Script ورقم الواتساب فاضيين في config.js)، " +
        "فالطلب ده اتحفظ محليًا للمعاينة بس ومحدش هيكلمك. الربط الحقيقي خطواته في ملف README.");
    } else {
      showSuccess("وصلنا طلبك، شكرًا لك",
        "رقم طلبك: " + orderNumber + " — هنكلمك قريب نأكد الطلب قبل الشحن، والدفع كاش عند الاستلام.", "");
    }
  }
  function saveLocalPreview(order) {
    var orders = loadJSON("clothing_orders_preview", []);
    var num = "TEST-" + Date.now().toString().slice(-6);
    order.orderNumber = num; order.testOnly = true;
    orders.push(order); saveJSON("clothing_orders_preview", orders);
    return num;
  }

  function submitOrder(e) {
    e.preventDefault();
    if (!state.cart.length) { toast("السلة فاضية"); return; }
    var order = collectOrder(); if (!order) return;
    var btn = $("submitOrderBtn");

    if (CFG.appsScriptUrl) {
      btn.disabled = true; btn.textContent = "بنبعت الطلب…";
      fetch(CFG.appsScriptUrl, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(order)
      }).then(function (r) { return r.json(); })
        .then(function (res) {
          btn.disabled = false; btn.textContent = "تأكيد الطلب";
          if (res && res.ok) finishOrder(res.orderNumber || "—", false);
          else toast("حصلت مشكلة في إرسال الطلب، جرّب تاني أو ابعته واتساب");
        })
        .catch(function () {
          btn.disabled = false; btn.textContent = "تأكيد الطلب";
          toast("مش قادرين نوصل بالسيرفر، اتأكد من النت وجرّب تاني");
        });
    } else if (CFG.whatsappNumber) {
      var num = saveLocalPreview(order);
      window.open("https://wa.me/" + String(CFG.whatsappNumber).replace(/[^\d]/g, "") +
        "?text=" + encodeURIComponent(orderText(order, num)), "_blank");
      finishOrder(num, false);
    } else {
      finishOrder(saveLocalPreview(order), true);
    }
  }

  /* ---------- ربط الأحداث ---------- */
  function init() {
    initStoreName();
    var gov = $("fGov");
    GOVERNORATES.forEach(function (g) {
      var o = document.createElement("option"); o.value = g; o.textContent = g; gov.appendChild(o);
    });
    gov.addEventListener("change", renderCart);
    $("searchInput").addEventListener("input", function (e) { state.search = e.target.value; renderGrid(); });
    $("sortSelect").addEventListener("change", function (e) { state.sort = e.target.value; renderGrid(); });
    $("openCartBtn").addEventListener("click", openCart);
    Array.prototype.forEach.call(document.querySelectorAll("[data-cat-link]"), function (el) {
      el.addEventListener("click", function () {
        state.category = el.dataset.catLink;
        renderAll();
        var target = $("products");
        if (target) target.scrollIntoView({ behavior: "smooth" });
      });
    });
    $("overlay").addEventListener("click", closeSheets);
    Array.prototype.forEach.call(document.querySelectorAll("[data-close]"), function (b) {
      b.addEventListener("click", closeSheets);
    });
    document.addEventListener("keydown", function (e) {
      var lbOpen = !$("lightbox").classList.contains("hidden");
      if (e.key === "Escape") { if (lbOpen) closeLightbox(); else closeSheets(); }
      else if (lbOpen && e.key === "ArrowLeft") setGallery(state.galleryIndex + 1);
      else if (lbOpen && e.key === "ArrowRight") setGallery(state.galleryIndex - 1);
    });
    $("qtyPlus").addEventListener("click", function () {
      var max = state.current && state.current.stock ? Number(state.current.stock) : 99;
      if (state.qty < max) state.qty++;
      $("qtyVal").textContent = state.qty;
    });
    $("qtyMinus").addEventListener("click", function () {
      if (state.qty > 1) state.qty--;
      $("qtyVal").textContent = state.qty;
    });
    $("addToCartBtn").addEventListener("click", addToCart);
    $("galleryPrev").addEventListener("click", function () { setGallery(state.galleryIndex - 1); });
    $("galleryNext").addEventListener("click", function () { setGallery(state.galleryIndex + 1); });
    $("detailImg").addEventListener("click", openLightbox);
    $("lightboxClose").addEventListener("click", closeLightbox);
    $("lightboxPrev").addEventListener("click", function () { setGallery(state.galleryIndex - 1); });
    $("lightboxNext").addEventListener("click", function () { setGallery(state.galleryIndex + 1); });
    $("lightbox").addEventListener("click", function (e) { if (e.target === $("lightbox")) closeLightbox(); });
    addSwipe($("detailGallery"), function () { setGallery(state.galleryIndex - 1); },
             function () { setGallery(state.galleryIndex + 1); });
    addSwipe($("lightbox"), function () { setGallery(state.galleryIndex - 1); },
             function () { setGallery(state.galleryIndex + 1); });
    $("checkoutForm").addEventListener("submit", submitOrder);
    $("whatsappOrderBtn").addEventListener("click", function () {
      if (!state.cart.length) { toast("السلة فاضية"); return; }
      var order = collectOrder(); if (!order) return;
      window.open("https://wa.me/" + String(CFG.whatsappNumber).replace(/[^\d]/g, "") +
        "?text=" + encodeURIComponent(orderText(order, "")), "_blank");
    });
    $("clearPreviewBtn").addEventListener("click", function () {
      localStorage.removeItem("clothing_products_preview");
      location.reload();
    });
    loadProducts();
    renderCart();
  }
  document.addEventListener("DOMContentLoaded", init);

/* Hero showcase: rotating real product photos */
  var heroTimer=null, heroSig="";
  function startHeroShowcase(){
    var box=document.getElementById("heroShowcase"); if(!box) return;
    var picks=state.products.filter(function(p){return String(p.image||"").indexOf("data:")===0;}).slice(0,6);
    if(!picks.length) return;
    var sig=picks.map(function(p){return p.id;}).join(",");
    if(sig===heroSig && heroTimer) return;
    heroSig=sig;
    var img=document.getElementById("heroImg"),name=document.getElementById("heroProductName"),price=document.getElementById("heroProductPrice"),dots=document.getElementById("heroDots");
    dots.innerHTML=picks.map(function(){return "<i></i>";}).join("");
    var idx=0;
    function show(i){
      idx=(i+picks.length)%picks.length; var p=picks[idx];
      img.classList.remove("on");
      setTimeout(function(){ img.src=p.image; img.alt=p.name; img.classList.add("on"); },180);
      name.textContent=p.name;
      price.textContent=p.price?money(p.price):"السعر عند التأكيد بالتليفون";
      Array.prototype.forEach.call(dots.children,function(d,j){d.classList.toggle("on",j===idx);});
      box.onclick=function(){openProduct(p.id);};
    }
    show(0);
    clearInterval(heroTimer);
    heroTimer=setInterval(function(){show(idx+1);},3500);
  }
})();
