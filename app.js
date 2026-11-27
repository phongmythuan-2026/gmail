const seedEmails = [
  { id: 1, sender: "Nguyễn Minh Anh", email: "minhanh.nguyen@gmail.com", subject: "Báo cáo dự án tháng 11", preview: "Xin chào, mình gửi bản tổng hợp tiến độ và kế hoạch triển khai trong tháng này...", date: "2026-11-27T09:30:00", unread: true, starred: true, folder: "inbox", label: "Công việc", color: "#ee6c72" },
  { id: 2, sender: "Figma", email: "notifications@figma.com", subject: "Linh đã bình luận trong Design System", preview: "Linh đã để lại một bình luận trên tệp Design System của bạn...", date: "2026-11-27T08:15:00", unread: true, starred: false, folder: "inbox", label: "Công việc", color: "#6d77dc" },
  { id: 3, sender: "Shopee", email: "promo@shopee.vn", subject: "Ưu đãi độc quyền dành cho bạn", preview: "Flash sale hôm nay: giảm đến 50% cho hơn 10.000 sản phẩm yêu thích...", date: "2026-11-26T16:40:00", unread: true, starred: false, folder: "inbox", label: "Cá nhân", color: "#ed9a45" },
  { id: 4, sender: "GitHub", email: "noreply@github.com", subject: "[team/product] Pull request đã được duyệt", preview: "Pull request #248 đã được hai thành viên trong nhóm duyệt và sẵn sàng merge...", date: "2026-11-26T14:10:00", unread: false, starred: true, folder: "inbox", label: "Công việc", color: "#536174" },
  { id: 5, sender: "Bảo Ngọc", email: "baongoc.le@gmail.com", subject: "Cuối tuần đi cà phê nhé?", preview: "Cuối tuần này bạn rảnh không? Mình tìm được một quán mới ở quận 3...", date: "2026-11-25T19:20:00", unread: false, starred: false, folder: "inbox", label: "Cá nhân", color: "#9e72cf" },
  { id: 6, sender: "Notion", email: "team@makenotion.com", subject: "Cập nhật không gian làm việc", preview: "Xem những thay đổi mới nhất trong không gian làm việc nhóm của bạn...", date: "2026-11-25T11:05:00", unread: false, starred: false, folder: "inbox", label: "Công việc", color: "#3f4c60" },
  { id: 7, sender: "Spotify", email: "no-reply@spotify.com", subject: "Danh sách phát của tuần này", preview: "Dựa trên những bản nhạc bạn yêu thích, chúng tôi đã tạo một danh sách mới...", date: "2026-11-24T07:45:00", unread: false, starred: true, folder: "inbox", label: "Cá nhân", color: "#55b27d" },
  { id: 8, sender: "Google Calendar", email: "calendar-notification@google.com", subject: "Nhắc lịch: Sprint planning", preview: "Cuộc họp Sprint planning sẽ bắt đầu lúc 09:30 ngày mai...", date: "2026-11-23T18:00:00", unread: true, starred: false, folder: "inbox", label: "Quan trọng", color: "#568bd5" },
  { id: 9, sender: "Viettel", email: "support@viettel.vn", subject: "Hóa đơn dịch vụ tháng 11", preview: "Hóa đơn dịch vụ của quý khách đã được phát hành...", date: "2026-11-22T10:00:00", unread: false, starred: false, folder: "inbox", label: "Quan trọng", color: "#d85b5b" },
  { id: 10, sender: "Tôi", email: "ngoc.tran@gmail.com", subject: "Tài liệu họp quý IV", preview: "Đây là tài liệu và agenda cho buổi họp quý IV...", date: "2026-11-21T15:30:00", unread: false, starred: false, folder: "sent", label: "Công việc", color: "#5a67d8" }
];

let emails = loadEmails();
let currentFolder = "inbox";
let sortMode = "newest";
let searchQuery = "";
let selectedIds = new Set();
let accessToken = null;
let tokenClient = null;
let realGmailMode = false;
let gmailLoading = false;
let gmailLoadError = "";

const mailList = document.getElementById("mailList");
const emptyState = document.getElementById("emptyState");
const searchInput = document.getElementById("searchInput");
const sortButton = document.getElementById("sortButton");
const sortLabel = document.getElementById("sortLabel");
const selectAll = document.getElementById("selectAll");
const selectedCount = document.getElementById("selectedCount");
const folderTitle = document.getElementById("folderTitle");
const mailSummary = document.getElementById("mailSummary");
const inboxCount = document.getElementById("inboxCount");
const toast = document.getElementById("toast");

function loadEmails() {
  try {
    return JSON.parse(localStorage.getItem("mailhub-emails")) || seedEmails;
  } catch {
    return seedEmails;
  }
}

function saveEmails() {
  if (realGmailMode) {
    localStorage.removeItem("mailhub-emails");
    return;
  }
  localStorage.setItem("mailhub-emails", JSON.stringify(emails));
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
  let visible = emails.filter(email => {
    if (currentFolder === "trash") return email.folder === "trash";
    if (currentFolder === "starred") return email.starred && email.folder !== "trash";
    if (currentFolder === "sent") return email.folder === "sent";
    if (currentFolder === "draft") return email.folder === "draft";
    return email.folder === "inbox";
  });

  if (searchQuery) {
    const query = searchQuery.toLowerCase();
    visible = visible.filter(email =>
      `${email.sender} ${email.email} ${email.subject} ${email.preview}`.toLowerCase().includes(query)
    );
  }

  return visible.sort((a, b) => {
    if (sortMode === "oldest") return new Date(a.date) - new Date(b.date);
    if (sortMode === "sender") return a.sender.localeCompare(b.sender, "vi");
    return new Date(b.date) - new Date(a.date);
  });
}

function render() {
  const visible = getVisibleEmails();
  mailList.innerHTML = "";
  emptyState.hidden = visible.length !== 0;

  visible.forEach(email => {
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

    row.querySelector(".row-check").addEventListener("change", event => {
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
      email.unread = false;
      saveEmails();
      if (realGmailMode) {
        gmailRequest(`/users/me/messages/${email.id}/modify`, {
          method: "POST",
          body: JSON.stringify({ removeLabelIds: ["UNREAD"] })
        }).catch(error => showToast(error.message));
      }
      render();
    });
    mailList.appendChild(row);
  });

  const unreadCount = emails.filter(email => email.folder === "inbox" && email.unread).length;
  inboxCount.textContent = unreadCount;
  inboxCount.style.display = unreadCount ? "grid" : "none";
  updateSelection(visible);
  updateSummary(visible, unreadCount);
}

function updateSummary(visible, unreadCount) {
  const names = { inbox: "Hộp thư đến", starred: "Gắn sao", sent: "Đã gửi", draft: "Thư nháp", trash: "Thùng rác" };
  folderTitle.textContent = names[currentFolder];
  if (gmailLoadError) {
    mailSummary.textContent = `Không tải được Gmail: ${gmailLoadError}`;
  } else if (gmailLoading) {
    mailSummary.textContent = "Đang tải thư Gmail...";
  } else if (currentFolder === "inbox") {
    mailSummary.textContent = `${unreadCount} thư chưa đọc · ${emails.filter(e => e.folder === "inbox").length} thư`;
  } else {
    mailSummary.textContent = `${visible.length} thư`;
  }
}

function updateProfile(name, email) {
  document.getElementById("profileName").textContent = name;
  document.getElementById("profileEmail").textContent = email;
  document.getElementById("accountAvatar").textContent = name && name !== "Chưa đăng nhập"
    ? initials(name)
    : email.slice(0, 2).toUpperCase();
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
    folder,
    label: labels.includes("IMPORTANT") ? "Quan trọng" : "Công việc",
    color: "#5a67d8",
    threadId: message.threadId
  };
}

function getGmailQuery() {
  const parts = [];
  if (currentFolder === "trash") parts.push("in:trash");
  else if (currentFolder === "starred") parts.push("is:starred");
  else if (currentFolder === "sent") parts.push("in:sent");
  else if (currentFolder === "draft") parts.push("in:draft");
  else parts.push("in:inbox");
  if (searchQuery) parts.push(searchQuery);
  return parts.join(" ");
}

async function loadGmailEmails() {
  if (!realGmailMode || !accessToken) return false;
  gmailLoading = true;
  gmailLoadError = "";
  emails = [];
  render();
  try {
    const params = new URLSearchParams({ maxResults: "40", q: getGmailQuery() });
    const [profile, list] = await Promise.all([
      gmailRequest("/users/me/profile"),
      gmailRequest(`/users/me/messages?${params}`)
    ]);
    const currentName = document.getElementById("profileName").textContent;
    updateProfile(
      currentName === "Chưa đăng nhập" || currentName === "Đang đăng nhập..."
        ? profile.emailAddress.split("@")[0]
        : currentName,
      profile.emailAddress
    );
    const messageRefs = list.messages || [];
    const results = await Promise.all(messageRefs.map(ref =>
      gmailRequest(`/users/me/messages/${ref.id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject`)
    ));
    emails = results.map(mapGmailMessage);
    saveEmails();
    gmailLoading = false;
    render();
    return true;
  } catch (error) {
    emails = [];
    saveEmails();
    gmailLoading = false;
    gmailLoadError = error.message;
    render();
    showToast(error.message);
    return false;
  }
}

document.querySelectorAll(".nav-item").forEach(button => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".nav-item").forEach(item => item.classList.remove("active"));
    button.classList.add("active");
    currentFolder = button.dataset.folder;
    selectedIds.clear();
    searchInput.value = "";
    searchQuery = "";
    render();
    if (realGmailMode) loadGmailEmails();
  });
});

let searchTimer;
searchInput.addEventListener("input", event => {
  searchQuery = event.target.value.trim();
  render();
  if (realGmailMode) {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(loadGmailEmails, 450);
  }
});

sortButton.addEventListener("click", () => {
  if (sortMode === "newest") {
    sortMode = "oldest";
    sortLabel.textContent = "Cũ nhất";
  } else if (sortMode === "oldest") {
    sortMode = "sender";
    sortLabel.textContent = "Người gửi";
  } else {
    sortMode = "newest";
    sortLabel.textContent = "Mới nhất";
  }
  render();
});

selectAll.addEventListener("change", () => {
  const visible = getVisibleEmails();
  visible.forEach(email => selectAll.checked ? selectedIds.add(email.id) : selectedIds.delete(email.id));
  render();
});

document.getElementById("bulkDelete").addEventListener("click", () => {
  if (!selectedIds.size) {
    showToast("Chọn ít nhất một thư");
    return;
  }
  emails.forEach(email => {
    if (selectedIds.has(email.id)) email.folder = "trash";
  });
  if (realGmailMode) {
    Promise.all([...selectedIds].map(id =>
      gmailRequest(`/users/me/messages/${id}/trash`, { method: "POST", body: "{}" })
    )).catch(error => showToast(error.message));
  }
  selectedIds.clear();
  saveEmails();
  render();
  showToast("Đã chuyển thư vào thùng rác");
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
  if (event.key === "Escape") composeModal.hidden = true;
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

function initializeGmailOAuth() {
  if (!window.google?.accounts?.oauth2) {
    setTimeout(initializeGmailOAuth, 300);
    return;
  }
  tokenClient = google.accounts.oauth2.initTokenClient({
    client_id: window.MAILHUB_CONFIG.clientId,
    scope: "openid email profile https://www.googleapis.com/auth/gmail.modify",
    callback: async response => {
      if (response.error) {
        showToast(response.error);
        return;
      }
      accessToken = response.access_token;
      realGmailMode = true;
      const connectButton = document.getElementById("connectButton");
      connectButton.textContent = "Đăng xuất";
      connectButton.classList.add("connected");
      updateProfile("Đang đăng nhập...", "Đang tải tài khoản...");
      const sessionToken = accessToken;

      const [loaded, identity] = await Promise.all([
        loadGmailEmails(),
        loadGoogleIdentity(sessionToken).catch(error => {
          console.error(error);
          return null;
        })
      ]);
      if (accessToken !== sessionToken) return;
      if (loaded) {
        showToast(identity ? "Đã đăng nhập Gmail" : "Đã tải thư; không lấy được tên hồ sơ Google");
      }
    }
  });
}

document.getElementById("connectButton").addEventListener("click", () => {
  if (accessToken) {
    const token = accessToken;
    accessToken = null;
    realGmailMode = false;
    gmailLoading = false;
    gmailLoadError = "";
    emails = [];
    selectedIds.clear();
    localStorage.removeItem("mailhub-emails");
    searchInput.value = "";
    searchQuery = "";
    updateProfile("Chưa đăng nhập", "Chưa kết nối");
    const connectButton = document.getElementById("connectButton");
    connectButton.textContent = "Đăng nhập Gmail";
    connectButton.classList.remove("connected");
    render();
    google.accounts.oauth2.revoke(token, () => {});
    showToast("Đã đăng xuất Gmail");
    return;
  }
  if (!tokenClient) {
    showToast("Đăng nhập Google chưa sẵn sàng. Vui lòng tải lại trang.");
    return;
  }
  tokenClient.requestAccessToken({ prompt: "select_account" });
});

render();
initializeGmailOAuth();
