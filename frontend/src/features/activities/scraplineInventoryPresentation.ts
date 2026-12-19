import { scraplineParts, type ScraplineKind } from './scraplineAssembly';

const visual = {
  core:{category:'power',summary:'Required command block. Supplies base power and anchors the build.',thumbnail:new URL('./scraplineCatalogAssets/core.webp',import.meta.url).href},
  cube:{category:'structure',summary:'A basic structural block for general assembly.',thumbnail:new URL('./scraplineCatalogAssets/cube.webp',import.meta.url).href},
  wedge:{category:'structure',summary:'A sloped structural block. Uses one grid cell.',thumbnail:new URL('./scraplineCatalogAssets/wedge.webp',import.meta.url).href},
  beam:{category:'structure',summary:'A lightweight structural link for extending an assembly.',thumbnail:new URL('./scraplineCatalogAssets/beam.webp',import.meta.url).href},
  armor:{category:'structure',summary:'A heavier structural block with more health.',thumbnail:new URL('./scraplineCatalogAssets/armor.webp',import.meta.url).href},
  wheel:{category:'movement',summary:'Ground movement with tire grip.',thumbnail:new URL('./scraplineCatalogAssets/wheel.webp',import.meta.url).href},
  track:{category:'movement',summary:'Ground movement with a tread. Opposing tracks can pivot the vehicle.',thumbnail:new URL('./scraplineCatalogAssets/track.webp',import.meta.url).href},
  hover:{category:'movement',summary:'Provides lift and movement without ground wheels.',thumbnail:new URL('./scraplineCatalogAssets/hover.webp',import.meta.url).href},
  wing:{category:'movement',summary:'Produces lift with forward airspeed. Keep paired aerofoils level around the center of mass.',thumbnail:new URL('./scraplineCatalogAssets/wing.webp',import.meta.url).href},
  thruster:{category:'movement',summary:'Accelerates away from the blue exhaust. Rotating it redirects thrust.',thumbnail:new URL('./scraplineCatalogAssets/thruster.webp',import.meta.url).href},
  pulse:{category:'combat',summary:'Place an upright pulse repeater to fire in skirmishes. Its mounting angle sets the firing direction.',thumbnail:new URL('./scraplineCatalogAssets/pulse.webp',import.meta.url).href},
  battery:{category:'power',summary:'Increases the amount of power the assembly can supply.',thumbnail:new URL('./scraplineCatalogAssets/battery.webp',import.meta.url).href},
} as const satisfies Record<ScraplineKind,{category:'structure'|'movement'|'power'|'combat';summary:string;thumbnail:string}>;

export type ScraplineCatalogCategory=typeof visual[ScraplineKind]['category'];
type CatalogEntry=typeof visual[ScraplineKind]&typeof scraplineParts[ScraplineKind]&{
  kind:ScraplineKind;
  buildable:boolean;
};
export const scraplineCatalog=Object.freeze(Object.fromEntries(
  (Object.keys(visual) as ScraplineKind[]).map(kind=>[
    kind,Object.freeze({kind,...scraplineParts[kind],...visual[kind],buildable:kind!=='core'}),
  ]),
) as Record<ScraplineKind,CatalogEntry>);

export const scraplineCatalogGroups = [
  {id:'structure', label:'Structure', kinds:['cube','wedge','beam','armor']},
  {id:'movement', label:'Movement', kinds:['wheel','track','hover','wing','thruster']},
  {id:'combat', label:'Combat', kinds:['pulse']},
  {id:'power', label:'Power', kinds:['battery','core']},
] as const satisfies readonly {id:ScraplineCatalogCategory;label:string;kinds:readonly ScraplineKind[]}[];
