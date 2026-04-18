const state = {
  menu: null,
  qty: new Map(),
  orderId: null,
  qr: null
};

function money(x) {
  if (typeof x !== "number") return "—";
  return new Intl.NumberFormat("ru-RU").format(x) + " ₽";
}

function setStatus(html) {
  document.getElementById("result").innerHTML = html;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

const FALLBACK_IMG =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120'%3E%3Crect width='100%25' height='100%25' fill='%2310131a'/%3E%3C/svg%3E";

function createItemRow(it) {
  const row = document.createElement("div");
  row.className = "item";

  const img = document.createElement("img");
  img.loading = "lazy";
  img.src = it.imageUrl || FALLBACK_IMG;
  img.alt = it.name;
  img.onerror = () => {
    img.onerror = null;
    img.src = FALLBACK_IMG;
  };

  const info = document.createElement("div");
  info.className = "info";
  info.innerHTML = `<div class="name">${escapeHtml(it.name)}</div><div class="price">${money(it.cost)}</div>`;

  const controls = document.createElement("div");
  controls.className = "qty";

  const minus = document.createElement("button");
  minus.className = "btn";
  minus.textContent = "−";
  minus.onclick = () => changeQty(it.id, -1);

  const pill = document.createElement("div");
  pill.className = "pill";
  pill.id = `qty-${it.id}`;
  pill.textContent = String(state.qty.get(it.id) || 0);

  const plus = document.createElement("button");
  plus.className = "btn";
  plus.textContent = "+";
  plus.onclick = () => changeQty(it.id, +1);

  controls.appendChild(minus);
  controls.appendChild(pill);
  controls.appendChild(plus);

  row.appendChild(img);
  row.appendChild(info);
  row.appendChild(controls);

  return row;
}

function renderAllSections(sections) {
  const basesRoot = document.getElementById("bases");
  const toppingsRoot = document.getElementById("toppings");
  const decorRoot = document.getElementById("decor");

  if (toppingsRoot && toppingsRoot.closest(".card")) {
    toppingsRoot.closest(".card").style.display = "none";
  }
  if (decorRoot && decorRoot.closest(".card")) {
    decorRoot.closest(".card").style.display = "none";
  }

  const baseCard = basesRoot ? basesRoot.closest(".card") : null;
  if (baseCard) {
    const h2 = baseCard.querySelector("h2");
    if (h2) h2.textContent = "Меню — все разделы";
  }

  basesRoot.innerHTML = "";

  if (!sections || !sections.length) {
    basesRoot.innerHTML = '<div class="small">Пусто.</div>';
    return;
  }

  for (const section of sections) {
    const wrap = document.createElement("div");
    wrap.className = "menu-section";
    wrap.style.marginBottom = "20px";

    const title = document.createElement("h3");
    title.textContent = section.title;
    title.style.margin = "0 0 10px 0";

    const list = document.createElement("div");
    list.className = "list";

    for (const it of section.items || []) {
      list.appendChild(createItemRow(it));
    }

    wrap.appendChild(title);
    wrap.appendChild(list);
    basesRoot.appendChild(wrap);
  }
}

function changeQty(id, delta) {
  const cur = state.qty.get(id) || 0;
  const next = Math.max(0, cur + delta);
  state.qty.set(id, next);

  const pill = document.getElementById(`qty-${id}`);
  if (pill) pill.textContent = String(next);

  updateSummary();
}

function getAllItems() {
  if (!state.menu) return [];
  if (Array.isArray(state.menu.sections) && state.menu.sections.length) {
    return state.menu.sections.flatMap(s => s.items || []);
  }
  return [
    ...(state.menu.groups?.base || []),
    ...(state.menu.groups?.topping || []),
    ...(state.menu.groups?.decor || []),
    ...(state.menu.groups?.other || [])
  ];
}

function updateSummary() {
  let count = 0;
  let cost = 0;

  const all = getAllItems();
  const byId = new Map(all.map(x => [x.id, x]));

  for (const [id, q] of state.qty.entries()) {
    if (q <= 0) continue;
    const it = byId.get(id);
    if (!it) continue;
    count += q;
    if (typeof it.cost === "number") cost += it.cost * q;
  }

  document.getElementById("sumCount").textContent = String(count);
  document.getElementById("sumCost").textContent = money(cost);
}

async function loadMenu() {
  setStatus("Загружаю меню...");

  const r = await fetch("/menu/active");
  const j = await r.json();

  if (!r.ok || !j.ok) {
    throw new Error(j.error || "Не удалось загрузить меню.");
  }

  state.menu = j;
  renderAllSections(j.sections || []);
  updateSummary();

  setStatus(
    `<div class="ok">Меню загружено: ${escapeHtml(j.snapshot.title || "без названия")}</div>` +
    `<div class="small">snapshot: ${escapeHtml(j.snapshot.id)}</div>`
  );
}

async function syncMenu() {
  setStatus("Синхронизирую меню из Presto...");

  const r = await fetch("/admin/sync-menu", { method: "POST" });
  const j = await r.json();

  if (!r.ok || !j.ok) {
    throw new Error(j.error || "Синхронизация не удалась");
  }

  await loadMenu();
}

function buildItemsPayload() {
  const items = [];
  for (const [id, q] of state.qty.entries()) {
    if (q > 0) items.push({ menu_item_id: id, qty: q });
  }
  return items;
}

async function createOrder() {
  const donorPhone = document.getElementById("donorPhone").value.trim();
  const donorName = document.getElementById("donorName").value.trim();
  const donorTg = document.getElementById("donorTg").value.trim();

  const recName = document.getElementById("recName").value.trim();
  const recPhone = document.getElementById("recPhone").value.trim();
  const giftMsg = document.getElementById("giftMsg").value.trim();

  const items = buildItemsPayload();

  if (!items.length) throw new Error("Сначала выбери позиции.");
  if (!donorPhone) throw new Error("Укажи телефон дарителя.");

  setStatus("Создаю заказ...");

  const r = await fetch("/orders", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      donor: {
        phone: donorPhone,
        name: donorName || undefined,
        tg: donorTg || undefined
      },
      recipient: {
        name: recName || undefined,
        phone: recPhone || undefined
      },
      gift_message: giftMsg || undefined,
      items
    })
  });

  const j = await r.json();

  if (!r.ok || !j.ok) {
    throw new Error(j.error || "Не удалось создать заказ");
  }

  state.orderId = j.order.id;
  state.qr = j.qr;

  document.getElementById("btnSend").disabled = false;

  setStatus(`
    <div class="ok">Заказ создан в БД. ID: ${escapeHtml(j.order.id)}</div>
    <div class="small">PROMO: ${escapeHtml(j.order.promoCode)} | PROMO_V2: ${escapeHtml(j.order.promoV2)}</div>
    <div class="qr">
      <img src="${j.qr}" alt="QR" />
      <div><div class="small">QR ведёт на: /qr/&lt;token&gt;</div></div>
    </div>
  `);
}

async function sendToPresto() {
  if (!state.orderId) throw new Error("Сначала создай заказ.");

  setStatus("Отправляю в Presto...");

  const r = await fetch(`/orders/${encodeURIComponent(state.orderId)}/send-to-presto`, {
    method: "POST"
  });

  const j = await r.json();

  if (!r.ok || !j.ok) {
    throw new Error(j.error || "Не удалось отправить в Presto");
  }

  const ext = j.updated?.prestoExternalId || "—";

  setStatus(`
    <div class="ok">Отправлено в Presto ✅</div>
    <div class="small">prestoExternalId: ${escapeHtml(ext)}</div>
    <div class="small">Статус: ${escapeHtml(j.updated?.status || "")}</div>
  `);
}

document.getElementById("btnSync").addEventListener("click", () => {
  syncMenu().catch(e => setStatus(`<div class="err">${escapeHtml(e.message)}</div>`));
});

document.getElementById("btnCreate").addEventListener("click", () => {
  createOrder().catch(e => setStatus(`<div class="err">${escapeHtml(e.message)}</div>`));
});

document.getElementById("btnSend").addEventListener("click", () => {
  sendToPresto().catch(e => setStatus(`<div class="err">${escapeHtml(e.message)}</div>`));
});

loadMenu().catch(e => {
  setStatus(
    `<div class="err">Не удалось загрузить меню: ${escapeHtml(e.message)}</div>` +
    `<div class="small">Нажми «Синхронизировать меню».</div>`
  );
});
