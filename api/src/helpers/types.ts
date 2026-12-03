export type DocumentFormat = "pdf" | "docx" | "markdown";
export type DocumentAudience = "General" | "Admin" | "Engineering" | "HR" | "Finance";

export interface DocumentMetadata {
  title: string;
  category: string;
  date: string;
  version: string;
  status: "Active" | "In review";
}

export interface DocumentBlock {
  kind: "heading" | "paragraph";
  text: string;
  level?: number;
  page?: number;
  isList?: boolean;
}

export interface DocumentParagraph {
  text: string;
  page: number | null;
  isList: boolean;
}

export interface ParsedSection {
  heading: string;
  headingPath: string[];
  paragraphs: DocumentParagraph[];
  content: string;
  pageStart: number | null;
  pageEnd: number | null;
}

export interface DocumentChunk {
  content: string;
  headingPath: string[];
  pageStart: number | null;
  pageEnd: number | null;
  tokenCount: number;
}
