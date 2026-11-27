const DEFAULT_PAGE_SIZE = 50;
const GOOGLE_CLIENT_ID = "409941139053-jnts0off9gf3eea50b9cqa9mfi12qnhf.apps.googleusercontent.com";
let pageSize = DEFAULT_PAGE_SIZE;
let emails = [];
let currentFolder = "INBOX";
let sortField = "date";
let sortDirection = "desc";
let searchQuery = "";
let selectedIds = new Set();
let accessToken = null;
let tokenClient = null;
let realGmailMode = false;
let gmailLoading = false;
let gmailLoadError = "";
let pageTokens = [null];
let currentPage = 0;
let nextPageToken = null;
let resultSizeEstimate = 0;
let gmailLabels = [];
let currentFolderName = "Hộp thư đến";
let contextEmail = null;
let loadedFolder = null;
let loadedQuery = "";
let loadedPage = 0;
let loadedPageSize = DEFAULT_PAGE_SIZE;
let emailLoadGeneration = 0;
let gmailProgress = "";
let activeMessageBody = null;
let activeMessageSnippet = "";
let restoreTokenOnReady = false;
let sessionExpiresAt = 0;
const SESSION_KEY = "mailhub-session";
const EMAIL_CACHE_KEY = "mailhub-emails";
const LABEL_CACHE_KEY = "mailhub-labels";
const PROFILE_CACHE_KEY = "mailhub-profile";

function persistLocalValue(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (error) {
    if (error && (error.name === "QuotaExceededError" || error.code === 22 || error.code === 1014)) {
      console.warn("Mailhub browser storage is full; this update was not cached.");
      showToast("Bộ nhớ trình duyệt đã đầy; dữ liệu mới chưa được lưu vào cache.");
      return false;
    }
    throw error;
  }
}

const mailList = document.getElementById("mailList");
const emptyState = document.getElementById("emptyState");
const searchInput = document.getElementById("searchInput");
const sortButton = document.getElementById("sortButton");
const sortLabel = document.getElementById("sortLabel");
const selectAll = document.getElementById("selectAll");
const selectedCount = document.getElementById("selectedCount");
const folderTitle = document.getElementById("folderTitle");
const mailSummary = document.getElementById("mailSummary");
const toast = document.getElementById("toast");
const authScreen = document.getElementById("authScreen");
const appShell = document.getElementById("appShell");
const authError = document.getElementById("authError");
const sortMenu = document.getElementById("sortMenu");
const sortColumn = document.getElementById("sortColumn");
const sortDirectionSelect = document.getElementById("sortDirection");
const pageStatus = document.getElementById("pageStatus");
const previousPageButton = document.getElementById("previousPage");
const nextPageButton = document.getElementById("nextPage");
const pageSizeSelect = document.getElementById("pageSizeSelect");
const mailNav = document.getElementById("mailNav");
const emailContextMenu = document.getElementById("emailContextMenu");
const messageModal = document.getElementById("messageModal");
const messageDetailFrame = document.getElementById("messageDetailFrame");
const loadRemoteImagesButton = document.getElementById("loadRemoteImages");
const contextLabelMenu = document.getElementById("applyLabels");
const contextMoveMenu = document.getElementById("moveToLabels");

function saveEmails() {
  if (realGmailMode) {
    persistLocalValue(EMAIL_CACHE_KEY, JSON.stringify({
      emails,
      folder: currentFolder,
      folderName: currentFolderName,
      query: searchQuery,
      page: currentPage,
      pageSize: pageSize === Infinity ? "all" : pageSize,
      pageTokens,
      nextPageToken,
      resultSizeEstimate
    }));
  }
}

function initials(name) {
  return name.split(" ").map(part => part[0]).join("").slice(0, 2).toUpperCase();
}

function formatDate(value) {
  const date = new Date(value);
  const today = new Date("2026-11-27T12:00:00");
  if (date.toDateString() === today.toDateString()) {
    return date.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
  }
  return date.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" });
}

function getVisibleEmails() {
  let visible = emails.slice();

  if (searchQuery) {
    const query = searchQuery.toLowerCase();
    visible = visible.filter(email =>
      `${email.sender} ${email.email} ${email.subject} ${email.preview}`.toLowerCase().includes(query)
    );
  }

  return visible.sort((a, b) => {
    const comparison = sortField === "date"
      ? new Date(a.date) - new Date(b.date)
      : String(a[sortField] || "").localeCompare(String(b[sortField] || ""), "vi", { sensitivity: "base" });
    return sortDirection === "asc" ? comparison : -comparison;
  });
}

function updateSortControls() {
  sortColumn.value = sortField;
  sortDirectionSelect.value = sortDirection;
  const fieldLabels = { date: "Ngày", sender: "Người gửi", subject: "Chủ đề" };
  let valueLabel;
  if (sortField === "date") valueLabel = sortDirection === "desc" ? "Mới nhất" : "Cũ nhất";
  else valueLabel = sortDirection === "asc" ? "A–Z" : "Z–A";
  document.getElementById("sortLabel").textContent = `${fieldLabels[sortField]} · ${valueLabel}`;

  document.querySelectorAll("[data-sort-field]").forEach(button => {
    const isActive = button.dataset.sortField === sortField;
    button.classList.toggle("sorted", isActive);
    button.setAttribute("aria-sort", isActive
      ? (sortDirection === "asc" ? "ascending" : "descending")
      : "none");
    const indicator = button.querySelector(".sort-indicator");
    if (indicator) indicator.textContent = isActive ? (sortDirection === "asc" ? "↑" : "↓") : "";
  });
}

function updatePagination(visible) {
  const start = visible.length
    ? (pageSize === Infinity ? 1 : currentPage * pageSize + 1)
    : 0;
  const end = pageSize === Infinity ? visible.length : currentPage * pageSize + visible.length;
  const total = resultSizeEstimate ? ` / khoảng ${resultSizeEstimate} thư` : " thư";
  pageStatus.textContent = `${start}–${end}${total}`;
  pageSizeSelect.value = pageSize === Infinity ? "all" : String(pageSize);
  document.getElementById("pageNumber").textContent = pageSize === Infinity
    ? "Tất cả"
    : `Trang ${currentPage + 1}`;
  previousPageButton.disabled = currentPage === 0 || gmailLoading;
  nextPageButton.disabled = pageSize === Infinity || !nextPageToken || gmailLoading;
}

function render() {
  const visible = getVisibleEmails();
  const scrollTop = mailList.scrollTop;
  const rowHeight = window.innerWidth <= 680 ? 78 : 72;
  const virtualize = pageSize === Infinity && visible.length > 200;
  const overscan = 6;
  const firstIndex = virtualize
    ? Math.max(0, Math.floor(scrollTop / rowHeight) - overscan)
    : 0;
  const rowCount = virtualize
    ? Math.ceil((mailList.clientHeight || 600) / rowHeight) + overscan * 2
    : visible.length;
  const lastIndex = Math.min(visible.length, firstIndex + rowCount);
  const renderEmails = visible.slice(firstIndex, lastIndex);
  mailList.innerHTML = "";
  emptyState.hidden = visible.length !== 0 || gmailLoading;

  if (virtualize && firstIndex > 0) {
    const spacer = document.createElement("div");
    spacer.className = "mail-virtual-spacer";
    spacer.style.height = `${firstIndex * rowHeight}px`;
    spacer.setAttribute("aria-hidden", "true");
    mailList.appendChild(spacer);
  }

  renderEmails.forEach(email => {
    const row = document.createElement("article");
    row.className = `mail-row ${email.unread ? "unread" : "read"} ${selectedIds.has(email.id) ? "selected" : ""}`;
    row.dataset.id = email.id;
    row.innerHTML = `
      <input class="row-check" type="checkbox" aria-label="Chọn thư" ${selectedIds.has(email.id) ? "checked" : ""}>
      <div class="sender-avatar" style="background:${email.color}">${initials(email.sender)}</div>
      <div class="sender">
        <span class="sender-name">${escapeHtml(email.sender)}</span>
        <span class="sender-email">${escapeHtml(email.email)}</span>
      </div>
      <div class="mail-content">
        <span class="subject">${escapeHtml(email.subject)}</span>
        <span class="preview">${escapeHtml(email.preview)}</span>
      </div>
      <div class="date-cell">${formatDate(email.date)}</div>
      <button class="star-button ${email.starred ? "active" : ""}" aria-label="${email.starred ? "Bỏ gắn sao" : "Gắn sao"}">
        <svg viewBox="0 0 24 24"><path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8-6.2-3.2L5.8 21 7 14.2l-5-4.9 6.9-1Z"/></svg>
      </button>
    `;

    const checkbox = row.querySelector(".row-check");
    checkbox.addEventListener("click", event => event.stopPropagation());
    checkbox.addEventListener("change", event => {
      event.stopPropagation();
      event.target.checked ? selectedIds.add(email.id) : selectedIds.delete(email.id);
      render();
    });
    row.querySelector(".star-button").addEventListener("click", event => {
      event.stopPropagation();
      email.starred = !email.starred;
      saveEmails();
      if (realGmailMode) {
        gmailRequest(`/users/me/messages/${email.id}/modify`, {
          method: "POST",
          body: JSON.stringify({ addLabelIds: email.starred ? ["STARRED"] : [], removeLabelIds: email.starred ? [] : ["STARRED"] })
        }).catch(error => showToast(error.message));
      }
      render();
      showToast(email.starred ? "Đã gắn sao" : "Đã bỏ gắn sao");
    });
    row.addEventListener("click", () => {
      openMessage(email);
    });
    row.addEventListener("contextmenu", event => {
      event.preventDefault();
      openEmailContextMenu(event, email);
    });
    mailList.appendChild(row);
  });

  if (virtualize && lastIndex < visible.length) {
    const spacer = document.createElement("div");
    spacer.className = "mail-virtual-spacer";
    spacer.style.height = `${(visible.length - lastIndex) * rowHeight}px`;
    spacer.setAttribute("aria-hidden", "true");
    mailList.appendChild(spacer);
  }
  mailList.scrollTop = scrollTop;
  updateSelection(visible);
  updateSummary(visible);
  updateSortControls();
  updatePagination(visible);
}

mailList.addEventListener("scroll", () => {
  if (pageSize === Infinity && emails.length > 200) render();
}, { passive: true });

function updateSummary(visible) {
  folderTitle.textContent = currentFolderName;
  if (gmailLoadError) {
    mailSummary.textContent = `Không tải được Gmail: ${gmailLoadError}`;
  } else if (gmailLoading) {
    mailSummary.textContent = gmailProgress || "Đang tải thư Gmail...";
  } else {
    const unread = visible.filter(email => email.unread).length;
    mailSummary.textContent = `${unread} thư chưa đọc trên trang · khoảng ${resultSizeEstimate} thư`;
  }
}

function updateProfile(name, email) {
  document.getElementById("profileName").textContent = name;
  document.getElementById("profileEmail").textContent = email;
  document.getElementById("accountAvatar").textContent = name && name !== "Chưa đăng nhập"
    ? initials(name)
    : email.slice(0, 2).toUpperCase();
  if (realGmailMode && email && email !== "Chưa kết nối") {
    persistLocalValue(PROFILE_CACHE_KEY, JSON.stringify({ name, email }));
  }
}

function renderFolderNavigation() {
  const systemNames = {
    INBOX: "Hộp thư đến",
    STARRED: "Gắn sao",
    SENT: "Đã gửi",
    DRAFT: "Thư nháp",
    TRASH: "Thùng rác",
    SPAM: "Thư rác",
    IMPORTANT: "Quan trọng",
    ALL_MAIL: "Tất cả thư",
    CATEGORY_PERSONAL: "Cá nhân",
    CATEGORY_SOCIAL: "Mạng xã hội",
    CATEGORY_PROMOTIONS: "Quảng cáo",
    CATEGORY_UPDATES: "Nội dung cập nhật",
    CATEGORY_FORUMS: "Diễn đàn"
  };
  const order = Object.keys(systemNames);
  const iconPaths = {
    INBOX: "M22 12h-6l-2 3h-4l-2-3H2 M5.5 5.5l-3 6.5v6a2 2 0 0 0 2 2h15a2 2 0 0 0 2-2v-6l-3-6.5",
    STARRED: "m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8-6.2-3.2L5.8 21 7 14.2l-5-4.9 6.9-1Z",
    SENT: "m22 2-7 20-4-9-9-4Z M22 2 11 13",
    DRAFT: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z M14 2v6h6",
    TRASH: "M3 6h18 M8 6V3h8v3 M19 6l-1 15H6L5 6",
    SPAM: "M12 9v4 M12 17h.01 M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
    IMPORTANT: "m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8-6.2-3.2L5.8 21 7 14.2l-5-4.9 6.9-1Z",
    ALL_MAIL: "M4 4h16v16H4z M4 8l8 5 8-5",
    CATEGORY_PERSONAL: "M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z",
    CATEGORY_SOCIAL: "M16 21v-2a4 4 0 0 0-3-3.87 M9 21v-2a4 4 0 0 1 4-4h3 M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z",
    CATEGORY_PROMOTIONS: "M20.6 13.4 13 21l-10-10V3h8l9.6 9.6a.6.6 0 0 1 0 .8Z M7 7h.01",
    CATEGORY_UPDATES: "M4 4h16v16H4z M8 8h8 M8 12h8 M8 16h5",
    CATEGORY_FORUMS: "M21 15a4 4 0 0 1-4 4H7l-4 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4Z"
  };
  const system = gmailLabels
    .filter(label => label.type === "system" && systemNames[label.id])
    .sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  const custom = gmailLabels.filter(label => label.type === "user");
  mailNav.replaceChildren();
  const appendSectionHeading = text => {
    const heading = document.createElement("div");
    heading.className = "nav-section-heading";
    heading.textContent = text;
    mailNav.appendChild(heading);
  };

  const appendSystemLabel = label => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `nav-item ${currentFolder === label.id ? "active" : ""}`;
    if (label.id.startsWith("CATEGORY_")) button.classList.add("category-nav-item");
    button.dataset.folder = label.id;
    button.dataset.folderName = systemNames[label.id];
    button.title = systemNames[label.id];
    const labelText = document.createElement("span");
    labelText.className = "nav-label";
    const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    icon.setAttribute("viewBox", "0 0 24 24");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", iconPaths[label.id]);
    icon.appendChild(path);
    labelText.append(icon, document.createTextNode(systemNames[label.id]));
    button.appendChild(labelText);
    if (label.messagesUnread) {
      const count = document.createElement("span");
      count.className = "nav-count";
      count.textContent = label.messagesUnread;
      button.appendChild(count);
    }
    mailNav.appendChild(button);
  };

  const primaryIds = ["INBOX", "STARRED", "SENT", "DRAFT", "TRASH", "SPAM", "IMPORTANT", "ALL_MAIL"];
  const categories = system.filter(label => label.id.startsWith("CATEGORY_"));
  appendSectionHeading("Thư mục");
  system.filter(label => primaryIds.includes(label.id)).forEach(appendSystemLabel);
  if (categories.length) {
    appendSectionHeading("Danh mục");
    categories.forEach(appendSystemLabel);
  }
  if (custom.length) appendSectionHeading("Nhãn");
  custom.forEach((label, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `label-item ${currentFolder === label.id ? "active" : ""}`;
    button.dataset.folder = label.id;
    button.dataset.folderName = label.name;
    button.title = label.name;
    const dot = document.createElement("span");
    dot.className = `label-dot label-color-${index % 3}`;
    const text = document.createElement("span");
    text.textContent = label.name;
    button.append(dot, text);
    if (label.messagesUnread) {
      const count = document.createElement("span");
      count.className = "nav-count";
      count.textContent = label.messagesUnread;
      button.appendChild(count);
    }
    mailNav.appendChild(button);
  });
}

function updateSelection(visible) {
  const visibleIds = visible.map(email => email.id);
  const checkedCount = visibleIds.filter(id => selectedIds.has(id)).length;
  selectAll.checked = visible.length > 0 && checkedCount === visible.length;
  selectAll.indeterminate = checkedCount > 0 && checkedCount < visible.length;
  selectedCount.textContent = checkedCount ? `Đã chọn ${checkedCount}` : "";
}

function escapeHtml(value) {
  const div = document.createElement("div");
  div.textContent = value;
  return div.innerHTML;
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("show"), 2200);
}

async function gmailRequest(path, options = {}) {
  const response = await fetch(`https://gmail.googleapis.com/gmail/v1${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.error?.message || `Gmail API lỗi (${response.status})`);
  }
  if (response.status === 204) return null;
  return response.json();
}

function getHeader(message, name) {
  return message.payload?.headers?.find(header => header.name.toLowerCase() === name.toLowerCase())?.value || "";
}

function mapGmailMessage(message) {
  const labels = message.labelIds || [];
  const from = getHeader(message, "From");
  const match = from.match(/^(.*)<(.+)>$/);
  const sender = match ? match[1].trim().replace(/^"|"$/g, "") : from || "Không rõ";
  const email = match ? match[2].trim() : from;
  const subject = getHeader(message, "Subject") || "(Không có chủ đề)";
  const folder = labels.includes("TRASH") ? "trash"
    : labels.includes("SENT") ? "sent"
    : labels.includes("DRAFT") ? "draft"
    : "inbox";

  return {
    id: message.id,
    sender,
    email,
    subject,
    preview: message.snippet || "",
    date: new Date(Number(message.internalDate)).toISOString(),
    unread: labels.includes("UNREAD"),
    starred: labels.includes("STARRED"),
    important: labels.includes("IMPORTANT"),
    folder,
    label: labels.includes("IMPORTANT") ? "Quan trọng" : "Công việc",
    color: "#5a67d8",
    threadId: message.threadId
  };
}

function decodeBase64Url(value) {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
  return new TextDecoder("utf-8").decode(bytes);
}

function extractMessageBody(payload) {
  const bodies = { plain: [], html: [] };
  function visit(part) {
    if (part.mimeType === "text/plain" && part.body?.data) bodies.plain.push(decodeBase64Url(part.body.data));
    if (part.mimeType === "text/html" && part.body?.data) bodies.html.push(decodeBase64Url(part.body.data));
    (part.parts || []).forEach(visit);
  }
  visit(payload);
  if (!bodies.html.length && !bodies.plain.length && payload.body?.data) {
    bodies.plain.push(decodeBase64Url(payload.body.data));
  }
  return {
    html: bodies.html.join("\n"),
    text: bodies.plain.join("\n\n")
  };
}

function buildEmailDocument(html, allowRemoteImages = false) {
  const parsed = new DOMParser().parseFromString(html, "text/html");
  parsed.querySelectorAll("script, iframe, frame, frameset, object, embed, form, input, button, textarea, select, option, video, audio, source, track, base, meta, link, svg, math").forEach(element => element.remove());
  parsed.querySelectorAll("style").forEach(style => {
    style.textContent = style.textContent
      .replace(/@import[^;]+;?/gi, "")
      .replace(/url\s*\([^)]*\)/gi, "none")
      .replace(/expression\s*\([^)]*\)/gi, "");
  });

  let remoteImageCount = 0;
  parsed.body.querySelectorAll("*").forEach(element => {
    [...element.attributes].forEach(attribute => {
      const name = attribute.name.toLowerCase();
      const value = attribute.value.trim();
      if (name.startsWith("on") || name === "srcset" || name === "srcdoc" ||
          name === "formaction" || name === "action" || name === "background" ||
          name === "poster" || name === "dynsrc" || name === "lowsrc" ||
          name === "xlink:href" || (name === "src" && element.tagName !== "IMG")) {
        element.removeAttribute(attribute.name);
      } else if (name === "style") {
        element.setAttribute("style", value
          .replace(/url\s*\([^)]*\)/gi, "none")
          .replace(/expression\s*\([^)]*\)/gi, ""));
      } else if (name === "href" && !/^(https?:|mailto:|#)/i.test(value)) {
        element.removeAttribute(attribute.name);
      }
    });

    if (element.tagName === "IMG") {
      const src = element.getAttribute("src") || "";
      if (/^https?:\/\//i.test(src)) {
        remoteImageCount++;
        element.dataset.remoteSrc = src;
        if (allowRemoteImages) element.setAttribute("src", src);
        else element.removeAttribute("src");
      } else if (!/^data:image\/(?:png|gif|jpe?g|webp);/i.test(src)) {
        element.removeAttribute("src");
      }
    }

    if (element.tagName === "A" && element.hasAttribute("href")) {
      element.setAttribute("target", "_blank");
      element.setAttribute("rel", "noopener noreferrer");
    }
  });

  const policy = parsed.createElement("meta");
  policy.httpEquiv = "Content-Security-Policy";
  policy.content = `default-src 'none'; img-src data: blob:${allowRemoteImages ? " https:" : ""}; style-src 'unsafe-inline'; font-src data:`;
  parsed.head.prepend(policy);
  const baseStyles = parsed.createElement("style");
  baseStyles.textContent = "html{overflow-wrap:anywhere}body{margin:0;padding:18px;font-family:Arial,sans-serif;font-size:14px;line-height:1.55;color:#263445}img{max-width:100%;height:auto}table{max-width:100%}pre{white-space:pre-wrap;font:inherit}";
  parsed.head.append(baseStyles);
  return {
    html: `<!doctype html>${parsed.documentElement.outerHTML}`,
    remoteImageCount
  };
}

function renderMessageBody(content, snippet = "", allowRemoteImages = false) {
  const html = content.html || `<pre>${escapeHtml(content.text || snippet || "(Thư không có nội dung văn bản)")}</pre>`;
  const rendered = buildEmailDocument(html, allowRemoteImages);
  messageDetailFrame.srcdoc = rendered.html;
  loadRemoteImagesButton.hidden = allowRemoteImages || rendered.remoteImageCount === 0;
}

async function openMessage(email) {
  if (!realGmailMode) return;
  document.getElementById("messageDetailSubject").textContent = email.subject;
  document.getElementById("messageDetailSender").textContent = email.sender;
  document.getElementById("messageDetailEmail").textContent = email.email;
  document.getElementById("messageDetailDate").textContent = new Date(email.date).toLocaleString("vi-VN");
  messageDetailFrame.srcdoc = "";
  loadRemoteImagesButton.hidden = true;
  activeMessageBody = null;
  activeMessageSnippet = "";
  messageModal.hidden = false;
  try {
    const message = await gmailRequest(`/users/me/messages/${email.id}?format=full`);
    activeMessageBody = extractMessageBody(message.payload || {});
    activeMessageSnippet = message.snippet || "";
    renderMessageBody(activeMessageBody, activeMessageSnippet);
    if (email.unread) {
      await gmailRequest(`/users/me/messages/${email.id}/modify`, {
        method: "POST",
        body: JSON.stringify({ removeLabelIds: ["UNREAD"] })
      });
      email.unread = false;
      saveEmails();
      render();
    }
  } catch (error) {
    activeMessageBody = { text: `Không tải được nội dung thư: ${error.message}` };
    renderMessageBody(activeMessageBody);
    showToast(error.message);
  }
}

loadRemoteImagesButton.addEventListener("click", () => {
  if (activeMessageBody) renderMessageBody(activeMessageBody, activeMessageSnippet, true);
});

function addContextLabel(container, label, action) {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.labelAction = action;
  button.dataset.labelId = label.id;
  button.textContent = label.name;
  container.appendChild(button);
}

function captureMailView() {
  return {
    folder: currentFolder,
    query: searchQuery,
    page: currentPage
  };
}

function isMailViewCurrent(view) {
  return currentFolder === view.folder &&
    searchQuery === view.query &&
    currentPage === view.page;
}

function removeEmailsFromView(ids) {
  const idSet = new Set(ids);
  const removed = [];
  emails = emails.filter((email, index) => {
    if (!idSet.has(email.id)) return true;
    removed.push({ email, index });
    return false;
  });
  ids.forEach(id => selectedIds.delete(id));
  resultSizeEstimate = Math.max(0, resultSizeEstimate - removed.length);
  saveEmails();
  render();
  return removed;
}

function restoreEmailsToView(removed, view) {
  if (!removed.length || !isMailViewCurrent(view)) return;
  const existingIds = new Set(emails.map(email => email.id));
  const toRestore = removed
    .filter(entry => !existingIds.has(entry.email.id))
    .sort((a, b) => a.index - b.index);
  toRestore.forEach(entry => {
    emails.splice(Math.min(entry.index, emails.length), 0, entry.email);
  });
  resultSizeEstimate += toRestore.length;
  saveEmails();
  render();
}

async function trashMessages(ids) {
  const view = captureMailView();
  emailLoadGeneration++;
  gmailLoading = false;
  gmailProgress = "";
  const removed = removeEmailsFromView(ids);
  if (!realGmailMode) {
    showToast("Đã xóa thư khỏi danh sách");
    return;
  }

  const permanentlyDelete = view.folder === "TRASH";
  const results = await Promise.all(ids.map(async id => {
    try {
      const path = `/users/me/messages/${id}${permanentlyDelete ? "" : "/trash"}`;
      await gmailRequest(path, permanentlyDelete
        ? { method: "DELETE" }
        : { method: "POST", body: "{}" });
      return { id, error: null };
    } catch (error) {
      return { id, error };
    }
  }));
  const failedIds = new Set(results.filter(result => result.error).map(result => result.id));
  restoreEmailsToView(removed.filter(entry => failedIds.has(entry.email.id)), view);

  if (failedIds.size) {
    const firstError = results.find(result => result.error)?.error;
    showToast(`Không xóa được ${failedIds.size} thư: ${firstError.message}`);
  } else {
    showToast(permanentlyDelete ? "Đã xóa thư vĩnh viễn" : "Đã chuyển thư vào thùng rác");
  }
  loadGmailLabels().catch(error => console.error("Không thể cập nhật số thư trong nhãn:", error));
}

function openEmailContextMenu(event, email) {
  contextEmail = email;
  emailContextMenu.querySelectorAll("details").forEach(submenu => { submenu.open = false; });
  const readAction = emailContextMenu.querySelector('[data-context-kind="read"]');
  readAction.dataset.emailAction = email.unread ? "read" : "unread";
  readAction.textContent = email.unread ? "Đánh dấu đã đọc" : "Đánh dấu chưa đọc";
  const starAction = emailContextMenu.querySelector('[data-context-kind="star"]');
  starAction.dataset.emailAction = email.starred ? "unstar" : "star";
  starAction.textContent = email.starred ? "Bỏ dấu sao" : "Gắn dấu sao";
  const importantAction = emailContextMenu.querySelector('[data-context-kind="important"]');
  importantAction.dataset.emailAction = email.important ? "unimportant" : "important";
  importantAction.textContent = email.important ? "Đánh dấu không quan trọng" : "Đánh dấu quan trọng";

  contextLabelMenu.replaceChildren();
  contextMoveMenu.replaceChildren();
  gmailLabels.filter(label => label.type === "user").forEach(label => {
    addContextLabel(contextLabelMenu, label, "label");
    addContextLabel(contextMoveMenu, label, "move");
  });
  const inbox = gmailLabels.find(label => label.id === "INBOX");
  if (inbox) addContextLabel(contextMoveMenu, { ...inbox, name: "Hộp thư đến" }, "move");

  emailContextMenu.hidden = false;
  const bounds = emailContextMenu.getBoundingClientRect();
  emailContextMenu.style.left = `${Math.max(8, Math.min(event.clientX, window.innerWidth - bounds.width - 8))}px`;
  emailContextMenu.style.top = `${Math.max(8, Math.min(event.clientY, window.innerHeight - bounds.height - 8))}px`;
}

async function applyEmailAction(email, action, labelId) {
  if (action === "open") {
    emailContextMenu.hidden = true;
    await openMessage(email);
    return;
  }
  if (action === "trash") {
    emailContextMenu.hidden = true;
    await trashMessages([email.id]);
    return;
  }
  const addLabelIds = [];
  const removeLabelIds = [];
  if (action === "read") removeLabelIds.push("UNREAD");
  if (action === "unread") addLabelIds.push("UNREAD");
  if (action === "star") addLabelIds.push("STARRED");
  if (action === "unstar") removeLabelIds.push("STARRED");
  if (action === "important") addLabelIds.push("IMPORTANT");
  if (action === "unimportant") removeLabelIds.push("IMPORTANT");
  if (action === "archive") removeLabelIds.push("INBOX");
  if (action === "spam") {
    addLabelIds.push("SPAM");
    removeLabelIds.push("INBOX");
  }
  if (action === "label") addLabelIds.push(labelId);
  if (action === "move") {
    addLabelIds.push(labelId);
    if (labelId !== "INBOX") removeLabelIds.push("INBOX");
  }
  await gmailRequest(`/users/me/messages/${email.id}/modify`, {
    method: "POST",
    body: JSON.stringify({ addLabelIds, removeLabelIds })
  });

  emailContextMenu.hidden = true;
  await Promise.all([loadGmailEmails(), loadGmailLabels()]);
  showToast("Đã cập nhật thư");
}

emailContextMenu.addEventListener("click", async event => {
  const actionButton = event.target.closest("[data-email-action]");
  const labelButton = event.target.closest("[data-label-action]");
  try {
    if (actionButton && contextEmail) {
      await applyEmailAction(contextEmail, actionButton.dataset.emailAction);
    } else if (labelButton && contextEmail) {
      await applyEmailAction(contextEmail, labelButton.dataset.labelAction, labelButton.dataset.labelId);
    }
  } catch (error) {
    emailContextMenu.hidden = true;
    showToast(error.message);
  }
});

document.addEventListener("click", event => {
  if (!event.target.closest("#emailContextMenu")) emailContextMenu.hidden = true;
});

function getGmailQuery() {
  return searchQuery;
}

function resetPagination() {
  pageTokens = [null];
  currentPage = 0;
  nextPageToken = null;
  resultSizeEstimate = 0;
  mailList.scrollTop = 0;
}

async function loadGmailLabels() {
  const result = await gmailRequest("/users/me/labels");
  gmailLabels = result.labels || [];
  persistLocalValue(LABEL_CACHE_KEY, JSON.stringify(gmailLabels));
  renderFolderNavigation();
}

async function loadEmailPage(pageIndex) {
  if (!realGmailMode || !accessToken) return false;
  currentPage = pageIndex;
  return loadGmailEmails();
}

pageSizeSelect.addEventListener("change", () => {
  pageSize = pageSizeSelect.value === "all" ? Infinity : Number(pageSizeSelect.value);
  resetPagination();
  selectedIds.clear();
  loadGmailEmails();
});

async function loadGmailEmails(preserveOnError = false) {
  if (!realGmailMode || !accessToken) return false;
  const generation = ++emailLoadGeneration;
  const requestFolder = currentFolder;
  const requestQuery = searchQuery;
  const requestPage = currentPage;
  const requestPageSize = pageSize;
  const requestPageToken = pageTokens[requestPage];
  const previousEmails = emails;
  const previousNextPageToken = nextPageToken;
  const previousResultSizeEstimate = resultSizeEstimate;
  const previousStateMatches = loadedFolder === currentFolder &&
    loadedQuery === searchQuery && loadedPage === currentPage && loadedPageSize === pageSize;
  gmailLoading = true;
  gmailLoadError = "";
  gmailProgress = "";
  nextPageToken = null;
  render();
  try {
    const allMessages = requestPageSize === Infinity;
    const params = new URLSearchParams({ maxResults: String(allMessages ? 500 : requestPageSize) });
    const query = requestQuery;
    if (query) params.set("q", query);
    if (requestFolder !== "STARRED") params.set("labelIds", requestFolder);
    else params.set("q", [query, "is:starred"].filter(Boolean).join(" "));
    if (requestPageToken) params.set("pageToken", requestPageToken);
    const [profile, firstPage] = await Promise.all([
      gmailRequest("/users/me/profile"),
      gmailRequest(`/users/me/messages?${params}`)
    ]);
    let messageRefs = firstPage.messages || [];
    let pageToken = firstPage.nextPageToken || null;
    const estimate = firstPage.resultSizeEstimate || 0;
    if (allMessages) {
      while (pageToken) {
        if (generation !== emailLoadGeneration) return false;
        gmailProgress = `Đang lấy danh sách thư: ${messageRefs.length}${estimate ? ` / khoảng ${estimate}` : ""}`;
        render();
        const nextPage = await gmailRequest(`/users/me/messages?${new URLSearchParams({
          maxResults: "500",
          ...(requestQuery ? { q: requestQuery } : {}),
          ...(requestFolder !== "STARRED" ? { labelIds: requestFolder } : { q: [requestQuery, "is:starred"].filter(Boolean).join(" ") }),
          pageToken
        })}`);
        messageRefs = messageRefs.concat(nextPage.messages || []);
        pageToken = nextPage.nextPageToken || null;
      }
    }
    if (generation !== emailLoadGeneration) return false;
    const currentName = document.getElementById("profileName").textContent;
    const currentEmail = document.getElementById("profileEmail").textContent;
    updateProfile(
      currentName === "Chưa đăng nhập" || currentName === "Đang đăng nhập..." ||
        currentEmail.toLowerCase() !== profile.emailAddress.toLowerCase()
        ? profile.emailAddress.split("@")[0]
        : currentName,
      profile.emailAddress
    );
    const results = [];
    for (let index = 0; index < messageRefs.length; index += 10) {
      if (generation !== emailLoadGeneration) return false;
      const batch = messageRefs.slice(index, index + 10);
      gmailProgress = `Đang tải nội dung thư: ${Math.min(index + batch.length, messageRefs.length)} / ${messageRefs.length}`;
      render();
      results.push(...await Promise.all(batch.map(ref =>
        gmailRequest(`/users/me/messages/${ref.id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject`)
      )));
    }
    if (generation !== emailLoadGeneration) return false;
    emails = results.map(mapGmailMessage);
    gmailLoading = false;
    gmailProgress = "";
    nextPageToken = allMessages ? null : firstPage.nextPageToken || null;
    resultSizeEstimate = allMessages ? messageRefs.length : estimate;
    if (nextPageToken) pageTokens[requestPage + 1] = nextPageToken;
    loadedFolder = requestFolder;
    loadedQuery = requestQuery;
    loadedPage = requestPage;
    loadedPageSize = requestPageSize;
    saveEmails();
    render();
    return true;
  } catch (error) {
    if (generation !== emailLoadGeneration) return false;
    const keepPreviousPage = preserveOnError || previousStateMatches;
    emails = keepPreviousPage ? previousEmails : [];
    nextPageToken = keepPreviousPage ? previousNextPageToken : null;
    if (keepPreviousPage) resultSizeEstimate = previousResultSizeEstimate;
    gmailLoading = false;
    gmailProgress = "";
    gmailLoadError = error.message;
    render();
    showToast(error.message);
    return false;
  }
}

function selectFolder(button) {
  currentFolder = button.dataset.folder;
  currentFolderName = button.dataset.folderName;
  selectedIds.clear();
  searchInput.value = "";
  searchQuery = "";
  resetPagination();
  document.querySelectorAll(".nav-item, .label-item").forEach(item => item.classList.remove("active"));
  button.classList.add("active");
  renderFolderNavigation();
  loadGmailEmails();
}

mailNav.addEventListener("click", event => {
  const button = event.target.closest("[data-folder]");
  if (button) selectFolder(button);
});

let searchTimer;
searchInput.addEventListener("input", event => {
  searchQuery = event.target.value.trim();
  emailLoadGeneration++;
  gmailLoading = false;
  gmailProgress = "";
  resetPagination();
  render();
  if (realGmailMode) {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(loadGmailEmails, 450);
  }
});

sortButton.addEventListener("click", () => {
  sortMenu.hidden = !sortMenu.hidden;
  sortButton.setAttribute("aria-expanded", String(!sortMenu.hidden));
});

function applySort(field, direction) {
  sortField = field;
  sortDirection = direction;
  render();
}

sortColumn.addEventListener("change", () => applySort(sortColumn.value, sortDirectionSelect.value));
sortDirectionSelect.addEventListener("change", () => applySort(sortColumn.value, sortDirectionSelect.value));

document.querySelectorAll(".column-sort").forEach(button => {
  button.addEventListener("click", () => {
    const field = button.dataset.sortField;
    const direction = field === sortField
      ? (sortDirection === "asc" ? "desc" : "asc")
      : (field === "date" ? "desc" : "asc");
    applySort(field, direction);
  });
});

document.addEventListener("click", event => {
  if (!event.target.closest(".sort-controls")) {
    sortMenu.hidden = true;
    sortButton.setAttribute("aria-expanded", "false");
  }
});

previousPageButton.addEventListener("click", () => {
  if (currentPage > 0) loadEmailPage(currentPage - 1);
});
nextPageButton.addEventListener("click", () => {
  if (!nextPageToken) return;
  pageTokens[currentPage + 1] = nextPageToken;
  loadEmailPage(currentPage + 1);
});

selectAll.addEventListener("change", () => {
  const visible = getVisibleEmails();
  visible.forEach(email => selectAll.checked ? selectedIds.add(email.id) : selectedIds.delete(email.id));
  render();
});

document.getElementById("bulkDelete").addEventListener("click", async () => {
  if (!selectedIds.size) {
    showToast("Chọn ít nhất một thư");
    return;
  }
  await trashMessages([...selectedIds]);
});

document.getElementById("refreshButton").addEventListener("click", () => {
  if (realGmailMode) loadGmailEmails();
  else {
    render();
    showToast("Đã làm mới thư");
  }
});

const composeModal = document.getElementById("composeModal");
document.getElementById("composeButton").addEventListener("click", () => {
  composeModal.hidden = false;
  document.getElementById("toInput").focus();
});
document.getElementById("closeCompose").addEventListener("click", () => composeModal.hidden = true);
composeModal.addEventListener("click", event => {
  if (event.target === composeModal) composeModal.hidden = true;
});

document.getElementById("composeForm").addEventListener("submit", event => {
  event.preventDefault();
  const to = document.getElementById("toInput").value;
  const subject = document.getElementById("subjectInput").value;
  const body = document.getElementById("bodyInput").value;
  emails.unshift({
    id: Date.now(),
    sender: "Tôi",
    email: "ngoc.tran@gmail.com",
    subject,
    preview: `Đã gửi đến ${to}: ${body}`,
    date: new Date().toISOString(),
    unread: false,
    starred: false,
    folder: "sent",
    label: "Công việc",
    color: "#5a67d8"
  });
  if (realGmailMode) {
    const raw = [
      `To: ${to}`,
      `Subject: ${subject}`,
      "Content-Type: text/plain; charset=UTF-8",
      "",
      body
    ].join("\r\n");
    const encodedRaw = btoa(unescape(encodeURIComponent(raw)))
      .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    gmailRequest("/users/me/messages/send", {
      method: "POST",
      body: JSON.stringify({ raw: encodedRaw })
    }).catch(error => showToast(error.message));
  }
  saveEmails();
  event.target.reset();
  composeModal.hidden = true;
  showToast("Đã gửi thư");
  render();
});

document.addEventListener("keydown", event => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    searchInput.focus();
  }
  if (event.key === "Escape") {
    composeModal.hidden = true;
    messageModal.hidden = true;
    emailContextMenu.hidden = true;
  }
});

document.getElementById("closeMessage").addEventListener("click", () => {
  messageModal.hidden = true;
});
messageModal.addEventListener("click", event => {
  if (event.target === messageModal) messageModal.hidden = true;
});

async function loadGoogleIdentity(sessionToken) {
  const response = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
    headers: { Authorization: `Bearer ${sessionToken}` }
  });
  if (!response.ok) throw new Error(`Không lấy được tên tài khoản (${response.status})`);
  const identity = await response.json();
  if (accessToken !== sessionToken) return null;

  const email = identity.email || document.getElementById("profileEmail").textContent;
  updateProfile(identity.name || email.split("@")[0], email);
  return identity;
}

function showAuthenticatedApp() {
  authScreen.hidden = true;
  appShell.hidden = false;
  authError.textContent = "";
  const connectButton = document.getElementById("connectButton");
  connectButton.textContent = "Đăng xuất";
  connectButton.classList.add("connected");
}

function showLoginScreen(message = "") {
  authScreen.hidden = false;
  appShell.hidden = true;
  authError.textContent = message;
}

function restoreSavedSession() {
  const savedSession = localStorage.getItem(SESSION_KEY);
  if (!savedSession) return;
  try {
    const session = JSON.parse(savedSession);
    if (!session.accessToken) throw new Error("Phiên đăng nhập được lưu không hợp lệ");
    const emailCache = JSON.parse(localStorage.getItem(EMAIL_CACHE_KEY) || "null");
    const cachedLabels = JSON.parse(localStorage.getItem(LABEL_CACHE_KEY) || "[]");
    const cachedProfile = JSON.parse(localStorage.getItem(PROFILE_CACHE_KEY) || "null");
    if (Array.isArray(emailCache)) {
      emails = emailCache;
    } else if (emailCache && Array.isArray(emailCache.emails)) {
      emails = emailCache.emails;
      currentFolder = emailCache.folder || "INBOX";
      currentFolderName = emailCache.folderName || "Hộp thư đến";
      searchQuery = emailCache.query || "";
      searchInput.value = searchQuery;
      currentPage = Math.max(0, Number(emailCache.page) || 0);
      pageTokens = Array.isArray(emailCache.pageTokens) ? emailCache.pageTokens : [null];
      nextPageToken = emailCache.nextPageToken || null;
      resultSizeEstimate = Number(emailCache.resultSizeEstimate) || 0;
      pageSize = emailCache.pageSize === "all"
        ? Infinity
        : Number(emailCache.pageSize) || DEFAULT_PAGE_SIZE;
      pageSizeSelect.value = pageSize === Infinity ? "all" : String(pageSize);
      loadedFolder = currentFolder;
      loadedQuery = searchQuery;
      loadedPage = currentPage;
      loadedPageSize = pageSize;
    }
    gmailLabels = Array.isArray(cachedLabels) ? cachedLabels : [];
    if (cachedProfile?.name && cachedProfile?.email) {
      updateProfile(cachedProfile.name, cachedProfile.email);
    }

    accessToken = session.accessToken;
    sessionExpiresAt = Number(session.expiresAt) || 0;
    if (sessionExpiresAt <= Date.now() + 30000) {
      accessToken = null;
      restoreTokenOnReady = true;
      return;
    }

    realGmailMode = true;
    showAuthenticatedApp();
    renderFolderNavigation();
    render();
    const restoredToken = accessToken;
    loadGmailEmails(true);
    loadGmailLabels().catch(error => showToast(error.message));
    loadGoogleIdentity(restoredToken).catch(error => showToast(error.message));
  } catch (error) {
    console.error("Không thể khôi phục phiên Mailhub:", error);
    localStorage.removeItem(SESSION_KEY);
    showLoginScreen("Không thể khôi phục phiên. Vui lòng đăng nhập lại.");
  }
}

function clearSavedSession() {
  [SESSION_KEY, EMAIL_CACHE_KEY, LABEL_CACHE_KEY, PROFILE_CACHE_KEY].forEach(key => localStorage.removeItem(key));
}

function logout() {
  emailLoadGeneration++;
  const token = accessToken;
  accessToken = null;
  sessionExpiresAt = 0;
  restoreTokenOnReady = false;
  realGmailMode = false;
  gmailLoading = false;
  gmailProgress = "";
  gmailLoadError = "";
  emails = [];
  gmailLabels = [];
  loadedFolder = null;
  selectedIds.clear();
  currentFolder = "INBOX";
  currentFolderName = "Hộp thư đến";
  searchInput.value = "";
  searchQuery = "";
  resetPagination();
  pageSize = DEFAULT_PAGE_SIZE;
  pageSizeSelect.value = String(DEFAULT_PAGE_SIZE);
  clearSavedSession();
  updateProfile("Chưa đăng nhập", "Chưa kết nối");
  showLoginScreen();
  renderFolderNavigation();
  render();
  if (token && window.google?.accounts?.oauth2) google.accounts.oauth2.revoke(token, () => {});
  showToast("Đã đăng xuất Gmail và xóa dữ liệu đã lưu");
}

function initializeGmailOAuth() {
  if (!window.google?.accounts?.oauth2) {
    setTimeout(initializeGmailOAuth, 300);
    return;
  }
  tokenClient = google.accounts.oauth2.initTokenClient({
    client_id: GOOGLE_CLIENT_ID,
    scope: "openid email profile https://www.googleapis.com/auth/gmail.modify",
    callback: async response => {
      if (response.error) {
        if (restoreTokenOnReady) {
          restoreTokenOnReady = false;
          showLoginScreen("Phiên Gmail đã hết hạn. Vui lòng đăng nhập lại.");
        }
        authError.textContent = response.error;
        showToast(response.error);
        return;
      }
      if (!response.access_token) {
        showLoginScreen("Google không trả về mã truy cập. Vui lòng thử lại.");
        return;
      }
      accessToken = response.access_token;
      sessionExpiresAt = Date.now() + (Number(response.expires_in) || 3600) * 1000;
      persistLocalValue(SESSION_KEY, JSON.stringify({
        accessToken,
        expiresAt: sessionExpiresAt
      }));
      realGmailMode = true;
      showAuthenticatedApp();
      const sessionToken = accessToken;
      const previousEmail = document.getElementById("profileEmail").textContent;
      const identity = await loadGoogleIdentity(sessionToken).catch(error => {
        console.error(error);
        return null;
      });
      if (identity?.email && previousEmail !== "Chưa kết nối" &&
          identity.email.toLowerCase() !== previousEmail.toLowerCase()) {
        emails = [];
        gmailLabels = [];
        loadedFolder = null;
        selectedIds.clear();
        currentFolder = "INBOX";
        currentFolderName = "Hộp thư đến";
        searchInput.value = "";
        searchQuery = "";
        resetPagination();
        localStorage.removeItem(EMAIL_CACHE_KEY);
        localStorage.removeItem(LABEL_CACHE_KEY);
        renderFolderNavigation();
      }
      const loaded = await loadGmailEmails(restoreTokenOnReady);
      await loadGmailLabels().catch(error => showToast(error.message));
      restoreTokenOnReady = false;
      if (accessToken !== sessionToken) return;
      if (loaded || identity) {
        showToast(identity ? "Đã đăng nhập Gmail" : "Đã tải thư; không lấy được tên hồ sơ Google");
      }
    }
  });
  if (restoreTokenOnReady) tokenClient.requestAccessToken({ prompt: "" });
}

function requestLogin() {
  authError.textContent = "";
  if (accessToken) {
    logout();
    return;
  }
  if (!tokenClient) {
    authError.textContent = "Đăng nhập Google chưa sẵn sàng. Vui lòng tải lại trang.";
    return;
  }
  tokenClient.requestAccessToken({ prompt: "select_account" });
}

document.getElementById("connectButton").addEventListener("click", requestLogin);
document.getElementById("authConnectButton").addEventListener("click", requestLogin);
restoreSavedSession();
render();
initializeGmailOAuth();
