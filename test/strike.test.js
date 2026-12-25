import {test} from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Scene} from 'three'
import {ATTACK_RADIUS,STRIKE_RADIUS,Combat,patrols,projectNape} from '../src/combat.js'
import {Flight} from '../src/flight.js'
import {Pilot} from '../src/pilot.js'
import {TitanView} from '../src/titans.js'
import {World} from '../src/world.js'
import {buildCity,routes} from '../src/city.js'
import {v} from '../src/math.js'

const dt=1/120
function rig(spec=patrols[0],config={}){
  const world=new World(),events=[]
  const cam=new PerspectiveCamera(67,16/9,.06,900)
  const combat=new Combat([{...spec,x:0,z:-40}])
  const t=combat.titans[0]
  t.yaw=Math.PI
  t.body.pose(t,v(),0)
  const settings={titans:true,gravity:1.6,pull:1.65,boost:2.55,motion:true,flow:true,assist:false,...config}
  const f=new Flight(world,settings,{event:key=>events.push(key)},cam,combat)
  f.reset(t.body.nape.clone().add(v(0,-1.05,35)))
  f.grounded=false
  f.pitch=0
  f.basis()
  function aim(dx=0,dy=0){
    // Offset by a fraction of viewport height, including on a wide display.
    const h=80*Math.tan(cam.fov*Math.PI/360)
    cam.position.copy(t.body.nape).sub(v(dx*h,dy*h,-40).applyQuaternion(cam.quaternion))
    cam.updateMatrixWorld()
  }
  aim()
  function tick(n=1){
    for(let i=0;i<n;i++){
      if(!combat.defeated)f.step(dt)
      combat.step(f,dt)
    }
  }
  return {world,cam,combat,f,t,events,aim,tick}
}

test('the F sight is a circle in screen pixels, independent of hook assist and range',()=>{
  const {f,cam,combat:c,t,aim}=rig()
  assert.equal(STRIKE_RADIUS,ATTACK_RADIUS*2)
  for(const [aspect,roll,fov] of [[1,0,50],[16/9,.12,70],[2.44,-.23,82]]){
    cam.aspect=aspect
    cam.rotation.z=roll
    cam.fov=fov
    cam.updateProjectionMatrix()
    for(const assist of [false,true]){
      f.settings.assist=assist
      f.settings.grappleRange=20
      for(const [x,y] of [[1,0],[0,-1],[-.6,.8]]){
        aim(STRIKE_RADIUS*x,STRIKE_RADIUS*y)
        assert.ok(c.attackTarget(f)===t)
        aim(STRIKE_RADIUS*x*1.01,STRIKE_RADIUS*y*1.01)
        assert.equal(c.attackTarget(f),null)
      }
    }
  }
})

test('the wider hook lock alone never dashes, including when a queued slash comes due',()=>{
  const {f,t,combat:c,events,aim,tick}=rig(patrols[1],{assist:true})
  aim(.06,0)
  assert.ok(c.aimNape(f)===t)
  assert.equal(c.attackTarget(f),null)
  c.pressSlash(f)
  assert.ok(c.slash&&!c.dash)
  tick(44)
  c.pressSlash(f)
  assert.ok(c.queued)
  aim()
  tick(11)
  assert.equal(c.dash,null)
  assert.equal(t.hp,1)
  assert.equal(events.filter(k=>k==='slash').length,2)
})

for(const flow of [true,false])test((flow?'Flow':'Classic')+' strikes once on contact, overriding a dive, lateral momentum and both reels',()=>{
  const {f,t,combat:c,tick,events}=rig(patrols[0],{flow,assist:true})
  for(const key of ['KeyQ','KeyE','KeyC','KeyD','Space'])f.keys.add(key)
  f.cables(dt,false)
  assert.ok(f.hooks.every(h=>h.active))
  f.velocity.set(38,-53,20)
  f.jump=.1
  f.diving=true
  f.leap.rise=32
  c.pressSlash(f)
  assert.ok(c.dash?.t===t&&f.boosting)
  assert.ok(f.hooks.every(h=>!h.active))
  assert.ok(f.velocity.length()>100)
  assert.equal(c.slash,null)
  assert.equal(t.hp,1)
  // A fixed pose makes any gravity, steering or momentum leak measurable.
  t.body.pose=()=>{}
  const start=f.origin.clone(),direction=t.body.nape.clone().sub(start).normalize()
  let frames=0
  while(c.dash&&frames++<90){
    c.pressSlash(f)
    f.yaw+=.1
    tick()
    const travel=f.origin.clone().sub(start)
    assert.ok(travel.cross(direction).length()<1e-7)
    if(c.dash){
      assert.ok(f.boosting&&!f.diving&&f.velocity.dot(direction)>120)
      assert.ok(f.boostDirection.distanceTo(direction)<1e-6)
      assert.ok(!c.slash&&t.hp===1)
    }
  }
  assert.ok(frames>20&&frames<40)
  assert.ok(!f.boosting&&!c.dash&&c.slash.boosted&&c.slash.t===t)
  assert.ok(c.slash.point.equals(t.body.nape))
  assert.ok(f.origin.distanceTo(t.body.nape)<=2.11)
  assert.equal(t.hp,0)
  assert.equal(c.hitPause,.05)
  assert.deepEqual(events.filter(e=>['dash','slash','strike','fall'].includes(e)),['dash','slash','strike','fall'])
  assert.ok(f.velocity.dot(direction)>50)
  assert.ok(Math.abs(f.velocity.y)<1e-7&&Math.abs(f.velocity.x)<1e-7)
  f.keys.clear()
  tick(12)
  assert.ok(f.pos.z<t.pos.z-2&&!f.boosting)
  assert.ok(t.fall>0&&!c.defeated)
})

test('a different Titan can grab the pilot during a locked strike',()=>{
  const {f,combat:c,t,tick,events}=rig()
  c.pressSlash(f)
  assert.ok(c.dash?.t===t)
  const blocker=new Combat([{...patrols[0],x:0,z:-22}]).titans[0]
  c.titans.push(blocker)
  tick(60)
  assert.ok(c.defeated&&c.capture.t===blocker)
  assert.ok(!c.dash&&!c.slash&&!f.boosting)
  assert.equal(c.timeScale,1)
  assert.equal(t.hp,1)
  assert.equal(events.filter(e=>e==='grab').length,1)
  assert.ok(!events.includes('strike'))
})

test('all three moving necks are tracked from above and below, even with fast turns',()=>{
  for(const [i,spec] of patrols.slice(0,3).entries())for(const y of [0,36]){
    const {cam,f,combat:c,t,tick}=rig(spec,{motion:false,turnTime:.5})
    f.reset(v(6,y,14))
    const start=t.body.nape.clone()
    cam.position.copy(f.pos).add(v(0,2,4))
    cam.lookAt(start)
    cam.updateMatrixWorld()
    c.nextCut=i
    c.pressSlash(f)
    assert.ok(c.dash?.t===t)
    for(let n=0;n<90&&c.dash;n++)tick()
    assert.equal(t.hp,0)
    assert.equal(c.hitPause,0)
    assert.ok(c.slash.point.distanceTo(start)>.1)
    assert.ok(c.slash.point.equals(t.body.nape))
    assert.equal(c.slash.style,i)
    assert.ok(f.origin.clone().sub(t.body.nape).dot(t.body.back)>0)
    assert.ok(f.velocity.dot(c.slash.direction)>50)
    assert.ok(y===0?f.velocity.y>0:f.velocity.y<0)
  }
})

test('a roof edge can be skimmed on launch in the actual districts',()=>{
  for(const i of [0,1]){
    const {world,cam,f,combat:c,t,tick}=rig(patrols[i?2:0])
    buildCity(null,world,true)
    const spec=patrols[i?2:0]
    t.pos.set(spec.x,0,spec.z)
    t.body.pose(t,f.pos,0)
    f.reset(routes[i].start)
    cam.position.copy(f.pos).add(v(0,2,4))
    cam.lookAt(t.body.nape)
    cam.updateMatrixWorld()
    c.pressSlash(f)
    assert.ok(c.dash)
    tick(50)
    assert.equal(t.hp,0)
  }
})

test('the camera cannot authorize a dash through cover, a low bridge or the front of a neck',()=>{
  for(const mode of ['front','wall','span','range','disabled','defeat']){
    const {world,cam,f,combat:c,t,events}=rig()
    if(mode==='wall')world.add(0,-22,8,1,40)
    if(mode==='front')f.reset(t.body.nape.clone().add(v(0,-1.05,-1)))
    if(mode==='span')world.add(0,-22,8,1,40,0,0,f.origin.y+.5)
    if(mode==='range'){cam.position.z+=41;cam.updateMatrixWorld()}
    if(mode==='disabled')f.settings.titans=false
    if(mode==='defeat')c.defeated=true
    if(mode==='span'||mode==='front')assert.ok(projectNape(world,cam,t,v()))
    assert.equal(c.attackTarget(f),null,mode)
    c.pressSlash(f)
    assert.ok(!c.dash&&!events.includes('dash'),mode)
  }
})

test('a lost target or new obstacle interrupts the rush without a phantom hit',()=>{
  for(const mode of ['dead','wall']){
    const {f,combat:c,t,tick,events,world}=rig()
    c.pressSlash(f)
    tick(5)
    assert.ok(c.dash&&f.boosting)
    if(mode==='wall')world.add(0,-22,8,1,40)
    else{t.hp=0;t.fall=1}
    tick()
    assert.ok(!c.dash&&!f.boosting&&!c.slash)
    assert.ok(!events.includes('strike'))
    assert.ok(f.pos.z>-22)
  }
})

test('the target remains solid at contact and fades if it comes between camera and pilot',()=>{
  const {f,combat:c,t,tick,cam}=rig()
  const view=new TitanView(new Scene(),t)
  c.pressSlash(f)
  while(c.dash)tick()
  assert.equal(t.hp,0)
  view.update(t,cam,f.origin,true)
  assert.ok(Object.values(view.materials).every(m=>m.opacity===1))
  cam.position.copy(t.pos).setY(f.origin.y).z-=8
  view.update(t,cam,f.origin,true)
  assert.ok(Object.values(view.materials).every(m=>m.opacity<1))
})

test('rush, contact, recovery and ordinary swings keep all three blade trails finite',()=>{
  const scene=new Scene(),pilot=new Pilot(scene)
  for(const [i,spec] of patrols.slice(0,3).entries()){
    const {f,combat:c,tick}=rig(spec)
    c.nextCut=i
    c.pressSlash(f)
    let hit=false,trail=false
    for(let n=0;n<132;n++){
      if(n===88)c.pressSlash(f)
      tick()
      pilot.update(f,n*dt,dt,false,c)
      scene.updateMatrixWorld()
      hit||=!!c.slash?.point
      scene.traverseVisible(m=>{
        assert.ok(m.matrixWorld.elements.every(Number.isFinite))
        if(m.material?.vertexColors&&m.material.transparent){
          trail=true
          assert.ok(m.geometry.attributes.position.array.every(Number.isFinite))
        }
      })
    }
    assert.ok(hit&&trail)
  }
})

test('a boost strike pays once up front, and an empty tank still permits manual cuts',()=>{
  for(const gas of [0,4,5,100]){
    const {f,combat:c,t,tick}=rig()
    f.gasFraction=gas/100
    assert.equal(!!c.attackTarget(f),gas>=5)
    c.pressSlash(f)
    assert.equal(!!c.dash,gas>=5)
    if(gas<5)assert.ok(c.slash)
    tick(45)
    assert.equal(t.hp,gas>=5?0:1)
    assert.equal(f.gas,gas>=5?gas-5:gas)
  }
})
