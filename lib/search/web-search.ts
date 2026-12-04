import "server-only";

export type SearchTopic = "general" | "news";
export type SearchDepth = "basic" | "advanced";

export type WebSearchSource = {
  title: string;
  url: string;
  publishedDate: string | null;
  content: string;
  pageContent: string;
};

export interface WebSearchProvider {
  search(query: string, options: { topic: SearchTopic; depth: SearchDepth }): Promise<WebSearchSource[]>;
}

export class SearchProviderError extends Error {
  constructor(
    readonly code: "timeout" | "network" | "http_error" | "invalid_json" | "invalid_response",
    readonly httpStatus?: number,
  ) {
    super(code);
  }
}

const SEARCH_TIMEOUT_MS = 20_000;
const MAX_SEARCH_RESULTS = 5;
const MAX_SNIPPET_CHARS = 1_200;
const MAX_PAGE_CONTENT_CHARS = 3_500;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readWebSources(data: unknown): WebSearchSource[] {
  if (!isRecord(data) || !Array.isArray(data.results)) {
    throw new SearchProviderError("invalid_response");
  }
  const sources: WebSearchSource[] = [];
  const seenUrls = new Set<string>();
  for (const result of data.results) {
    if (!isRecord(result) || typeof result.url !== "string" || typeof result.title !== "string") continue;
    let url: URL;
    try {
      url = new URL(result.url);
    } catch {
      continue;
    }
    if (url.protocol !== "https:" || url.username || url.password || seenUrls.has(url.href)) continue;
    seenUrls.add(url.href);
    const content = typeof result.content === "string" ? result.content.trim() : "";
    const pageContent = typeof result.raw_content === "string" ? result.raw_content.trim() : "";
    sources.push({
      title: result.title.trim().slice(0, 250) || url.hostname,
      url: url.href,
      publishedDate: typeof result.published_date === "string" ? result.published_date.slice(0, 80) : null,
      content: (content || pageContent).slice(0, MAX_SNIPPET_CHARS),
      pageContent: pageContent.slice(0, MAX_PAGE_CONTENT_CHARS),
    });
    if (sources.length >= MAX_SEARCH_RESULTS) break;
  }
  return sources;
}

export class TavilySearchProvider implements WebSearchProvider {
  constructor(private readonly apiKey: string) {}

  async search(query: string, options: { topic: SearchTopic; depth: SearchDepth }): Promise<WebSearchSource[]> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), SEARCH_TIMEOUT_MS);
    try {
      let response: Response;
      try {
        response = await fetch("https://api.tavily.com/search", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${this.apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            query,
            topic: options.topic,
            search_depth: options.depth,
            max_results: MAX_SEARCH_RESULTS,
            include_answer: false,
            include_published_date: true,
            include_raw_content: "markdown",
          }),
          signal: controller.signal,
          cache: "no-store",
        });
      } catch {
        throw new SearchProviderError(controller.signal.aborted ? "timeout" : "network");
      }
      if (!response.ok) throw new SearchProviderError("http_error", response.status);

      let data: unknown;
      try {
        data = await response.json();
      } catch {
        throw new SearchProviderError("invalid_json");
      }
      return readWebSources(data);
    } finally {
      clearTimeout(timeout);
    }
  }

}

export type SearchProviderName = "tavily";

const searchProviderFactories: Record<SearchProviderName, (apiKey: string) => WebSearchProvider> = {
  tavily: (apiKey) => new TavilySearchProvider(apiKey),
};

export function createWebSearchProvider(name: SearchProviderName, apiKey: string): WebSearchProvider {
  return searchProviderFactories[name](apiKey);
}
