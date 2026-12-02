"use client";

import { useEffect, useRef } from "react";
import type { KnowledgeDocument } from "../data/mock-data";
import { Icon } from "./icon";

export function DocumentViewer({
  document,
  initialSectionHeading,
  isLoading = false,
  error,
  onClose,
}: {
  document: KnowledgeDocument;
  initialSectionHeading?: string;
  isLoading?: boolean;
  error?: string;
  onClose: () => void;
}) {
  const selectedSectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    selectedSectionRef.current?.scrollIntoView({ block: "start" });
  }, [document.id, initialSectionHeading]);

  return (
    <div
      className="viewer-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="document-viewer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="viewer-title"
      >
        <header className="viewer-header">
          <div className="viewer-heading">
            <span className="summary-icon">
              <Icon name="documents" />
            </span>
            <div>
              <p className="eyebrow">DOCUMENT PREVIEW</p>
              <h2 id="viewer-title">{document.title}</h2>
            </div>
          </div>
          <button
            className="icon-button"
            type="button"
            aria-label="Close document preview"
            onClick={onClose}
          >
            <Icon name="close" />
          </button>
        </header>

        <div className="viewer-meta">
          <span>Version {document.version}</span>
          <span>Effective {document.effectiveDate}</span>
          <span>
            {document.audience === "General"
              ? "Company-wide"
              : `${document.audience} role`}
          </span>
        </div>

        <div className="viewer-body">
          {isLoading ? (
            <p className="viewer-empty" aria-live="polite">
              Loading document preview...
            </p>
          ) : error ? (
            <p className="inline-error" role="alert">
              {error}
            </p>
          ) : document.sections.length === 0 ? (
            <p className="viewer-empty">
              No preview content is available for this document.
            </p>
          ) : (
            document.sections.map((section) => (
              <article
                className={`viewer-section ${
                  section.heading === initialSectionHeading ? "highlighted" : ""
                }`}
                key={section.heading}
                ref={
                  section.heading === initialSectionHeading
                    ? selectedSectionRef
                    : undefined
                }
              >
                {section.headingPath && section.headingPath.length > 1 && (
                  <p className="eyebrow">
                    {section.headingPath.slice(0, -1).join(" / ")}
                  </p>
                )}
                <h3>{section.heading}</h3>
                <p>{section.content}</p>
              </article>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
