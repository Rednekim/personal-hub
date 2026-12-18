interface ConsentGatedScriptProps {
  id: string;
  category: "analytics";
  src?: string;
  inlineCode?: string;
}

/**
 * Renders an inert script tag (`type="text/plain"`) until vanilla-cookieconsent
 * activates the matching `data-category` after explicit user opt-in.
 */
export function ConsentGatedScript({ id, category, src, inlineCode }: ConsentGatedScriptProps) {
  if (src) {
    return <script id={id} type="text/plain" data-category={category} src={src} async />;
  }

  return (
    <script
      id={id}
      type="text/plain"
      data-category={category}
      // oxlint-disable-next-line react/no-danger -- Inert script gated by vanilla-cookieconsent until opt-in.
      dangerouslySetInnerHTML={{ __html: inlineCode ?? "" }}
    />
  );
}
