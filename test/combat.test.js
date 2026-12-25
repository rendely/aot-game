import {test} from 'node:test'
import assert from 'node:assert/strict'
import {World} from '../src/world.js'
import {buildCity,routes} from '../src/city.js'
import {Flight} from '../src/flight.js'
import {ChaseCamera} from '../src/view.js'
import {Combat,heightsRoster,patrols} from '../src/combat.js'
import {v} from '../src/math.js'

const dt=1/120
function rig(spec=patrols[0]){
  const world=new World(),events=[]
  const f=new Flight(world,{titans:true,gravity:1.6,pull:1.65,boost:2.55,flow:true},{event:key=>events.push(key)})
  const c=new Combat([{...spec,x:0,z:0,end:-50}])
  const t=c.titans[0]
  f.reset(v(0,0,3))
  const run=(ticks,fly=false)=>{
    for(let i=0;i<ticks;i++){
      if(fly&&!c.defeated)f.step(dt)
      c.step(f,dt)
    }
  }
  return {world,events,f,c,t,run}
}

function atNape(f,t,distance=1.45){
  f.pos.copy(t.body.nape).addScaledVector(t.body.back,distance)
  f.pos.y-=1.05
  f.basis()
}

test('a patrol turns into a run at exactly 80 m of eye-to-rig sight, and loses sight behind a building',()=>{
  const {world,f,t,run}=rig()
  f.pos.set(0,t.height*.92-1.05,80.01)
  run(1)
  assert.equal(t.chasing,false)
  assert.ok(t.yaw>0)
  assert.equal(t.pos.z,0) // Facing away from its patrol, it must turn before moving.
  f.pos.z=t.pos.z+80
  run(1)
  assert.ok(t.chasing)
  assert.ok(t.pos.z>0)
  world.add(0,25,5,8,28)
  run(1)
  assert.equal(t.chasing,false)
  const last=t.lastSeen.clone()
  f.pos.x=3
  run(120)
  assert.ok(t.pos.z>12&&t.pos.z<21)
  assert.equal(t.pos.x,0)
  assert.deepEqual(t.lastSeen,last)
  run(1050+3*120) // Allow the patrol to turn back before retracing the chase.
  assert.ok(t.pos.z<0)
  f.pos.set(0,90,t.pos.z+50)
  run(1)
  assert.equal(t.chasing,false)
})

test('bridge clearance and rooftops use the same sight geometry as the hooks',()=>{
  const {world,t,f,run}=rig(patrols[2])
  world.add(0,16,22,3,19,0,0,16)
  f.pos.set(0,0,34)
  run(1)
  assert.ok(t.chasing)
  f.pos.y=23
  run(1)
  assert.equal(t.chasing,false)
  f.pos.y=0
  run(200)
  assert.ok(t.pos.z>17)
})

test('a visible pilot on a low roof draws a chase without pulling the body through the wall',()=>{
  const {world,t,f,run}=rig()
  world.add(0,16,18,12,7)
  f.pos.set(0,7,16)
  run(300)
  assert.ok(t.chasing)
  assert.ok(Math.abs(t.pos.z-(10-t.radius))<.001)
  assert.equal(t.hp,1)
})

test('proximity alone never swings or deals damage, even when F is held in the movement keys',()=>{
  const {c,t,run,f,events}=rig()
  f.keys.add('KeyF')
  run(500)
  assert.equal(t.hp,1)
  assert.equal(c.slash,null)
  assert.ok(events.includes('grab'))
  assert.ok(!events.includes('slash')&&!events.includes('strike'))
})

test('one nape cut kills immediately, later swings cycle but cannot kill again, reset restores the patrol',()=>{
  const {c,t,run,events,f}=rig()
  t.cooldown=10
  const styles=[]
  for(let hit=1;hit<=4;hit++){
    atNape(f,t)
    c.pressSlash(f)
    run(1)
    assert.equal(t.hp,0)
    assert.ok(!t.chasing&&!t.attack&&!t.velocity.length())
    assert.equal(c.defeated,false)
    assert.equal(events.filter(k=>k==='slash').length,hit)
    assert.equal(events.filter(k=>k==='strike').length,1)
    run(62)
    styles.push(c.slash.style)
  }
  assert.deepEqual(styles,[0,1,2,0])
  run(300)
  assert.equal(t.hp,0)
  assert.equal(t.fall,1)
  assert.equal(t.attack,null)
  assert.equal(events.filter(k=>k==='fall').length,1)
  assert.equal(events.filter(k=>k==='thud').length,1)
  assert.equal(events.filter(k=>k==='slash').length,4)
  c.reset()
  assert.equal(c.titans[0].hp,1)
  assert.equal(c.slash,null)
  assert.equal(c.delay,0)
})

test('cutting a crouched Titan cancels its grab and keeps it low through the collapse',()=>{
  const {c,t,f,run,events}=rig()
  run(48)
  assert.equal(t.attack.type,'grab')
  const height=t.body.nape.y
  assert.ok(height<t.height*.55)
  atNape(f,t)
  c.pressSlash(f)
  run(1)
  assert.equal(t.hp,0)
  assert.equal(t.attack,null)
  for(let i=0;i<240;i++){
    run(1)
    assert.ok(t.body.nape.y<height+.5)
  }
  assert.equal(t.fall,1)
  assert.equal(c.defeated,false)
  assert.ok(!events.includes('grab'))
})

test('a miss plays the whoosh without a hit effect or delayed damage on approach',()=>{
  const {f,c,t,run,events}=rig()
  f.pos.z=60
  c.pressSlash(f)
  assert.deepEqual(c.slash.direction,f.look)
  run(30)
  assert.equal(c.slash.point,null)
  f.pos.copy(t.pos).z+=2
  run(80)
  assert.equal(t.hp,1)
  assert.equal(events.filter(k=>k==='slash').length,1)
  assert.ok(!events.includes('strike'))
})

test('an early tap is ignored and a late tap buffers at most one follow-up',()=>{
  const {f,c,t,run,events}=rig()
  t.cooldown=10
  atNape(f,t)
  c.pressSlash(f)
  run(10)
  c.pressSlash(f)
  assert.equal(c.queued,false)
  run(35)
  c.pressSlash(f)
  c.pressSlash(f)
  assert.equal(c.queued,true)
  run(200)
  assert.equal(t.hp,0)
  assert.equal(events.filter(k=>k==='slash').length,2)
  c.pressSlash(f)
  run(45)
  c.pressSlash(f)
  c.reset()
  run(60)
  assert.equal(c.slash,null)
})

test('the default half-turn takes four seconds and the slider scales it for every Titan',()=>{
  for(const spec of patrols.slice(0,3))for(const seconds of [undefined,.5,1.7,8]){
    const {f,t,run}=rig(spec)
    f.settings.turnTime=seconds
    f.pos.z=-60
    const half=(seconds??4)*60
    run(half)
    assert.ok(Math.abs(Math.abs(t.yaw)-Math.PI/2)<1e-6)
    assert.equal(t.pos.z,0)
    assert.equal(t.attack,null)
    run(half)
    assert.ok(Math.abs(Math.abs(t.yaw)-Math.PI)<1e-6)
    assert.ok(t.pos.z<0)
  }
})

test('turning crosses the yaw seam by the short route and never snaps during a lunge',()=>{
  const {f,t,run}=rig()
  t.yaw=Math.PI-.025
  f.pos.set(-.4,0,-3)
  for(let i=0;i<50;i++){
    const yaw=t.yaw
    run(1)
    assert.ok(Math.abs(t.yaw-yaw)<=Math.PI/360+1e-8)
  }
  assert.ok(t.yaw>Math.PI)
})

test('front of the neck, shoulders, head, legs and obstructed nape take no damage',()=>{
  for(const spec of patrols.slice(0,3)){
    for(const kind of ['front','shoulders','head','legs','wall','deck']){
      const {world,t,f,run,c}=rig(spec)
      t.cooldown=2
      atNape(f,t)
      if(kind==='front')atNape(f,t,-2.2)
      if(kind==='shoulders')f.pos.y-=2.2
      if(kind==='head')f.pos.y+=2.3
      if(kind==='legs')f.pos.y=0
      if(kind==='wall')world.add(0,t.body.nape.z-.7,7,.25,28)
      if(kind==='deck'){
        f.pos.y+=1
        const y=t.body.nape.y
        world.add(0,0,9,9,y+.6,0,0,y+.4)
      }
      run(1)
      assert.equal(c.prompt,null,kind)
      c.pressSlash(f)
      run(30)
      assert.equal(c.slash.point,null,kind)
      assert.equal(t.hp,1,kind)
    }
  }
})

test('a fast pass across the nape lands once while low and torso passes miss',()=>{
  for(const y of [0,9,17.75]){
    const {f,t,run,c,events}=rig()
    f.velocity.set(65,0,0)
    for(let i=0;i<150;i++){
      f.pos.set(-10+i*65*dt,y,-2)
      if(i===4)c.pressSlash(f)
      run(1)
    }
    assert.equal(t.hp,y>17?0:1)
    assert.equal(events.includes('bite'),false)
    assert.equal(f.velocity.x,65)
  }
})

test('a grab ends the run on contact and breaks a grapple',()=>{
  const {f,c,t,run,events}=rig()
  const h=f.hooks[0]
  h.active=h.caught=h.pinned=h.held=true
  run(1)
  assert.equal(t.attack.type,'grab')
  run(40)
  assert.equal(c.defeated,false)
  assert.ok(h.pinned)
  run(10)
  assert.equal(c.defeated,true)
  assert.ok(!h.active&&!h.pinned&&h.returning)
  assert.equal(f.velocity.length(),0)
  assert.ok(events.includes('grab'))
})

test('a high target invites a bite that can land, miss, or be stopped by losing sight',()=>{
  for(const response of ['stay','dodge','cover']){
    const {f,c,t,run,world,events}=rig()
    f.pos.y=t.height*.85
    run(1)
    assert.equal(t.attack.type,'bite')
    run(20)
    if(response==='dodge')f.pos.x=5
    if(response==='cover')world.add(0,2.2,7,.3,30)
    run(68)
    assert.equal(c.defeated,response==='stay',response)
    assert.equal(events.includes('bite'),response==='stay')
  }
})

test('either attack freezes combat until the route is restarted',()=>{
  for(const type of ['grab','bite']){
    const {f,c,t,run,events}=rig()
    if(type==='bite')f.pos.y=t.height*.85
    run(100)
    assert.equal(c.defeated,true)
    assert.equal(events.filter(key=>key===type).length,1)
    const age=t.attack.age
    c.pressSlash(f)
    run(60)
    assert.equal(c.slash,null)
    assert.equal(t.attack.age,age)
    c.reset()
    assert.equal(c.defeated,false)
    c.pressSlash(f)
    assert.ok(c.slash)
  }
})

test('a single cut picks the closest exposed Titan and free flight disables combat',()=>{
  const {f,c,run}=rig()
  const second=rig().t
  atNape(f,c.titans[0],2.2)
  second.pos.set(0,0,-1)
  c.titans.push(second)
  f.settings.titans=false
  c.pressSlash(f)
  run(40)
  assert.equal(c.slash,null)
  assert.ok(c.titans.every(t=>!t.attack&&!t.chasing&&t.hp===1))
  f.settings.titans=true
  c.pressSlash(f)
  run(1)
  assert.deepEqual(c.titans.map(t=>t.hp),[1,0])
})

for(const heights of [false,true]){
  const district=heights?'Kestrel Heights':'Kestrel District'
  test(district+' has six clear patrols, three types and a visible enemy at every launch',()=>{
    const {f,world}=rig()
    buildCity(null,world,heights)
    const combat=new Combat()
    assert.equal(combat.titans.length,6)
    assert.equal(new Set(combat.titans.map(t=>t.kind)).size,3)
    for(const {start} of routes.slice(0,heights?3:1)){
      combat.reset()
      f.reset(start)
      combat.step(f,dt)
      assert.ok(combat.titans.some(t=>t.chasing))
    }
    combat.reset()
    f.pos.set(220,60,220)
    for(let frame=0;frame<1200;frame++)combat.step(f,dt)
    for(const t of combat.titans){
      assert.ok(Math.abs(t.pos.z-t.z)>10,t.kind+' must be able to patrol its street')
      assert.equal(world.floor(t.pos),0)
    }
  })
}

test('a frontal double grapple on Grand Avenue ends in a grab and releases both hooks',()=>{
  const camera=new ChaseCamera(),pilot={root:{},shadow:{}}
  const {world,f}=rig()
  buildCity(null,world,true)
  const c=new Combat()
  f.combat=c
  f.sight=camera.camera.position
  f.settings.motion=true
  f.reset(routes[0].start)
  f.pitch=-.17
  f.basis()
  camera.update(f,pilot,1,false)
  f.keys.add('KeyQ')
  f.keys.add('KeyE')
  const t=c.titans[0]
  for(let i=0;i<87;i++){
    f.step(dt)
    c.step(f,dt)
    if(i===77)c.pressSlash(f)
    if(i%2)camera.update(f,pilot,dt*2,false)
    assert.ok(!c.prompt)
    assert.ok(f.pos.z>t.pos.z)
  }
  assert.equal(t.hp,1)
  assert.ok(c.defeated&&c.capture.t===t&&!c.capture.direct)
  assert.ok(f.hooks.every(h=>!h.active))
})

test('a clear pass behind the neck still gives an early slash cue',()=>{
  const {c,f,t,run}=rig()
  atNape(f,t,1.5)
  f.pos.x-=10
  f.velocity.x=60
  run(1)
  assert.ok(c.prompt===t)
  for(let i=0;i<22;i++){
    f.pos.x+=60*dt
    if(i===17)c.pressSlash(f)
    run(1)
  }
  assert.equal(t.hp,0)
})

test('even a long swing correction into a living Titan is immediately fatal from either side',()=>{
  for(const spec of [...patrols.slice(0,3),heightsRoster.at(-1)]){
    for(const mode of ['front','rear','disabled','fallen']){
      const {c,f,t,events}=rig(spec)
      f.combat=c
      f.settings.titans=mode!=='disabled'
      if(mode==='fallen')t.hp=0
      t.cooldown=1
      const side=mode==='rear'?-1:1
      f.previous.set(0,t.height*.55,16*side)
      f.pos.copy(f.previous).setZ(-16*side)
      f.velocity.set(12,0,-68*side)
      const lethal=mode==='front'||mode==='rear'
      assert.equal(f.collideTitans(),lethal)
      assert.equal(c.defeated,lethal)
      if(lethal){
        assert.ok(f.pos.z*side>0)
        assert.ok(c.capture.t===t&&c.capture.start.equals(f.rigPosition(v())))
        assert.equal(f.velocity.length(),0)
        assert.deepEqual(events,['grab'])
      }else assert.equal(f.pos.z,-16*side)
    }
  }
})

test('flying at an exposed nape requires a timely cut, even after all four bands are cut',()=>{
  for(const spec of [patrols[0],heightsRoster.at(-1)])for(const swing of [false,true]){
    const {f,t,c,events,run}=rig(spec)
    f.combat=c
    t.cooldown=1
    for(const mark of t.body.joints)mark.cut=true
    t.hp=1
    t.mobility=0
    atNape(f,t,4)
    f.grounded=false
    f.velocity.copy(t.body.back).multiplyScalar(-60)
    if(swing)c.pressSlash(f)
    run(14,true)
    assert.equal(c.defeated,!swing)
    assert.equal(t.hp,swing?0:1)
    assert.equal(events.includes('grab'),!swing)
    if(swing)assert.ok(f.velocity.z>50&&f.pos.z>0)
  }
})

test('all three Titans chase down a grounded pilot and end the run on first contact',()=>{
  for(const spec of patrols.slice(0,3)){
    const {f,c,t,run,events}=rig(spec)
    f.combat=c
    f.pos.z=42
    run(720,true)
    assert.equal(events.filter(k=>k==='grab').length,1)
    assert.ok(c.defeated)
    assert.equal(events.filter(k=>k==='slash').length,0)
    assert.equal(t.hp,1)
  }
})
