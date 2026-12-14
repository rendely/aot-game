import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Flight} from '../src/flight.js'
import {World} from '../src/world.js'
import {v} from '../src/math.js'

test('gas thrust stays 60 degrees above horizontal across camera headings and pitches',()=>{
  const f=new Flight()
  for(const yaw of [0,Math.PI/2,-2.45,Math.PI]){
    for(const pitch of [-1.24,0,1.23]){
      f.yaw=yaw
      f.pitch=pitch
      f.basis()
      const d=f.boostDirection
      assert.ok(Math.abs(d.length()-1)<1e-10)
      assert.ok(Math.abs(d.dot(f.right))<1e-10)
      assert.ok(Math.abs(d.dot(f.forward)-.5)<1e-10)
      assert.ok(Math.abs(Math.atan2(d.y,d.dot(f.forward))-Math.PI/3)<1e-10)
    }
  }
})

const dt=1/120
function pilot(flow){
  const f=new Flight(new World(),{flow,pull:4,gravity:1,boost:1,chain:true,assist:false},{event(){}})
  f.pos.set(0,35,0)
  f.grounded=false
  f.basis()
  return f
}
function attach(f,i,x,y,z){
  const h=f.hooks[i]
  f.keys.add(i?'KeyE':'KeyQ')
  h.preview.copy(f.origin).add(v(x,y,z))
  f.fire(h)
  h.age=h.travel
  return h
}

for(const flow of [true,false]){
  const model=flow?'Flow':'Classic'
  test(model+' lets the jet fire, then coasts under gravity with no motor or lift on a slack line',()=>{
    const f=pilot(flow)
    const h=attach(f,1,10,10,-65)
    f.velocity.set(0,-12,-30)
    f.step(dt)
    assert.ok(f.pull.length()>0)
    f.basis()
    const span=f.origin.distanceTo(h.point)
    f.keys.add('ShiftLeft')
    const speed=f.velocity.length()
    f.step(dt)
    assert.ok(f.boosting&&f.velocity.length()>speed)
    assert.equal(f.pull.length(),0)
    f.keys.delete('ShiftLeft')
    const free=pilot(flow)
    free.pos.copy(f.pos)
    free.velocity.copy(f.velocity)
    for(let i=0;i<36;i++){
      f.step(dt)
      free.step(dt)
      assert.equal(h.length,span)
      assert.ok(h.active&&f.pull.lengthSq()===0)
      assert.deepEqual(f.velocity,free.velocity)
    }
  })

  test(model+' swings past a high anchor with auto-chain on, retaining tangent speed and limiting extension',()=>{
    const f=pilot(flow)
    const h=attach(f,0,0,25,0)
    f.velocity.set(0,-12,-30)
    f.keys.add('ShiftRight')
    f.step(dt)
    f.keys.delete('ShiftRight')
    assert.ok(f.velocity.z< -30)
    const point=h.point.clone()
    for(let i=0;i<90;i++){
      const energy=.5*f.velocity.lengthSq()+24*f.pos.y
      f.step(dt)
      f.basis()
      assert.ok(h.active&&h.point.equals(point))
      assert.ok(f.origin.distanceTo(point)<=25+1e-7)
      assert.ok(.5*f.velocity.lengthSq()+24*f.pos.y<=energy+.03)
    }
    assert.ok(f.velocity.y>8&&f.pos.z< -15)
  })

  test(model+' latches both hooks in flight and restores drive only to the hook fired again',()=>{
    const f=pilot(flow)
    f.world.add(0,-71,70,2,90)
    f.keys.add('Mouse0')
    f.keys.add('Mouse2')
    f.step(dt)
    assert.ok(f.hooks.every(h=>h.active&&!h.caught))
    f.keys.add('ShiftRight')
    f.step(dt)
    f.keys.delete('ShiftRight')
    for(let i=0;i<35;i++)f.step(dt)
    assert.ok(f.hooks.every(h=>h.caught&&h.swing))
    assert.equal(f.pull.length(),0)
    const [left,right]=f.hooks
    const span=left.length
    f.keys.delete('Mouse2')
    f.step(dt)
    assert.ok(!right.active&&left.swing)
    f.keys.add('Mouse2')
    for(let i=0;i<65;i++)f.step(dt)
    assert.ok(right.caught&&!right.swing&&f.pull.x>0)
    assert.ok(left.active&&left.swing&&left.length===span)
    f.reset()
    assert.ok(f.hooks.every(h=>!h.swing))
  })

  test(model+' keeps two taut lines passive and releases into free flight',()=>{
    const f=pilot(flow)
    f.velocity.set(0,-6,-32)
    attach(f,0,-20,20,0)
    attach(f,1,20,20,0)
    f.keys.add('ShiftLeft')
    for(let i=0;i<55;i++){
      f.step(dt)
      f.keys.delete('ShiftLeft')
      f.basis()
      assert.ok(f.hooks.every(h=>h.active&&f.origin.distanceTo(h.point)<=h.length+.001))
      assert.equal(f.pull.lengthSq(),0)
      assert.ok(Math.abs(f.pos.x)<.01)
    }
    assert.ok(f.velocity.y>5)
    const before=f.velocity.clone()
    f.keys.clear()
    f.step(dt)
    assert.ok(f.hooks.every(h=>!h.active&&!h.swing))
    assert.ok(f.velocity.distanceTo(before)<.4)
  })
}

test('another boost keeps the original swing radius and an automatic reconnect stays passive',()=>{
  const f=pilot(true)
  f.world.add(0,-81,80,2,100)
  f.velocity.set(0,0,-30)
  f.keys.add('KeyQ')
  f.keys.add('ShiftLeft')
  f.step(dt)
  f.keys.delete('ShiftLeft')
  const h=f.hooks[0]
  for(let i=0;i<60;i++)f.step(dt)
  const span=h.length
  assert.ok(h.swing&&h.caught&&f.origin.distanceTo(h.point)<span-2)
  f.keys.add('ShiftLeft')
  f.step(dt)
  assert.equal(h.length,span)
  f.keys.delete('ShiftLeft')
  f.detach(h,true)
  for(let i=0;i<60;i++)f.step(dt)
  assert.ok(h.active&&h.caught&&h.swing)
  assert.equal(f.pull.lengthSq(),0)
})
