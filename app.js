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
    sizeFilter: "", colorFilter: "", priceFilter: "", occasion: "",
    cart: loadJSON("clothing_cart", []),
    favorites: loadJSON("clothing_favorites", []),
    recent: loadJSON("clothing_recent", []),
    couponCode: loadJSON("clothing_coupon", ""),
    compare: loadJSON("clothing_compare", []),
    currency: loadJSON("clothing_currency", "EGP"),
    views: loadJSON("clothing_views", {}),
    favPrices: loadJSON("clothing_fav_prices", {}),
    cardSel: {},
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
  function moneyOrFree(n) { return Number(n) > 0 ? money(n) : "مجاني"; }
  /* عرض العملة التقريبي: الأسعار الأصلية والطلب والدفع بالجنيه دائمًا،
     والدولار للعرض في التصفح بس لو usdRate مضبوط في config.js. */
  function usdRate() { return Number(CFG.usdRate) > 0 ? Number(CFG.usdRate) : 0; }
  function displayMoney(n) {
    if (state.currency === "USD" && usdRate() && Number(n) > 0)
      return "≈ $" + (Number(n) / usdRate()).toFixed(2);
    return money(n);
  }
  function isOutOfStock(p) { return p.stock != null && !(Number(p.stock) > 0); }
  function isAvailable(p) { return p.available !== false && !isOutOfStock(p); }
  function discountPct(p) {
    return p.oldPrice && Number(p.oldPrice) > Number(p.price)
      ? Math.round((1 - Number(p.price) / Number(p.oldPrice)) * 100) : 0;
  }
  var toastTimer;
  function toast(msg) {
    var t = $("toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove("show"); }, 2600);
  }

  /* ---------- المفضلة وشوفتيه مؤخرًا ---------- */
  var HEART_SVG = '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>';
  function isFav(id) { return state.favorites.indexOf(String(id)) !== -1; }
  function favBtnHTML(p, cls) {
    var on = isFav(p.id);
    return '<button type="button" class="fav-btn' + (cls ? " " + cls : "") + (on ? " on" : "") +
      '" data-fav="' + esc(p.id) + '" aria-pressed="' + on + '" aria-label="' +
      (on ? "شيلي من المفضلة" : "أضيفي للمفضلة") + '">' + HEART_SVG + "</button>";
  }
  function syncFavUI() {
    Array.prototype.forEach.call(document.querySelectorAll("[data-fav]"), function (b) {
      var on = isFav(b.dataset.fav);
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", on);
      b.setAttribute("aria-label", on ? "شيلي من المفضلة" : "أضيفي للمفضلة");
    });
    if (state.current) {
      var on = isFav(state.current.id), btn = $("detailFavBtn");
      btn.classList.toggle("on", on);
      btn.setAttribute("aria-pressed", on);
      $("detailFavText").textContent = on ? "في المفضلة" : "أضيفي للمفضلة";
    }
  }
  function toggleFav(id) {
    id = String(id);
    var i = state.favorites.indexOf(id);
    if (i === -1) {
      state.favorites.push(id);
      var fp = state.products.filter(function (x) { return String(x.id) === id; })[0];
      if (fp && Number(fp.price) > 0) state.favPrices[id] = Number(fp.price);
      toast("اتضاف للمفضلة");
    } else {
      state.favorites.splice(i, 1);
      delete state.favPrices[id];
      toast("اتشال من المفضلة");
    }
    saveJSON("clothing_favorites", state.favorites);
    saveJSON("clothing_fav_prices", state.favPrices);
    renderChips(); syncFavUI();
    if (state.category === "__fav") renderGrid();
    renderRecent();
  }
  function bindCards(container) {
    Array.prototype.forEach.call(container.querySelectorAll("[data-open]"), function (el) {
      el.addEventListener("click", function (e) {
        if (e.target.closest && e.target.closest("[data-fav],[data-compare],[data-quick],[data-copy-code],[data-card-size],[data-quick-add]")) return;
        openProduct(el.dataset.open);
      });
    });

    Array.prototype.forEach.call(container.querySelectorAll("[data-fav]"), function (b) {
      b.addEventListener("click", function (e) {
        e.stopPropagation(); toggleFav(b.dataset.fav);
      });
    });
    Array.prototype.forEach.call(container.querySelectorAll("[data-compare]"), function (b) {
      b.addEventListener("click", function (e) {
        e.stopPropagation(); toggleCompare(b.dataset.compare);
      });
    });
    Array.prototype.forEach.call(container.querySelectorAll("[data-quick]"), function (b) {
      b.addEventListener("click", function (e) {
        e.stopPropagation(); openQuickView(b.dataset.quick);
      });
    });
    Array.prototype.forEach.call(container.querySelectorAll("[data-copy-code]"), function (b) {
      b.addEventListener("click", function (e) {
        e.stopPropagation(); copyProductCode(b.dataset.copyCode);
      });
    });
    Array.prototype.forEach.call(container.querySelectorAll("[data-card-size]"), function (b) {
      b.addEventListener("click", function (e) {
        e.stopPropagation();
        var card = b.closest(".card");
        state.cardSel[b.dataset.cardSize] = b.dataset.size;
        if (card) {
          Array.prototype.forEach.call(card.querySelectorAll("[data-card-size]"), function (x) {
            x.classList.toggle("on", x === b);
          });
          var add = card.querySelector("[data-quick-add]");
          if (add) { add.disabled = false; add.textContent = "أضيفي للسلة بسرعة"; }
        }
      });
    });
    Array.prototype.forEach.call(container.querySelectorAll("[data-quick-add]"), function (b) {
      b.addEventListener("click", function (e) {
        e.stopPropagation();
        var p = productById(b.dataset.quickAdd);
        if (!p) return;
        var size = state.cardSel[String(p.id)] || ((p.sizes && p.sizes[0]) || "");
        var color = (p.colors && p.colors[0]) || "";
        addProductToCart(p, size, color, 1, true);
      });
    });
  }

  /* ---------- مقارنة المنتجات (حتى 3) ---------- */
  var COMPARE_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v18M5 21h14M12 6H7m5 0h5M7 6l-2.5 6a3.6 3.6 0 0 0 5 0L7 6Zm10 0-2.5 6a3.6 3.6 0 0 0 5 0L17 6Z"/></svg>';
  function inCompare(id) { return state.compare.indexOf(String(id)) !== -1; }
  function compareBtnHTML(p) {
    var on = inCompare(p.id);
    return '<button type="button" class="compare-btn' + (on ? " on" : "") +
      '" data-compare="' + esc(p.id) + '" aria-pressed="' + on + '" aria-label="' +
      (on ? "شيلي من المقارنة" : "أضيفي للمقارنة") + '">' + COMPARE_SVG +
      "<span>" + (on ? "في المقارنة" : "قارني") + "</span></button>";
  }
  function compareProducts() {
    return state.compare.map(function (id) {
      return state.products.filter(function (x) { return String(x.id) === String(id); })[0];
    }).filter(Boolean);
  }
  function syncCompareUI() {
    Array.prototype.forEach.call(document.querySelectorAll("[data-compare]"), function (b) {
      var on = inCompare(b.dataset.compare);
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", on);
      b.setAttribute("aria-label", on ? "شيلي من المقارنة" : "أضيفي للمقارنة");
      var label = b.querySelector("span");
      if (label) label.textContent = on ? "في المقارنة" : "قارني";
    });
    renderCompareBar();
  }
  function toggleCompare(id) {
    id = String(id);
    var i = state.compare.indexOf(id);
    if (i !== -1) { state.compare.splice(i, 1); toast("اتشال من المقارنة"); }
    else if (state.compare.length >= 3) { toast("المقارنة لحد 3 منتجات بس، شيلي واحد الأول"); return; }
    else { state.compare.push(id); toast("اتضاف للمقارنة (" + state.compare.length + " من 3)"); }
    saveJSON("clothing_compare", state.compare);
    syncCompareUI();
    if (!$("compareModal").classList.contains("hidden")) renderCompareTable();
  }
  function renderCompareBar() {
    var bar = $("compareBar"); if (!bar) return;
    var items = compareProducts();
    bar.classList.toggle("hidden", !items.length);
    document.body.classList.toggle("has-compare-bar", !!items.length);
    $("compareBarItems").innerHTML = items.map(function (p) {
      return '<span class="compare-chip"><img src="' + esc(p.image || "assets/placeholder.svg") +
        '" alt="" onerror="this.src=\'assets/placeholder.svg\'"><b>' + esc(p.name) + "</b>" +
        '<button type="button" data-compare-remove="' + esc(p.id) +
        '" aria-label="شيلي ' + esc(p.name) + ' من المقارنة">✕</button></span>';
    }).join("");
    Array.prototype.forEach.call(bar.querySelectorAll("[data-compare-remove]"), function (b) {
      b.addEventListener("click", function () { toggleCompare(b.dataset.compareRemove); });
    });
    var openBtn = $("compareOpenBtn");
    openBtn.disabled = items.length < 2;
    openBtn.textContent = items.length < 2 ? "اختاري منتج كمان" : "قارني (" + items.length + ")";
  }
  function renderCompareTable() {
    var items = compareProducts();
    if (items.length < 2) { $("compareModal").classList.add("hidden"); return; }
    var shortDesc = function (p) {
      var d = String(p.description || "").trim();
      return d.length > 150 ? d.slice(0, 150).trim() + "…" : (d || "—");
    };
    var row = function (label, fn) {
      return "<tr><th>" + label + "</th>" + items.map(function (p) {
        return "<td>" + fn(p) + "</td>";
      }).join("") + "</tr>";
    };
    $("compareTableWrap").innerHTML =
      '<table class="compare-table"><tbody>' +
      row("", function (p) {
        return '<img class="compare-img" src="' + esc(p.image || "assets/placeholder.svg") +
          '" alt="' + esc(p.name) + '" onerror="this.src=\'assets/placeholder.svg\'">' +
          '<b class="compare-name">' + esc(p.name) + "</b>";
      }) +
      row("السعر", function (p) {
        return '<span class="compare-price">' + displayMoney(p.price) + "</span>" +
          (discountPct(p) ? '<span class="old-price"> ' + displayMoney(p.oldPrice) + "</span>" : "");
      }) +
      row("القسم", function (p) { return esc(p.category || "—"); }) +
      row("المقاسات", function (p) {
        return p.sizes && p.sizes.length ? esc(p.sizes.join(" · ")) : "تتأكد بالتليفون";
      }) +
      row("الألوان", function (p) {
        return p.colors && p.colors.length ? esc(p.colors.join(" · ")) : "تتأكد بالتليفون";
      }) +
      row("الحالة", function (p) { return isAvailable(p) ? "متوفر" : "نفد مؤقتًا"; }) +
      row("الوصف", function (p) { return esc(shortDesc(p)); }) +
      row("", function (p) {
        return '<button type="button" class="compare-open-product" data-compare-open="' + esc(p.id) +
          '">افتحي المنتج</button>' +
          '<button type="button" class="compare-remove-product" data-compare-remove2="' + esc(p.id) +
          '">شيلي من المقارنة</button>';
      }) +
      "</tbody></table>";
    Array.prototype.forEach.call(document.querySelectorAll("[data-compare-open]"), function (b) {
      b.addEventListener("click", function () {
        $("compareModal").classList.add("hidden");
        openProduct(b.dataset.compareOpen);
      });
    });
    Array.prototype.forEach.call(document.querySelectorAll("[data-compare-remove2]"), function (b) {
      b.addEventListener("click", function () { toggleCompare(b.dataset.compareRemove2); });
    });
  }

  /* ---------- لوك بوك: إطلالات من صور منتجات حقيقية ---------- */
  function renderLookbook() {
    var box = $("lookbookSection"), grid = $("lookbookGrid");
    if (!box || !grid) return;
    var withImg = state.products.filter(function (p) {
      return String(p.image || "").indexOf("data:") === 0;
    });
    if (!withImg.length) { box.classList.add("hidden"); return; }
    var featured = withImg.filter(function (p) { return p.featured; });
    var rest = withImg.filter(function (p) { return !p.featured; });
    var picks = featured.slice(0, 8);
    var step = Math.max(1, Math.floor(rest.length / Math.max(1, 8 - picks.length)));
    for (var i = 0; i < rest.length && picks.length < 8; i += step) picks.push(rest[i]);
    for (var j = 0; j < rest.length && picks.length < 8; j++)
      if (picks.indexOf(rest[j]) === -1) picks.push(rest[j]);
    box.classList.remove("hidden");
    grid.innerHTML = picks.map(function (p) {
      return '<figure class="lookbook-item" data-open="' + esc(p.id) +
        '" role="button" tabindex="0" aria-label="شوفي ' + esc(p.name) + '">' +
        '<img src="' + esc(p.image) + '" alt="' + esc(p.name) + '" loading="lazy">' +
        '<figcaption><b>' + esc(p.name) + "</b><span>" + displayMoney(p.price) + "</span></figcaption></figure>";
    }).join("");
    bindCards(grid);
    Array.prototype.forEach.call(grid.querySelectorAll(".lookbook-item"), function (el) {
      el.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openProduct(el.dataset.open); }
      });
    });
  }

  /* ---------- مساعد اختيار المقاس ---------- */
  var SIZE_LADDER = [
    { label: "6 شهور", age: 0.5, height: 68 },
    { label: "12 شهر", age: 1, height: 76 },
    { label: "18 شهر", age: 1.5, height: 82 },
    { label: "24 شهر", age: 2, height: 88 },
    { label: "2", age: 2, height: 92 },
    { label: "3", age: 3, height: 98 },
    { label: "4", age: 4, height: 104 },
    { label: "5", age: 5, height: 110 },
    { label: "6", age: 6, height: 116 },
    { label: "8", age: 8, height: 128 },
    { label: "10", age: 10, height: 140 },
    { label: "12", age: 12, height: 152 },
    { label: "14", age: 14, height: 164 },
    { label: "16", age: 16, height: 172 },
    { label: "18", age: 18, height: 178 },
    { label: "20", age: 20, height: 184 }
  ];
  function suggestSize(age, height) {
    var byAge = -1, byHeight = -1, i;
    if (age != null && !isNaN(age)) {
      byAge = SIZE_LADDER.length - 1;
      for (i = 0; i < SIZE_LADDER.length; i++)
        if (age <= SIZE_LADDER[i].age) { byAge = i; break; }
    }
    if (height != null && !isNaN(height) && height > 0) {
      byHeight = SIZE_LADDER.length - 1;
      for (i = 0; i < SIZE_LADDER.length; i++)
        if (height <= SIZE_LADDER[i].height) { byHeight = i; break; }
    }
    var idx = Math.max(byAge, byHeight);
    return idx < 0 ? null : SIZE_LADDER[idx].label;
  }
  function runSizeAssistant() {
    var ageRaw = $("childAge").value.trim(), heightRaw = $("childHeight").value.trim();
    var age = ageRaw === "" ? null : Number(ageRaw);
    var height = heightRaw === "" ? null : Number(heightRaw);
    var out = $("sizeSuggestResult");
    out.classList.remove("hidden");
    if (age == null || isNaN(age) || age < 0 || age > 20) {
      out.textContent = "اكتبي عمر الطفل بالسنوات الأول (من 0 لحد 20)، والطول اختياري لو عارفاه.";
      return;
    }
    if (heightRaw !== "" && (isNaN(height) || height < 40 || height > 200)) {
      out.textContent = "الطول شكله مش مظبوط — اكتبيه بالسم (مثال: 110) أو سيبيه فاضي.";
      return;
    }
    var label = suggestSize(age, height);
    var extra = "";
    if (state.current && state.current.sizes && state.current.sizes.length) {
      var has = state.current.sizes.map(String).indexOf(String(label)) !== -1;
      extra = has
        ? " والمقاس ده متوفر في المنتج اللي فاتحاه."
        : " المقاس ده مش ضمن مقاسات المنتج اللي فاتحاه (" +
          state.current.sizes.join(" · ") + ")، فهنراجع معاكي الأنسب بالتليفون.";
    }
    out.innerHTML = "المقاس المقترح: <b>" + esc(label) + "</b>." + esc(extra) +
      " ده اقتراح تقريبي، وهنأكد المقاس معاكي بالتليفون قبل الشحن.";
  }

  /* ---------- الوضع الليلي ---------- */
  function applyTheme(dark) {
    if (dark) document.documentElement.setAttribute("data-theme", "dark");
    else document.documentElement.removeAttribute("data-theme");
    var btn = $("themeToggleBtn");
    if (btn) {
      btn.setAttribute("aria-pressed", dark);
      btn.setAttribute("aria-label", dark ? "إيقاف الوضع الليلي" : "تفعيل الوضع الليلي");
      btn.title = dark ? "الوضع النهاري" : "الوضع الليلي";
    }
    var meta = $("themeColorMeta");
    if (meta) meta.setAttribute("content", dark ? "#1d1218" : "#6d213c");
  }
  function initTheme() {
    var dark = false;
    try { dark = localStorage.getItem("clothing_theme") === "dark"; } catch (e) {}
    applyTheme(dark);
    $("themeToggleBtn").addEventListener("click", function () {
      dark = document.documentElement.getAttribute("data-theme") !== "dark";
      applyTheme(dark);
      try { localStorage.setItem("clothing_theme", dark ? "dark" : "light"); } catch (e) {}
      toast(dark ? "الوضع الليلي اشتغل" : "رجعنا للوضع النهاري");
    });
  }

  /* ---------- البحث الصوتي ---------- */
  function initVoiceSearch() {
    var btn = $("voiceSearchBtn"); if (!btn) return;
    var Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Rec) return;
    btn.classList.remove("hidden");
    var rec = null, listening = false;
    btn.addEventListener("click", function () {
      if (listening && rec) { try { rec.stop(); } catch (e) {} return; }
      rec = new Rec();
      rec.lang = "ar-EG";
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onstart = function () {
        listening = true; btn.classList.add("listening");
        btn.setAttribute("aria-label", "بسمعك دلوقتي، دوسي للإيقاف");
        toast("قولي اسم المنتج اللي بتدوري عليه…");
      };
      rec.onresult = function (e) {
        var text = e.results && e.results[0] && e.results[0][0]
          ? String(e.results[0][0].transcript || "").trim() : "";
        if (!text) return;
        var input = $("searchInput");
        input.value = text; state.search = text;
        hideSearchSuggestions(); renderGrid();
        var target = $("products");
        if (target) target.scrollIntoView({ behavior: "smooth" });
      };
      rec.onerror = function (e) {
        if (e && (e.error === "not-allowed" || e.error === "service-not-allowed"))
          toast("محتاجين إذن الميكروفون عشان البحث الصوتي يشتغل");
        else if (e && e.error !== "aborted")
          toast("مش سامعين كويس، جرّبي تاني أو اكتبي البحث");
      };
      rec.onend = function () {
        listening = false; btn.classList.remove("listening");
        btn.setAttribute("aria-label", "ابحثي بصوتك");
      };
      try { rec.start(); } catch (e) { toast("البحث الصوتي مش متاح دلوقتي"); }
    });
  }

  function recordRecent(id) {
    id = String(id);
    state.recent = [id].concat(state.recent.filter(function (x) { return x !== id; })).slice(0, 8);
    saveJSON("clothing_recent", state.recent);
    renderRecent();
  }
  function renderRecent() {
    var box = $("recentSection"), row = $("recentRow");
    if (!box || !row) return;
    var items = state.recent.map(function (id) {
      return state.products.filter(function (x) { return String(x.id) === String(id); })[0];
    }).filter(Boolean).slice(0, 8);
    box.classList.toggle("hidden", !items.length);
    row.innerHTML = items.map(function (p) {
      return '<article class="recent-card">' + favBtnHTML(p, "fav-sm") +
        '<div class="recent-thumb" data-open="' + esc(p.id) + '">' +
        '<img src="' + esc(p.image || "assets/placeholder.svg") + '" alt="' + esc(p.name) +
        '" loading="lazy" onerror="this.src=\'assets/placeholder.svg\'">' +
        (isAvailable(p) ? "" : '<span class="soldout soldout-sm">نفد مؤقتًا</span>') + "</div>" +
        '<h3 data-open="' + esc(p.id) + '">' + esc(p.name) + "</h3>" +
        '<span class="recent-price">' + displayMoney(p.price) + "</span></article>";
    }).join("");
    bindCards(row);
  }

  /* ---------- تحميل المنتجات ---------- */
  function initStoreName() {
    var name = CFG.storeName || "متجر الملابس";
    document.title = name;
    $("heroTitle").textContent = name;
    if (CFG.storeTagline) $("heroTagline").textContent = CFG.storeTagline;
    var ann = String(CFG.announcement || "").trim();
    $("topbar").classList.toggle("hidden", !ann);
    if (ann) $("announcementText").textContent = ann;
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
      return fetch("products.json?v=25", { cache: "no-store" }).then(function (r) {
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
      Promise.all(["images1.json?v=25", "images2.json?v=25"].map(function (u) {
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
    }).join("") +
      '<button type="button" class="chip chip-fav' + (state.category === "__fav" ? " active" : "") +
      '" data-cat="__fav">' + HEART_SVG + "<span>المفضلة</span>" +
      '<span class="chip-count">' + state.favorites.length + "</span></button>";
    Array.prototype.forEach.call($("categoryChips").children, function (btn) {
      btn.addEventListener("click", function () { state.category = btn.dataset.cat; renderAll(); });
    });
  }

  function renderFilters() {
    var sizes = [], colors = [];
    state.products.forEach(function (p) {
      (p.sizes || []).forEach(function (s) { if (sizes.indexOf(String(s)) === -1) sizes.push(String(s)); });
      (p.colors || []).forEach(function (c) { if (colors.indexOf(String(c)) === -1) colors.push(String(c)); });
    });
    sizes.sort(function (a, b) {
      var na = parseFloat(a), nb = parseFloat(b);
      if (!isNaN(na) && !isNaN(nb)) return na - nb;
      return a.localeCompare(b, "ar");
    });
    colors.sort(function (a, b) { return a.localeCompare(b, "ar"); });
    var fill = function (id, values, allLabel, current) {
      var sel = $(id);
      sel.innerHTML = '<option value="">' + allLabel + "</option>" + values.map(function (v) {
        return '<option value="' + esc(v) + '">' + esc(v) + "</option>";
      }).join("");
      sel.value = values.indexOf(current) !== -1 ? current : "";
      return sel.value;
    };
    state.sizeFilter = fill("sizeFilter", sizes, "كل المقاسات", state.sizeFilter);
    state.colorFilter = fill("colorFilter", colors, "كل الألوان", state.colorFilter);
    $("priceFilter").value = state.priceFilter;
  }
  function priceInRange(p) {
    if (!state.priceFilter) return true;
    var price = Number(p.price) || 0;
    if (price <= 0) return false; // السعر لسه هيتأكد بالتليفون، فمش داخل أي نطاق
    if (state.priceFilter === "le500") return price <= 500;
    if (state.priceFilter === "500-800") return price > 500 && price <= 800;
    if (state.priceFilter === "gt800") return price > 800;
    return true;
  }
  /* ---------- تسوق حسب المناسبة وطقم الإخوات ----------
     تصنيف تلقائي من الاسم والوصف والقسم بقواعد كلمات واضحة:
     العيد: عيد/أعياد/مناسبات/استراس — الخروجات: خروج/خروجات/زيارات
     البيت والنوم: بيجام/نوم/للبيت/ترنج — المدرسة: مدرس، أو قطعة عملية
     يومية (ميلتون/هودي/سويت شيرت/جاكيت) بمقاس 6 وطالع. */
  var OCCASIONS = [
    { key: "eid", label: "للعيد", words: ["عيد", "أعياد", "مناسبات", "استراس"] },
    { key: "out", label: "للخروجات", words: ["خروج", "خروجات", "زيارات"] },
    { key: "home", label: "للبيت والنوم", words: ["بيجام", "نوم", "للبيت", "بيت شيك", "ترنج"] },
    { key: "school", label: "للمدرسة", words: ["مدرس"] }
  ];
  function productText(p) {
    return (p.name || "") + " " + (p.description || "") + " " + (p.category || "");
  }
  function matchesOccasion(p, key) {
    if (!key) return true;
    var text = productText(p);
    if (key === "school") {
      if (text.indexOf("مدرس") !== -1) return true;
      var practical = ["ميلتون", "هودي", "سويت شيرت", "جاكيت"].some(function (w) {
        return (p.name || "").indexOf(w) !== -1;
      });
      var maxSize = Math.max.apply(null, (p.sizes || []).map(function (s) {
        return parseFloat(s) || 0;
      }).concat([0]));
      return practical && maxSize >= 6;
    }
    var occ = OCCASIONS.filter(function (o) { return o.key === key; })[0];
    return !!occ && occ.words.some(function (w) { return text.indexOf(w) !== -1; });
  }
  function renderOccasions() {
    var box = $("occasionChips"); if (!box) return;
    box.innerHTML = OCCASIONS.map(function (o) {
      var n = state.products.filter(function (p) { return matchesOccasion(p, o.key); }).length;
      return '<button type="button" class="chip' + (state.occasion === o.key ? " active" : "") +
        '" data-occasion="' + o.key + '">' + o.label +
        '<span class="chip-count">' + n + "</span></button>";
    }).join("");
    Array.prototype.forEach.call(box.children, function (btn) {
      btn.addEventListener("click", function () {
        state.occasion = state.occasion === btn.dataset.occasion ? "" : btn.dataset.occasion;
        renderOccasions(); renderGrid();
        var target = $("products");
        if (target && state.occasion) target.scrollIntoView({ behavior: "smooth" });
      });
    });
  }
  function isSibling(p) {
    if (productText(p).indexOf("كابلز") !== -1) return true;
    return (p.colors || []).length >= 2 && (p.sizes || []).length >= 4;
  }
  function renderSiblings() {
    var box = $("siblingsSection"), row = $("siblingsRow");
    if (!box || !row) return;
    var items = state.products.filter(isSibling).sort(function (x, y) {
      var cx = productText(x).indexOf("كابلز") !== -1 ? 0 : 1;
      var cy = productText(y).indexOf("كابلز") !== -1 ? 0 : 1;
      return cx - cy;
    }).slice(0, 12);
    box.classList.toggle("hidden", !items.length);
    row.innerHTML = items.map(function (p) {
      var reason = productText(p).indexOf("كابلز") !== -1
        ? "كابلز بناتي وأولادي"
        : (p.colors || []).length + " ألوان · مقاسات " + (p.sizes || []).join(" · ");
      return '<article class="recent-card">' + favBtnHTML(p, "fav-sm") +
        '<div class="recent-thumb" data-open="' + esc(p.id) + '">' +
        '<img src="' + esc(p.image || "assets/placeholder.svg") + '" alt="' + esc(p.name) +
        '" loading="lazy" onerror="this.src=\'assets/placeholder.svg\'">' +
        (isAvailable(p) ? "" : '<span class="soldout soldout-sm">نفد مؤقتًا</span>') + "</div>" +
        '<h3 data-open="' + esc(p.id) + '">' + esc(p.name) + "</h3>" +
        '<span class="sibling-reason">' + esc(reason) + "</span>" +
        '<span class="recent-price">' + displayMoney(p.price) + "</span></article>";
    }).join("");
    bindCards(row);
  }

  function visibleProducts() {
    var list = state.products.filter(function (p) {
      var inCat = state.category === "الكل" || p.category === state.category ||
        (state.category === "__fav" && isFav(p.id));
      var q = state.search.trim();
      var inSearch = !q || (p.name + " " + (p.category || "") + " " + (p.description || "")).indexOf(q) !== -1;
      var inSize = !state.sizeFilter ||
        (p.sizes || []).map(String).indexOf(state.sizeFilter) !== -1;
      var inColor = !state.colorFilter ||
        (p.colors || []).map(String).indexOf(state.colorFilter) !== -1;
      return inCat && inSearch && inSize && inColor && priceInRange(p) && matchesOccasion(p, state.occasion);
    });
    if (state.sort === "price-asc") list.sort(function (a, b) { return a.price - b.price; });
    else if (state.sort === "price-desc") list.sort(function (a, b) { return b.price - a.price; });
    else if (state.sort === "discount") list.sort(function (a, b) { return discountPct(b) - discountPct(a); });
    else if (state.sort === "views") list.sort(function (a, b) {
      return (Number(state.views[String(b.id)]) || 0) - (Number(state.views[String(a.id)]) || 0);
    });
    else list.sort(function (a, b) { return (b.featured ? 1 : 0) - (a.featured ? 1 : 0); });
    return list;
  }
  function filtersActive() {
    return state.category !== "الكل" || !!state.search.trim() || !!state.sizeFilter ||
      !!state.colorFilter || !!state.priceFilter || !!state.occasion || state.sort !== "default";
  }
  function clearFilters() {
    state.category = "الكل"; state.search = ""; state.sort = "default";
    state.sizeFilter = ""; state.colorFilter = ""; state.priceFilter = ""; state.occasion = "";
    $("searchInput").value = ""; $("sortSelect").value = "default";
    hideSearchSuggestions();
    renderOccasions();
    renderAll();
  }

  function cardHTML(p) {
    var pct = discountPct(p), avail = isAvailable(p);
    var badges = "";
    if (p.featured) badges += '<span class="badge-chip badge-featured">مميز</span>';
    if (isNewProduct(p)) badges += '<span class="badge-chip badge-new">جديد</span>';
    if (pct) badges += '<span class="badge-chip badge-discount">خصم ' + pct + "٪</span>";
    else if (flashActive() && Number(p.price) > 0)
      badges += '<span class="badge-chip badge-discount">خصم بالكوبون</span>';
    var favOld = Number(state.favPrices[String(p.id)]) || 0;
    var priceDrop = isFav(p.id) && favOld > 0 && Number(p.price) > 0 && Number(p.price) < favOld;
    var selSize = state.cardSel[String(p.id)] || "";
    var sizeBtns = (p.sizes && p.sizes.length)
      ? '<div class="card-sizes" aria-label="اختاري المقاس">' + p.sizes.map(function (s) {
          return '<button type="button" class="card-size' + (String(s) === selSize ? " on" : "") +
            '" data-card-size="' + esc(p.id) + '" data-size="' + esc(s) + '"' +
            (avail ? "" : " disabled") + ">" + esc(s) + "</button>";
        }).join("") + "</div>" +
        (p.colors && p.colors.length
          ? '<div class="card-color-note">الإضافة السريعة باللون الافتراضي: ' + esc(p.colors[0]) +
            " — غيّري اللون من صفحة المنتج</div>" : "")
      : "";
    return '<article class="card">' +
      '<div class="thumb" data-open="' + esc(p.id) + '">' +
        '<img src="' + esc(p.image || "assets/placeholder.svg") + '" alt="' + esc(p.name) + '" loading="lazy" onerror="this.src=\'assets/placeholder.svg\'">' +
        (badges ? '<span class="badge-stack">' + badges + "</span>" : "") +
        (productImages(p).length > 1 ? '<span class="photo-count">' + productImages(p).length + ' صور</span>' : "") +
        (avail ? "" : '<span class="soldout">نفد مؤقتًا</span>') +
        favBtnHTML(p) + compareBtnHTML(p) +
        '<button type="button" class="quick-btn" data-quick="' + esc(p.id) + '">معاينة سريعة</button>' +
      "</div>" +
      '<div class="body">' +
        '<span class="cat">' + esc(p.category || "") + "</span>" +
        '<h3 data-open="' + esc(p.id) + '">' + esc(p.name) + "</h3>" +
        (p.code ? '<button type="button" class="copy-code-btn" data-copy-code="' + esc(p.id) +
          '">الكود: <b dir="ltr">' + esc(p.code) + "</b> — انسخيه</button>" : "") +
        sizeBtns +
        (priceDrop ? '<div class="price-drop">سعره نزل عن وقت ما ضفتيه للمفضلة: كان ' +
          money(favOld) + " وبقى " + money(p.price) + "</div>" : "") +
        '<div class="price-row"><span class="price">' + displayMoney(p.price) + "</span>" +
        (pct ? '<span class="old-price">' + displayMoney(p.oldPrice) + "</span>" : "") + "</div>" +
        '<button type="button" class="add-btn quick-add-btn" data-quick-add="' + esc(p.id) + '"' +
          (avail && (!(p.sizes && p.sizes.length) || selSize) ? "" : " disabled") + ">" +
          (avail ? ((p.sizes && p.sizes.length) && !selSize ? "اختاري مقاس للإضافة السريعة" : "أضيفي للسلة بسرعة") : "نفد مؤقتًا") +
        "</button>" +
        '<button type="button" class="add-btn" data-open="' + esc(p.id) + '"' + (avail ? "" : " disabled") + ">" +
          (avail ? "شوفي التفاصيل وكل الألوان" : "نفد مؤقتًا") + "</button>" +
      "</div></article>";
  }

  function renderGrid() {
    var list = visibleProducts();
    $("resultsCount").textContent = list.length
      ? "عرض " + list.length + " منتج" : "لا توجد نتائج";
    $("clearFiltersBtn").classList.toggle("hidden", !filtersActive());
    $("productGrid").innerHTML = list.length
      ? list.map(cardHTML).join("")
      : (state.category === "__fav" && !state.search.trim()
          ? '<div class="empty">لسه مفيش منتجات في المفضلة.<br>دوسي على القلب اللي على أي منتج يعجبك وهيتحفظ هنا.</div>'
          : '<div class="empty">لا توجد منتجات مطابقة لاختياراتك حاليًا.<br>جرّبي تعديل الفلاتر أو دوسي «مسح الفلاتر».</div>');
    bindCards($("productGrid"));
  }
  function renderCatCounts() {
    Array.prototype.forEach.call(document.querySelectorAll("[data-cat-count]"), function (el) {
      var n = state.products.filter(function (p) { return p.category === el.dataset.catCount; }).length;
      el.textContent = n ? n + " منتج" : "";
    });
  }
  var deepLinkDone = false;
  function maybeOpenDeepLink() {
    if (deepLinkDone || !state.products.length) return;
    deepLinkDone = true;
    try {
      var pid = new URLSearchParams(location.search).get("p");
      if (pid) openProduct(pid);
    } catch (e) {}
  }
  function renderNew() {
    var box = $("newSection"), row = $("newRow");
    if (!box || !row) return;
    var items = state.products.slice(-8).reverse();
    box.classList.toggle("hidden", !items.length);
    row.innerHTML = items.map(function (p) {
      return '<article class="recent-card">' + favBtnHTML(p, "fav-sm") +
        (p.featured ? '<span class="featured-badge featured-sm">مميز</span>' : "") +
        '<div class="recent-thumb" data-open="' + esc(p.id) + '">' +
        '<img src="' + esc(p.image || "assets/placeholder.svg") + '" alt="' + esc(p.name) +
        '" loading="lazy" onerror="this.src=\'assets/placeholder.svg\'">' +
        (isAvailable(p) ? "" : '<span class="soldout soldout-sm">نفد مؤقتًا</span>') + "</div>" +
        '<h3 data-open="' + esc(p.id) + '">' + esc(p.name) + "</h3>" +
        '<span class="recent-price">' + displayMoney(p.price) + "</span></article>";
    }).join("");
    bindCards(row);
  }
  function renderAll() {
    startHeroShowcase(); renderChips(); renderFilters(); renderGrid(); renderCart();
    initFavPrices();
    renderCatCounts(); renderNew(); renderRecent(); renderLookbook(); renderCompareBar(); renderOccasions(); renderSiblings(); renderOffers(); renderDaily(); maybeOpenDeepLink(); maybeRestoreSharedCart();
  }
  function productLink(id) {
    var base = location.origin && location.origin !== "null"
      ? location.origin + location.pathname
      : location.href.split(/[?#]/)[0];
    return base + "?p=" + encodeURIComponent(id);
  }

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
    try {
      var u = new URL(location.href);
      if (u.searchParams.has("p")) { u.searchParams.delete("p"); history.replaceState(null, "", u); }
    } catch (e) {}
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
    img.classList.remove("zooming"); img.style.transformOrigin = "50% 50%";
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
    $("detailPrice").textContent = displayMoney(p.price);
    var old = $("detailOldPrice");
    if (discountPct(p)) { old.textContent = displayMoney(p.oldPrice); old.classList.remove("hidden"); }
    else old.classList.add("hidden");
    $("detailDesc").textContent = p.description || "";
    var stockEl = $("detailStock"), avail = isAvailable(p);
    if (!avail) { stockEl.textContent = "نفد مؤقتًا — دوسي «نبهني لما يتوفر» وهنساعدك"; stockEl.className = "stock-note low"; }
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
    recordRecent(p.id);
    recordView(p.id);
    $("detailCode").textContent = p.code || "";
    $("detailCopyCodeBtn").classList.toggle("hidden", !p.code);
    updateShipCalc();
    syncFavUI();
    renderSimilar(p);
    try { history.replaceState(null, "", productLink(p.id)); } catch (e) {}
    $("addToCartBtn").disabled = !avail;
    $("addToCartBtn").textContent = !avail ? "نفد مؤقتًا" : (Number(p.price) > 0 ? "أضيفي إلى السلة — " + displayMoney(p.price) : "اطلبي الآن — السعر عند التأكيد بالتليفون");
    $("notifyBtn").classList.toggle("hidden", avail);
    $("detailWhatsappBtn").classList.toggle("hidden", !avail || !whatsappNumber());
    $("reserveBtn").classList.toggle("hidden", !avail || !whatsappNumber());
    renderSizeNotify(p);
    openSheet("productSheet");
    trackEvent("view_item", "ViewContent", p, Number(p.price) || 0);
  }

  function renderSimilar(p) {
    var box = $("similarSection"), grid = $("similarGrid");
    var list = state.products.filter(function (x) {
      return String(x.id) !== String(p.id) && x.category === p.category;
    }).sort(function (a, b) { return (isAvailable(b) ? 1 : 0) - (isAvailable(a) ? 1 : 0); }).slice(0, 4);
    box.classList.toggle("hidden", !list.length);
    grid.innerHTML = list.map(cardHTML).join("");
    bindCards(grid);
  }
  function shareCurrent() {
    var p = state.current; if (!p) return;
    var url = productLink(p.id);
    var text = p.name + " — " + money(p.price) + " | Rokia Store — ملابس أطفال، والدفع عند الاستلام";
    if (navigator.share) {
      navigator.share({ title: p.name + " | Rokia Store", text: text, url: url }).catch(function () {});
      return;
    }
    var done = function () { toast("اتنسخ رابط المنتج — ابعتيه لأي حد"); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(done).catch(function () { toast(url); });
    } else {
      var ta = document.createElement("textarea");
      ta.value = url; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); done(); } catch (e) { toast(url); }
      ta.remove();
    }
  }
  function whatsappNumber() { return String(CFG.whatsappNumber || "").replace(/[^\d]/g, ""); }
  function orderWhatsappDetail() {
    var p = state.current, num = whatsappNumber();
    if (!p || !num) return;
    bumpStat("whatsapp", p.id);
    var lines = ["أهلًا Rokia Store، عاوزة أطلب المنتج ده:",
      "المنتج: " + p.name];
    if (p.code) lines.push("الكود: " + p.code);
    if (state.selSize) lines.push("المقاس: " + state.selSize);
    if (state.selColor) lines.push("اللون: " + state.selColor);
    lines.push("العدد: " + state.qty);
    lines.push("السعر: " + money(p.price));
    lines.push("رابط المنتج: " + productLink(p.id));
    window.open("https://wa.me/" + num + "?text=" + encodeURIComponent(lines.join("\n")), "_blank");
  }


  function notifyWhenAvailable() {
    var p = state.current; if (!p) return;
    var num = whatsappNumber();
    if (num) {
      var lines = ["أهلًا Rokia Store، المنتج ده نفد مؤقتًا وعاوزة تنبيه لما يتوفر:",
        "المنتج: " + p.name];
      if (p.code) lines.push("الكود: " + p.code);
      if (state.selSize) lines.push("المقاس: " + state.selSize);
      if (state.selColor) lines.push("اللون: " + state.selColor);
      lines.push("رابط المنتج: " + productLink(p.id));
      window.open("https://wa.me/" + num + "?text=" + encodeURIComponent(lines.join("\n")), "_blank");
    } else {
      toast("المنتج نفد مؤقتًا — تابعي المتجر، وهنعلن أول ما يرجع تاني");
    }
  }

  /* حجز 24 ساعة وتنبيه توفر مقاس — برسالة واتساب جاهزة */
  function reserveCurrent() {
    var p = state.current, num = whatsappNumber();
    if (!p || !num) return;
    bumpStat("whatsapp", p.id);
    var lines = ["أهلًا Rokia Store، عاوزة أحجز المنتج ده 24 ساعة:",
      "المنتج: " + p.name];
    if (p.code) lines.push("الكود: " + p.code);
    if (state.selSize) lines.push("المقاس: " + state.selSize);
    if (state.selColor) lines.push("اللون: " + state.selColor);
    lines.push("السعر: " + money(p.price));
    lines.push("رابط المنتج: " + productLink(p.id));
    window.open("https://wa.me/" + num + "?text=" + encodeURIComponent(lines.join("\n")), "_blank");
  }
  var STANDARD_SIZES = ["1", "2", "3", "4", "5", "6", "8", "10", "12", "14", "16", "18", "20"];
  function renderSizeNotify(p) {
    var row = $("sizeNotifyRow"), sel = $("sizeNotifySelect");
    if (!row || !sel) return;
    var have = (p.sizes || []).map(String);
    var missing = have.length
      ? STANDARD_SIZES.filter(function (s) { return have.indexOf(s) === -1; }) : [];
    row.classList.toggle("hidden", !missing.length || !whatsappNumber());
    sel.innerHTML = missing.map(function (s) {
      return '<option value="' + s + '">مقاس ' + s + "</option>";
    }).join("");
  }
  function notifySizeAvailable() {
    var p = state.current, num = whatsappNumber();
    if (!p || !num) return;
    var size = $("sizeNotifySelect").value;
    var lines = ["أهلًا Rokia Store، عاوزة تنبيه لو المقاس ده اتوفر:",
      "المنتج: " + p.name];
    if (p.code) lines.push("الكود: " + p.code);
    lines.push("المقاس المطلوب: " + size);
    if (state.selColor) lines.push("اللون: " + state.selColor);
    lines.push("رابط المنتج: " + productLink(p.id));
    window.open("https://wa.me/" + num + "?text=" + encodeURIComponent(lines.join("\n")), "_blank");
  }


  /* ---------- إضافات: معاينة سريعة / عروض / منتج اليوم / موسم / إحصائيات محلية ----------
     كل الأرقام هنا محلية على الجهاز (مشاهدات وواتساب) أو من config.js،
     من غير أي ادعاء مبيعات أو عروض غير موجودة. */
  function productById(id) {
    return state.products.filter(function (x) { return String(x.id) === String(id); })[0] || null;
  }
  function flashActive() {
    var fs = CFG.flashSale || {};
    if (!fs.text || !fs.endsAt) return false;
    var end = new Date(fs.endsAt);
    return !isNaN(end) && end > new Date();
  }
  function isNewProduct(p) {
    var last = state.products.slice(-8);
    return last.some(function (x) { return String(x.id) === String(p.id); });
  }
  function copyText(text, doneMsg) {
    var done = function () { toast(doneMsg); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(function () { toast(text); });
    } else {
      var ta = document.createElement("textarea");
      ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); done(); } catch (e) { toast(text); }
      ta.remove();
    }
  }
  function copyProductCode(id) {
    var p = productById(id);
    if (!p || !p.code) { toast("المنتج ده مالوش كود"); return; }
    copyText(String(p.code), "اتنسخ كود المنتج " + p.code);
  }
  function bumpStat(kind, id) {
    var stats = loadJSON("clothing_stats", { views: {}, whatsapp: {} });
    if (!stats.views) stats.views = {};
    if (!stats.whatsapp) stats.whatsapp = {};
    stats[kind][String(id)] = (Number(stats[kind][String(id)]) || 0) + 1;
    saveJSON("clothing_stats", stats);
  }
  function recordView(id) {
    state.views[String(id)] = (Number(state.views[String(id)]) || 0) + 1;
    saveJSON("clothing_views", state.views);
    bumpStat("views", id);
  }
  function addProductToCart(p, size, color, qty, openAfter) {
    if (!p) return false;
    if (!isAvailable(p)) { toast("المنتج نفد مؤقتًا"); return false; }
    var item = { id: p.id, name: p.name, price: Number(p.price), image: p.image || "",
                 size: size || "", color: color || "", qty: qty || 1 };
    if (p.stock != null && Number(p.stock) > 0) {
      var already = state.cart.filter(function (x) { return String(x.id) === String(p.id); })
        .reduce(function (s, x) { return s + x.qty; }, 0);
      if (already + item.qty > Number(p.stock)) {
        toast("المتاح من المنتج ده " + Number(p.stock) + " بس");
        return false;
      }
    }
    var found = state.cart.filter(function (x) { return cartKey(x) === cartKey(item); })[0];
    if (found) found.qty += item.qty; else state.cart.push(item);
    saveJSON("clothing_cart", state.cart);
    trackEvent("add_to_cart", "AddToCart", p, (Number(p.price) || 0) * item.qty);
    renderCart();
    toast("اتضاف للسلة" + (item.size ? " — مقاس " + item.size : "") +
      (item.color ? "، لون " + item.color : ""));
    if (openAfter) setTimeout(openCart, 350);
    return true;
  }

  /* معاينة سريعة من الكارت */
  var quickState = { id: null, size: "", color: "" };
  function openQuickView(id) {
    var p = productById(id);
    if (!p) return;
    recordView(p.id);
    quickState = { id: p.id, size: (p.sizes && p.sizes[0]) || "",
                   color: (p.colors && p.colors[0]) || "" };
    var avail = isAvailable(p);
    var draw = function () {
      var sizeOpts = (p.sizes && p.sizes.length)
        ? '<div class="opt-label">المقاس</div><div class="opts">' + p.sizes.map(function (s) {
            return '<button type="button" class="opt' + (String(s) === String(quickState.size) ? " active" : "") +
              '" data-qsize="' + esc(s) + '">' + esc(s) + "</button>";
          }).join("") + "</div>" : "";
      var colorOpts = (p.colors && p.colors.length)
        ? '<div class="opt-label">اللون</div><div class="opts">' + p.colors.map(function (c) {
            return '<button type="button" class="opt' + (String(c) === String(quickState.color) ? " active" : "") +
              '" data-qcolor="' + esc(c) + '">' + esc(c) + "</button>";
          }).join("") + "</div>" : "";
      $("quickBody").innerHTML =
        '<div class="quick-layout">' +
          '<img class="quick-img" src="' + esc(p.image || "assets/placeholder.svg") + '" alt="' +
            esc(p.name) + '" onerror="this.src=\'assets/placeholder.svg\'">' +
          '<div class="quick-info">' +
            '<span class="cat">' + esc(p.category || "") + "</span>" +
            "<h3>" + esc(p.name) + "</h3>" +
            (p.code ? '<button type="button" class="copy-code-btn" id="quickCopyCode">الكود: <b dir="ltr">' +
              esc(p.code) + "</b> — انسخيه</button>" : "") +
            '<div class="price-row"><span class="price">' + displayMoney(p.price) + "</span>" +
            (discountPct(p) ? '<span class="old-price">' + displayMoney(p.oldPrice) + "</span>" : "") + "</div>" +
            sizeOpts + colorOpts +
            '<button type="button" class="primary" id="quickAddBtn"' + (avail ? "" : " disabled") + ">" +
              (avail ? "أضيفي إلى السلة" : "نفد مؤقتًا") + "</button>" +
            '<button type="button" class="secondary" id="quickFullBtn">شوفي كل الصور والتفاصيل</button>' +
          "</div></div>";
      Array.prototype.forEach.call($("quickBody").querySelectorAll("[data-qsize]"), function (b) {
        b.addEventListener("click", function () { quickState.size = b.dataset.qsize; draw(); });
      });
      Array.prototype.forEach.call($("quickBody").querySelectorAll("[data-qcolor]"), function (b) {
        b.addEventListener("click", function () { quickState.color = b.dataset.qcolor; draw(); });
      });
      if ($("quickCopyCode")) $("quickCopyCode").addEventListener("click", function () {
        copyProductCode(p.id);
      });
      $("quickAddBtn").addEventListener("click", function () {
        if (addProductToCart(p, quickState.size, quickState.color, 1, true)) closeQuickView();
      });
      $("quickFullBtn").addEventListener("click", function () {
        closeQuickView(); openProduct(p.id);
      });
    };
    draw();
    $("quickModal").classList.remove("hidden");
    document.body.style.overflow = "hidden";
  }
  function closeQuickView() {
    $("quickModal").classList.add("hidden");
    if (!$("productSheet").classList.contains("open") && !$("cartSheet").classList.contains("open"))
      document.body.style.overflow = "";
  }

  /* قسم العروض */
  function couponDesc(c) {
    if (c.type === "freeship") return "شحن مجاني";
    if (c.type === "percent") return "خصم " + Number(c.value || 0) + "٪";
    return "خصم " + money(c.value);
  }
  function couponIsActive(c) {
    if (!c || !c.code) return false;
    return !couponProblem(c, Number.MAX_SAFE_INTEGER);
  }
  function renderOffers() {
    var grid = $("offersGrid");
    if (!grid) return;
    var cards = "";
    if (flashActive()) {
      cards += '<article class="offer-card offer-flash"><span class="offer-tag">عرض فلاش</span>' +
        "<h3>" + esc(CFG.flashSale.text) + "</h3>" +
        "<p>استخدمي الكود في سلة الشراء والخصم هيظهر في الملخص على طول.</p>" +
        '<div class="offer-actions"><button type="button" class="primary" data-offer-apply="FLASH15">فعّلي FLASH15</button>' +
        '<button type="button" class="secondary" data-offer-copy="FLASH15">انسخي الكود</button></div></article>';
    }
    if (wheelPrizes().length) {
      cards += '<article class="offer-card offer-wheel"><span class="offer-tag">عجلة الحظ</span>' +
        "<h3>لفّي العجلة وجرّبي حظك</h3>" +
        "<p>مرة واحدة لكل جهاز، والجوائز خصم 5٪ أو 10٪ أو شحن مجاني.</p>" +
        '<div class="offer-actions"><button type="button" class="primary" id="offersWheelBtn">افتحي عجلة الحظ</button></div></article>';
    }
    /* الكوبونات العامة بس (public: true) هي اللي تظهر هنا؛
       أكواد جوائز العجلة مخفية لكنها شغالة في السلة لمن كسبتها. */
    couponDefs().filter(function (c) { return c.public === true && couponIsActive(c); }).forEach(function (c) {
      if (String(c.code).toUpperCase() === "FLASH15" && flashActive()) return;
      cards += '<article class="offer-card"><span class="offer-tag">كوبون</span>' +
        "<h3>" + esc(couponDesc(c)) + ' بكود <b dir="ltr">' + esc(c.code) + "</b></h3>" +
        (c.minSubtotal ? "<p>بيشتغل على طلبات من " + money(c.minSubtotal) + " وطالع.</p>" : "<p>فعّليه في سلة الشراء قبل تأكيد الطلب.</p>") +
        '<div class="offer-actions"><button type="button" class="primary" data-offer-apply="' + esc(c.code) +
        '">فعّليه في السلة</button>' +
        '<button type="button" class="secondary" data-offer-copy="' + esc(c.code) + '">انسخي الكود</button></div></article>';
    });
    grid.innerHTML = cards ||
      '<p class="empty">مفيش عروض شغالة دلوقتي — تابعينا، العروض بتتجدد على طول.</p>';
    Array.prototype.forEach.call(grid.querySelectorAll("[data-offer-apply]"), function (b) {
      b.addEventListener("click", function () {
        state.couponCode = String(b.dataset.offerApply).toUpperCase();
        saveJSON("clothing_coupon", state.couponCode);
        renderCart();
        toast("اتفعّل الكود " + state.couponCode + " — هيظهر في سلة الشراء");
        openCart();
      });
    });
    Array.prototype.forEach.call(grid.querySelectorAll("[data-offer-copy]"), function (b) {
      b.addEventListener("click", function () {
        copyText(String(b.dataset.offerCopy), "اتنسخ الكود " + b.dataset.offerCopy);
      });
    });
    var wb = $("offersWheelBtn");
    if (wb) wb.addEventListener("click", function () {
      var fab = $("wheelFab");
      if (fab) fab.click();
    });
  }

  /* منتج اليوم: اختيار ثابت طول اليوم من منتجات بصور حقيقية وأسعار */
  function renderDaily() {
    var box = $("dailySection"), inner = $("dailyBox");
    if (!box || !inner) return;
    var eligible = state.products.filter(function (p) {
      return Number(p.price) > 0 && isAvailable(p) &&
        String(p.image || "").indexOf("data:") === 0;
    });
    if (!eligible.length) { box.classList.add("hidden"); return; }
    var now = new Date();
    var dayNum = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000);
    var p = eligible[((dayNum % eligible.length) + eligible.length) % eligible.length];
    box.classList.remove("hidden");
    inner.innerHTML =
      '<img class="daily-img" src="' + esc(p.image) + '" alt="' + esc(p.name) + '">' +
      '<div class="daily-info"><span class="offer-tag">منتج اليوم</span>' +
      "<h3>" + esc(p.name) + "</h3>" +
      (p.sizes && p.sizes.length
        ? '<p class="daily-sizes">المقاسات: <b>' + esc(p.sizes.join(" · ")) + "</b></p>" : "") +
      '<div class="price-row"><span class="price">' + displayMoney(p.price) + "</span>" +
      (discountPct(p) ? '<span class="old-price">' + displayMoney(p.oldPrice) + "</span>" : "") + "</div>" +
      '<button type="button" class="primary daily-go" data-daily-open="' + esc(p.id) + '">شوفي المنتج</button>' +
      '<button type="button" class="secondary daily-quick" data-daily-quick="' + esc(p.id) + '">معاينة سريعة</button>' +
      "</div>";
    inner.querySelector("[data-daily-open]").addEventListener("click", function () {
      openProduct(p.id);
    });
    inner.querySelector("[data-daily-quick]").addEventListener("click", function () {
      openQuickView(p.id);
    });
  }

  /* بانر الموسم حسب الشهر */
  function renderSeason() {
    var banner = $("seasonBanner");
    if (!banner) return;
    var m = new Date().getMonth() + 1, title, text;
    if (m === 12 || m <= 2) {
      title = "تشكيلة الشتا وصلت";
      text = "قطع دافية ومريحة لأيام البرد، بمقاسات متنوعة والدفع عند الاستلام.";
    } else if (m <= 5) {
      title = "موسم الربيع والمناسبات";
      text = "أطقم أنيقة للخروجات والمناسبات، وهنأكد المقاس معاكي بالتليفون قبل الشحن.";
    } else if (m <= 8) {
      title = "تشكيلة الصيف";
      text = "خامات خفيفة ومريحة لأيام الصيف والخروجات.";
    } else {
      title = "موسم المدارس والخريف";
      text = "قطع عملية للمدرسة والخروجات اليومية بمقاسات واسعة.";
    }
    $("seasonTitle").textContent = title;
    $("seasonText").textContent = text;
    banner.classList.remove("hidden");
  }

  /* حاسبة الشحن في صفحة المنتج — أرقام config بس */
  function shippingFeeFor(gov) {
    return CFG.shippingFees && gov && CFG.shippingFees[gov] != null
      ? Number(CFG.shippingFees[gov]) : Number(CFG.defaultShippingFee || 0);
  }
  function updateShipCalc() {
    var sel = $("shipGovCalc"), out = $("shipCalcResult");
    if (!sel || !out) return;
    var p = state.current;
    if (!sel.value) {
      out.textContent = "اختاري المحافظة وهنحسبلك الشحن والإجمالي قبل ما تضيفي للسلة.";
      return;
    }
    var fee = shippingFeeFor(sel.value);
    if (!p || !(Number(p.price) > 0)) {
      out.textContent = "شحن " + sel.value + ": " + moneyOrFree(fee) +
        " — وسعر المنتج بيتأكد بالتليفون، فالإجمالي النهائي هيتأكد معاكي قبل الشحن.";
      return;
    }
    var subtotal = Number(p.price) * state.qty;
    out.textContent = "شحن " + sel.value + ": " + moneyOrFree(fee) +
      " — إجمالي " + state.qty + " قطعة بالشحن: " + money(subtotal + fee) +
      " (من غير أي كوبون، وبيتأكد بالتليفون قبل الشحن).";
  }

  function initFavPrices() {
    /* أسعار المفضلة القديمة: ثبّتي السعر الحالي نقطة بداية من غير تنبيه وهمي */
    var changed = false;
    state.favorites.forEach(function (id) {
      if (state.favPrices[String(id)] == null) {
        var p = productById(id);
        if (p && Number(p.price) > 0) { state.favPrices[String(id)] = Number(p.price); changed = true; }
      }
    });
    if (changed) saveJSON("clothing_fav_prices", state.favPrices);
  }
  function initExtras() {
    renderSeason();
    var sel = $("shipGovCalc");
    if (sel) {
      GOVERNORATES.forEach(function (g) {
        var o = document.createElement("option");
        o.value = g; o.textContent = g; sel.appendChild(o);
      });
      sel.addEventListener("change", updateShipCalc);
    }
    $("detailCopyCodeBtn").addEventListener("click", function () {
      if (state.current) copyProductCode(state.current.id);
    });
    $("quickClose").addEventListener("click", closeQuickView);
    $("quickModal").addEventListener("click", function (e) {
      if (e.target === $("quickModal")) closeQuickView();
    });
    var giftTo = $("giftToOther");
    if (giftTo) giftTo.addEventListener("change", function () {
      $("giftRecipientFields").classList.toggle("hidden", !giftTo.checked);
    });
    var catBtn = $("catalogShareBtn");
    if (catBtn) catBtn.addEventListener("click", function () {
      var base = location.origin + location.pathname.replace(/[^/]*$/, "");
      var msg = "كتالوج منتجات Rokia Store لملابس الأطفال — كل التشكيلة بصورها وأسعارها، والدفع عند الاستلام: " +
        base + "catalog.html";
      window.open("https://wa.me/?text=" + encodeURIComponent(msg), "_blank");
    });
  }

  /* ---------- عجلة الحظ ----------
     القطاعات في config.js (wheelPrizes) بقرار محمد: 8 قطاعات متساوية.
     مرجع الزوايا واحد في كل حاجة: 0 درجة عند المؤشر فوق، والزيادة
     مع اتجاه عقارب الساعة. القطاع i بيمتد من i*45 لـ (i+1)*45 ومركزه
     i*45+22.5. تدرّج conic-gradient الافتراضي بيبدأ من فوق ويلف مع
     عقارب الساعة، فممنوع إضافة from -90deg وإلا الألوان تتزاح عن النصوص.
     الفوز بيدي كود كوبون شغال في السلة، مرة واحدة لكل جهاز. */
  function wheelPrizes() {
    return (Array.isArray(CFG.wheelPrizes) ? CFG.wheelPrizes : [])
      .filter(function (x) { return x && x.label; });
  }
  function wheelPlayed() { return !!loadJSON("clothing_wheel", null); }
  function buildWheel() {
    var prizes = wheelPrizes(), disc = $("wheelDisc");
    if (!disc || !prizes.length) return;
    var seg = 360 / prizes.length, stops = [], labels = "", studs = "";
    prizes.forEach(function (x, i) {
      var from = i * seg, to = (i + 1) * seg, mid = from + seg / 2;
      stops.push((x.color || "#e9d8c8") + " " + from + "deg " + to + "deg");
      var rad = mid * Math.PI / 180;
      var lx = 50 + 33 * Math.sin(rad), ly = 50 - 33 * Math.cos(rad);
      labels += '<span class="wheel-label" style="left:' + lx.toFixed(2) +
        '%;top:' + ly.toFixed(2) + '%;color:' + (x.textColor || "#3a0818") +
        '">' + esc(x.label) + "</span>";
    });
    for (var s = 0; s < prizes.length * 2; s++) {
      var sRad = (s * seg / 2) * Math.PI / 180;
      studs += '<span class="wheel-stud" style="left:' +
        (50 + 46.2 * Math.sin(sRad)).toFixed(2) + '%;top:' +
        (50 - 46.2 * Math.cos(sRad)).toFixed(2) + '%"></span>';
    }
    disc.style.background =
      "repeating-conic-gradient(from -0.7deg, rgba(255,253,250,.95) 0deg 1.4deg," +
      " transparent 1.4deg " + seg + "deg)," +
      "conic-gradient(" + stops.join(", ") + ")";
    disc.innerHTML = studs + labels;
  }
  function showWheelResult(prize) {
    var box = $("wheelResult");
    if (!prize || !prize.code) {
      box.innerHTML = "<b>حظ أوفر المرة دي</b><p>تابعي المتجر، العروض بتتجدد على طول.</p>";
    } else {
      box.innerHTML = "<b>مبروك! كسبتي " + esc(prize.label) + "</b>" +
        '<p>كودك: <b class="wheel-code" dir="ltr">' + esc(prize.code) + "</b></p>" +
        '<div class="wheel-actions">' +
        '<button type="button" class="secondary wheel-copy" id="wheelCopyBtn">انسخي الكود</button>' +
        '<button type="button" class="primary wheel-apply" id="wheelApplyBtn">فعّليه في السلة</button></div>';
      $("wheelCopyBtn").addEventListener("click", function () {
        var done = function () { toast("اتنسخ الكود " + prize.code); };
        if (navigator.clipboard && navigator.clipboard.writeText)
          navigator.clipboard.writeText(prize.code).then(done).catch(function () { toast(prize.code); });
        else toast(prize.code);
      });
      $("wheelApplyBtn").addEventListener("click", function () {
        state.couponCode = String(prize.code).toUpperCase();
        saveJSON("clothing_coupon", state.couponCode);
        renderCart();
        $("wheelModal").classList.add("hidden");
        toast("اتفعّل الكود " + prize.code + " في السلة");
        openCart();
      });
    }
    box.classList.remove("hidden");
  }
  function initWheel() {
    var fab = $("wheelFab");
    if (!fab || !wheelPrizes().length) return;
    fab.classList.remove("hidden");
    buildWheel();
    var spinning = false;
    fab.addEventListener("click", function () {
      $("wheelModal").classList.remove("hidden");
      var played = loadJSON("clothing_wheel", null);
      $("wheelSpinBtn").disabled = !!played;
      $("wheelSpinBtn").textContent = played ? "اتلعبت" : "لفّي";
      if (played) {
        /* لو النتيجة المحفوظة فيها رقم القطاع، وقّف العجلة عليه عند المؤشر */
        var prizes = wheelPrizes(), disc = $("wheelDisc");
        if (disc && prizes.length && Number.isInteger(played.idx) &&
            played.idx >= 0 && played.idx < prizes.length) {
          var seg = 360 / prizes.length;
          disc.style.transition = "none";
          disc.style.transform = "rotate(" + (-(played.idx * seg + seg / 2)) + "deg)";
        }
        showWheelResult(played);
      }
    });
    $("wheelClose").addEventListener("click", function () {
      $("wheelModal").classList.add("hidden");
    });
    $("wheelModal").addEventListener("click", function (e) {
      if (e.target === $("wheelModal")) $("wheelModal").classList.add("hidden");
    });
    $("wheelSpinBtn").addEventListener("click", function () {
      if (spinning || wheelPlayed()) return;
      spinning = true;
      var prizes = wheelPrizes();
      var seg = 360 / prizes.length;
      /* اختيار قطاع فعلي بالتساوي — الاحتمال بعدد القطاعات */
      var idx = Math.floor(Math.random() * prizes.length);
      var center = idx * seg + seg / 2;
      /* انحراف بسيط عن مركز القطاع (±12 درجة) عشان الوقوف يبان طبيعي
         ويفضل المؤشر جوه القطاع المختار (نصف عرضه 22.5 درجة) */
      var jitter = (Math.random() * 2 - 1) * 12;
      /* نقطة أصلها عند زاوية a بتظهر بعد لف العجلة R عند a+R (مع عقارب
         الساعة من فوق). عشان مركز القطاع يقف عند المؤشر فوق:
         center + R ≡ jitter (mod 360) فتكون R = 2160 - center + jitter،
         والزاوية الأصلية اللي عند المؤشر = center - jitter، وهي جوه
         القطاع idx دايمًا لأن |jitter| أصغر من نصف عرض القطاع. */
      var rotation = 360 * 6 - center + jitter;
      var disc = $("wheelDisc");
      disc.style.transition = "transform 4.2s cubic-bezier(.12,.8,.08,1)";
      disc.style.transform = "rotate(" + rotation + "deg)";
      $("wheelSpinBtn").disabled = true;
      setTimeout(function () {
        spinning = false;
        saveJSON("clothing_wheel",
          { idx: idx, label: prizes[idx].label, code: prizes[idx].code || "" });
        $("wheelSpinBtn").textContent = "اتلعبت";
        showWheelResult(prizes[idx]);
      }, 4400);
    });
  }

  /* ---------- بحث ذكي: اقتراحات أثناء الكتابة ---------- */
  var suggestionItems = [], suggestionIndex = -1;
  function normalizeSearch(s) {
    return String(s || "").toLowerCase()
      .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
      .replace(/[إأآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي")
      .replace(/\s+/g, " ").trim();
  }
  function hideSearchSuggestions() {
    var box = $("searchSuggestions"); if (!box) return;
    box.classList.add("hidden"); box.innerHTML = "";
    suggestionItems = []; suggestionIndex = -1;
    var input = $("searchInput");
    if (input) input.setAttribute("aria-expanded", "false");
  }
  function renderSearchSuggestions() {
    var input = $("searchInput"), box = $("searchSuggestions");
    if (!input || !box) return;
    var q = normalizeSearch(input.value);
    if (q.length < 2 || !state.products.length) { hideSearchSuggestions(); return; }
    var words = q.split(" ");
    suggestionItems = state.products.map(function (p) {
      var name = normalizeSearch(p.name), cat = normalizeSearch(p.category), code = normalizeSearch(p.code);
      var hay = name + " " + cat + " " + code;
      if (!words.every(function (w) { return hay.indexOf(w) !== -1; })) return null;
      var score = (name.indexOf(q) === 0 ? 0 : name.indexOf(q) !== -1 ? 1 : 2);
      return { p: p, score: score };
    }).filter(Boolean).sort(function (a, b) { return a.score - b.score; })
      .slice(0, 6).map(function (x) { return x.p; });
    if (!suggestionItems.length) { hideSearchSuggestions(); return; }
    suggestionIndex = -1;
    box.innerHTML = suggestionItems.map(function (p, i) {
      return '<button type="button" class="search-suggestion" role="option" aria-selected="false" data-suggest="' + i + '">' +
        '<img src="' + esc(p.image || "assets/placeholder.svg") + '" alt="" loading="lazy" onerror="this.src=\'assets/placeholder.svg\'">' +
        '<span class="suggestion-main"><b>' + esc(p.name) + '</b><small>' + esc(p.category || "") +
        (isAvailable(p) ? "" : " — نفد مؤقتًا") + '</small></span>' +
        '<span class="suggestion-price">' + displayMoney(p.price) + '</span></button>';
    }).join("");
    box.classList.remove("hidden");
    input.setAttribute("aria-expanded", "true");
    Array.prototype.forEach.call(box.querySelectorAll("[data-suggest]"), function (btn) {
      btn.addEventListener("mousedown", function (e) {
        e.preventDefault();
        pickSuggestion(Number(btn.dataset.suggest));
      });
    });
  }
  function highlightSuggestion() {
    var box = $("searchSuggestions"); if (!box) return;
    Array.prototype.forEach.call(box.querySelectorAll("[data-suggest]"), function (btn, i) {
      var on = i === suggestionIndex;
      btn.classList.toggle("active", on);
      btn.setAttribute("aria-selected", on ? "true" : "false");
      if (on && btn.scrollIntoView) btn.scrollIntoView({ block: "nearest" });
    });
  }
  function pickSuggestion(i) {
    var p = suggestionItems[i]; if (!p) return;
    $("searchInput").value = p.name;
    state.search = p.name;
    hideSearchSuggestions();
    renderGrid();
    openProduct(p.id);
  }

  /* ---------- طباعة / حفظ ملخص الطلب ---------- */
  var lastOrderSummary = null;
  function printOrderSummary() {
    if (!lastOrderSummary) { toast("ملخص الطلب هيظهر هنا بعد إتمام الطلب"); return; }
    var o = lastOrderSummary.order, code = lastOrderSummary.code, c = o.customer || {};
    var rows = (o.items || []).map(function (i) {
      var meta = [i.size ? "مقاس " + i.size : "", i.color ? "لون " + i.color : ""].filter(Boolean).join(" — ");
      return "<tr><td><b>" + esc(i.name) + "</b>" + (meta ? "<br><small>" + esc(meta) + "</small>" : "") +
        "</td><td>" + esc(i.qty) + "</td><td>" + esc(money(i.price)) + "</td><td>" + esc(money(i.lineTotal)) + "</td></tr>";
    }).join("");
    var extra = "";
    if (o.discount > 0) extra += '<div class="print-line"><span>خصم الكوبون' + (o.coupon ? " (" + esc(o.coupon.code) + ")" : "") + '</span><b>− ' + esc(money(o.discount)) + "</b></div>";
    if (o.bundle && o.bundle.discount > 0) extra += '<div class="print-line"><span>' + esc(o.bundle.label || "خصم الحزمة") + " (" + esc(o.bundle.pieces) + ' قطع)</span><b>− ' + esc(money(o.bundle.discount)) + "</b></div>";
    if (o.giftWrap && o.giftWrap.selected) extra += '<div class="print-line"><span>تغليف هدية + كارت إهداء</span><b>' + esc(moneyOrFree(o.giftWrap.fee)) + "</b></div>" +
      (o.giftWrap.cardText ? '<p class="print-note">نص الكارت: ' + esc(o.giftWrap.cardText) + "</p>" : "");
    if (o.giftRecipient && o.giftRecipient.selected) {
      extra += '<div class="print-line"><span>هدية لمستلم تاني</span><b>' +
        esc(o.giftRecipient.name) + ' — <span dir="ltr">' + esc(o.giftRecipient.phone) + "</span></b></div>" +
        (o.giftRecipient.message ? '<p class="print-note">رسالة الهدية: ' + esc(o.giftRecipient.message) + "</p>" : "") +
        (o.giftRecipient.hidePrice ? '<p class="print-note">السعر مخفي عن المستلم — الملخص ده نسخة المشتري بس.</p>' : "");
    }
    var dateText = "";
    try { dateText = new Date(o.createdAt).toLocaleString("ar-EG"); } catch (e) {}
    $("printOrder").innerHTML =
      '<div class="print-card"><img class="print-logo" src="assets/logo.svg?v=3" alt="Rokia Store">' +
      "<h1>ملخص الطلب</h1>" +
      '<p class="print-code">كود الطلب: <b dir="ltr">' + esc(code) + "</b>" + (dateText ? " — " + esc(dateText) : "") + "</p>" +
      '<div class="print-customer"><h2>بيانات العميل</h2>' +
      "<p><b>الاسم:</b> " + esc(c.name || "") + "</p>" +
      '<p><b>الموبايل:</b> <span dir="ltr">' + esc(c.phone || "") + "</span></p>" +
      "<p><b>العنوان:</b> " + esc([c.governorate, c.city, c.address].filter(Boolean).join(" — ")) + "</p>" +
      (c.notes ? "<p><b>ملاحظات:</b> " + esc(c.notes) + "</p>" : "") + "</div>" +
      '<table class="print-table"><thead><tr><th>المنتج</th><th>العدد</th><th>السعر</th><th>الإجمالي</th></tr></thead><tbody>' + rows + "</tbody></table>" +
      '<div class="print-totals">' +
      '<div class="print-line"><span>المجموع</span><b>' + esc(money(o.subtotal)) + "</b></div>" + extra +
      '<div class="print-line"><span>الشحن</span><b>' + esc(moneyOrFree(o.shipping)) + "</b></div>" +
      '<div class="print-line print-grand"><span>الإجمالي عند الاستلام</span><b>' + esc(money(o.total)) + "</b></div></div>" +
      '<p class="print-note">الدفع كاش عند الاستلام — هنكلمك نأكد الطلب والمقاس قبل الشحن. شكرًا لطلبك من Rokia Store.</p></div>';
    window.print();
  }

  /* ---------- السلة ---------- */
  function cartKey(item) { return [item.id, item.size, item.color].join("|"); }
  function addToCart() {
    var p = state.current; if (!p) return;
    if (!isAvailable(p)) { toast("المنتج نفد مؤقتًا"); return; }
    var item = { id: p.id, name: p.name, price: Number(p.price), image: p.image || "",
                 size: state.selSize, color: state.selColor, qty: state.qty };
    var found = state.cart.filter(function (x) { return cartKey(x) === cartKey(item); })[0];
    if (p.stock != null && Number(p.stock) > 0) {
      var already = state.cart.filter(function (x) { return String(x.id) === String(p.id); })
        .reduce(function (s, x) { return s + x.qty; }, 0);
      if (already + item.qty > Number(p.stock)) {
        toast("المتاح من المنتج ده " + Number(p.stock) + " بس");
        return;
      }
    }
    if (found) found.qty += item.qty; else state.cart.push(item);
    saveJSON("clothing_cart", state.cart);
    trackEvent("add_to_cart", "AddToCart", p, (Number(p.price) || 0) * item.qty);
    closeSheets(); renderCart();
    toast("تمت الإضافة إلى سلة الشراء");
    setTimeout(function () { openCart(); }, 350);
  }
  /* الكوبونات معرفة في config.js (coupons) — القائمة فاضية افتراضيًا،
     وخانة الكوبون مش بتظهر للزباين غير لو فيه كوبون مفعّل فعلًا. */
  function couponDefs() { return Array.isArray(CFG.coupons) ? CFG.coupons : []; }
  function findCoupon(code) {
    code = String(code || "").trim().toUpperCase();
    if (!code) return null;
    return couponDefs().filter(function (c) {
      return String(c.code || "").trim().toUpperCase() === code;
    })[0] || null;
  }
  function couponProblem(c, subtotal) {
    if (!c) return "الكود ده مش موجود، اتأكدي منه وجرّبي تاني";
    if (c.expires) {
      var exp = String(c.expires);
      var expDate = new Date(exp.indexOf("T") !== -1 ? exp : exp + "T23:59:59");
      if (!isNaN(expDate) && expDate < new Date())
        return "الكوبون ده انتهت صلاحيته";
    }
    if (c.minSubtotal && subtotal < Number(c.minSubtotal))
      return "الكوبون ده بيشتغل على طلبات من " + money(c.minSubtotal) + " وطالع";
    return "";
  }
  function cartTotals() {
    var subtotal = state.cart.reduce(function (s, i) { return s + i.price * i.qty; }, 0);
    var gov = $("fGov").value;
    var shipping = state.cart.length
      ? (CFG.shippingFees && gov && CFG.shippingFees[gov] != null
          ? Number(CFG.shippingFees[gov]) : Number(CFG.defaultShippingFee || 0))
      : 0;
    var coupon = findCoupon(state.couponCode), discount = 0, couponFreeShip = false;
    if (coupon && state.cart.length && !couponProblem(coupon, subtotal)) {
      if (coupon.type === "freeship") couponFreeShip = true;
      else {
        discount = coupon.type === "percent"
          ? Math.round(subtotal * Number(coupon.value || 0) / 100)
          : Number(coupon.value || 0);
        discount = Math.max(0, Math.min(discount, subtotal));
      }
    }
    /* عروض الحزم: معرفة في config.js (bundleOffers) — القائمة فاضية
       افتراضيًا فمفيش خصم ولا عرض بيظهر غير لو محمد فعّل عرض فعلًا.
       بيتطبق الأعلى خصمًا من العروض المنطبقة على عدد القطع. */
    var pieces = state.cart.reduce(function (s, i) { return s + i.qty; }, 0);
    var bundleOffer = null, bundleDiscount = 0;
    (Array.isArray(CFG.bundleOffers) ? CFG.bundleOffers : []).forEach(function (o) {
      if (!o || pieces < Number(o.minItems || 0) || !(Number(o.percent) > 0)) return;
      var d = Math.round(subtotal * Number(o.percent) / 100);
      if (d > bundleDiscount) { bundleDiscount = d; bundleOffer = o; }
    });
    bundleDiscount = Math.max(0, Math.min(bundleDiscount, subtotal - discount));
    if (!bundleDiscount) bundleOffer = null;
    /* الشحن المجاني: مخفي تمامًا لو الحد صفر في config، وبيتحسب على
       المجموع بعد خصم الكوبون والحزمة. */
    var threshold = Number(CFG.freeShippingThreshold || 0);
    var net = subtotal - discount - bundleDiscount;
    var freeShipping = threshold > 0 && state.cart.length > 0 && net >= threshold;
    if (freeShipping || couponFreeShip) shipping = 0;
    var giftSelected = state.cart.length > 0 && $("giftWrap") && $("giftWrap").checked;
    var giftFee = giftSelected ? Number(CFG.giftWrapFee || 0) : 0;
    return { subtotal: subtotal, shipping: shipping, discount: discount,
             coupon: (discount > 0 || couponFreeShip) ? coupon : null, couponFreeShip: couponFreeShip,
             freeShipping: freeShipping, freeShipThreshold: threshold, net: net,
             giftSelected: !!giftSelected, giftFee: giftFee,
             pieces: pieces, bundleOffer: bundleOffer, bundleDiscount: bundleDiscount,
             total: subtotal - discount - bundleDiscount + shipping + giftFee };
  }
  function renderCoupon(t) {
    var box = $("couponBox");
    box.classList.toggle("hidden", !couponDefs().length);
    if (!couponDefs().length) return;
    var applied = $("couponApplied"), msg = $("couponMsg");
    if (t.coupon) {
      applied.classList.remove("hidden"); msg.classList.add("hidden");
      $("couponAppliedText").textContent = t.coupon.type === "freeship"
        ? "الكوبون " + t.coupon.code + " مفعّل — الشحن مجاني"
        : "الكوبون " + t.coupon.code + " مفعّل — خصم " + money(t.discount);
      $("couponInput").value = t.coupon.code;
    } else {
      applied.classList.add("hidden");
      if (state.couponCode) {
        msg.textContent = couponProblem(findCoupon(state.couponCode), t.subtotal) ||
          "الكوبون مش مطبّق على الطلب ده";
        msg.classList.remove("hidden");
      } else msg.classList.add("hidden");
    }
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
    renderCoupon(t);
    var fsBox = $("freeShipBox");
    if (t.freeShipThreshold > 0 && state.cart.length) {
      fsBox.classList.remove("hidden");
      var remaining = Math.max(0, t.freeShipThreshold - t.net);
      $("freeShipText").textContent = t.freeShipping
        ? "مبروك، الشحن مجاني على طلبك"
        : "فاضلك " + money(remaining) + " على الشحن المجاني";
      $("freeShipFill").style.width =
        Math.min(100, Math.round(t.net / t.freeShipThreshold * 100)) + "%";
    } else fsBox.classList.add("hidden");
    $("giftFeeText").textContent = Number(CFG.giftWrapFee || 0) > 0
      ? " (+" + money(CFG.giftWrapFee) + ")" : "";
    $("giftCardField").classList.toggle("hidden", !$("giftWrap").checked);
    $("giftLine").classList.toggle("hidden", !t.giftSelected);
    $("giftVal").textContent = moneyOrFree(t.giftFee);
    $("discountLine").classList.toggle("hidden", !(t.discount > 0));
    $("discountVal").textContent = "− " + money(t.discount);
    $("bundleLine").classList.toggle("hidden", !(t.bundleDiscount > 0));
    if (t.bundleDiscount > 0) {
      $("bundleLabel").textContent = t.bundleOffer && t.bundleOffer.label
        ? t.bundleOffer.label
        : "خصم الحزمة (" + t.pieces + " قطع)";
      $("bundleVal").textContent = "− " + money(t.bundleDiscount);
    }
    $("subtotalVal").textContent = money(t.subtotal);
    $("shippingVal").textContent = state.cart.length ? moneyOrFree(t.shipping) : "—";
    $("totalVal").textContent = money(t.total);
    $("whatsappOrderBtn").classList.toggle("hidden", !CFG.whatsappNumber);
    renderDeliveryNote();
    syncReorderBtn();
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
    var giftTo = $("giftToOther") && $("giftToOther").checked;
    var gName = giftTo ? $("giftRecipientName").value.trim() : "";
    var gPhone = giftTo ? $("giftRecipientPhone").value.trim() : "";
    if (giftTo) {
      ok = setInvalid("giftRecipientName", gName.length < 3) && ok;
      ok = setInvalid("giftRecipientPhone", !validEgyptianMobile(gPhone)) && ok;
    }
    if (!ok) { toast("راجع البيانات اللي متعلم عليها بالأحمر"); return null; }
    saveCustomer();
    var t = cartTotals();
    return {
      customer: { name: name, phone: normalizePhone(phone), governorate: gov,
                  city: city, address: address, notes: notes },
      items: state.cart.map(function (i) {
        return { id: i.id, name: i.name, size: i.size, color: i.color,
                 qty: i.qty, price: i.price, lineTotal: i.price * i.qty };
      }),
      subtotal: t.subtotal, shipping: t.shipping, total: t.total,
      freeShipping: !!t.freeShipping,
      giftWrap: t.giftSelected
        ? { selected: true, fee: t.giftFee, cardText: $("giftCardText").value.trim() }
        : { selected: false, fee: 0, cardText: "" },
      discount: t.discount,
      bundle: t.bundleOffer
        ? { minItems: Number(t.bundleOffer.minItems || 0),
            percent: Number(t.bundleOffer.percent || 0),
            pieces: t.pieces, discount: t.bundleDiscount,
            label: t.bundleOffer.label || "" }
        : null,
      coupon: t.coupon ? { code: t.coupon.code, type: t.coupon.type,
                           value: Number(t.coupon.value || 0), discount: t.discount } : null,
      giftRecipient: giftTo
        ? { selected: true, name: gName, phone: normalizePhone(gPhone),
            message: $("giftRecipientMsg").value.trim(),
            hidePrice: !!$("giftHidePrice").checked }
        : { selected: false, name: "", phone: "", message: "", hidePrice: false },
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
    if (order.discount > 0)
      lines.push("خصم الكوبون " + (order.coupon ? order.coupon.code : "") + ": − " + money(order.discount));
    if (order.coupon && order.coupon.type === "freeship")
      lines.push("كوبون " + order.coupon.code + ": الشحن مجاني");
    if (order.bundle && order.bundle.discount > 0)
      lines.push((order.bundle.label || "خصم الحزمة") + " (" + order.bundle.pieces + " قطع): − " + money(order.bundle.discount));
    if (order.giftWrap && order.giftWrap.selected) {
      lines.push("تغليف هدية + كارت إهداء: " + moneyOrFree(order.giftWrap.fee));
      if (order.giftWrap.cardText) lines.push("نص الكارت: " + order.giftWrap.cardText);
    }
    if (order.giftRecipient && order.giftRecipient.selected) {
      lines.push("— هدية لمستلم تاني —");
      lines.push("اسم المستلم: " + order.giftRecipient.name);
      lines.push("موبايل المستلم: " + order.giftRecipient.phone);
      if (order.giftRecipient.message) lines.push("رسالة الهدية: " + order.giftRecipient.message);
      if (order.giftRecipient.hidePrice) lines.push("السعر مخفي عن المستلم");
    }
    lines.push("الشحن: " + moneyOrFree(order.shipping));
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
  function finishOrder(orderNumber, isTest, order) {
    if (order) {
      lastOrderSummary = { code: orderNumber, order: JSON.parse(JSON.stringify(order)) };
      saveOrderRecord(order, orderNumber);
      trackEvent("purchase", "Purchase", null, Number(order.total) || 0);
    }
    state.cart = []; saveJSON("clothing_cart", state.cart);
    state.couponCode = ""; saveJSON("clothing_coupon", ""); $("couponInput").value = "";
    $("giftWrap").checked = false; $("giftCardText").value = "";
    if ($("giftToOther")) {
      $("giftToOther").checked = false;
      $("giftRecipientFields").classList.add("hidden");
      $("giftRecipientName").value = ""; $("giftRecipientPhone").value = "";
      $("giftRecipientMsg").value = ""; $("giftHidePrice").checked = false;
    }
    renderCart();
    if (isTest) {
      showSuccess("ده طلب تجريبي — اتسجل على جهازك بس",
        "كود الطلب: " + orderNumber + " — تقدر تتابع حالته من قسم «تتبع طلبك» تحت.",
        "الموقع لسه مش مربوط باستقبال طلبات حقيقية (رابط Apps Script ورقم الواتساب فاضيين في config.js)، " +
        "فالطلب ده اتحفظ محليًا للمعاينة بس ومحدش هيكلمك. الربط الحقيقي خطواته في ملف README.");
    } else {
      showSuccess("وصلنا طلبك، شكرًا لك",
        "كود طلبك: " + orderNumber + " — احفظيه عشان تتابعي حالة الطلب من قسم «تتبع طلبك». هنكلمك قريب نأكد الطلب قبل الشحن، والدفع كاش عند الاستلام.", "");
    }
  }
  function saveLocalPreview(order) {
    var orders = loadJSON("clothing_orders_preview", []);
    var num = makeOrderCode();
    order.orderNumber = num; order.testOnly = true;
    orders.push(order); saveJSON("clothing_orders_preview", orders);
    return num;
  }

  /* ---------- بيانات العميل محفوظة على جهازه ---------- */
  function saveCustomer() {
    saveJSON("clothing_customer", {
      name: $("fName").value.trim(), phone: $("fPhone").value.trim(),
      governorate: $("fGov").value, city: $("fCity").value.trim(),
      address: $("fAddress").value.trim()
    });
  }
  function restoreCustomer() {
    var c = loadJSON("clothing_customer", null);
    if (!c) return;
    if (c.name) $("fName").value = c.name;
    if (c.phone) $("fPhone").value = c.phone;
    if (c.governorate) $("fGov").value = c.governorate;
    if (c.city) $("fCity").value = c.city;
    if (c.address) $("fAddress").value = c.address;
    if (c.phone) $("trackPhone").value = c.phone;
  }

  /* ---------- تتبع حالة الطلب ----------
     التخزين الحالي localStorage على نفس الجهاز اللي اتعمل منه الطلب،
     ومحمد يقدر يغيّر الحالة من لوحة الإدارة على نفس الجهاز/المتصفح.
     التتبع عبر أجهزة مختلفة (الزبونة تتبع من موبايلها وحالة الطلب تتحدث
     من عند محمد) محتاج ربط Google Sheet: لو appsScriptUrl مضبوط في
     config.js، التتبع بيقرا الحالة منه (action=track) وده نقطة الربط الجاهزة. */
  var ORDER_STATUSES = [
    { key: "received", label: "تم استلام الطلب" },
    { key: "confirmed", label: "تم التأكيد بالتليفون" },
    { key: "shipped", label: "تم الشحن" },
    { key: "delivered", label: "تم التوصيل" }
  ];
  function statusLabel(key) {
    if (key === "cancelled") return "الطلب ملغي";
    var f = ORDER_STATUSES.filter(function (s) { return s.key === key; })[0];
    return f ? f.label : "تم استلام الطلب";
  }
  function makeOrderCode() {
    var d = new Date(), pad = function (n) { return (n < 10 ? "0" : "") + n; };
    return "ROK-" + String(d.getFullYear()).slice(2) + pad(d.getMonth() + 1) + pad(d.getDate()) +
      "-" + Math.floor(1000 + Math.random() * 9000);
  }
  var lastOrderCode = "";
  function saveOrderRecord(order, code) {
    lastOrderCode = code;
    var orders = loadJSON("clothing_orders", []);
    orders = orders.filter(function (o) { return o.code !== code; });
    orders.unshift({
      code: code, phone: order.customer.phone, name: order.customer.name,
      status: "received", total: order.total, createdAt: order.createdAt,
      items: order.items.map(function (i) { return i.name + " × " + i.qty; }),
      itemsDetail: order.items.map(function (i) {
        return { id: i.id, name: i.name, size: i.size, color: i.color,
                 qty: i.qty, price: i.price };
      })
    });
    saveJSON("clothing_orders", orders.slice(0, 50));
    $("trackCode").value = code;
    $("trackPhone").value = order.customer.phone;
  }
  function findLocalOrder(code, phone) {
    code = String(code || "").trim().toUpperCase();
    phone = normalizePhone(phone);
    var orders = loadJSON("clothing_orders", []);
    var legacy = loadJSON("clothing_orders_preview", []).map(function (o) {
      return { code: o.orderNumber, phone: o.customer && o.customer.phone,
               status: o.status || "received", total: o.total, createdAt: o.createdAt,
               items: (o.items || []).map(function (i) { return i.name + " × " + i.qty; }) };
    });
    return orders.concat(legacy).filter(function (o) {
      return String(o.code || "").toUpperCase() === code &&
        normalizePhone(o.phone) === phone;
    })[0] || null;
  }
  function renderTrackResult(order) {
    var box = $("trackResult");
    box.classList.remove("hidden");
    if (!order) {
      box.innerHTML = '<p class="track-miss">مش لاقيين طلب بالكود ورقم الموبايل دول. ' +
        "اتأكدي من الكود زي ما ظهرلك بعد الطلب، ولو لسه مش ظاهر هنأكدلك حالته بالتليفون.</p>";
      return;
    }
    var head = '<p class="track-head">طلب <b dir="ltr">' + esc(order.code) + "</b>" +
      (order.total != null ? " — الإجمالي عند الاستلام: <b>" + money(order.total) + "</b>" : "") + "</p>";
    if (order.status === "cancelled") {
      box.innerHTML = head + '<p class="track-cancelled">الطلب ده ملغي. لو ده مش منك، كلمينا وهنراجعه معاكي.</p>';
      return;
    }
    var idx = 0;
    ORDER_STATUSES.forEach(function (s, i) { if (s.key === order.status) idx = i; });
    box.innerHTML = head + '<ol class="track-steps">' + ORDER_STATUSES.map(function (s, i) {
      return '<li class="' + (i < idx ? "done" : i === idx ? "now" : "") + '">' +
        '<span class="track-dot">' + (i < idx ? "✓" : i + 1) + "</span>" +
        "<span>" + s.label + "</span></li>";
    }).join("") + "</ol>" +
      '<p class="track-now">الحالة دلوقتي: <b>' + statusLabel(order.status) + "</b></p>";
  }
  function trackOrder(e) {
    e.preventDefault();
    var code = $("trackCode").value.trim(), phone = $("trackPhone").value.trim();
    if (!code || !validEgyptianMobile(phone)) {
      toast("اكتبي كود الطلب ورقم الموبايل اللي طلبتي بيه");
      return;
    }
    var local = findLocalOrder(code, phone);
    if (!CFG.appsScriptUrl) { renderTrackResult(local); return; }
    var btn = $("trackBtn"); btn.disabled = true; btn.textContent = "بندوّر على طلبك…";
    fetch(CFG.appsScriptUrl + "?action=track&code=" + encodeURIComponent(code) +
          "&phone=" + encodeURIComponent(normalizePhone(phone)))
      .then(function (r) { return r.json(); })
      .then(function (res) {
        btn.disabled = false; btn.textContent = "اعرفي حالة الطلب";
        if (res && res.ok && res.order) renderTrackResult(res.order);
        else renderTrackResult(local);
      })
      .catch(function () {
        btn.disabled = false; btn.textContent = "اعرفي حالة الطلب";
        renderTrackResult(local);
      });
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
          if (res && res.ok) finishOrder(res.orderNumber || makeOrderCode(), false, order);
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
      finishOrder(num, false, order);
    } else {
      finishOrder(saveLocalPreview(order), true, order);
    }
  }


  /* ---------- مدة التوصيل التقديرية ----------
     المدد معرفة في config.js (deliveryDays) وفاضية افتراضيًا،
     وساعتها بيظهر «مدة التوصيل تتأكد بالتليفون» بس — من غير أي مدة مخترعة. */
  function renderDeliveryNote() {
    var note = $("deliveryNote"); if (!note) return;
    var gov = $("fGov") ? $("fGov").value : "";
    var days = (CFG.deliveryDays && gov) ? String(CFG.deliveryDays[gov] || "").trim() : "";
    note.textContent = days
      ? "مدة التوصيل التقديرية لـ" + gov + ": " + days + " — وهنأكدها معاكي بالتليفون قبل الشحن"
      : "مدة التوصيل تتأكد بالتليفون";
  }

  /* ---------- مشاركة السلة برابط ----------
     الرابط فيه محتويات السلة (?cart=...) وفتحه بيعيد بناءها
     بأسعار وصور المنتجات الحالية من المتجر نفسه. */
  function encodeCartParam() {
    var data = state.cart.map(function (i) {
      return { id: i.id, size: i.size || "", color: i.color || "", qty: i.qty };
    });
    return btoa(unescape(encodeURIComponent(JSON.stringify(data))))
      .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function decodeCartParam(raw) {
    var b64 = String(raw || "").replace(/-/g, "+").replace(/_/g, "/");
    while (b64.length % 4) b64 += "=";
    return JSON.parse(decodeURIComponent(escape(atob(b64))));
  }
  function cartFromItems(items) {
    var out = [];
    (Array.isArray(items) ? items : []).forEach(function (i) {
      var p = state.products.filter(function (x) { return String(x.id) === String(i.id); })[0];
      if (!p || !isAvailable(p)) return;
      var sizes = (p.sizes || []).map(String), colors = (p.colors || []).map(String);
      var size = sizes.indexOf(String(i.size || "")) !== -1 ? String(i.size) : (sizes[0] || "");
      var color = colors.indexOf(String(i.color || "")) !== -1 ? String(i.color) : (colors[0] || "");
      var qty = Math.max(1, Math.min(99, Number(i.qty) || 1));
      if (p.stock != null && Number(p.stock) > 0) qty = Math.min(qty, Number(p.stock));
      var item = { id: p.id, name: p.name, price: Number(p.price), image: p.image || "",
                   size: size, color: color, qty: qty };
      var found = out.filter(function (x) { return cartKey(x) === cartKey(item); })[0];
      if (found) found.qty += qty; else out.push(item);
    });
    return out;
  }
  function shareCart() {
    if (!state.cart.length) { toast("السلة فاضية"); return; }
    var base = location.origin && location.origin !== "null"
      ? location.origin + location.pathname
      : location.href.split(/[?#]/)[0];
    var url = base + "?cart=" + encodeCartParam();
    var done = function () { toast("اتنسخ رابط السلة، ابعتيه للي تحبي"); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(done, function () { copyFallback(url, done); });
    } else copyFallback(url, done);
  }
  function copyFallback(text, done) {
    var ta = document.createElement("textarea");
    ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); done(); }
    catch (e) { toast("انسخي الرابط من شريط العنوان بعد ما يظهر"); }
    document.body.removeChild(ta);
  }
  var sharedCartDone = false;
  function maybeRestoreSharedCart() {
    if (sharedCartDone || !state.products.length) return;
    sharedCartDone = true;
    var raw = null;
    try { raw = new URLSearchParams(location.search).get("cart"); } catch (e) {}
    if (!raw) return;
    try {
      var items = cartFromItems(decodeCartParam(raw));
      if (items.length) {
        state.cart = items;
        saveJSON("clothing_cart", state.cart);
        renderCart();
        toast("رجعنا لك السلة اللي اتبعتت لك في الرابط");
        setTimeout(openCart, 400);
      }
    } catch (e) {}
    try {
      var u = new URL(location.href);
      u.searchParams.delete("cart");
      history.replaceState(null, "", u.pathname + u.search + u.hash);
    } catch (e) {}
  }

  /* ---------- إعادة الطلب ----------
     بيظهر لو فيه طلب سابق محفوظ على نفس الجهاز، وبيعبد منتجاته
     للسلة بأسعارها الحالية. */
  function lastOrderItems() {
    var orders = loadJSON("clothing_orders", []);
    if (orders.length && Array.isArray(orders[0].itemsDetail) && orders[0].itemsDetail.length)
      return orders[0].itemsDetail;
    var preview = loadJSON("clothing_orders_preview", []);
    if (preview.length && Array.isArray(preview[preview.length - 1].items))
      return preview[preview.length - 1].items;
    return null;
  }
  function syncReorderBtn() {
    var btn = $("reorderBtn"); if (!btn) return;
    var successVisible = !$("orderSuccess").classList.contains("hidden");
    btn.classList.toggle("hidden", successVisible || !lastOrderItems());
  }
  function reorderLast() {
    var items = lastOrderItems();
    if (!items) { toast("مفيش طلب سابق على الجهاز ده"); return; }
    if (!state.products.length) { toast("استني لحظة لحد ما المنتجات تتحمل"); return; }
    var restored = cartFromItems(items);
    if (!restored.length) { toast("منتجات طلبك اللي فات مش متاحة دلوقتي"); return; }
    restored.forEach(function (item) {
      var found = state.cart.filter(function (x) { return cartKey(x) === cartKey(item); })[0];
      if (found) found.qty += item.qty; else state.cart.push(item);
    });
    saveJSON("clothing_cart", state.cart);
    renderCart();
    toast("ضفنا منتجات طلبك اللي فات للسلة");
  }

  /* ---------- مساعد اختيار هدية ---------- */
  var giftSel = { cat: "", age: "", budget: "" };
  var GIFT_AGE_SIZES = {
    "baby": ["6m", "12m", "18m", "24m", "2", "3"],
    "3-5": ["3", "4", "5", "6"],
    "6-8": ["6", "8"],
    "9-12": ["10", "12"],
    "13+": ["14", "16", "18", "20"]
  };
  function giftSuggestions() {
    var sizes = GIFT_AGE_SIZES[giftSel.age] || null;
    var scored = state.products.filter(isAvailable).map(function (p) {
      var score = 0;
      if (giftSel.cat) {
        if (p.category === giftSel.cat) score += 3;
        else if (p.category === "أطفال" && giftSel.cat !== "أطفال") score += 1;
        else return null;
      }
      if (sizes) {
        var ps = (p.sizes || []).map(String);
        if (!ps.length) score += 0;
        else if (ps.some(function (s) { return sizes.indexOf(s) !== -1; })) score += 3;
        else return null;
      }
      if (giftSel.budget) {
        var price = Number(p.price);
        if (!(price > 0)) return null;
        var parts = giftSel.budget.split("-");
        var lo = Number(parts[0] || 0), hi = parts[1] ? Number(parts[1]) : Infinity;
        if (price < lo || price > hi) return null;
        score += 2;
      }
      if (p.featured) score += 1;
      return { p: p, score: score };
    }).filter(Boolean);
    scored.sort(function (a, b) {
      return b.score - a.score || (Number(a.p.price) || 1e9) - (Number(b.p.price) || 1e9);
    });
    return scored.slice(0, 8).map(function (x) { return x.p; });
  }
  function renderGiftResults() {
    var box = $("giftResults"); if (!box) return;
    box.classList.remove("hidden");
    if (!state.products.length) {
      box.innerHTML = '<p class="gift-empty">استني لحظة لحد ما المنتجات تتحمل وجرّبي تاني.</p>';
      return;
    }
    var items = giftSuggestions();
    if (!items.length) {
      box.innerHTML = '<p class="gift-empty">مفيش قطعة مطابقة للاختيارات دي دلوقتي، ' +
        'جرّبي توسعي الميزانية أو العمر شوية.</p>';
      return;
    }
    box.innerHTML = '<h3 class="gift-results-title">اقتراحاتنا ليكي</h3><div class="gift-grid">' +
      items.map(function (p) {
        return '<article class="recent-card gift-card">' + favBtnHTML(p, "fav-sm") +
          '<div class="recent-thumb" data-open="' + esc(p.id) + '">' +
          '<img src="' + esc(p.image || "assets/placeholder.svg") + '" alt="' + esc(p.name) +
          '" loading="lazy" onerror="this.src=\'assets/placeholder.svg\'"></div>' +
          '<h3 data-open="' + esc(p.id) + '">' + esc(p.name) + "</h3>" +
          '<span class="recent-price">' + displayMoney(p.price) + "</span></article>";
      }).join("") + "</div>";
    bindCards(box);
  }
  function initGiftFinder() {
    Array.prototype.forEach.call(document.querySelectorAll("[data-gift-group]"), function (group) {
      var key = group.dataset.giftGroup;
      Array.prototype.forEach.call(group.querySelectorAll(".gift-opt"), function (btn) {
        btn.addEventListener("click", function () {
          giftSel[key] = btn.dataset.giftVal;
          Array.prototype.forEach.call(group.querySelectorAll(".gift-opt"), function (b) {
            b.classList.toggle("on", b === btn);
          });
        });
      });
    });
    var go = $("giftGoBtn");
    if (go) go.addEventListener("click", renderGiftResults);
  }

  /* ---------- تحليلات جاهزة للربط (GA4 / Meta Pixel) ----------
     المعرفات في config.js وفاضية افتراضيًا = مفيش أي سكربت خارجي
     بيتحمل. لو اتملت، الأحداث: مشاهدة منتج / إضافة سلة / طلب. */
  function initAnalytics() {
    var ga = String(CFG.gaMeasurementId || "").trim();
    var px = String(CFG.metaPixelId || "").trim();
    if (ga) {
      window.dataLayer = window.dataLayer || [];
      window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
      var gs = document.createElement("script");
      gs.async = true;
      gs.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(ga);
      document.head.appendChild(gs);
      window.gtag("js", new Date());
      window.gtag("config", ga);
    }
    if (px) {
      if (!window.fbq) {
        var fbq = window.fbq = function () {
          fbq.callMethod ? fbq.callMethod.apply(fbq, arguments) : fbq.queue.push(arguments);
        };
        fbq.push = fbq; fbq.loaded = true; fbq.version = "2.0"; fbq.queue = [];
        var ps = document.createElement("script");
        ps.async = true;
        ps.src = "https://connect.facebook.net/en_US/fbevents.js";
        document.head.appendChild(ps);
      }
      window.fbq("init", px);
      window.fbq("track", "PageView");
    }
  }
  function trackEvent(gaName, pixelName, product, value) {
    try {
      if (window.gtag) {
        var params = { currency: "EGP", value: Number(value) || 0 };
        if (product) params.items = [{ item_id: String(product.id), item_name: product.name,
          price: Number(product.price) || 0 }];
        window.gtag("event", gaName, params);
      }
      if (window.fbq) {
        var p = { currency: "EGP", value: Number(value) || 0 };
        if (product) { p.content_ids = [String(product.id)]; p.content_name = product.name;
          p.content_type = "product"; }
        window.fbq("track", pixelName, p);
      }
    } catch (e) {}
  }

  /* ---------- تبديل عرض العملة (جنيه / دولار تقريبي) ---------- */
  function syncCurrencyBtn() {
    var btn = $("currencyToggleBtn"); if (!btn) return;
    btn.classList.toggle("hidden", !usdRate());
    btn.textContent = state.currency === "USD" ? "ج.م" : "$";
    btn.title = state.currency === "USD"
      ? "ارجعي لعرض الأسعار بالجنيه"
      : "عرض الأسعار بالدولار تقريبًا — الطلب والدفع بالجنيه";
  }
  function initCurrency() {
    if (!usdRate()) state.currency = "EGP";
    syncCurrencyBtn();
    var btn = $("currencyToggleBtn"); if (!btn) return;
    btn.addEventListener("click", function () {
      state.currency = state.currency === "USD" ? "EGP" : "USD";
      saveJSON("clothing_currency", state.currency);
      syncCurrencyBtn(); renderAll();
      if (state.current) openProduct(state.current.id);
      toast(state.currency === "USD"
        ? "الأسعار بالدولار تقريبيًا للعرض بس — الطلب والدفع بالجنيه"
        : "الأسعار بالجنيه");
    });
  }

  /* ---------- تذكير سلة متروكة ----------
     سلة محفوظة من زيارة سابقة ولسه ما اتطلبتش: شريط لطيف مرة
     واحدة في الزيارة، وزر الإخفاء بيوقفه لآخر الزيارة. */
  function initCartReminder() {
    var bar = $("cartReminder"); if (!bar) return;
    var shown = false;
    try { shown = sessionStorage.getItem("clothing_cart_reminder") === "1"; } catch (e) {}
    var shared = false;
    try { shared = !!new URLSearchParams(location.search).get("cart"); } catch (e) {}
    if (!state.cart.length || shown || shared) return;
    try { sessionStorage.setItem("clothing_cart_reminder", "1"); } catch (e) {}
    setTimeout(function () { if (state.cart.length) bar.classList.remove("hidden"); }, 2500);
    var hide = function () { bar.classList.add("hidden"); };
    $("cartReminderClose").addEventListener("click", hide);
    $("cartReminderGo").addEventListener("click", function () { hide(); openCart(); });
  }

  /* ---------- رسائل عائمة ----------
     حقائق حقيقية من الموقع بس، بالتناوب كل ~12 ثانية، وبزر إغلاق
     بيوقفها لآخر الزيارة. ممنوع رسائل مشتريات وهمية. */
  var floatTimer = null;
  function floatMessages() {
    var msgs = [];
    var flash = CFG.flashSale || {};
    if (flash.text && flash.endsAt && new Date(flash.endsAt) > new Date())
      msgs.push({ text: String(flash.text), action: function () {
        var t = $("products"); if (t) t.scrollIntoView({ behavior: "smooth" });
      } });
    if (Array.isArray(CFG.wheelPrizes) && CFG.wheelPrizes.length)
      msgs.push({ text: "جرّبي عجلة الحظ — خصم أو شحن مجاني على طلبك", action: function () {
        var fab = $("wheelFab"); if (fab && !fab.classList.contains("hidden")) fab.click();
      } });
    msgs.push({ text: "الدفع كاش عند الاستلام، وهنكلمك نأكد الطلب بالتليفون قبل الشحن",
      action: function () { var t = $("how"); if (t) t.scrollIntoView({ behavior: "smooth" }); } });
    msgs.push({ text: "مش متأكدة من المقاس؟ شوفي دليل المقاسات بالعمر",
      action: function () { $("sizeModal").classList.remove("hidden"); } });
    msgs.push({ text: "وصل حديثًا — شوفي أحدث تشكيلتنا",
      action: function () {
        var t = $("newSection");
        if (t && !t.classList.contains("hidden")) t.scrollIntoView({ behavior: "smooth" });
        else { var p = $("products"); if (p) p.scrollIntoView({ behavior: "smooth" }); }
      } });
    return msgs;
  }
  function initFloatMessages() {
    var box = $("floatMsg"), main = $("floatMsgMain");
    if (!box || !main) return;
    var closed = false;
    try { closed = sessionStorage.getItem("clothing_float_closed") === "1"; } catch (e) {}
    if (closed) return;
    var msgs = floatMessages();
    if (!msgs.length) return;
    var idx = 0, current = null;
    var show = function () {
      current = msgs[idx % msgs.length]; idx++;
      main.textContent = current.text;
      box.classList.remove("hidden");
      requestAnimationFrame(function () { box.classList.add("show"); });
    };
    var cycle = function () {
      box.classList.remove("show");
      setTimeout(show, 600);
    };
    setTimeout(show, 4000);
    floatTimer = setInterval(cycle, 12000);
    main.addEventListener("click", function () { if (current && current.action) current.action(); });
    $("floatMsgClose").addEventListener("click", function () {
      clearInterval(floatTimer);
      box.classList.remove("show");
      setTimeout(function () { box.classList.add("hidden"); }, 400);
      try { sessionStorage.setItem("clothing_float_closed", "1"); } catch (e) {}
    });
  }

  /* ---------- إشعارات المتصفح (على الجهاز ده بس) ----------
     إذن اختياري وإشعار ترحيبي محلي فقط — مفيش خادم بيبعت إشعارات
     لاحقة، والنص في الصفحة بيقول كده بصراحة. */
  function initNotifications() {
    var btn = $("notifyEnableBtn"), note = $("notifyNote");
    if (!btn) return;
    if (!("Notification" in window)) {
      btn.disabled = true;
      btn.textContent = "التنبيهات مش مدعومة على المتصفح ده";
      return;
    }
    var sync = function () {
      if (Notification.permission === "granted") {
        btn.textContent = "التنبيهات مفعّلة على الجهاز ده ✓";
        btn.disabled = true;
      } else if (Notification.permission === "denied") {
        btn.textContent = "التنبيهات مقفولة من إعدادات المتصفح";
        btn.disabled = true;
      }
    };
    sync();
    btn.addEventListener("click", function () {
      Notification.requestPermission().then(function (perm) {
        sync();
        if (perm === "granted") {
          try {
            new Notification("Rokia Store — ملابس أطفال", {
              body: "أهلًا بيكي! دي تنبيهات على الجهاز ده بس وانتِ فاتحة المتصفح.",
              icon: "assets/favicon.svg"
            });
          } catch (e) {}
          toast("اتفعّلت التنبيهات على الجهاز ده");
        } else if (perm === "denied") {
          toast("التنبيهات اتقفلت — تقدري تفعّليها من إعدادات المتصفح");
          if (note) note.textContent = "التنبيهات مقفولة حاليًا من إعدادات المتصفح على الجهاز ده.";
        }
      }).catch(function () {});
    });
  }

  /* ---------- ربط الأحداث ---------- */
  /* ---------- تسويق: فلاش / إحالة / مسابقة صورة / VIP ----------
     المكافآت والجوائز من config.js وفاضية افتراضيًا، فالواجهة ما
     بتوعدش الزبونة بمبلغ أو نسبة أو جائزة محددة غير لو محمد ضبطها.
     عرض الفلاش وكوبون FLASH15 مفعّلين بقرار محمد لحد 1 يناير 2027. */
  function validEgyptMobile(v) {
    return /^01[0125]\d{8}$/.test(String(v || "").replace(/[^\d]/g, ""));
  }
  function storeShareUrl(refCode) {
    var base = location.origin + location.pathname;
    return refCode ? base + "?ref=" + encodeURIComponent(refCode) : base;
  }
  function initFlashSale() {
    var fs = CFG.flashSale || {};
    var end = fs.endsAt ? new Date(fs.endsAt) : null;
    var text = String(fs.text || "").trim();
    var bar = $("flashBar");
    if (!bar || !text || !end || isNaN(end)) return;
    var tick = function () {
      var ms = end - new Date();
      if (ms <= 0) { bar.classList.add("hidden"); clearInterval(timer); return; }
      var sec = Math.floor(ms / 1000);
      var d = Math.floor(sec / 86400), h = Math.floor(sec % 86400 / 3600),
          m = Math.floor(sec % 3600 / 60), ss = sec % 60;
      var unit = function (n, one, two, few, many) {
        if (n === 1) return one;
        if (n === 2) return two;
        if (n >= 3 && n <= 10) return n + " " + few;
        return n + " " + many;
      };
      var parts = [];
      if (d > 0) {
        parts.push(unit(d, "يوم واحد", "يومان", "أيام", "يوم"));
        if (h > 0) parts.push(unit(h, "ساعة واحدة", "ساعتان", "ساعات", "ساعة"));
        if (m > 0) parts.push(unit(m, "دقيقة واحدة", "دقيقتان", "دقائق", "دقيقة"));
      } else {
        if (h > 0) parts.push(unit(h, "ساعة واحدة", "ساعتان", "ساعات", "ساعة"));
        if (m > 0) parts.push(unit(m, "دقيقة واحدة", "دقيقتان", "دقائق", "دقيقة"));
      }
      parts.push(unit(ss, "ثانية واحدة", "ثانيتان", "ثوانٍ", "ثانية"));
      $("flashCount").textContent = "باقي " + parts.join(" و");
      bar.classList.remove("hidden");
    };
    $("flashText").textContent = text;
    var timer = setInterval(tick, 1000);
    tick();
  }
  function initMarketing() {
    initFlashSale();
    /* كود إحالة جاي في الرابط: بيتحفظ على الجهاز بس */
    try {
      var ref = new URLSearchParams(location.search).get("ref");
      if (ref) saveJSON("clothing_ref", String(ref).slice(0, 32));
    } catch (e) {}
    var reward = String(CFG.referralReward || "").trim();
    if (reward) $("referralText").textContent = reward;
    var prize = String(CFG.contestPrize || "").trim();
    if (prize) $("contestText").textContent =
      "اشتريتي طقم من عندنا؟ ابعتيلنا صورة طفلك وهو لابسه على واتساب. " + prize;
    var referralLink = function () {
      var phone = $("referralPhone").value.replace(/[^\d]/g, "");
      if (phone && !validEgyptMobile(phone)) {
        toast("اكتبي رقم موبايل مصري صحيح أو سيبيه فاضي");
        return null;
      }
      return storeShareUrl(phone);
    };
    $("referralShareBtn").addEventListener("click", function () {
      var url = referralLink(); if (!url) return;
      var msg = "شوفي متجر " + (CFG.storeName || "Rokia Store") +
        " لملابس الأطفال، تشكيلته حلوة والدفع عند الاستلام: " + url;
      if (navigator.share) {
        navigator.share({ title: CFG.storeName || "Rokia Store", text: msg, url: url })
          .catch(function () {});
      } else {
        window.open("https://wa.me/?text=" + encodeURIComponent(msg), "_blank");
      }
    });
    $("referralCopyBtn").addEventListener("click", function () {
      var url = referralLink(); if (!url) return;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(
          function () { toast("اتنسخ رابط الإحالة"); },
          function () { toast(url); });
      } else toast(url);
    });
    $("contestBtn").addEventListener("click", function () {
      var num = whatsappNumber();
      if (!num) { toast("ابعتيلنا الصورة على واتساب المتجر"); return; }
      var msg = "أهلًا " + (CFG.storeName || "Rokia Store") +
        "، دي صورة طفلي بالطقم اللي اشتريناه من عندكم، وموافقة على عرضها بعد إذني.";
      window.open("https://wa.me/" + num + "?text=" + encodeURIComponent(msg), "_blank");
    });
    var vip = loadJSON("clothing_vip", null);
    if (vip && vip.name) $("vipName").value = vip.name;
    if (vip && vip.phone) $("vipPhone").value = vip.phone;
    $("vipForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var name = $("vipName").value.trim();
      var phone = $("vipPhone").value.replace(/[^\d]/g, "");
      if (!name) { toast("اكتبي اسمك الأول"); return; }
      if (!validEgyptMobile(phone)) { toast("اكتبي رقم موبايل مصري صحيح"); return; }
      saveJSON("clothing_vip", { name: name, phone: phone });
      var num = whatsappNumber();
      if (!num) { toast("اتسجلتي عندنا، وهنبعتلك الجديد قريب"); return; }
      var msg = "أهلًا " + (CFG.storeName || "Rokia Store") + "، أنا " + name +
        " (" + phone + ") وعاوزة أشترك في قائمة VIP عشان يوصلني الجديد والعروض أول بأول.";
      window.open("https://wa.me/" + num + "?text=" + encodeURIComponent(msg), "_blank");
      toast("ابعتى رسالة الواتساب عشان اشتراكك يكمل");
    });
  }

  function init() {
    initTheme();
    initVoiceSearch();
    initStoreName();
    var gov = $("fGov");
    GOVERNORATES.forEach(function (g) {
      var o = document.createElement("option"); o.value = g; o.textContent = g; gov.appendChild(o);
    });
    gov.addEventListener("change", function () { renderCart(); saveCustomer(); });
    restoreCustomer();
    ["fName", "fPhone", "fCity", "fAddress"].forEach(function (id) {
      $(id).addEventListener("input", saveCustomer);
    });
    /* واتساب: الزراير مخفية تمامًا لحد ما الرقم يتحط في config.js */
    if (whatsappNumber()) {
      var wa = $("waFloat");
      wa.href = "https://wa.me/" + whatsappNumber() + "?text=" +
        encodeURIComponent("أهلًا Rokia Store، عندي استفسار عن منتج");
      wa.classList.remove("hidden");
      $("detailWhatsappBtn").classList.remove("hidden");
    }
    $("detailWhatsappBtn").addEventListener("click", orderWhatsappDetail);
    $("notifyBtn").addEventListener("click", notifyWhenAvailable);
    $("reserveBtn").addEventListener("click", reserveCurrent);
    $("sizeNotifyBtn").addEventListener("click", notifySizeAvailable);
    initWheel();
    $("printOrderBtn").addEventListener("click", printOrderSummary);
    $("detailFavBtn").addEventListener("click", function () {
      if (state.current) toggleFav(state.current.id);
    });
    $("detailShareBtn").addEventListener("click", shareCurrent);
    $("couponApplyBtn").addEventListener("click", function () {
      var code = $("couponInput").value.trim();
      if (!code) { toast("اكتبي كود الخصم الأول"); return; }
      var problem = couponProblem(findCoupon(code), cartTotals().subtotal);
      if (problem) { toast(problem); return; }
      state.couponCode = code.toUpperCase();
      saveJSON("clothing_coupon", state.couponCode);
      renderCart(); toast("اتفعّل الكوبون، الخصم ظهر في الملخص");
    });
    $("couponRemoveBtn").addEventListener("click", function () {
      state.couponCode = ""; saveJSON("clothing_coupon", "");
      $("couponInput").value = ""; renderCart();
    });
    $("trackForm").addEventListener("submit", trackOrder);
    $("successTrackBtn").addEventListener("click", function () {
      closeSheets();
      if (lastOrderCode) $("trackCode").value = lastOrderCode;
      var target = $("track");
      if (target) target.scrollIntoView({ behavior: "smooth" });
      var local = findLocalOrder($("trackCode").value, $("trackPhone").value);
      if (local) renderTrackResult(local);
    });
    var backTop = $("backTopBtn");
    window.addEventListener("scroll", function () {
      backTop.classList.toggle("show", window.scrollY > 600);
    }, { passive: true });
    backTop.addEventListener("click", function () {
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
    var searchInput = $("searchInput");
    searchInput.addEventListener("input", function (e) {
      state.search = e.target.value; renderGrid(); renderSearchSuggestions();
    });
    searchInput.addEventListener("focus", renderSearchSuggestions);
    searchInput.addEventListener("blur", function () {
      setTimeout(hideSearchSuggestions, 120);
    });
    searchInput.addEventListener("keydown", function (e) {
      if (!suggestionItems.length) return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        suggestionIndex = Math.min(suggestionItems.length - 1, suggestionIndex + 1);
        highlightSuggestion();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        suggestionIndex = Math.max(0, suggestionIndex - 1);
        highlightSuggestion();
      } else if (e.key === "Enter" && suggestionIndex >= 0) {
        e.preventDefault(); pickSuggestion(suggestionIndex);
      } else if (e.key === "Escape") hideSearchSuggestions();
    });
    document.addEventListener("click", function (e) {
      if (!e.target.closest || !e.target.closest(".search-wrap")) hideSearchSuggestions();
    });
    $("sortSelect").addEventListener("change", function (e) { state.sort = e.target.value; renderGrid(); });
    $("sizeFilter").addEventListener("change", function (e) { state.sizeFilter = e.target.value; renderGrid(); });
    $("colorFilter").addEventListener("change", function (e) { state.colorFilter = e.target.value; renderGrid(); });
    $("priceFilter").addEventListener("change", function (e) { state.priceFilter = e.target.value; renderGrid(); });
    $("clearFiltersBtn").addEventListener("click", clearFilters);
    $("giftWrap").addEventListener("change", renderCart);
    var openSizeGuide = function () { $("sizeModal").classList.remove("hidden"); };
    $("sizeGuideBtn").addEventListener("click", openSizeGuide);
    $("footerSizeGuideBtn").addEventListener("click", openSizeGuide);
    $("sizeModalClose").addEventListener("click", function () {
      $("sizeModal").classList.add("hidden");
    });
    $("sizeModal").addEventListener("click", function (e) {
      if (e.target === $("sizeModal")) $("sizeModal").classList.add("hidden");
    });
    $("sizeSuggestBtn").addEventListener("click", runSizeAssistant);
    ["childAge", "childHeight"].forEach(function (id) {
      $(id).addEventListener("keydown", function (e) {
        if (e.key === "Enter") { e.preventDefault(); runSizeAssistant(); }
      });
    });
    $("compareOpenBtn").addEventListener("click", function () {
      if (compareProducts().length < 2) { toast("اختاري منتجين على الأقل للمقارنة"); return; }
      renderCompareTable();
      $("compareModal").classList.remove("hidden");
    });
    $("compareClearBtn").addEventListener("click", function () {
      state.compare = []; saveJSON("clothing_compare", state.compare);
      syncCompareUI(); toast("اتمسحت المقارنة");
    });
    $("compareModalClose").addEventListener("click", function () {
      $("compareModal").classList.add("hidden");
    });
    $("compareModal").addEventListener("click", function (e) {
      if (e.target === $("compareModal")) $("compareModal").classList.add("hidden");
    });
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
      if (e.key === "Escape") {
        if (!$("quickModal").classList.contains("hidden")) closeQuickView();
        else if (!$("wheelModal").classList.contains("hidden")) $("wheelModal").classList.add("hidden");
        else if (!$("compareModal").classList.contains("hidden")) $("compareModal").classList.add("hidden");
        else if (!$("sizeModal").classList.contains("hidden")) $("sizeModal").classList.add("hidden");
        else if (lbOpen) closeLightbox(); else closeSheets();
      }
      else if (lbOpen && e.key === "ArrowLeft") setGallery(state.galleryIndex + 1);
      else if (lbOpen && e.key === "ArrowRight") setGallery(state.galleryIndex - 1);
    });
    $("qtyPlus").addEventListener("click", function () {
      var max = state.current && state.current.stock != null ? Math.max(0, Number(state.current.stock)) : 99;
      if (state.qty < max) state.qty++;
      $("qtyVal").textContent = state.qty;
      updateShipCalc();
    });
    $("qtyMinus").addEventListener("click", function () {
      if (state.qty > 1) state.qty--;
      $("qtyVal").textContent = state.qty;
      updateShipCalc();
    });
    $("addToCartBtn").addEventListener("click", addToCart);
    $("galleryPrev").addEventListener("click", function () { setGallery(state.galleryIndex - 1); });
    $("galleryNext").addEventListener("click", function () { setGallery(state.galleryIndex + 1); });
    $("detailImg").addEventListener("click", openLightbox);
    /* تكبير عند تمرير الماوس على الشاشات الكبيرة بس — اللمس واللايت بوكس زي ما هما */
    var detailImg = $("detailImg"), detailGallery = $("detailGallery");
    var canHoverZoom = function () {
      return window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine) and (min-width: 900px)").matches;
    };
    detailGallery.addEventListener("mousemove", function (e) {
      if (!canHoverZoom() || e.target !== detailImg) return;
      var r = detailGallery.getBoundingClientRect();
      var x = Math.max(0, Math.min(100, (e.clientX - r.left) / r.width * 100));
      var y = Math.max(0, Math.min(100, (e.clientY - r.top) / r.height * 100));
      detailImg.style.transformOrigin = x + "% " + y + "%";
      detailImg.classList.add("zooming");
    });
    detailGallery.addEventListener("mouseleave", function () {
      detailImg.classList.remove("zooming");
      detailImg.style.transformOrigin = "50% 50%";
    });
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
    $("shareCartBtn").addEventListener("click", shareCart);
    $("reorderBtn").addEventListener("click", reorderLast);
    initGiftFinder();
    initMarketing();
    initAnalytics();
    initCurrency();
    initCartReminder();
    initFloatMessages();
    initNotifications();
    initExtras();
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
      price.textContent=p.price?displayMoney(p.price):"السعر عند التأكيد بالتليفون";
      Array.prototype.forEach.call(dots.children,function(d,j){d.classList.toggle("on",j===idx);});
      box.onclick=function(){openProduct(p.id);};
    }
    show(0);
    clearInterval(heroTimer);
    heroTimer=setInterval(function(){show(idx+1);},3500);
  }
})();
