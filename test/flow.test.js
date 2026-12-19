import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Flight} from '../src/flight.js'
import {World} from '../src/world.js'
import {buildCity,routes} from '../src/city.js'
import {ChaseCamera} from '../src/view.js'
import {v} from '../src/math.js'

const dt=1/120
const options={flow:true,flowCurve:'ramp',grappleRange:140,grappleAngle:16,assist:true,chain:true,pull:1,boost:1,gravity:1,motion:true}
const silent={event(){}}
function rig(world=new World(),settings={}){
  const f=new Flight(world,{...options,...settings},silent)
  f.pos.set(0,28,0)
  f.grounded=false
  f.basis()
  return f
}
function line(f,side,offset){
  const h=f.hooks[side>0?1:0]
  f.keys.add(side>0?'KeyE':'KeyQ')
  h.preview.copy(f.origin).add(offset)
  f.fire(h)
  h.age=h.travel
  return h
}
function run(f,n){
  for(let i=0;i<n;i++)f.step(dt)
}

test('a side catch allows a shallow turn in 100 ms and a full corner in 400 ms',()=>{
  for(const side of [-1,1]){
    const f=rig()
    f.velocity.set(0,0,-48)
    line(f,side,v(side*30,0,0))
    const heading=()=>side*Math.atan2(f.velocity.x,-f.velocity.z)*180/Math.PI
    run(f,12)
    assert.ok(heading()>8&&heading()<20)
    run(f,36)
    assert.ok(heading()>80&&heading()<102)
    assert.ok(f.velocity.length()>45)
  }
})

test('Flow balances opposing reels but releasing either restores single-hook steering',()=>{
  const f=rig()
  f.velocity.set(0,0,-39)
  f.hooks[0].target=f.world.add(-21,-30,2,10,44)
  f.hooks[1].target=f.world.add(23,-46,2,10,44)
  line(f,-1,v(-20,4,-30))
  line(f,1,v(22,4,-46))
  run(f,12)
  assert.ok(f.flow.paired&&Math.abs(f.velocity.x)<1)
  f.keys.delete('KeyQ')
  const before=f.velocity.x
  f.step(dt)
  assert.ok(!f.flow.paired&&f.velocity.x>before)
  run(f,23)
  assert.ok(f.velocity.x>5)
})

test('Flow keeps direct sight hits exact and holds a shared wall until both hooks release',()=>{
  const f=rig()
  const wall=f.world.add(0,-51,40,2,80)
  f.keys.add('Mouse0'); f.keys.add('Mouse2')
  f.velocity.set(0,0,-22)
  f.step(dt)
  for(const h of f.hooks){
    assert.equal(h.object,wall)
    assert.ok(Math.abs(h.point.x-h.side*50*Math.tan(8*Math.PI/180)/Math.cos(f.pitch))<1e-5)
  }
  run(f,180)
  assert.ok(f.hooks.every(h=>h.pinned))
  f.keys.delete('Mouse0')
  f.yaw=Math.PI
  run(f,30)
  assert.ok(f.wallHook&&f.velocity.length()===0)
  f.keys.clear()
  run(f,2)
  assert.ok(!f.wallHook&&f.velocity.y<0)
})

test('release phase trades exit speed for height and awards a stronger upward burst',()=>{
  function swing(steps){
    // The late manual release is just over 100° into the arc.
    const f=rig(new World(),{releaseAngle:120})
    f.velocity.set(0,-22,-38)
    const h=line(f,1,v(18,10,-20))
    run(f,steps)
    assert.ok(h.caught)
    f.keys.clear()
    f.step(dt)
    return f
  }
  const low=swing(47),rise=swing(84)
  assert.ok(Math.abs(low.velocity.y)<10&&rise.velocity.y>32)
  assert.ok(Math.hypot(low.velocity.x,low.velocity.z)>Math.hypot(rise.velocity.x,rise.velocity.z))
  assert.ok(low.flow.reward>.2)
  const ordinary=swing(47)
  ordinary.flow.releaseTime=0
  ordinary.keys.add('ShiftLeft')
  ordinary.step(dt)
  low.keys.add('ShiftLeft')
  low.step(dt)
  assert.ok(low.velocity.y>ordinary.velocity.y+2)
  assert.ok(Math.abs(low.boostDirection.y-Math.sin(Math.PI/3))<1e-9)
  assert.ok(low.flow.boostKick>0)
  run(low,24)
  assert.ok(Math.abs(low.boostDirection.y-Math.sin(Math.PI/3))<1e-9)
})

test('boost stays 60° above horizontal during a sideways dive and stops winding the line',()=>{
  const f=rig()
  f.velocity.set(34,-18,-21)
  f.pitch=-1.1
  const h=line(f,1,v(0,15,-50))
  h.age+=.3
  const before=h.length
  f.keys.add('ShiftLeft')
  f.step(dt)
  assert.ok(Math.abs(f.boostDirection.y-Math.sin(Math.PI/3))<1e-9)
  assert.ok(Math.abs(f.boostDirection.dot(f.forward)-.5)<1e-9)
  assert.ok(f.velocity.y> -13)
  assert.equal(h.length,before)
  assert.equal(f.pull.length(),0)
})

test('Flow free flight ignores WASD, keeps 60° gas and preserves fast landing slides',()=>{
  const a=rig(),b=rig()
  for(const f of [a,b]){
    f.velocity.set(10,-3,-35)
    f.pitch=-.88
    f.keys.add('ShiftRight')
  }
  a.keys.add('KeyD');a.keys.add('KeyW')
  run(a,24);run(b,24)
  assert.deepEqual(a.velocity,b.velocity)
  assert.ok(Math.abs(a.boostDirection.y-Math.sin(Math.PI/3))<1e-9)
  a.keys.delete('ShiftRight')
  a.pos.y=.02
  a.velocity.set(10,-8,-35)
  a.step(dt)
  assert.ok(a.slideBrake>0)
  a.keys.clear()
  run(a,36)
  assert.ok(a.velocity.length()<.001&&a.flow.reward===0)
})

test('momentum rewards only preserve speed and clear on impact or reset',()=>{
  const a=rig(),b=rig()
  a.flow.earn(2)
  assert.equal(a.flow.reward,1)
  for(const f of [a,b]){f.velocity.set(0,0,-60);run(f,12)}
  assert.ok(-a.velocity.z<60&&a.velocity.z<b.velocity.z)
  a.reset()
  assert.equal(a.flow.reward,0)
})

test('shallow glances retain speed, rising vaults clear an edge and direct impacts stop forward travel',()=>{
  for(const [x,y,vx,vy] of [[-4,12,40,0],[0,18.5,0,4],[0,12,0,0]]){
    const f=rig()
    f.world.add(0,-10,10,10,20)
    f.previous.set(x,y,-4.5)
    f.pos.set(x,y,-4.65)
    f.velocity.set(vx,vy,-15)
    f.resolve(dt,true)
    if(vx) assert.ok(f.velocity.x>41&&f.velocity.y===0)
    else if(vy) assert.ok(f.pos.y>=20&&f.velocity.z===-15)
    else assert.equal(f.velocity.z,0)
  }
})

test('an assisted powered approach clears a graze but leaves direct approaches alone',()=>{
  for(const x of [0,4.9,-4.9]){
    const f=rig()
    f.world.add(0,-12,10,8,40)
    f.pos.x=x
    f.velocity.set(0,0,-48)
    f.boosting=true
    f.keys.add('ShiftLeft')
    run(f,22)
    if(x)assert.ok(Math.abs(f.pos.x)>5.42&&f.velocity.z< -36)
    else assert.equal(f.velocity.z,0)
  }
})

test('viaduct has a passable underside, a ceiling and a landable deck',()=>{
  const w=new World()
  w.add(0,0,24,5,20,0,0,18)
  const f=rig(w)
  f.pos.set(0,10,0)
  assert.equal(w.floor(f.pos),0)
  assert.equal(w.cast(f.pos,v(0,1,0),30),8)
  f.velocity.y=32
  run(f,30)
  assert.ok(f.pos.y<=16.2&&f.velocity.y<=0)
  f.pos.y=21;f.velocity.y=-20
  run(f,15)
  assert.equal(f.pos.y,20)
  assert.ok(f.grounded)
})

test('auto-chain off preserves the original anchors until physical detachment',()=>{
  const f=rig(new World(),{chain:false})
  f.velocity.set(0,0,-48)
  const a=line(f,-1,v(-16,10,-5)),b=line(f,1,v(16,10,-22))
  a.object={};b.object={}
  f.world.add(0,-65,120,5,50)
  f.step(dt)
  assert.equal(a.point.z,-5)
  assert.ok(a.active&&b.active)
})

function replay(world,start,pitch,flow=true,steps=600,tuning={}){
  const cam=new ChaseCamera(),pilot={root:{},shadow:{}}
  cam.camera.aspect=16/9
  let shots=0,braced=false,launched=false,landed=false,peak=0,drift=0
  const f=new Flight(world,{...options,flow,...tuning},{event:key=>{if(key==='hook')shots++}},cam.camera.position)
  f.reset(start);f.pitch=pitch;f.basis()
  cam.update(f,pilot,1,false)
  f.keys.add('Mouse0');f.keys.add('Mouse2')
  for(let i=0;i<steps;i++){
    f.step(dt)
    if(i%2)cam.update(f,pilot,2*dt,false)
    braced||=!!f.wallHook
    launched||=!f.grounded
    landed||=launched&&f.grounded
    peak=Math.max(peak,f.pos.y)
    drift=Math.max(drift,Math.abs(f.pos.x-start.x))
  }
  return {distance:start.z-f.pos.z,shots,braced,landed,launched,peak,drift}
}

for(const heights of [false,true]){
  test('five-second two-hook avenue sweep on '+(heights?'Kestrel Heights':'Kestrel District'),t=>{
    const w=new World()
    buildCity(null,w,heights)
    const pitch=Array.from({length:21},(_,i)=>(i-27)/200)
    for(const flow of [false,true]){
      const results=pitch.map(p=>replay(w,routes[0].start,p,flow))
      const median=key=>results.map(r=>r[key]).sort((a,b)=>a-b)[10]
      const braces=results.filter(r=>r.braced).length
      t.diagnostic((flow?'Flow':'Classic')+' | wall holds '+braces+'/21 | median distance '+median('distance').toFixed(1)+' m | median peak drift '+median('drift').toFixed(1)+' m | median peak altitude '+median('peak').toFixed(1)+' m')
      if(flow){
        assert.equal(braces,0)
        assert.ok(results.every(r=>r.shots>3&&r.launched&&!r.landed&&r.distance>200))
        assert.ok(median('drift')<5&&median('peak')<36)
      }
    }
    // The two motors can be at opposite ends of their curves during a
    // handoff. A new burst or full-strength reel must not pull us off course.
    for(const flowCurve of ['burst','constant','ramp']){
      for(const pull of [1,4]){
        if(flowCurve==='ramp'&&pull===1)continue // default sweep above
        for(const p of pitch){
          const r=replay(w,routes[0].start,p,true,600,{flowCurve,pull})
          assert.ok(!r.braced&&!r.landed&&r.distance>200,`${flowCurve} at ${pull}×, pitch ${p}`)
        }
      }
    }
    if(heights)for(const {start} of routes.slice(1)){
      assert.equal(w.floor(start),start.y)
      const r=replay(w,start,-.085,true,420)
      assert.ok(!r.braced&&!r.landed&&r.distance>150)
    }
  })
}

test('a manual transfer earns one reward, and waiting too long loses that opportunity',()=>{
  for(const wait of [10,100]){
    const f=rig()
    f.pos.y=58
    f.basis()
    f.velocity.set(0,0,-40)
    line(f,-1,v(-9,0,-64))
    run(f,50)
    f.keys.clear()
    run(f,wait)
    f.basis()
    const prior=f.flow.reward
    line(f,1,v(19,0,-56))
    line(f,-1,v(-19,0,-56))
    f.step(dt)
    const gained=f.flow.reward-prior
    if(wait===10)assert.ok(gained>.11&&gained<.13)
    else assert.ok(gained<=0)
  }
})

test('camera anticipation leaves aim angles intact and motion off removes offsets',()=>{
  const f=rig(),chase=new ChaseCamera(),p={root:{},shadow:{}}
  f.velocity.set(33,0,-40)
  f.flow.arc=.85
  f.flow.boostKick=1
  f.yaw=.18;f.pitch=-.3
  f.basis()
  chase.update(f,p,1,false)
  assert.ok(chase.lead>0&&chase.rise<0&&chase.impulse>0)
  assert.equal(chase.camera.rotation.x,f.pitch)
  assert.equal(chase.camera.rotation.y,f.yaw)
  f.settings.motion=false
  chase.update(f,p,2,false)
  assert.ok(Math.abs(chase.lead)+Math.abs(chase.impulse)+Math.abs(chase.rise)<.0001)
})
