import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Matrix4,Scene} from 'three'
import {BloodSpray} from '../src/blood.js'
import {Combat,patrols} from '../src/combat.js'
import {Flight} from '../src/flight.js'
import {v} from '../src/math.js'
import {TitanView} from '../src/titans.js'
import {World} from '../src/world.js'

function hit(i,distance=1.35){
  const scene=new Scene()
  const combat=new Combat([{...patrols[i],x:0,z:0}])
  const t=combat.titans[0]
  const view=new TitanView(scene,t),spray=new BloodSpray(scene)
  const f=new Flight(new World(),{titans:true},{event(){}})
  const start=t.body.nape.clone().addScaledVector(t.body.back,distance)
  f.reset(start.setY(start.y-1.05))
  t.cooldown=5
  combat.nextCut=i
  combat.pressSlash(f)
  combat.step(f,1/120)
  function paint(dt){
    view.update(t,{position:v(0,15,-25)},f.pos,true)
    spray.update(combat,dt)
  }
  paint(0)
  function position(index){
    const m=new Matrix4()
    spray.mesh.getMatrixAt(index,m)
    return v().setFromMatrixPosition(m)
  }
  function run(frames){
    for(let i=0;i<frames;i++){
      combat.step(f,1/120)
      combat.step(f,1/120)
      paint(1/60)
    }
  }
  return {combat,t,spray,paint,position,run,view}
}

test('each slash style starts one fountain above the nape and the droplets clear',()=>{
  for(let i=0;i<3;i++){
    const {t,spray,paint,position,run}=hit(i,1.25)
    assert.equal(t.hp,0)
    assert.ok(spray.mesh.visible&&spray.mesh.count>1)
    const source=position(0)
    assert.ok(source.distanceTo(t.body.nape)<.05)
    assert.ok(source.z<0)
    assert.ok(position(1).distanceTo(source)<.001)
    run(30)
    assert.equal(spray.bursts.length,1)
    assert.ok(position(1).distanceTo(source)>.1)
    assert.ok(spray.mesh.instanceMatrix.array.every(Number.isFinite))
    assert.ok(spray.mesh.count>100)
    assert.ok(Array.from({length:spray.mesh.count},(_,j)=>position(j).y).some(y=>y>source.y+3))
    assert.ok(position(0).distanceTo(t.body.nape)<.05)
    run(170)
    assert.equal(spray.mesh.visible,false)
    paint(0)
    assert.equal(spray.bursts.length,0)
  }
})

test('the mark follows the body while airborne drops stay in world space, and reset clears both',()=>{
  const {combat,t,spray,paint,position}=hit(1)
  paint(.1)
  const mark=position(0),drop=position(1)
  t.body.root.position.x+=2
  paint(0)
  assert.ok(position(0).distanceTo(mark.add(v(2,0,0)))<.001)
  assert.ok(position(1).equals(drop))
  combat.reset()
  paint(0)
  assert.equal(spray.mesh.count,0)
  assert.equal(spray.mesh.visible,false)
})

test('a missed swing never produces a spray',()=>{
  const {spray,t}=hit(0,45)
  assert.equal(t.hp,1)
  assert.equal(spray.mesh.visible,false)
  assert.equal(spray.bursts.length,0)
})

test('fallen Titans keep a full-size stationary pose on the ground even after leaving camera range',()=>{
  for(let i=0;i<3;i++){
    const {combat,t,run,view}=hit(i)
    run(120)
    assert.equal(t.fall,1)
    assert.equal(t.body.root.scale.x,t.height*.1)
    assert.ok(t.body.nape.y<t.height*.2)
    const groundPose=t.body.nape.clone()
    const pose=view.batches.map(({mesh})=>mesh.instanceMatrix.array.slice())
    const point=v()
    let lowest=Infinity,highest=-Infinity
    for(const {mesh,shape} of view.batches){
      const vertices=mesh.geometry.attributes.position
      for(const {node} of t.body.parts[shape])for(let j=0;j<vertices.count;j++){
        point.fromBufferAttribute(vertices,j).applyMatrix4(node.matrixWorld)
        lowest=Math.min(lowest,point.y)
        highest=Math.max(highest,point.y)
      }
    }
    assert.ok(lowest>-.1&&lowest<.12)
    assert.ok(highest<t.height*.3)
    view.update(t,{position:v(0,20,400)},v(),true)
    assert.ok(view.batches.every(({mesh})=>!mesh.visible))
    run(300)
    assert.ok(view.shadow.visible&&view.shadow.material.opacity>0)
    assert.deepEqual(t.body.nape,groundPose)
    view.batches.forEach(({mesh},i)=>{
      assert.ok(mesh.visible)
      assert.deepEqual(mesh.instanceMatrix.array,pose[i])
    })
    combat.reset()
    const fresh=combat.titans[0]
    view.update(fresh,{position:v(0,15,-25)},v(),true)
    assert.equal(fresh.hp,1)
    assert.equal(fresh.fall,0)
    assert.ok(fresh.body.nape.y>fresh.height*.8)
    assert.notDeepEqual(view.batches[0].mesh.instanceMatrix.array,pose[0])
  }
})
