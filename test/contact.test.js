import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Flight} from '../src/flight.js'
import {World} from '../src/world.js'
import {v} from '../src/math.js'

const dt=1/120
function rig(){
  const f=new Flight(new World(),{pull:1,chain:true,assist:false},{event(){}})
  f.grounded=false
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

test('roof hits do not pin and reset clears a wall hold',()=>{
  const f=rig(),roof=f.world.add(0,0,20,20,10)
  hook(f,roof,0,0,10,-1)
  f.cables(dt,false)
  assert.ok(!f.wallHook)
  f.hooks[1].pinned=true
  f.slideBrake=150
  f.reset()
  assert.ok(!f.wallHook&&!f.slideBrake)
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
