import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Box3,DoubleSide,Matrix4,Mesh,MeshBasicMaterial,PerspectiveCamera,Ray,Raycaster,Scene} from 'three'
import {shapes} from '../src/anatomy.js'
import {Combat,heightsRoster} from '../src/combat.js'
import {Flight} from '../src/flight.js'
import {Pilot} from '../src/pilot.js'
import {ChaseCamera} from '../src/view.js'
import {BloodSpray} from '../src/blood.js'
import {tick} from '../src/stage.js'
import {World} from '../src/world.js'
import {v} from '../src/math.js'

const step=1/120
function rig(spec=heightsRoster[0]){
  const world=new World(),events=[]
  const cam=new PerspectiveCamera(67,16/9,.06,900)
  const c=new Combat([{...spec,x:0,z:0,end:-60}])
  const f=new Flight(world,{flow:true,titans:true,gravity:1.6,motion:true},
    {event:key=>events.push(key)},cam,c)
  const refills={time:0,step(f,dt){this.time+=dt}}
  const advance=()=>tick(f,refills,step)
  return {c,f,cam,events,refills,advance}
}

function lock({c,cam,f},index=-1){
  const t=c.titans[0],mark=t.marks.at(index)
  const dir=mark.radius?v(0,0,1):t.body.back
  f.reset(mark.point.clone().addScaledVector(dir,35))
  f.pos.y-=1.05
  f.grounded=false
  f.basis()
  cam.position.copy(mark.point).addScaledVector(dir,40)
  cam.lookAt(mark.point)
  cam.updateMatrixWorld()
  assert.ok(c.attackMark(f)===mark)
  c.pressSlash(f)
  assert.ok(c.dash)
}

test('locked neck and joint attacks slow the world through contact, hold for 50 ms and accelerate back to normal',()=>{
  for(const boss of [false,true]){
    const r=rig(heightsRoster.at(boss?-1:0)),{c,events,f,refills,advance}=r
    lock(r,boss?0:-1)
    const rates=[]
    for(let n=0;c.dash&&n<240;n++){
      rates.push(c.timeScale)
      assert.equal(advance(),step*rates.at(-1))
    }
    assert.ok(rates.length>50&&rates.length<125)
    assert.ok(rates[0]<1&&rates.at(-1)<.23)
    assert.ok(c.slash?.boosted)
    assert.equal(f.gas,95)
    assert.equal(c.time,refills.time)
    const impact=c.time
    for(let i=0;i<6;i++)assert.equal(advance(),0)
    assert.equal(c.time,impact)
    assert.equal(c.timeScale,.22)
    for(let i=0;i<90;i++){
      const before=c.timeScale
      advance()
      assert.ok(c.timeScale>=before)
    }
    assert.equal(c.timeScale,1)
    assert.equal(c.time,refills.time)
    assert.equal(events.filter(k=>k==='strike').length,1)
  }
})

test('manual cuts, disabled bullet time, interrupted strikes and restarts run at full speed',()=>{
  const r=rig(),{c,f,advance}=r
  c.pressSlash(f)
  assert.ok(c.slash&&!c.dash)
  assert.equal(advance(),step)
  c.reset()
  f.settings.bulletTime=false
  lock(r)
  for(let i=0;i<60;i++){
    assert.equal(c.timeScale,1)
    advance()
  }
  assert.ok(c.slash.boosted)
  c.reset()
  f.settings.bulletTime=true
  lock(r)
  advance()
  f.world.add(0,-15,8,2,35)
  advance()
  assert.ok(!c.dash&&!c.slash)
  assert.equal(c.timeScale,1)
  f.world=new World()
  lock(r)
  assert.ok(c.timeScale<1)
  c.reset()
  assert.equal(c.timeScale,1)
})

function caught({c,f},bite=false){
  f.reset(v(0,bite?c.titans[0].height*.85:0,3))
  for(let i=0;i<200&&!c.defeated;i++)c.step(f,step)
  assert.ok(c.defeated&&!c.over)
  return c.capture
}

test('grabs rotate across restarts, freeze gameplay and play each impact exactly once',()=>{
  const r=rig(),{c,f,advance,refills,events}=r
  for(const kind of ['crush','throw','bite','crush']){
    const capture=caught(r)
    assert.equal(capture.kind,kind)
    const time=c.time,position=f.pos.clone()
    c.pressSlash(f)
    assert.equal(c.slash,null)
    for(let i=0;i<300;i++)assert.equal(advance(),0)
    assert.ok(c.over)
    assert.equal(c.time,time)
    assert.ok(f.pos.equals(position))
    assert.equal(refills.time,0)
    assert.deepEqual(events,['warning','grab',kind==='bite'?'snap':'crush',...(kind==='throw'?['fling','throw']:[])])
    events.length=0
    c.reset()
    assert.ok(!c.defeated&&!c.over&&!c.capture)
  }
})

test('a grab from behind carries the pilot around the torso in view of the camera',()=>{
  const sight=new Ray(),pivot=v()
  for(const spec of [heightsRoster[0],heightsRoster.at(-1)]){
    const {c,f,cam,advance}=rig(spec)
    for(const kind of ['crush','throw','bite']){
      const t=c.titans[0]
      f.reset(v(0,t.height*.65,-14))
      f.grounded=false
      f.velocity.z=60
      for(let i=0;i<36&&!c.defeated;i++)advance()
      const shot=c.capture
      assert.ok(shot?.rear&&shot.kind===kind)
      for(let frame=0;frame<90;frame++){
        if(frame%5===0){
          shot.pose({captured(){}})
          shot.frame(cam,pivot,true)
          sight.origin.copy(shot.point)
          sight.direction.subVectors(cam.position,shot.point).normalize()
          t.body.updateColliders()
          for(const {node,a,b,r} of t.body.colliders){
            if(node!==t.body.spine&&node!==t.body.head)continue
            assert.ok(sight.distanceSqToSegment(a,b)>(r*t.height*.1)**2,kind+' at '+frame)
          }
        }
        advance()
      }
      c.reset()
    }
  }
})

test('capture camera follows the moving pilot on every rig and a restart interrupts the shot',()=>{
  const scene=new Scene(),pilot=new Pilot(scene)
  for(const spec of [...heightsRoster.slice(0,3),heightsRoster.at(-1)]){
    const r=rig(spec),{c,cam,advance,f}=r
    for(let i=0;i<4;i++){
      const shot=caught(r,i===3)
      const pivot=v(),point=v()
      if(i===3)assert.ok(shot.direct&&shot.kind==='bite')
      let travel=0
      for(let n=0;n<300&&!c.over;n++){
        advance()
        if(n%4)continue
        shot.pose(pilot)
        shot.frame(cam,pivot,true)
        scene.updateMatrixWorld()
        travel=Math.max(travel,shot.point.distanceTo(shot.start))
        pilot.pivot.getWorldPosition(point)
        assert.ok(point.distanceTo(shot.point)<1e-6)
        point.project(cam)
        assert.ok(Math.abs(point.x)<.9&&Math.abs(point.y)<.9&&point.z<1&&point.z>0)
        for(const root of [shot.t.body.root,pilot.root])root.traverse(node=>{
          assert.ok(node.matrixWorld.elements.every(Number.isFinite))
        })
      }
      assert.ok(travel>1)
      if(shot.kind==='throw'){
        assert.ok(shot.point.distanceTo(shot.land)<1e-6)
        // Check the actual suit and scarf against the road and final framing.
        let lowest=Infinity,top=-Infinity,bottom=Infinity
        pilot.root.traverseVisible(node=>{
          if(!node.isMesh||node.material.transparent)return
          const vertices=node.geometry.attributes.position
          for(let j=0;j<vertices.count;j++){
            point.fromBufferAttribute(vertices,j).applyMatrix4(node.matrixWorld)
            lowest=Math.min(lowest,point.y)
            point.project(cam)
            top=Math.max(top,point.y)
            bottom=Math.min(bottom,point.y)
          }
        })
        assert.ok(lowest>=0&&lowest<.08)
        assert.ok(top<1&&bottom>-1&&top-bottom>.45)
      }
      assert.ok(pilot.root.visible)
      if(shot.kind==='bite'){
        const local=shot.t.body.head.worldToLocal(shot.point.clone())
        // Check the belt clearance in meters. Teeth scale with the head,
        // while the equipment on the pilot's back is the same on every rig.
        const gap=(local.z-.545)*spec.height/10
        const belowBite=(.41-local.y)*spec.height/10
        assert.ok(gap>.27&&gap<.39&&belowBite>.16&&belowBite<.32)
      }
      c.reset()
    }
    const interrupted=caught(r)
    advance()
    c.reset()
    f.reset()
    assert.equal(advance(),step)
    assert.equal(interrupted.age,step)
    assert.equal(c.capture,null)
  }
})

test('the first capture frame preserves the actual chase camera and both rigs, then blends into the lift',()=>{
  const scene=new Scene(),pilot=new Pilot(scene),chase=new ChaseCamera()
  const {c,f,advance}=rig(),cam=chase.camera
  const shot=caught({c,f}),t=shot.t
  f.yaw=.5
  f.basis()
  pilot.update(f,1,1/60,false,c)
  chase.update(f,pilot,1,false)
  scene.updateMatrixWorld()
  t.body.root.updateMatrixWorld()
  const nodes=[cam,pilot.head,pilot.arms[0].elbow,pilot.ports[0].parent,t.body.head,...shot.limb.hand.joints]
  const before=nodes.map(node=>node.matrixWorld.clone()),fov=cam.fov
  function paint(){
    shot.pose(pilot,cam)
    shot.frame(cam,chase.pivot,true)
    scene.updateMatrixWorld()
  }
  paint()
  assert.equal(cam.fov,fov)
  nodes.forEach((node,i)=>node.matrixWorld.elements.forEach((x,j)=>{
    assert.ok(Math.abs(x-before[i].elements[j])<1e-6)
  }))
  for(let i=0;i<60;i++){
    const prev=cam.position.clone(),orientation=cam.quaternion.clone()
    advance()
    paint()
    assert.ok(prev.distanceTo(cam.position)<1)
    assert.ok(orientation.angleTo(cam.quaternion)<.2)
  }
  assert.equal(cam.fov,49)
})

// Test solid suit vertices against the actual closed meshes. A ray
// starting inside a part crosses its surface an odd number of times.
function checkGrip(shot,pilot){
  const holding=new Set(),parts=[],suit=[]
  shot.limb.arm.traverse(node=>holding.add(node))
  for(const [shape,list] of Object.entries(shot.t.body.parts)){
    const geometry=shapes[shape]
    for(const {node} of list)if(holding.has(node)){
      if(!geometry.boundingBox)geometry.computeBoundingBox()
      parts.push({node,shape,geometry})
    }
  }
  assert.equal(parts.filter(p=>p.shape==='digit').length,15)
  pilot.root.traverseVisible(o=>{
    if(!o.isMesh||o.material.transparent||o.userData.deforming)return
    if(!o.geometry.boundingBox)o.geometry.computeBoundingBox()
    suit.push(o)
  })
  const probe=new Mesh(shapes.palm,new MeshBasicMaterial({side:DoubleSide}))
  const ray=new Raycaster(v(),v(0,0,1)),hits=[],box=new Box3()
  const inverse=new Matrix4(),local=new Matrix4()
  return ()=>{
    pilot.root.updateMatrixWorld()
    for(const {node,shape,geometry} of parts){
      probe.geometry=geometry
      inverse.copy(node.matrixWorld).invert()
      for(const o of suit){
        local.multiplyMatrices(inverse,o.matrixWorld)
        if(!box.copy(o.geometry.boundingBox).applyMatrix4(local).intersectsBox(geometry.boundingBox))continue
        const vertices=o.geometry.attributes.position
        for(let i=0;i<vertices.count;i++){
          ray.ray.origin.fromBufferAttribute(vertices,i).applyMatrix4(local)
          if(!geometry.boundingBox.containsPoint(ray.ray.origin))continue
          hits.length=0
          probe.raycast(ray,hits)
          if(hits.length%2)assert.fail(`${shot.t.kind} ${shape} inside pilot during ${shot.kind} at ${shot.age}s`)
        }
      }
    }
  }
}

test('the thumb sits on the anatomical side of each palm',()=>{
  const {body}=new Combat().titans[0]
  for(const {arm,hand} of body.limbs){
    const wrist=hand.palm.getWorldPosition(v())
    const forward=v(0,0,1).transformDirection(hand.palm.matrixWorld)
    const along=hand.digits[1].base.getWorldPosition(v()).sub(wrist)
    const outside=forward.cross(along).normalize().multiplyScalar(Math.sign(arm.position.x))
    for(const digit of [hand.thumb,hand.digits[0]])assert.ok(digit.base.getWorldPosition(v()).sub(wrist).dot(outside)>0)
    assert.ok(hand.digits[3].base.getWorldPosition(v()).sub(wrist).dot(outside)<0)
  }
})

test('a flight straight into either wrist stops outside the palm before the scoop',()=>{
  for(const spec of [heightsRoster[2],heightsRoster[0],heightsRoster.at(-1)]){
    for(const side of [-1,1]){
      const {c,f,cam}=rig(spec),pilot=new Pilot(new Scene())
      const limb=c.titans[0].body.limbs.find(l=>l.s===side)
      const target=limb.fingers.getWorldPosition(v())
      target.y-=1.05
      f.reset(target.clone().add(v(side*spec.height*.3)))
      f.previous.copy(f.pos)
      f.pos.copy(target)
      f.grounded=false
      assert.ok(f.collideTitans())
      const shot=c.capture
      assert.ok(shot.sideCatch&&shot.limb===limb)
      pilot.update(f,0,1/60,false,c)
      shot.pose(pilot,cam)
      const check=checkGrip(shot,pilot)
      for(let i=0;i<=30;i++){
        shot.age=i/100
        shot.pose(pilot,cam)
        check()
      }
    }
  }
})

test('both hands wrap around the suit and clear it during the bite and throw releases',()=>{
  const pilot=new Pilot(new Scene())
  for(const spec of [...heightsRoster.slice(0,3),heightsRoster[4],heightsRoster.at(-1)]){
    const r=rig(spec),{c,f,advance,cam}=r
    for(const rear of [false,true])for(let i=0;i<3;i++){
      c.reset()
      c.nextFinish=i
      if(rear){
        f.reset(v(0,spec.height*.65,-14))
        f.grounded=false
        f.velocity.z=60
        for(let n=0;n<36&&!c.defeated;n++)advance()
      }else caught(r)
      const shot=c.capture,{hand,s}=shot.limb
      assert.equal(s,rear?1:-1)
      pilot.update(f,0,1/60,false,c)
      shot.pose(pilot,cam)
      const check=checkGrip(shot,pilot)
      for(let n=0;n<=Math.ceil((shot.impact+.5)*40);n++){
        shot.age=n/40
        shot.pose(pilot,cam)
        check()
        if(shot.age!==.6)continue
        // The palm stays behind the belt. All four fingertips turn
        // back across the front, with the thumb lying over them.
        const local=node=>pilot.pivot.worldToLocal(node.getWorldPosition(v()))
        assert.ok(local(hand.palm).z>0)
        for(const {base,middle,tip} of hand.digits){
          assert.ok(local(base).x*s<0&&local(base).z>0)
          assert.ok(local(tip).z<0&&s*local(tip).x>s*local(middle).x)
        }
        // From the giant's viewpoint the thumb closes on the inside,
        // with the knuckles on the far side of the pilot.
        const root=shot.t.body.root,belt=root.worldToLocal(shot.point.clone())
        const lateral=node=>s*(root.worldToLocal(node.getWorldPosition(v())).x-belt.x)
        assert.ok(lateral(hand.thumb.tip)<0&&lateral(hand.digits[0].base)>0)
        assert.ok(local(hand.thumb.base).x*s>0)
        assert.ok(local(hand.thumb.tip).z<local(hand.digits[1].tip).z)
      }
    }
  }
})

test('each kill emits a single burst during the frozen world, then clears on restart',()=>{
  const scene=new Scene(),pilot=new Pilot(scene),spray=new BloodSpray(scene)
  const r=rig(),{c,f,advance}=r
  for(const kind of ['crush','throw','bite','direct']){
    const shot=caught(r,kind==='direct')
    const paint=()=>{
      shot.pose(pilot)
      spray.update(c,0,f.world)
    }
    while(shot.age+step<shot.impact)advance()
    paint()
    assert.equal(spray.bursts.length,0)
    for(let i=0;i<5;i++)advance()
    paint()
    const burst=spray.bursts[0]
    assert.equal(spray.bursts.length,1)
    assert.equal(burst.node,shot.kind==='bite'?shot.t.body.head:shot.limb.palm)
    assert.ok(burst.previous.distanceTo(shot.point)<1e-6)
    assert.ok(spray.mesh.visible&&spray.mist.mesh.visible&&spray.impact.sheets.visible)
    assert.ok(!spray.impact.sparks.visible)
    const age=burst.age
    paint()
    assert.equal(burst.age,age)
    assert.equal(spray.bursts.length,1)
    while(!c.over){advance();paint()}
    assert.ok(burst.age>age&&pilot.root.visible)
    assert.ok(!spray.mesh.visible&&!spray.mist.mesh.visible)
    c.reset()
    spray.update(c,0)
    assert.equal(spray.bursts.length,0)
  }
})
