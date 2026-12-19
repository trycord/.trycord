import type {ScraplineKind} from './scraplineAssembly';
import {scraplineCatalog} from './scraplineInventoryPresentation';

/** Decorative actual-geometry still. Keep the part label on the parent button. */
export function ScraplineCatalogThumbnail({kind,className}:Readonly<{kind:ScraplineKind;className?:string}>) {
  return <img className={className} src={scraplineCatalog[kind].thumbnail} alt="" aria-hidden="true"
    width={256} height={192} loading="lazy" decoding="async" draggable={false}/>;
}
