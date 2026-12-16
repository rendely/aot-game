import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Flight} from '../src/flight.js'
import {World,roofAt} from '../src/world.js'
import {JUMP_BUFFER} from '../src/jump.js'
import {v} from '../src/math.js'

const dt=1/120
function rig(){
  const f=new Flight(new World(),{pull:1,chain:true,assist:false,gravity:1,boost:1},{event(){}})
  f.grounded=false
  f.coyote=0
  f.pos.set(0,10,0)
  f.basis()
  return f
}

function hook(f,wall,i,x,y,z){
  const h=f.hooks[i]
  h.preview.set(x,y,z)
  h.target=wall
  f.keys.add(i?'Mouse2':'Mouse0')
  f.fire(h)
  h.age=h.travel
  return h
}

test('a wall catch survives auto-chain and camera turns until release',()=>{
  const f=rig(),wall=f.world.add(0,-15,20,10,30)
  const h=hook(f,wall,0,0,11.05,-10)
  f.pos.z=-9.5
  f.basis()
  f.velocity.set(4,-6,-35)
  f.cables(dt,false)
  assert.equal(f.wallHook,h)
  const contact=f.pos.clone()
  f.holdWall(dt)
  assert.equal(f.velocity.length(),0)
  assert.ok(f.pos.distanceTo(contact)<1e-6)
  f.yaw=Math.PI
  f.basis()
  f.cables(dt,false)
  assert.ok(h.active&&h.pinned)
  f.keys.clear()
  f.cables(dt,false)
  assert.ok(!h.active&&!f.wallHook)
})

test('a shared wall holds between the anchors until both hooks release',()=>{
  const f=rig(),wall=f.world.add(0,-15,20,10,30)
  hook(f,wall,0,-5,11.05,-10)
  hook(f,wall,1,5,11.05,-10)
  f.pos.z=-9
  f.basis()
  f.cables(dt,false)
  assert.ok(f.hooks.every(h=>h.pinned))
  assert.equal(f.holdPos.x,0)
  f.keys.delete('Mouse0')
  f.cables(dt,false)
  assert.equal(f.wallHook,f.hooks[1])
  f.keys.clear()
  f.cables(dt,false)
  assert.ok(!f.wallHook)
})

test('a close roof anchor stays attached without pinning in midair',()=>{
  const f=rig(),roof=f.world.add(0,0,20,20,10)
  f.pos.y=10.4
  f.basis()
  const h=hook(f,roof,0,0,10,-1)
  f.cables(dt,false)
  assert.ok(h.active&&!h.pinned)
  f.velocity.y=-12
  for(let i=0;i<8;i++)f.step(dt)
  assert.equal(f.roofHook,h)
  f.reset()
  assert.ok(!f.roofHook&&!f.wallHook&&!f.slideBrake)
})

function roofApproach(flow,rise){
  const f=rig()
  f.settings.flow=flow
  f.world.add(0,-15,40,40,10,rise,1)
  f.pos.set(0,20,0)
  f.velocity.set(0,-14,-32)
  f.pitch=-.85
  f.keys.add('KeyQ')
  return f
}

for(const flow of [true,false]){
  const model=flow?'Flow':'Classic'
  test(model+' holds at the first flat or sloped roof contact until the last reel releases',()=>{
    for(const rise of [0,8]){
      const f=roofApproach(flow,rise)
      f.keys.add('Mouse2')
      for(let i=0;i<120&&!f.grounded;i++)f.step(dt)
      assert.ok(f.grounded&&f.hooks.every(h=>h.pinned)&&!f.wallHook)
      assert.equal(f.velocity.length()+f.slideBrake,0)
      const p=f.pos.clone()
      assert.equal(p.y,roofAt(f.roofHook.object,p.x,p.z))
      f.keys.delete('KeyQ')
      f.keys.add('KeyD')
      f.keys.add('ShiftLeft')
      f.yaw=Math.PI
      for(let i=0;i<120;i++)f.step(dt)
      assert.equal(f.roofHook,f.hooks[1])
      assert.deepEqual(f.pos,p)
      f.keys.delete('ShiftLeft')
      f.keys.delete('Mouse2')
      f.step(dt)
      assert.ok(!f.roofHook&&f.grounded&&f.velocity.x<0)
    }
  })
  test(model+' jumps through a grappled landing even after the Space buffer expires',()=>{
    for(const rise of [0,8]){
      const f=roofApproach(flow,rise)
      f.keys.add('Space')
      f.jump=JUMP_BUFFER
      for(let i=0;i<120&&!f.leap.pulse;i++)f.step(dt)
      assert.ok(f.leap.pulse&&!f.grounded&&!f.roofHook&&!f.slideBrake)
      assert.ok(f.velocity.y>31&&f.velocity.z<0)
      assert.equal(f.velocity.x,f.leap.approach.x)
      assert.equal(f.velocity.z,f.leap.approach.z)
      for(let i=0;i<10;i++)f.step(dt)
      assert.ok(f.hooks[0].blocked&&!f.hooks[0].active)
    }
  })
}

test('tapping jump just before or after a roof catch keeps the approach speed',()=>{
  for(const early of [true,false]){
    const f=rig(),roof=f.world.add(0,0,20,20,10)
    f.pos.y=10.05
    f.velocity.set(24,-12,0)
    const h=hook(f,roof,0,2,10,0)
    if(!early){
      f.step(dt)
      assert.equal(f.roofHook,h)
    }
    f.jump=JUMP_BUFFER
    f.step(dt)
    assert.ok(!h.active&&!f.grounded&&f.velocity.x>23&&f.velocity.y>31)
  }
})

test('a rising pilot can hit a steep uphill roof before reaching the anchor',()=>{
  const f=rig(),roof=f.world.add(0,0,20,20,10,15,0)
  f.pos.set(-6,16.1,0)
  f.velocity.set(55,3,0)
  f.basis()
  const h=hook(f,roof,0,-1,23.5,0)
  f.step(dt)
  assert.ok(f.grounded&&f.roofHook===h&&f.velocity.length()===0)
  assert.equal(f.pos.y,roofAt(roof,f.pos.x,f.pos.z))
})

test('passing the hook or crossing a ridge keeps the original line through landing',()=>{
  for(const [rise,y,vz] of [[0,20,-45],[8,28,0]]){
    const f=rig()
    f.settings.flow=f.settings.assist=true
    f.world.add(0,-15,50,50,10,rise,1)
    f.pos.y=y
    f.velocity.set(0,-8,vz)
    // Put the sight on the far slope. A shallower ray now hits the street.
    f.pitch=rise?-.5:-.35
    f.keys.add('KeyQ')
    f.step(dt)
    const h=f.hooks[0],anchor=h.point.clone()
    for(let i=0;i<120&&!f.grounded;i++){
      f.step(dt)
      assert.ok(h.active&&h.point.equals(anchor))
    }
    assert.equal(f.roofHook,h)
  }
})

test('releasing before impact or landing on another roof leaves the normal slide intact',()=>{
  for(const release of [false,true]){
    const f=rig(),roof=f.world.add(0,0,30,30,10)
    const target=release?roof:f.world.add(0,-25,20,10,10)
    f.pos.y=10.05
    f.velocity.set(0,-12,-30)
    hook(f,target,0,0,10,target.z)
    f.cables(dt,false)
    if(release)f.keys.clear()
    f.step(dt)
    assert.ok(!f.roofHook&&f.grounded&&f.slideBrake>0)
  }
})

test('high-speed street and roof landings brake along the incoming direction despite held input',()=>{
  for(const height of [0,12]){
    const f=rig()
    if(height)f.world.add(0,0,30,30,height)
    f.previous.set(0,height+.1,0)
    f.pos.set(0,height-.02,0)
    f.velocity.set(24,-16,32)
    f.keys.add('KeyW')
    f.resolve(dt,false)
    assert.ok(f.grounded&&f.slideBrake>0)
    const duration=40/f.slideBrake
    assert.ok(duration<=.28)
    f.groundMotion(duration*.5)
    assert.ok(f.velocity.distanceTo(v(12,0,16))<1e-6)
    f.groundMotion(duration*.5+.001)
    assert.equal(f.velocity.length(),0)
    assert.equal(f.slideBrake,0)
    f.groundMotion(dt)
    assert.ok(f.velocity.z<0)
  }
})

test('ground controls cannot accelerate, brake or rotate airborne velocity',()=>{
  for(const key of ['KeyW','KeyS','KeyA','KeyD']){
    const f=rig()
    f.velocity.set(8,-4,-31)
    const before=f.velocity.clone()
    f.keys.add(key)
    f.groundMotion(dt)
    assert.deepEqual(f.velocity,before)
  }
})
