const chatFeed = document.getElementById("chat-feed");
const emptyState = document.getElementById("empty-state");
const chatForm = document.getElementById("chat-form");
const messageInput = document.getElementById("message-input");
const sendBtn = document.getElementById("send-btn");
const newChatBtn = document.getElementById("new-chat");
const promptChips = document.querySelectorAll(".prompt-chip");

let sessionId = createSessionId();
let isSending = false;

function createSessionId() {
  if (window.crypto && typeof window.crypto.randomUUID === "function") {
    return window.crypto.randomUUID();
  }
  return "session-" + Date.now() + "-" + Math.random().toString(16).slice(2);
}

function formatTime(date = new Date()) {
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function autoResizeInput() {
  messageInput.style.height = "auto";
  messageInput.style.height = Math.min(messageInput.scrollHeight, 140) + "px";
  updateSendButton();
}

function updateSendButton() {
  sendBtn.disabled = isSending || messageInput.value.trim().length === 0;
}

function scrollToBottom() {
  chatFeed.scrollTop = chatFeed.scrollHeight;
}

function createBotAvatar() {
  const avatar = document.createElement("div");
  avatar.className = "avatar";
  avatar.setAttribute("aria-hidden", "true");

  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.9");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");

  const path = document.createElementNS(svgNS, "path");
  path.setAttribute("d", "M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9L12 3z");
  svg.appendChild(path);
  avatar.appendChild(svg);
  return avatar;
}

/**
 * Safely renders inline markdown (**bold**, `code`) into a parent DOM node
 * without using innerHTML on untrusted text.
 */
function appendInlineFormatted(parent, text) {
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parent.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      const strong = document.createElement("strong");
      strong.textContent = token.slice(2, -2);
      parent.appendChild(strong);
    } else if (token.startsWith("`") && token.endsWith("`")) {
      const code = document.createElement("code");
      code.textContent = token.slice(1, -1);
      parent.appendChild(code);
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    parent.appendChild(document.createTextNode(text.slice(lastIndex)));
  }
}

/**
 * Safely renders assistant text with paragraphs and bullet/numbered lists.
 */
function renderAssistantContent(container, text) {
  container.textContent = "";
  const lines = String(text || "").split(/\r?\n/);
  let currentList = null;
  let currentListTag = null;

  function flushList() {
    if (currentList) {
      container.appendChild(currentList);
      currentList = null;
      currentListTag = null;
    }
  }

  for (const rawLine of lines) {
    const line = rawLine.trim();

    if (!line) {
      flushList();
      continue;
    }

    const bulletMatch = line.match(/^[-*•]\s+(.*)$/);
    const orderedMatch = line.match(/^\d+[.)]\s+(.*)$/);

    if (bulletMatch || orderedMatch) {
      const tag = orderedMatch ? "ol" : "ul";
      const content = orderedMatch ? orderedMatch[1] : bulletMatch[1];

      if (currentListTag !== tag) {
        flushList();
        currentList = document.createElement(tag);
        currentListTag = tag;
      }

      const li = document.createElement("li");
      appendInlineFormatted(li, content);
      currentList.appendChild(li);
    } else {
      flushList();
      const p = document.createElement("p");
      appendInlineFormatted(p, line);
      container.appendChild(p);
    }
  }

  flushList();

  if (!container.hasChildNodes()) {
    container.textContent = text;
  }
}

function createCopyButton(getText) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "copy-btn";
  btn.textContent = "Copy";

  btn.addEventListener("click", async () => {
    const value = getText();
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      btn.textContent = "Copied";
      btn.classList.add("copied");
      setTimeout(() => {
        btn.textContent = "Copy";
        btn.classList.remove("copied");
      }, 1500);
    } catch {
      btn.textContent = "Failed";
      setTimeout(() => {
        btn.textContent = "Copy";
      }, 1500);
    }
  });

  return btn;
}

function createMessageRow(role, text, options = {}) {
  emptyState.hidden = true;

  const row = document.createElement("div");
  row.className = `message-row ${role}`;

  if (role === "bot") {
    row.appendChild(createBotAvatar());
  }

  const wrap = document.createElement("div");
  wrap.className = "bubble-wrap";

  const bubble = document.createElement("div");
  bubble.className = "bubble";

  let rawText = text || "";

  if (options.isThinking) {
    const dots = document.createElement("div");
    dots.className = "typing-dots";
    dots.setAttribute("aria-label", "Thinking");
    dots.append(
      document.createElement("span"),
      document.createElement("span"),
      document.createElement("span")
    );
    bubble.appendChild(dots);
  } else if (role === "bot") {
    renderAssistantContent(bubble, rawText);
  } else {
    bubble.textContent = rawText;
  }

  const meta = document.createElement("div");
  meta.className = "bubble-meta";

  const time = document.createElement("span");
  time.textContent = formatTime();
  meta.appendChild(time);

  let copyBtn = null;
  if (role === "bot") {
    copyBtn = createCopyButton(() => rawText);
    if (options.isThinking) {
      copyBtn.hidden = true;
    }
    meta.appendChild(copyBtn);
  }

  wrap.appendChild(bubble);
  wrap.appendChild(meta);
  row.appendChild(wrap);
  chatFeed.appendChild(row);
  scrollToBottom();

  return {
    setAnswer(answerText) {
      rawText = answerText;
      row.classList.remove("is-error");
      renderAssistantContent(bubble, answerText);
      time.textContent = formatTime();
      if (copyBtn) copyBtn.hidden = false;
      scrollToBottom();
    },
    setError(errorText) {
      rawText = errorText;
      row.classList.add("is-error");
      bubble.textContent = errorText;
      time.textContent = formatTime();
      if (copyBtn) copyBtn.hidden = true;
      scrollToBottom();
    },
  };
}

async function sendMessage(textOverride) {
  const message = (typeof textOverride === "string" ? textOverride : messageInput.value).trim();
  if (!message || isSending) return;

  isSending = true;
  createMessageRow("user", message);

  if (typeof textOverride !== "string") {
    messageInput.value = "";
    autoResizeInput();
  } else {
    updateSendButton();
  }

  const botMessage = createMessageRow("bot", "", { isThinking: true });

  try {
    const response = await fetch("/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, session_id: sessionId }),
    });

    if (!response.ok) {
      throw new Error(`Server error (${response.status})`);
    }

    const data = await response.json();
    const answer = typeof data.answer === "string" ? data.answer : "No response received.";
    botMessage.setAnswer(answer);
  } catch (error) {
    botMessage.setError(`Could not reach the assistant: ${error.message}`);
  } finally {
    isSending = false;
    updateSendButton();
    messageInput.focus();
  }
}

function resetChat() {
  if (isSending) return;
  sessionId = createSessionId();

  const messages = chatFeed.querySelectorAll(".message-row");
  messages.forEach((node) => node.remove());

  emptyState.hidden = false;
  messageInput.value = "";
  autoResizeInput();
  messageInput.focus();
}

chatForm.addEventListener("submit", (event) => {
  event.preventDefault();
  sendMessage();
});

messageInput.addEventListener("input", autoResizeInput);

messageInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    sendMessage();
  }
});

newChatBtn.addEventListener("click", resetChat);

promptChips.forEach((chip) => {
  chip.addEventListener("click", () => {
    const prompt = chip.getAttribute("data-prompt");
    if (prompt) {
      sendMessage(prompt);
    }
  });
});

messageInput.focus();
