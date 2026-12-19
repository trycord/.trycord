import { describe,expect,it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import ScraplineSignInEntry from '../../src/features/activities/ScraplineSignInEntry';
import { scraplineAuthRoute,scraplineSignInHref,scraplineSignInReturn } from '../../src/features/activities/scraplineAuthEntry';
import { ActivityPlatformGate } from '../../src/features/activities/ActivityPlatformGate';
import { routeHref } from '../../src/platform/router';

describe('Scrapline first-party sign-in boundary',()=>{
  it('only elects the canonical preview and exact enabled aliases',()=>{
    for(const url of ['/home/scrapline','/home/velocity','/home/velocity/workshop']){
      expect(scraplineAuthRoute(url,true)).toBe(true);
      expect(scraplineAuthRoute(url,false)).toBe(false);
    }
    for(const name of ['/','/login','/home/scrapline/community','https://outside.test/home/scrapline',null]){
      expect(scraplineAuthRoute(name,true)).toBe(false);
    }
  });
  it('sends a fixed safe local return under an app mount',()=>{
    expect(routeHref(scraplineSignInHref,'/app',true)).toBe('/app/login?next=%2Fhome%2Fscrapline');
    expect(scraplineSignInReturn('?next=%2Fhome%2Fscrapline',true)).toBe('/home/scrapline');
    expect(scraplineSignInReturn('?next=%2Fhome%2Fscrapline',false)).toBeNull();
    for(const query of ['?next=//outside.test','?next=https://outside.test','?next=/home/scrapline/other',
      '?next=/home/scrapline&next=/home/scrapline','?next=/home/scrapline&next=https://outside.test',
      '?next=/home/scrapline%3Fx=y','?next=/home/scrapline%23elsewhere','?next=%252Fhome%252Fscrapline']){
      expect(scraplineSignInReturn(query,true)).toBeNull();
    }
  });
  it('renders only branded navigation, not a second form or token input',()=>{
    const markup=renderToStaticMarkup(<ActivityPlatformGate title="Scrapline" platform="desktop-only">
      <ScraplineSignInEntry sessionIssue="Your session ended." />
    </ActivityPlatformGate>);
    expect(markup).toContain('Sign in with Trycord');
    expect(markup).toContain(scraplineSignInHref);
    expect(markup).toContain('existing Trycord sign-in');
    expect(markup).toContain('Your session ended.');
    expect(markup).not.toContain('<input');
    expect(markup).not.toContain('<form');
  });
});
