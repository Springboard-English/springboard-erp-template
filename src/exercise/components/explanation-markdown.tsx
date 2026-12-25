import ReactMarkdown, { type Components } from "react-markdown";

// Reached only through the dynamic import in explanation.tsx: `react-markdown`
// touches `document` while being imported, and the exercise barrel must stay
// importable from Node. See components/guides/SectionMarkdown.tsx.

// Plain CommonMark, without remark-gfm: explanations use "~" for "meaning", and
// GFM would strike through the words between two of them.
//
// `whitespace-pre-line` keeps a single line break, which Markdown would fold
// into a space, so text written without any Markdown reads as it was typed.
const heading: Components["h1"] = ({ children }) => (
  <p className="whitespace-pre-line font-extrabold">{children}</p>
);

const COMPONENTS: Components = {
  h1: heading,
  h2: heading,
  h3: heading,
  h4: heading,
  h5: heading,
  h6: heading,
  p: ({ children }) => <p className="whitespace-pre-line">{children}</p>,
  strong: ({ children }) => <strong className="font-extrabold">{children}</strong>,
  ul: ({ children }) => <ul className="list-disc space-y-0.5 pl-5">{children}</ul>,
  ol: ({ children, start }) => (
    <ol start={start} className="list-decimal space-y-0.5 pl-5">
      {children}
    </ol>
  ),
  li: ({ children }) => <li className="whitespace-pre-line">{children}</li>,
};

/** An explanation's text with its Markdown drawn: bold, lists and line breaks. */
export default function ExplanationMarkdown({ text }: { text: string }) {
  return <ReactMarkdown components={COMPONENTS}>{text}</ReactMarkdown>;
}
