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

test('sights default to 10 degrees either side of the view while aiming up or down',()=>{
  const f=rig()
  for(const pitch of [-1.2,0,.8,1.2]){
    f.yaw=.85
    f.pitch=pitch
    f.basis()
    for(const h of f.hooks){
      near(h.aim.length(),1)
      near(h.aim.angleTo(f.look),10*Math.PI/180)
      near(h.aim.dot(f.right),h.side*Math.sin(10*Math.PI/180))
    }
  }
})

test('the V angle is the full separation and stays centered at every pitch',()=>{
  const f=rig()
  f.yaw=-1.1
  for(const degrees of [4,31,80]){
    f.settings.grappleAngle=degrees
    for(const pitch of [-1.24,0,1.23]){
      f.pitch=pitch
      f.basis()
      const [left,right]=f.hooks
      near(left.aim.angleTo(right.aim),degrees*Math.PI/180)
      for(const h of f.hooks){
        near(h.aim.length(),1)
        near(h.aim.dot(f.right),h.side*Math.sin(degrees*Math.PI/360))
      }
    }
  }
})

test('widening the V moves the next shot while a held anchor stays put',()=>{
  for(const flow of [false,true]){
    const f=rig()
    f.settings.flow=flow
    f.world.add(0,-61,150,2,60)
    const [left,right]=f.hooks
    f.keys.add('KeyQ')
    f.cables(1/120,false)
    const anchor=left.point.clone()
    f.settings.grappleAngle=80
    f.basis()
    f.keys.add('KeyE')
    f.cables(1/120,false)
    assert.ok(left.active&&right.active)
    near(left.point.distanceTo(anchor),0)
    near(right.point.x,64.65*Math.tan(40*Math.PI/180))
  }
})

test('assist follows a widened sight and never crosses center at the narrowest setting',()=>{
  const f=rig(true)
  const right=f.hooks[1]
  const wall=f.world.add(50.35,-60,1,1,60)
  f.acquire(right)
  assert.equal(right.target,null)
  f.settings.grappleAngle=80
  f.basis()
  f.acquire(right)
  assert.equal(right.target,wall)
  f.settings.grappleAngle=4
  f.basis()
  f.world.add(-.9,-60,.5,1,60)
  f.acquire(right)
  assert.equal(right.target,null)
})

for(const assist of [false,true]){
  test('both sights hit distinct points on a distant wall with assist '+assist,()=>{
    const f=rig(assist)
    f.settings.grappleRange=140
    const wall=f.world.add(0,-121,110,2,60)
    for(const h of f.hooks){
      f.acquire(h)
      assert.equal(h.target,wall)
      assert.ok(h.preview.distanceTo(f.origin)>86)
      near(h.preview.x,h.side*(120+4.65)*Math.tan(10*Math.PI/180))
      near(h.preview.y,f.sight.y)
      near(h.preview.z,-120)
    }
  })

test('anchors beyond 100 m are rejected with assist '+assist,()=>{
    const f=rig(assist)
    f.world.add(0,-102,120,2,60)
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
      f.settings.grappleAngle=16
      f.basis()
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

const dt=1/120

function wallShot(f,i,wall,x,y,z,swing=false){
  const h=f.hooks[i]
  f.keys.add(i?'KeyE':'KeyQ')
  h.target=wall
  h.preview.set(x,y,z)
  f.fire(h,swing)
  return h
}

test('each hook uses its own launch angle in 3D, independent of camera and sight changes',()=>{
  const f=rig()
  f.settings.chain=false
  f.grounded=false
  const wall=f.world.add(0,-11,50,2,70)
  const low=wallShot(f,0,wall,-5,f.origin.y+5,-10)
  const high=wallShot(f,1,wall,5,f.origin.y+30,-10)
  low.age=low.travel
  high.age=high.travel
  // Move during projectile travel. The lower line is exactly perpendicular
  // to its original direction at 30 m of rise, the higher one is still acute.
  f.pos.y+=30
  f.yaw=Math.PI
  f.pitch=1.2
  f.settings.grappleAngle=80
  f.basis()
  assert.equal(f.cables(dt,false),2)
  f.pos.y+=.01
  f.basis()
  assert.equal(f.cables(dt,false),1)
  assert.ok(low.returning&&low.blocked&&!low.caught)
  assert.ok(high.caught&&high.active)
})

test('a wrapped hook measures the angle to the anchor even when the bend turns farther',()=>{
  const f=rig()
  f.settings.releaseAngle=60
  f.pos.set(8,20,9)
  f.basis()
  const wall=f.world.add(0,0,10,10,40)
  const h=wallShot(f,0,wall,0,f.origin.y,5)
  h.age=h.travel
  f.cables(dt,false)
  f.pos.z=1
  f.basis()
  f.cables(dt,false)
  // The anchor has turned 53°, while the first rope segment has turned 80°.
  assert.ok(h.caught&&h.rope.edge)
  f.settings.releaseAngle=50
  f.cables(dt,false)
  assert.ok(!h.active&&h.returning)
})

test('auto-chain ignores a camera turn and measures the next shot from its own launch',()=>{
  const f=rig()
  f.grounded=false
  f.sight=f.origin
  const side=f.world.add(9,-10,2,60,60)
  const behind=f.world.add(0,11,40,2,50)
  const h=wallShot(f,1,side,8,f.origin.y,-16)
  h.age=1
  f.yaw=Math.PI
  f.velocity.z=30
  f.basis()
  f.cables(dt,false)
  assert.ok(h.caught&&h.object===side)
  f.pos.z=-21
  f.basis()
  f.cables(dt,false)
  assert.ok(h.returning&&!h.blocked)
  for(let i=0;i<30&&!h.caught;i++)f.cables(dt,false)
  assert.ok(h.caught&&h.object===behind)
})

test('angle release happens before a newly taut swing can brake the pilot',()=>{
  const f=rig()
  f.grounded=false
  const wall=f.world.add(0,-11,10,2,50)
  const h=wallShot(f,1,wall,0,f.origin.y,-10,true)
  h.age=h.travel
  f.cables(dt,false)
  f.pos.set(10,20,-10.2)
  f.velocity.set(5,0,-40)
  f.constrainSwing()
  assert.ok(h.returning&&!h.active)
  assert.deepEqual(f.velocity,v(5,0,-40))
  assert.deepEqual(f.pos,v(10,20,-10.2))
})

for(const flow of [false,true]){
  const model=flow?'Flow':'Classic'
  test(model+' coasts past a wall at 90° and can hold the same shot at 180°',()=>{
    for(const releaseAngle of [undefined,180]){
      const f=rig()
      Object.assign(f.settings,{flow,releaseAngle,chain:false,gravity:1.6,boost:1.85,pull:1.65})
      f.grounded=false
      f.velocity.z=-58
      const wall=f.world.add(15,-35,10,110,65)
      const h=wallShot(f,1,wall,10,f.origin.y,-18)
      for(let i=0;i<120&&h.active&&!h.pinned;i++)f.step(dt)
      if(releaseAngle===180){
        assert.ok(h.pinned&&f.wallHook===h)
        assert.equal(f.velocity.length(),0)
      }else{
        assert.ok(h.returning&&h.blocked&&!f.wallHook)
        assert.ok(f.pos.z<h.point.z&&f.velocity.z< -25)
        assert.equal(f.pull.length(),0)
        for(let i=0;i<30;i++)f.step(dt)
        assert.ok(!h.returning&&!h.active&&h.blocked)
      }
    }
  })

  test(model+' uses the selected speed in both directions, independent of pull and distance',()=>{
    for(const [distance,grappleSpeed] of [[10,100],[120,80],[70,350],[250,1000]]){
      for(const pull of [0,4]){
        const f=rig()
        Object.assign(f.settings,{flow,pull,grappleSpeed,grappleRange:300})
        const h=f.hooks[1]
        f.keys.add('KeyE')
        h.preview.copy(f.origin).z-=distance
        f.fire(h)
        const ticks=Math.round(distance/grappleSpeed/dt)
        near(h.travel,ticks*dt)
        // Keep the rig stationary and measure the projectile at every step.
        for(let i=1;i<=ticks;i++){
          f.cables(dt,false)
          near(h.tip.distanceTo(f.origin),i*grappleSpeed*dt)
          assert.equal(h.caught,i===ticks)
          if(i<ticks){
            assert.equal(f.pull.length(),0)
            assert.ok(f.grounded&&f.velocity.lengthSq()===0)
          }
        }
        assert.equal(f.pull.length()>0,pull>0)
        assert.equal(f.grounded,pull===0)
        f.keys.clear()
        for(let i=1;i<=ticks;i++){
          f.cables(dt,false)
          near(h.tip.distanceTo(f.origin),distance-i*grappleSpeed*dt)
          assert.ok(!h.active&&!h.caught)
          assert.equal(h.returning,i<ticks)
          assert.equal(f.pull.length(),0)
        }
      }
    }
  })

  test(model+' reverses a partial shot and queues a held re-press while the other reel fires',()=>{
    const f=rig()
    Object.assign(f.settings,{flow,grappleSpeed:120})
    f.world.add(0,-81,100,2,70)
    const [left,right]=f.hooks
    f.keys.add('Mouse0')
    for(let i=0;i<17;i++)f.cables(dt,false)
    near(left.tip.distanceTo(f.origin),17)
    f.keys.clear()
    f.cables(dt,false)
    near(left.tip.distanceTo(f.origin),16)
    f.keys.add('Mouse0')
    f.keys.add('Mouse2')
    for(let i=1;i<=16;i++){
      f.cables(dt,false)
      assert.ok(!left.active&&right.active)
      near(left.tip.distanceTo(f.origin),16-i)
      near(right.tip.distanceTo(f.origin),i)
      assert.ok(f.grounded&&f.pull.lengthSq()===0)
    }
    f.cables(dt,false)
    assert.ok(left.active&&!left.caught)
    near(left.tip.distanceTo(f.origin),1)
    f.keys.clear()
    f.cables(dt,false)
    assert.ok(right.returning)
    f.reset()
    assert.ok(f.hooks.every(h=>!h.active&&!h.caught&&!h.returning))
  })
}

test('a returning tip follows the moving pilot at the chosen world speed',()=>{
  const f=rig()
  f.settings.grappleSpeed=120
  const h=f.hooks[0]
  f.keys.add('KeyQ')
  h.preview.copy(f.origin).z-=40
  f.fire(h)
  for(let i=0;i<40;i++)f.cables(dt,false)
  f.keys.clear()
  for(let i=0;i<60;i++){
    f.pos.x+=.25
    f.basis()
    const old=h.tip.clone(),distance=old.distanceTo(f.origin)
    f.cables(dt,false)
    near(h.tip.distanceTo(old),Math.min(distance,1))
    near(h.tip.distanceTo(f.origin),Math.max(0,distance-1))
    if(!h.returning)break
  }
  assert.ok(!h.returning)
})
