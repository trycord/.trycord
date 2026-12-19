/** The game accepts a synchronous draft/settings store, not a Trycord client,
 * auth token, URL, or user ID. Network-backed providers may cache drafts
 * locally; this port does not assert server synchronization. */
export type ScraplineStorage=Readonly<{
  getItem(key:string):string|null;
  setItem(key:string,value:string):void;
  removeItem(key:string):void;
  subscribe?(listener:(key:string|null)=>void):()=>void;
}>;
export function createScraplineBrowserStorage(browser:Window):ScraplineStorage|null{
  try {
    const store=browser.localStorage;
    return {
      getItem:key=>store.getItem(key),setItem:(key,value)=>store.setItem(key,value),
      removeItem:key=>store.removeItem(key),
      subscribe(listener){
        const changed=(e:StorageEvent)=>{if(e.storageArea===store)listener(e.key);};
        browser.addEventListener('storage',changed);
        return ()=>browser.removeEventListener('storage',changed);
      },
    };
  }catch{return null;}
}
