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
import MemoryManager from "@/app/components/MemoryManager";
import ImageGenerator from "@/app/components/ImageGenerator";
import PwaInstallButton from "@/app/components/PwaInstallButton";
import { getLocalMemoryContext, upsertMemory } from "@/lib/memory/local";

type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources?: WebSource[];
  attachments?: AttachmentSummary[];
};

type AttachmentSummary = { name: string; type: string; size: number };
type DraftAttachment = { id: string; file: File; previewUrl: string | null };

type WebSource = {
  title: string;
  url: string;
  publishedDate: string | null;
};

type ChatSession = {
  id: string;
  title: string;
  updatedAt: number;
  messages: Message[];
};

type SpeechAlternative = { transcript: string };
type SpeechResult = ArrayLike<SpeechAlternative>;
type SpeechResultEvent = { results: ArrayLike<SpeechResult> };
type SpeechErrorEvent = { error: string };

type BrowserSpeechRecognition = {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechResultEvent) => void) | null;
  onerror: ((event: SpeechErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  abort: () => void;
};

type SpeechRecognitionConstructor = new () => BrowserSpeechRecognition;

const STORAGE_KEY = "sigon-ai-chats";
const MAX_ATTACHMENT_COUNT = 5;
const MAX_ATTACHMENT_BYTES = 8 * 1024 * 1024;
const MAX_TOTAL_ATTACHMENT_BYTES = 12 * 1024 * 1024;
const SUPPORTED_ATTACHMENT_EXTENSIONS = new Set([
  "jpg", "jpeg", "png", "webp", "pdf", "docx", "doc", "txt", "csv", "xlsx", "xls", "pptx",
]);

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

const desertParticles = Array.from({ length: 14 }, (_, index) => ({
  left: `${(index * 37 + 7) % 96}%`,
  top: `${(index * 53 + 11) % 92}%`,
  width: `${1 + (index % 3)}px`,
  height: `${1 + (index % 3)}px`,
  animationDelay: `-${(index * 0.83) % 7}s`,
  animationDuration: `${9 + (index % 5)}s`,
}));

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
    image: (
      <>
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <circle cx="8.5" cy="9" r="1.5" />
        <path d="m21 15-5-5L5 20" />
      </>
    ),
    file: (
      <>
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
        <path d="M14 2v6h6M8 13h8m-8 4h8" />
      </>
    ),
    camera: (
      <>
        <path d="M14 4h-4L8 7H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2-3Z" />
        <circle cx="12" cy="13" r="3" />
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
    mic: (
      <>
        <rect x="9" y="2" width="6" height="12" rx="3" />
        <path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8" />
      </>
    ),
    speaker: (
      <>
        <path d="M11 5 6 9H3v6h3l5 4V5Z" />
        <path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" />
      </>
    ),
    speakerOff: (
      <>
        <path d="M11 5 6 9H3v6h3l5 4V5Z" />
        <path d="m16 9 5 6m0-6-5 6" />
      </>
    ),
    copy: (
      <>
        <rect x="8" y="8" width="12" height="12" rx="2" />
        <path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" />
      </>
    ),
    check: <path d="m5 12 4 4L19 6" />,
    edit: (
      <>
        <path d="m16 4 4 4" />
        <path d="M4 20h4l11-11a2.83 2.83 0 0 0-4-4L4 16v4Z" />
      </>
    ),
    trash: (
      <>
        <path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m4 4v6m6-6v6" />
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

function isWebSource(value: unknown): value is WebSource {
  if (
    !value ||
    typeof value !== "object" ||
    !("title" in value) ||
    typeof value.title !== "string" ||
    !("url" in value) ||
    typeof value.url !== "string" ||
    !("publishedDate" in value) ||
    (value.publishedDate !== null && typeof value.publishedDate !== "string")
  ) return false;
  try {
    const url = new URL(value.url);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}

function readWebSources(value: unknown): WebSource[] {
  return Array.isArray(value) ? value.filter(isWebSource).slice(0, 5) : [];
}

function readAttachmentSummaries(value: unknown): AttachmentSummary[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is AttachmentSummary =>
      Boolean(item) &&
      typeof item === "object" &&
      "name" in item &&
      typeof item.name === "string" &&
      "type" in item &&
      typeof item.type === "string" &&
      "size" in item &&
      typeof item.size === "number" &&
      Number.isFinite(item.size) &&
      item.size >= 0)
    .slice(0, 5);
}

function formatFileSize(size: number) {
  return size < 1024 * 1024
    ? `${Math.max(1, Math.round(size / 1024))} KB`
    : `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function getFileKey(file: Pick<File, "name" | "size">) {
  return `${file.name}\0${file.size}`;
}

function getAttachmentSummaryKey(attachment: AttachmentSummary) {
  return `${attachment.name}\0${attachment.size}`;
}

function uploadChatRequest(formData: FormData, onProgress: (progress: number) => void) {
  return new Promise<unknown>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", "/api/chat");
    request.timeout = 90_000;
    request.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    });
    request.addEventListener("load", () => {
      let data: unknown;
      try {
        data = JSON.parse(request.responseText);
      } catch {
        reject(new Error("SIGON AI returned an unexpected response."));
        return;
      }
      if (request.status < 200 || request.status >= 300) {
        const message =
          data && typeof data === "object" && "error" in data
            ? String(data.error)
            : "SIGON AI could not respond. Please try again.";
        reject(new Error(message));
        return;
      }
      resolve(data);
    });
    request.addEventListener("error", () => reject(new Error("The upload failed. Check your connection and try again.")));
    request.addEventListener("timeout", () => reject(new Error("The upload took too long. Try a smaller file or retry.")));
    request.send(formData);
  });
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

const introParticles = [
  { left: "7%", top: "26%" },
  { left: "15%", top: "71%" },
  { left: "21%", top: "42%" },
  { left: "28%", top: "16%" },
  { left: "34%", top: "83%" },
  { left: "41%", top: "28%" },
  { left: "48%", top: "12%" },
  { left: "54%", top: "78%" },
  { left: "61%", top: "22%" },
  { left: "68%", top: "88%" },
  { left: "74%", top: "36%" },
  { left: "82%", top: "17%" },
  { left: "89%", top: "67%" },
  { left: "94%", top: "43%" },
];

function CinematicIntro({ onComplete }: { onComplete: () => void }) {
  const [isLeaving, setIsLeaving] = useState(false);
  const exitStartedRef = useRef(false);
  const completionTimerRef = useRef<number | null>(null);

  const finishIntro = useCallback((fadeDuration: number) => {
    if (exitStartedRef.current) return;
    exitStartedRef.current = true;
    setIsLeaving(true);
    completionTimerRef.current = window.setTimeout(onComplete, fadeDuration);
  }, [onComplete]);

  useEffect(() => {
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timelineTimer = window.setTimeout(
      () => finishIntro(prefersReducedMotion ? 100 : 420),
      prefersReducedMotion ? 650 : 3400,
    );

    return () => {
      window.clearTimeout(timelineTimer);
      if (completionTimerRef.current !== null) {
        window.clearTimeout(completionTimerRef.current);
      }
    };
  }, [finishIntro]);

  return (
    <div
      className={`cinematic-intro${isLeaving ? " is-leaving" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="cinematic-title"
    >
      <button
        className="cinematic-skip"
        type="button"
        onClick={() => {
          const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
          finishIntro(prefersReducedMotion ? 0 : 320);
        }}
      >
        Skip intro <span aria-hidden="true">→</span>
      </button>

      <div className="cinematic-backdrop" aria-hidden="true">
        <div className="cinematic-grid" />
        <div className="cinematic-glow cinematic-glow-blue" />
        <div className="cinematic-glow cinematic-glow-violet" />
        <div className="cinematic-structure cinematic-structure-far">
          <span className="cinematic-orbit cinematic-orbit-one" />
          <span className="cinematic-orbit cinematic-orbit-two" />
          <span className="cinematic-orbit cinematic-orbit-three" />
          <span className="cinematic-axis cinematic-axis-one" />
          <span className="cinematic-axis cinematic-axis-two" />
          <span className="cinematic-geometry cinematic-geometry-left" />
          <span className="cinematic-geometry cinematic-geometry-right" />
        </div>
        <div className="cinematic-structure cinematic-structure-near">
          <span className="cinematic-frame cinematic-frame-one" />
          <span className="cinematic-frame cinematic-frame-two" />
          <span className="cinematic-frame cinematic-frame-three" />
          <span className="cinematic-core">
            <svg viewBox="0 0 100 100" focusable="false">
              <path d="M50 7 91 30v40L50 93 9 70V30L50 7Z" />
              <path d="m50 7 1 43 40-20M51 50l-1 43M51 50 9 30m42 20 40 20M9 70l42-20" />
              <path d="m50 28 20 11v22L50 72 30 61V39l20-11Z" />
            </svg>
          </span>
        </div>
        <div className="cinematic-particles">
          {introParticles.map((particle, index) => (
            <span
              key={index}
              style={{ left: particle.left, top: particle.top, animationDelay: `${index * -0.31}s` }}
            />
          ))}
        </div>
        <span className="cinematic-light-streak cinematic-light-streak-one" />
        <span className="cinematic-light-streak cinematic-light-streak-two" />
        <span className="cinematic-scanline" />
      </div>

      <div className="cinematic-content">
        <p className="cinematic-pretitle">SIGON DESIGNERS <span>·</span> INTELLIGENCE ENGINE</p>
        <h1 className="cinematic-title" id="cinematic-title">
          SIGON <span>AI</span>
        </h1>
        <div className="cinematic-copy-sequence">
          <p className="cinematic-tagline">THE FUTURE OF INTELLIGENCE</p>
          <p className="cinematic-welcome">WELCOME TO YOUR AI ASSISTANT</p>
          <p className="cinematic-credit">POWERED BY SIGON DESIGNERS <span>— IBRAHIM</span></p>
          <p className="cinematic-loading">
            <span className="cinematic-loader" aria-hidden="true"><i /><i /><i /></span>
            INITIALIZING SIGON AI...
          </p>
        </div>
        <p className="cinematic-footer">THINK BEYOND WHAT&apos;S NEXT <span>EST. FOR THE CURIOUS</span></p>
      </div>
    </div>
  );
}

export default function Home() {
  const [introVisible, setIntroVisible] = useState(true);
  const completeIntro = useCallback(() => setIntroVisible(false), []);
  const [activeView, setActiveView] = useState<"chat" | "image">("chat");
  const [chats, setChats] = useState<ChatSession[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [memoryManagerOpen, setMemoryManagerOpen] = useState(false);
  const [storageReady, setStorageReady] = useState(false);
  const [editingChatId, setEditingChatId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [spokenResponsesEnabled, setSpokenResponsesEnabled] = useState(false);
  const [voiceLanguage, setVoiceLanguage] = useState("en-KE");
  const [voiceStatus, setVoiceStatus] = useState("");
  const [isListening, setIsListening] = useState(false);
  const [draftAttachments, setDraftAttachments] = useState<DraftAttachment[]>([]);
  const [attachmentMenuOpen, setAttachmentMenuOpen] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [storageError, setStorageError] = useState("");
  const endOfMessagesRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const documentInputRef = useRef<HTMLInputElement>(null);
  const cameraFallbackInputRef = useRef<HTMLInputElement>(null);
  const cameraVideoRef = useRef<HTMLVideoElement>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const previewUrlsRef = useRef(new Set<string>());
  const attachmentContextRef = useRef(new Map<string, File[]>());
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const spokenResponsesRef = useRef(false);

  const releasePreview = useCallback((url: string | null) => {
    if (!url) return;
    URL.revokeObjectURL(url);
    previewUrlsRef.current.delete(url);
  }, []);

  const clearDraftAttachments = useCallback(() => {
    setDraftAttachments((current) => {
      current.forEach(({ previewUrl }) => releasePreview(previewUrl));
      return [];
    });
  }, [releasePreview]);

  const stopCamera = useCallback(() => {
    cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
    cameraStreamRef.current = null;
    setCameraOpen(false);
    setCameraError("");
  }, []);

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

  useEffect(() => {
    spokenResponsesRef.current = spokenResponsesEnabled;
  }, [spokenResponsesEnabled]);

  useEffect(
    () => () => {
      recognitionRef.current?.abort();
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
      cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
      previewUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      previewUrlsRef.current.clear();
      attachmentContextRef.current.clear();
    },
    [],
  );

  useEffect(() => {
    const video = cameraVideoRef.current;
    const stream = cameraStreamRef.current;
    if (!cameraOpen || !video || !stream) return;
    video.srcObject = stream;
    void video.play().catch(() => {
      setCameraError("The camera preview could not start. You can choose a photo instead.");
    });
    return () => {
      video.srcObject = null;
    };
  }, [cameraOpen]);

  const activeChat = chats.find((chat) => chat.id === activeChatId) ?? null;

  useEffect(() => {
    endOfMessagesRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeChat?.messages, isLoading]);

  const startNewChat = useCallback(() => {
    setActiveView("chat");
    setActiveChatId(null);
    setInput("");
    setError("");
    setAttachmentMenuOpen(false);
    setUploadProgress(null);
    clearDraftAttachments();
    stopCamera();
    setEditingChatId(null);
    setMobileNavOpen(false);
    textareaRef.current?.focus();
  }, [clearDraftAttachments, stopCamera]);

  const selectChat = useCallback((chatId: string) => {
    setActiveView("chat");
    setActiveChatId(chatId);
    setError("");
    setAttachmentMenuOpen(false);
    clearDraftAttachments();
    stopCamera();
    setMobileNavOpen(false);
  }, [clearDraftAttachments, stopCamera]);

  function addAttachmentFiles(files: FileList | File[]) {
    const incoming = Array.from(files);
    if (!incoming.length) return;
    const currentCount = draftAttachments.length;
    if (currentCount + incoming.length > MAX_ATTACHMENT_COUNT) {
      setError(`Attach up to ${MAX_ATTACHMENT_COUNT} files at a time.`);
      return;
    }
    const totalBytes = draftAttachments.reduce((total, item) => total + item.file.size, 0) +
      incoming.reduce((total, file) => total + file.size, 0);
    if (totalBytes > MAX_TOTAL_ATTACHMENT_BYTES) {
      setError("The combined attachment size must be 12 MB or less.");
      return;
    }
    const invalidFile = incoming.find((file) => {
      const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
      return !SUPPORTED_ATTACHMENT_EXTENSIONS.has(extension) || file.size > MAX_ATTACHMENT_BYTES || file.size === 0;
    });
    if (invalidFile) {
      setError(`“${invalidFile.name}” is unsupported, empty, or larger than the 8 MB per-file limit.`);
      return;
    }
    const nextAttachments = incoming.map((file) => {
      const extension = file.name.split(".").pop()?.toLowerCase();
      const isImage = ["jpg", "jpeg", "png", "webp"].includes(extension ?? "");
      const previewUrl = isImage ? URL.createObjectURL(file) : null;
      if (previewUrl) previewUrlsRef.current.add(previewUrl);
      return { id: createId(), file, previewUrl };
    });
    setDraftAttachments((current) => [...current, ...nextAttachments]);
    setAttachmentMenuOpen(false);
    setError("");
  }

  function removeDraftAttachment(id: string) {
    setDraftAttachments((current) => {
      const removed = current.find((attachment) => attachment.id === id);
      if (removed) releasePreview(removed.previewUrl);
      return current.filter((attachment) => attachment.id !== id);
    });
  }

  async function openCamera() {
    setAttachmentMenuOpen(false);
    setCameraError("");
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      cameraFallbackInputRef.current?.click();
      return;
    }
    try {
      cameraStreamRef.current = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      setCameraOpen(true);
    } catch {
      setCameraError("Camera access is unavailable. You can choose a photo instead.");
      setCameraOpen(true);
    }
  }

  async function captureCameraPhoto() {
    const video = cameraVideoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setCameraError("The camera is still starting. Please try again in a moment.");
      return;
    }
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 2048 / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const context = canvas.getContext("2d");
    if (!context) {
      setCameraError("This browser could not capture the camera image. Choose a photo instead.");
      return;
    }
    context.drawImage(video, 0, 0);
    const image = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    if (!image) {
      setCameraError("The camera image could not be captured. Please try again.");
      return;
    }
    const photo = new File([image], `sigon-photo-${Date.now()}.jpg`, { type: "image/jpeg" });
    stopCamera();
    addAttachmentFiles([photo]);
  }

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = input.trim() || (draftAttachments.length ? "Please review the attached file(s)." : "");
    if (!content || isLoading) return;

    const chatId = activeChatId ?? createId();
    const existingChat = chats.find((chat) => chat.id === chatId);
    const previousFiles = attachmentContextRef.current.get(chatId) ?? [];
    const fileMap = new Map<string, File>();
    for (const file of [...previousFiles, ...draftAttachments.map(({ file }) => file)]) {
      fileMap.set(getFileKey(file), file);
    }
    const filesForRequest = Array.from(fileMap.values());
    const availableFileKeys = new Set(filesForRequest.map(getFileKey));
    const missingFiles = (existingChat?.messages ?? [])
      .flatMap((message) => readAttachmentSummaries(message.attachments))
      .filter((attachment) => !availableFileKeys.has(getAttachmentSummaryKey(attachment)));
    if (missingFiles.length) {
      setError(`Files from earlier in this conversation are not available after a refresh. Reattach them to continue: ${missingFiles.map(({ name }) => name).join(", ")}.`);
      return;
    }
    const totalAttachmentBytes = filesForRequest.reduce((total, file) => total + file.size, 0);
    const imageFiles = filesForRequest.filter((file) =>
      ["jpg", "jpeg", "png", "webp"].includes(file.name.split(".").pop()?.toLowerCase() ?? ""),
    );
    if (filesForRequest.length > MAX_ATTACHMENT_COUNT) {
      setError(`This conversation can use up to ${MAX_ATTACHMENT_COUNT} attachments at a time. Start a new chat to analyze a different set.`);
      return;
    }
    if (totalAttachmentBytes > MAX_TOTAL_ATTACHMENT_BYTES || imageFiles.length > 3 ||
        imageFiles.some((file) => file.size > 4 * 1024 * 1024) ||
        imageFiles.reduce((total, file) => total + file.size, 0) > 8 * 1024 * 1024) {
      setError("This conversation's attachments exceed the safe limits. Start a new chat or remove some files.");
      return;
    }
    const userMessage: Message = {
      id: createId(),
      role: "user",
      content,
      ...(draftAttachments.length
        ? {
            attachments: draftAttachments.map(({ file }) => ({
              name: file.name,
              type: file.type || "application/octet-stream",
              size: file.size,
            })),
          }
        : {}),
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
    setUploadProgress(filesForRequest.length ? -1 : null);
    attachmentContextRef.current.set(chatId, filesForRequest);

    try {
      const localMemory = await getLocalMemoryContext(content);
      const payload = {
        messages: updatedChat.messages
          .slice(-20)
          .map(({ role, content: text }) => ({ role, content: text })),
        personalContext: localMemory.context,
        localMemories: {
          memories: localMemory.memories.map(({ category, title, content }) => ({
            category,
            title,
            content,
          })),
        },
      };
      let data: unknown;
      if (filesForRequest.length) {
        const formData = new FormData();
        formData.append("payload", JSON.stringify(payload));
        filesForRequest.forEach((file) => formData.append("attachments", file, file.name));
        setUploadProgress(0);
        data = await uploadChatRequest(formData, setUploadProgress);
      } else {
        const response = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        data = await response.json();
        if (!response.ok) {
          const message =
            data && typeof data === "object" && "error" in data
              ? String(data.error)
              : "SIGON AI could not respond. Please try again.";
          throw new Error(message);
        }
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
        sources: "sources" in data ? readWebSources(data.sources) : [],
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
      clearDraftAttachments();
      if ("suggestedMemories" in data && Array.isArray(data.suggestedMemories)) {
        for (const suggested of data.suggestedMemories) {
          if (
            suggested &&
            typeof suggested === "object" &&
            "category" in suggested &&
            "title" in suggested &&
            "content" in suggested &&
            typeof suggested.category === "string" &&
            typeof suggested.title === "string" &&
            typeof suggested.content === "string"
          ) {
            await upsertMemory({
              category: suggested.category,
              title: suggested.title,
              content: suggested.content,
            });
          }
        }
      }
      if (spokenResponsesRef.current) {
        if ("speechSynthesis" in window) {
          window.speechSynthesis.cancel();
          const utterance = new SpeechSynthesisUtterance(data.message);
          utterance.lang = voiceLanguage;
          window.speechSynthesis.speak(utterance);
        } else {
          setVoiceStatus("Spoken responses are not supported by this browser.");
        }
      }
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Something went wrong. Please try again.",
      );
    } finally {
      setIsLoading(false);
      setUploadProgress(null);
    }
  }

  function beginRenameChat(chat: ChatSession) {
    setEditingChatId(chat.id);
    setRenameValue(chat.title);
    setError("");
  }

  function saveChatRename(event: FormEvent<HTMLFormElement>, chatId: string) {
    event.preventDefault();
    const title = renameValue.trim();
    if (!title) {
      setError("A conversation name cannot be empty.");
      return;
    }

    setChats((current) =>
      current
        .map((chat) =>
          chat.id === chatId
            ? { ...chat, title: title.slice(0, 80), updatedAt: Date.now() }
            : chat,
        )
        .sort((a, b) => b.updatedAt - a.updatedAt),
    );
    setEditingChatId(null);
    setError("");
  }

  function deleteChat(chat: ChatSession) {
    if (!window.confirm(`Delete "${chat.title}" and its messages from this browser?`)) {
      return;
    }

    setChats((current) => current.filter((item) => item.id !== chat.id));
    attachmentContextRef.current.delete(chat.id);
    if (activeChatId === chat.id) {
      setActiveChatId(null);
      setInput("");
      setError("");
      setAttachmentMenuOpen(false);
      clearDraftAttachments();
      stopCamera();
    }
    if (editingChatId === chat.id) setEditingChatId(null);
  }

  async function copyResponse(message: Message) {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopiedMessageId(message.id);
      window.setTimeout(() => setCopiedMessageId(null), 1600);
    } catch {
      setError("Could not copy this response. Check clipboard permissions and try again.");
    }
  }

  function startVoiceInput() {
    const speechWindow = window as Window & {
      SpeechRecognition?: SpeechRecognitionConstructor;
      webkitSpeechRecognition?: SpeechRecognitionConstructor;
    };
    const Recognition =
      speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;

    if (!Recognition) {
      setVoiceStatus("Voice input is not supported in this browser. You can still type your message.");
      return;
    }

    const recognition = new Recognition();
    recognition.lang = voiceLanguage;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript?.trim();
      if (transcript) {
        setInput((current) => `${current.trim()} ${transcript}`.trim());
        setVoiceStatus("Voice input added to your message. Review it before sending.");
      }
    };
    recognition.onerror = (event) => {
      const message =
        event.error === "not-allowed" || event.error === "service-not-allowed"
          ? "Microphone access was denied. Allow microphone access in your browser settings and try again."
          : event.error === "audio-capture"
            ? "No microphone was found. Connect a microphone and try again."
            : event.error === "no-speech"
              ? "No speech was detected. Try again when you are ready."
              : "Voice input could not start. Check your microphone and browser permissions.";
      setVoiceStatus(message);
      setIsListening(false);
    };
    recognition.onend = () => {
      setIsListening(false);
      if (recognitionRef.current === recognition) recognitionRef.current = null;
    };
    recognitionRef.current = recognition;
    setVoiceStatus("Listening. Speak now.");
    setIsListening(true);

    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
      setIsListening(false);
      setVoiceStatus("The microphone could not start. Check browser permissions and try again.");
    }
  }

  function stopVoiceInput() {
    recognitionRef.current?.abort();
    recognitionRef.current = null;
    setIsListening(false);
    setVoiceStatus("Voice input stopped.");
  }

  function toggleSpokenResponses() {
    if (!spokenResponsesEnabled && !("speechSynthesis" in window)) {
      setVoiceStatus("Spoken responses are not supported by this browser.");
      return;
    }
    const enabled = !spokenResponsesEnabled;
    setSpokenResponsesEnabled(enabled);
    if (!enabled) window.speechSynthesis.cancel();
    setVoiceStatus(enabled ? "Spoken responses enabled." : "Spoken responses disabled.");
  }

  function handleComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  }

  const hasMessages = Boolean(activeChat?.messages.length);

  return (
    <>
    <main className="app-shell" inert={introVisible}>
      <div className="desert-particles" aria-hidden="true">
        {desertParticles.map((particle, index) => (
          <span key={index} style={particle} />
        ))}
      </div>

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

        <button
          className={`image-generator-nav${activeView === "image" ? " active" : ""}`}
          type="button"
          onClick={() => {
            setActiveView("image");
            setMobileNavOpen(false);
          }}
        >
          <Icon name="image" size={17} />
          <span>Image Generator</span>
          <span className="premium-nav-label">PREMIUM</span>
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
              <div
                key={chat.id}
                className={`chat-history-row${activeChatId === chat.id ? " selected" : ""}`}
              >
                {editingChatId === chat.id ? (
                  <form
                    className="chat-rename-form"
                    onSubmit={(event) => saveChatRename(event, chat.id)}
                  >
                    <input
                      aria-label="Conversation name"
                      autoFocus
                      maxLength={80}
                      value={renameValue}
                      onChange={(event) => setRenameValue(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Escape") setEditingChatId(null);
                      }}
                    />
                    <button type="submit" aria-label="Save conversation name">
                      Save
                    </button>
                    <button
                      type="button"
                      aria-label="Cancel renaming"
                      onClick={() => setEditingChatId(null)}
                    >
                      Cancel
                    </button>
                  </form>
                ) : (
                  <>
                    <button
                      className="chat-history-item"
                      onClick={() => selectChat(chat.id)}
                      title={chat.title}
                    >
                      <span className="history-title">{chat.title}</span>
                      <span className="history-date">{formatChatDate(chat.updatedAt)}</span>
                    </button>
                    <div className="chat-item-actions">
                      <button
                        className="chat-item-action"
                        aria-label={`Rename ${chat.title}`}
                        title="Rename conversation"
                        onClick={() => beginRenameChat(chat)}
                      >
                        <Icon name="edit" size={14} />
                      </button>
                      <button
                        className="chat-item-action delete"
                        aria-label={`Delete ${chat.title}`}
                        title="Delete conversation"
                        onClick={() => deleteChat(chat)}
                      >
                        <Icon name="trash" size={14} />
                      </button>
                    </div>
                  </>
                )}
              </div>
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
          <button
            type="button"
            className="memory-open-button"
            onClick={() => setMemoryManagerOpen(true)}
          >
            <Icon name="bot" size={15} />
            <span>Manage persistent memory</span>
          </button>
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
              <span>{activeView === "image" ? "Image Generator" : activeChat?.title ?? "New conversation"}</span>
            </div>
          </div>
          <div className="topbar-right">
            <PwaInstallButton />
            <span className="model-indicator">Your AI workspace</span>
            <span className="topbar-divider" />
            <span className="topbar-model">
              SIGON AI <span>·</span> {activeView === "image" ? "Cloudflare" : "Groq"}
            </span>
          </div>
        </header>

        <div className={`conversation-area${activeView === "chat" && hasMessages ? " has-messages" : ""}`}>
          {activeView === "image" ? (
            <ImageGenerator />
          ) : hasMessages ? (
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
                    {message.role === "user" && readAttachmentSummaries(message.attachments).length > 0 && (
                      <div className="message-attachments" aria-label="Attached files">
                        {readAttachmentSummaries(message.attachments).map((attachment, index) => (
                          <span className="message-attachment" key={`${attachment.name}-${index}`}>
                            <Icon name="file" size={13} />
                            <span>{attachment.name}</span>
                          </span>
                        ))}
                      </div>
                    )}
                    {message.role === "assistant" && readWebSources(message.sources).length > 0 && (
                      <div className="message-sources">
                        <h3>Sources</h3>
                        <ol>
                          {readWebSources(message.sources).map((source, index) => (
                            <li key={`${source.url}-${index}`}>
                              <a href={source.url} target="_blank" rel="noopener noreferrer">
                                [{index + 1}] {source.title}
                              </a>
                              {source.publishedDate && <span> · {source.publishedDate}</span>}
                            </li>
                          ))}
                        </ol>
                      </div>
                    )}
                    {message.role === "assistant" && (
                      <div className="message-toolbar">
                        <button
                          className="message-action"
                          aria-label={copiedMessageId === message.id ? "Response copied" : "Copy response"}
                          onClick={() => copyResponse(message)}
                        >
                          <Icon
                            name={copiedMessageId === message.id ? "check" : "copy"}
                            size={14}
                          />
                          {copiedMessageId === message.id ? "Copied" : "Copy"}
                        </button>
                      </div>
                    )}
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

        {activeView === "chat" && (
        <div className="composer-wrap">
          {error && (
            <div className="error-banner" role="alert">
              <span>{error}</span>
              <button aria-label="Dismiss error" onClick={() => setError("")}>×</button>
            </div>
          )}
          {storageError && <p className="storage-warning" role="status">{storageError}</p>}
          <form className="composer" onSubmit={sendMessage}>
            {draftAttachments.length > 0 && (
              <div className="attachment-preview-list" aria-label="Attachments to send">
                {draftAttachments.map(({ id, file, previewUrl }) => (
                  <div className="attachment-preview" key={id}>
                    {previewUrl ? (
                      <img src={previewUrl} alt={`Preview of ${file.name}`} />
                    ) : (
                      <span className="attachment-file-icon"><Icon name="file" size={20} /></span>
                    )}
                    <span className="attachment-preview-copy">
                      <span className="attachment-preview-name">{file.name}</span>
                      <span className="attachment-preview-size">{formatFileSize(file.size)}</span>
                    </span>
                    <button
                      type="button"
                      className="attachment-remove"
                      aria-label={`Remove ${file.name}`}
                      disabled={isLoading}
                      onClick={() => removeDraftAttachment(id)}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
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
            <div className="composer-tools">
              <div className="attachment-menu-wrap">
                <input
                  ref={photoInputRef}
                  className="visually-hidden"
                  type="file"
                  accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                  multiple
                  tabIndex={-1}
                  aria-hidden="true"
                  onChange={(event) => {
                    if (event.currentTarget.files) addAttachmentFiles(event.currentTarget.files);
                    event.currentTarget.value = "";
                  }}
                />
                <input
                  ref={documentInputRef}
                  className="visually-hidden"
                  type="file"
                  accept=".pdf,.docx,.doc,.txt,.csv,.xlsx,.xls,.pptx"
                  multiple
                  tabIndex={-1}
                  aria-hidden="true"
                  onChange={(event) => {
                    if (event.currentTarget.files) addAttachmentFiles(event.currentTarget.files);
                    event.currentTarget.value = "";
                  }}
                />
                <input
                  ref={cameraFallbackInputRef}
                  className="visually-hidden"
                  type="file"
                  accept="image/*"
                  capture="environment"
                  tabIndex={-1}
                  aria-hidden="true"
                  onChange={(event) => {
                    if (event.currentTarget.files) addAttachmentFiles(event.currentTarget.files);
                    event.currentTarget.value = "";
                    if (cameraOpen) stopCamera();
                  }}
                />
                <button
                  type="button"
                  className="attachment-trigger"
                  aria-label="Add attachments"
                  aria-expanded={attachmentMenuOpen}
                  disabled={isLoading}
                  onClick={() => setAttachmentMenuOpen((open) => !open)}
                >
                  <Icon name="plus" size={15} />
                  <span>Attach</span>
                </button>
                {attachmentMenuOpen && (
                  <div className="attachment-menu" role="group" aria-label="Attachment options">
                    <button type="button" disabled={isLoading} onClick={() => photoInputRef.current?.click()}>
                      <Icon name="image" size={16} /> Add photos
                    </button>
                    <button type="button" disabled={isLoading} onClick={openCamera}>
                      <Icon name="camera" size={16} /> Camera
                    </button>
                    <button type="button" disabled={isLoading} onClick={() => documentInputRef.current?.click()}>
                      <Icon name="file" size={16} /> Add files
                    </button>
                  </div>
                )}
              </div>
              <div className="voice-controls">
                <button
                  className={`voice-button${isListening ? " active" : ""}`}
                  type="button"
                  aria-label={isListening ? "Stop voice input" : "Start voice input"}
                  aria-pressed={isListening}
                  disabled={isLoading}
                  onClick={isListening ? stopVoiceInput : startVoiceInput}
                >
                  <Icon name="mic" size={15} />
                  <span>{isListening ? "Stop listening" : "Voice input"}</span>
                </button>
                <label className="voice-language">
                  <span className="visually-hidden">Voice language</span>
                  <select
                    value={voiceLanguage}
                    onChange={(event) => setVoiceLanguage(event.target.value)}
                    aria-label="Voice language"
                  >
                    <option value="en-KE">English</option>
                    <option value="sw-KE">Kiswahili</option>
                  </select>
                </label>
                <button
                  className={`voice-button${spokenResponsesEnabled ? " active" : ""}`}
                  type="button"
                  aria-label={
                    spokenResponsesEnabled
                      ? "Disable spoken responses"
                      : "Enable spoken responses"
                  }
                  aria-pressed={spokenResponsesEnabled}
                  onClick={toggleSpokenResponses}
                >
                  <Icon name={spokenResponsesEnabled ? "speaker" : "speakerOff"} size={15} />
                  <span>{spokenResponsesEnabled ? "Voice on" : "Voice off"}</span>
                </button>
              </div>
              {voiceStatus && (
                <p className="voice-status" role="status" aria-live="polite">
                  {voiceStatus}
                </p>
              )}
            </div>
            {isLoading && uploadProgress !== null && (
              <div className="attachment-upload-status" role="status" aria-live="polite">
                <span>
                  {uploadProgress < 0
                    ? "Preparing attachments..."
                    : uploadProgress < 100
                    ? `Uploading attachments · ${uploadProgress}%`
                    : "Reading attachments and preparing your answer"}
                </span>
                <progress value={Math.max(uploadProgress, 0)} max="100" aria-label="Attachment upload progress" />
              </div>
            )}
            <div className="composer-footer">
              <span className="composer-hint">Curiosity looks good on you.</span>
              <div className="composer-actions">
                <span className="keyboard-hint"><kbd>↵</kbd> to send</span>
                <button
                  className="send-button"
                  type="submit"
                  aria-label="Send message"
                  disabled={(!input.trim() && draftAttachments.length === 0) || isLoading}
                >
                  <Icon name="send" size={17} />
                </button>
              </div>
            </div>
          </form>
          <p className="disclaimer">SIGON AI can make mistakes. Consider checking important information.</p>
        </div>
        )}
      </section>
      {cameraOpen && (
        <div className="camera-overlay">
          <section className="camera-dialog" role="dialog" aria-modal="true" aria-labelledby="camera-title">
            <div className="camera-dialog-header">
              <div>
                <h2 id="camera-title">Take a photo</h2>
                <p>Capture a clear image to share with SIGON AI.</p>
              </div>
              <button type="button" className="camera-close" aria-label="Close camera" onClick={stopCamera}>
                ×
              </button>
            </div>
            {cameraError ? (
              <div className="camera-error" role="status">{cameraError}</div>
            ) : (
              <video ref={cameraVideoRef} autoPlay playsInline muted aria-label="Camera preview" />
            )}
            <div className="camera-dialog-actions">
              <button type="button" className="voice-button" onClick={() => cameraFallbackInputRef.current?.click()}>
                Choose a photo instead
              </button>
              {!cameraError && (
                <button type="button" className="send-button camera-capture" onClick={captureCameraPhoto}>
                  <Icon name="camera" size={17} />
                  <span>Capture photo</span>
                </button>
              )}
            </div>
          </section>
        </div>
      )}
      <MemoryManager
        open={memoryManagerOpen}
        onClose={() => setMemoryManagerOpen(false)}
      />
    </main>
    {introVisible && <CinematicIntro onComplete={completeIntro} />}
    </>
  );
}
