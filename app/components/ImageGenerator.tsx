"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

const MAX_PROMPT_LENGTH = 2_000;

export default function ImageGenerator() {
  const [prompt, setPrompt] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [error, setError] = useState("");
  const imageUrlRef = useRef<string | null>(null);
  const isGeneratingRef = useRef(false);

  useEffect(() => () => {
    if (imageUrlRef.current) URL.revokeObjectURL(imageUrlRef.current);
  }, []);

  function replaceImageUrl(nextUrl: string) {
    if (imageUrlRef.current) URL.revokeObjectURL(imageUrlRef.current);
    imageUrlRef.current = nextUrl;
    setImageUrl(nextUrl);
  }

  async function generateImage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalizedPrompt = prompt.trim();
    if (!normalizedPrompt) {
      setError("Describe the image you want to create.");
      return;
    }
    if (isGeneratingRef.current) return;

    isGeneratingRef.current = true;
    setIsGenerating(true);
    setError("");
    try {
      const response = await fetch("/api/image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: normalizedPrompt }),
      });
      if (!response.ok) {
        let message = "Image generation failed. Please try again.";
        try {
          const data: unknown = await response.json();
          if (
            data &&
            typeof data === "object" &&
            "error" in data &&
            typeof data.error === "string"
          ) {
            message = data.error;
          }
        } catch {
          // Keep the generic message when the provider response is not JSON.
        }
        throw new Error(message);
      }

      const blob = await response.blob();
      if (!blob.type.startsWith("image/") || blob.size === 0) {
        throw new Error("SIGON AI received an invalid image response.");
      }
      replaceImageUrl(URL.createObjectURL(blob));
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Image generation failed. Please try again.",
      );
    } finally {
      isGeneratingRef.current = false;
      setIsGenerating(false);
    }
  }

  function clearImage() {
    if (imageUrlRef.current) URL.revokeObjectURL(imageUrlRef.current);
    imageUrlRef.current = null;
    setImageUrl(null);
    setError("");
  }

  return (
    <section className="image-generator" aria-labelledby="image-generator-title">
      <div className="image-generator-header">
        <div>
          <span className="premium-pill">PREMIUM · FLUX.1 SCHNELL</span>
          <h1 id="image-generator-title">Create with SIGON AI</h1>
          <p>Turn an idea into a polished image with Cloudflare Workers AI.</p>
        </div>
      </div>

      <div className="image-generator-layout">
        <form className="image-prompt-panel" onSubmit={generateImage}>
          <label htmlFor="image-prompt">Describe your image</label>
          <textarea
            id="image-prompt"
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            placeholder="A cinematic futuristic city floating above the clouds..."
            maxLength={MAX_PROMPT_LENGTH}
            rows={7}
            disabled={isGenerating}
          />
          <div className="image-prompt-meta">
            <span>Be specific about style, lighting, subject, and mood.</span>
            <span>{prompt.length}/{MAX_PROMPT_LENGTH}</span>
          </div>
          {error && (
            <div className="image-error" role="alert">
              {error}
            </div>
          )}
          <button
            className="image-generate-button"
            type="submit"
            disabled={!prompt.trim() || isGenerating}
          >
            <span className="image-button-spark" aria-hidden="true">✦</span>
            {isGenerating ? "Generating..." : "Generate Image"}
          </button>
        </form>

        <div className="image-preview-panel">
          <div className="image-preview" aria-live="polite">
            {isGenerating ? (
              <div className="image-loading" role="status">
                <span className="image-loader" aria-hidden="true">
                  <i /><i /><i />
                </span>
                <strong>Creating your image</strong>
                <span>Shaping light, detail, and atmosphere...</span>
              </div>
            ) : imageUrl ? (
              <img src={imageUrl} alt={`Generated image for prompt: ${prompt.trim()}`} />
            ) : (
              <div className="image-preview-placeholder">
                <span aria-hidden="true">✦</span>
                <strong>Your image will appear here</strong>
                <small>Describe your vision, then generate.</small>
              </div>
            )}
          </div>
          {imageUrl && !isGenerating && (
            <div className="image-preview-actions">
              <a
                className="image-download-button"
                href={imageUrl}
                download="sigon-ai-image.png"
              >
                Download Image
              </a>
              <button type="button" className="image-clear-button" onClick={clearImage}>
                Clear
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
