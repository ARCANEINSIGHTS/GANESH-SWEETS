import { supabase, formatINR, formatQty, escapeHTML } from "./supabase.js";
import { requireAuth } from "./auth.js";
import { renderAppChrome, getInstantSidebarContext } from "./permissions.js";

let authCtx = null;
let categories = [];
let products = [];

function showAlert(msg, isError = false) {
  const el = document.getElementById("page-alert");
  el.className = isError ? "alert alert-error" : "alert alert-success";
  el.textContent = msg;
  el.style.display = "block";
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function openProductModal(prod = null) {
  const modal = document.getElementById("product-modal");
  const titleEl = document.getElementById("product-modal-title");
  const saveBtn = document.getElementById("save-product-btn");
  const initialStockGroup = document.getElementById("initial-stock-group");

  document.getElementById("product-form").reset();
  document.getElementById("edit-product-id").value = "";

  if (prod) {
    titleEl.textContent = `Edit Product: ${prod.name}`;
    saveBtn.textContent = "Update Product";
    initialStockGroup.style.display = "none";

    document.getElementById("edit-product-id").value = prod.id;
    document.getElementById("prod-name").value = prod.name;
    document.getElementById("prod-category").value = prod.category_id || "";
    document.getElementById("prod-selling-price").value = prod.selling_price;
    document.getElementById("prod-purchase-price").value = prod.purchase_price ?? "";
    document.getElementById("prod-unit").value = prod.unit;
    document.getElementById("prod-min-stock").value = prod.min_stock_level;
    document.getElementById("prod-expiry-date").value = prod.expiry_date || "";
  } else {
    titleEl.textContent = "Add New Product";
    saveBtn.textContent = "Save Product";
    initialStockGroup.style.display = "flex";
    document.getElementById("prod-min-stock").value =
      authCtx?.shopSettings?.default_low_stock_threshold ?? 15;
    document.getElementById("prod-expiry-date").value = "";
  }

  modal.classList.add("open");
}

function closeProductModal() {
  document.getElementById("product-modal").classList.remove("open");
}

function openCategoryModal() {
  document.getElementById("category-form").reset();
  document.getElementById("category-modal").classList.add("open");
}

function closeCategoryModal() {
  document.getElementById("category-modal").classList.remove("open");
}

function renderCategoryControls() {
  const selectedCat = document.getElementById("filter-category").value;
  const prodSelect = document.getElementById("prod-category");
  const filterSelect = document.getElementById("filter-category");
  const pillsBar = document.getElementById("category-pills-bar");

  const optionsHtml = categories
    .map((c) => `<option value="${c.id}">${escapeHTML(c.name)}</option>`)
    .join("");

  prodSelect.innerHTML = `<option value="">Uncategorized</option>${optionsHtml}`;
  filterSelect.innerHTML = `<option value="">All Categories</option>${optionsHtml}`;
  filterSelect.value = selectedCat;

  const allPill = `<button type="button" class="cat-pill-chip ${!selectedCat ? "active" : ""}" data-filter-pill="">All Items (${products.length})</button>`;

  const catPills = categories
    .map((c) => {
      const count = products.filter((p) => p.category_id === c.id).length;
      const isActive = selectedCat === c.id;
      return `
        <div class="cat-pill-chip ${isActive ? "active" : ""}" data-filter-pill="${c.id}">
          <span>${escapeHTML(c.name)} (${count})</span>
          <button type="button" class="cat-pill-del" data-del-cat="${c.id}" title="Delete category">×</button>
        </div>`;
    })
    .join("");

  pillsBar.innerHTML = `${allPill}${catPills}`;
}

async function loadCategories() {
  const { data, error } = await supabase
    .from("categories")
    .select("id, name, description")
    .order("name", { ascending: true });

  if (error) throw error;
  categories = data || [];
  renderCategoryControls();
}

async function loadProducts() {
  const { data, error } = await supabase
    .from("products")
    .select(`
      id, name, category_id, selling_price, purchase_price,
      current_stock, unit, min_stock_level, expiry_date, image_url, is_active,
      categories ( id, name )
    `)
    .eq("is_active", true)
    .order("name", { ascending: true });

  if (error) throw error;
  products = data || [];
  renderCategoryControls();
  renderProductsGrid();
}

function getInitials(name) {
  const parts = String(name || "GS").trim().split(/\s+/);
  return ((parts[0]?.[0] || "") + (parts[1]?.[0] || parts[0]?.[1] || "")).toUpperCase() || "GS";
}

function renderProductsGrid() {
  const search = document.getElementById("search-products").value.trim().toLowerCase();
  const catFilter = document.getElementById("filter-category").value;
  const grid = document.getElementById("products-showcase-grid");

  const filtered = products.filter((p) => {
    const matchesSearch = !search || p.name.toLowerCase().includes(search);
    const matchesCat = !catFilter || p.category_id === catFilter;
    return matchesSearch && matchesCat;
  });

  if (!filtered.length) {
    grid.innerHTML = `<div class="card-white empty-state" style="grid-column:1/-1;">No matching products found. Click <strong>+ Add Product</strong> to add one.</div>`;
    return;
  }

  grid.innerHTML = filtered
    .map((p) => {
      const catLabel = escapeHTML(p.categories?.name || "Uncategorized");
      const mediaContent = p.image_url
        ? `<img src="${escapeHTML(p.image_url)}" alt="${escapeHTML(p.name)}" />`
        : `<div class="product-placeholder-emblem">${escapeHTML(getInitials(p.name))}</div>`;

      return `
        <article class="product-showcase-card">
          <div class="product-card-media">
            ${mediaContent}
          </div>

          <div>
            <h3 class="product-card-title">${escapeHTML(p.name)}</h3>
            <div class="product-card-footer">
              <span class="product-cat-tag">${catLabel}</span>
              <span class="product-price-text">${formatINR(p.selling_price)}</span>
            </div>
            <div class="product-card-meta">
              <span>Stock: <strong>${formatQty(p.current_stock)} ${escapeHTML(p.unit)}</strong></span>
              <div class="product-card-actions">
                <button type="button" class="icon-action-btn" data-edit-prod="${p.id}">Edit</button>
                <button type="button" class="icon-action-btn danger" data-del-prod="${p.id}">Delete</button>
              </div>
            </div>
          </div>
        </article>`;
    })
    .join("");
}

async function uploadProductImage(file) {
  if (!file) return null;
  const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
  const path = `${authCtx.profile.shop_id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

  const { error } = await supabase.storage
    .from("product-images")
    .upload(path, file, { upsert: true });

  if (error) throw new Error(`Image upload failed: ${error.message}`);

  const { data } = supabase.storage.from("product-images").getPublicUrl(path);
  return data.publicUrl;
}

async function init() {
  const instantCtx = getInstantSidebarContext();
  if (instantCtx) {
    renderAppChrome({
      profile: instantCtx.profile,
      shopSettings: instantCtx.shopSettings,
      activePage: "products.html",
      pageTitle: "Products & Categories",
    });
  }

  authCtx = await requireAuth({ adminOnly: true });
  if (!authCtx) return;

  renderAppChrome({
    profile: authCtx.profile,
    shopSettings: authCtx.shopSettings,
    activePage: "products.html",
    pageTitle: "Products & Categories",
  });

  await Promise.all([loadCategories(), loadProducts()]);

  // Modal triggers
  document.getElementById("open-add-product-btn").addEventListener("click", () => openProductModal(null));
  document.getElementById("close-product-modal").addEventListener("click", closeProductModal);
  document.getElementById("cancel-product-modal").addEventListener("click", closeProductModal);

  document.getElementById("open-add-category-btn").addEventListener("click", openCategoryModal);
  document.getElementById("close-category-modal").addEventListener("click", closeCategoryModal);
  document.getElementById("cancel-category-modal").addEventListener("click", closeCategoryModal);

  // Add custom unit to datalist
  document.getElementById("add-custom-unit-btn")?.addEventListener("click", () => {
    const unitInput = document.getElementById("prod-unit");
    const datalist = document.getElementById("unit-presets");
    let val = (unitInput.value || "").trim();

    if (!val) {
      const entered = prompt("Enter new unit name (e.g., Gram, Piece, Box, Litre):");
      if (!entered || !entered.trim()) return;
      val = entered.trim();
      unitInput.value = val;
    }

    const exists = Array.from(datalist.options).some(
      (opt) => opt.value.toLowerCase() === val.toLowerCase()
    );
    if (!exists) {
      const opt = document.createElement("option");
      opt.value = val;
      datalist.appendChild(opt);
    }

    showAlert(`Unit "${val}" added to unit options.`);
  });

  // Add Category
  document.getElementById("category-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const saveBtn = document.getElementById("save-category-btn");
    const name = document.getElementById("cat-name").value.trim();
    const description = document.getElementById("cat-desc").value.trim();
    if (!name) return;

    saveBtn.disabled = true;
    try {
      const { error } = await supabase.from("categories").insert({
        shop_id: authCtx.profile.shop_id,
        name,
        description: description || null,
      });
      if (error) throw error;

      closeCategoryModal();
      showAlert(`Category "${name}" added.`);
      await loadCategories();
    } catch (err) {
      showAlert(err.message, true);
    } finally {
      saveBtn.disabled = false;
    }
  });

  // Category pills: filter or delete
  document.getElementById("category-pills-bar").addEventListener("click", async (e) => {
    const delBtn = e.target.closest("[data-del-cat]");
    if (delBtn) {
      e.stopPropagation();
      if (!confirm("Delete this category? Products in it will become Uncategorized.")) return;

      const { error } = await supabase.from("categories").delete().eq("id", delBtn.dataset.delCat);
      if (error) {
        showAlert(error.message, true);
        return;
      }
      if (document.getElementById("filter-category").value === delBtn.dataset.delCat) {
        document.getElementById("filter-category").value = "";
      }
      showAlert("Category deleted.");
      await Promise.all([loadCategories(), loadProducts()]);
      return;
    }

    const pill = e.target.closest("[data-filter-pill]");
    if (pill) {
      document.getElementById("filter-category").value = pill.dataset.filterPill;
      renderCategoryControls();
      renderProductsGrid();
    }
  });

  // Save or Update Product
  document.getElementById("product-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("save-product-btn");
    btn.disabled = true;

    try {
      const editId = document.getElementById("edit-product-id").value;
      const name = document.getElementById("prod-name").value.trim();
      const categoryId = document.getElementById("prod-category").value || null;
      const sellingPrice = Number(document.getElementById("prod-selling-price").value);
      const purchaseRaw = document.getElementById("prod-purchase-price").value;
      const purchasePrice = purchaseRaw === "" ? null : Number(purchaseRaw);
      const unit = document.getElementById("prod-unit").value.trim() || "Kg";
      const minStock = Number(document.getElementById("prod-min-stock").value || 15);
      const expiryRaw = document.getElementById("prod-expiry-date").value.trim();
      const expiryDate = expiryRaw ? expiryRaw : null;
      const imageFile = document.getElementById("prod-image").files[0];

      if (!name || Number.isNaN(sellingPrice) || sellingPrice < 0) {
        throw new Error("Please enter a valid product name and selling price.");
      }

      const uploadedUrl = await uploadProductImage(imageFile);

      if (editId) {
        const updates = {
          name,
          category_id: categoryId,
          selling_price: sellingPrice,
          purchase_price: purchasePrice,
          unit,
          min_stock_level: minStock,
          expiry_date: expiryDate,
        };
        if (uploadedUrl) updates.image_url = uploadedUrl;

        const { data: updatedRow, error } = await supabase
          .from("products")
          .update(updates)
          .eq("id", editId)
          .select()
          .single();

        if (error) throw error;
        if (!updatedRow) throw new Error("Product update did not return a saved record.");

        closeProductModal();
        showAlert(`Product "${updatedRow.name}" updated.`);
      } else {
        const initialStock = Number(document.getElementById("prod-initial-stock").value || 0);
        const { data: createdRow, error } = await supabase.rpc("create_product_with_stock", {
          p_name: name,
          p_category_id: categoryId,
          p_selling_price: sellingPrice,
          p_purchase_price: purchasePrice,
          p_initial_stock: initialStock,
          p_unit: unit,
          p_min_stock_level: minStock,
          p_image_url: uploadedUrl,
        });
        if (error) throw error;

        // Safely set expiry_date if provided without breaking RPC signature
        if (expiryDate) {
          const createdId = createdRow?.id || createdRow?.product_id;
          if (createdId) {
            await supabase
              .from("products")
              .update({ expiry_date: expiryDate })
              .eq("id", createdId);
          } else {
            await supabase
              .from("products")
              .update({ expiry_date: expiryDate })
              .eq("name", name)
              .eq("shop_id", authCtx.profile.shop_id)
              .order("created_at", { ascending: false })
              .limit(1);
          }
        }

        closeProductModal();
        showAlert(`Product "${name}" added.`);
      }

      await loadProducts();
    } catch (err) {
      closeProductModal();
      showAlert(err.message, true);
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById("search-products").addEventListener("input", renderProductsGrid);
  document.getElementById("filter-category").addEventListener("change", () => {
    renderCategoryControls();
    renderProductsGrid();
  });

  // Edit / Delete Product from Showcase Grid
  document.getElementById("products-showcase-grid").addEventListener("click", async (e) => {
    const editBtn = e.target.closest("[data-edit-prod]");
    if (editBtn) {
      const prod = products.find((x) => x.id === editBtn.dataset.editProd);
      if (prod) openProductModal(prod);
      return;
    }

    const delBtn = e.target.closest("[data-del-prod]");
    if (delBtn) {
      const prod = products.find((x) => x.id === delBtn.dataset.delProd);
      if (!prod) return;
      if (!confirm(`Remove "${prod.name}" from active products?`)) return;

      const { error } = await supabase
        .from("products")
        .update({ is_active: false })
        .eq("id", prod.id);

      if (error) {
        showAlert(error.message, true);
        return;
      }
      showAlert(`Product "${prod.name}" removed.`);
      await loadProducts();
    }
  });
}

init();