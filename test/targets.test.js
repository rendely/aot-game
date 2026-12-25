import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Combat,patrols} from '../src/combat.js'
import {Flight} from '../src/flight.js'
import {World} from '../src/world.js'
import {JUMP_BUFFER} from '../src/jump.js'
import {v} from '../src/math.js'

const dt=1/120
function rig(flow=true){
  const world=new World(),events=[]
  const c=new Combat([{...patrols[0],z:-30,x:5.3,end:-80}])
  const settings={flow,pull:1.65,gravity:1.6,boost:2.55,grappleSpeed:80,titans:true}
  const f=new Flight(world,settings,{event:k=>events.push(k)},undefined,c)
  f.reset(v(0,13,0))
  f.pitch=f.coyote=0
  f.grounded=false
  f.basis()
  return {world,c,t:c.titans[0],f,h:f.hooks[1],events}
}

for(const flow of [false,true]){
  const name=flow?'Flow':'Classic'
  test(name+' reels into the selected moving part at hook speed and follows the turn',()=>{
    const {c,t,f,h}=rig(flow)
    f.keys.add('KeyE')
    let ticks=0
    while(!h.caught&&ticks++<90){
      const start=h.active?h.tip.clone():f.origin.clone()
      f.step(dt)
      if(!h.caught){
        assert.ok(Math.abs(start.distanceTo(h.tip)-f.grappleSpeed*dt)<1e-7)
        assert.equal(f.pull.length(),0)
      }
      c.step(f,dt)
    }
    assert.ok(h.object===t)
    assert.ok(h.node&&h.caught&&f.pull.length()>0)
    assert.ok(ticks*dt<h.launch.distanceTo(h.preview)/f.grappleSpeed)
    const first=h.point.clone(),local=h.local.clone()
    for(let i=0;i<20;i++){
      f.step(dt)
      c.step(f,dt)
      assert.ok(h.node.worldToLocal(h.tip.clone()).distanceTo(local)<1e-6)
      assert.ok(h.tip.equals(h.point))
    }
    assert.ok(first.distanceTo(h.tip)>1)
    f.keys.clear()
    f.step(dt)
    assert.ok(h.returning&&!h.node)
  })

  test(name+' held Space jumps at a wall, street or underside long after the tap expires',()=>{
    for(const kind of ['street','wall','bridge']){
      const {f,h,events,world}=rig(flow)
      f.settings.grappleAngle=10
      f.settings.grappleSpeed=350
      f.settings.titans=false
      f.pitch=-.66
      if(kind==='wall'){
        world.add(0,-37,50,6,55)
        f.pitch=.08
      }else if(kind==='bridge'){
        world.add(0,-18,50,40,34,0,0,30)
        f.pitch=1.1
        f.velocity.y=24
      }
      f.jump=JUMP_BUFFER
      f.keys.add('KeyE')
      f.keys.add('Space')
      let i=0
      while(!events.includes('jump')&&i++<180)f.step(dt)
      assert.ok(i*dt>JUMP_BUFFER&&i<180,kind)
      assert.ok(!h.active&&h.blocked&&!f.grounded)
      if(kind==='wall')assert.ok(f.velocity.z>0&&f.velocity.y>30)
      else if(kind==='bridge')assert.ok(f.velocity.y<0&&f.pos.y===28.2)
      else assert.ok(h.point.y===0&&f.pos.y===0&&f.velocity.y>30)
      for(let j=0;j<15;j++)f.step(dt)
      assert.equal(events.filter(k=>k==='jump').length,1)
    }
  })
}

test('the closest visible surface wins and floor hits obey range, aim and cover',()=>{
  for(const assist of [false,true]){
    const {world,t,f,h}=rig()
    f.settings.assist=assist
    const far=world.add(0,-60,80,2,45)
    f.acquire(h)
    assert.ok(h.target===t)
    f.settings.titans=false
    f.acquire(h)
    assert.equal(h.target,far)
    f.settings.titans=true
    const wall=world.add(0,-16,35,3,36)
    f.acquire(h)
    assert.equal(h.target,wall)
    f.pitch=-1.1
    f.basis()
    f.acquire(h)
    assert.equal(h.preview.y,0)
    assert.ok(h.target&&h.preview.z>-14)
    const roof=world.add(0,-7,30,20,5)
    f.acquire(h)
    assert.equal(h.target,roof)
    f.settings.grappleRange=4
    f.acquire(h)
    assert.equal(h.target,null)
  }
})

test('restarting, turning Titans off or a single nape cut frees a Titan line',()=>{
  for(const kind of ['reset','off','kill']){
    const {f,c,t,h}=rig()
    f.keys.add('KeyE')
    for(let i=0;i<60;i++)f.cables(dt,false)
    assert.ok(h.caught&&h.object===t)
    if(kind==='reset')c.reset()
    if(kind==='off')f.settings.titans=false
    if(kind==='kill'){
      f.pos.copy(t.body.nape).addScaledVector(t.body.back,1.5)
      f.pos.y-=1.05
      f.velocity.set(0,0,0)
      c.pressSlash(f)
      c.step(f,dt)
      assert.equal(t.hp,0)
      f.acquire(h)
      assert.equal(h.target,null)
    }
    f.cables(dt,false)
    assert.ok(!h.active&&h.returning&&!h.node)
  }
})

test('Space jumps on a street landing while tethered elsewhere and never bounces unhooked',()=>{
  for(const hooked of [true,false]){
    const {world,f,events,h}=rig()
    f.settings.titans=false
    f.settings.pull=0
    f.settings.grappleSpeed=350
    world.add(0,-42,70,4,40)
    f.velocity.set(0,-22,-12)
    f.keys.add('Space')
    if(hooked)f.keys.add('KeyE')
    for(let i=0;i<65&&!events.includes('jump');i++)f.step(dt)
    assert.equal(events.includes('jump'),hooked)
    assert.equal(f.grounded,!hooked)
    assert.equal(h.caught,hooked)
  }
})

test('a street jump releases a slow shot that has not yet hit the floor',()=>{
  const {f,h,events}=rig()
  f.settings.titans=false
  f.pos.y=1.2
  f.pitch=-.045
  f.velocity.set(0,-18,-24)
  f.keys.add('KeyE')
  f.keys.add('Space')
  for(let i=0;i<20&&!events.includes('jump');i++)f.step(dt)
  assert.equal(h.point.y,0)
  assert.ok(h.age<h.travel&&h.returning&&h.blocked)
  assert.ok(f.velocity.y>30)
})

test('holding Space cannot kick away from a living Titan on contact',()=>{
  const {f,c,t,h,events}=rig()
  f.keys.add('KeyE')
  f.keys.add('Space')
  for(let i=0;i<140&&!c.defeated;i++){
    f.step(dt)
    c.step(f,dt)
  }
  assert.ok(c.defeated&&c.capture.t===t&&!c.capture.direct)
  assert.ok(!events.includes('jump'))
  assert.ok(!h.active&&h.returning&&!f.velocity.length())
})
