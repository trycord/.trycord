// Render the shared SVG catalogue through a React ref.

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
