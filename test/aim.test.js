import {test} from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera} from 'three'
import {Combat,patrols,projectNape} from '../src/combat.js'
import {Flight} from '../src/flight.js'
import {World} from '../src/world.js'
import {v} from '../src/math.js'

function rig(flow=true){
  const world=new World(),cam=new PerspectiveCamera(67,16/9,.06,900)
  const wall=world.add(0,-60,200,2,60)
  const combat=new Combat([{...patrols[0],x:0,z:-30}])
  const t=combat.titans[0]
  t.yaw=Math.PI
  t.body.pose(t,v(),0)
  const f=new Flight(world,{flow,assist:true,titans:true,grappleAngle:48,pull:1},{event(){}},cam,combat)
  // Place the actual animated nape at the specified fraction of the viewport.
  function frame(x=.5,y=.5,depth=35){
    const half=depth*Math.tan(cam.fov*Math.PI/360)
    const relative=v((2*x-1)*cam.aspect*half,(1-2*y)*half,-depth).applyQuaternion(cam.quaternion)
    cam.position.copy(t.body.nape).sub(relative)
    cam.updateMatrixWorld()
    f.reset(cam.position.clone().add(v(0,-2.29,-4.65)))
    f.grounded=false
    f.pitch=0
    f.basis()
  }
  frame()
  return {world,wall,combat,t,cam,f,frame}
}

for(const flow of [true,false]){
  test((flow?'Flow':'Classic')+' gives both hooks the centered nape over direct wall hits and tracks its movement',()=>{
    const {wall,t,f,frame}=rig(flow)
    frame(.53,.46)
    f.settings.assist=false
    for(const h of f.hooks){
      f.acquire(h)
      assert.equal(h.target,wall)
      assert.equal(h.napeAim,false)
    }
    f.settings.assist=true
    f.keys.add('KeyQ')
    f.keys.add('KeyE')
    f.cables(1/120,false)
    for(const h of f.hooks){
      assert.ok(h.active&&h.object===t&&h.node===t.body.neck)
      assert.ok(h.napeAim)
      assert.ok(h.point.distanceTo(t.body.nape)<1e-6)
    }
    t.pos.x+=3
    t.yaw+=.42
    t.body.pose(t,f.pos,.1)
    for(let i=0;i<20;i++)f.cables(1/120,false)
    for(const h of f.hooks)assert.ok(h.caught&&h.tip.distanceTo(t.body.nape)<1e-6)
  })
}

test('the center box uses actual screen width and height through roll, aspect and zoom',()=>{
  const {cam,f,t,frame}=rig()
  const h=f.hooks[0]
  for(const [aspect,fov,roll] of [[16/9,67,0],[1,52,.25],[2.4,76,-.18]]){
    cam.aspect=aspect
    cam.fov=fov
    cam.rotation.z=roll
    cam.updateProjectionMatrix()
    for(const [x,y,inside] of [
      [.4,.4,true],[.6,.6,true],[.6,.4,true],[.4,.6,true],
      [.399,.5,false],[.601,.5,false],[.5,.399,false],[.5,.601,false]
    ]){
      frame(x,y)
      f.settings.assist=false
      f.acquire(h)
      const direct=h.preview.clone()
      assert.ok(h.target&&direct.distanceTo(t.body.nape)>.1)
      f.settings.assist=true
      f.acquire(h)
      assert.equal(h.napeAim,inside)
      assert.ok(h.preview.distanceTo(inside?t.body.nape:direct)<1e-6,[aspect,fov,roll,x,y].join(' '))
    }
  }
})

test('hidden, dead, disabled, out-of-range and obstructed necks never override normal aim',()=>{
  for(const mode of ['front','behind','distant','dead','off','range','cover','roof']){
    const {f,t,cam,world,frame}=rig()
    if(mode==='front'){t.yaw=0;t.body.pose(t,f.pos,0)}
    if(mode==='behind')frame(.5,.5,-25)
    if(mode==='distant')frame(.5,.5,82)
    if(mode==='dead')t.hp=0
    if(mode==='off')f.settings.titans=false
    if(mode==='range')f.settings.grappleRange=20
    if(mode==='cover')world.add(0,2,8,1,40)
    if(mode==='roof')world.add(0,-2,8,1,cam.position.y-.5)
    const visible=projectNape(world,cam,t,v())
    assert.equal(visible,['range','roof','off'].includes(mode),mode)
    for(const h of f.hooks){
      f.acquire(h)
      assert.ok(h.target!==t,mode)
    }
  }
})

test('the mark closest to the center in pixels wins, even when the other Titan is nearer',()=>{
  const {f,t,combat,cam,frame}=rig()
  frame(.55,.5)
  const other=new Combat([{...patrols[0],x:0,z:-45}]).titans[0]
  other.yaw=Math.PI
  other.pos.x=cam.position.x
  other.body.pose(other,f.pos,0)
  other.body.nape.y+=4
  combat.titans.push(other)
  for(const h of f.hooks){
    f.acquire(h)
    assert.ok(h.target===other)
    other.hp=0
    f.acquire(h)
    assert.ok(h.target===t)
    other.hp=1
  }
})

test('a fresh mark takes priority over a queued transfer and leaves an attached cable alone',()=>{
  const {f,wall,t}=rig()
  const [left,right]=f.hooks
  f.settings.assist=false
  f.keys.add('KeyQ')
  f.cables(1/120,false)
  assert.equal(left.object,wall)
  const held=left.point.clone()
  assert.equal(right.target,wall)
  f.settings.assist=true
  f.keys.add('KeyE')
  right.held=true
  f.aimTimer=.02
  f.cables(1/120,false)
  assert.ok(right.object===t&&right.point.distanceTo(t.body.nape)<1e-6)
  assert.ok(left.object===wall&&held.equals(left.point))
})
