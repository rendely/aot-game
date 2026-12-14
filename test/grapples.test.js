import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Flight} from '../src/flight.js'
import {World} from '../src/world.js'
import {v} from '../src/math.js'

// Isolated sight lines and winch forces on fixed geometry.
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-7,actual+' vs '+expected)
function rig(assist=false){
  const world=new World()
  const flight=new Flight(world,{assist,pull:1,chain:true},{event(){}},v(0,22.29,4.65))
  flight.pos.set(0,20,0)
  flight.pitch=0
  flight.basis()
  return flight
}

test('sights stay 8 degrees either side of the view while aiming up or down',()=>{
  const f=rig()
  for(const pitch of [-1.2,0,.8,1.2]){
    f.yaw=.85
    f.pitch=pitch
    f.basis()
    for(const h of f.hooks){
      near(h.aim.length(),1)
      near(h.aim.angleTo(f.look),8*Math.PI/180)
      near(h.aim.dot(f.right),h.side*Math.sin(8*Math.PI/180))
    }
  }
})

for(const assist of [false,true]){
  test('both sights hit distinct points on a distant wall with assist '+assist,()=>{
    const f=rig(assist)
    const wall=f.world.add(0,-121,110,2,60)
    for(const h of f.hooks){
      f.acquire(h)
      assert.equal(h.target,wall)
      assert.ok(h.preview.distanceTo(f.origin)>86)
      near(h.preview.x,h.side*(120+4.65)*Math.tan(8*Math.PI/180))
      near(h.preview.y,f.sight.y)
      near(h.preview.z,-120)
    }
  })

  test('anchors beyond 140 m are rejected with assist '+assist,()=>{
    const f=rig(assist)
    f.world.add(0,-142,120,2,60)
    for(const h of f.hooks){
      f.acquire(h)
      assert.equal(h.target,null)
    }
  })
}

test('custom reach limits both direct shots and assisted catches in both models',()=>{
  for(const flow of [false,true]){
    for(const assist of [false,true]){
      const f=rig(assist)
      f.settings.flow=flow
      // The offset wall is outside the right sight and requires the assist fan.
      const wall=assist?f.world.add(55,-181,12,2,90):f.world.add(0,-181,90,2,90)
      const right=f.hooks[1]
      f.settings.grappleRange=300
      f.acquire(right)
      assert.equal(right.target,wall)
      assert.ok(right.preview.distanceTo(f.origin)>140)
      f.keys.add('KeyE')
      f.fire(right)
      right.age=right.travel
      const start=right.length
      assert.equal(f.cables(1/120,false),1)
      assert.ok(right.length>140&&right.length<start)
      f.settings.grappleRange=100
      assert.equal(f.cables(1/120,false),0)
      assert.equal(right.active,false)
      f.acquire(right)
      assert.equal(right.target,null)
    }
  }
})

test('short range limits new shots but keeps the 6 m allowance on attached cables',()=>{
  const f=rig()
  f.settings.grappleRange=20
  f.world.add(0,-24,20,2,40)
  const right=f.hooks[1]
  f.acquire(right)
  assert.equal(right.target,null)
  f.settings.grappleRange=25
  f.keys.add('KeyE')
  f.cables(1/120,false)
  assert.ok(right.active)
  f.settings.grappleRange=20
  f.cables(1/120,false)
  assert.ok(right.active)
  f.pos.z+=4
  f.basis()
  f.cables(1/120,false)
  assert.equal(right.active,false)
})

test('assist can find an offset surface without crossing the centerline',()=>{
  const f=rig(true)
  const wall=f.world.add(14,-34,4,8,36)
  const [left,right]=f.hooks
  f.acquire(left)
  f.acquire(right)
  assert.equal(left.target,null)
  assert.equal(right.target,wall)
  f.settings.assist=false
  f.acquire(right)
  assert.equal(right.target,null)
})

test('a clear camera view cannot fire through a roof in front of the rig',()=>{
  const f=rig()
  f.world.add(0,-61,100,2,60)
  f.world.add(0,-3,8,1,21.4)
  for(const h of f.hooks){
    f.acquire(h)
    assert.equal(h.target,null)
  }
})

test('each held hook winds at full speed without Space after the line lands',()=>{
  for(const [index,key] of [[0,'Mouse0'],[1,'KeyE']]){
    const f=rig()
    f.world.add(0,-61,100,2,60)
    const h=f.hooks[index]
    f.keys.add(key)
    f.acquire(h)
    f.fire(h)
    const initial=h.length,dt=1/120
    assert.equal(f.cables(dt,false),0)
    near(h.length,initial)
    h.age=h.travel
    assert.equal(f.cables(dt,false),1)
    near(h.length,initial-31*dt)
    assert.ok(f.pull.length()>60)
    const wound=h.length
    f.cables(dt,true)
    near(h.length,wound)
    f.keys.delete(key)
    assert.equal(f.cables(dt,false),0)
    assert.equal(h.active,false)
  }
})

// A fixed perpendicular catch, with no input loop or position updates.
function sideCatch(pull,side=1){
  const f=rig()
  f.grounded=false
  f.settings.pull=pull
  f.velocity.set(0,0,-48)
  const h=f.hooks[side>0?1:0]
  f.keys.add(side>0?'KeyE':'KeyQ')
  h.preview.copy(f.origin).x+=side*30
  f.fire(h)
  h.age=h.travel
  return {f,h}
}

test('a perpendicular catch redirects high speed to either side, even at zero pull',()=>{
  for(const side of [-1,1]){
    const {f,h}=sideCatch(0,side)
    f.cables(1/120,false)
    assert.ok(f.velocity.x*side>.6)
    near(f.velocity.length(),48)
    near(f.pull.length(),0)
    near(h.length,30)
    f.keys.add('KeyW')
    const tangent=f.velocity.clone()
    f.groundMotion(1/120)
    near(f.velocity.distanceTo(tangent),0)
  }
})

test('both anchors balance and a released anchor contributes no turn',()=>{
  const {f}=sideCatch(0)
  const left=f.hooks[0]
  f.keys.add('KeyQ')
  left.preview.copy(f.origin).x-=30
  f.fire(left)
  left.age=left.travel
  assert.equal(f.cables(1/120,false),2)
  near(f.velocity.x,0)
  f.keys.clear()
  assert.equal(f.cables(1/120,false),0)
  near(f.velocity.x,0)
})

test('very low pull scales both winding and the force of a stretched cable',()=>{
  for(const pull of [0,.01,.10,.4,1]){
    const {f,h}=sideCatch(pull)
    h.length=25
    f.cables(1/120,false)
    near(h.length,25-31*pull/120)
    near(f.pull.x,(64+210)*pull)
  }
})

test('a fresh side hook stays attached while the pilot moves slightly away',()=>{
  const {f,h}=sideCatch(.1)
  h.age=.26
  f.velocity.x=-6
  assert.equal(f.cables(1/120,false),1)
  assert.ok(h.active)
})
