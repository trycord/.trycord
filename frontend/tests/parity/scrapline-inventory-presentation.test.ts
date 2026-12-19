import {expect,it} from 'vitest';
import {scraplineParts,type ScraplineKind} from '../../src/features/activities/scraplineAssembly';
import {scraplineCatalog,scraplineCatalogGroups} from '../../src/features/activities/scraplineInventoryPresentation';

it('presents exactly the working engineering catalog with separate real thumbnail URLs',()=>{
  const keys=Object.keys(scraplineParts) as ScraplineKind[];
  const items=scraplineCatalogGroups.flatMap(group=>group.kinds);
  expect([...items].sort()).toEqual([...keys].sort());
  expect(new Set(items.map(id=>scraplineCatalog[id].thumbnail)).size).toBe(keys.length);
  for(const kind of keys) {
    const row=scraplineCatalog[kind];
    expect(row).toMatchObject(scraplineParts[kind]);
    expect(row.thumbnail).toMatch(/\.webp$/);
    expect(row.buildable).toBe(kind!=='core');
    expect(scraplineCatalogGroups.find(group=>group.id===row.category)?.kinds).toContain(kind);
  }
  expect(scraplineCatalog.track).toMatchObject({category:'movement',mass:4.8,draw:2,health:75});
});
