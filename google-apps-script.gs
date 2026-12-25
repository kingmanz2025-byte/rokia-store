/**
 * ربط متجر الملابس بـ Google Sheet
 * ---------------------------------
 * - شيت «المنتجات»: الموقع بيقرا منه المنتجات (GET ?action=products)
 * - شيت «الطلبات»: كل طلب جديد بييجي من الموقع بيتسجل فيه سطر (POST)
 *   وبيرجع للزبون كود طلب.
 * - تتبع الطلب: GET ?action=track&code=...&phone=... بيرجع حالة الطلب
 *   من عمود «الحالة» — غيّر الحالة في الشيت (تأكيد/شحن/توصيل/ملغي)
 *   وهتظهر للزبونة في قسم «تتبع طلبك» على أي جهاز.
 *
 * طريقة التركيب موجودة خطوة بخطوة في ملف README.
 * ملحوظة أمان: رابط الـ Web App بيكون عام (أي حد معاه الرابط يقدر يبعت طلب)،
 * فالكود بيتحقق من البيانات الأساسية، وانت بتأكد كل طلب بالتليفون قبل الشحن.
 */

// ===== الإعدادات — عدّل هنا بس =====
var CONFIG = {
  PRODUCTS_SHEET: "المنتجات",
  ORDERS_SHEET: "الطلبات",
  // إيميل يوصله تنبيه بكل طلب جديد (اختياري) — سيبه فاضي لو مش عاوز تنبيه
  NOTIFY_EMAIL: "",
  STORE_NAME: "متجر الملابس"
};

var PRODUCT_HEADERS = ["id", "name", "category", "price", "oldPrice", "image",
                       "sizes", "colors", "stock", "available", "description"];
var ORDER_HEADERS = ["رقم الطلب", "التاريخ", "الاسم", "الموبايل", "المحافظة",
                     "المدينة/الحي", "العنوان", "ملاحظات", "المنتجات",
                     "المجموع", "الكوبون", "الخصم", "الشحن", "الإجمالي", "الدفع", "الحالة"];

/** شغّل الدالة دي مرة واحدة من محرر Apps Script عشان تنشئ الشيتين بالعناوين. */
function setupSheets() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var products = ss.getSheetByName(CONFIG.PRODUCTS_SHEET) || ss.insertSheet(CONFIG.PRODUCTS_SHEET);
  if (products.getLastRow() === 0) {
    products.appendRow(PRODUCT_HEADERS);
    products.appendRow(["example-1", "منتج مثال — تيشيرت قطن", "رجالي", 299, 399,
      "assets/placeholder-tshirt.svg", "M, L, XL", "أبيض, أسود", 10, true,
      "منتج مثال — استبدله بمنتج حقيقي"]);
    products.setFrozenRows(1);
  }
  var orders = ss.getSheetByName(CONFIG.ORDERS_SHEET) || ss.insertSheet(CONFIG.ORDERS_SHEET);
  if (orders.getLastRow() === 0) {
    orders.appendRow(ORDER_HEADERS);
    orders.setFrozenRows(1);
  }
}

function doGet(e) {
  var action = e && e.parameter ? e.parameter.action : "";
  if (action === "products") {
    return jsonOut({ ok: true, products: readProducts() });
  }
  if (action === "track") {
    return jsonOut(trackOrder(e.parameter.code, e.parameter.phone));
  }
  return jsonOut({ ok: true, message: CONFIG.STORE_NAME + " — الخدمة شغالة" });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var order = JSON.parse(e.postData.contents);
    var error = validateOrder(order);
    if (error) return jsonOut({ ok: false, error: error });

    var orderNumber = "ORD-" + Utilities.formatDate(new Date(), "Africa/Cairo", "yyMMdd") +
      "-" + Math.floor(1000 + Math.random() * 9000);

    var itemsText = order.items.map(function (i) {
      return i.name + (i.size ? " | مقاس " + i.size : "") +
        (i.color ? " | لون " + i.color : "") + " | عدد " + i.qty +
        " | " + i.lineTotal + " ج.م";
    }).join("\n");

    var sheet = getOrCreateSheet(CONFIG.ORDERS_SHEET, ORDER_HEADERS);
    sheet.appendRow([
      orderNumber,
      new Date(),
      order.customer.name,
      "'" + order.customer.phone, // علامة ' عشان الصفر اللي في أول الرقم ما يضيعش
      order.customer.governorate,
      order.customer.city,
      order.customer.address,
      order.customer.notes || "",
      itemsText,
      Number(order.subtotal || 0),
      order.coupon ? String(order.coupon.code || "") : "",
      Number(order.discount || 0),
      Number(order.shipping || 0),
      Number(order.total || 0),
      order.payment || "الدفع عند الاستلام",
      "جديد — محتاج تأكيد بالتليفون"
    ]);

    if (CONFIG.NOTIFY_EMAIL) {
      MailApp.sendEmail({
        to: CONFIG.NOTIFY_EMAIL,
        subject: "طلب جديد " + orderNumber + " — " + CONFIG.STORE_NAME,
        body: "الاسم: " + order.customer.name + "\n" +
              "الموبايل: " + order.customer.phone + "\n" +
              "العنوان: " + order.customer.governorate + " — " + order.customer.city +
              " — " + order.customer.address + "\n\n" + itemsText +
              "\n\nالإجمالي عند الاستلام: " + order.total + " ج.م"
      });
    }
    return jsonOut({ ok: true, orderNumber: orderNumber });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

/** تتبع طلب بالكود + رقم الموبايل — الحالة بتتقرا من عمود «الحالة» في الشيت. */
function trackOrder(code, phone) {
  code = String(code || "").trim().toUpperCase();
  phone = String(phone || "").replace(/[^\d]/g, "");
  if (!code || !phone) return { ok: false, error: "الكود أو الرقم ناقص" };
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.ORDERS_SHEET);
  if (!sheet || sheet.getLastRow() < 2) return { ok: false, error: "الطلب مش موجود" };
  var values = sheet.getDataRange().getValues();
  var headers = values[0].map(function (h) { return String(h).trim(); });
  var col = function (name) { return headers.indexOf(name); };
  for (var r = 1; r < values.length; r++) {
    var rowCode = String(values[r][col("رقم الطلب")] || "").trim().toUpperCase();
    var rowPhone = String(values[r][col("الموبايل")] || "").replace(/[^\d]/g, "");
    if (rowCode === code && rowPhone === phone) {
      var statusText = String(values[r][col("الحالة")] || "");
      return { ok: true, order: {
        code: rowCode,
        status: mapStatus(statusText),
        statusText: statusText,
        total: Number(values[r][col("الإجمالي")] || 0)
      } };
    }
  }
  return { ok: false, error: "الطلب مش موجود" };
}

/** تحويل نص الحالة في الشيت لمفتاح الحالة اللي الموقع بيفهمه. */
function mapStatus(text) {
  text = String(text || "");
  if (text.indexOf("ملغي") !== -1 || text.indexOf("إلغاء") !== -1) return "cancelled";
  if (text.indexOf("توصيل") !== -1 || text.indexOf("اتسلم") !== -1) return "delivered";
  if (text.indexOf("شحن") !== -1) return "shipped";
  if (text.indexOf("تأكيد") !== -1 && text.indexOf("محتاج") === -1) return "confirmed";
  return "received";
}

function readProducts() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.PRODUCTS_SHEET);
  if (!sheet || sheet.getLastRow() < 2) return [];
  var values = sheet.getDataRange().getValues();
  var headers = values[0].map(function (h) { return String(h).trim(); });
  var products = [];
  for (var r = 1; r < values.length; r++) {
    var row = {};
    headers.forEach(function (h, c) { row[h] = values[r][c]; });
    if (!row.name) continue;
    products.push({
      id: String(row.id || ("row-" + r)),
      name: String(row.name),
      category: String(row.category || ""),
      price: Number(row.price || 0),
      oldPrice: row.oldPrice === "" || row.oldPrice == null ? null : Number(row.oldPrice),
      image: String(row.image || "assets/placeholder.svg"),
      sizes: splitList(row.sizes),
      colors: splitList(row.colors),
      stock: row.stock === "" || row.stock == null ? 99 : Number(row.stock),
      available: row.available !== false && String(row.available).toLowerCase() !== "false",
      description: String(row.description || "")
    });
  }
  return products;
}

function validateOrder(order) {
  if (!order || !order.customer || !Array.isArray(order.items) || !order.items.length) {
    return "الطلب ناقص";
  }
  var c = order.customer;
  if (!c.name || String(c.name).trim().length < 3) return "الاسم ناقص";
  if (!/^01[0125]\d{8}$/.test(String(c.phone || ""))) return "رقم الموبايل مش صح";
  if (!c.governorate || !c.city || !c.address) return "العنوان ناقص";
  for (var i = 0; i < order.items.length; i++) {
    var it = order.items[i];
    if (!it.name || !(Number(it.qty) > 0) || !(Number(it.price) >= 0)) return "منتج غير سليم في الطلب";
  }
  return "";
}

function splitList(v) {
  if (Array.isArray(v)) return v;
  return String(v || "").split(/[,،]/).map(function (s) { return s.trim(); }).filter(Boolean);
}

function getOrCreateSheet(name, headers) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(name) || ss.insertSheet(name);
  if (sheet.getLastRow() === 0) { sheet.appendRow(headers); sheet.setFrozenRows(1); }
  return sheet;
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
