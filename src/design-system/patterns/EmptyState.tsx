import type { ReactNode } from 'react';

/** A sentence and one action. No illustration, no icon. */
export function EmptyState({
  sentence,
  action,
  heading,
}: {
  sentence: string;
  action?: ReactNode;
  /** The page has nothing else: the sentence is its heading. */
  heading?: boolean;
}) {
  const Sentence = heading ? 'h1' : 'p';
  return (
    <div className="empty-state">
      <Sentence className="empty-state__sentence">{sentence}</Sentence>
      {action ? <div className="empty-state__action">{action}</div> : null}
    </div>
  );
}
