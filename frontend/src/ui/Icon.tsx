// The established icon set, mounted into React.
//
// The old catalogue draws its SVG with DOM calls. This wrapper gives it a
// host element and lets it draw, so there is exactly one icon set in the
// product and the rebuild cannot drift from it. An unknown name falls back
// the same way it always has.

import { useEffect, useRef } from 'react';

import { createIcon } from '../platform/legacy';

export function Icon({ name, size = 16, weight }: {
  name: string;
  size?: number;
  weight?: number;
}) {
  const host = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const node = host.current;
    if (!node) return;
    node.replaceChildren(createIcon(name, { size, weight }));
    return () => { node.replaceChildren(); };
  }, [name, size, weight]);

  return <span ref={host} className="ui-icon" aria-hidden="true" />;
}
