// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, expect, it } from 'vitest';
import { ActivityNativeDisplayButton, ActivityViewport } from '../../src/features/activities/ActivityViewport';

function Game() {
  const [count,setCount]=useState(0);
  return <section aria-label="Game controls"><button onClick={()=>setCount(count+1)}>Turn {count}</button><ActivityNativeDisplayButton /></section>;
}
afterEach(()=>{
  cleanup();
  Reflect.deleteProperty(document,'fullscreenEnabled');
  Reflect.deleteProperty(document,'fullscreenElement');
  Reflect.deleteProperty(document,'exitFullscreen');
  Reflect.deleteProperty(HTMLElement.prototype,'requestFullscreen');
});
it('portals the viewport without unmounting the existing app or requiring a native API',()=>{
  const view=render(<><p>App stays mounted</p><ActivityViewport title="Bridge"><Game/></ActivityViewport></>);
  const dialog=view.getByRole('dialog',{name:'Bridge game viewport'});
  expect(dialog.parentElement).toBe(document.body);
  expect(view.container.contains(dialog)).toBe(false);
  expect(view.getByText('App stays mounted')).toBeTruthy();
  expect(view.queryByText('Browser fullscreen')).toBeNull();
  fireEvent.click(view.getByText('Turn 0'));
  expect(view.getByText('Turn 1')).toBeTruthy();
});
it('keeps state on native exit and when the browser denies a request',async()=>{
  let fullscreen:Element|null=null,denied=false;
  Object.defineProperties(document,{
    fullscreenEnabled:{configurable:true,value:true},
    fullscreenElement:{configurable:true,get:()=>fullscreen},
    exitFullscreen:{configurable:true,value:async()=>{
      fullscreen=null;document.dispatchEvent(new Event('fullscreenchange'));
    }},
  });
  Object.defineProperty(HTMLElement.prototype,'requestFullscreen',{configurable:true,value:async function(this:HTMLElement){
    if(denied)throw Error('denied');
    fullscreen=this;document.dispatchEvent(new Event('fullscreenchange'));
  }});
  const view=render(<ActivityViewport title="Blackout"><Game/></ActivityViewport>);
  fireEvent.click(view.getByText('Turn 0'));
  expect(view.getByRole('region',{name:'Game controls'}).contains(view.getByText('Browser fullscreen'))).toBe(true);
  fireEvent.click(view.getByText('Browser fullscreen'));
  await waitFor(()=>expect(view.getByText('Exit browser fullscreen')).toBeTruthy());
  await act(()=>document.exitFullscreen());
  expect(view.getByText('Turn 1')).toBeTruthy();
  denied=true;
  await act(async()=>fireEvent.click(view.getByText('Browser fullscreen')));
  expect(view.getByText('Turn 1')).toBeTruthy();
});
