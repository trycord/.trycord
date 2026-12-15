const test = require('node:test');
const assert = require('node:assert/strict');
const { ARENA, createMatch, getArena, matchSnapshot, setInput, stepMatch } = require('../../src/services/voice/relay-match');
const catalogue = require('../../src/services/voice/relay-maps.json');

const id='meridian-array';
const map=catalogue.find(x=>x.id===id);
const radius=12;
function clear(x,y){
  return x>=radius && x<=map.width-radius && y>=radius && y<=map.height-radius &&
    !map.walls.some(w=>x>w.x-radius&&x<w.x+w.w+radius&&y>w.y-radius&&y<w.y+w.h+radius);
}
function visit(x,y,lo=radius,hi=map.height-radius){
  const step=5,origin=[Math.round(x/step)*step,Math.round(y/step)*step],key=(a,b)=>a+':'+b;
  const cells=new Set([key(...origin)]), queue=[origin];
  assert.ok(clear(...origin));
  for(let i=0;i<queue.length;i++){
    const [a,b]=queue[i];
    for(const [u,v] of [[a+step,b],[a-step,b],[a,b+step],[a,b-step]]){
      const k=key(u,v);
      if(v<lo||v>hi||cells.has(k)||!clear(u,v))continue;
      cells.add(k);queue.push([u,v]);
    }
  }
  return (a,b)=>cells.has(key(Math.round(a/step)*step,Math.round(b/step)*step));
}

test('Meridian Array is authoritative, symmetric, and keeps protected starts for every supported team size',()=>{
  const geometry=getArena(id);
  assert.deepEqual(geometry.walls,map.walls);
  assert.ok(geometry.width*geometry.height>ARENA.width*ARENA.height*2.3);
  assert.equal(ARENA.id,'ember-yard');
  for(const w of map.walls){
    assert.ok(w.x>=0&&w.x+w.w<=map.width&&w.y>=0&&w.y+w.h<=map.height);
    assert.ok(map.walls.some(v=>v.x===map.width-w.x-w.w&&v.y===w.y&&v.w===w.w&&v.h===w.h&&v.kind===w.kind));
  }
  const route=visit(54,332);
  assert.ok(map.drones.every(([x,y])=>clear(x,y)&&route(x,y)));
  for(let size=1;size<=5;size++){
    const teams=['e','f'].map(name=>Array.from({length:size},(_,i)=>name+i));
    const match=createMatch(teams,0,id);
    const snapshot=matchSnapshot(match);
    assert.deepEqual(snapshot.arena,geometry);
    for(let i=0;i<size;i++){
      const left=snapshot.players[i],right=snapshot.players[i+size];
      assert.equal(left.y,right.y);assert.equal(left.x,map.width-right.x);
      for(const player of [left,right]){
        assert.ok(clear(player.x,player.y)&&route(player.x,player.y));
        assert.ok(map.walls.some(w=>w.y<player.y&&w.y+w.h>player.y&&w.x>left.x&&w.x+w.w<map.width-left.x),
          'an authoritative solid shields the spawn lane');
      }
    }
  }
});

test('three independent cross-map bands are traversable and spawn shields stop player movement',()=>{
  for(const [y,low,high] of [[90,15,175],[330,190,475],[575,490,645]]){
    assert.ok(visit(y===330?345:215,y,low,high)(y===330?775:905,y),'crossing for y='+y);
  }
  const match=createMatch([['e'],['f']],0,id);
  for(let tick=1;tick<=32;tick++){
    assert.ok(setInput(match,'e',{seq:tick,x:1,y:0,yaw:0}));
    stepMatch(match,tick*50);
  }
  assert.ok(match.players.get('e').x>240&&match.players.get('e').x<=260);
});
