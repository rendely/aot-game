import {test} from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Scene} from 'three'
import {Combat,heightsRoster,patrols,projectMark,projectNape} from '../src/combat.js'
import {Flight} from '../src/flight.js'
import {buildCity} from '../src/city.js'
import {World} from '../src/world.js'
import {BloodSpray} from '../src/blood.js'
import {TitanView} from '../src/titans.js'
import {ChaseCamera} from '../src/view.js'
import {v} from '../src/math.js'

const dt=1/120,spec=heightsRoster.find(t=>t.boss)
function rig(flow=true){
  const world=new World(),events=[]
  buildCity(null,world,true)
  const cam=new PerspectiveCamera(67,16/9,.06,900)
  const combat=new Combat([spec]),t=combat.titans[0]
  const f=new Flight(world,{titans:true,flow,assist:true,gravity:1.6,pull:1.65,boost:1.85},
    {event:key=>events.push(key)},cam,combat)
  function frame(mark,dir,distance){
    const p=mark.point.clone().addScaledVector(dir,distance)
    f.pos.copy(p).y-=1.05
    f.velocity.set(0,0,0)
    f.grounded=false
    f.basis()
    cam.position.copy(p).addScaledVector(dir,4)
    cam.lookAt(mark.point)
    cam.updateMatrixWorld()
  }
  function tick(n,fly=false){
    for(let i=0;i<n;i++){
      if(fly)f.step(dt)
      combat.step(f,dt)
    }
  }
  return {world,cam,combat,t,f,events,frame,tick,neck:t.marks.at(-1)}
}

test('Bastion guards the Heights square, well above the roofs, without replacing a street patrol',()=>{
  const {world,combat:c,t,f,tick}=rig()
  assert.deepEqual(heightsRoster.filter(spec=>!spec.boss),patrols)
  assert.equal(heightsRoster.length,patrols.length+1)
  assert.equal(world.floor(t.pos),0)
  assert.ok(t.pos.distanceTo(v(89.5,0,-22))<1)
  const roofs=world.around(t.x,t.z,70).filter(b=>b.slope&&b.axis!==2&&
    Math.abs(b.x-t.x)<65&&Math.abs(b.z-t.z)<65).map(b=>b.top).sort((a,b)=>a-b)
  const ratio=t.height/roofs[Math.floor(roofs.length/2)]
  assert.ok(ratio>2.6&&ratio<3.5)
  const start=t.pos.clone()
  f.reset(v(t.x,30,t.z+50))
  tick(120)
  assert.ok(t.chasing)
  assert.ok(Math.abs(t.pos.distanceTo(start)-3)<1e-6)
  assert.ok(t.run<=Math.min(...patrols.map(p=>p.run))/5)
  tick(600)
  assert.ok(t.pos.distanceTo(start)<=10.001)
  f.pos.z=t.z-45
  tick(120)
  assert.ok(Math.abs(Math.abs(t.yaw)-Math.PI/12)<1e-6)
  c.reset(patrols)
  assert.equal(c.titans.some(t=>t.boss),false)
  c.reset(heightsRoster)
  assert.equal(c.titans.filter(t=>t.boss).length,1)
})

test('a continuous rear pass can chain all five strikes with the other patrols active',()=>{
  const world=new World(),c=new Combat(heightsRoster),chase=new ChaseCamera()
  buildCity(null,world,true)
  chase.camera.aspect=16/9
  const f=new Flight(world,{flow:true,titans:true,gravity:1.6,pull:1.65,boost:1.85,assist:true,motion:true},
    {event(){}},chase.camera,c)
  const t=c.titans.find(t=>t.boss),pilot={root:{},shadow:{}}
  f.reset(v(t.x,29,t.z-45))
  f.grounded=false
  chase.update(f,pilot,1,false)
  function aim(mark){
    const d=mark.point.clone().sub(f.pos)
    f.yaw=Math.atan2(-d.x,-d.z)
    f.pitch=Math.atan2(d.y-2.29,Math.hypot(d.x,d.z))
    f.basis()
    chase.update(f,pilot,1/60,false)
  }
  // Only move the camera and tap F. Each launch starts where the
  // previous cut, its follow-through and gravity left the pilot.
  const [leftKnee,leftElbow,rightKnee,rightElbow,neck]=t.marks
  for(const mark of [rightElbow,rightKnee,leftKnee,leftElbow,neck]){
    aim(mark)
    assert.ok(Math.abs(f.pitch)<=1.23)
    assert.ok(c.attackMark(f)===mark)
    c.pressSlash(f)
    for(let i=0;i<180&&(c.dash||c.delay);i++){
      f.step(dt)
      c.step(f,dt)
      if(i%2)aim(mark)
    }
    assert.ok(c.slash?.mark===mark)
    assert.equal(c.defeated,false)
  }
  assert.equal(t.hp,0)
  assert.ok(c.titans.filter(t=>!t.boss).every(t=>t.hp===1))
})

for(const flow of [true,false])test((flow?'Flow':'Classic')+' tracks moving joints, then unlocks exactly one lethal rear strike',()=>{
  const {world,cam,combat:c,t,f,events,frame,tick,neck}=rig(flow)
  f.settings.assist=flow
  const limbs=t.body.joints
  assert.equal(new Set(limbs.map(m=>m.part+m.s)).size,4)
  const scene=new Scene(),blood=new BloodSpray(scene),view=new TitanView(scene,t)
  for(const [i,index] of (flow?[1,2,0,3]:[2,0,3,1]).entries()){
    frame(neck,t.body.back,18)
    assert.equal(projectNape(world,cam,t,v()),false)
    assert.equal(c.attackMark(f),null)
    const mark=limbs[index]
    frame(mark,v(0,0,1),30)
    assert.ok(c.attackMark(f)===mark,mark.part)
    if(flow){
      f.acquire(f.hooks[0])
      assert.ok(f.hooks[0].targetNode===mark.node)
    }
    const start=mark.point.clone()
    c.pressSlash(f)
    assert.ok(c.dash?.mark===mark)
    for(let n=0;n<90&&c.dash;n++)tick(1,true)
    assert.ok(c.slash?.mark===mark)
    assert.ok(mark.point.distanceTo(start)>.01)
    assert.ok(mark.cut)
    assert.equal(t.hp,4-i)
    assert.equal(t.fall,0)
    assert.equal(events.includes('fall'),false)
    assert.ok(Math.abs(c.slash.point.distanceTo(mark.point)-mark.radius)<1e-5)
    view.update(t,cam,f.pos,true)
    blood.update(c,0)
    assert.ok(blood.bursts.at(-1).node===mark.node)
    tick(56,true)
    frame(mark,v(0,0,1),20)
    assert.equal(projectMark(world,cam,mark,v()),false)
  }
  assert.equal(t.mobility,0)
  frame(neck,t.body.back.clone().negate(),18)
  assert.equal(c.attackMark(f),null)
  frame(neck,t.body.back,25)
  assert.ok(c.attackMark(f)===neck)
  c.pressSlash(f)
  for(let n=0;n<90&&c.dash;n++)tick(1,true)
  assert.equal(t.hp,0)
  assert.ok(Math.abs(f.gas-75)<1e-6)
  const back=t.body.back.clone(),point=neck.point.clone()
  assert.ok(f.velocity.dot(back)<-50)
  tick(36,true)
  assert.ok(!c.defeated&&f.rigPosition(v()).sub(point).dot(back)<-12)
  tick(480)
  assert.equal(t.fall,1)
  assert.equal(events.filter(k=>k==='strike').length,5)
  assert.equal(events.filter(k=>k==='fall').length,1)
  assert.equal(events.filter(k=>k==='thud').length,1)
  c.reset()
  const fresh=c.titans[0]
  assert.equal(fresh.hp,5)
  assert.equal(fresh.mobility,1)
  assert.ok(fresh.body.joints.every(m=>!m.cut))
  assert.equal(projectNape(world,cam,fresh,v()),false)
})

test('close slashes work without gas, cannot skip a joint or count the same hinge twice',()=>{
  const {combat:c,t,f,frame,tick,neck}=rig()
  f.gasFraction=0
  function slash(mark){
    frame(mark,mark===neck?t.body.back:v(0,0,1),mark.radius+1.5)
    c.pressSlash(f)
    assert.ok(c.slash&&!c.dash)
    tick(55)
  }
  const [knee,elbow,knee2,elbow2]=t.body.joints
  slash(neck)
  assert.equal(t.hp,5)
  slash(knee)
  assert.equal(t.mobility,.5)
  slash(knee)
  assert.equal(t.hp,4)
  slash(elbow)
  slash(elbow2)
  slash(neck)
  assert.equal(t.hp,2)
  slash(knee2)
  assert.equal(t.hp,1)
  tick(120)
  slash(neck)
  assert.equal(t.hp,0)
})

test('a wall or another limb between the pilot and a joint blocks the lock',()=>{
  const {world,cam,combat:c,t,f,frame}=rig()
  const knee=t.body.joints[0]
  frame(knee,v(1,0,0),28)
  assert.equal(projectMark(world,cam,knee,v()),false)
  frame(knee,v(0,0,1),25)
  assert.ok(c.attackMark(f)===knee)
  world.add(knee.point.x,knee.point.z+12,8,1,40)
  assert.equal(c.attackMark(f),null)
  assert.equal(c.aimMark(f),null)
})

test('a cut arm cannot grab and two cut knees stop the chase and turn',()=>{
  const {combat:c,t,f,frame,tick}=rig()
  f.gasFraction=0
  const [knee,elbow,knee2,elbow2]=t.body.joints
  function cut(mark){
    frame(mark,v(0,0,1),mark.radius+1.4)
    c.pressSlash(f)
    tick(55)
    assert.ok(mark.cut)
  }
  cut(elbow)
  f.pos.copy(t.pos).z+=3
  tick(105)
  assert.equal(t.attack?.type,'grab')
  assert.equal(t.hand,elbow2.s)
  assert.ok(t.attack.windup>1)
  cut(elbow2)
  f.pos.copy(t.pos).z+=3
  tick(210)
  assert.equal(t.attack,null)
  assert.equal(c.defeated,false)
  cut(knee)
  cut(knee2)
  const pos=t.pos.clone(),yaw=t.yaw
  f.pos.copy(t.pos).add(v(25,30,25))
  tick(240)
  assert.ok(t.chasing&&t.pos.equals(pos))
  assert.equal(t.yaw,yaw)
  assert.ok(t.body.nape.y<t.height*.8)
})
