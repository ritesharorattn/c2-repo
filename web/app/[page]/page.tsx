const pages = [
  "login",
  "dashboard",
  "assistant",
  "documents",
  "hr",
  "finance",
  "document-management",
  "users",
  "roles",
  "audit",
];

export const dynamicParams = false;

export function generateStaticParams() {
  return pages.map((page) => ({ page }));
}

export default function RoutedPage() {
  return null;
}
