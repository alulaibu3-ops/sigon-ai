"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";

type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
};

type ChatSession = {
  id: string;
  title: string;
  updatedAt: number;
  messages: Message[];
};

const STORAGE_KEY = "sigon-ai-chats";

const suggestions = [
  {
    icon: "sparkles",
    title: "Think through an idea",
    prompt: "Help me think through an idea I have",
  },
  {
    icon: "code",
    title: "Write better code",
    prompt: "Help me write a clean, simple function",
  },
  {
    icon: "compass",
    title: "Learn something new",
    prompt: "Explain a complex topic in a simple way",
  },
  {
    icon: "pen",
    title: "Make something",
    prompt: "Help me write a thoughtful first draft",
  },
];

function Icon({
  name,
  size = 18,
}: {
  name: string;
  size?: number;
}) {
  const paths: Record<string, ReactNode> = {
    plus: (
      <>
        <path d="M12 5v14" />
        <path d="M5 12h14" />
      </>
    ),
    menu: (
      <>
        <path d="M4 7h16" />
        <path d="M4 12h16" />
        <path d="M4 17h16" />
      </>
    ),
    history: (
      <>
        <path d="M3 12a9 9 0 1 0 2.64-6.36L3 8" />
        <path d="M3 3v5h5" />
        <path d="M12 7v5l3 2" />
      </>
    ),
    sparkles: (
      <>
        <path d="m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3Z" />
        <path d="m19 14 1.1 2.9L23 18l-2.9 1.1L19 22l-1.1-2.9L15 18l2.9-1.1L19 14Z" />
      </>
    ),
    code: (
      <>
        <path d="m8 17-5-5 5-5" />
        <path d="m16 7 5 5-5 5" />
        <path d="m14 4-4 16" />
      </>
    ),
    compass: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="m15.5 8.5-2.1 4.9-4.9 2.1 2.1-4.9 4.9-2.1Z" />
      </>
    ),
    pen: (
      <>
        <path d="m16 4 4 4" />
        <path d="M4 20h4l11-11a2.83 2.83 0 0 0-4-4L4 16v4Z" />
      </>
    ),
    arrow: (
      <>
        <path d="M7 17 17 7" />
        <path d="M7 7h10v10" />
      </>
    ),
    send: (
      <>
        <path d="m22 2-7 20-4-9-9-4 20-7Z" />
        <path d="M22 2 11 13" />
      </>
    ),
    bot: (
      <>
        <rect x="4" y="7" width="16" height="13" rx="4" />
        <path d="M12 3v4M9 13h.01M15 13h.01M9 17h6" />
      </>
    ),
  };

  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths[name] ?? paths.sparkles}
    </svg>
  );
}

function isChatSession(value: unknown): value is ChatSession {
  if (!value || typeof value !== "object") return false;
  const session = value as Partial<ChatSession>;
  return (
    typeof session.id === "string" &&
    typeof session.title === "string" &&
    typeof session.updatedAt === "number" &&
    Array.isArray(session.messages) &&
    session.messages.every(
      (message) =>
        message &&
        typeof message.id === "string" &&
        (message.role === "user" || message.role === "assistant") &&
        typeof message.content === "string",
    )
  );
}

function createId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
}

function formatChatDate(timestamp: number) {
  const date = new Date(timestamp);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  if (date.toDateString() === today.toDateString()) return "Today";
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export default function Home() {
  const [chats, setChats] = useState<ChatSession[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [storageReady, setStorageReady] = useState(false);
  const [error, setError] = useState("");
  const [storageError, setStorageError] = useState("");
  const endOfMessagesRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed: unknown = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          setChats(parsed.filter(isChatSession));
        }
      }
    } catch {
      setStorageError("Chat history could not be loaded from this browser.");
    } finally {
      setStorageReady(true);
    }
  }, []);

  useEffect(() => {
    if (!storageReady) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(chats));
      setStorageError("");
    } catch {
      setStorageError("Chat history could not be saved in this browser.");
    }
  }, [chats, storageReady]);

  const activeChat = chats.find((chat) => chat.id === activeChatId) ?? null;

  useEffect(() => {
    endOfMessagesRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeChat?.messages, isLoading]);

  const startNewChat = useCallback(() => {
    setActiveChatId(null);
    setInput("");
    setError("");
    setMobileNavOpen(false);
    textareaRef.current?.focus();
  }, []);

  const selectChat = useCallback((chatId: string) => {
    setActiveChatId(chatId);
    setError("");
    setMobileNavOpen(false);
  }, []);

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = input.trim();
    if (!content || isLoading) return;

    const chatId = activeChatId ?? createId();
    const existingChat = chats.find((chat) => chat.id === chatId);
    const userMessage: Message = {
      id: createId(),
      role: "user",
      content,
    };
    const updatedChat: ChatSession = {
      id: chatId,
      title: existingChat?.title ?? content.slice(0, 42),
      updatedAt: Date.now(),
      messages: [...(existingChat?.messages ?? []), userMessage],
    };

    setChats((current) =>
      [updatedChat, ...current.filter((chat) => chat.id !== chatId)].sort(
        (a, b) => b.updatedAt - a.updatedAt,
      ),
    );
    setActiveChatId(chatId);
    setInput("");
    setError("");
    setIsLoading(true);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: updatedChat.messages.map(({ role, content: text }) => ({
            role,
            content: text,
          })),
        }),
      });
      const data: unknown = await response.json();

      if (!response.ok) {
        const message =
          data && typeof data === "object" && "error" in data
            ? String(data.error)
            : "SIGON AI could not respond. Please try again.";
        throw new Error(message);
      }
      if (
        !data ||
        typeof data !== "object" ||
        !("message" in data) ||
        typeof data.message !== "string"
      ) {
        throw new Error("SIGON AI returned an unexpected response.");
      }

      const assistantMessage: Message = {
        id: createId(),
        role: "assistant",
        content: data.message,
      };
      setChats((current) =>
        current
          .map((chat) =>
            chat.id === chatId
              ? {
                  ...chat,
                  updatedAt: Date.now(),
                  messages: [...chat.messages, assistantMessage],
                }
              : chat,
          )
          .sort((a, b) => b.updatedAt - a.updatedAt),
      );
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Something went wrong. Please try again.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  function handleComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  }

  const hasMessages = Boolean(activeChat?.messages.length);

  return (
    <main className="app-shell">
      {mobileNavOpen && (
        <button
          className="sidebar-backdrop"
          aria-label="Close navigation"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      <aside className={`sidebar${mobileNavOpen ? " sidebar-open" : ""}`}>
        <div className="sidebar-top">
          <a className="brand" href="/" aria-label="SIGON AI home">
            <span className="brand-mark">
              <span className="brand-mark-inner">S</span>
              <span className="brand-mark-glint" />
            </span>
            <span className="brand-copy">
              <span className="brand-name">SIGON<span>AI</span></span>
              <span className="brand-tagline">YOUR INTELLIGENCE. YOUR WORLD.</span>
            </span>
          </a>
          <button
            className="icon-button mobile-close"
            aria-label="Close navigation"
            onClick={() => setMobileNavOpen(false)}
          >
            <Icon name="menu" />
          </button>
        </div>

        <button className="new-chat-button" onClick={startNewChat}>
          <Icon name="plus" size={17} />
          <span>New chat</span>
        </button>

        <div className="sidebar-section-heading">
          <span>RECENT</span>
          <Icon name="history" size={14} />
        </div>
        <nav className="chat-list" aria-label="Recent conversations">
          {chats.length === 0 ? (
            <p className="empty-history">Your conversations will appear here.</p>
          ) : (
            chats.map((chat) => (
              <button
                key={chat.id}
                className={`chat-history-item${activeChatId === chat.id ? " selected" : ""}`}
                onClick={() => selectChat(chat.id)}
                title={chat.title}
              >
                <span className="history-title">{chat.title}</span>
                <span className="history-date">{formatChatDate(chat.updatedAt)}</span>
              </button>
            ))
          )}
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-status">
            <span>Ideas, meet possibility.</span>
          </div>
          <div className="profile-card">
            <div className="profile-avatar">S</div>
            <div className="profile-copy">
              <span className="profile-name">SIGON AI</span>
              <span className="profile-plan">Your personal intelligence</span>
            </div>
            <span className="profile-sparkle"><Icon name="sparkles" size={15} /></span>
          </div>
        </div>
      </aside>

      <section className="main-panel">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="icon-button mobile-menu"
              aria-label="Open navigation"
              onClick={() => setMobileNavOpen(true)}
            >
              <Icon name="menu" />
            </button>
            <div className="breadcrumb">
              <span className="breadcrumb-muted">Workspace</span>
              <span className="breadcrumb-separator">/</span>
              <span>{activeChat?.title ?? "New conversation"}</span>
            </div>
          </div>
          <div className="topbar-right">
            <span className="model-indicator">Your AI workspace</span>
            <span className="topbar-divider" />
            <span className="topbar-model">SIGON AI <span>·</span> Groq</span>
          </div>
        </header>

        <div className={`conversation-area${hasMessages ? " has-messages" : ""}`}>
          {hasMessages ? (
            <div className="message-list" aria-live="polite">
              {activeChat?.messages.map((message) => (
                <article
                  className={`message-row ${message.role}`}
                  key={message.id}
                >
                  {message.role === "assistant" && (
                    <div className="assistant-avatar"><Icon name="sparkles" size={17} /></div>
                  )}
                  <div className="message-content">
                    <div className="message-author">
                      {message.role === "assistant" ? "SIGON AI" : "You"}
                    </div>
                    <p>{message.content}</p>
                  </div>
                  {message.role === "user" && <div className="user-avatar">Y</div>}
                </article>
              ))}
              {isLoading && (
                <article className="message-row assistant loading-row" aria-label="SIGON AI is responding">
                  <div className="assistant-avatar"><Icon name="sparkles" size={17} /></div>
                  <div className="message-content">
                    <div className="message-author">SIGON AI</div>
                    <div className="typing-indicator"><span /><span /><span /></div>
                  </div>
                </article>
              )}
              <div ref={endOfMessagesRef} />
            </div>
          ) : (
            <div className="welcome-screen">
              <div className="welcome-eyebrow"><span className="eyebrow-line" /> A NEW PERSPECTIVE, EVERY DAY <span className="eyebrow-line" /></div>
              <div className="welcome-orb">
                <div className="orb-ring orb-ring-outer" />
                <div className="orb-ring orb-ring-inner" />
                <div className="orb-core"><Icon name="sparkles" size={32} /></div>
                <span className="orb-point orb-point-one" />
                <span className="orb-point orb-point-two" />
              </div>
              <h1>Think beyond<br /><span>what&apos;s next.</span></h1>
              <p className="welcome-description">
                A little more clarity. A lot more possibility.<br className="desktop-break" />
                What would you like to explore?
              </p>
              <div className="suggestion-grid">
                {suggestions.map((suggestion, index) => (
                  <button
                    className="suggestion-card"
                    key={suggestion.title}
                    onClick={() => {
                      setInput(suggestion.prompt);
                      textareaRef.current?.focus();
                    }}
                    style={{ animationDelay: `${index * 70}ms` }}
                  >
                    <span className="suggestion-icon"><Icon name={suggestion.icon} size={17} /></span>
                    <span className="suggestion-title">{suggestion.title}</span>
                    <span className="suggestion-arrow"><Icon name="arrow" size={15} /></span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="composer-wrap">
          {error && (
            <div className="error-banner" role="alert">
              <span>{error}</span>
              <button aria-label="Dismiss error" onClick={() => setError("")}>×</button>
            </div>
          )}
          {storageError && <p className="storage-warning" role="status">{storageError}</p>}
          <form className="composer" onSubmit={sendMessage}>
            <textarea
              ref={textareaRef}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={handleComposerKeyDown}
              placeholder="Message SIGON AI..."
              aria-label="Message SIGON AI"
              rows={1}
              maxLength={12000}
              disabled={isLoading}
            />
            <div className="composer-footer">
              <span className="composer-hint">Curiosity looks good on you.</span>
              <div className="composer-actions">
                <span className="keyboard-hint"><kbd>↵</kbd> to send</span>
                <button
                  className="send-button"
                  type="submit"
                  aria-label="Send message"
                  disabled={!input.trim() || isLoading}
                >
                  <Icon name="send" size={17} />
                </button>
              </div>
            </div>
          </form>
          <p className="disclaimer">SIGON AI can make mistakes. Consider checking important information.</p>
        </div>
      </section>
    </main>
  );
}
